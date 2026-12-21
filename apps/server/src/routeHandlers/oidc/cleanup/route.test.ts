import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { POST } from './route';

const { getUserAuth, where } = vi.hoisted(() => ({ getUserAuth: vi.fn(), where: vi.fn() }));
vi.mock('@lobechat/utils/server', () => ({ getUserAuth }));
vi.mock('@/database/server', () => ({ serverDB: { delete: () => ({ where }) } }));

const post = (clientId: string) =>
  POST(
    new Request('https://example.org/oidc/cleanup', {
      body: JSON.stringify({ clientId, userId: 'another-user' }),
      method: 'POST',
    }),
  );

describe('native client cleanup', () => {
  beforeEach(() => {
    getUserAuth.mockResolvedValue({ userId: 'session-owner' });
    where.mockReset().mockResolvedValue({ rowCount: 1 });
  });

  it('rejects unauthenticated requests and unknown clients before any deletion', async () => {
    getUserAuth.mockResolvedValueOnce({});
    expect((await post('lobehub-desktop')).status).toBe(401);
    expect((await post('unlisted')).status).toBe(403);
    expect((await post('')).status).toBe(400);
    expect(where).not.toHaveBeenCalled();
  });

  it.each(['lobehub-desktop', 'lobehub-mobile'])(
    'scopes all four deletes to the session owner and %s',
    async (client) => {
      const response = await post(client);
      expect(await response.json()).toEqual({
        cleaned: { accessTokens: 1, authCodes: 1, grants: 1, refreshTokens: 1 },
        success: true,
      });
      expect(where).toHaveBeenCalledTimes(4);
      const dialect = new PgDialect();
      for (const [filter] of where.mock.calls) {
        const { params, sql } = dialect.sqlToQuery(filter);
        expect(params).toEqual([client, 'session-owner']);
        expect(sql).toMatch(/"client_id" = \$1 and .*"user_id" = \$2/);
      }
    },
  );
});
