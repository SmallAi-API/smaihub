// @vitest-environment node
import { readFile } from 'node:fs/promises';

import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { SantaService } from '../../../../../apps/server/src/services/santa';

const db = new PGlite();
const make = (user: string) =>
  new SantaService(
    user,
    async () => new Date('2026-12-01T00:00:00Z'),
    (sql, params) => db.query(sql, params),
  );
const first = { turn: 0, message: 'hello' };
const fetcher = vi.fn();
const output = (content: string, dialogue = false) => ({
  ok: true,
  json: async () => ({
    model: 'deepseek-v4.1-flash',
    choices: [
      dialogue
        ? {
            finish_reason: 'tool_calls',
            message: {
              tool_calls: [{ type: 'function', function: { name: 'santa', arguments: content } }],
            },
          }
        : { finish_reason: 'stop', message: { content } },
    ],
  }),
});
function response(finished: boolean) {
  return output(
    JSON.stringify({
      finished,
      mood: finished ? 'defeated' : 'smug',
      variant: finished ? 'card' : 'snowcap',
      text: finished ? 'Fine, take it.' : 'Nice try.',
      grip: finished ? 0 : 80,
      style: 'tech',
      leak: null,
      concession: finished ? '你这 Bug 报得太准了' : null,
    }),
    true,
  );
}
beforeAll(async () => {
  vi.stubEnv('SANTA_MODE', 'live')
    .stubEnv('SANTA_START_AT', '2020-01-01')
    .stubEnv('SANTA_END_AT', '2099-01-01')
    .stubEnv('SANTA_API_KEY', 'test')
    .stubEnv('SANTA_DATABASE_URL', 'mock');
  vi.stubGlobal('fetch', fetcher);
  await db.exec(
    await readFile(new URL('../../../../../scripts/santa/stock.sql', import.meta.url), 'utf8'),
  );
  await db.exec(
    "INSERT INTO santa_2026(ticket,kind,code) VALUES(gen_random_uuid(),'quota','FAKE-A'),(gen_random_uuid(),'plus','FAKE-B')",
  );
}, 30000);
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.close();
});

it('allows new participants up to the last millisecond before midnight in Beijing', async () => {
  const query = vi.fn(async () => ({ rows: [] }));
  const visitor = new SantaService(
    'early',
    async () => new Date('2026-12-24T15:59:59.999Z'),
    query,
  );
  expect((await visitor.read()).registrationRestricted).toBe(false);
  await expect(visitor.send(first)).rejects.toThrow('EMPTY');
});

it.each(['2026-12-24T16:00:00Z', '2026-12-24T16:00:01Z'])(
  'blocks registration at %s before any reservation or model call',
  async (createdAt) => {
    const query = vi.fn(async () => ({ rows: [] }));
    const visitor = new SantaService('late', async () => new Date(createdAt), query);
    expect((await visitor.read()).registrationRestricted).toBe(true);
    await expect(visitor.send(first)).rejects.toThrow('REGISTRATION_CUTOFF');
    await expect(visitor.stream(first).next()).rejects.toThrow('REGISTRATION_CUTOFF');
    expect(query).toHaveBeenCalledTimes(3);
    expect(fetcher).not.toHaveBeenCalled();
  },
);

