// Only the operator supplies a dedicated event connection. Never load the app's .env.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import pg from 'pg';

const kinds = ['quota', 'plus', 'discount'];
const nativeCode = /^[0-9a-f]{32}$/;
class InventoryError extends Error {}

async function readExports(directory) {
  const stock = [];
  const seen = new Map();
  const totals = [];
  for (const kind of kinds) {
    const name = kind + '.txt';
    const contents = await readFile(path.join(directory, name), 'utf8').catch(() => {
      throw new InventoryError(name + ' is missing or unreadable.');
    });
    const start = stock.length;
    for (const [index, line] of contents
      .replace(/^\uFEFF/, '')
      .split(/\r\n?|\n/)
      .entries()) {
      if (!line.trim()) continue;
      const position = name + ':' + (index + 1);
      if (!nativeCode.test(line))
        throw new InventoryError(position + ' expected one New API code.');
      if (seen.has(line))
        throw new InventoryError(position + ' duplicates ' + seen.get(line) + '.');
      seen.set(line, position);
      stock.push({ code: line, kind });
    }
    if (stock.length === start) throw new InventoryError(name + ' is empty.');
    totals.push(kind + '=' + (stock.length - start));
  }
  console.info('Validated inventory', totals.join(' '));
  return stock;
}

async function readJson(file) {
  const stock = JSON.parse(await readFile(file, 'utf8'));
  const seen = new Set();
  if (!Array.isArray(stock) || !stock.length) throw new InventoryError('Empty inventory.');
  for (const { code, kind } of stock) {
    if (
      !kinds.includes(kind) ||
      typeof code !== 'string' ||
      !/^\S{1,256}$/.test(code) ||
      seen.has(code)
    )
      throw new InventoryError('Invalid inventory.');
    seen.add(code);
  }
  return stock;
}

async function checkTarget(client) {
  const { rows } = await client.query(
    "SELECT current_database()='santa_2026' AND current_schema()='public' AS dedicated",
  );
  if (!rows[0].dedicated)
    throw new InventoryError('Expected the dedicated santa_2026 database and public schema.');
}

async function inventory(client) {
  const { rows } = await client.query(
    `SELECT kind,
       count(*) FILTER (WHERE owner_id IS NULL)::int AS available,
       count(*) FILTER (WHERE owner_id IS NOT NULL AND NOT complete)::int AS reserved,
       count(*) FILTER (WHERE complete AND NOT opened)::int AS unopened,
       count(*) FILTER (WHERE opened)::int AS opened
     FROM santa_2026 GROUP BY kind ORDER BY kind`,
  );
  return rows;
}

async function insertStock(client, stock) {
  const added = { quota: 0, plus: 0, discount: 0 };
  // Use one parameterized insert per chunk. Never update an existing reservation.
  for (let offset = 0; offset < stock.length; offset += 1000) {
    const batch = stock.slice(offset, offset + 1000);
    const codes = batch.map((entry) => entry.code);
    const types = batch.map((entry) => entry.kind);
    const result = await client.query(
      `INSERT INTO santa_2026 (ticket, kind, code)
       SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[])
       ON CONFLICT (code) DO NOTHING RETURNING kind`,
      [batch.map(() => randomUUID()), types, codes],
    );
    for (const row of result.rows) added[row.kind]++;
    if (result.rowCount !== batch.length) {
      const matches = await client.query(
        `SELECT count(*)::int AS total FROM unnest($1::text[], $2::text[]) AS incoming(kind,code)
           JOIN santa_2026 USING (kind, code)`,
        [types, codes],
      );
      if (matches.rows[0].total !== batch.length)
        throw new InventoryError('A code already belongs to another gift type. Batch rolled back.');
    }
  }
  return added;
}

async function provision() {
  const [mode, dir, ...extra] = process.argv.slice(2);
  const exportsMode = mode === '--check' || mode === '--apply';
  const legacy = mode && !mode.startsWith('-') && !dir;
  if (extra.length || !(legacy || (exportsMode && dir) || (mode === '--status' && !dir)))
    throw new InventoryError('Use --check DIR, --apply DIR, --status or a JSON file.');

  const stock = exportsMode ? await readExports(dir) : legacy ? await readJson(mode) : null;
  if (mode === '--check') return;
  const connectionString = process.env.SANTA_DATABASE_URL;
  if (!connectionString) throw new InventoryError('Missing SANTA_DATABASE_URL.');
  if (!legacy && new URL(connectionString).pathname !== '/santa_2026')
    throw new InventoryError('Expected the dedicated santa_2026 database.');

  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query(stock ? 'BEGIN' : 'BEGIN READ ONLY');
    await client.query("SET LOCAL lock_timeout = '3s'");
    await client.query("SET LOCAL statement_timeout = '30s'");
    if (!legacy) await checkTarget(client);
    if (!stock) {
      const rows = await inventory(client);
      await client.query('COMMIT');
      console.table(rows);
      return;
    }

    if (legacy) {
      await client.query(await readFile(new URL('./stock.sql', import.meta.url), 'utf8'));
    } else {
      const invalid = await client.query(
        "SELECT 1 FROM santa_2026 WHERE code !~ '^[0-9a-f]{32}$' LIMIT 1",
      );
      if (invalid.rowCount)
        throw new InventoryError('Existing stock includes non-production codes.');
    }

    const added = await insertStock(client, stock);
    const total = Object.values(added).reduce((sum, value) => sum + value, 0);
    const rows = legacy ? null : await inventory(client);
    await client.query('COMMIT');
    console.info('Santa inventory added:', total);
    if (rows) {
      console.info('Added by kind', added, 'Already present:', stock.length - total);
      console.table(rows);
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

provision().catch((error) => {
  // PostgreSQL errors and JSON parse errors can include codes. Only surface our own diagnostics.
  console.error(
    error instanceof InventoryError
      ? error.message
      : 'Inventory operation failed. Check the isolated database and code file.',
  );
  process.exitCode = 1;
});
