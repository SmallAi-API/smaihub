'use client';

import { Button, Input } from '@lobehub/ui';
import { Form, useForm } from '@lobehub/ui/form';
import { useMutation } from '@tanstack/react-query';
import { type FC, useState } from 'react';
import { useTranslation } from 'react-i18next';

import InlineErrorText from '@/components/InlineErrorText';
import { type InlineErrorState, toInlineError } from '@/components/InlineErrorText/errorDetail';

import { credErrorKey, personalWriteErrorKey } from '../credError';
import CredFormFooter from '../CredFormFooter';
import { CredUsageField } from '../CredUsageField';
import { type KVFormValues, parseKVPairs } from '../kvPairs';
import KVPairsField from '../KVPairsField';
import { createExtras, type VaultApi } from '../useCredsApi';

/** Fields a caller can fill in ahead, e.g. a GitHub token's key and variable name. */
export interface KVCredPreset {
  description?: string;
  key: string;
  /** Variable names; their values stay for the person to paste. */
  keys: string[];
  name: string;
}

interface KVCredFormProps {
  credsApi: VaultApi;
  disabled?: boolean;
  onCancel: () => void;
  onSuccess: () => void;
  preset?: KVCredPreset;
  type: 'kv-env' | 'kv-header';
}

const KVCredForm: FC<KVCredFormProps> = ({
  credsApi,
  type,
  disabled,
  onCancel,
  onSuccess,
  preset,
}) => {
  const { t } = useTranslation('setting');
  const form = useForm<KVFormValues>({
    initialValues: (preset
      ? {
          description: preset.description,
          kvPairs: preset.keys.map((key) => ({ key, value: '' })),
          name: preset.name,
        }
      : { kvPairs: [{ key: '', value: '' }] }) as KVFormValues,
    onSubmit: (values) => handleSubmit(values),
  });

  /**
   * Create failures (including Market's 409 slot conflicts) render above the submit row: the
   * modal stays open and the user's next move is on this form, not behind a corner toast.
   */
  const [submitError, setSubmitError] = useState<InlineErrorState | null>(null);

  const createMutation = useMutation({
    gcTime: 0,
    mutationFn: async (
      input: Pick<KVFormValues, 'description' | 'name'> & {
        values: Record<string, string>;
      },
    ) => {
      await credsApi.client.createKV.mutate({
        ...input,
        // A preset keeps its fixed key, which skills look the credential up by;
        // otherwise the server derives one from the name.
        key: preset?.key,
        type,
        ...createExtras(credsApi),
      });
    },
    onError: (error) => {
      setSubmitError(
        credsApi.local
          ? toInlineError(t(personalWriteErrorKey(error)), undefined)
          : toInlineError(t(credErrorKey(error, 'creds.errors.createFailed')), error),
      );
    },
    onSuccess: () => {
      onSuccess();
    },
  });

  const handleSubmit = ({ description, kvPairs, name }: KVFormValues) => {
    if (disabled) return;

    const parsed = parseKVPairs(kvPairs, type);
    if ('error' in parsed) {
      setSubmitError(toInlineError(t(parsed.error, { row: parsed.row }), undefined));
      return;
    }
    setSubmitError(null);
    createMutation.mutate({ description, name, values: parsed.values });
  };

  return (
    <Form form={form} layout="vertical">
      <Form.Field label={t('creds.form.name')} name="name" required={t('creds.form.nameRequired')}>
        <Input
          disabled={disabled}
          placeholder={type === 'kv-env' ? 'OpenAI API Key' : 'Internal API Token'}
        />
      </Form.Field>

      <KVPairsField
        disabled={disabled}
        type={type}
        hint={
          credsApi.local
            ? t(type === 'kv-env' ? 'creds.local.envHint' : 'creds.local.headerHint')
            : undefined
        }
      />

      <CredUsageField disabled={disabled} />

      {submitError && (
        <InlineErrorText detail={submitError.detail}>{submitError.summary}</InlineErrorText>
      )}

      <CredFormFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('creds.form.cancel')}
        </Button>
        <Button
          disabled={disabled}
          htmlType="submit"
          loading={createMutation.isPending}
          variant="primary"
        >
          {t('creds.form.submit')}
        </Button>
      </CredFormFooter>
    </Form>
  );
};

export default KVCredForm;
