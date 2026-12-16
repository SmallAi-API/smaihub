import { TRPCError } from '@trpc/server';
import { and, count, desc, eq, ilike, inArray, isNull, notInArray, sql } from 'drizzle-orm';

import { TopicModel } from '@/database/models/topic';
import { agentsToSessions, messages, topics, users } from '@/database/schemas';
import type { LobeChatDatabase } from '@/database/type';
import { idGenerator } from '@/database/utils/idGenerator';
import {
  assertCanUseTopicTargets,
  canViewTopic,
  createConversationViewFilter,
  topicViewRef,
} from '@/server/routers/lambda/_helpers/conversationResourceGuard';
import { assertCreatorTopicTargets } from '@/server/routers/lambda/_helpers/shareVisitorTargetGuard';
import { TrashService } from '@/server/services/trash';

import { BaseService } from '../common/base.service';
import { processPaginationConditions } from '../helpers/pagination';
import { projectPublicTopic, projectPublicUser } from '../helpers/public-fields';
import type {
  TopicCreateRequest,
  TopicListQuery,
  TopicListResponse,
  TopicResponse,
  TopicUpdateRequest,
} from '../types/topic.type';

export class TopicService extends BaseService {
  constructor(db: LobeChatDatabase, userId: string | null, workspaceId?: string) {
    super(db, userId, workspaceId);
  }

  private get guardCtx() {
    return { db: this.db, userId: this.userId, workspaceId: this.workspaceId };
  }

