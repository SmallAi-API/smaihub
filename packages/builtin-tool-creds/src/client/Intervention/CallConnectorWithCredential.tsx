'use client';

import type { BuiltinInterventionProps } from '@lobechat/types';
import { Button, Descriptions, Flexbox, Text } from '@lobehub/ui';
import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { useVaultSource } from '@/hooks/useScopedCreds';
import { useClientDataSWR } from '@/libs/swr';
import { lambdaClient } from '@/libs/trpc/client';
import { useUserStore } from '@/store/user';
import { userProfileSelectors } from '@/store/user/selectors';

const styles = stylex.create({
  arguments: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0 },
});

export const CallConnectorWithCredential = ({
  actionsPortalTarget,
  disabled,
  interactionMode,
  messageId,
  onInteractionAction,
}: BuiltinInterventionProps) => {
  const { t } = useTranslation('plugin');
  const owner = useUserStore(userProfileSelectors.userId);
  const source = useVaultSource();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const custom = interactionMode === 'custom' && !!onInteractionAction;
  const { data, error, isLoading, isValidating, mutate } = useClientDataSWR(
    custom && source === 'local' && owner && messageId
      ? ['personalCreds/preview', owner, messageId]
      : null,
    () => lambdaClient.personalCreds.previewConnector.query({ messageId }),
    { shouldRetryOnError: false, revalidateOnFocus: false },
  );

  const decide = async (allow: boolean) => {
    if (disabled || busy || !onInteractionAction) return;
    setFailed(false);
    setBusy(true);
    try {
      if (!allow) {
        await onInteractionAction({
          type: 'skip',
          reason: 'The user declined this credential binding.',
        });
      } else if (data && !error && !isValidating && source === 'local') {
        await lambdaClient.personalCreds.approveConnector.mutate({
          messageId,
          requestDigest: data.requestDigest,
        });
        await onInteractionAction({ type: 'submit', payload: {} });
      }
    } catch {
      setFailed(true);
      void mutate();
    } finally {
      setBusy(false);
    }
  };

  const actions = custom && (
    <Flexbox horizontal gap={8} justify={'flex-end'} wrap={'wrap'}>
      {error && source === 'local' && (
        <Button disabled={disabled || busy || isValidating} onClick={() => void mutate()}>
          {t('retry', { ns: 'common' })}
        </Button>
      )}
      <Button disabled={disabled || busy} variant={'secondary'} onClick={() => decide(false)}>
        {t('builtins.lobe-creds.vault.reject')}
      </Button>
      <Button
        disabled={disabled || busy || isValidating || !!error || !data || source !== 'local'}
        variant={'primary'}
        onClick={() => decide(true)}
      >
        {t('builtins.lobe-creds.vault.approve')}
      </Button>
    </Flexbox>
  );
  return (
    <Flexbox gap={12} paddingInline={10}>
      <Text strong>{t('builtins.lobe-creds.apiName.callConnectorWithCredential')}</Text>
      {error || !data ? (
        <Text>
          {t(
            isLoading
              ? 'builtins.lobe-creds.vault.loading'
              : 'builtins.lobe-creds.vault.unavailable',
          )}
        </Text>
      ) : (
        <>
          <Text>{t('builtins.lobe-creds.vault.notice')}</Text>
          <Descriptions
            styles={{ content: { overflowWrap: 'anywhere' } }}
            items={[
              {
                label: t('builtins.lobe-creds.consent.credential'),
                children: (
                  <bdi>
                    {data.credential} ({data.key})
                  </bdi>
                ),
              },
              {
                label: t('builtins.lobe-creds.vault.destination'),
                children: <bdi dir="ltr">{data.endpoint}</bdi>,
              },
              {
                label: t('builtins.lobe-creds.vault.tool'),
                children: (
                  <bdi>
                    {data.identifier} / {data.toolName}
                  </bdi>
                ),
              },
              {
                label: t('builtins.lobe-creds.vault.arguments'),
                children: (
                  <pre {...stylex.props(styles.arguments)}>
                    {JSON.stringify(data.arguments, null, 2)}
                  </pre>
                ),
              },
            ]}
          />
        </>
      )}
      {failed && <Text type={'danger'}>{t('builtins.lobe-creds.vault.failed')}</Text>}
      {actionsPortalTarget ? createPortal(actions, actionsPortalTarget) : actions}
    </Flexbox>
  );
};
