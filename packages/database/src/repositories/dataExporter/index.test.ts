import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getTestDB } from '../../core/getTestDB';
import {
  agents,
  agentsKnowledgeBases,
  agentsToSessions,
  files,
  filesToSessions,
  globalFiles,
  knowledgeBaseFiles,
  knowledgeBases,
  messagePlugins,
  messages,
  sessionGroups,
  sessions,
  threads,
  topics,
  users,
  userSettings,
  workspaces,
} from '../../schemas';
import type { LobeChatDatabase } from '../../type';
import { DATA_EXPORT_CONFIG, DataExporterRepos } from './index';

let db: LobeChatDatabase;

// 设置测试数据
describe('DataExporterRepos', () => {
  // 测试数据 ID
  const testIds = {
    userId: 'test-user-id',
    fileId: 'test-file-id',
    fileHash: 'test-file-hash',
    sessionId: 'test-session-id',
    agentId: 'test-agent-id',
    topicId: 'test-topic-id',
    messageId: 'test-message-id',
    knowledgeBaseId: 'test-kb-id',
  };

  // 设置测试环境
  const userId: string = testIds.userId;

  beforeAll(async () => {
    db = await getTestDB();
  }, 30000);

  const setupTestData = async () => {
    await db.transaction(async (trx) => {
      // 用户数据
      await trx.insert(users).values({
        id: testIds.userId,
        username: 'testuser',
        email: 'test@example.com',
      });

      // 用户设置
      await trx.insert(userSettings).values({
        id: testIds.userId,
        general: { theme: 'light' },
      });

      // 全局文件
      await trx.insert(globalFiles).values({
        hashId: testIds.fileHash,
        fileType: 'text/plain',
        size: 1024,
        url: 'https://example.com/test-file.txt',
        creator: testIds.userId,
      });

      // 文件数据
      await trx.insert(files).values({
        id: testIds.fileId,
        userId: testIds.userId,
        fileType: 'text/plain',
        fileHash: testIds.fileHash,
        name: 'test-file.txt',
        size: 1024,
        url: 'https://example.com/test-file.txt',
      });

      // 会话组
      await trx.insert(sessionGroups).values({
        name: 'Test Group',
        userId: testIds.userId,
      });

      // 会话
      await trx.insert(sessions).values({
        id: testIds.sessionId,
        slug: 'test-session',
        title: 'Test Session',
        userId: testIds.userId,
      });

      // 主题
      await trx.insert(topics).values({
        id: testIds.topicId,
        title: 'Test Topic',
        sessionId: testIds.sessionId,
        userId: testIds.userId,
      });

      // 消息
      await trx.insert(messages).values({
        id: testIds.messageId,
        role: 'user',
        content: 'Hello, world!',
        userId: testIds.userId,
        sessionId: testIds.sessionId,
        topicId: testIds.topicId,
      });

      // 代理
      await trx.insert(agents).values({
        id: testIds.agentId,
        title: 'Test Agent',
        userId: testIds.userId,
      });

      // 代理到会话的关联
      await trx.insert(agentsToSessions).values({
        agentId: testIds.agentId,
        sessionId: testIds.sessionId,
        userId: testIds.userId,
      });

      // 文件到会话的关联
      await trx.insert(filesToSessions).values({
        fileId: testIds.fileId,
        sessionId: testIds.sessionId,
        userId: testIds.userId,
      });

      // 知识库
      await trx.insert(knowledgeBases).values({
        id: testIds.knowledgeBaseId,
        name: 'Test Knowledge Base',
        userId: testIds.userId,
      });

      // 知识库文件
      await trx.insert(knowledgeBaseFiles).values({
        knowledgeBaseId: testIds.knowledgeBaseId,
        fileId: testIds.fileId,
        userId: testIds.userId,
      });

      // 代理知识库
      await trx.insert(agentsKnowledgeBases).values({
        agentId: testIds.agentId,
        knowledgeBaseId: testIds.knowledgeBaseId,
        userId: testIds.userId,
      });
    });
  };

  beforeEach(async () => {
    // 清理并插入测试数据
    await db.delete(users);
    await db.delete(globalFiles);
    await setupTestData();
  }, 30000);

  afterEach(async () => {
    await db.delete(users);
    await db.delete(globalFiles);

    vi.restoreAllMocks();
  });

  describe('export', () => {
    it('should export all user data correctly', async () => {
      // 创建导出器实例
      const dataExporter = new DataExporterRepos(db, userId);

      // 执行导出
      const result = await dataExporter.export();

      // 验证基础表导出结果
      // expect(result).toHaveProperty('users');
      // expect(result.users).toHaveLength(1);
      // expect(result.users[0]).toHaveProperty('id', testIds.userId);
      // expect(result.users[0]).not.toHaveProperty('userId'); // userId 字段应该被移除

      expect(result).toHaveProperty('userSettings');
      expect(result.userSettings).toHaveLength(1);
      expect(result.userSettings[0]).toHaveProperty('id', testIds.userId);

      // expect(result).toHaveProperty('files');
      // expect(result.files).toHaveLength(1);
      // expect(result.files[0]).toHaveProperty('id', testIds.fileId);
      // expect(result.files[0]).toHaveProperty('fileHash', testIds.fileHash);
      // expect(result.files[0]).not.toHaveProperty('userId');

      expect(result).toHaveProperty('sessions');
      expect(result.sessions).toHaveLength(1);
      expect(result.sessions[0]).toHaveProperty('id', testIds.sessionId);

      expect(result).toHaveProperty('topics');
      expect(result.topics).toHaveLength(1);
      expect(result.topics[0]).toHaveProperty('id', testIds.topicId);

      expect(result).toHaveProperty('messages');
      expect(result.messages).toHaveLength(1);
      expect(result.messages[0]).toHaveProperty('id', testIds.messageId);

      expect(result).toHaveProperty('agents');
      expect(result.agents).toHaveLength(1);
      expect(result.agents[0]).toHaveProperty('id', testIds.agentId);

      // expect(result).toHaveProperty('knowledgeBases');
      // expect(result.knowledgeBases).toHaveLength(1);
      // expect(result.knowledgeBases[0]).toHaveProperty('id', testIds.knowledgeBaseId);

      // 验证关联表导出结果
      // expect(result).toHaveProperty('globalFiles');
      // expect(result.globalFiles).toHaveLength(1);
      // expect(result.globalFiles[0]).toHaveProperty('hashId', testIds.fileHash);

      expect(result).toHaveProperty('agentsToSessions');
      expect(result.agentsToSessions).toHaveLength(1);
      expect(result.agentsToSessions[0]).toHaveProperty('agentId', testIds.agentId);
      expect(result.agentsToSessions[0]).toHaveProperty('sessionId', testIds.sessionId);

      // expect(result).toHaveProperty('filesToSessions');
      // expect(result.filesToSessions).toHaveLength(1);
      // expect(result.filesToSessions[0]).toHaveProperty('fileId', testIds.fileId);
      // expect(result.filesToSessions[0]).toHaveProperty('sessionId', testIds.sessionId);

      // expect(result).toHaveProperty('knowledgeBaseFiles');
      // expect(result.knowledgeBaseFiles).toHaveLength(1);
      // expect(result.knowledgeBaseFiles[0]).toHaveProperty(
      //   'knowledgeBaseId',
      //   testIds.knowledgeBaseId,
      // );
      // expect(result.knowledgeBaseFiles[0]).toHaveProperty('fileId', testIds.fileId);
    });

    it('should handle empty database gracefully', async () => {
      // 清空数据库

      await db.delete(users);
      await db.delete(globalFiles);

      // 创建导出器实例
      const dataExporter = new DataExporterRepos(db, userId);

      // 执行导出
      const result = await dataExporter.export();

      // 验证所有表都返回空数组
      DATA_EXPORT_CONFIG.baseTables.forEach(({ table }) => {
        expect(result).toHaveProperty(table);
        expect(result[table]).toEqual([]);
      });

      DATA_EXPORT_CONFIG.relationTables.forEach(({ table }) => {
        expect(result).toHaveProperty(table);
        expect(result[table]).toEqual([]);
      });
    });

    it('should handle database query errors', async () => {
      // 模拟查询错误
      // @ts-ignore
      vi.spyOn(db.query.users, 'findMany').mockRejectedValueOnce(new Error('Database error'));

      // 创建导出器实例
      const dataExporter = new DataExporterRepos(db, userId);

      // 执行导出
      const result = await dataExporter.export();

      // 验证其他表仍然被导出
      expect(result).toHaveProperty('sessions');
      expect(result.sessions).toHaveLength(1);
    });

    it('should skip relation tables when source tables have no data', async () => {
      // Delete agents and sessions, so agentsToSessions source tables have no data
      await db.delete(agentsToSessions);
      await db.delete(agents);
      await db.delete(messages);
      await db.delete(topics);
      await db.delete(sessions);

      const dataExporter = new DataExporterRepos(db, userId);
      const result = await dataExporter.export();
      // agentsToSessions should be empty because both source tables have no data
      expect(result).toHaveProperty('agentsToSessions');
      expect(result.agentsToSessions).toEqual([]);
    });

    it('should handle base table query error gracefully', async () => {
      // Mock a specific base table to throw an error
      // @ts-ignore
      vi.spyOn(db.query.userSettings, 'findMany').mockRejectedValueOnce(
        new Error('DB connection failed'),
      );

      const dataExporter = new DataExporterRepos(db, userId);
      const result = await dataExporter.export();

      // userSettings should return empty array due to error handling
      expect(result).toHaveProperty('userSettings');
      expect(result.userSettings).toEqual([]);
      // Other tables should still export successfully
      expect(result.sessions).toHaveLength(1);
    });

    it('should handle relation table query error gracefully', async () => {
      // Mock agentsToSessions query to throw an error
      // @ts-ignore
      vi.spyOn(db.query.agentsToSessions, 'findMany').mockRejectedValueOnce(
        new Error('Relation query failed'),
      );

      const dataExporter = new DataExporterRepos(db, userId);
      const result = await dataExporter.export();

      // agentsToSessions should return empty array due to error handling
      expect(result).toHaveProperty('agentsToSessions');
      expect(result.agentsToSessions).toEqual([]);

      // Base tables should still export successfully
      expect(result.sessions).toHaveLength(1);
    });

    it('should exclude agent-share visitor rows from the creator export', async () => {
      // Agent-share visitor conversations are persisted under the creator's
      // userId with a non-null topics.senderId, so only the senderId marks them
      // as third-party data.
      const visitorUserId = 'share-visitor-user-id';

      await db.transaction(async (trx) => {
        await trx.insert(users).values({
          email: 'visitor@example.com',
          id: visitorUserId,
          username: 'visitor',
        });
        await trx.insert(topics).values({
          id: 'visitor-topic-id',
          senderId: visitorUserId,
          sessionId: testIds.sessionId,
          title: 'Visitor Topic',
          userId,
        });
        await trx.insert(messages).values({
          content: 'Visitor message',
          id: 'visitor-message-id',
          role: 'user',
          sessionId: testIds.sessionId,
          topicId: 'visitor-topic-id',
          userId,
        });
        await trx.insert(messagePlugins).values({
          id: 'visitor-message-id',
          identifier: 'visitor-plugin',
          userId,
        });
        await trx.insert(threads).values({
          id: 'visitor-thread-id',
          title: 'Visitor Thread',
          topicId: 'visitor-topic-id',
          type: 'continuation',
          userId,
        });
        await trx.insert(threads).values({
          id: 'own-thread-id',
          title: 'Own Thread',
          topicId: testIds.topicId,
          type: 'continuation',
          userId,
        });
        await trx.insert(messagePlugins).values({
          id: testIds.messageId,
          identifier: 'own-plugin',
          userId,
        });
      });

      const result = await new DataExporterRepos(db, userId).export();

      expect(result.topics.map((topic) => topic.id)).toEqual([testIds.topicId]);
      expect(result.messages.map((message) => message.id)).toEqual([testIds.messageId]);
      expect(result.threads.map((thread) => thread.id)).toEqual(['own-thread-id']);
      expect(result.messagePlugins.map((plugin) => plugin.id)).toEqual([testIds.messageId]);
    });

    it('should correlate the message-ref visitor filter on the parent message id', () => {
      // An uncorrelated `id IN (SELECT id FROM messages …)` under the OR runs as
      // a hashed SubPlan over the whole messages table in production. The
      // filter must look up each row's own parent message instead.
      const repo = new DataExporterRepos(db, userId) as any;
      const condition = repo.buildShareVisitorCondition(
        { column: 'id', via: 'messageRef' },
        messagePlugins,
      );
      const { sql } = db.select().from(messagePlugins).where(condition).toSQL();

      expect(sql).toContain('"messages"."id" = "message_plugins"."id"');
      expect(sql).not.toMatch(/"message_plugins"\."id" in \(select/i);
    });

    it('should export data for a different user', async () => {
      // 创建另一个用户
      const anotherUserId = 'another-user-id';
      await db.transaction(async (trx) => {
        await trx.insert(users).values({
          id: anotherUserId,
          username: 'anotheruser',
          email: 'another@example.com',
        });
        await trx.insert(sessions).values({
          id: 'another-session-id',
          slug: 'another-session',
          title: 'Another Session',
          userId: anotherUserId,
        });
      });

      // 创建导出器实例，使用另一个用户 ID
      const dataExporter = new DataExporterRepos(db, anotherUserId);

      // 执行导出
      const result = await dataExporter.export();

      // 验证只导出了另一个用户的数据
      // expect(result).toHaveProperty('users');
      // expect(result.users).toHaveLength(1);
      // expect(result.users[0]).toHaveProperty('id', anotherUserId);

      expect(result).toHaveProperty('sessions');
      expect(result.sessions).toHaveLength(1);
      expect(result.sessions[0]).not.toHaveProperty('userId', anotherUserId);
      expect(result.sessions[0]).toHaveProperty('id', 'another-session-id');
    });

    it('should not include workspace-scoped rows in personal export', async () => {
      const workspaceId = 'workspace-export-filter';

      await db.transaction(async (trx) => {
        await trx.insert(workspaces).values({
          id: workspaceId,
          name: 'Workspace Export Filter',
          primaryOwnerId: userId,
          slug: workspaceId,
        });
        await trx.insert(agents).values({
          id: 'workspace-agent-id',
          title: 'Workspace Agent',
          userId,
          workspaceId,
        });
        await trx.insert(sessions).values({
          id: 'workspace-session-id',
          slug: 'workspace-session',
          title: 'Workspace Session',
          userId,
          workspaceId,
        });
        await trx.insert(topics).values({
          id: 'workspace-topic-id',
          sessionId: 'workspace-session-id',
          title: 'Workspace Topic',
          userId,
          workspaceId,
        });
        await trx.insert(messages).values({
          content: 'Workspace message',
          id: 'workspace-message-id',
          role: 'user',
          sessionId: 'workspace-session-id',
          topicId: 'workspace-topic-id',
          userId,
          workspaceId,
        });
      });

      const result = await new DataExporterRepos(db, userId).export();

      expect(result.agents.map((agent) => agent.id)).toEqual([testIds.agentId]);
      expect(result.sessions.map((session) => session.id)).toEqual([testIds.sessionId]);
      expect(result.topics.map((topic) => topic.id)).toEqual([testIds.topicId]);
      expect(result.messages.map((message) => message.id)).toEqual([testIds.messageId]);
    });

    it('should export only the selected workspace scope when workspaceId is provided', async () => {
      const workspaceId = 'workspace-export-scope';
      const otherWorkspaceId = 'workspace-export-other';

      await db.transaction(async (trx) => {
        await trx.insert(workspaces).values([
          {
            id: workspaceId,
            name: 'Workspace Export Scope',
            primaryOwnerId: userId,
            slug: workspaceId,
          },
          {
            id: otherWorkspaceId,
            name: 'Other Workspace Export Scope',
            primaryOwnerId: userId,
            slug: otherWorkspaceId,
          },
        ]);
        await trx.insert(agents).values([
          {
            id: 'workspace-agent-id',
            title: 'Workspace Agent',
            userId,
            workspaceId,
          },
          {
            id: 'other-workspace-agent-id',
            title: 'Other Workspace Agent',
            userId,
            workspaceId: otherWorkspaceId,
          },
        ]);
        await trx.insert(sessions).values([
          {
            id: 'workspace-session-id',
            slug: 'workspace-session',
            title: 'Workspace Session',
            userId,
            workspaceId,
          },
          {
            id: 'other-workspace-session-id',
            slug: 'other-workspace-session',
            title: 'Other Workspace Session',
            userId,
            workspaceId: otherWorkspaceId,
          },
        ]);
        await trx.insert(agentsToSessions).values({
          agentId: 'workspace-agent-id',
          sessionId: 'workspace-session-id',
          userId,
        });
        await trx.insert(topics).values({
          id: 'workspace-topic-id',
          sessionId: 'workspace-session-id',
          title: 'Workspace Topic',
          userId,
          workspaceId,
        });
        await trx.insert(messages).values({
          content: 'Workspace message',
          id: 'workspace-message-id',
          role: 'user',
          sessionId: 'workspace-session-id',
          topicId: 'workspace-topic-id',
          userId,
          workspaceId,
        });
      });

      const result = await new DataExporterRepos(db, userId, workspaceId).export();

      expect(result.userSettings).toEqual([]);
      expect(result.agents.map((agent) => agent.id)).toEqual(['workspace-agent-id']);
      expect(result.sessions.map((session) => session.id)).toEqual(['workspace-session-id']);
      expect(result.topics.map((topic) => topic.id)).toEqual(['workspace-topic-id']);
      expect(result.messages.map((message) => message.id)).toEqual(['workspace-message-id']);
      expect(result.agentsToSessions).toHaveLength(1);
      expect(result.agentsToSessions[0]).toMatchObject({
        agentId: 'workspace-agent-id',
        sessionId: 'workspace-session-id',
      });
    });
  });

  describe('exportBatches', () => {
    const collect = async (repo: DataExporterRepos, batchSize?: number) => {
      const order: string[] = [];
      const batches: { rows: any[]; table: string }[] = [];
      for await (const batch of repo.exportBatches({ batchSize })) {
        if (order.at(-1) !== batch.table) order.push(batch.table);
        batches.push(batch);
      }
      const data: Record<string, any[]> = {};
      for (const { rows, table } of batches) data[table] = [...(data[table] ?? []), ...rows];
      return { batches, data, order };
    };

    const sortById = (data: Record<string, any[]>) =>
      Object.fromEntries(
        Object.entries(data).map(([table, rows]) => [
          table,
          [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
        ]),
      );

    it('hands out the same rows as export(), a page at a time, one table after another', async () => {
      const visitorUserId = 'batch-visitor-user-id';
      await db.transaction(async (trx) => {
        await trx.insert(users).values({ id: visitorUserId });
        await trx.insert(topics).values({
          id: 'batch-visitor-topic',
          senderId: visitorUserId,
          sessionId: testIds.sessionId,
          userId,
        });
        await trx.insert(messages).values([
          ...Array.from({ length: 5 }, (_, i) => ({
            content: `Message ${i}`,
            id: `batch-message-${i}`,
            role: 'user',
            sessionId: testIds.sessionId,
            topicId: testIds.topicId,
            userId,
          })),
          {
            content: 'Visitor message',
            id: 'batch-visitor-message',
            role: 'user',
            sessionId: testIds.sessionId,
            topicId: 'batch-visitor-topic',
            userId,
          },
        ]);
        await trx.insert(messagePlugins).values([
          { id: 'batch-message-0', identifier: 'own-plugin', userId },
          { id: 'batch-visitor-message', identifier: 'visitor-plugin', userId },
        ]);
      });
      const repo = new DataExporterRepos(db, userId);

      const { batches, data, order } = await collect(repo, 2);

      expect(sortById(data)).toEqual(sortById(await repo.export()));
      // Every table once, in export() key order, even the empty ones.
      expect(order).toEqual(Object.keys(await repo.export()));
      const messageBatches = batches.filter((batch) => batch.table === 'messages');
      expect(messageBatches.map((batch) => batch.rows.length)).toEqual([2, 2, 2]);
      expect(data.messages.map((message) => message.id)).not.toContain('batch-visitor-message');
      expect(data.messagePlugins.map((plugin) => plugin.id)).toEqual(['batch-message-0']);
      expect(data.messages[0]).not.toHaveProperty('userId');
    });

    it('keeps the workspace scope of export()', async () => {
      const workspaceId = 'workspace-export-batches';
      await db.transaction(async (trx) => {
        await trx.insert(workspaces).values({
          id: workspaceId,
          name: 'Workspace Export Batches',
          primaryOwnerId: userId,
          slug: workspaceId,
        });
        await trx.insert(agents).values({ id: 'ws-batch-agent', userId, workspaceId });
        await trx.insert(sessions).values({
          id: 'ws-batch-session',
          slug: 'ws-batch-session',
          userId,
          workspaceId,
        });
        await trx.insert(agentsToSessions).values({
          agentId: 'ws-batch-agent',
          sessionId: 'ws-batch-session',
          userId,
        });
        await trx.insert(topics).values({
          id: 'ws-batch-topic',
          sessionId: 'ws-batch-session',
          userId,
          workspaceId,
        });
        await trx.insert(messages).values({
          content: 'Workspace message',
          id: 'ws-batch-message',
          role: 'user',
          topicId: 'ws-batch-topic',
          userId,
          workspaceId,
        });
      });
      const repo = new DataExporterRepos(db, userId, workspaceId);

      const { data } = await collect(repo, 1);

      expect(sortById(data)).toEqual(sortById(await repo.export()));
      expect(data.messages.map((message) => message.id)).toEqual(['ws-batch-message']);
      expect(data.userSettings).toEqual([]);
      expect(data.agentsToSessions).toHaveLength(1);
    });

    it('stops once the signal aborts', async () => {
      const controller = new AbortController();
      const tables: string[] = [];

      await expect(async () => {
        for await (const batch of new DataExporterRepos(db, userId).exportBatches({
          signal: controller.signal,
        })) {
          tables.push(batch.table);
          controller.abort(new Error('deadline'));
        }
      }).rejects.toThrow('deadline');

      expect(tables).toEqual([DATA_EXPORT_CONFIG.baseTables[0].table]);
    });
  });
});
