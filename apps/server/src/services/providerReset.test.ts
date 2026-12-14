// @vitest-environment node
import { createRequire } from 'node:module';

import { afterAll, beforeAll, expect, it } from 'vitest';

import { KeyVaultsGateKeeper } from '../modules/KeyVaultsEncrypt';
import { resetProviders, type ResetQuery } from './providerReset';

// Use the database workspace's installed test engine without opening a server connection.
const { PGlite } = createRequire(
  new URL('../../../../packages/database/package.json', import.meta.url),
)('@electric-sql/pglite');
const db = new PGlite();
const query: ResetQuery = (sql, args) => db.query(sql, args);
let gate: KeyVaultsGateKeeper;
let encrypted: string;

beforeAll(async () => {
  gate = new KeyVaultsGateKeeper(
    await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]),
  );
  encrypted = await gate.encrypt(
    JSON.stringify({ apiKey: 'original', baseURL: 'https://example.org' }),
  );
  await db.exec(`
    CREATE TABLE ai_providers (_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), id text, source text, user_id text, workspace_id text, key_vaults text, updated_at timestamptz);
    CREATE TABLE ai_models (provider_id text,user_id text,workspace_id text,source text);
    CREATE TABLE agents (provider text,user_id text,workspace_id text);
    INSERT INTO ai_providers (id,source,user_id,workspace_id) VALUES
      ('smai','builtin','u',null),('newapi','builtin','v','team'),('openai','builtin','v',null),
      ('openai','custom','u',null),('mine','custom','u','team'),('other','builtin','v',null);
    INSERT INTO ai_models VALUES ('openai','u',null,'remote'),('openai','v',null,'custom'),
      ('mine','v','team','builtin'),('mine','u','another','remote'),('smai','u',null,'custom');
    INSERT INTO agents VALUES ('mine','v','team');
  `);
  await query('UPDATE ai_providers SET key_vaults=$1', [encrypted]);
}, 30000);
afterAll(async () => db.close());

it('previews, refuses ambiguous records, rolls back failures and preserves newly entered keys', async () => {
  const preview = await resetProviders(query, gate);
  expect(preview).toMatchObject({
    applied: false,
    keys: { smai: 1, newapi: 1, openai: 1 },
    customProviders: 2,
    customModels: 2,
    referencedAgents: 1,
  });
  expect(JSON.stringify(preview)).not.toContain('original');
  for (const [plaintext, invalidVaults] of [
    ['', 0],
    ['  ', 0],
    ['{', 1],
    ['null', 1],
  ] as const) {
    const value = await gate.encrypt(plaintext);
    await query("UPDATE ai_providers SET key_vaults=$1 WHERE id='smai'", [value]);
    expect(await resetProviders(query, gate)).toMatchObject({
      invalidVaults,
      keys: { smai: 0 },
    });
  }
  await query("UPDATE ai_providers SET key_vaults=$1 WHERE id='smai'", [encrypted]);
  expect(
    (await query('SELECT 1 FROM ai_providers WHERE key_vaults=$1', [encrypted])).rows,
  ).toHaveLength(6);
  await query(
    "INSERT INTO ai_providers (id,source,user_id,workspace_id) VALUES ('mine','builtin','v','team')",
  );
  expect(await resetProviders(query, gate, true)).toMatchObject({ ambiguous: 1, applied: false });
  await query("DELETE FROM ai_providers WHERE id='mine' AND source='builtin'");
  await query("UPDATE ai_providers SET key_vaults='bad' WHERE id='smai'");
  expect(await resetProviders(query, gate, true)).toMatchObject({
    invalidVaults: 1,
    applied: false,
  });
  await query("UPDATE ai_providers SET key_vaults=$1 WHERE id='smai'", [encrypted]);
  await expect(
    resetProviders(
      async (sql, args) => {
        if (sql.includes('INSERT INTO public.smai_provider_resets'))
          throw new Error('simulate late failure');
        return query(sql, args);
      },
      gate,
      true,
    ),
  ).rejects.toThrow('Provider reset failed');
  expect(
    (await query('SELECT 1 FROM ai_providers WHERE key_vaults=$1', [encrypted])).rows,
  ).toHaveLength(6);
  expect((await query('SELECT 1 FROM ai_models')).rows).toHaveLength(5);
  expect(await resetProviders(query, gate, true)).toMatchObject({
    applied: true,
    customModels: 2,
    customProviders: 2,
  });
  expect((await query('SELECT provider_id FROM ai_models ORDER BY provider_id')).rows).toEqual([
    { provider_id: 'mine' },
    { provider_id: 'openai' },
    { provider_id: 'smai' },
  ]);
  const { rows } = await query('SELECT id,key_vaults FROM ai_providers');
  expect(rows).toHaveLength(4);
  for (const row of rows) {
    if (row.id === 'other') expect(row.key_vaults).toBe(encrypted);
    else
      expect(JSON.parse((await gate.decrypt(row.key_vaults)).plaintext)).toEqual({
        baseURL: 'https://example.org',
      });
  }
  const fresh = await gate.encrypt(JSON.stringify({ apiKey: 'fresh' }));
  await query("UPDATE ai_providers SET key_vaults=$1 WHERE id='smai'", [fresh]);
  expect(await resetProviders(query, gate, true)).toMatchObject({
    alreadyApplied: true,
    applied: false,
  });
  expect(
    (await query("SELECT key_vaults FROM ai_providers WHERE id='smai'")).rows[0].key_vaults,
  ).toBe(fresh);
}, 30000);