  /**
   * 获取话题列表（支持按 agent/group 过滤）
   * @param request 查询参数
   * @returns 话题列表
   */
  async getTopics(request: TopicListQuery): Promise<TopicListResponse> {
    try {
      // 权限校验
      const permissionResult = await this.resolveOperationPermission('TOPIC_READ');

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(permissionResult.message || '没有权限访问话题列表');
      }

      // 构建查询条件
      const conditions = [];

      // Add permission-related query conditions
      const permissionWhere = this.buildPermissionWhere(topics, permissionResult.condition);
      if (permissionWhere) conditions.push(permissionWhere);

      // 优先按 groupId 过滤
      if (request.groupId) {
        conditions.push(eq(topics.groupId, request.groupId));
      } else if (request.agentId) {
        // 通过 agentId 反查 sessionId，再按 sessionId 过滤
        const [relation] = await this.db
          .select({ sessionId: agentsToSessions.sessionId })
          .from(agentsToSessions)
          .where(
            and(
              eq(agentsToSessions.agentId, request.agentId),
              this.buildWorkspaceWhere(agentsToSessions),
            ),
          )
          .limit(1);

        if (relation) {
          conditions.push(eq(topics.sessionId, relation.sessionId));
        } else {
          // agentId 不存在对应 session，直接返回空
          return { topics: [], total: 0 };
        }
      } else if (request.isInbox) {
        // inbox：sessionId 为 null 且 groupId 为 null 且 agentId 为 null
        conditions.push(isNull(topics.sessionId));
        conditions.push(isNull(topics.groupId));
        conditions.push(isNull(topics.agentId));
      }

      // includeTriggers takes precedence over excludeTriggers when both are provided
      if (request.includeTriggers && request.includeTriggers.length > 0) {
        conditions.push(inArray(topics.trigger, request.includeTriggers));
      } else if (request.excludeTriggers && request.excludeTriggers.length > 0) {
        conditions.push(notInArray(topics.trigger, request.excludeTriggers));
      }

      // 如果有关键词，添加标题的模糊搜索条件
      if (request.keyword) {
        conditions.push(ilike(topics.title, `%${request.keyword}%`));
      }

      // 统一查询路径与并发计数/列表
      const { limit, offset } = processPaginationConditions(request);
      const whereExpr = conditions.length ? and(...conditions) : undefined;

      // 构建列表查询基础
      const baseListQuery = this.db
        .select({
          // Counted per returned row. Joining and grouping messages counted those of every topic
          // the account has before the page was cut.
          messageCount: sql<number>`(${this.db
            .select({ value: count() })
            .from(messages)
            .where(eq(messages.topicId, topics.id))})`.mapWith(Number),
          topic: topics,
          user: users,
        })
        .from(topics)
        .innerJoin(users, eq(topics.userId, users.id))
        .orderBy(desc(topics.favorite), desc(topics.createdAt))
        .where(whereExpr);

      // 分页参数
      const listQuery = limit ? baseListQuery.limit(limit).offset(offset!) : baseListQuery;

      // 构建计数查询
      const countQuery = this.db.select({ count: count() }).from(topics).where(whereExpr);

      const [result, [countResult]] = await Promise.all([listQuery, countQuery]);

      // Workspace ownership is not authorization: every member's topics match it,
      // so keep only those the caller may `view`. Each row carries its own topic,
      // so its visibility decides without re-reading it. `total` still counts
      // the dropped rows, as the offset pages over the unfiltered list: it is an
      // upper bound, and a page may come back shorter than `pageSize`.
      const visible = await createConversationViewFilter(
        this.guardCtx,
        result.map((item) => topicViewRef(item.topic)),
      );

      return {
        topics: result
          .filter((item) => visible(topicViewRef(item.topic)))
          .map((item) => ({
            ...projectPublicTopic(item.topic),
            messageCount: item.messageCount,
            user: projectPublicUser(item.user),
          })),
        total: countResult.count,
      };
    } catch (error) {
      this.handleServiceError(error, '获取话题列表');
    }
  }

  /**
   * Read a topic by a caller-supplied id. Besides RBAC and the workspace
   * ownership WHERE (which matches every member's topic), the caller must be
   * able to `view` it — decided from the row just read, never a second read.
   */
  async getTopicById(topicId: string): Promise<TopicResponse> {
    return this.readTopic(topicId, { checkView: true });
  }

  /**
   * Read back a topic this request has just written, when that write already
   * established `view` or more: one the caller created (create, clone, fork,
   * branch, import), or one it passed `use` on. The `view` check would only
   * repeat the guard's queries.
   */
  async getWrittenTopic(topicId: string): Promise<TopicResponse> {
    return this.readTopic(topicId, { checkView: false });
  }

  private async readTopic(
    topicId: string,
    { checkView }: { checkView: boolean },
  ): Promise<TopicResponse> {
    try {
      // 权限校验
      const permissionResult = await this.resolveOperationPermission('TOPIC_READ', {
        targetTopicId: topicId,
      });

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(permissionResult.message || '没有权限访问该话题');
      }

      // 构建查询条件
      const whereConditions = [eq(topics.id, topicId)];

      // Apply permission conditions
      const permissionWhere = this.buildPermissionWhere(topics, permissionResult.condition);
      if (permissionWhere) whereConditions.push(permissionWhere);

      const [result] = await this.db
        .select({
          messageCount: count(messages.id),
          topic: topics,
          user: users,
        })
        .from(topics)
        .leftJoin(messages, eq(topics.id, messages.topicId))
        .innerJoin(users, eq(topics.userId, users.id))
        .where(and(...whereConditions))
        .groupBy(topics.id, users.id)
        .limit(1);

      if (!result) {
        throw this.createNotFoundError('话题不存在');
      }

      if (checkView && !(await canViewTopic(this.guardCtx, result.topic))) {
        throw this.createAuthorizationError('没有权限访问该话题');
      }

      return {
        ...projectPublicTopic(result.topic),
        messageCount: result.messageCount,
        user: projectPublicUser(result.user),
      };
    } catch (error) {
      return this.handleServiceError(error, '获取话题');
    }
  }

  /**
   * 创建新的话题
   * @param payload 创建参数
   * @returns 创建的话题信息
   */
  async createTopic(payload: TopicCreateRequest): Promise<TopicResponse> {
    try {
      const { agentId, groupId, title, favorite, clientId } = payload;

      // agentId 时反查 sessionId
      let effectiveSessionId: string | null = null;

      if (!effectiveSessionId && agentId) {
        const [relation] = await this.db
          .select({ sessionId: agentsToSessions.sessionId })
          .from(agentsToSessions)
          .where(
            and(eq(agentsToSessions.agentId, agentId), this.buildWorkspaceWhere(agentsToSessions)),
          )
          .limit(1);

        effectiveSessionId = relation?.sessionId ?? null;
      }

      const permissionResult = await this.resolveOperationPermission(
        'TOPIC_CREATE',
        effectiveSessionId ? { targetSessionId: effectiveSessionId } : undefined,
      );

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(permissionResult.message || '无权创建话题');
      }

      const [newTopic] = await this.db
        .insert(topics)
        .values({
          agentId: agentId ?? null,
          clientId: clientId ?? null,
          favorite: favorite ?? false,
          groupId: groupId ?? null,
          id: idGenerator('topics'),
          sessionId: effectiveSessionId,
          title,
          ...this.buildWorkspacePayload({}),
        })
        .returning();

      return this.getWrittenTopic(newTopic.id);
    } catch (error) {
      this.handleServiceError(error, '创建话题');
    }
  }

  /**
   * 更新话题
   * @param topicId 话题ID
   * @param title 话题标题
   * @returns 更新后的话题信息
   */
  async updateTopic(topicId: string, payload: TopicUpdateRequest): Promise<Partial<TopicResponse>> {
    try {
      // 权限校验
      const permissionResult = await this.resolveOperationPermission('TOPIC_UPDATE', {
        targetTopicId: topicId,
      });

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(permissionResult.message || '没有权限更新该话题');
      }

      // 构建查询条件检查话题是否存在
      const whereConditions = [eq(topics.id, topicId)];

      // Apply permission conditions
      const permissionWhere = this.buildPermissionWhere(topics, permissionResult.condition);
      if (permissionWhere) whereConditions.push(permissionWhere);

      const { model, provider, ...fields } = payload;
      // Same co-editing gates as tRPC `updateTopicModel`: `use` access on the
      // conversation, and never a share visitor's topic.
      if (model && provider) {
        const guardCtx = { db: this.db, userId: this.userId, workspaceId: this.workspaceId };
        await assertCanUseTopicTargets(guardCtx, [topicId]);
        await assertCreatorTopicTargets(guardCtx, [topicId]);
      }
      const [updatedTopic] = await this.db
        .update(topics)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(...whereConditions))
        .returning();

      if (!updatedTopic) {
        throw this.createNotFoundError('话题不存在');
      }

      // The model pin carries a model-scoped effort pin in the metadata, so it
      // goes through the model's row-locked switch rather than a plain write.
      if (model && provider) {
        await new TopicModel(this.db, this.userId, this.workspaceId).updateModelPin(topicId, {
          model,
          provider,
        });
      }

      // A model pin already asserted `use` (which includes `view`); a plain
      // field update did not, so its read-back still checks.
      return model && provider
        ? this.getWrittenTopic(updatedTopic.id)
        : this.getTopicById(updatedTopic.id);
    } catch (error) {
      // The conversation guards throw `TRPCError`; the controller maps its code.
      if (error instanceof TRPCError) throw error;
      return this.handleServiceError(error, '更新话题');
    }
  }

  /**
   * 删除话题
   * @param topicId 话题ID
   */
  async deleteTopic(topicId: string): Promise<void> {
    try {
      // 权限校验
      const permissionResult = await this.resolveOperationPermission('TOPIC_DELETE', {
        targetTopicId: topicId,
      });

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(permissionResult.message || '没有权限删除该话题');
      }

      // 构建查询条件检查话题是否存在
      const whereConditions = [eq(topics.id, topicId)];

      // Apply permission conditions
      const permissionWhere = this.buildPermissionWhere(topics, permissionResult.condition);
      if (permissionWhere) whereConditions.push(permissionWhere);

      const [existingTopic] = await this.db
        .select({ id: topics.id })
        .from(topics)
        .where(and(...whereConditions))
        .limit(1);

      if (!existingTopic) {
        throw this.createNotFoundError('话题不存在');
      }

      // Recycle bin, as the app's own delete: the topic and its messages are
      // stamped, not dropped, so the deletion shows up in `GET /trash` and can
      // be restored. A topic already in the bin stamps nothing.
      const trashed = await new TrashService(this.db, this.userId, this.workspaceId).trashTopics([
        topicId,
      ]);
      if (trashed.length === 0) {
        throw this.createNotFoundError('话题不存在');
      }

      this.log('info', '话题删除成功', { topicId });
    } catch (error) {
      return this.handleServiceError(error, '删除话题');
    }
  }
}
