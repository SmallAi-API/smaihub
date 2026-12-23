'use client';

import { Button, Flexbox, Segmented, Text } from '@lobehub/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { retryVaultSource, useVaultSource } from '@/hooks/useScopedCreds';

import { localCredsApi, personalCredsApi } from './useCredsApi';

/** The selector affects management only. Chat always follows the server's configured source. */
export const useVaultSelection = () => {
  const source = useVaultSource();
  const [market, setMarket] = useState(false);
  const local = source === 'local' && !market;
  const { t } = useTranslation('setting');
  const selector =
    source === null ? (
      <Flexbox align={'center'} gap={12}>
        <Text>{t('creds.local.configError')}</Text>
        <Button onClick={() => void retryVaultSource()}>{t('retry', { ns: 'common' })}</Button>
      </Flexbox>
    ) : source === 'local' ? (
      <Flexbox gap={8}>
        <Segmented
          value={local ? 'local' : 'market'}
          options={[
            { label: t('creds.local.title'), value: 'local' },
            { label: t('creds.local.market'), value: 'market' },
          ]}
          onChange={(next) => setMarket(next === 'market')}
        />
        <Text type={'secondary'}>
          {t(local ? 'creds.local.notice' : 'creds.local.marketNotice')}
        </Text>
      </Flexbox>
    ) : null;
  return { api: local ? localCredsApi : personalCredsApi, local, ready: !!source, selector };
};
