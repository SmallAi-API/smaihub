import { isOfficialProvider, OFFICIAL_PROVIDER_DISABLE_ERROR } from '@lobechat/business-const';
import {
  HETEROGENEOUS_PROVIDER_BINDING_AGENT_TYPES,
  type HeterogeneousProviderBindingRuntime,
  resolveHeterogeneousProviderBinding,
} from '@lobechat/heterogeneous-agents';
import { RequestTrigger } from '@lobechat/types';
import { TRPCError } from '@trpc/server';
import { isManagedProvider, PROVIDER_RESET_VERSION } from 'model-bank/modelProvider';
import { getDefaultModelProviderList } from 'model-bank/modelProviders';
import { z } from 'zod';

import { withScopedPermission } from '@/business/server/trpc-middlewares/rbacPermission';
import {
  requireWorkspaceRoleWhenScoped,
  wsCompatProcedure,
} from '@/business/server/trpc-middlewares/workspaceAuth';
import { AiModelModel } from '@/database/models/aiModel';
import { AiProviderModel } from '@/database/models/aiProvider';
import { UserModel } from '@/database/models/user';
import { AiInfraRepos } from '@/database/repositories/aiInfra';
import { router } from '@/libs/trpc/lambda';
import { serverDatabase } from '@/libs/trpc/lambda/middleware';
import { getServerGlobalConfig } from '@/server/globalConfig';
import { initModelRuntimeForRequest } from '@/server/modules/AgentRuntime/llmRelay/oneShot';
import { KeyVaultsGateKeeper } from '@/server/modules/KeyVaultsEncrypt';
import { initModelRuntimeFromDB } from '@/server/modules/ModelRuntime';
import { getUserScopedAiProviderRuntimeState } from '@/server/services/aiProviderAccess';
import {
  managedEntries,
  managedProviderId,
  managedRuntime,
  requireManagedProvider,
} from '@/server/services/managedProviders';
import { type AiProviderDetailItem, type AiProviderRuntimeState } from '@/types/aiProvider';
import {
  CreateAiProviderSchema,
  UpdateAiProviderConfigSchema,
  UpdateAiProviderSchema,
} from '@/types/aiProvider';
import { type ProviderConfig } from '@/types/user/settings';

const aiProviderProcedure = wsCompatProcedure.use(serverDatabase).use(async (opts) => {
  const { ctx } = opts;

  const { aiProvider } = await getServerGlobalConfig();

  const gateKeeper = await KeyVaultsGateKeeper.initWithEnvKey();
  return opts.next({
    ctx: {
      aiInfraRepos: new AiInfraRepos(
        ctx.serverDB,
        ctx.userId,
        aiProvider as Record<string, ProviderConfig>,
        ctx.workspaceId ?? undefined,
      ),
      aiModelModel: new AiModelModel(ctx.serverDB, ctx.userId, ctx.workspaceId ?? undefined),
      aiProviderModel: new AiProviderModel(ctx.serverDB, ctx.userId, ctx.workspaceId ?? undefined),
      gateKeeper,
      userModel: new UserModel(ctx.serverDB, ctx.userId),
    },
  });
});

const publicRuntimeConfig = ({
  config,
  settings,
}: AiProviderRuntimeState['runtimeConfig'][string]) => ({
  config,
  fetchOnClient: false,
  keyVaults: {},
  settings,
});

const resolveProviderBindingAgentTypes = (
  state: AiProviderRuntimeState,
): Record<string, string[]> =>
  Object.fromEntries(
    state.enabledAiProviders.map(({ id }) => [
      id,
      HETEROGENEOUS_PROVIDER_BINDING_AGENT_TYPES.filter(
        (agentType) =>
          !!resolveHeterogeneousProviderBinding({
            agentType,
            apiConfig: { model: '__capability_probe__', providerId: id },
            providerEnabled: true,
            runtimeConfig: state.runtimeConfig[id],
          }).resolution,
      ),
    ]),
  );

// Metadata queries should never decrypt the vault, including old plaintext rows.
const skipCredentials = async () => ({});

// Upstream exceptions can include request headers or the rejected credential.
const connectivityError = (error: unknown) => {
  const type = (error as { errorType?: unknown } | null)?.errorType;
  return type === 'InvalidProviderAPIKey' ? 'InvalidProviderAPIKey' : 'ConnectionCheckFailed';
};

