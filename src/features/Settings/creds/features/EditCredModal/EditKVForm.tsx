'use client';

import { type UserCredSummary } from '@lobechat/types';
import { Button, Flexbox, Input, Spin, Text } from '@lobehub/ui';
import { Form, useForm } from '@lobehub/ui/form';
import { useMutation } from '@tanstack/react-query';
import { type FC, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usePermission } from '@/hooks/usePermission';

import { personalWriteErrorKey } from '../credError';
import CredFormFooter from '../CredFormFooter';
import { CredUsageField } from '../CredUsageField';
import { type KVFormValues } from '../kvPairs';
import KVPairsField from '../KVPairsField';
import { type VaultApi } from '../useCredsApi';
import { buildKVUpdateInput } from './kvUpdateInput';

interface EditKVFormProps {
  cred: UserCredSummary;
  credsApi: VaultApi;
  onCancel: () => void;
  onSuccess: () => void;
  /**
   * The stored values cannot be read back: the form starts empty, leaving it
   * empty keeps them, and filling it in replaces them all.
   */
  writeOnly?: boolean;
}

const EditKVForm: FC<EditKVFormProps> = ({
  cred,
  credsApi,
  onCancel,
  onSuccess,
  writeOnly: hidden,
}) => {
  const writeOnly = credsApi.local || hidden;
  const type = cred.type === 'kv-header' ? 'kv-header' : 'kv-env';
  const { t } = useTranslation('setting');
  const { allowed: canManageCredentials } = usePermission('manage_provider_key');
  const form = useForm<KVFormValues>({ onSubmit: (values) => handleSubmit(values) });
  const [validationError, setValidationError] = useState<string>();
  const [isLoading, setIsLoading] = useState(true);

  // Fetch decrypted values on mount
  useEffect(() => {
    const fetchDecryptedValues = async () => {
      if (credsApi.local || writeOnly) {
        form.setValues({
          description: cred.description,
          kvPairs: [{ key: '', value: '' }],
          name: cred.name,
        });
        setIsLoading(false);
        return;
      }

      if (!canManageCredentials) {
        setIsLoading(false);
        return;
      }

      try {
        const result = await credsApi.client.get.query({
          decrypt: true,
          id: cred.id,
        });

        // Convert values object to array of key-value pairs
        const values = (result as any).plaintext || {};
        const kvPairs = Object.entries(values).map(([key, value]) => ({
          key,
          value: value as string,
        }));

        form.setValues({
          description: cred.description,
          kvPairs: kvPairs.length > 0 ? kvPairs : [{ key: '', value: '' }],
          name: cred.name,
        });
      } catch {
        // If decryption fails, just show empty values
        form.setValues({
          description: cred.description,
          kvPairs: [{ key: '', value: '' }],
          name: cred.name,
        });
      } finally {
        setIsLoading(false);
      }
    };

    fetchDecryptedValues();
  }, [canManageCredentials, cred.id, cred.name, cred.description, credsApi, form, writeOnly]);

  const updateMutation = useMutation({
    gcTime: 0,
    mutationFn: async (input: Parameters<typeof credsApi.client.update.mutate>[0]) => {
      await credsApi.client.update.mutate(input);
    },
    onSuccess: () => {
      onSuccess();
    },
  });

  const handleSubmit = (values: KVFormValues) => {
    if (!canManageCredentials) return;

    const input = buildKVUpdateInput(cred.id, values, writeOnly, type);
    if ('error' in input) {
      setValidationError(t(input.error, { row: input.row }));
      return;
    }
    setValidationError(undefined);
    updateMutation.mutate(input);
  };

  if (isLoading) {
    return (
      <Flexbox align="center" justify="center" style={{ padding: 48 }}>
        <Spin />
      </Flexbox>
    );
  }

  return (
    <Form form={form} layout="vertical">
      <Form.Field label={t('creds.form.name')} name="name" required={t('creds.form.nameRequired')}>
        <Input disabled={!canManageCredentials} />
      </Form.Field>

      <KVPairsField
        disabled={!canManageCredentials}
        hint={writeOnly ? t('creds.writeOnly.editHint') : undefined}
        type={type}
      />

      <CredUsageField disabled={!canManageCredentials} />

      {validationError ? (
        <Text role="alert" type={'danger'}>
          {validationError}
        </Text>
      ) : (
        credsApi.local &&
        updateMutation.isError && (
          <Text type={'danger'}>{t(personalWriteErrorKey(updateMutation.error))}</Text>
        )
      )}
      <CredFormFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('creds.form.cancel')}
        </Button>
        <Button
          disabled={!canManageCredentials}
          htmlType="submit"
          loading={updateMutation.isPending}
          variant="primary"
        >
          {t('creds.form.save')}
        </Button>
      </CredFormFooter>
    </Form>
  );
};

export default EditKVForm;
