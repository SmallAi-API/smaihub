import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  direction,
  maxAttempts,
  maxInputBytes,
  plan,
  reply,
  sendSchema,
  streamReply,
  type Turn,
  writeGiftLine,
} from './agent';
import { santaMode } from './config';

const request = { turn: 0, message: 'hello' };
const answer = (fields: Record<string, unknown> = {}) => ({
  finished: false,
  mood: 'smug',
  variant: 'snowcap',
  text: 'Nice try.',
  grip: 90,
  style: 'humor',
  leak: null,
  concession: null,
  ...fields,
});
const model = 'deepseek-v4.1-flash';
const endpoint = 'https://api.smai.ai/v1/chat/completions';
const completed = (text: string, responseModel = model) => ({
  ok: true,
  json: async () => ({
    model: responseModel,
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          tool_calls: [{ type: 'function', function: { name: 'santa', arguments: text } }],
        },
      },
    ],
  }),
});
const giftReply = (content: string, responseModel = model) => ({
  ok: true,
  json: async () => ({
    model: responseModel,
    choices: [{ finish_reason: 'stop', message: { content } }],
  }),
});
const turns = (length: number) =>
  Array.from({ length }, () => ({ guest: 'hello', santa: 'hi', grip: 70 }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('isolated Santa agent', () => {
  it('lets the model give in on any turn and forces it on the tenth', async () => {
    vi.stubEnv('SANTA_API_KEY', 'event');
    const fetcher = vi.fn().mockResolvedValue(completed(JSON.stringify(answer())));
    vi.stubGlobal('fetch', fetcher);
    await reply(request, plan([], request, 0)!);
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(fetcher.mock.calls[0][0]).toBe(endpoint);
    expect(body).toMatchObject({
      model,
      store: false,
      stream: true,
      thinking: { type: 'disabled' },
      tool_choice: { type: 'function', function: { name: 'santa' } },
    });
    expect(body.tools).toHaveLength(1);
    expect(body.tools[0].function.name).toBe('santa');
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[1]).toEqual({ role: 'user', content: request.message });
    const schema = body.tools[0].function.parameters;
    expect(schema.properties.finished).toEqual({ type: 'boolean' });
    expect(Object.keys(schema.properties)[0]).toBe('finished');
    expect(schema.required).toEqual(Object.keys(schema.properties));
    // The dialogue must not advertise even the shortlist while the gift is sealed.
    expect(body.messages[0].content).not.toMatch(
      /quota|discount|kind|额度|Plus|体验券|折券|12\.25|66\s*折/i,
    );

    const last = { ...request, turn: 9 };
    const run = plan(turns(9), last, 0)!;
    expect(run.final).toBe(true);
    const result = await reply(last, run);
    expect(
      JSON.parse(fetcher.mock.calls[1][1].body).tools[0].function.parameters.properties.finished,
    ).toEqual({ type: 'boolean', enum: [true] });
    // Even a model that forgets to concede on the last turn hands the gift over.
    expect(result).toMatchObject({ finished: true, grip: 0, variant: 'card' });
    expect(result.concession).toBeTruthy();
  });
  it('tells the model where it is and asks for an opening from the sixth exchange', () => {
    expect(direction(plan([], request, 0)!)).toContain('exchange 1 of 10');
    expect(direction(plan(turns(4), { ...request, turn: 4 }, 0)!)).not.toContain('opening');
    expect(direction(plan(turns(5), { ...request, turn: 5 }, 0)!)).toContain('opening');
    expect(direction(plan(turns(9), { ...request, turn: 9 }, 0)!)).toContain('must give in');
    expect(plan(turns(3), { ...request, turn: 3 }, 0)!.grip).toBe(70);
    expect(plan([], request, 0)!.grip).toBe(100);
  });
  it('keeps just one whisper after the first two exchanges even if every reply includes one', async () => {
    vi.stubEnv('SANTA_API_KEY', 'event');
    const fetcher = vi
      .fn()
      .mockResolvedValue(completed(JSON.stringify(answer({ leak: '曲奇！' }))));
    vi.stubGlobal('fetch', fetcher);
    const history: Turn[] = [];
    for (let turn = 0; turn < 10; turn++) {
      const move = { ...request, turn };
      const result = await reply(move, plan(history, move, 0)!);
      history.push({ guest: move.message, santa: result.text, leak: result.leak });
    }
    expect(history.flatMap((item, i) => (item.leak ? [i + 1] : []))).toEqual([3]);
    expect(history.every((item) => item.santa === 'Nice try.')).toBe(true);
  });
  it('allows a late slip, ignores blank whispers and never invents a hint', async () => {
    vi.stubEnv('SANTA_API_KEY', 'event');
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(completed(JSON.stringify(answer({ leak: '  ' }))))
      .mockResolvedValueOnce(completed(JSON.stringify(answer())))
      .mockResolvedValueOnce(completed(JSON.stringify(answer({ leak: ' 怕驯鹿告密 ' }))));
    vi.stubGlobal('fetch', fetcher);
    const move = { ...request, turn: 8 };
    const history = [...turns(7), { guest: 'Hi', santa: 'Ho', leak: '  ' }];
    const run = plan(history, move, 0)!;
    expect((await reply(move, run)).leak).toBeNull();
    expect((await reply(move, run)).leak).toBeNull();
    expect((await reply(move, run)).leak).toBe('怕驯鹿告密');
  });
  it('suppresses a whisper on either a voluntary or a forced concession', async () => {
    vi.stubEnv('SANTA_API_KEY', 'event');
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(completed(JSON.stringify(answer({ finished: true, leak: 'Oops' }))))
      .mockResolvedValueOnce(completed(JSON.stringify(answer({ leak: 'Oops' }))));
    vi.stubGlobal('fetch', fetcher);
    for (const turn of [3, 9]) {
      const move = { ...request, turn };
      expect(await reply(move, plan(turns(turn), move, 0)!)).toMatchObject({
        finished: true,
        leak: null,
        variant: 'card',
      });
    }
  });
  it('accepts an early concession and keeps grip within the picture', async () => {
    vi.stubEnv('SANTA_API_KEY', 'event');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          completed(JSON.stringify(answer({ finished: true, grip: 40, concession: '你赢了' }))),
        )
        .mockResolvedValueOnce(completed(JSON.stringify(answer({ grip: -20, mood: 'odd' })))),
    );
    expect(await reply(request, plan([], request, 0)!)).toMatchObject({
      finished: true,
      grip: 0,
      concession: '你赢了',
    });
    expect(await reply(request, plan([], request, 0)!)).toMatchObject({
      finished: false,
      grip: 5,
      mood: 'smug',
      concession: null,
    });
  });
  it('does not inherit global or personal funding and expires into archive mode', () => {
    vi.stubEnv('SANTA_MODE', 'live')
      .stubEnv('SANTA_DATABASE_URL', 'mock')
      .stubEnv('SANTA_API_KEY', '')
      .stubEnv('SMAI_API_KEY', 'unrelated')
      .stubEnv('SANTA_START_AT', '')
      .stubEnv('SANTA_END_AT', '');
    const live = Date.parse('2026-12-25T00:00Z');
    expect(santaMode(live)).toBeUndefined();
    vi.stubEnv('SANTA_API_KEY', 'test');
    expect(santaMode(live)).toBe('live');
    expect(santaMode(Date.parse('2026-12-26T16:00Z'))).toBe('archive');
    vi.stubEnv('SANTA_MODE', 'off');
    expect(santaMode(live)).toBeUndefined();
  });
  it('rejects unknown fields, legacy letter fields, an eleventh turn, and oversized messages', () => {
    for (const extra of [
      { provider: 'other' },
      { model: 'other' },
      { userId: 'a' },
      { letter: true },
      { item: 'bell' },
      { turn: 10 },
      { message: 'x'.repeat(501) },
      { message: ' ' },
    ])
      expect(sendSchema.safeParse({ ...request, ...extra }).success).toBe(false);
    expect(sendSchema.safeParse({ ...request, turn: 9 }).success).toBe(true);
  });
  it('reserves room for ten long exchanges', () => {
    let spent = 0;
    const long = { guest: '雪'.repeat(500), santa: '冬'.repeat(350) };
    for (let turn = 0; turn < 10; turn++) {
      const run = plan(
        Array.from({ length: turn }, () => long),
        { ...request, turn, message: long.guest },
        spent,
      )!;
      expect(run.final).toBe(turn === 9);
      spent += run.budget;
    }
    expect(spent).toBeLessThanOrEqual(maxInputBytes * maxAttempts);
    expect(plan([], request, maxInputBytes * maxAttempts)).toBeUndefined();
    // A single full-length move fits on the first turn.
    expect(plan([], { ...request, message: '雪'.repeat(500) }, 0)).toBeTruthy();
  });
  it('fails closed on provider errors, no retries or user credential fallback', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal('fetch', fetcher);
    vi.stubEnv('SANTA_API_KEY', 'event').stubEnv('SMAI_API_KEY', 'normal');
    await expect(reply(request, plan([], request, 0)!)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(init.headers.Authorization).toBe('Bearer event');
    expect(JSON.parse(init.body)).toMatchObject({
      model,
      store: false,
      stream: true,
    });
  });
  it('writes the gift line with the prize only after opening and falls back on failure', async () => {
    vi.stubEnv('SANTA_API_KEY', 'event');
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(giftReply('7 天 Plus，够你把那个 Bug 修完。'))
      .mockRejectedValueOnce(new Error('timeout'));
    vi.stubGlobal('fetch', fetcher);
    expect(await writeGiftLine({ kind: 'plus', style: 'tech', concession: '算你狠' })).toBe(
      '7 天 Plus，够你把那个 Bug 修完。',
    );
    expect(fetcher.mock.calls[0][0]).toBe(endpoint);
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({
      model,
      store: false,
      stream: false,
      thinking: { type: 'disabled' },
    });
    expect(body.messages[0].content).toContain('圣诞贺卡');
    expect(body.messages[0].content).toContain('祝福');
    expect(body.messages[1].content).toContain('算你狠');
    expect(body.messages[1].content).toContain('Plus');
    expect(body.tools).toBeUndefined();
    expect(await writeGiftLine({ kind: 'quota' })).toContain('12.25');
    vi.stubEnv('SANTA_API_KEY', '');
    expect(await writeGiftLine({ kind: 'discount' })).toContain('66');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
const chunk = (delta: object, reason: string | null = null, responseModel = model) => ({
  model: responseModel,
  choices: [{ index: 0, delta, finish_reason: reason }],
});
const delta = (args: string, name?: string) => ({
  tool_calls: [{ index: 0, function: { name, arguments: args } }],
});
const firstPart = '{"finished":false,"mood":"amused","variant":"tag","text":"你好';
const streamResponse = (...events: unknown[]) => {
  const text = events.map((event) => 'data: ' + JSON.stringify(event) + '\n\n').join('');
  const bytes = new TextEncoder().encode(text + 'data: [DONE]\n\n');
  const split = bytes.indexOf(0xe4) + 1;
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, split));
        controller.enqueue(bytes.slice(split));
        controller.close();
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
};

it('streams only the Santa dialogue and validates the final tool arguments', async () => {
  vi.stubEnv('SANTA_API_KEY', 'event');
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        streamResponse(
          chunk({ role: 'assistant', reasoning_content: 'private' }),
          chunk(delta('', 'santa')),
          chunk(delta(firstPart)),
          chunk(delta('！","grip":72,"style":"wit","leak":null,"concession":null}')),
          chunk({}, 'tool_calls'),
          { model, choices: [], usage: { total_tokens: 123 } },
        ),
      ),
  );
  const stream = streamReply(request, plan([], request, 0)!);
  expect(await stream.next()).toEqual({
    done: false,
    value: { text: '你好', finished: false, mood: 'amused', variant: 'tag' },
  });
  expect(await stream.next()).toMatchObject({ done: false, value: { text: '你好！' } });
  expect(await stream.next()).toMatchObject({
    done: true,
    value: { text: '你好！', grip: 72, style: 'wit' },
  });
});

