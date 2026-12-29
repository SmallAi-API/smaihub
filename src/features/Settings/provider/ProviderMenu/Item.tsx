import { Avatar, Badge, Center } from '@lobehub/ui';
import { memo, useMemo } from 'react';
import { useLocation } from 'react-router';

import NavItem from '@/features/NavPanel/components/NavItem';
import { type AiProviderListItem } from '@/types/aiProvider';
import { getProviderAvatar } from '@/utils/providerLogo';

interface ProviderItemProps extends AiProviderListItem {
  onClick: (id: string) => void;
}

const ProviderItem = memo<ProviderItemProps>(({ id, name, enabled, onClick = () => {} }) => {
  const location = useLocation();

  // Extract providerId from pathname: /settings/provider/xxx -> xxx
  const activeKey = useMemo(() => {
    const pathParts = location.pathname.split('/');
    // pathname is like /settings/provider/all or /settings/provider/openai
    if (pathParts.length >= 4 && pathParts[2] === 'provider') {
      return pathParts[3];
    }
    return null;
  }, [location.pathname]);

  const providerIcon = (
    <Avatar
      alt={name || id}
      avatar={getProviderAvatar(id, name)}
      shape={'square'}
      size={22}
      style={{ borderRadius: 4 }}
    />
  );

  return (
    <NavItem
      active={activeKey === id}
      icon={() => providerIcon}
      title={name || id}
      extra={
        enabled ? (
          <Center width={24}>
            <Badge status="success" />
          </Center>
        ) : undefined
      }
      onClick={() => {
        onClick(id);
      }}
    />
  );
});
export default ProviderItem;
