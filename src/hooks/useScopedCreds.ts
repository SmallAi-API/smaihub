import { type CredentialFact, type UserCredSummary } from '@lobechat/types';

import { useActiveWorkspaceId } from '@/business/client/hooks/useActiveWorkspaceId';
import { mutate, useClientDataSWR } from '@/libs/swr';
import { serverConfigKeys } from '@/libs/swr/keys';
import { lambdaClient } from '@/libs/trpc/client';
import { useServerConfigStore } from '@/store/serverConfig';
import { useUserStore } from '@/store/user';
import { userProfileSelectors } from '@/store/user/selectors';

/**
 * SWR keys for credential lists whose content depends on the active workspace.
 * `useClientDataSWR` augments them with the workspace id, so switching
 * workspaces fetches a fresh entry. The raw TRPC React Query key has no
 * workspace dimension and keeps serving the previous workspace's list.
 */
export const CREDS_FOR_CONTEXT_SWR_KEY = 'market/creds/listForContext';
export const PERSONAL_CREDS_SWR_KEY = 'market/creds/list';

const LOCAL_LIST = 'personalCreds/list';
const MARKET_CONTEXT = 'market/creds/listMarketForContext';

export const useVaultSource = () => {
  const workspace = useActiveWorkspaceId();
  const source = useServerConfigStore((s) => s.vaultSource);
  return workspace ? 'market' : source;
};

export const retryVaultSource = () => mutate((key: unknown) => key === serverConfigKeys.get);

export const useCredsForContext = (enabled = true, marketOnly = false) => {
  const source = useVaultSource();
  const user = useUserStore(userProfileSelectors.userId);
  const list = useClientDataSWR<CredentialFact[]>(
    enabled && user && (marketOnly || source)
      ? [
          marketOnly ? MARKET_CONTEXT : CREDS_FOR_CONTEXT_SWR_KEY,
          user,
          marketOnly ? 'market' : source,
        ]
      : null,
    async () => {
      const result = marketOnly
        ? await lambdaClient.market.creds.listMarketForContext.query()
        : await lambdaClient.market.creds.listForContext.query();
      return result.data;
    },
  );
  if (!marketOnly && enabled && !source)
    return {
      ...list,
      data: undefined,
      error: source === null ? new Error('Vault configuration unavailable') : undefined,
      isLoading: source === undefined,
      mutate: retryVaultSource,
    };
  return list;
};

export const useMarketCredsForContext = (enabled = true) => useCredsForContext(enabled, true);

export const useVaultList = (local: boolean, enabled: boolean) => {
  const user = useUserStore(userProfileSelectors.userId);
  return useClientDataSWR<UserCredSummary[]>(
    user && enabled ? [local ? LOCAL_LIST : PERSONAL_CREDS_SWR_KEY, user] : null,
    async () => {
      const result = local
        ? await lambdaClient.personalCreds.list.query()
        : await lambdaClient.market.creds.list.query();
      return result.data ?? [];
    },
  );
};

/** Explicit Market personal list for cloud-only integrations. */
export const usePersonalCreds = (enabled = true) => useVaultList(false, enabled);

export const refreshScopedCreds = () =>
  mutate(
    (key: unknown) =>
      Array.isArray(key) &&
      [
        CREDS_FOR_CONTEXT_SWR_KEY,
        PERSONAL_CREDS_SWR_KEY,
        LOCAL_LIST,
        MARKET_CONTEXT,
        'requestCredsInput:existing',
      ].includes(key[0]),
  );
