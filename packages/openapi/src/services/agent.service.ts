import { and, count, desc, eq, ilike, inArray, isNull, not, or, sql } from 'drizzle-orm';

import { type AgentCreator, AgentModel } from '@/database/models/agent';
import { ResourceTransferRequestModel } from '@/database/models/resourceTransferRequest';
import type { FileItem, KnowledgeBaseItem, NewAgent } from '@/database/schemas';
import { agents, agentsToSessions } from '@/database/schemas';
import type { LobeChatDatabase } from '@/database/type';
import { getNewAgentPlugins } from '@/database/utils/agentConfig';
import { keepStoredHarness } from '@/database/utils/agentEngine';
import { idGenerator, randomSlug } from '@/database/utils/idGenerator';
import { ensureAgentPluginMarketSkills } from '@/server/services/skill/ensure';
import { TrashService } from '@/server/services/trash';
import { isWorkspacePrimaryOwner } from '@/server/services/workspacePermission';

import { BaseService } from '../common/base.service';
import { resolveClearedAgencyConfig } from '../helpers/agent-policy-keys';
import { mergeJsonPatch } from '../helpers/json-patch';
import { processPaginationConditions } from '../helpers/pagination';
import {
  projectPublicAgent,
  projectPublicFile,
  projectPublicKnowledgeBase,
} from '../helpers/public-fields';
import type { ServiceResult } from '../types';
import type {
  AgentDeleteRequest,
  AgentDetailResponse,
  AgentListResponse,
  CreateAgentRequest,
  GetAgentsRequest,
  UpdateAgentRequest,
} from '../types/agent.type';

/**
 * Agent 服务实现类
 */
export class AgentService extends BaseService {
  constructor(db: LobeChatDatabase, userId: string | null, workspaceId?: string) {
    super(db, userId, workspaceId);
  }

  async duplicateAgent(id: string, title?: string, creator?: AgentCreator) {
    const permission = await this.resolveOperationPermission('AGENT_FORK', { targetAgentId: id });
    if (!permission.isPermitted)
      throw this.createAuthorizationError('No permission to duplicate agent');
    const result = await new AgentModel(this.db, this.userId, this.workspaceId).duplicate(
      id,
      title,
      undefined,
      creator,
    );
    if (!result) throw this.createNotFoundError('Agent not found');

    // AgentModel.duplicate copies an explicit field list without metadata, and the
    // rest of metadata is private, so only the public personal flag is carried over.
    const source = await this.db.query.agents.findFirst({ where: eq(agents.id, id) });
    if (source?.metadata?.personal === true) {
      const copy = await this.db.query.agents.findFirst({ where: eq(agents.id, result.agentId) });
      await this.db
        .update(agents)
        .set({ metadata: { ...copy?.metadata, personal: true } })
        .where(eq(agents.id, result.agentId));
    }

    // The copy was just written in the caller's scope, so it is readable; a
    // miss here would mean the copy vanished, which is still "not found".
    const duplicated = await this.getAgentById(result.agentId);
    if (!duplicated) throw this.createNotFoundError('Duplicated agent not found');
    return duplicated;
  }

  /**
   * 获取用户的 Agent 列表
   * @param page 页码，从1开始
   * @param pageSize 每页数量，最大100
   * @returns 用户的 Agent 列表
   */
  async queryAgents(request: GetAgentsRequest): ServiceResult<AgentListResponse> {
    this.log('info', 'get agent list', { request });

    const { keyword, personal } = request;

    try {
      // 基础过滤条件：当前用户 + 排除虚拟 agent（inbox、supervisor 等）
      const baseConditions = and(
        this.buildWorkspaceWhere(agents),
        or(eq(agents.virtual, false), isNull(agents.virtual)),
      );

      const personalCondition = sql`coalesce(${agents.metadata} -> 'personal' = 'true'::jsonb, false)`;
      const whereConditions = and(
        baseConditions,
        // `name` is the label the product shows, `title` the fallback: match both.
        keyword
          ? or(ilike(agents.name, `%${keyword}%`), ilike(agents.title, `%${keyword}%`))
          : undefined,
        personal === undefined ? undefined : personal ? personalCondition : not(personalCondition),
      );

      const query = this.db.query.agents.findMany({
        ...processPaginationConditions(request),
        orderBy: desc(agents.createdAt),
        where: whereConditions,
      });

      const countQuery = this.db.select({ count: count() }).from(agents).where(whereConditions);

      const [agentsList, totalResult] = await Promise.all([query, countQuery]);

      this.log('info', `found ${agentsList.length} agents`);

      return {
        agents: agentsList.map(projectPublicAgent),
        total: totalResult[0]?.count ?? 0,
      };
    } catch (error) {
      this.handleServiceError(error, 'get agent list');
    }
  }

