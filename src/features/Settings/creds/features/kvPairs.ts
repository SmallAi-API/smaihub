export interface KVFormValues {
  description?: string;
  kvPairs: Array<{ key: string; value: string }>;
  name: string;
}

// Validate the original rows before reducing them to a map. A partial map would
// replace the entire credential, and duplicate names would already be lost.
export const parseKVPairs = (
  rows: KVFormValues['kvPairs'] = [],
  type: 'kv-env' | 'kv-header',
  allowEmpty = false,
):
  | {
      error: 'creds.form.pairDuplicate' | 'creds.form.pairIncomplete' | 'creds.form.pairRequired';
      row: number;
    }
  | { values: Record<string, string> } => {
  const names = new Set<string>();
  const entries: [string, string][] = [];
  for (const [index, { key, value }] of rows.entries()) {
    if (!key && !value) continue;
    const row = index + 1;
    if (!key?.trim() || !value?.trim()) return { error: 'creds.form.pairIncomplete', row };

    const name = type === 'kv-header' ? key.toLowerCase() : key;
    if (names.has(name)) return { error: 'creds.form.pairDuplicate', row };
    names.add(name);
    entries.push([key, value]);
  }
  if (!entries.length && !allowEmpty) return { error: 'creds.form.pairRequired', row: 1 };
  return { values: Object.fromEntries(entries) };
};
