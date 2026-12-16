// @vitest-environment node
import { ChatErrorType } from '@lobechat/types';
import { describe, expect, it, vi } from 'vitest';

import { initModelRuntimeFromDB } from './index';

const read = vi.hoisted(() => vi.fn());
vi.mock('@/database/models/aiProvider', () => ({
  AiProviderModel: class {
    getAiProviderById = read;
  },
}));

describe('managed user provider credentials', () => {
  it('does not provision removed providers', async () => {
    await expect(initModelRuntimeFromDB({} as never, 'user', 'openai')).rejects.toMatchObject({
      errorType: ChatErrorType.BadRequest,
    });
    expect(read).not.toHaveBeenCalled();
  });
  it('only accepts scoped custom rows and requires a user key', async () => {
    read.mockResolvedValueOnce({ source: 'builtin' });
    await expect(initModelRuntimeFromDB({} as never, 'user', 'private')).rejects.toMatchObject({
      errorType: ChatErrorType.BadRequest,
    });
    read.mockResolvedValueOnce({ source: 'custom', keyVaults: { baseURL: 'https://example.org' } });
    await expect(initModelRuntimeFromDB({} as never, 'user', 'private')).rejects.toMatchObject({
      errorType: 'InvalidProviderAPIKey',
    });
  });
  it.each(['smai', 'newapi'])(
    'fails before using deployment credentials for %s',
    async (provider) => {
      read.mockResolvedValueOnce({ keyVaults: { baseURL: 'https://example.org' } });
      await expect(initModelRuntimeFromDB({} as never, 'user', provider)).rejects.toMatchObject({
        errorType: 'InvalidProviderAPIKey',
      });
    },
  );
});
