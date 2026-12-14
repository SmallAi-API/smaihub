import { TRPCError } from '@trpc/server';
import type { AiProviderRuntimeState } from 'model-bank';
import { isManagedProvider } from 'model-bank/modelProvider';
import { z } from 'zod';

export const managedProviderId = z.string().refine(isManagedProvider, 'Unsupported provider');

export const requireManagedProvider = (id: string) => {
  if (!isManagedProvider(id)) throw new TRPCError({ code: 'FORBIDDEN' });
};

export const managedEntries = <T>(values: Record<string, T>) =>
  Object.fromEntries(
    Object.entries(values).filter(([key]) => isManagedProvider(key.split('/')[0])),
  );

export const managedRuntime = (state: AiProviderRuntimeState): AiProviderRuntimeState => {
  const allowed = ({ id }: { id: string }) => isManagedProvider(id);
  return {
    ...state,
    enabledAiModels: state.enabledAiModels.filter(({ providerId }) =>
      isManagedProvider(providerId),
    ),
    enabledAiProviders: state.enabledAiProviders.filter(allowed),
    enabledChatAiProviders: state.enabledChatAiProviders.filter(allowed),
    enabledImageAiProviders: state.enabledImageAiProviders.filter(allowed),
    enabledVideoAiProviders: state.enabledVideoAiProviders.filter(allowed),
    runtimeConfig: Object.fromEntries(
      Object.entries(state.runtimeConfig).filter(([id]) => isManagedProvider(id)),
    ),
  };
};