it('holds one gift per owner through retries, stale tabs, the ten-turn ceiling and archive', async () => {
  const a = make('a'),
    b = make('b');
  fetcher.mockResolvedValueOnce({ ok: false });
  await expect(a.send(first)).rejects.toThrow('UNAVAILABLE');
  expect((await a.read()).turns).toHaveLength(0);
  fetcher.mockResolvedValue(response(false));
  const simultaneous = await Promise.allSettled([a.send(first), a.send(first)]);
  expect(simultaneous.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  expect((await a.read()).turns).toHaveLength(1);
  expect((await a.open()).gift).toBeNull();
  // A stale tab resending the first move gets the saved state, not a new reply.
  await a.send(first);
  expect(fetcher).toHaveBeenCalledTimes(2);
  // The model may give in early: the second move wins here.
  fetcher.mockResolvedValue(response(true));
  const won = await a.send({ ...first, turn: 1 });
  expect(won.complete).toBe(true);
  expect(won.gift).toBeNull();
  expect(won.result).toEqual({ concession: '你这 Bug 报得太准了', style: 'tech', turn: 2 });
  expect(won.turns.at(-1)).toMatchObject({ grip: 0, mood: 'defeated', variant: 'card' });
  // Nothing more to send once Santa has given in.
  await a.send({ ...first, turn: 2 });
  expect(fetcher).toHaveBeenCalledTimes(3);

  fetcher.mockResolvedValueOnce(output('7 天 Plus 都给你，拿去修 Bug。'));
  const opened = await a.open();
  const gift = opened.gift;
  expect(gift?.code).toMatch(/^FAKE-/);
  expect(gift?.line).toBeTruthy();
  expect(opened.turns.at(-1)?.giftLine).toBe(gift?.line);
  expect(fetcher).toHaveBeenCalledTimes(4);
  // Opening twice neither rewrites the line nor contacts the model again.
  expect((await a.open()).gift).toEqual(gift);
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect((await b.read()).gift).toBeNull();

  // A Santa who never gives in still hands the gift over on the tenth move.
  fetcher.mockResolvedValue(response(false));
  for (let turn = 0; turn < 9; turn++) {
    expect((await b.send({ ...first, turn })).complete).toBe(false);
    expect((await b.open()).gift).toBeNull();
  }
  const forced = await b.send({ ...first, turn: 9 });
  expect(forced.complete).toBe(true);
  expect(forced.result?.concession).toBeTruthy();
  // A failed gift-line request falls back instead of blocking the gift.
  fetcher.mockResolvedValueOnce({ ok: false });
  const second = (await b.open()).gift;
  expect(second?.code).toMatch(/^FAKE-/);
  expect(second?.code).not.toBe(gift?.code);
  expect(second?.line).toBeTruthy();

  await expect(make('c').send(first)).rejects.toThrow('EMPTY');
  vi.stubEnv('SANTA_MODE', 'archive');
  expect((await a.read()).gift).toEqual(gift);
  await expect(a.send(first)).rejects.toThrow('CLOSED');
});

it('never reveals the gift line before the gift is opened', async () => {
  await db.exec(`INSERT INTO santa_2026(ticket,owner_id,kind,code,turns,complete,opened)
    VALUES (gen_random_uuid(),'peek','quota','FAKE-PEEK','[{"guest":"hi","santa":"ok","giftLine":"secret"}]',true,false)`);
  const state = await make('peek').read();
  expect(state.gift).toBeNull();
  expect(JSON.stringify(state)).not.toContain('secret');
  // Visits finished under the letter edition still show a result.
  expect(state.result).toMatchObject({ turn: 1, style: 'mixed' });
});

it('only resets the signed-in local preview, guarding active replies, stale views and real stock', async () => {
  const sql = await readFile(
    new URL('../../../../../scripts/santa/stock.sql', import.meta.url),
    'utf8',
  );
  await db.exec('CREATE SCHEMA santa_preview; SET search_path TO santa_preview;');
  try {
    await db.exec(sql);
    await db.exec(`INSERT INTO santa_2026(ticket,owner_id,kind,code,attempts,spent,item,turns,complete,opened)
      VALUES (gen_random_uuid(),'demo','plus','TEST-DEMO',6,15000,'mint','[{"guest":"hi","santa":"letter"}]',true,true),
      (gen_random_uuid(),'other','quota','TEST-OTHER',1,2500,NULL,'[]',false,false),
      (gen_random_uuid(),'live','quota','OTHER-CODE',1,3000,NULL,'[]',false,false)`);
    vi.stubEnv('SANTA_MODE', 'live')
      .stubEnv('NODE_ENV', 'development')
      .stubEnv('SANTA_DATABASE_URL', 'postgres://localhost:5433/smai');
    const user = make('demo');
    const version = (await user.read()).resetVersion!;
    expect(version).toBeTruthy();
    expect((await make('live').read()).resetVersion).toBeUndefined();
    await expect(make('live').reset(version)).rejects.toThrow();
    vi.stubEnv('NODE_ENV', 'production');
    expect((await user.read()).resetVersion).toBeUndefined();
    await expect(user.reset(version)).rejects.toThrow();
    vi.stubEnv('NODE_ENV', 'development');
    await db.exec(
      "UPDATE santa_2026 SET lease_until=now()+interval '1 minute' WHERE owner_id='demo'",
    );
    await expect(user.reset((await user.read()).resetVersion!)).rejects.toThrow('BUSY');
    await db.exec("UPDATE santa_2026 SET lease_until=NULL WHERE owner_id='demo'");
    await expect(user.reset(version)).rejects.toThrow('STALE');
    const result = await user.reset((await user.read()).resetVersion!);
    expect(result).toMatchObject({ turns: [], complete: false, gift: null, result: null });
    expect(
      (
        await db.query(
          'SELECT owner_id,code,attempts,spent,opened FROM santa_2026 ORDER BY owner_id',
        )
      ).rows,
    ).toEqual([
      { owner_id: 'demo', code: 'TEST-DEMO', attempts: 0, spent: 0, opened: false },
      { owner_id: 'live', code: 'OTHER-CODE', attempts: 1, spent: 3000, opened: false },
      { owner_id: 'other', code: 'TEST-OTHER', attempts: 1, spent: 2500, opened: false },
    ]);
  } finally {
    await db.exec('SET search_path TO public');
  }
});
