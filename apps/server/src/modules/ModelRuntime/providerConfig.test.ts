// @vitest-environment node
import { AgentRuntimeErrorType, ChatErrorType } from '@lobechat/types';
import { describe, expect, it, vi } from 'vitest';

const getAiProviderById = vi.hoisted(() => vi.fn());
const decrypt = vi.hoisted(() => vi.fn());

vi.mock('../KeyVaultsEncrypt', () => ({
  KeyVaultsGateKeeper: { getUserKeyVaults: decrypt },
}));
vi.mock('@/server/globalConfig', () => ({
  getServerAiProviderConfig: vi.fn(),
}));
vi.mock('@/envs/llm', () => ({
  getLLMConfig: vi.fn(() => ({})),
}));
vi.mock('@/database/models/aiProvider', () => ({
  AiProviderModel: class {
    getAiProviderById = getAiProviderById;
  },
}));

const { initModelRuntimeFromDB, resolveProviderResponseApiMode } = await import('./index');

describe('provider config sharing in ModelRuntime', () => {
  it('resolves the response api mode from the shared provider config without a database read', async () => {
    getAiProviderById.mockReset();

    await expect(
      resolveProviderResponseApiMode({} as never, 'user-1', 'openai', undefined, async () => ({
        config: { enableResponseApi: true },
      })),
    ).resolves.toBe('responses');
    expect(getAiProviderById).not.toHaveBeenCalled();
  });

  it('never fails response api mode resolution when the shared read throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      resolveProviderResponseApiMode({} as never, 'user-1', 'openai', undefined, async () => {
        throw new Error('db down');
      }),
    ).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('throws when the shared provider config read fails before runtime initialization', async () => {
    const error = new Error('db down');

    await expect(
      initModelRuntimeFromDB({} as never, 'user-1', 'smai', undefined, async () => {
        throw error;
      }),
    ).rejects.toBe(error);
  });

  it('initializes a custom provider from the encrypted snapshot without another lookup', async () => {
    getAiProviderById.mockClear();
    decrypt.mockResolvedValueOnce({ apiKey: 'test-key', baseURL: 'https://example.org/v1' });

    await expect(
      initModelRuntimeFromDB({} as never, 'user-1', 'private', undefined, async () => ({
        keyVaults: 'encrypted',
        source: 'custom' as const,
      })),
    ).resolves.toBeDefined();
    expect(decrypt).toHaveBeenCalledWith('encrypted', 'user-1');
    expect(getAiProviderById).not.toHaveBeenCalled();
  });

  it('rejects a non-custom row even if its credentials are valid', async () => {
    decrypt.mockResolvedValueOnce({ apiKey: 'test-key', baseURL: 'https://example.org/v1' });
    await expect(
      initModelRuntimeFromDB({} as never, 'user-1', 'private', undefined, async () => ({
        keyVaults: 'encrypted',
        source: 'builtin' as const,
      })),
    ).rejects.toMatchObject({ errorType: ChatErrorType.BadRequest });
  });

  it('rejects unreadable shared credentials before using deployment keys', async () => {
    decrypt.mockRejectedValueOnce(new Error('decryption failed'));
    await expect(
      initModelRuntimeFromDB({} as never, 'user-1', 'smai', undefined, async () => ({
        keyVaults: 'encrypted',
      })),
    ).rejects.toMatchObject({ errorType: AgentRuntimeErrorType.InvalidProviderAPIKey });
  });
});
