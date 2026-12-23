import { randomInt } from 'node:crypto';

import { isDeviceUnlockCredKey } from '@lobechat/const/deviceUnlock';
import type { LobeChatDatabase } from '@lobechat/database';
import { type CredentialFact, PERSONAL_VAULT_TYPES, type UserCredSummary } from '@lobechat/types';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { PersonalCredentialModel } from '@/database/models/personalCredential';
import { KeyVaultsGateKeeper } from '@/server/modules/KeyVaultsEncrypt';
import { resolveCredKey } from '@/server/utils/credKey';

export const credentialId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const credentialKey = z
  .string()
  .trim()
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/)
  .refine((key) => !isDeviceUnlockCredKey(key));
const fields = z.record(z.string(), z.string());
const metadata = {
  description: z.string().trim().max(1024).optional(),
  name: z.string().trim().min(1).max(255),
};
export const createInput = z.strictObject({
  ...metadata,
  key: credentialKey.optional(),
  type: z.enum(PERSONAL_VAULT_TYPES),
  values: fields,
});
export const updateInput = z
  .strictObject({
    ...metadata,
    id: credentialId,
    name: metadata.name.optional(),
    values: fields.optional(),
  })
  .refine(
    ({ name, description, values }) =>
      name !== undefined || description !== undefined || values !== undefined,
  );

type Summary = NonNullable<Awaited<ReturnType<PersonalCredentialModel['get']>>>;

const toSummary = (row: Summary): UserCredSummary => ({
  createdAt: row.createdAt.toISOString(),
  description: row.description ?? undefined,
  id: row.id,
  key: row.key,
  name: row.name,
  type: row.type,
  updatedAt: row.updatedAt.toISOString(),
});

const reservedHeader =
  /^(?:host|cookie2?|set-cookie|connection|content-.*|transfer-encoding|te|trailer|upgrade|proxy-.*|forwarded|x-forwarded-.*|origin|referer|accept|sec-.*|mcp-.*|user-agent|expect|via)$/i;

export function validateFields(type: Summary['type'], values: Record<string, string>) {
  const entries = Object.entries(values);
  const valid =
    entries.length > 0 &&
    entries.length <= 32 &&
    new Set(entries.map(([k]) => (type === 'kv-header' ? k.toLowerCase() : k))).size ===
      entries.length &&
    entries.every(([k, v]) => {
      if (
        !v.trim() ||
        v.length > 8192 ||
        k.length > 100 ||
        /^(?:__proto__|prototype|constructor)$/i.test(k)
      )
        return false;
      if (type === 'kv-env') return /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !v.includes('\0');
      return (
        /^[A-Za-z][A-Za-z0-9_-]*$/.test(k) &&
        !reservedHeader.test(k) &&
        /^[\x20-\x7E]+$/.test(v) &&
        v.trim() === v
      );
    });
  if (!valid) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid credential fields' });
}

interface Identity {
  id: number;
  key: string;
  type: Summary['type'];
  userId: string;
  version: number;
}

const encrypt = async (identity: Identity, values: Record<string, string>) => {
  validateFields(identity.type, values);
  const keeper = await KeyVaultsGateKeeper.initWithEnvKey().catch(() => {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'Personal vault encryption is not configured',
    });
  });
  return keeper.encrypt(JSON.stringify({ ...identity, purpose: 'personal-vault-v1', values }));
};

/** Called only after consuming one approved invocation. Refuse a ciphertext moved between rows. */
export const openHeaders = async (identity: Identity, ciphertext: string) => {
  const keeper = await KeyVaultsGateKeeper.initWithEnvKey();
  const { plaintext, wasAuthentic } = await keeper.decrypt(ciphertext);
  if (!wasAuthentic || identity.type !== 'kv-header') throw new Error('Credential unavailable');
  const value = JSON.parse(plaintext);
  if (
    value.purpose !== 'personal-vault-v1' ||
    value.id !== identity.id ||
    value.key !== identity.key ||
    value.userId !== identity.userId ||
    value.version !== identity.version ||
    value.type !== identity.type
  )
    throw new Error('Credential unavailable');
  const headers = fields.parse(value.values);
  validateFields('kv-header', headers);
  return headers;
};

export const listLocalFacts = async (
  db: LobeChatDatabase,
  userId: string,
): Promise<CredentialFact[]> =>
  (await new PersonalCredentialModel(db, userId).listFacts())
    .filter(({ key }) => !isDeviceUnlockCredKey(key))
    .map(({ description, key, name, type }) => ({
      description: description ?? undefined,
      key,
      name,
      type,
      source: 'local' as const,
    }));

const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: 'Credential unavailable' });

export class PersonalVaultService {
  private readonly model: PersonalCredentialModel;

  constructor(
    db: LobeChatDatabase,
    private readonly userId: string,
  ) {
    this.model = new PersonalCredentialModel(db, userId);
  }

  list = async () => ({ data: (await this.model.list()).map(toSummary) });

  create = async (input: z.infer<typeof createInput>) => {
    const { name, description, type, values } = input;
    const key = credentialKey.safeParse(resolveCredKey(input));
    if (!key.success)
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Reserved credential key' });
    const id = randomInt(1, 2 ** 47);
    const ciphertext = await encrypt(
      { id, key: key.data, type, userId: this.userId, version: 1 },
      values,
    );
    const row = await this.model.create({ ciphertext, description, id, key: key.data, name, type });
    if (!row) throw new TRPCError({ code: 'CONFLICT', message: 'Credential key is in use' });
    return toSummary(row);
  };

  update = async ({ id, name, description, values }: z.infer<typeof updateInput>) => {
    const current = await this.model.get(id);
    if (!current) throw notFound();
    const ciphertext =
      values &&
      (await encrypt(
        {
          id,
          key: current.key,
          type: current.type,
          userId: this.userId,
          version: current.version + 1,
        },
        values,
      ));
    const row = await this.model.update(id, current.version, { ciphertext, description, name });
    if (!row) throw new TRPCError({ code: 'CONFLICT', message: 'Credential changed' });
    return toSummary(row);
  };

  remove = async (id: number) => {
    if (!(await this.model.remove(id))) throw notFound();
    return { success: true };
  };

  revoke = async (id: number) => ({ count: await this.model.revoke(id) });
}