  /**
   * 创建智能体
   * @param request 创建请求参数
   * @param creator 发起创建的智能体及其运行信息，用户直接创建时省略
   * @returns 创建完成的 Agent 信息
   */
  async createAgent(
    request: CreateAgentRequest,
    creator?: AgentCreator,
  ): ServiceResult<AgentDetailResponse> {
    this.log('info', 'create agent', { title: request.title });

    try {
      const created = await this.db.transaction(async (tx) => {
        // Prepare creation data
        const newAgentData: NewAgent = {
          accessedAt: new Date(),
          agencyConfig: request.agencyConfig || null,
          avatar: request.avatar || null,
          chatConfig: request.chatConfig || null,
          createdAt: new Date(),
          createdByAgentId: creator?.agentId ?? null,
          createdByOperationId: creator?.operationId ?? null,
          description: request.description || null,
          id: idGenerator('agents'),
          metadata: request.personal ? { personal: true } : null,
          model: request.model || null,
          params: request.params ?? {},
          plugins: getNewAgentPlugins(request),
          provider: request.provider || null,
          slug: randomSlug(4), // 系统自动生成 slug
          systemRole: request.systemRole || null,
          title: request.title,
          updatedAt: new Date(),
          ...this.buildWorkspacePayload({}),
        };

        // 插入数据库
        const [createdAgent] = await tx.insert(agents).values(newAgentData).returning();
        this.log('info', 'agent created successfully', {
          id: createdAgent.id,
          slug: createdAgent.slug,
        });

        return projectPublicAgent(createdAgent);
      });

      if (this.userId && request.plugins?.length) {
        await ensureAgentPluginMarketSkills({
          db: this.db,
          plugins: request.plugins,
          userId: this.userId,
          workspaceId: this.workspaceId,
        });
      }

      return created;
    } catch (error) {
      this.handleServiceError(error, 'create agent');
    }
  }