export const aiProviderRouter = router({
  checkProviderConnectivity: aiProviderProcedure
    .use(withScopedPermission('ai_provider:update'))
    .input(
      z.object({
        id: managedProviderId,
        model: z.string().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const detail = await ctx.aiInfraRepos.getAiProviderDetail(input.id, skipCredentials);

      // Providers without chat models verify the key through the runtime's
      // credential check instead of a chat round-trip, unless a model is asked for.
      const checkMode =
        detail?.settings?.checkMode ??
        getDefaultModelProviderList().find((card) => card.id === input.id)?.settings?.checkMode;
      if (checkMode === 'credentials' && !input.model) {
        try {
          // Credential checks call the provider from the server; they are never relayed to a device.
          const modelRuntime = await initModelRuntimeFromDB(
            ctx.serverDB,
            ctx.userId,
            input.id,
            ctx.workspaceId ?? undefined,
          );
          const result = await modelRuntime.checkCredentials();
          if (!result) {
            return { error: 'This provider does not support a credential check.', ok: false };
          }

          return {
            ok: true,
            ...(typeof result.balance === 'number' && { balance: result.balance }),
          };
        } catch (error) {
          const errorType = connectivityError(error);
          return { error: errorType, errorType, ok: false };
        }
      }

      const model = input.model || detail?.checkModel;
      if (!model) {
        return { error: 'No check model configured. Use --model to specify one.', ok: false };
      }

      try {
        // A device-only provider is checked through the requesting tab
        // (one-shot relay); from the CLI it has no tab and reports so.
        const modelRuntime = await initModelRuntimeForRequest(ctx.serverDB, ctx.userId, input.id, {
          workspaceId: ctx.workspaceId ?? undefined,
        });

        const response = await modelRuntime.chat(
          {
            messages: [{ content: 'Hi', role: 'user' }],
            model,
            stream: false,
            temperature: 0,
          },
          {
            metadata: { trigger: RequestTrigger.Api },
          },
        );

        // If we get a response without error, connectivity is ok. A relayed
        // call always streams: the device's provider error arrives as an
        // `error` event in the body rather than as the status.
        if (response.ok) {
          const body = await response.text();
          const relayedError = /^event: error\ndata: (.*)$/m.exec(body);
          if (relayedError) return { error: 'ConnectionCheckFailed', model, ok: false };
          return { model, ok: true };
        }

        return { error: 'ConnectionCheckFailed', model, ok: false, status: response.status };
      } catch (error) {
        const errorType = connectivityError(error);
        return { error: errorType, errorType, model, ok: false };
      }
    }),

  createAiProvider: aiProviderProcedure
    .use(withScopedPermission('ai_provider:create'))
    .input(CreateAiProviderSchema)
    .mutation(async (): Promise<string | undefined> => {
      throw new TRPCError({ code: 'FORBIDDEN' });
    }),

  getAiProviderById: aiProviderProcedure
    .input(z.object({ id: managedProviderId }))

    .query(async ({ input, ctx }): Promise<AiProviderDetailItem | undefined> => {
      const detail = await ctx.aiInfraRepos.getAiProviderDetail(
        input.id,
        KeyVaultsGateKeeper.getUserKeyVaults,
      );

      if (!detail) return;
      const { keyVaults, ...metadata } = detail;
      const apiKey = keyVaults?.apiKey;
      return {
        ...metadata,
        fetchOnClient: false,
        hasApiKey: typeof apiKey === 'string' && apiKey.split(',').some((key) => key.trim()),
      };
    }),

  getAiProviderList: aiProviderProcedure.query(async ({ ctx }) => {
    return (await ctx.aiInfraRepos.getAiProviderList()).filter(({ id }) => isManagedProvider(id));
  }),

  getAiProviderRuntimeState: aiProviderProcedure
    .input(z.object({ isLogin: z.boolean().optional() }))
    .query(async ({ ctx }): Promise<AiProviderRuntimeState> => {
      const [scopedState, modelReasoningConfigs] = await Promise.all([
        getUserScopedAiProviderRuntimeState(ctx.userId, () =>
          ctx.aiInfraRepos.getAiProviderRuntimeState(skipCredentials).then(managedRuntime),
        ),
        // Loaded here rather than in the shared runtime-state loader: only the
        // client model list needs it, and server-side callers skip the query
        ctx.aiModelModel.getAllModelReasoningConfigs(),
      ]);
      const state = {
        ...scopedState,
        modelReasoningConfigs: managedEntries(modelReasoningConfigs ?? {}),
      };
      const runtimeConfig = Object.fromEntries(
        Object.entries(state.runtimeConfig).map(([id, config]) => [
          id,
          publicRuntimeConfig(config),
        ]),
      );
      const publicState = { ...state, runtimeConfig };
      return {
        ...publicState,
        providerBindingAgentTypes: resolveProviderBindingAgentTypes(publicState),
      };
    }),

  // Desktop clients receive model metadata only. Saved credentials stay on the server.
  getProviderBindingRuntime: aiProviderProcedure
    .input(z.object({ id: managedProviderId }))
    .mutation(async ({ input, ctx }): Promise<HeterogeneousProviderBindingRuntime> => {
      const state = await getUserScopedAiProviderRuntimeState(ctx.userId, () =>
        ctx.aiInfraRepos.getAiProviderRuntimeState(skipCredentials).then(managedRuntime),
      );
      const enabled = state.enabledAiProviders.some(({ id }) => id === input.id);
      const runtimeConfig = state.runtimeConfig[input.id];
      const enabledModels = state.enabledAiModels
        .filter((model) => model.providerId === input.id)
        .map(
          ({ abilities, contextWindowTokens, displayName, id, maxOutput, providerId, type }) => ({
            abilities: {
              reasoning: abilities.reasoning,
              vision: abilities.vision,
            },
            contextWindowTokens,
            displayName,
            id,
            maxOutput,
            providerId,
            type,
          }),
        );

      return {
        enabled,
        enabledModels,
        runtimeConfig: runtimeConfig ? publicRuntimeConfig(runtimeConfig) : undefined,
      };
    }),

  // Provider rows carry workspace-shared credentials and the model-layer where is
  // workspace-wide, so destructive/config writes are Admin-or-higher in workspace mode
  // (the workspace provider settings UI is likewise admin-only).
  removeAiProvider: aiProviderProcedure
    .use(withScopedPermission('ai_provider:delete'))
    .use(requireWorkspaceRoleWhenScoped('admin'))
    .input(z.object({ id: managedProviderId }))
    .mutation(async ({ input, ctx }) => {
      return ctx.aiProviderModel.delete(input.id);
    }),

  toggleProviderEnabled: aiProviderProcedure
    .use(withScopedPermission('ai_provider:update'))
    .input(
      z.object({
        enabled: z.boolean(),
        id: z.string(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (isOfficialProvider(input.id) && input.enabled === false) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: OFFICIAL_PROVIDER_DISABLE_ERROR,
        });
      }

      requireManagedProvider(input.id);
      return ctx.aiProviderModel.toggleProviderEnabled(input.id, input.enabled);
    }),

  updateAiProvider: aiProviderProcedure
    .use(withScopedPermission('ai_provider:update'))
    .use(requireWorkspaceRoleWhenScoped('admin'))
    .input(
      z.object({
        id: managedProviderId,
        value: UpdateAiProviderSchema,
      }),
    )
    .mutation(async ({ input, ctx }) => {
      return ctx.aiProviderModel.update(input.id, input.value);
    }),

  updateAiProviderConfig: aiProviderProcedure
    .use(withScopedPermission('ai_provider:update'))
    .use(requireWorkspaceRoleWhenScoped('admin'))
    .input(
      z.object({
        id: managedProviderId,
        resetVersion: z.string().optional(),
        value: UpdateAiProviderConfigSchema,
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (input.value.keyVaults && input.resetVersion !== PROVIDER_RESET_VERSION) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Reload provider settings before saving credentials.',
        });
      }
      const { keyVaults, ...settings } = input.value;
      const apiKey = keyVaults?.apiKey;
      if (apiKey != null && typeof apiKey !== 'string') {
        throw new TRPCError({ code: 'BAD_REQUEST' });
      }

      // An empty write-only field leaves the stored key untouched. Only null removes it.
      const replaceKey = apiKey === null || apiKey?.split(',').some((key) => key.trim());
      return ctx.aiProviderModel.updateConfig(
        input.id,
        {
          ...settings,
          ...(settings.fetchOnClient != null && { fetchOnClient: false }),
          ...(replaceKey && { keyVaults: { apiKey } }),
        },
        ctx.gateKeeper.encrypt,
        KeyVaultsGateKeeper.getUserKeyVaults,
      );
    }),

  updateAiProviderOrder: aiProviderProcedure
    .use(withScopedPermission('ai_provider:update'))
    .input(
      z.object({
        sortMap: z.array(
          z.object({
            id: managedProviderId,
            sort: z.number(),
          }),
        ),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      return ctx.aiProviderModel.updateOrder(input.sortMap);
    }),
});

export type AiProviderRouter = typeof aiProviderRouter;
