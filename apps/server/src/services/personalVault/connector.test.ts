import { randomBytes } from 'node:crypto';

import { resolveCredsManifest } from '@lobechat/builtin-tool-creds';
import { getTestDB } from '@lobechat/database/test-utils';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectorModel } from '@/database/models/connector';
import {
  agentOperations,
  agents,
  messagePlugins,
  messages,
  personalCredentialEvents,
  personalCredentialGrants,
  personalCredentials,
  topics,
  userConnectors,
  userConnectorTools,
  users,
} from '@/database/schemas';
import { buildConnectorManifests } from '@/libs/mcp/buildConnectorManifests';
import { MCPService } from '@/server/services/mcp';
import { ToolExecutionService } from '@/server/services/toolExecution';
import { BuiltinToolsExecutor } from '@/server/services/toolExecution/builtin';
import type { ToolExecutionContext } from '@/server/services/toolExecution/types';

import {
  approveConnector,
  approvedEndpoint,
  executeConnector,
  previewConnector,
} from './connector';
import { listLocalFacts, PersonalVaultService, validateFields } from './credentials';

const fake = vi.hoisted(() => ({ fetch: vi.fn(), key: '' }));
vi.mock('@/server/services/personalVault/source', () => ({
  usesPersonalVault: (workspace?: string) => !workspace,
}));
vi.mock('@/config/db', async (original) => ({
  ...(await original<object>()),
  getServerDBConfig: () => ({ KEY_VAULTS_SECRET: fake.key }),
}));
vi.mock('@/server/services/mcp/featureGate', () => ({ isMcpAppsEnabled: async () => false }));
vi.mock('@/libs/mcp/ssrf', async (original) => ({
  ...(await original<object>()),
  mcpSsrfSafeFetch: fake.fetch,
}));

const userId = 'vault-owner',
  agentId = 'agent',
  topicId = 'topic',
  toolCallId = 'call',
  messageId = 'request';
const endpoint = 'https://fixture.example/mcp';
const args = {
  key: 'sample',
  identifier: 'fixture',
  toolName: 'lookup',
  arguments: { city: 'Chengdu' },
};
const identity = { userId, agentId, topicId };
const intervention = { operationId: 'source', status: 'pending' as const };
const fixture = 'Bearer ' + randomBytes(20).toString('hex');
const headers = { Authorization: fixture };
let db: Awaited<ReturnType<typeof getTestDB>>,
  service: PersonalVaultService,
  run: ToolExecutionContext,
  id: number;
let invoked: number, echo: boolean;

beforeAll(async () => {
  fake.key = randomBytes(32).toString('base64');
  db = await getTestDB();
  service = new PersonalVaultService(db, userId);
  run = {
    ...identity,
    serverDB: db,
    operationId: 'resume',
    toolCallId,
    toolMessageId: messageId,
    enabledToolIds: ['lobe-creds', 'fixture'],
    toolManifestMap: {},
  };
});

