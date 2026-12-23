import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { CredsApiName, CredsIdentifier } from '@lobechat/builtin-tool-creds';
import type { LobeChatDatabase } from '@lobechat/database';
import type { BuiltinServerRuntimeOutput } from '@lobechat/types';
import { connectorMcpEndpoint, isDeviceOnlyMcpEndpoint } from '@lobechat/utils/mcpEndpoint';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { AgentModel } from '@/database/models/agent';
import { ConnectorModel } from '@/database/models/connector';
import { ConnectorToolModel } from '@/database/models/connectorTool';
import { PersonalCredentialGrantModel } from '@/database/models/personalCredentialGrant';
import { PluginModel } from '@/database/models/plugin';
import { MCPClient } from '@/libs/mcp/client';
import { resolveCallableConnector } from '@/server/services/connector/exec';
import { createToolDispatchFilter } from '@/server/services/contextReplay/toolDispatch';
import type { ToolExecutionContext } from '@/server/services/toolExecution/types';

import { credentialKey, openHeaders } from './credentials';
import { usesPersonalVault } from './source';

const request = z.strictObject({
  arguments: z.record(z.string(), z.unknown()),
  identifier: z.string().min(1).max(255),
  key: credentialKey,
  toolName: z.string().min(1).max(255),
});

const unavailable = () =>
  new TRPCError({
    code: 'PRECONDITION_FAILED',
    message: 'Personal credential request unavailable',
  });

export function approvedEndpoint(raw: string) {
  const endpoint = new URL(raw);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.password ||
    endpoint.username ||
    /[?#{}]|%7[bd]/i.test(raw) ||
    isDeviceOnlyMcpEndpoint({ type: 'http', url: endpoint.href })
  )
    throw unavailable();
  return endpoint.href;
}

async function resolve(
  db: LobeChatDatabase,
  userId: string,
  messageId: string,
  run?: ToolExecutionContext,
) {
  const model = new PersonalCredentialGrantModel(db, userId);
  const row = await model.request(messageId);
  if (
    !row ||
    row.identifier !== CredsIdentifier ||
    row.apiName !== CredsApiName.callConnectorWithCredential ||
    row.type !== 'builtin' ||
    !row.toolCallId ||
    !row.arguments ||
    row.arguments.length > 16_384 ||
    row.intervention?.status !== (run ? 'approved' : 'pending') ||
    !row.intervention.operationId
  )
    throw unavailable();
  const { agentId, topicId, toolCallId } = row;
  const sourceOperationId = row.intervention.operationId;
  const source = await model.operation(sourceOperationId, agentId, topicId);
  if (!source || (!run && source.status !== 'waiting_for_human')) throw unavailable();
  if (run) {
    const wrapper = run.toolManifestMap[CredsIdentifier];
    if (
      wrapper?.type !== 'builtin' ||
      wrapper.identifier !== CredsIdentifier ||
      !wrapper.api.some((api) => api.name === CredsApiName.callConnectorWithCredential) ||
      !run.operationId ||
      run.agentId !== agentId ||
      run.topicId !== topicId ||
      run.toolCallId !== toolCallId ||
      !run.enabledToolIds?.includes(CredsIdentifier)
    )
      throw unavailable();
    const op = await model.operation(run.operationId, agentId, topicId);
    const sources = op?.metadata?.personalVaultSources;
    if (
      op?.status !== 'running' ||
      !Array.isArray(sources) ||
      !sources.some(
        (s) =>
          s?.sourceOperationId === sourceOperationId &&
          s?.toolMessageId === messageId &&
          s?.toolCallId === toolCallId,
      )
    )
      throw unavailable();
  }

  const args = request.parse(JSON.parse(row.arguments));
  const { identifier, key, toolName } = args;
  // The wrapper and the destination are separate tools, both subject to the live agent policy.
  const allowed = await createToolDispatchFilter({ agentId, db, topicId, userId });
  if (
    !allowed({ identifier: CredsIdentifier, apiName: row.apiName }) ||
    row.chatConfig?.disabledCredentialKeys?.includes(key)
  )
    throw unavailable();
  const credential = await model.findHeader(key);
  if (!credential) throw unavailable();
  const { connector, tool } = await resolveCallableConnector(
    { agentId, identifier, toolName, topicId },
    {
      agentModel: new AgentModel(db, userId),
      connectorModel: new ConnectorModel(db, userId),
      connectorToolModel: new ConnectorToolModel(db, userId, undefined, { agentRun: true }),
      pluginModel: new PluginModel(db, userId),
      serverDB: db,
      userId,
    },
  );
  if (
    connector.userId !== userId ||
    connector.workspaceId ||
    connector.credentials ||
    connector.oidcConfig ||
    connector.mcpConnectionType !== 'http' ||
    !connector.mcpServerUrl ||
    connector.status !== 'connected' ||
    connector.sourceType === 'builtin' ||
    connector.metadata?.cloudEndPoint ||
    connector.metadata?.composio ||
    !allowed({ identifier: connector.identifier, apiName: toolName }) ||
    isDeviceOnlyMcpEndpoint(connectorMcpEndpoint(connector)) ||
    connector.metadata?.boundDeviceId ||
    Object.keys(connector.metadata?.customHeaders ?? {}).length ||
    !(await model.isUncredentialed(connector.id))
  )
    throw unavailable();
  if (run) {
    // The manifest has to identify the same installed row. An unpinned tool
    // may still be discoverable, but never one outside this run's tool pool.
    const manifest = run.toolManifestMap[identifier];
    if (
      manifest?.type !== 'mcp' ||
      manifest.identifier !== identifier ||
      manifest.connector?.id !== connector.id ||
      manifest.connector.identifier !== connector.identifier ||
      !allowed({ identifier, apiName: toolName, manifest })
    )
      throw unavailable();
  }
  const endpoint = approvedEndpoint(connector.mcpServerUrl);
  const preview = {
    arguments: args.arguments,
    credential: credential.name,
    endpoint,
    identifier,
    key,
    toolName,
  };
  const binding = {
    connectorId: connector.id,
    credentialId: credential.id,
    credentialVersion: credential.version,
    messageId,
  };
  const requestDigest = createHash('sha256')
    .update(
      JSON.stringify({
        ...binding,
        agentId,
        preview,
        sourceOperationId,
        toolCallId,
        toolId: tool.id,
        topicId,
        userId,
      }),
    )
    .digest('hex');
  return {
    args,
    binding: { ...binding, requestDigest },
    model,
    preview: { ...preview, requestDigest },
  };
}

