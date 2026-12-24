// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

import journal from '../migrations/meta/_journal.json';

const migrations = path.join(__dirname, '../migrations');

describe('file reference migration', () => {
  it('follows the local user bio migration and retains the personal vault', () => {
    const bio = journal.entries.find(({ tag }) => tag === '0257_user_bio')!;
    const refs = journal.entries[bio.idx + 1];

    expect(refs).toMatchObject({ idx: bio.idx + 1, tag: '0258_files_ref' });
    expect(refs.when).toBeGreaterThan(bio.when);

    const latest = String(journal.entries.at(-1)!.idx).padStart(4, '0');
    const file = path.join(migrations, 'meta', `${latest}_snapshot.json`);
    const { tables } = JSON.parse(readFileSync(file, 'utf8'));

    expect(tables['public.personal_credentials']).toBeDefined();
    expect(tables['public.files'].columns).toMatchObject({
      ref_id: { notNull: false, type: 'text' },
      ref_type: { notNull: false, type: 'text' },
    });
  });

  it('preserves existing files and allows the migration to run twice', async () => {
    const sql = readFileSync(path.join(migrations, '0258_files_ref.sql'), 'utf8');
    const db = new PGlite();
    try {
      await db.exec("CREATE TABLE files (id text PRIMARY KEY); INSERT INTO files VALUES ('old')");
      await db.exec(sql);
      await db.exec("INSERT INTO files (id, ref_type, ref_id) VALUES ('new', 'message', 'm1')");
      await db.exec(sql);

      const files = await db.query('SELECT id, ref_type, ref_id FROM files ORDER BY id');
      expect(files.rows).toEqual([
        { id: 'new', ref_id: 'm1', ref_type: 'message' },
        { id: 'old', ref_id: null, ref_type: null },
      ]);
      const indexes = await db.query(
        "SELECT indexdef FROM pg_indexes WHERE tablename = 'files' AND indexname = 'files_ref_type_ref_id_idx'",
      );
      expect(indexes.rows).toEqual([{ indexdef: expect.stringContaining('(ref_type, ref_id)') }]);
    } finally {
      await db.close();
    }
  }, 30_000);
});
