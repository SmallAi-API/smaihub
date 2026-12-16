import { TRPCError } from '@trpc/server';
import type { AiProviderRuntimeState } from 'model-bank';
import { isCustomProviderId, isManagedProvider } from 'model-bank/modelProvider';
import { z } from 'zod';

import type { AiInfraRepos } from '@/database/repositories/aiInfra';

export const managedProviderId = z.string().refine(isManagedProvider, 'Unsupported provider');
export const configurableProviderId = z
  .string()
  .refine((id) => isManagedProvider(id) || isCustomProviderId(id), 'Unsupported provider');

export const isConfigurableProvider = ({ id, source }: { id: string; source: string }) =>
  isManagedProvider(id) || (source === 'custom' && isCustomProviderId(id));

// A syntactically valid ID alone cannot authorize a model write or a provider upsert.
export const requireConfiguredProvider = async (repos: AiInfraRepos, id: string) => {
  if (isManagedProvider(id)) return;
  const detail = isCustomProviderId(id) && (await repos.getAiProviderDetail(id, async () => ({})));
  if (!detail || detail.id !== id || detail.source !== 'custom') {
    throw new TRPCError({ code: 'FORBIDDEN' });
  }
};

export const managedEntries = <T>(values: Record<string, T>, state: AiProviderRuntimeState) => {
  const enabled = new Set(state.enabledAiProviders.map(({ id }) => id));
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => {
      const id = key.split('/')[0];
      return isManagedProvider(id) || enabled.has(id);
    }),
  );
};

export const managedRuntime = (state: AiProviderRuntimeState): AiProviderRuntimeState => {
  const enabledAiProviders = state.enabledAiProviders.filter(isConfigurableProvider);
  const ids = new Set(enabledAiProviders.map(({ id }) => id));
  const allowed = ({ id }: { id: string }) => isManagedProvider(id) || ids.has(id);
  return {
    ...state,
    enabledAiModels: state.enabledAiModels.filter(({ providerId }) => allowed({ id: providerId })),
    enabledAiProviders,
    enabledChatAiProviders: state.enabledChatAiProviders.filter(allowed),
    enabledImageAiProviders: state.enabledImageAiProviders.filter(allowed),
    enabledVideoAiProviders: state.enabledVideoAiProviders.filter(allowed),
    runtimeConfig: Object.fromEntries(
      Object.entries(state.runtimeConfig).filter(([id]) => allowed({ id })),
    ),
  };
};
