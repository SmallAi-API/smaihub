import { type KVFormValues, parseKVPairs } from '../kvPairs';

/**
 * The `update` request for a key-value credential edited in the form.
 *
 * Only a completely blank write-only form may omit `values` to keep the
 * stored credential. Complete replacements always contain the full set.
 */
export const buildKVUpdateInput = (
  id: number,
  values: KVFormValues,
  writeOnly?: boolean,
  type: 'kv-env' | 'kv-header' = 'kv-env',
) => {
  const parsed = parseKVPairs(values.kvPairs, type, true);
  if ('error' in parsed) return parsed;
  const pairs = parsed.values;
  const keepValues = writeOnly && Object.keys(pairs).length === 0;

  return {
    description: values.description,
    id,
    name: values.name,
    ...(keepValues ? {} : { values: pairs }),
  };
};