  /**
   * 更新智能体
   * @param request 更新请求参数
   * @returns 更新后的 Agent 信息
   */
  async updateAgent(request: UpdateAgentRequest): ServiceResult<AgentDetailResponse> {
    this.log('info', 'update agent', { id: request.id, title: request.title });

    try {
      // 权限校验
      const permissionResult = await this.resolveOperationPermission('AGENT_UPDATE', {
        targetAgentId: request.id,
      });

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(
          permissionResult.message || 'No permission to update this agent',
        );
      }

      return await this.db.transaction(async (tx) => {
        // 构建查询条件
        const whereConditions = [eq(agents.id, request.id)];
        const permissionWhere = this.buildPermissionWhere(agents, permissionResult.condition);
        if (permissionWhere) whereConditions.push(permissionWhere);

        // 检查 Agent 是否存在
        const existingAgent = await tx.query.agents.findFirst({
          where: and(...whereConditions),
        });

        if (!existingAgent) {
          throw this.createBusinessError(`Agent ID "${request.id}" not found`);
        }

        // 只更新请求中实际传入的字段，避免用 undefined 覆盖已有值
        const updateData: Record<string, unknown> = { updatedAt: new Date() };

        if (request.agencyConfig !== undefined) {
          // Merged, not replaced. The request schema exposes only the graph
          // slice of `agencyConfig`, while the column also carries the member
          // permission policies, device bindings and execution settings
          // written elsewhere — so replacing the object would silently delete
          // every one of them, including the topic-share policy that keeps a
          // restricted agent's conversations from being published.
          //
          // An explicit `null` still clears the column, as it always did. What
          // survives that clear depends on authority: this endpoint authorizes
          // on `AGENT_UPDATE`, which workspace Admins hold for *everyone's*
          // agents, while the policy keys are the agent creator's and the
          // workspace primary owner's alone — the same gate `updateAgentConfig`
          // applies. Without this an Admin could reset a `restricted` policy by
          // clearing a column whose policy keys the schema cannot even express.
          const canWritePolicies =
            existingAgent.userId === this.userId ||
            (!!existingAgent.workspaceId &&
              (await isWorkspacePrimaryOwner({
                db: tx,
                userId: this.userId,
                workspaceId: existingAgent.workspaceId,
              })));

          updateData.agencyConfig =
            request.agencyConfig === null
              ? resolveClearedAgencyConfig(existingAgent.agencyConfig, canWritePolicies)
              : mergeJsonPatch(existingAgent.agencyConfig, request.agencyConfig);
        }
        if (request.avatar !== undefined) updateData.avatar = request.avatar ?? null;
        if (request.chatConfig !== undefined) {
          // Same reason as `agencyConfig` above: the schema exposes 13 of
          // `LobeAgentChatConfig`'s fields, so replacing the object would drop
          // the two dozen a caller has no way to send back.
          updateData.chatConfig = keepStoredHarness(
            request.chatConfig === null
              ? null
              : mergeJsonPatch(existingAgent.chatConfig, request.chatConfig),
          );
        }
        if (request.description !== undefined) updateData.description = request.description ?? null;
        if (request.plugins !== undefined) updateData.plugins = request.plugins;
        if (request.model !== undefined) updateData.model = request.model ?? null;
        if (request.provider !== undefined) updateData.provider = request.provider ?? null;
        if (request.systemRole !== undefined) updateData.systemRole = request.systemRole ?? null;
        if (request.title !== undefined) updateData.title = request.title;

        if (request.personal !== undefined) {
          updateData.metadata = { ...existingAgent.metadata, personal: request.personal };
        }

        // Merge params instead of fully overwriting
        if (request.params !== undefined) {
          updateData.params = mergeJsonPatch(existingAgent.params, request.params);
        }

        // 更新数据库
        const [updatedAgent] = await tx
          .update(agents)
          .set(updateData)
          .where(and(...whereConditions))
          .returning();

        this.log('info', 'agent updated successfully', {
          id: updatedAgent.id,
          slug: updatedAgent.slug,
        });
        return projectPublicAgent(updatedAgent);
      });
    } catch (error) {
      this.handleServiceError(error, 'update agent');
    }
  }

  /**
   * 删除智能体
   * @param request 删除请求参数
   */
  async deleteAgent(request: AgentDeleteRequest): ServiceResult<void> {
    this.log('info', 'delete agent', {
      agentId: request.agentId,
      migrateSessionTo: request.migrateSessionTo,
    });

    try {
      // 权限校验
      const permissionResult = await this.resolveOperationPermission('AGENT_DELETE', {
        targetAgentId: request.agentId,
      });

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(
          permissionResult.message || 'No permission to delete this agent',
        );
      }

      // 检查要删除的 Agent 是否存在
      const targetAgent = await this.db.query.agents.findFirst({
        where: and(eq(agents.id, request.agentId), this.buildWorkspaceWhere(agents)),
      });

      if (!targetAgent) {
        throw this.createNotFoundError(`Agent ID ${request.agentId} not found`);
      }

      if (request.migrateSessionTo) {
        // 验证迁移目标 Agent 存在且属于当前用户
        const migrateTarget = await this.db.query.agents.findFirst({
          where: and(eq(agents.id, request.migrateSessionTo), this.buildWorkspaceWhere(agents)),
        });

        if (!migrateTarget) {
          throw this.createBusinessError(
            `Migration target agent ID ${request.migrateSessionTo} not found`,
          );
        }

        // 迁移会话关联关系到目标 Agent
        await this.migrateAgentSessions(request.agentId, request.migrateSessionTo);

        this.log('info', 'session migration completed', {
          from: request.agentId,
          to: request.migrateSessionTo,
        });
      }

      // Recycle bin, as the app's own delete: the agent, its session shells and
      // every topic still under it are stamped, not dropped, so the deletion
      // shows up in `GET /trash` and can be restored. The FK cascade only runs
      // when the bin is purged.
      const trashed = await new TrashService(this.db, this.userId, this.workspaceId).trashAgent(
        request.agentId,
      );
      if (!trashed) throw this.createNotFoundError(`Agent ID ${request.agentId} not found`);

      // A pending handover would move ownership of trashed content; void it,
      // as the app does.
      if (this.workspaceId) {
        await new ResourceTransferRequestModel(this.db, this.workspaceId).invalidateForResources(
          'agent',
          [request.agentId],
        );
      }

      this.log('info', 'agent deleted successfully', { agentId: request.agentId });
    } catch (error) {
      this.handleServiceError(error, 'delete agent');
    }
  }

  /**
   * 根据 ID 获取 Agent 详情
   * @param agentId Agent ID
   * @returns Agent 详情
   */
  async getAgentById(agentId: string): ServiceResult<AgentDetailResponse | null> {
    this.log('info', 'get agent details by ID', { agentId });

    try {
      // 权限校验
      const permissionResult = await this.resolveOperationPermission('AGENT_READ', {
        targetAgentId: agentId,
      });

      if (!permissionResult.isPermitted) {
        throw this.createAuthorizationError(
          permissionResult.message || 'No permission to access this agent',
        );
      }

      if (!this.userId) {
        throw this.createAuthError('Not logged in, cannot get agent details');
      }

      // Reuse AgentModel methods to get the full Agent configuration
      const agentModel = new AgentModel(this.db, this.userId, this.workspaceId);
      const agent = await agentModel.getAgentConfigById(agentId);

      if (!agent || !agent.id) {
        this.log('warn', 'agent not found', { agentId });
        return null;
      }

      return {
        ...projectPublicAgent(agent),
        files: agent.files
          .filter((file) => file.id)
          .map((file) => ({
            ...projectPublicFile(file as FileItem),
            enabled: file.enabled,
          })),
        knowledgeBases: agent.knowledgeBases
          .filter((knowledgeBase) => knowledgeBase.id)
          .map((knowledgeBase) => ({
            ...projectPublicKnowledgeBase(knowledgeBase as KnowledgeBaseItem),
            enabled: knowledgeBase.enabled,
          })),
      };
    } catch (error) {
      this.handleServiceError(error, 'get agent details');
    }
  }

  /**
   * 迁移 Agent 的会话到另一个 Agent
   * @param fromAgentId 源 Agent ID
   * @param toAgentId 目标 Agent ID
   * @private
   */
  private async migrateAgentSessions(fromAgentId: string, toAgentId: string): Promise<void> {
    this.log('info', 'start migrating sessions', { fromAgentId, toAgentId });

    try {
      await this.db.transaction(async (tx) => {
        // 获取源 Agent 关联的所有 sessionId
        const links = await tx
          .select({ sessionId: agentsToSessions.sessionId })
          .from(agentsToSessions)
          .where(
            and(
              eq(agentsToSessions.agentId, fromAgentId),
              this.buildWorkspaceWhere(agentsToSessions),
            ),
          );

        if (links.length === 0) return;

        const sessionIds = links.map((l) => l.sessionId);

        // 删除源 agent 的关联记录，再插入指向目标 agent 的关联记录
        // 直接 update agentId 可能违反 unique 约束，所以用 delete + insert
        await tx
          .delete(agentsToSessions)
          .where(
            and(
              eq(agentsToSessions.agentId, fromAgentId),
              this.buildWorkspaceWhere(agentsToSessions),
            ),
          );

        // 检查目标 agent 是否已与这些 session 关联，避免重复插入
        const existingLinks = await tx
          .select({ sessionId: agentsToSessions.sessionId })
          .from(agentsToSessions)
          .where(
            and(
              eq(agentsToSessions.agentId, toAgentId),
              inArray(agentsToSessions.sessionId, sessionIds),
            ),
          );

        const existingSessionIds = new Set(existingLinks.map((l) => l.sessionId));
        const newSessionIds = sessionIds.filter((id) => !existingSessionIds.has(id));

        if (newSessionIds.length > 0) {
          await tx.insert(agentsToSessions).values(
            newSessionIds.map((sessionId) => ({
              agentId: toAgentId,
              sessionId,
              ...this.buildWorkspacePayload({}),
            })),
          );
        }

        this.log('info', 'session migration completed', { count: newSessionIds.length });
      });

      this.log('info', 'session migration succeeded', { fromAgentId, toAgentId });
    } catch (error) {
      this.handleServiceError(error, 'session migration');
    }
  }
}
