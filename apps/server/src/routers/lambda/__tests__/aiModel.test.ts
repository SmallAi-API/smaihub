import { ssrfSafeFetch } from '@lobechat/ssrf-safe-fetch';
import type * as ModelBank from 'model-bank';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AiModelModel } from '@/database/models/aiModel';
import { AiInfraRepos } from '@/database/repositories/aiInfra';

import { aiModelRouter } from '../aiModel';

const mockGetHiddenBuiltinModelsForUser = vi.hoisted(() => vi.fn());

vi.mock('@/business/server/aiProvider', () => ({
  getHiddenBuiltinModelsForUser: mockGetHiddenBuiltinModelsForUser,
  getModelRedirects: vi.fn(async () => ({})),
}));
vi.mock('model-bank', async (importOriginal) => {
  const actual = await importOriginal<typeof ModelBank>();
  return {
    ...actual,
    providerCardDeclaresEffort: (provider: string, model: string) =>
      (provider === 'newapi' && model === 'some-model') ||
      actual.providerCardDeclaresEffort(provider, model),
  };
});
vi.mock('@/database/models/aiModel');
vi.mock('@/database/models/user');
vi.mock('@/database/repositories/aiInfra');
vi.mock('@lobechat/ssrf-safe-fetch', () => ({ ssrfSafeFetch: vi.fn() }));
vi.mock('@/server/globalConfig', () => ({
  getServerGlobalConfig: vi.fn().mockReturnValue({
    aiProvider: {},
  }),
}));
vi.mock('@/server/modules/KeyVaultsEncrypt', () => ({
  KeyVaultsGateKeeper: {
    initWithEnvKey: vi.fn().mockResolvedValue({
      encrypt: vi.fn(),
      decrypt: vi.fn(),
    }),
  },
}));

