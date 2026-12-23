'use client';

import { type CredType } from '@lobechat/types';
import { Block, Flexbox, Tooltip } from '@lobehub/ui';
import * as stylex from '@stylexjs/stylex';
import { memo, type ReactNode, useState } from 'react';

import { CredsListSkeleton } from '@/components/Skeleton/Settings/tabs/Creds';
import CreateCredButton from '@/features/Settings/creds/features/CreateCredButton';
import { createCreateCredModal } from '@/features/Settings/creds/features/CreateCredModal';
import { type CredFilter } from '@/features/Settings/creds/features/credFilter';
import CredsList from '@/features/Settings/creds/features/CredsList';
import VaultFilterBar from '@/features/Settings/creds/features/VaultFilterBar';
import { useVaultSelection } from '@/features/Settings/creds/features/VaultSource';
import { usePermission } from '@/hooks/usePermission';
import { refreshScopedCreds, useVaultList } from '@/hooks/useScopedCreds';
import { useMarketAuth } from '@/layout/AuthProvider/MarketAuth';

import { vaultStyles } from './vaultStyles';

interface PersonalVaultProps {
  /** The page tabs, at the left of the header row. */
  headerLeading: ReactNode;
}

/**
 * The vault tab of the personal Environments & Vault page: every credential
 * here is the caller's own, so the header only searches and filters by type.
 */
const PersonalVault = memo<PersonalVaultProps>(({ headerLeading }) => {
  const { isAuthenticated } = useMarketAuth();
  const { allowed: canManageCredentials, reason } = usePermission('manage_provider_key');
  const { api, local, ready, selector } = useVaultSelection();
  const [filters, setFilters] = useState<{ local?: CredFilter; market?: CredFilter }>({});
  const source = local ? 'local' : 'market';
  const filter = filters[source] ?? {};
  const { data } = useVaultList(local, ready && (local || isAuthenticated));
  if (!ready) return selector ?? <CredsListSkeleton />;

  const handleCreate = (type: CredType) => {
    if (!canManageCredentials) return;
    createCreateCredModal({
      credsApi: api,
      onSuccess: () => void refreshScopedCreds(),
      type,
    });
  };

  return (
    <Flexbox gap={16}>
      <Flexbox horizontal align={'center'} gap={16} justify={'space-between'} wrap={'wrap'}>
        {headerLeading}
        <Tooltip title={reason}>
          <span>
            <CreateCredButton
              disabled={!canManageCredentials || (!local && !isAuthenticated)}
              local={local}
              onCreate={handleCreate}
            />
          </span>
        </Tooltip>
      </Flexbox>
      {selector}
      {(local || isAuthenticated) && (
        <VaultFilterBar
          creds={data ?? []}
          local={local}
          value={filter}
          onChange={(next) => setFilters((prev) => ({ ...prev, [source]: next }))}
        />
      )}
      <Block className={stylex.props(vaultStyles.container).className} variant={'outlined'}>
        <CredsList credsApi={api} filter={filter} key={source} />
      </Block>
    </Flexbox>
  );
});

PersonalVault.displayName = 'PersonalVault';

export default PersonalVault;