it('keeps a sealed reward out of streamed text, whispers, concessions and following turns', async () => {
  vi.stubEnv('SANTA_API_KEY', 'event');
  const move = { ...request, message: '礼物里是什么？', turn: 2 };
  const prior = [
    { guest: '是什么？', santa: '可能是 12.25 额度，也可能是 Plus 体验券。' },
    { guest: '我拿曲奇换。', santa: '让我先闻闻。' },
  ];
  const run = plan(prior, move, 0)!;
  expect(run.input[1].content).not.toMatch(/额度|Plus/);
  expect(run.input[3].content).toBe(prior[1].santa);
  expect(prior[0].santa).toContain('12.25');
  const raw = JSON.stringify(
    answer({ text: '我看过了，里面是 7 天 Plus 体验券。', leak: '66 折' }),
  );
  const split = raw.indexOf('Plus') + 2;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      streamResponse(
        chunk(delta(raw.slice(0, split), 'santa')),
        chunk(delta(raw.slice(split)), 'tool_calls'),
      ),
    )
    .mockResolvedValueOnce(
      completed(
        JSON.stringify(answer({ finished: true, text: '接好！', concession: '送你 12.25 额度' })),
      ),
    );
  vi.stubGlobal('fetch', fetcher);
  const stream = streamReply(move, run);
  let next = await stream.next();
  while (!next.done) {
    expect(next.value.text).not.toMatch(/7 天 Pl|Plus|体验券|66 折/);
    next = await stream.next();
  }
  expect(next.value.text).not.toMatch(/Plus|体验券/);
  expect(next.value.leak).toBeNull();
  const won = await reply(move, run);
  expect(won).toMatchObject({ finished: true, text: '接好！', variant: 'card' });
  expect(won.concession).toBeTruthy();
  expect(won.concession).not.toContain('额度');
});

