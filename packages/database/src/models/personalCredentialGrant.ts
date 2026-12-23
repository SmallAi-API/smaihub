import { and, eq, gt, isNull, sql } from 'drizzle-orm';

import { agents } from '../schemas/agent';
import { agentOperations as operations } from '../schemas/agentOperations';
import { userConnectors } from '../schemas/connector';
import { messagePlugins, messages } from '../schemas/message';
import {
  personalCredentialEvents as events,
  personalCredentialGrants as grants,
  personalCredentials as credentials,
} from '../schemas/personalCredential';
import { topics } from '../schemas/topic';
import type { LobeChatDatabase } from '../type';

type Binding = Pick<
  typeof grants.$inferSelect,
  'credentialId' | 'credentialVersion' | 'connectorId' | 'messageId' | 'requestDigest'
>;

export class PersonalCredentialGrantModel {
  constructor(
    private readonly db: LobeChatDatabase,
    private readonly userId: string,
  ) {}

  async request(messageId: string) {
    const userId = this.userId;
    const [row] = await this.db
      .select({
        agentId: agents.id,
        arguments: messagePlugins.arguments,
        apiName: messagePlugins.apiName,
        chatConfig: agents.chatConfig,
        identifier: messagePlugins.identifier,
        intervention: messagePlugins.intervention,
        toolCallId: messagePlugins.toolCallId,
        topicId: topics.id,
        type: messagePlugins.type,
      })
      .from(messagePlugins)
      .innerJoin(messages, eq(messages.id, messagePlugins.id))
      .innerJoin(topics, eq(topics.id, messages.topicId))
      .innerJoin(agents, eq(agents.id, topics.agentId))
      .where(
        and(
          eq(messagePlugins.id, messageId),
          eq(messagePlugins.userId, userId),
          isNull(messagePlugins.workspaceId),
          eq(messages.userId, userId),
          eq(messages.role, 'tool'),
          isNull(messages.workspaceId),
          isNull(messages.groupId),
          eq(messages.agentId, agents.id),
          eq(agents.userId, userId),
          isNull(agents.workspaceId),
          eq(topics.userId, userId),
          isNull(topics.senderId),
          isNull(topics.groupId),
          isNull(topics.workspaceId),
          sql`coalesce(${topics.trigger},'chat') = 'chat'`,
        ),
      );
    return row;
  }

  async operation(id: string, agentId: string, topicId: string) {
    const [row] = await this.db
      .select({ metadata: operations.metadata, status: operations.status })
      .from(operations)
      .where(
        and(
          eq(operations.id, id),
          eq(operations.userId, this.userId),
          eq(operations.agentId, agentId),
          eq(operations.topicId, topicId),
          isNull(operations.workspaceId),
          isNull(operations.parentOperationId),
          isNull(operations.taskId),
          eq(operations.trigger, 'chat'),
        ),
      );
    return row;
  }

  async findHeader(key: string) {
    const [row] = await this.db
      .select({
        id: credentials.id,
        key: credentials.key,
        name: credentials.name,
        version: credentials.version,
      })
      .from(credentials)
      .where(
        and(
          eq(credentials.userId, this.userId),
          eq(credentials.key, key),
          eq(credentials.type, 'kv-header'),
        ),
      );
    return row;
  }

  // Never interpret missing/decryption-failed credentials on a connector as "no auth".
  async isUncredentialed(id: string) {
    const [row] = await this.db
      .select({ id: userConnectors.id })
      .from(userConnectors)
      .where(
        and(
          eq(userConnectors.id, id),
          eq(userConnectors.userId, this.userId),
          isNull(userConnectors.workspaceId),
          isNull(userConnectors.credentials),
          isNull(userConnectors.oidcConfig),
          eq(userConnectors.isEnabled, true),
        ),
      );
    return !!row;
  }

  private current = (binding: Binding) =>
    and(
      eq(credentials.userId, this.userId),
      eq(credentials.id, binding.credentialId),
      eq(credentials.version, binding.credentialVersion),
      eq(credentials.type, 'kv-header'),
    );

  private matches = (binding: Binding) =>
    and(
      eq(grants.userId, this.userId),
      eq(grants.credentialId, binding.credentialId),
      eq(grants.credentialVersion, binding.credentialVersion),
      eq(grants.connectorId, binding.connectorId),
      eq(grants.messageId, binding.messageId),
      eq(grants.requestDigest, binding.requestDigest),
      isNull(grants.consumedAt),
      gt(grants.expiresAt, sql`clock_timestamp()`),
    );

  approve = (binding: Binding) =>
    this.db.transaction(async (tx) => {
      const [live] = await tx
        .select({ id: credentials.id })
        .from(credentials)
        .where(this.current(binding))
        .for('update');
      if (!live) return false;
      const [created] = await tx
        .insert(grants)
        .values({
          ...binding,
          userId: this.userId,
          expiresAt: sql`clock_timestamp() + interval '5 minutes'`,
        })
        .onConflictDoNothing()
        .returning({ id: grants.id });
      if (!created) {
        // A retry after a lost response does not extend the original window.
        const [same] = await tx.select({ id: grants.id }).from(grants).where(this.matches(binding));
        return !!same;
      }
      await tx.insert(events).values({
        action: 'approved',
        grantId: created.id,
        credentialId: live.id,
        userId: this.userId,
      });
      return true;
    });

  consume = (binding: Binding) =>
    this.db.transaction(async (tx) => {
      // Use the same lock order as rotation. At most one worker obtains the sealed value.
      const [live] = await tx
        .select({ id: credentials.id })
        .from(credentials)
        .where(this.current(binding))
        .for('update');
      if (!live) return;
      const [taken] = await tx
        .update(grants)
        .set({ consumedAt: sql`clock_timestamp()` })
        .where(this.matches(binding))
        .returning({ id: grants.id });
      if (!taken) return;
      await tx.insert(events).values({
        action: 'consumed',
        grantId: taken.id,
        credentialId: live.id,
        userId: this.userId,
      });
      const [row] = await tx
        .select({ ciphertext: credentials.ciphertext })
        .from(credentials)
        .where(this.current(binding));
      return row?.ciphertext;
    });
}
