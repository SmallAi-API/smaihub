import { describe, expect, it } from 'vitest';

import { parseKVPairs } from './kvPairs';

describe('credential creation', () => {
  it('requires a complete pair even when every row is empty', () => {
    expect(parseKVPairs([{ key: '', value: '' }], 'kv-header')).toMatchObject({
      error: 'creds.form.pairRequired',
    });
  });

  it('rejects case-insensitive header duplicates and reports the original row', () => {
    const rows = [
      { key: 'Authorization', value: 'example' },
      { key: '', value: '' },
      { key: 'authorization', value: 'other' },
    ];
    expect(parseKVPairs(rows, 'kv-header')).toEqual({ error: 'creds.form.pairDuplicate', row: 3 });
  });

  it('preserves case-sensitive variable names and the exact input values', () => {
    const rows = [
      { key: 'TOKEN', value: ' example ' },
      { key: 'token', value: 'other' },
    ];
    expect(parseKVPairs(rows, 'kv-env')).toEqual({
      values: { TOKEN: ' example ', token: 'other' },
    });
  });
});
