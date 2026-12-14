import { Avatar, Button, Flexbox } from '@lobehub/ui';
import { isManagedProvider, ModelProvider } from 'model-bank/modelProvider';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import urlJoin from 'url-join';

import { ProviderIcon } from '@/components/LobeIcons';
import { ICON_DISPLAY_SIZE } from '@/const/iconSize';
import { useWorkspaceAwareNavigate } from '@/features/Workspace/useWorkspaceAwareNavigate';
import { useProviderName } from '@/hooks/useProviderName';
import { getProviderLogoUrl } from '@/utils/providerLogo';

import { useConversationStore } from '../store';
import BaseErrorForm from './BaseErrorForm';
import ProviderWebsiteButton from './ProviderWebsiteButton';
import { useFailedMessage } from './useFailedMessage';

interface ChatInvalidAPIKeyProps {
  id: string;
  provider?: string;
}
const ChatInvalidAPIKey = memo<ChatInvalidAPIKeyProps>(({ id, provider: errorProvider }) => {
  const { t } = useTranslation(['modelProvider', 'error']);
  const navigate = useWorkspaceAwareNavigate();
  const [deleteMessage] = useConversationStore((s) => [s.deleteMessage]);
  const message = useFailedMessage(id);
  const provider = message?.provider || errorProvider || '';
  const providerName = useProviderName(provider);
  const managed = isManagedProvider(provider);

  return (
    <BaseErrorForm
      action={
        <Flexbox horizontal gap={8}>
          {provider === errorProvider && <ProviderWebsiteButton provider={provider} />}
          <Button
            variant={'primary'}
            onClick={() => {
              navigate(urlJoin('/settings/provider', provider || 'all'));
              deleteMessage(id);
            }}
          >
            {t('unlock.goToSettings', { ns: 'error' })}
          </Button>
        </Flexbox>
      }
      avatar={
        managed ? (
          <Avatar
            alt={providerName}
            avatar={getProviderLogoUrl(provider)}
            shape="square"
            size={ICON_DISPLAY_SIZE.md}
          />
        ) : (
          <ProviderIcon provider={provider} shape="square" size={ICON_DISPLAY_SIZE.md} />
        )
      }
      desc={
        provider === ModelProvider.Bedrock
          ? t('bedrock.unlock.description')
          : managed
            ? t('unlock.apiKey.chatDescription', { ns: 'error' })
            : t('unlock.apiKey.description', {
                name: providerName,
                ns: 'error',
              })
      }
      title={t(managed ? 'unlock.apiKey.chatTitle' : 'unlock.apiKey.title', {
        name: providerName,
        ns: 'error',
      })}
    />
  );
});

export default ChatInvalidAPIKey;
