import { PROVIDER_RESET_VERSION } from 'model-bank/modelProvider';

import type { KeyVaultsGateKeeper } from '../modules/KeyVaultsEncrypt';

export type ResetQuery = (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;

const targets = ['smai', 'newapi', 'openai'] as const;
const custom = "p.source = 'custom' AND p.id NOT IN ('smai','newapi')";
const scope = `(
  (p.workspace_id IS NULL AND m.workspace_id IS NULL AND m.user_id = p.user_id)
  OR m.workspace_id = p.workspace_id
)`;
const marker = 'public.smai_provider_resets';

async function clearKey(
  value: string,
  gate: Pick<KeyVaultsGateKeeper, 'decrypt' | 'encrypt'>,
  apply: boolean,
) {
  const result = await gate.decrypt(value);
  if (!result.wasAuthentic) throw new Error('Invalid vault');
  // Older rows can contain an authenticated empty payload with no credentials.
  if (result.plaintext.trim() === '') return;
  const vault = JSON.parse(result.plaintext);
  if (!vault || Array.isArray(vault) || typeof vault !== 'object')
    throw new Error('Invalid object');
  if (!Object.hasOwn(vault, 'apiKey')) return;
  delete vault.apiKey;
  if (!apply) return true;
  const expected = JSON.stringify(vault);
  const encrypted = await gate.encrypt(expected);
  const check = await gate.decrypt(encrypted);
  if (!check.wasAuthentic || check.plaintext !== expected) throw new Error('Verification failed');
  return encrypted;
}

// All queries must use one dedicated connection. No vault contents or database errors in reports.
export async function resetProviders(
  query: ResetQuery,
  gate: Pick<KeyVaultsGateKeeper, 'decrypt' | 'encrypt'>,
  apply = false,
) {
  const report = {
    alreadyApplied: false,
    ambiguous: 0,
    applied: false,
    customModels: 0,
    customProviders: 0,
    invalidVaults: 0,
    keys: { newapi: 0, openai: 0, smai: 0 },
    personal: 0,
    referencedAgents: 0,
    workspaces: 0,
  };
  await query(apply ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await query("SET LOCAL lock_timeout = '5s'");
    if (apply) {
      await query('SELECT pg_advisory_xact_lock(72310509)');
      await query(`CREATE TABLE IF NOT EXISTS ${marker} (
        batch text PRIMARY KEY, completed_at timestamptz NOT NULL DEFAULT now()
      )`);
    }
    const exists = (await query('SELECT to_regclass($1) IS NOT NULL AS present', [marker])).rows[0]
      .present;
    if (
      exists &&
      (await query(`SELECT 1 FROM ${marker} WHERE batch = $1`, [PROVIDER_RESET_VERSION])).rows
        .length
    ) {
      await query('ROLLBACK');
      return { ...report, alreadyApplied: true };
    }
    if (apply)
      await query('LOCK TABLE public.ai_providers, public.ai_models IN SHARE ROW EXCLUSIVE MODE');
    const [stats] = (
      await query(`
      SELECT
        count(*) FILTER (WHERE ${custom})::int AS providers,
        count(*) FILTER (WHERE p.workspace_id IS NULL)::int AS personal,
        count(DISTINCT p.workspace_id)::int AS workspaces,
        count(*) FILTER (WHERE
          (p.id IN ('smai','newapi') AND p.source = 'custom')
          OR p.source IS NULL OR p.source NOT IN ('builtin','custom')
          OR (${custom} AND EXISTS (
            SELECT 1 FROM public.ai_providers other WHERE other.workspace_id = p.workspace_id
              AND other.id = p.id AND other.source IS DISTINCT FROM 'custom'
          ))
        )::int AS ambiguous
      FROM public.ai_providers p
    `)
    ).rows;
    report.customProviders = stats.providers;
    report.personal = stats.personal;
    report.workspaces = stats.workspaces;
    report.ambiguous = stats.ambiguous;
    const affectedModels = `EXISTS (SELECT 1 FROM public.ai_providers p WHERE ${custom} AND m.provider_id = p.id AND ${scope})`;
    report.customModels = (
      await query(`SELECT count(*)::int AS n FROM public.ai_models m WHERE ${affectedModels}`)
    ).rows[0].n;
    report.referencedAgents = (
      await query(`SELECT count(*)::int AS n FROM public.agents m WHERE m.provider = 'openai' OR EXISTS (
      SELECT 1 FROM public.ai_providers p WHERE ${custom} AND m.provider = p.id AND ${scope}
    )`)
    ).rows[0].n;

    let cursor: string | null = null;
    for (;;) {
      const { rows } = await query(
        `SELECT _id, id, key_vaults FROM public.ai_providers p
        WHERE id = ANY($1::text[]) AND key_vaults IS NOT NULL
          AND (source IS DISTINCT FROM 'custom') AND ($2::uuid IS NULL OR _id > $2::uuid)
        ORDER BY _id LIMIT 250`,
        [targets, cursor],
      );
      if (!rows.length) break;
      const updates: string[] = [];
      const ids: string[] = [];
      for (const row of rows) {
        cursor = row._id;
        try {
          const updated = await clearKey(row.key_vaults, gate, apply);
          if (!updated) continue;
          report.keys[row.id as (typeof targets)[number]]++;
          if (typeof updated === 'string') {
            updates.push(updated);
            ids.push(row._id);
          }
        } catch {
          report.invalidVaults++;
        }
      }
      if (ids.length && !report.ambiguous && !report.invalidVaults) {
        const changed = await query(
          `UPDATE public.ai_providers p SET key_vaults = v.vault, updated_at = now()
          FROM unnest($1::uuid[], $2::text[]) AS v(id, vault) WHERE p._id = v.id RETURNING 1`,
          [ids, updates],
        );
        if (changed.rows.length !== ids.length) throw new Error('Update count mismatch');
      }
    }

    if (!apply || report.ambiguous || report.invalidVaults) {
      await query('ROLLBACK');
      return report;
    }
    const deletedModels =
      await query(`WITH removed AS (DELETE FROM public.ai_models m WHERE ${affectedModels} RETURNING 1)
      SELECT count(*)::int AS n FROM removed`);
    const deletedProviders =
      await query(`WITH removed AS (DELETE FROM public.ai_providers p WHERE ${custom} RETURNING 1)
      SELECT count(*)::int AS n FROM removed`);
    if (
      deletedModels.rows[0].n !== report.customModels ||
      deletedProviders.rows[0].n !== report.customProviders
    )
      throw new Error('Delete count mismatch');
    await query(`INSERT INTO ${marker} (batch) VALUES ($1)`, [PROVIDER_RESET_VERSION]);
    await query('COMMIT');
    return { ...report, applied: true };
  } catch {
    await query('ROLLBACK');
    throw new Error(
      'Provider reset failed. Check schema, database permissions and maintenance window.',
    );
  }
}
