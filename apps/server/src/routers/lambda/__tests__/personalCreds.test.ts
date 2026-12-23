import { randomBytes } from 'node:crypto';

import { requiredApiKeyScopeForTrpc } from '@lobechat/const';
import { getTestDB } from '@lobechat/database/test-utils';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { users } from '@/database/schemas';

import { personalCredsRouter } from '../personalCreds';

const settings = vi.hoisted(() => ({
  source: undefined as string | undefined,
  secret: '',
  db: vi.fn(),
}));
vi.mock('@/database/core/db-adaptor', () => ({ getServerDB: settings.db }));
vi.mock('@/config/db', async (original) => ({
  ...(await original<object>()),
  getServerDBConfig: () => ({ KEY_VAULTS_SECRET: settings.secret }),
}));
vi.mock('@/server/services/personalVault/source', () => ({
  usesPersonalVault: (ws?: string) => !ws && settings.source !== 'market',
}));
vi.mock('@/server/services/personalVault/connector', () => ({
  approveConnector: vi.fn(),
  previewConnector: vi.fn(),
}));

const caller = (ctx: Record<string, unknown> = {}) =>
  personalCredsRouter.createCaller({ userId: 'person', ...ctx } as never);
beforeAll(async () => {
  settings.secret = randomBytes(32).toString('base64');
  const db = await getTestDB();
  await db.insert(users).values([{ id: 'person' }, { id: 'another' }]);
  settings.db.mockResolvedValue(db);
});

describe('personalCreds', () => {
  it('allows the same person across browser, Desktop and mobile without ever returning the stored fields', async () => {
    const input = {
      key: 'sample',
      name: 'Example',
      type: 'kv-env' as const,
      values: { TEST_FIELD: randomBytes(12).toString('hex') },
    };
    const result = await caller().createKV(input);
    expect(result).toMatchObject({ name: input.name, key: input.key });
    expect(Object.keys(result).sort()).toEqual([
      'createdAt',
      'description',
      'id',
      'key',
      'name',
      'type',
      'updatedAt',
    ]);
    for (const app of ['lobehub-desktop', 'lobot-mobile']) {
      const client = caller({ oidcClientId: app, oidcAuth: { sub: 'person' } });
      expect((await client.list()).data).toEqual([result]);
    }
    await expect(caller().createKV(input)).rejects.toMatchObject({ code: 'CONFLICT' });
    const other = caller({ userId: 'another' });
    expect((await other.list()).data).toEqual([]);
    await expect(other.update({ id: result.id, values: input.values })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(other.delete({ id: result.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await caller().update({ id: result.id, name: 'Updated' });
    await caller().delete({ id: result.id });
    expect((await caller().list()).data).toEqual([]);
  });

  it.each([
    { userId: null },
    { apiKeyScopes: null },
    { apiKeyScopes: ['*'] },
    { apiKeyScopes: ['agent:read'] },
    { workspaceId: 'workspace' },
    { oidcAuth: { sub: 'person' }, oidcClientId: 'lobehub-cli' },
    { oidcAuth: { sub: 'person', purpose: 'automation' }, oidcClientId: 'lobehub-desktop' },
  ])('keeps non-personal sessions away from metadata and approval', async (ctx) => {
    await expect(caller(ctx).list()).rejects.toMatchObject({
      code: ctx.userId === null ? 'UNAUTHORIZED' : 'FORBIDDEN',
    });
    await expect(
      caller(ctx).approveConnector({ messageId: 'msg', requestDigest: '0'.repeat(64) }),
    ).rejects.toMatchObject({ code: ctx.userId === null ? 'UNAUTHORIZED' : 'FORBIDDEN' });
  });

  it('rejects a missing encryption key with a fixed error and no plaintext fallback', async () => {
    const saved = settings.secret;
    settings.secret = '';
    try {
      await expect(
        caller().createKV({ name: 'No key', type: 'kv-env', values: { EXAMPLE: 'synthetic' } }),
      ).rejects.toMatchObject({
        code: 'PRECONDITION_FAILED',
        message: 'Personal vault encryption is not configured',
      });
      expect((await caller().list()).data).toEqual([]);
    } finally {
      settings.secret = saved;
    }
  });

  it('keeps database exceptions and their bound values out of the tRPC error', async () => {
    settings.db.mockResolvedValueOnce({
      transaction: async () => {
        throw new Error('synthetic database parameters');
      },
    });
    const error = await caller()
      .createKV({ name: 'Test', type: 'kv-env', values: { EXAMPLE: 'synthetic' } })
      .catch((e) => e);
    expect(error).toMatchObject({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Personal vault unavailable',
    });
    expect(error.cause).toBeUndefined();
  });

  it('refuses personal methods after rollback', async () => {
    settings.source = 'market';
    try {
      await expect(caller().list()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    } finally {
      settings.source = undefined;
    }
  });

  it('blocks all personal procedures for scoped API keys', () => {
    for (const path of Object.keys(personalCredsRouter._def.procedures))
      expect(requiredApiKeyScopeForTrpc('personalCreds.' + path, 'mutation')).toEqual({
        blocked: true,
      });
  });
});
