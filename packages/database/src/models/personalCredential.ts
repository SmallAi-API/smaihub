import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';

import {
  personalCredentialEvents as events,
  personalCredentialGrants as grants,
  personalCredentials as credentials,
} from '../schemas/personalCredential';
import type { LobeChatDatabase } from '../type';

type Credential = typeof credentials.$inferSelect;
type NewCredential = Pick<Credential, 'id' | 'ciphertext' | 'name' | 'key' | 'type'> & {
  description?: string;
};

const summary = {
  createdAt: credentials.createdAt,
  description: credentials.description,
  id: credentials.id,
  key: credentials.key,
  name: credentials.name,
  type: credentials.type,
  updatedAt: credentials.updatedAt,
  version: credentials.version,
};

export class PersonalCredentialModel {
  constructor(
    private readonly db: LobeChatDatabase,
    private readonly userId: string,
  ) {}

  private owned = (id: number) => and(eq(credentials.userId, this.userId), eq(credentials.id, id));

  list = () =>
    this.db
      .select(summary)
      .from(credentials)
      .where(eq(credentials.userId, this.userId))
      .orderBy(asc(credentials.name), asc(credentials.id));

  listFacts = () =>
    this.db
      .select({
        description: credentials.description,
        key: credentials.key,
        name: credentials.name,
        type: credentials.type,
      })
      .from(credentials)
      .where(eq(credentials.userId, this.userId))
      .orderBy(asc(credentials.key));

  get = async (id: number) =>
    (await this.db.select(summary).from(credentials).where(this.owned(id)))[0];

  create = (input: NewCredential) =>
    this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(credentials)
        .values({ ...input, userId: this.userId })
        .onConflictDoNothing()
        .returning(summary);
      if (row)
        await tx
          .insert(events)
          .values({ action: 'created', credentialId: row.id, userId: this.userId });
      return row;
    });

  update = (
    id: number,
    version: number,
    patch: Partial<Pick<Credential, 'name' | 'description' | 'ciphertext'>>,
  ) =>
    this.db.transaction(async (tx) => {
      const rotating = patch.ciphertext !== undefined;
      const [row] = await tx
        .update(credentials)
        .set({ ...patch, ...(rotating && { version: version + 1 }) })
        .where(and(this.owned(id), eq(credentials.version, version)))
        .returning(summary);
      if (!row) return;
      // Rotation invalidates the version. Keep the unique message row so delayed
      // retries cannot mint another approval for the same request.
      if (rotating)
        await tx
          .update(grants)
          .set({ expiresAt: sql`clock_timestamp()` })
          .where(this.pending(id));
      await tx.insert(events).values({
        action: rotating ? 'rotated' : 'updated',
        credentialId: id,
        userId: this.userId,
      });
      return row;
    });

  remove = (id: number) =>
    this.db.transaction(async (tx) => {
      const [removed] = await tx
        .delete(credentials)
        .where(this.owned(id))
        .returning({ id: credentials.id });
      if (!removed) return false;
      await tx.insert(events).values({ action: 'deleted', credentialId: id, userId: this.userId });
      return true;
    });

  private pending = (id: number) =>
    and(
      eq(grants.credentialId, id),
      eq(grants.userId, this.userId),
      isNull(grants.consumedAt),
      gt(grants.expiresAt, sql`clock_timestamp()`),
    );

  revoke = (id: number) =>
    this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: credentials.id })
        .from(credentials)
        .where(this.owned(id))
        .for('update');
      if (!row) return 0;
      const revoked = await tx
        .update(grants)
        .set({ expiresAt: sql`clock_timestamp()` })
        .where(this.pending(id))
        .returning({ id: grants.id });
      if (revoked.length)
        await tx
          .insert(events)
          .values({ action: 'revoked', credentialId: id, userId: this.userId });
      return revoked.length;
    });
}
