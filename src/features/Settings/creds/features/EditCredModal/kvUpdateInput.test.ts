import { describe, expect, it } from 'vitest';

import { buildKVUpdateInput } from './kvUpdateInput';

describe('buildKVUpdateInput', () => {
  it('keeps the stored values of a write-only credential when no pair is entered', () => {
    const input = buildKVUpdateInput(
      7,
      { kvPairs: [{ key: '', value: '' }], name: 'Team token' },
      true,
    );

    expect(input).toEqual({ description: undefined, id: 7, name: 'Team token' });
    expect(input).not.toHaveProperty('values');
  });

  it.each([
    { key: '', value: 'replacement' },
    { key: 'TOKEN', value: '' },
    { key: ' ', value: 'replacement' },
    { key: 'TOKEN', value: '   ' },
  ])('blocks incomplete replacements even when no other row was filled ($key)', (pair) => {
    expect(buildKVUpdateInput(7, { kvPairs: [pair], name: 'Team' }, true)).toEqual({
      error: 'creds.form.pairIncomplete',
      row: 1,
    });
  });

  it('rejects the entire replacement when one row is incomplete', () => {
    const kvPairs = [
      { key: 'FIRST', value: 'new-value' },
      { key: 'SECOND', value: '' },
    ];
    expect(buildKVUpdateInput(7, { kvPairs, name: 'Team' }, true)).toEqual({
      error: 'creds.form.pairIncomplete',
      row: 2,
    });
  });

  it('rejects a duplicate key before converting the rows into an object', () => {
    const kvPairs = [
      { key: 'TOKEN', value: 'one' },
      { key: 'TOKEN', value: 'two' },
    ];
    expect(buildKVUpdateInput(7, { kvPairs, name: 'Team' }, true)).toEqual({
      error: 'creds.form.pairDuplicate',
      row: 2,
    });
  });

  it('replaces the values of a write-only credential and ignores fully empty rows', () => {
    const input = buildKVUpdateInput(
      7,
      {
        kvPairs: [
          { key: 'TEAM_TOKEN', value: 'new-value' },
          { key: '', value: '' },
        ],
        name: 'Team token',
      },
      true,
    );

    expect(input).toMatchObject({ values: { TEAM_TOKEN: 'new-value' } });
  });

  it('always sends the values of a readable credential', () => {
    expect(buildKVUpdateInput(7, { kvPairs: [], name: 'Mine' })).toMatchObject({ values: {} });
  });
});
