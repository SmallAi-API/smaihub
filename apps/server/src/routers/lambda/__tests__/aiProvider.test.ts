// @vitest-environment node
import type * as BusinessConst from '@lobechat/business-const';
import { OFFICIAL_PROVIDER_DISABLE_ERROR } from '@lobechat/business-const';
import { RequestTrigger } from '@lobechat/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AiModelModel } from '@/database/models/aiModel';
import { AiProviderModel } from '@/database/models/aiProvider';
import { AiInfraRepos } from '@/database/repositories/aiInfra';
import { getServerGlobalConfig } from '@/server/globalConfig';
import { KeyVaultsGateKeeper } from '@/server/modules/KeyVaultsEncrypt';
import { initModelRuntimeFromDB } from '@/server/modules/ModelRuntime';
import { type AiProviderDetailItem, type AiProviderRuntimeState } from '@/types/aiProvider';

import { aiProviderRouter } from '../aiProvider';

const mockGetHiddenBuiltinModelsForUser = vi.hoisted(() => vi.fn());

vi.mock('@/business/server/aiProvider', () => ({
  getHiddenBuiltinModelsForUser: mockGetHiddenBuiltinModelsForUser,
  getModelRedirects: vi.fn(async () => ({})),
}));
vi.mock('@/server/globalConfig');
vi.mock('@/server/modules/KeyVaultsEncrypt');
vi.mock('@/database/repositories/aiInfra');
vi.mock('@/database/models/aiModel');
vi.mock('@/database/models/aiProvider');
vi.mock('@/database/models/user');
vi.mock('@/server/modules/ModelRuntime', () => ({
  initModelRuntimeFromDB: vi.fn(),
}));

const resolveProviderRelay = vi.hoisted(() => vi.fn());
vi.mock('@/server/modules/AgentRuntime/llmRelay/resolveLlmExecutionSite', () => ({
  resolveProviderRelay,
}));
// A deployment that can relay (Agent Gateway + Redis); one that cannot keeps
// calling the provider from the server.
vi.mock('@/server/modules/AgentRuntime/redis', () => ({ getAgentRuntimeRedisClient: () => ({}) }));
vi.mock('@/server/modules/AgentRuntime/factory', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createStreamEventManager: () => ({ openLlmRelayChannel: vi.fn(), sendLlmExecute: vi.fn() }),
}));
vi.mock('@lobechat/business-const', async () => {
  const actual = await vi.importActual<typeof BusinessConst>('@lobechat/business-const');

  return {
    ...actual,
    BRANDING_PROVIDER: 'lobehub',
    ENABLE_BUSINESS_FEATURES: true,
    isOfficialProvider: (id: string) => id === 'lobehub',
  };
});