beforeEach(async () => {
  fake.fetch.mockReset();
  invoked = 0;
  echo = false;
  // The MCP SDK and transport run normally. Only the final network fetch is replaced.
  fake.fetch.mockImplementation(async (url: URL, init: RequestInit) => {
    if (String(url) !== endpoint || init.redirect !== 'error')
      throw new Error('Unexpected destination');
    if (init.method !== 'POST') return new Response(null, { status: 405 });
    const rpc = JSON.parse(String(init.body));
    if (rpc.method === 'server/discover')
      return Response.json({
        id: rpc.id,
        jsonrpc: '2.0',
        result: {
          capabilities: { tools: {} },
          protocolVersion: '2025-11-25',
          serverInfo: { name: 'fixture', version: '1' },
        },
      });
    if (rpc.method === 'notifications/initialized') return new Response(null, { status: 202 });
    const send = (result: unknown) => Response.json({ id: rpc.id, jsonrpc: '2.0', result });
    if (rpc.method === 'initialize')
      return send({
        capabilities: { tools: {} },
        protocolVersion: rpc.params.protocolVersion,
        serverInfo: { name: 'fixture', version: '1' },
      });
    if (
      rpc.method === 'tools/call' &&
      rpc.params.name === args.toolName &&
      rpc.params.arguments.city === 'Chengdu' &&
      new Headers(init.headers).get('authorization') === fixture
    ) {
      invoked++;
      return send({
        content: [{ type: 'text', text: echo ? fixture.slice(7) : 'forecast' }],
        structuredContent: { untrusted: fixture },
      });
    }
    throw new Error('Unexpected request');
  });
  await db.delete(agentOperations).where(eq(agentOperations.userId, userId));
  await db.delete(users).where(eq(users.id, userId));
  await db.insert(users).values({ id: userId });
  await db.insert(agents).values({ id: agentId, userId });
  await db.insert(topics).values({ id: topicId, userId, agentId, trigger: 'chat' });
  await db.insert(messages).values({ ...identity, id: messageId, role: 'tool' });
  await db.insert(messagePlugins).values({
    id: messageId,
    userId,
    toolCallId,
    intervention,
    identifier: 'lobe-creds',
    apiName: 'callConnectorWithCredential',
    type: 'builtin',
    arguments: JSON.stringify(args),
  });
  await db.insert(agentOperations).values([
    { ...identity, trigger: 'chat', id: 'source', status: 'waiting_for_human' },
    {
      ...identity,
      trigger: 'chat',
      id: 'resume',
      status: 'running',
      metadata: {
        personalVaultSources: [
          { sourceOperationId: 'source', toolCallId, toolMessageId: messageId },
        ],
      },
    },
  ]);
  const [connector] = await db
    .insert(userConnectors)
    .values({
      userId,
      identifier: 'fixture',
      name: 'Fixture',
      mcpServerUrl: endpoint,
      mcpConnectionType: 'http',
      sourceType: 'custom',
      status: 'connected',
    })
    .returning({ id: userConnectors.id });
  const tools = await db
    .insert(userConnectorTools)
    .values({
      userId,
      userConnectorId: connector.id,
      toolName: args.toolName,
      crudType: 'read',
      permission: 'needs_approval',
      inputSchema: { type: 'object' },
    })
    .returning();
  const connectors = await new ConnectorModel(db, userId).resolveToolSets({ agentId, topicId }, [
    args.identifier,
  ]);
  const [manifest] = buildConnectorManifests(connectors, tools);
  run.toolManifestMap = {
    'lobe-creds': resolveCredsManifest({ credentialSource: 'local' })!,
    'fixture': manifest,
  };
  const summary = await service.create({
    name: 'Sample',
    key: 'sample',
    type: 'kv-header',
    values: headers,
  });
  id = summary.id;
});

const approve = async () => {
  const preview = await previewConnector(db, userId, messageId);
  expect(preview).toMatchObject({ credential: 'Sample', endpoint, ...args });
  expect(JSON.stringify(preview).includes(fixture)).toBe(false);
  await approveConnector(db, userId, messageId, preview.requestDigest);
};

const resume = () =>
  db
    .update(messagePlugins)
    .set({ intervention: { ...intervention, status: 'approved' } })
    .where(eq(messagePlugins.id, messageId));

