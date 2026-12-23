'use client';

import { type CredType } from '@lobechat/types';
import { Flexbox, Tooltip } from '@lobehub/ui';

import { CredsListSkeleton } from '@/components/Skeleton/Settings/tabs/Creds';
import { usePermission } from '@/hooks/usePermission';
import { refreshScopedCreds } from '@/hooks/useScopedCreds';
import { useMarketAuth } from '@/layout/AuthProvider/MarketAuth';

import SettingsPageActions from '../features/SettingsPageActions';
import CreateCredButton from './features/CreateCredButton';
import { createCreateCredModal } from './features/CreateCredModal';
import CredsList from './features/CredsList';
import { useVaultSelection } from './features/VaultSource';

interface PageProps {
  mobile?: boolean;
}

const Page = ({ mobile }: PageProps) => {
  const { allowed: canManageCredentials, reason } = usePermission('manage_provider_key');
  const { api, local, ready, selector } = useVaultSelection();
  const { isAuthenticated } = useMarketAuth();
  if (!ready) return selector ?? <CredsListSkeleton />;

  const handleCreate = (type: CredType) => {
    if (!canManageCredentials) return;
    createCreateCredModal({
      credsApi: api,
      onSuccess: () => void refreshScopedCreds(),
      type,
    });
  };

  const createButton = (
    <Tooltip title={reason}>
      <span>
        <CreateCredButton
          disabled={!canManageCredentials || (!local && !isAuthenticated)}
          local={local}
          size={mobile ? 'large' : undefined}
          onCreate={handleCreate}
        />
      </span>
    </Tooltip>
  );

  if (mobile) {
    return (
      <>
        <Flexbox horizontal justify={'flex-end'} padding={16}>
          {createButton}
        </Flexbox>
        {selector}
        <CredsList credsApi={api} key={local ? 'local' : 'market'} />
      </>
    );
  }

  // The shared settings header shows the title; the button joins its right slot.
  return (
    <>
      <SettingsPageActions>{createButton}</SettingsPageActions>
      {selector}
      <CredsList credsApi={api} key={local ? 'local' : 'market'} />
    </>
  );
};

Page.displayName = 'CredsSetting';

export default Page;
