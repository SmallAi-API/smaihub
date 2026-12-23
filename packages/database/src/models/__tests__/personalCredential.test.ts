import { eq, inArray } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { getTestDB } from '../../core/getTestDB';
import { personalCredentialEvents, personalCredentials, users } from '../../schemas';
import { PersonalCredentialModel } from '../personalCredential';

const db = await getTestDB();
const owner = new PersonalCredentialModel(db, 'owner');
const other = new PersonalCredentialModel(db, 'other');
const entry = {
  ciphertext: 'sealed',
  id: 12345678912345,
  key: 'sample',
  name: 'Sample',
  type: 'kv-header' as const,
};

beforeEach(async () => {
  await db.delete(users).where(inArray(users.id, ['owner', 'other']));
  await db.insert(users).values([{ id: 'owner' }, { id: 'other' }]);
  await owner.create(entry);
});

describe('personal credentials', () => {
  it('isolates reads and changes even when two users have the same key', async () => {
    expect(await other.get(entry.id)).toBeUndefined();
    expect(await other.listFacts()).toEqual([]);
    expect(await other.update(entry.id, 1, { name: 'wrong' })).toBeUndefined();
    expect(await other.remove(entry.id)).toBe(false);
    expect(await other.create({ ...entry, id: 42 })).toMatchObject({ id: 42 });
    expect(await owner.create({ ...entry, id: 43 })).toBeUndefined();
    const [row] = await owner.list();
    expect(row).toMatchObject({ id: entry.id, name: 'Sample' });
    expect(row).not.toHaveProperty('ciphertext');
    expect(await owner.listFacts()).toEqual([
      { key: entry.key, description: null, name: 'Sample', type: 'kv-header' },
    ]);
  });

  it('keeps metadata edits separate from rotation and rejects stale writers', async () => {
    await owner.update(entry.id, 1, { name: 'Renamed', ciphertext: undefined });
    expect(await owner.get(entry.id)).toMatchObject({ version: 1, name: 'Renamed' });
    const results = await Promise.all(
      ['sealed-a', 'sealed-b'].map((ciphertext) => owner.update(entry.id, 1, { ciphertext })),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await owner.get(entry.id)).toMatchObject({ version: 2 });
    expect(await owner.remove(entry.id)).toBe(true);
    expect(
      await db.select().from(personalCredentials).where(eq(personalCredentials.userId, 'owner')),
    ).toHaveLength(0);
    const events = await db
      .select()
      .from(personalCredentialEvents)
      .where(eq(personalCredentialEvents.userId, 'owner'));
    expect(events.map((e) => e.action).sort()).toEqual([
      'created',
      'deleted',
      'rotated',
      'updated',
    ]);
  });
});