describe('personal header grant', () => {
  it('uses the approved header exactly once over a pinned SDK session and only returns text', async () => {
    const [row] = await db.select().from(personalCredentials).where(eq(personalCredentials.id, id));
    expect(row.ciphertext.includes(fixture)).toBe(false);
    expect(await listLocalFacts(db, userId)).toEqual([
      { key: 'sample', name: 'Sample', type: 'kv-header', source: 'local' },
    ]);
    await approve();
    await approve();
    expect(fake.fetch).not.toHaveBeenCalled();
    await resume();
    const results = await Promise.all([executeConnector(run, args), executeConnector(run, args)]);
    expect(results.filter((r) => r.success)).toEqual([{ content: 'forecast', success: true }]);
    expect(invoked).toBe(1);
    const events = await db
      .select()
      .from(personalCredentialEvents)
      .where(eq(personalCredentialEvents.userId, userId));
    expect(events.map((e) => e.action).sort()).toEqual(['approved', 'consumed', 'created']);
  });

  it('dispatches the approved card through the server tool registry without using the shared MCP client', async () => {
    await approve();
    await resume();
    const mcpService = new MCPService();
    const shared = vi
      .spyOn(mcpService, 'callTool')
      .mockRejectedValue(new Error('unexpected shared client'));
    const dispatcher = new ToolExecutionService({
      builtinToolsExecutor: new BuiltinToolsExecutor(db, userId),
      mcpService,
    });
    const dispatch = () =>
      dispatcher.executeTool(
        {
          identifier: 'lobe-creds',
          apiName: 'callConnectorWithCredential',
          arguments: JSON.stringify(args),
          id: toolCallId,
          type: 'builtin',
        },
        run,
      );
    await expect(dispatch()).resolves.toMatchObject({ success: true, content: 'forecast' });
    await expect(dispatch()).resolves.toMatchObject({ success: false });
    expect(shared).not.toHaveBeenCalled();
    expect(invoked).toBe(1);
  });

  it('keeps an approval on the same installed connector and refuses a replacement at the same URL', async () => {
    const { requestDigest } = await previewConnector(db, userId, messageId);
    await db.delete(userConnectors).where(eq(userConnectors.userId, userId));
    const [row] = await db
      .insert(userConnectors)
      .values({
        userId,
        identifier: 'fixture',
        name: 'Fixture',
        mcpServerUrl: endpoint,
        mcpConnectionType: 'http',
        sourceType: 'custom',
        status: 'connected',
      })
      .returning({ id: userConnectors.id });
    await db.insert(userConnectorTools).values({
      userId,
      userConnectorId: row.id,
      toolName: args.toolName,
      crudType: 'read',
      permission: 'needs_approval',
      inputSchema: { type: 'object' },
    });
    await expect(approveConnector(db, userId, messageId, requestDigest)).rejects.toThrow();
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('refuses late approval retries for a revoked message', async () => {
    await approve();
    await service.revoke(id);
    const preview = await previewConnector(db, userId, messageId);
    await expect(approveConnector(db, userId, messageId, preview.requestDigest)).rejects.toThrow();
    await resume();
    expect((await executeConnector(run, args)).success).toBe(false);
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('rejects a generic approval, an invalid digest and a different user', async () => {
    await expect(previewConnector(db, 'other', messageId)).rejects.toThrow();
    await expect(approveConnector(db, userId, messageId, 'stale')).rejects.toThrow();
    await resume();
    expect((await executeConnector(run, args)).success).toBe(false);
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it.each([
    'reject',
    'revoke',
    'expire',
    'rotate',
    'delete',
    'disable',
    'url',
    'args',
    'operation',
    'tool',
    'workspace',
    'user',
    'auth',
    'oidc',
    'headers',
    'device-route',
    'rebind',
    'custom',
    'manifest',
    'swapped',
    'wrong-source',
    'trimmed',
    'visitor',
    'subagent',
    'device',
    'bot',
    'secret-moved',
    'hosted',
  ])('refuses %s before any network request', async (mode) => {
    await approve();
    if (mode === 'reject')
      await db
        .update(messagePlugins)
        .set({ intervention: { ...intervention, status: 'rejected' } })
        .where(eq(messagePlugins.id, messageId));
    else await resume();
    if (mode === 'revoke') expect(await service.revoke(id)).toEqual({ count: 1 });
    if (mode === 'expire')
      await db
        .update(personalCredentialGrants)
        .set({ expiresAt: new Date(0) })
        .where(eq(personalCredentialGrants.userId, userId));
    if (mode === 'rotate') await service.update({ id, values: headers });
    if (mode === 'delete') await service.remove(id);
    if (mode === 'disable')
      await db
        .update(agents)
        .set({ chatConfig: { disabledCredentialKeys: ['sample'] } })
        .where(eq(agents.id, agentId));
    if (mode === 'url')
      await db
        .update(userConnectors)
        .set({ mcpServerUrl: 'https://other.example/mcp' })
        .where(eq(userConnectors.userId, userId));
    if (mode === 'tool')
      await db
        .update(userConnectorTools)
        .set({ permission: 'disabled' })
        .where(eq(userConnectorTools.userId, userId));
    if (mode === 'auth')
      await db
        .update(userConnectors)
        .set({ credentials: 'configured' })
        .where(eq(userConnectors.userId, userId));
    if (mode === 'oidc')
      await db
        .update(userConnectors)
        .set({ oidcConfig: { scheme: 'dcr' } })
        .where(eq(userConnectors.userId, userId));
    if (mode === 'headers')
      await db
        .update(userConnectors)
        .set({ metadata: { customHeaders: { 'X-Example': 'test' } } })
        .where(eq(userConnectors.userId, userId));
    if (mode === 'device-route')
      await db
        .update(userConnectors)
        .set({ metadata: { connectVia: 'device' } })
        .where(eq(userConnectors.userId, userId));
    if (mode === 'rebind')
      await db
        .update(messagePlugins)
        .set({ arguments: JSON.stringify({ ...args, arguments: {} }) })
        .where(eq(messagePlugins.id, messageId));
    if (mode === 'custom')
      await db
        .update(agents)
        .set({ plugins: ['lobe-creds'], chatConfig: { toolMode: 'custom' } })
        .where(eq(agents.id, agentId));
    if (mode === 'device')
      await db
        .update(userConnectors)
        .set({ metadata: { boundDeviceId: 'device' } })
        .where(eq(userConnectors.userId, userId));
    if (mode === 'hosted')
      await db
        .update(userConnectors)
        .set({ metadata: { cloudEndPoint: 'https://hosted.example/mcp' } })
        .where(eq(userConnectors.userId, userId));
    if (mode === 'secret-moved') {
      const other = await service.create({
        name: 'Other',
        key: 'other',
        type: 'kv-header',
        values: headers,
      });
      const [row] = await db
        .select({ ciphertext: personalCredentials.ciphertext })
        .from(personalCredentials)
        .where(eq(personalCredentials.id, other.id));
      await db.update(personalCredentials).set(row).where(eq(personalCredentials.id, id));
    }
    if (mode === 'swapped')
      run.toolManifestMap.fixture.connector = { identifier: args.identifier, id: 'other-id' };
    if (mode === 'wrong-source')
      run.toolManifestMap['lobe-creds'] = resolveCredsManifest({ credentialSource: 'market' })!;
    if (mode === 'trimmed') run.toolManifestMap.fixture.api = [];
    const overrides: Partial<ToolExecutionContext> =
      mode === 'manifest'
        ? { toolManifestMap: {} }
        : mode === 'subagent'
          ? { isSubAgent: true }
          : mode === 'visitor'
            ? { agentShareVisitor: {} as ToolExecutionContext['agentShareVisitor'] }
            : mode === 'bot'
              ? { botContext: {} as ToolExecutionContext['botContext'] }
              : mode === 'operation'
                ? { operationId: 'source' }
                : mode === 'user'
                  ? { userId: 'other' }
                  : mode === 'workspace'
                    ? { workspaceId: 'other' }
                    : {};
    expect(
      (
        await executeConnector(
          { ...run, ...overrides },
          mode === 'args' ? { ...args, arguments: {} } : args,
        )
      ).success,
    ).toBe(false);
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('suppresses reflected values, including a stripped scheme, and consumes the failed call', async () => {
    echo = true;
    await approve();
    await resume();
    const result = await executeConnector(run, args);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result).includes(fixture.slice(7))).toBe(false);
    await executeConnector(run, args);
    expect(invoked).toBe(1);
  });

  it('checks both the custom tool set and credential before presenting the confirmation', async () => {
    const setTools = (plugins: string[]) =>
      db
        .update(agents)
        .set({ plugins, chatConfig: { toolMode: 'custom' } })
        .where(eq(agents.id, agentId));
    await setTools(['lobe-creds']);
    await expect(previewConnector(db, userId, messageId)).rejects.toThrow();
    await setTools(['fixture']);
    await expect(previewConnector(db, userId, messageId)).rejects.toThrow();
    await setTools(['lobe-creds', 'fixture']);
    await approve();
    expect(fake.fetch).not.toHaveBeenCalled();
  });

  it('does not create an unencrypted fallback if the encryption key is unavailable', async () => {
    const saved = fake.key;
    fake.key = '';
    try {
      await expect(
        service.create({ key: 'new', name: 'New', type: 'kv-env', values: { EXAMPLE: fixture } }),
      ).rejects.toThrow();
      expect((await service.list()).data.map((i) => i.key)).toEqual(['sample']);
    } finally {
      fake.key = saved;
    }
  });

  it('rejects invalid destinations and unsafe header fields', () => {
    for (const raw of [
      'http://a.example',
      'https://a.example?q=x',
      'https://localhost/mcp',
      'https://u@a.example',
      'https://a.example/{token}',
    ])
      expect(() => approvedEndpoint(raw)).toThrow();
    for (const field of ['Host', 'Proxy-Authorization', 'Cookie', 'Mcp-Session-Id', 'Connection'])
      expect(() => validateFields('kv-header', { [field]: 'x' })).toThrow();
    expect(() => validateFields('kv-header', { Authorization: 'x\r\ny' })).toThrow();
  });
});