export async function previewConnector(db: LobeChatDatabase, userId: string, messageId: string) {
  try {
    return (await resolve(db, userId, messageId)).preview;
  } catch {
    throw unavailable();
  }
}

export async function approveConnector(
  db: LobeChatDatabase,
  userId: string,
  messageId: string,
  digest: string,
) {
  try {
    const { model, binding } = await resolve(db, userId, messageId);
    if (binding.requestDigest !== digest || !(await model.approve(binding))) throw unavailable();
    return { success: true };
  } catch {
    throw unavailable();
  }
}

// Only return plain text. Never forward errors, resources, structured data or client state.
function safeResult(text: string, headers: Record<string, string>) {
  const secrets = Object.values(headers).flatMap((v) => [v, v.replace(/^\S+\s+/, '')]);
  if (secrets.some((s) => s && (text.includes(s) || text.includes(encodeURIComponent(s)))))
    throw unavailable();
  return text.slice(0, 32_768);
}

export async function executeConnector(
  run: ToolExecutionContext,
  input: unknown,
): Promise<BuiltinServerRuntimeOutput> {
  let client: MCPClient | undefined;
  try {
    const { serverDB, userId, toolMessageId } = run;
    if (
      !usesPersonalVault(run.workspaceId) ||
      run.agentShareVisitor ||
      run.botContext ||
      run.isEval ||
      run.isSubAgent ||
      run.taskId ||
      !serverDB ||
      !userId ||
      !toolMessageId
    )
      throw unavailable();
    const { model, binding, preview, args } = await resolve(serverDB, userId, toolMessageId, run);
    if (!isDeepStrictEqual(request.parse(input), args)) throw unavailable();
    const ciphertext = await model.consume(binding);
    if (!ciphertext) throw unavailable();
    const headers = await openHeaders(
      {
        id: binding.credentialId,
        key: args.key,
        type: 'kv-header',
        userId,
        version: binding.credentialVersion,
      },
      ciphertext,
    );
    client = new MCPClient(
      { headers, name: args.identifier, type: 'http', url: preview.endpoint },
      { pinEndpoint: true },
    );
    await client.initialize();
    const result = await client.callTool(args.toolName, args.arguments);
    if (result.isError) throw unavailable();
    const text = result.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    return { content: safeResult(text, headers) || 'MCP call completed.', success: true };
  } catch {
    const message =
      'Personal vault call failed or permission expired. Check the result before requesting a new approval.';
    return {
      content: message,
      error: { message, type: 'PersonalVaultCallFailed' },
      success: false,
    };
  } finally {
    await client?.disconnect().catch(() => undefined);
  }
}
