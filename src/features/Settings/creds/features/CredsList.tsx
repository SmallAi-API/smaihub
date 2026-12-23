'use client';

import type { UserCredSummary } from '@lobechat/types';
import { Empty, Tag, toast } from '@lobehub/ui';
import * as stylex from '@stylexjs/stylex';
import { useMutation } from '@tanstack/react-query';
import { Share2 } from 'lucide-react';
import type { FC } from 'react';
import { useTranslation } from 'react-i18next';

import { useWorkspaces } from '@/business/client/hooks/useWorkspaces';
import AsyncBoundary from '@/components/AsyncBoundary';
import { CredsListSkeleton } from '@/components/Skeleton/Settings/tabs/Creds';
import { usePermission } from '@/hooks/usePermission';
import { refreshScopedCreds, useVaultList } from '@/hooks/useScopedCreds';
import { useMarketAuth } from '@/layout/AuthProvider/MarketAuth';

import { type CredFilter, filterCreds } from './credFilter';
import { CredGroupedList } from './CredGroupedList';
import CredItem from './CredItem';
import { createEditCredModal } from './EditCredModal';
import MarketSignInGate from './MarketSignInGate';
import { openShareCredModal } from './ShareCredModal';
import { personalCredsApi, type VaultApi } from './useCredsApi';
import { createViewCredModal } from './ViewCredModal';

const styles = stylex.create({
  container: { display: 'flex', flexDirection: 'column', gap: '8px' },
  empty: { paddingBlock: '48px', paddingInline: '0' },
});

interface CredsListProps {
  credsApi?: VaultApi;
  /** The vault toolbar's search and type filter; every row when omitted. */
  filter?: CredFilter;
}

/**
 * The caller's personal credentials, on the personal settings page. A row
 * opens its detail, which edits, removes or shares it into the caller's
 * workspaces (see {@link openShareCredModal});
 * the workspace page lists workspace credentials through `WorkspaceCredsList`.
 */
const CredsList: FC<CredsListProps> = ({ filter, credsApi = personalCredsApi }) => {
  const { t } = useTranslation(['setting', 'common']);
  const { isAuthenticated } = useMarketAuth();
  const { allowed: canManageCredentials } = usePermission('manage_provider_key');
  const workspaces = useWorkspaces();

  const { data, error, isLoading } = useVaultList(
    !!credsApi.local,
    !!credsApi.local || isAuthenticated,
  );
  const credentials = data ?? [];
  const visibleCredentials = filterCreds(credentials, filter ?? {});

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!canManageCredentials) return;
      await credsApi.client.delete.mutate({ id });
    },
    onSuccess: () => {
      void refreshScopedCreds();
    },
  });

  const handleEdit = (cred: UserCredSummary) => {
    createEditCredModal({
      cred,
      credsApi,
      writeOnly: credsApi.local,
      onSuccess: () => void refreshScopedCreds(),
    });
  };

  // Self-hosted deployments have no workspaces to share into.
  const handleOpen = (cred: UserCredSummary) =>
    createViewCredModal({
      actions: credsApi.local
        ? canManageCredentials && cred.type === 'kv-header'
          ? [
              {
                key: 'revoke',
                label: t('creds.local.revoke'),
                onClick: async () => {
                  try {
                    const { count } = await credsApi.client.revoke.mutate({ id: cred.id });
                    toast.success(t(count ? 'creds.local.revoked' : 'creds.local.noGrant'));
                  } catch {
                    toast.error(t('creds.local.revokeError'));
                  }
                },
              },
            ]
          : []
        : workspaces.length > 0
          ? [
              {
                icon: Share2,
                key: 'share',
                label: t('creds.share.menu'),
                onClick: () => openShareCredModal(cred),
              },
            ]
          : [],
      canReadValues: !credsApi.local && canManageCredentials,
      valuesHint: credsApi.local ? t('creds.local.writeOnly') : undefined,
      cred,
      credsApi,
      onDelete: canManageCredentials ? (id) => deleteMutation.mutateAsync(id) : undefined,
      onEdit: canManageCredentials ? handleEdit : undefined,
    });

  const content = (
    <div {...stylex.props(styles.container)}>
      <AsyncBoundary
        data={data}
        error={error}
        errorVariant={'block'}
        isEmpty={credentials.length === 0}
        isLoading={isLoading}
        loading={<CredsListSkeleton />}
        empty={
          <Empty className={stylex.props(styles.empty).className} description={t('creds.empty')} />
        }
        onRetry={() => void refreshScopedCreds()}
      >
        <CredGroupedList
          creds={visibleCredentials}
          showSingleGroupHeader={!filter}
          renderItem={(cred) => (
            <CredItem
              cred={cred}
              key={cred.id}
              tags={
                !!cred.shares?.length && (
                  <Tag>{t('creds.share.badge', { count: cred.shares.length })}</Tag>
                )
              }
              onClick={handleOpen}
            />
          )}
        />
      </AsyncBoundary>
    </div>
  );
  return credsApi.local ? content : <MarketSignInGate>{content}</MarketSignInGate>;
};

export default CredsList;