describe('aiModelRouter', () => {
  const mockCtx = {
    userId: 'test-user',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetHiddenBuiltinModelsForUser.mockResolvedValue([]);
  });

  it('allows models for a custom provider in the current scope', async () => {
    vi.mocked(AiInfraRepos).prototype.getAiProviderDetail = vi.fn().mockResolvedValueOnce({
      id: 'private',
      source: 'custom',
    });
    const create = vi.fn().mockResolvedValue({ id: 'm' });
    vi.mocked(AiModelModel).prototype.findByIdAndProvider = vi.fn();
    vi.mocked(AiModelModel).prototype.create = create;
    const caller = aiModelRouter.createCaller(mockCtx);
    await expect(caller.createAiModel({ id: 'm', providerId: 'private' })).resolves.toBe('m');
    expect(create).toHaveBeenCalledOnce();
  });

  it('rejects model creation and batch writes for removed providers', async () => {
    const caller = aiModelRouter.createCaller(mockCtx);
    await expect(caller.createAiModel({ id: 'm', providerId: 'private' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(caller.batchUpdateAiModels({ id: 'openai', models: [] })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('should create ai model', async () => {
    const mockCreate = vi.fn().mockResolvedValue({ id: 'model-1' });
    const mockFindByIdAndProvider = vi.fn().mockResolvedValue(null);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        create: mockCreate,
        findByIdAndProvider: mockFindByIdAndProvider,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    const result = await caller.createAiModel({
      id: 'test-model',
      providerId: 'newapi',
    });

    expect(result).toBe('model-1');
    expect(mockFindByIdAndProvider).toHaveBeenCalledWith('test-model', 'newapi');
    expect(mockCreate).toHaveBeenCalledWith({
      id: 'test-model',
      providerId: 'newapi',
    });
  });

  it('should reject duplicate ai model before creating', async () => {
    const mockCreate = vi.fn();
    const mockFindByIdAndProvider = vi.fn().mockResolvedValue({ id: 'test-model' });
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        create: mockCreate,
        findByIdAndProvider: mockFindByIdAndProvider,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await expect(
      caller.createAiModel({
        id: 'test-model',
        providerId: 'newapi',
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Model "test-model" already exists',
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('should convert duplicate insert races to conflict errors', async () => {
    const duplicateError = Object.assign(new Error('failed query'), {
      cause: Object.assign(new Error('duplicate key'), {
        code: '23505',
        constraint: 'ai_models_id_provider_id_user_id_pk',
      }),
    });
    const mockCreate = vi.fn().mockRejectedValue(duplicateError);
    const mockFindByIdAndProvider = vi.fn().mockResolvedValue(null);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        create: mockCreate,
        findByIdAndProvider: mockFindByIdAndProvider,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await expect(
      caller.createAiModel({
        id: 'test-model',
        providerId: 'newapi',
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Model "test-model" already exists',
    });
  });

  it('should get ai model by id', async () => {
    const mockModel = {
      providerId: 'newapi',
      id: 'model-1',
      name: 'Test Model',
    };
    const mockFindById = vi.fn().mockResolvedValue(mockModel);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        findById: mockFindById,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    const result = await caller.getAiModelById({ id: 'model-1' });

    expect(result).toEqual(mockModel);
    expect(mockFindById).toHaveBeenCalledWith('model-1');
  });

  it('should get ai provider model list', async () => {
    const mockModelList = [
      { id: 'model-1', name: 'Model 1' },
      { id: 'model-2', name: 'Model 2' },
    ];
    const mockGetList = vi.fn().mockResolvedValue(mockModelList);
    vi.mocked(AiInfraRepos).mockImplementation(function () {
      return {
        getAiProviderModelList: mockGetList,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    const result = await caller.getAiProviderModelList({ id: 'newapi' });

    expect(result).toEqual(mockModelList);
    expect(mockGetList).toHaveBeenCalledWith('newapi', {
      enabled: undefined,
      limit: undefined,
      offset: undefined,
    });
  });

  it('loads current SMAI prices in settings without changing the saved model list', async () => {
    const oldModels = [
      {
        enabled: true,
        id: 'gpt-6.1-sol',
        pricing: {
          units: [{ name: 'textInput', rate: 75, strategy: 'fixed', unit: 'millionTokens' }],
        },
      },
    ];
    const getDetail = vi
      .fn()
      .mockResolvedValue({ keyVaults: { baseURL: 'https://settings.smai.test/v1' } });
    const batchUpdate = vi.fn();
    vi.mocked(AiInfraRepos).mockImplementation(function () {
      return {
        getAiProviderDetail: getDetail,
        getAiProviderModelList: vi.fn().mockResolvedValue(oldModels),
      } as any;
    });
    vi.mocked(AiModelModel).mockImplementation(function () {
      return { batchUpdateAiModels: batchUpdate } as any;
    });
    vi.mocked(ssrfSafeFetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              billing_expr: 'tier("default", p * 2 + c * 10)',
              billing_mode: 'tiered_expr',
              enable_groups: ['default'],
              model_name: 'gpt-6.1-sol',
              model_ratio: 37.5,
              quota_type: 0,
            },
          ],
          success: true,
        }),
      ),
    );

    const result = await aiModelRouter.createCaller(mockCtx).getAiProviderModelList({ id: 'smai' });

    expect(result[0].pricing?.units).toContainEqual({
      name: 'textInput',
      rate: 2,
      strategy: 'fixed',
      unit: 'millionTokens',
    });
    expect(oldModels[0].pricing.units[0].rate).toBe(75);
    expect(result[0].enabled).toBe(true);
    expect(batchUpdate).not.toHaveBeenCalled();
    expect(getDetail).toHaveBeenCalled();
  });

  it('does not load pricing configuration when the scoped SMAI model list is empty', async () => {
    const getDetail = vi.fn();
    vi.mocked(AiInfraRepos).mockImplementation(function () {
      return {
        getAiProviderDetail: getDetail,
        getAiProviderModelList: vi.fn().mockResolvedValue([]),
      } as any;
    });

    expect(
      await aiModelRouter.createCaller(mockCtx).getAiProviderModelList({ id: 'smai' }),
    ).toEqual([]);
    expect(getDetail).not.toHaveBeenCalled();
  });

  it('still loads models when their provider pricing configuration cannot be read', async () => {
    const models = [{ id: 'gpt-6.1-sol' }];
    vi.mocked(AiInfraRepos).mockImplementation(function () {
      return {
        getAiProviderDetail: vi.fn().mockRejectedValue(new Error('unavailable')),
        getAiProviderModelList: vi.fn().mockResolvedValue(models),
      } as any;
    });

    expect(
      await aiModelRouter.createCaller(mockCtx).getAiProviderModelList({ id: 'smai' }),
    ).toEqual(models);
  });

  it('should remove ai model', async () => {
    const mockDelete = vi.fn().mockResolvedValue(true);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        delete: mockDelete,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.removeAiModel({
      id: 'model-1',
      providerId: 'newapi',
    });

    expect(mockDelete).toHaveBeenCalledWith('model-1', 'newapi');
  });

  it('should update ai model', async () => {
    const mockUpdate = vi.fn().mockResolvedValue(true);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        update: mockUpdate,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.updateAiModel({
      id: 'model-1',
      providerId: 'newapi',
      value: {
        displayName: 'Updated Model',
      },
    });

    expect(mockUpdate).toHaveBeenCalledWith('model-1', 'newapi', {
      displayName: 'Updated Model',
    });
  });

  it('should toggle model enabled status', async () => {
    const mockToggle = vi.fn().mockResolvedValue(true);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        toggleModelEnabled: mockToggle,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.toggleModelEnabled({
      id: 'model-1',
      providerId: 'newapi',
      enabled: true,
      type: 'embedding',
    });

    expect(mockToggle).toHaveBeenCalledWith({
      id: 'model-1',
      providerId: 'newapi',
      enabled: true,
      type: 'embedding',
    });
  });

  it('should batch toggle ai models', async () => {
    const mockBatchToggle = vi.fn().mockResolvedValue(true);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        batchToggleAiModels: mockBatchToggle,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.batchToggleAiModels({
      id: 'newapi',
      models: ['model-1', 'model-2'],
      enabled: true,
    });

    expect(mockBatchToggle).toHaveBeenCalledWith('newapi', ['model-1', 'model-2'], true);
  });

  it('should batch update ai models', async () => {
    const mockBatchUpdate = vi.fn().mockResolvedValue([]);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        batchUpdateAiModels: mockBatchUpdate,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.batchUpdateAiModels({
      id: 'newapi',
      models: [{ id: 'model-1' }, { id: 'model-2' }],
    });

    expect(mockBatchUpdate).toHaveBeenCalledWith('newapi', [{ id: 'model-1' }, { id: 'model-2' }]);
  });

  it('rejects a batch model whose settings do not form a card', async () => {
    const mockBatchUpdate = vi.fn().mockResolvedValue([]);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        batchUpdateAiModels: mockBatchUpdate,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    // `reasoningEffort` without `levels` is what a hand-assembled record looks
    // like; stored as-is the UI reading the control has no levels to render.
    await expect(
      caller.batchUpdateAiModels({
        id: 'newapi',
        models: [{ id: 'hand-written', settings: { reasoningEffort: {} } } as any],
      }),
    ).rejects.toThrow();

    expect(mockBatchUpdate).not.toHaveBeenCalled();
  });

  it('should clear models by provider', async () => {
    const mockClear = vi.fn().mockResolvedValue(true);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        clearModelsByProvider: mockClear,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.clearModelsByProvider({
      providerId: 'newapi',
    });

    expect(mockClear).toHaveBeenCalledWith('newapi');
  });

  it('should clear remote models', async () => {
    const mockClearRemote = vi.fn().mockResolvedValue(true);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        clearRemoteModels: mockClearRemote,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.clearRemoteModels({
      providerId: 'newapi',
    });

    expect(mockClearRemote).toHaveBeenCalledWith('newapi');
  });

  it('should get model reasoning config', async () => {
    const mockGet = vi.fn().mockResolvedValue({ reasoningEffort: 'high' });
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        getModelReasoningConfig: mockGet,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    const result = await caller.getAiModelReasoningConfig({
      id: 'gpt-5.6-sol',
      providerId: 'newapi',
    });

    expect(mockGet).toHaveBeenCalledWith('gpt-5.6-sol', 'newapi');
    expect(result).toEqual({ reasoningEffort: 'high' });
  });

  it('should update model reasoning config', async () => {
    const mockUpdate = vi.fn().mockResolvedValue(undefined);
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        updateModelReasoningConfig: mockUpdate,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await caller.updateAiModelReasoningConfig({
      id: 'gpt-5.6-sol',
      providerId: 'newapi',
      value: { reasoningEffort: 'xhigh', reasoningMode: 'pro' },
    });

    expect(mockUpdate).toHaveBeenCalledWith('gpt-5.6-sol', 'newapi', {
      reasoningEffort: 'xhigh',
      reasoningMode: 'pro',
    });
  });

  it('should reject invalid reasoning config values', async () => {
    const mockUpdate = vi.fn();
    vi.mocked(AiModelModel).mockImplementation(function () {
      return {
        updateModelReasoningConfig: mockUpdate,
      } as any;
    });

    const caller = aiModelRouter.createCaller(mockCtx);

    await expect(
      caller.updateAiModelReasoningConfig({
        id: 'gpt-5.6-sol',
        providerId: 'newapi',
        value: { reasoningEffort: 'ultra' } as any,
      }),
    ).rejects.toThrow();

    expect(mockUpdate).not.toHaveBeenCalled();
  });

  describe('released clients sending legacy effort keys', () => {
    it('keeps a legacy model-instance pick', async () => {
      const mockUpdate = vi.fn().mockResolvedValue([]);
      vi.mocked(AiModelModel).mockImplementation(function () {
        return { updateModelReasoningConfig: mockUpdate } as any;
      });

      const caller = aiModelRouter.createCaller(mockCtx);
      await caller.updateAiModelReasoningConfig({
        id: 'gpt-5.6-sol',
        providerId: 'newapi',
        value: { gpt5_6ReasoningEffort: 'max' } as any,
      });

      expect(mockUpdate).toHaveBeenCalledWith('gpt-5.6-sol', 'newapi', { reasoningEffort: 'max' });
    });

    it('declares the legacy levels on a custom model', async () => {
      const mockCreate = vi.fn().mockResolvedValue({ id: 'my-model' });
      vi.mocked(AiModelModel).mockImplementation(function () {
        return {
          create: mockCreate,
          findByIdAndProvider: vi.fn().mockResolvedValue(null),
        } as any;
      });

      const caller = aiModelRouter.createCaller(mockCtx);
      await caller.createAiModel({
        id: 'my-model',
        providerId: 'newapi',
        settings: { extendParams: ['deepseekV4ReasoningEffort'] } as any,
      });

      expect(mockCreate).toHaveBeenCalledWith({
        id: 'my-model',
        providerId: 'newapi',
        settings: {
          reasoningEffort: { controlsThinking: true, levels: ['none', 'high', 'max'] },
        },
      });
    });

    it("only drops the legacy key of a model the provider's card governs", async () => {
      const mockUpdate = vi.fn().mockResolvedValue([]);
      vi.mocked(AiModelModel).mockImplementation(function () {
        return { update: mockUpdate } as any;
      });

      const caller = aiModelRouter.createCaller(mockCtx);
      await caller.updateAiModel({
        id: 'some-model',
        providerId: 'newapi',
        value: { settings: { extendParams: ['gpt5ReasoningEffort', 'textVerbosity'] } as any },
      });

      expect(mockUpdate).toHaveBeenCalledWith('some-model', 'newapi', {
        settings: { extendParams: ['textVerbosity'] },
      });
    });

    it('declares the legacy levels on synced remote models', async () => {
      const mockBatchUpdate = vi.fn().mockResolvedValue([]);
      vi.mocked(AiModelModel).mockImplementation(function () {
        return { batchUpdateAiModels: mockBatchUpdate } as any;
      });

      const caller = aiModelRouter.createCaller(mockCtx);
      await caller.batchUpdateAiModels({
        id: 'newapi',
        models: [{ id: 'remote-model', settings: { extendParams: ['thinkingLevel2'] } as any }],
      });

      expect(mockBatchUpdate).toHaveBeenCalledWith('newapi', [
        { id: 'remote-model', settings: { reasoningEffort: { levels: ['low', 'high'] } } },
      ]);
    });

    it('declares the legacy levels when the bundled card has no effort spec', async () => {
      const mockBatchUpdate = vi.fn().mockResolvedValue([]);
      vi.mocked(AiModelModel).mockImplementation(function () {
        return { batchUpdateAiModels: mockBatchUpdate } as any;
      });

      const caller = aiModelRouter.createCaller(mockCtx);
      await caller.batchUpdateAiModels({
        id: 'newapi',
        models: [{ id: 'openai/o3-mini', settings: { extendParams: ['reasoningEffort'] } as any }],
      });

      expect(mockBatchUpdate).toHaveBeenCalledWith('newapi', [
        {
          id: 'openai/o3-mini',
          settings: { reasoningEffort: { levels: ['low', 'medium', 'high'] } },
        },
      ]);
    });
  });
});