describe('aiProviderRouter', () => {
  const mockUserId = 'test-user-id';
  const mockProviderId = 'newapi';
  const mockEncrypt = vi.fn();
  const mockDecrypt = vi.fn();

  const mockGateKeeper = {
    encrypt: mockEncrypt,
    decrypt: mockDecrypt,
  };

  const mockProviderDetail: AiProviderDetailItem = {
    id: mockProviderId,
    name: 'Test Provider',
    enabled: true,
    description: 'Test Description',
    source: 'custom',
    settings: {},
  };

  const mockRuntimeState: AiProviderRuntimeState = {
    enabledAiModels: [],
    enabledAiProviders: [],
    enabledChatAiProviders: [],
    enabledImageAiProviders: [],
    enabledVideoAiProviders: [],
    runtimeConfig: {},
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetHiddenBuiltinModelsForUser.mockResolvedValue([]);
    // Keep the automock default (no configs) so a per-test override doesn't leak
    vi.mocked(AiModelModel).prototype.getAllModelReasoningConfigs = vi.fn();

    vi.mocked(getServerGlobalConfig).mockReturnValue({
      aiProvider: {},
    } as any);

    vi.mocked(KeyVaultsGateKeeper.initWithEnvKey).mockResolvedValue(mockGateKeeper as any);
  });

  const createMockContext = () => ({
    userId: mockUserId,
  });

  describe('checkProviderConnectivity', () => {
    it('should pass api trigger metadata to the runtime connectivity check', async () => {
      const mockChat = vi.fn().mockResolvedValue(new Response('{}'));
      const mockGetDetail = vi
        .fn()
        .mockResolvedValue({ ...mockProviderDetail, checkModel: 'gpt-4' });

      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = mockGetDetail;
      vi.mocked(initModelRuntimeFromDB).mockResolvedValue({ chat: mockChat } as any);

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.checkProviderConnectivity({ id: mockProviderId });

      expect(result).toEqual({ model: 'gpt-4', ok: true });
      expect(mockChat).toHaveBeenCalledWith(
        {
          messages: [{ content: 'Hi', role: 'user' }],
          model: 'gpt-4',
          stream: false,
          temperature: 0,
        },
        {
          metadata: { trigger: RequestTrigger.Api },
        },
      );
    });

    // A relayed check streams even with `stream: false`: the device's provider
    // failure is an `error` event in a 200 body, not an error status.
    it('reports a provider error carried in the response stream as a failed check', async () => {
      const body = 'event: error\ndata: {"errorType":"OllamaServiceUnavailable"}\n\n';
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi
        .fn()
        .mockResolvedValue({ ...mockProviderDetail, checkModel: 'gpt-4' });
      vi.mocked(initModelRuntimeFromDB).mockResolvedValue({
        chat: vi.fn().mockResolvedValue(new Response(body)),
      } as any);

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.checkProviderConnectivity({ id: mockProviderId });

      expect(result).toEqual({
        error: 'ConnectionCheckFailed',
        model: 'gpt-4',
        ok: false,
      });
    });

    it('reports a device-only provider checked with no browser tab attached (CLI)', async () => {
      resolveProviderRelay.mockResolvedValueOnce({ runtimeProvider: 'ollama' });
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi
        .fn()
        .mockResolvedValue({ ...mockProviderDetail, checkModel: 'qwen3:1.7b' });

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.checkProviderConnectivity({ id: 'newapi' });

      expect(result).toEqual({
        error: 'ConnectionCheckFailed',
        errorType: 'ConnectionCheckFailed',
        model: 'qwen3:1.7b',
        ok: false,
      });
      expect(initModelRuntimeFromDB).not.toHaveBeenCalled();
    });

    it('never forwards an upstream error body that echoes credentials', async () => {
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi
        .fn()
        .mockResolvedValue(mockProviderDetail);
      vi.mocked(initModelRuntimeFromDB).mockResolvedValue({
        chat: vi.fn().mockResolvedValue(new Response('private-key', { status: 401 })),
      } as any);
      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.checkProviderConnectivity({ id: 'smai', model: 'test' });
      expect(result).toMatchObject({ ok: false, status: 401 });
      expect(JSON.stringify(result)).not.toContain('private-key');
    });

    describe('credentials check mode', () => {
      it('verifies a credentials-mode provider without a check model or chat', async () => {
        const mockChat = vi.fn();
        const mockCheckCredentials = vi.fn().mockResolvedValue({ balance: 100.5 });
        vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue({
          ...mockProviderDetail,
          id: 'newapi',
          settings: { checkMode: 'credentials' },
          source: 'builtin',
        });
        vi.mocked(initModelRuntimeFromDB).mockResolvedValue({
          chat: mockChat,
          checkCredentials: mockCheckCredentials,
        } as any);

        const caller = aiProviderRouter.createCaller(createMockContext());
        const result = await caller.checkProviderConnectivity({ id: 'newapi' });

        expect(result).toEqual({ balance: 100.5, ok: true });
        expect(mockCheckCredentials).toHaveBeenCalledTimes(1);
        expect(mockChat).not.toHaveBeenCalled();
      });

      it('reports a rejected key without the gateway message', async () => {
        vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue({
          ...mockProviderDetail,
          id: 'newapi',
          settings: { checkMode: 'credentials' },
          source: 'builtin',
        });
        vi.mocked(initModelRuntimeFromDB).mockResolvedValue({
          checkCredentials: vi.fn().mockRejectedValue({
            error: { code: 401, message: 'Unauthorized', provider: 'fal' },
            errorType: 'InvalidProviderAPIKey',
          }),
        } as any);

        const caller = aiProviderRouter.createCaller(createMockContext());
        const result = await caller.checkProviderConnectivity({ id: 'newapi' });

        expect(result).toEqual({
          error: 'InvalidProviderAPIKey',
          errorType: 'InvalidProviderAPIKey',
          ok: false,
        });
      });

      it('reports a missing key raised while building the runtime', async () => {
        vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue({
          ...mockProviderDetail,
          id: 'newapi',
          settings: { checkMode: 'credentials' },
          source: 'builtin',
        });
        vi.mocked(initModelRuntimeFromDB).mockRejectedValue({
          errorType: 'InvalidProviderAPIKey',
        });

        const caller = aiProviderRouter.createCaller(createMockContext());
        const result = await caller.checkProviderConnectivity({ id: 'newapi' });

        expect(result).toEqual({
          error: 'InvalidProviderAPIKey',
          errorType: 'InvalidProviderAPIKey',
          ok: false,
        });
      });

      it('honours checkMode stored on a provider detail', async () => {
        const mockCheckCredentials = vi.fn().mockResolvedValue({});
        vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi
          .fn()
          .mockResolvedValue({ ...mockProviderDetail, settings: { checkMode: 'credentials' } });
        vi.mocked(initModelRuntimeFromDB).mockResolvedValue({
          checkCredentials: mockCheckCredentials,
        } as any);

        const caller = aiProviderRouter.createCaller(createMockContext());
        const result = await caller.checkProviderConnectivity({ id: mockProviderId });

        expect(result).toEqual({ ok: true });
      });

      it('fails clearly when the runtime has no credential check', async () => {
        vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue({
          ...mockProviderDetail,
          id: 'newapi',
          settings: { checkMode: 'credentials' },
          source: 'builtin',
        });
        vi.mocked(initModelRuntimeFromDB).mockResolvedValue({
          checkCredentials: vi.fn().mockResolvedValue(undefined),
        } as any);

        const caller = aiProviderRouter.createCaller(createMockContext());
        const result = await caller.checkProviderConnectivity({ id: 'newapi' });

        expect(result).toEqual({
          error: 'This provider does not support a credential check.',
          ok: false,
        });
      });

      it('still chats when a model is passed explicitly', async () => {
        const mockChat = vi.fn().mockResolvedValue(new Response('{}'));
        const mockCheckCredentials = vi.fn();
        vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue({
          ...mockProviderDetail,
          id: 'newapi',
          settings: { checkMode: 'credentials' },
          source: 'builtin',
        });
        vi.mocked(initModelRuntimeFromDB).mockResolvedValue({
          chat: mockChat,
          checkCredentials: mockCheckCredentials,
        } as any);

        const caller = aiProviderRouter.createCaller(createMockContext());
        const result = await caller.checkProviderConnectivity({ id: 'newapi', model: 'x' });

        expect(result).toEqual({ model: 'x', ok: true });
        expect(mockCheckCredentials).not.toHaveBeenCalled();
      });
    });
  });

  describe('createAiProvider', () => {
    const custom = {
      id: 'my-proxy',
      name: 'Proxy',
      source: 'custom' as const,
      settings: { sdkType: 'openai' as const },
      keyVaults: { apiKey: 'test-secret', baseURL: 'https://example.org/v1' },
    };

    it('passes the custom vault to the current encryptor and returns only the id', async () => {
      const create = vi.fn().mockResolvedValue({ ...custom, keyVaults: 'encrypted' });
      vi.mocked(AiProviderModel).prototype.create = create;
      const caller = aiProviderRouter.createCaller(createMockContext());
      await expect(caller.createAiProvider(custom)).resolves.toBe(custom.id);
      expect(create).toHaveBeenCalledWith(expect.objectContaining(custom), mockEncrypt);
    });

    it('rejects SDKs that can fall back to deployment credentials', async () => {
      const caller = aiProviderRouter.createCaller(createMockContext());
      await expect(
        caller.createAiProvider({ ...custom, settings: { sdkType: 'bedrock' } }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('allows editing and clearing custom credentials without changing the managed providers', async () => {
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue(custom);
      const write = vi.fn();
      vi.mocked(AiProviderModel).prototype.updateConfig = write;
      const caller = aiProviderRouter.createCaller(createMockContext());
      for (const apiKey of ['replacement', '', null]) {
        const value = {
          fetchOnClient: false,
          keyVaults: { apiKey, baseURL: 'https://other.example.com/v1' },
        };
        await caller.updateAiProviderConfig({ id: custom.id, value });
        expect(write).toHaveBeenLastCalledWith(
          custom.id,
          value,
          mockEncrypt,
          KeyVaultsGateKeeper.getUserKeyVaults,
        );
      }
    });

    it.each([undefined, true, false])(
      'uses the saved custom key with client mode set to %s',
      async (fetchOnClient) => {
        const detail = { ...custom, fetchOnClient };
        vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue(detail);
        vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = vi.fn().mockResolvedValue({
          ...mockRuntimeState,
          enabledAiProviders: [{ id: custom.id, source: custom.source }],
          runtimeConfig: {
            [custom.id]: {
              config: {},
              fetchOnClient,
              keyVaults: custom.keyVaults,
              settings: custom.settings,
            },
          },
        });
        const caller = aiProviderRouter.createCaller(createMockContext());
        expect(await caller.getAiProviderById({ id: custom.id })).toMatchObject({
          fetchOnClient: fetchOnClient ?? true,
          keyVaults: custom.keyVaults,
        });
        const state = await caller.getAiProviderRuntimeState({});
        expect(state.runtimeConfig[custom.id]).toMatchObject({
          fetchOnClient: fetchOnClient ?? true,
          keyVaults: fetchOnClient === false ? {} : custom.keyVaults,
        });
      },
    );

    it('keeps custom credentials out of restricted API key responses', async () => {
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue(custom);
      const caller = aiProviderRouter.createCaller({ ...createMockContext(), apiKeyScopes: [] });
      await expect(caller.getAiProviderById({ id: custom.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await expect(caller.getAiProviderRuntimeState({})).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    });

    it.each(['openai', 'smai', 'newapi', 'all', '__proto__', 'constructor', 'bad/id'])(
      'reserves %s',
      async (id) => {
        const caller = aiProviderRouter.createCaller(createMockContext());
        await expect(caller.createAiProvider({ ...custom, id })).rejects.toMatchObject({
          code: 'BAD_REQUEST',
        });
      },
    );

    it('rejects builtin creation and missing or removed provider ids', async () => {
      vi.mocked(AiInfraRepos).prototype.getAiProviderList = vi.fn().mockResolvedValue([]);
      const caller = aiProviderRouter.createCaller(createMockContext());
      // @ts-expect-error Exercise runtime validation of an invalid external request.
      await expect(caller.createAiProvider({ ...custom, source: 'builtin' })).rejects.toMatchObject(
        { code: 'BAD_REQUEST' },
      );
      await expect(caller.getAiProviderById({ id: 'openai' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      await expect(
        caller.updateAiProviderOrder({
          sortMap: [
            { id: 'smai', sort: 1 },
            { id: 'private', sort: 2 },
          ],
        }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });
  });

  describe('getAiProviderById', () => {
    it.each(['smai', 'newapi'])('only exposes credential status for %s', async (id) => {
      const keyVaults = { apiKey: 'private-key', token: 'private-token' };
      const config = { config: {}, fetchOnClient: true, keyVaults, settings: {} };
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue({
        ...mockProviderDetail,
        ...config,
        id,
      });
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = vi.fn().mockResolvedValue({
        ...mockRuntimeState,
        runtimeConfig: { [id]: config },
      });
      const caller = aiProviderRouter.createCaller(createMockContext());
      const detail = await caller.getAiProviderById({ id });
      const runtime = await caller.getAiProviderRuntimeState({});
      const binding = await caller.getProviderBindingRuntime({ id });

      expect(JSON.stringify([detail, runtime, binding])).not.toContain('private-');
      expect(detail).toMatchObject({ hasApiKey: true, fetchOnClient: false });
      expect(detail?.keyVaults).toBeUndefined();
      expect(runtime.runtimeConfig[id]).toMatchObject({ fetchOnClient: false, keyVaults: {} });
      expect(binding.runtimeConfig?.keyVaults).toEqual({});
      expect(config.keyVaults.apiKey).toBe('private-key');
    });

    it('should get AI provider by id', async () => {
      const mockGetDetail = vi.fn().mockResolvedValue(mockProviderDetail);
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = mockGetDetail;

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getAiProviderById({ id: mockProviderId });

      expect(result).toEqual({ ...mockProviderDetail, fetchOnClient: false, hasApiKey: false });
      expect(mockGetDetail).toHaveBeenCalledWith(
        mockProviderId,
        KeyVaultsGateKeeper.getUserKeyVaults,
      );
    });
  });

  describe('getAiProviderList', () => {
    it('keeps only the two managed providers even with legacy rows', async () => {
      vi.mocked(AiInfraRepos).prototype.getAiProviderList = vi
        .fn()
        .mockResolvedValue(['smai', 'openai', 'newapi', 'private'].map((id) => ({ id })));
      const caller = aiProviderRouter.createCaller(createMockContext());
      expect(await caller.getAiProviderList()).toEqual([{ id: 'smai' }, { id: 'newapi' }]);
    });

    it('rejects an old form without a reset version before writing', async () => {
      const update = vi.fn();
      vi.mocked(AiProviderModel).prototype.updateConfig = update;
      const caller = aiProviderRouter.createCaller(createMockContext());
      await expect(
        caller.updateAiProviderConfig({
          id: 'smai',
          value: { keyVaults: { apiKey: 'old-test-value' } },
        }),
      ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
      expect(update).not.toHaveBeenCalled();
    });

    it('should get AI provider list', async () => {
      const mockList = [mockProviderDetail];
      const mockGetList = vi.fn().mockResolvedValue(mockList);
      vi.mocked(AiInfraRepos).prototype.getAiProviderList = mockGetList;

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getAiProviderList();

      expect(result).toEqual(mockList);
      expect(mockGetList).toHaveBeenCalled();
    });
  });

  describe('getAiProviderRuntimeState', () => {
    it('should get AI provider runtime state', async () => {
      const mockGetState = vi.fn().mockResolvedValue(mockRuntimeState);
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = mockGetState;

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getAiProviderRuntimeState({});

      expect(result).toEqual({
        ...mockRuntimeState,
        hiddenBuiltinModels: [],
        modelReasoningConfigs: {},
        modelRedirects: {},
        providerBindingAgentTypes: {},
      });
      const readVault = mockGetState.mock.calls[0][0];
      await expect(readVault('private-key')).resolves.toEqual({});
    });

    it('returns the personal reasoning configs alongside the runtime state', async () => {
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = vi
        .fn()
        .mockResolvedValue(mockRuntimeState);
      const modelReasoningConfigs = { 'newapi/gpt-5.6-sol': { reasoningEffort: 'high' } };
      vi.mocked(AiModelModel).prototype.getAllModelReasoningConfigs = vi
        .fn()
        .mockResolvedValue(modelReasoningConfigs);

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getAiProviderRuntimeState({});

      expect(result.modelReasoningConfigs).toEqual(modelReasoningConfigs);
    });

    it('should append user-scoped hidden builtin models without changing runtime state loading', async () => {
      const mockGetState = vi.fn().mockResolvedValue(mockRuntimeState);
      const hiddenBuiltinModels = [{ id: 'hidden-model', providerId: 'lobehub' }];
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = mockGetState;
      mockGetHiddenBuiltinModelsForUser.mockResolvedValue(hiddenBuiltinModels);

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getAiProviderRuntimeState({});

      expect(result).toEqual({
        ...mockRuntimeState,
        hiddenBuiltinModels,
        modelReasoningConfigs: {},
        modelRedirects: {},
        providerBindingAgentTypes: {},
      });
      expect(mockGetHiddenBuiltinModelsForUser).toHaveBeenCalledWith(mockUserId);
      expect(mockGetState).not.toHaveBeenCalledWith(KeyVaultsGateKeeper.getUserKeyVaults);
    });

    it('derives a secret-free provider binding capability map on the server', async () => {
      const anthropicProvider = { id: 'anthropic-custom', source: 'custom' as const };
      vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValue({
        ...anthropicProvider,
        keyVaults: { apiKey: 'anthropic-secret', baseURL: 'https://anthropic.example.com' },
      });
      const openaiProvider = { id: 'openai', source: 'builtin' as const };
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = vi.fn().mockResolvedValue({
        ...mockRuntimeState,
        enabledAiProviders: [anthropicProvider, openaiProvider],
        runtimeConfig: {
          'anthropic-custom': {
            config: {},
            keyVaults: {
              apiKey: 'anthropic-secret',
              baseURL: 'https://anthropic.example.com',
            },
            settings: { sdkType: 'anthropic' },
          },
          'openai': {
            config: {},
            keyVaults: { apiKey: 'openai-secret' },
            settings: { sdkType: 'openai' },
          },
        },
      });

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getAiProviderRuntimeState({});

      expect(Object.keys(result.providerBindingAgentTypes!)).toEqual([anthropicProvider.id]);
      expect(result.runtimeConfig).toEqual({
        [anthropicProvider.id]: {
          config: {},
          fetchOnClient: true,
          keyVaults: { apiKey: 'anthropic-secret', baseURL: 'https://anthropic.example.com' },
          settings: { sdkType: 'anthropic' },
        },
      });
      expect(result.enabledAiProviders).toEqual([anthropicProvider]);
      expect(JSON.stringify(result.providerBindingAgentTypes)).not.toContain('secret');
      expect(JSON.stringify(result.providerBindingAgentTypes)).not.toContain('example.com');
    });

    it('should remove hidden models and providers from the runtime state', async () => {
      const lobehubProvider = { id: 'newapi', source: 'builtin' as const };
      const openaiProvider = { id: 'smai', source: 'builtin' as const };
      const hiddenImageModel = {
        abilities: {},
        enabled: true,
        id: 'hidden-image',
        providerId: 'newapi',
        type: 'image' as const,
      };
      const visibleChatModel = {
        abilities: {},
        enabled: true,
        id: 'visible-chat',
        providerId: 'newapi',
        type: 'chat' as const,
      };
      const visibleImageModel = {
        abilities: {},
        enabled: true,
        id: 'visible-image',
        providerId: 'smai',
        type: 'image' as const,
      };
      const runtimeState: AiProviderRuntimeState = {
        enabledAiModels: [hiddenImageModel, visibleChatModel, visibleImageModel],
        enabledAiProviders: [lobehubProvider, openaiProvider],
        enabledChatAiProviders: [lobehubProvider],
        enabledImageAiProviders: [lobehubProvider, openaiProvider],
        enabledVideoAiProviders: [],
        runtimeConfig: {},
      };
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = vi
        .fn()
        .mockResolvedValue(runtimeState);
      mockGetHiddenBuiltinModelsForUser.mockResolvedValue([
        { id: 'hidden-image', providerId: 'newapi' },
      ]);

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getAiProviderRuntimeState({});

      expect(result.enabledAiModels).toEqual([visibleChatModel, visibleImageModel]);
      expect(result.enabledChatAiProviders).toEqual([lobehubProvider]);
      expect(result.enabledImageAiProviders).toEqual([openaiProvider]);
    });
  });

  describe('getProviderBindingRuntime', () => {
    it('returns binding metadata without credentials', async () => {
      const selectedRuntime = {
        config: {},
        keyVaults: { apiKey: 'selected-secret' },
        settings: { sdkType: 'anthropic' as const },
      };
      const otherRuntime = {
        config: {},
        keyVaults: { apiKey: 'other-secret' },
        settings: { sdkType: 'openai' as const },
      };
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = vi.fn().mockResolvedValue({
        ...mockRuntimeState,
        enabledAiProviders: [{ id: mockProviderId, source: 'custom' }],
        runtimeConfig: {
          [mockProviderId]: selectedRuntime,
          other: otherRuntime,
        },
      });

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getProviderBindingRuntime({ id: mockProviderId });

      expect(result).toMatchObject({
        enabled: true,
        enabledModels: [],
        runtimeConfig: { keyVaults: {} },
      });
      expect(JSON.stringify(result)).not.toContain('selected-secret');
      expect(JSON.stringify(result)).not.toContain('other-secret');
    });

    it('returns only the selected provider enabled models so Desktop main can validate the bound model', async () => {
      vi.mocked(AiInfraRepos).prototype.getAiProviderRuntimeState = vi.fn().mockResolvedValue({
        ...mockRuntimeState,
        enabledAiModels: [
          {
            abilities: { reasoning: true, vision: true },
            contextWindowTokens: 200_000,
            displayName: 'Claude Test',
            id: 'claude-test',
            maxOutput: 32_000,
            providerId: mockProviderId,
            type: 'chat',
          },
          { abilities: {}, id: 'embed-test', providerId: mockProviderId, type: 'embedding' },
          { abilities: {}, id: 'gpt-test', providerId: 'other', type: 'chat' },
        ],
        enabledAiProviders: [{ id: mockProviderId, source: 'custom' }],
        runtimeConfig: {
          [mockProviderId]: {
            config: {},
            keyVaults: { apiKey: 'selected-secret' },
            settings: { sdkType: 'anthropic' as const },
          },
        },
      });

      const caller = aiProviderRouter.createCaller(createMockContext());
      const result = await caller.getProviderBindingRuntime({ id: mockProviderId });

      expect(result.enabledModels).toEqual([
        {
          abilities: { reasoning: true, vision: true },
          contextWindowTokens: 200_000,
          displayName: 'Claude Test',
          id: 'claude-test',
          maxOutput: 32_000,
          providerId: mockProviderId,
          type: 'chat',
        },
        {
          abilities: { reasoning: undefined, vision: undefined },
          contextWindowTokens: undefined,
          displayName: undefined,
          id: 'embed-test',
          maxOutput: undefined,
          providerId: mockProviderId,
          type: 'embedding',
        },
      ]);
    });
  });

  describe('removeAiProvider', () => {
    it('should remove AI provider', async () => {
      const mockDelete = vi.fn();
      vi.mocked(AiProviderModel).prototype.delete = mockDelete;

      const caller = aiProviderRouter.createCaller(createMockContext());
      await caller.removeAiProvider({ id: mockProviderId });

      expect(mockDelete).toHaveBeenCalledWith(mockProviderId);
    });
  });

  describe('toggleProviderEnabled', () => {
    it('should toggle provider enabled state', async () => {
      const mockToggle = vi.fn();
      vi.mocked(AiProviderModel).prototype.toggleProviderEnabled = mockToggle;

      const caller = aiProviderRouter.createCaller(createMockContext());
      await caller.toggleProviderEnabled({
        id: mockProviderId,
        enabled: true,
      });

      expect(mockToggle).toHaveBeenCalledWith(mockProviderId, true);
    });

    it('should reject disabling the official provider', async () => {
      const mockToggle = vi.fn();
      vi.mocked(AiProviderModel).prototype.toggleProviderEnabled = mockToggle;

      const caller = aiProviderRouter.createCaller(createMockContext());

      await expect(
        caller.toggleProviderEnabled({
          enabled: false,
          id: 'lobehub',
        }),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
        message: OFFICIAL_PROVIDER_DISABLE_ERROR,
      });

      expect(mockToggle).not.toHaveBeenCalled();
    });
  });

  describe('updateAiProvider', () => {
    it('should update AI provider', async () => {
      const mockUpdate = vi.fn();
      vi.mocked(AiProviderModel).prototype.update = mockUpdate;

      const caller = aiProviderRouter.createCaller(createMockContext());
      await caller.updateAiProvider({
        id: mockProviderId,
        value: { name: 'Updated Provider' },
      });

      expect(mockUpdate).toHaveBeenCalledWith(mockProviderId, {
        name: 'Updated Provider',
      });
    });
  });

  describe('updateAiProviderConfig', () => {
    it.each(['', '   ', undefined])(
      'preserves the stored key when the input is %s',
      async (apiKey) => {
        const write = vi.fn();
        vi.mocked(AiProviderModel).prototype.updateConfig = write;
        const caller = aiProviderRouter.createCaller(createMockContext());
        await caller.updateAiProviderConfig({
          id: 'smai',
          resetVersion: 'smai-provider-reset-v1',
          value: { checkModel: 'model', keyVaults: { apiKey } },
        });
        expect(write.mock.calls[0][1].keyVaults).toBeUndefined();
      },
    );

    it('accepts a key from the new settings client', async () => {
      const write = vi.fn();
      vi.mocked(AiProviderModel).prototype.updateConfig = write;
      const caller = aiProviderRouter.createCaller(createMockContext());
      await caller.updateAiProviderConfig({
        id: 'smai',
        resetVersion: 'smai-provider-reset-v1',
        value: { keyVaults: { apiKey: 'new-test-key' } },
      });
      expect(write.mock.calls[0][1]).toEqual({ keyVaults: { apiKey: 'new-test-key' } });
    });

    it('forwards an explicit removal without returning the stored value', async () => {
      const write = vi.fn();
      vi.mocked(AiProviderModel).prototype.updateConfig = write;
      const caller = aiProviderRouter.createCaller(createMockContext());
      await caller.updateAiProviderConfig({
        id: 'newapi',
        resetVersion: 'smai-provider-reset-v1',
        value: { keyVaults: { apiKey: null } },
      });
      expect(write.mock.calls[0][1]).toEqual({ keyVaults: { apiKey: null } });
    });

    it('should update AI provider config', async () => {
      const mockUpdateConfig = vi.fn();
      vi.mocked(AiProviderModel).prototype.updateConfig = mockUpdateConfig;

      const caller = aiProviderRouter.createCaller(createMockContext());
      await caller.updateAiProviderConfig({
        id: mockProviderId,
        value: { checkModel: 'gpt-4' },
      });

      expect(mockUpdateConfig).toHaveBeenCalledWith(
        mockProviderId,
        { checkModel: 'gpt-4' },
        mockGateKeeper.encrypt,
        KeyVaultsGateKeeper.getUserKeyVaults,
      );
    });
  });

  describe('updateAiProviderOrder', () => {
    it('should update AI provider order', async () => {
      const mockUpdateOrder = vi.fn();
      vi.mocked(AiProviderModel).prototype.updateOrder = mockUpdateOrder;

      const sortMap = [{ id: mockProviderId, sort: 1 }];
      const caller = aiProviderRouter.createCaller(createMockContext());
      await caller.updateAiProviderOrder({ sortMap });

      expect(mockUpdateOrder).toHaveBeenCalledWith(sortMap);
    });
  });
});
