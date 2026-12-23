import type { PersonalVaultType } from '@lobechat/types';
import { bigint, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { createdAt, timestamptz, updatedAt } from './_helpers';
import { userConnectors } from './connector';
import { messagePlugins } from './message';
import { users } from './user';

const owner = () =>
  text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

/** Application-generated safe integers preserve the existing vault UI contract. */
export const personalCredentials = pgTable(
  'personal_credentials',
  {
    id: bigint('id', { mode: 'number' }).primaryKey(),
    userId: owner(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    type: text('type').$type<PersonalVaultType>().notNull(),
    ciphertext: text('ciphertext').notNull(),
    version: integer('version').default(1).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('personal_credentials_owner_key_unique').on(t.userId, t.key)],
);

/** One approval per tool message. The digest pins the endpoint and arguments without storing them again. */
export const personalCredentialGrants = pgTable(
  'personal_credential_grants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: owner(),
    credentialId: bigint('credential_id', { mode: 'number' })
      .notNull()
      .references(() => personalCredentials.id, { onDelete: 'cascade' }),
    credentialVersion: integer('credential_version').notNull(),
    connectorId: uuid('connector_id')
      .notNull()
      .references(() => userConnectors.id, { onDelete: 'cascade' }),
    messageId: text('message_id')
      .notNull()
      .references(() => messagePlugins.id, { onDelete: 'cascade' }),
    requestDigest: text('request_digest').notNull(),
    createdAt: createdAt(),
    expiresAt: timestamptz('expires_at').notNull(),
    consumedAt: timestamptz('consumed_at'),
  },
  (t) => [
    uniqueIndex('personal_credential_grants_message_unique').on(t.messageId),
    index('personal_credential_grants_owner_credential_idx').on(t.userId, t.credentialId),
    index('personal_credential_grants_connector_idx').on(t.connectorId),
  ],
);

export const personalCredentialEvents = pgTable(
  'personal_credential_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: owner(),
    credentialId: bigint('credential_id', { mode: 'number' }).notNull(),
    action: text('action')
      .$type<'created' | 'updated' | 'rotated' | 'deleted' | 'approved' | 'consumed' | 'revoked'>()
      .notNull(),
    grantId: uuid('grant_id'),
    createdAt: createdAt(),
  },
  (t) => [index('personal_credential_events_owner_idx').on(t.userId, t.createdAt)],
);