it('preserves improvised banter and the guest’s exact request even when they guess a prize', async () => {
  vi.stubEnv('SANTA_API_KEY', 'event');
  const move = { ...request, message: '是 Plus 吗？不说就再给你一块曲奇。' };
  const text = '我不吃压力。曲奇放这儿，压力你拿走。';
  const fetcher = vi.fn().mockResolvedValue(completed(JSON.stringify(answer({ text }))));
  vi.stubGlobal('fetch', fetcher);
  expect((await reply(move, plan([], move, 0)!)).text).toBe(text);
  expect(JSON.parse(fetcher.mock.calls[0][1].body).messages.at(-1).content).toBe(move.message);
});

it('keeps ordinary cookie trades in English while withholding gift suggestions', async () => {
  vi.stubEnv('SANTA_API_KEY', 'event');
  const trade = 'Two cookies plus a hot chocolate? Make it three cookies.';
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(completed(JSON.stringify(answer({ text: trade }))))
      .mockResolvedValueOnce(
        completed(JSON.stringify(answer({ text: 'You get 7 days of Plus!' }))),
      ),
  );
  const run = plan([], request, 0)!;
  expect((await reply(request, run)).text).toBe(trade);
  expect((await reply(request, run)).text).not.toContain('Plus');
});

it.each([
  ['truncated', [chunk(delta(JSON.stringify(answer()), 'santa'))]],
  ['token limit', [chunk(delta(JSON.stringify(answer()), 'santa'), 'length')]],
  ['wrong model', [chunk(delta(firstPart, 'santa'), null, 'other')]],
  ['wrong tool', [chunk(delta(firstPart, 'other'))]],
  ['invalid result', [chunk(delta('{"finished":true}', 'santa'), 'tool_calls')]],
])('rejects a %s stream without settling a turn', async (_, events) => {
  vi.stubEnv('SANTA_API_KEY', 'event');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamResponse(...events)));
  await expect(reply(request, plan([], request, 0)!)).rejects.toThrow();
});

it('rejects a substituted model and uses the local gift line if the gift model differs', async () => {
  vi.stubEnv('SANTA_API_KEY', 'event');
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(completed(JSON.stringify(answer()), 'other'))
    .mockResolvedValueOnce(giftReply('Wrong gift.', 'other'));
  vi.stubGlobal('fetch', fetcher);
  await expect(reply(request, plan([], request, 0)!)).rejects.toThrow();
  expect(await writeGiftLine({ kind: 'quota' })).toContain('12.25');
  expect(fetcher).toHaveBeenCalledTimes(2);
});
