// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import journal from '../migrations/meta/_journal.json';

const metaDir = path.join(__dirname, '../migrations/meta');

describe('user bio migration', () => {
  it('follows personal credentials so existing databases apply it', () => {
    const credentials = journal.entries.find((entry) => entry.tag === '0256_personal_credentials')!;
    const bio = journal.entries.find((entry) => entry.tag === '0257_user_bio');

    expect(credentials.idx).toBe(256);
    expect(bio?.idx).toBe(credentials.idx + 1);
    expect(bio?.when).toBeGreaterThan(credentials.when);
  });

  it('includes the nullable bio column in the current Drizzle snapshot', () => {
    const latest = journal.entries.at(-1)!;
    const filename = `${String(latest.idx).padStart(4, '0')}_snapshot.json`;
    const snapshot = JSON.parse(readFileSync(path.join(metaDir, filename), 'utf8'));

    expect(snapshot.tables['public.users'].columns.bio).toMatchObject({
      notNull: false,
      type: 'text',
    });
  });
});
