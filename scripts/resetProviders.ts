import { Client } from 'pg';

import { KeyVaultsGateKeeper } from '../apps/server/src/modules/KeyVaultsEncrypt';
import { resetProviders } from '../apps/server/src/services/providerReset';

let stage = 'configuration';

async function main() {
  const args = process.argv.slice(2);
  const tunnel = args.at(-1) === '--ssh-tunnel';
  if (tunnel) args.pop();
  const apply = args[0] === '--apply';
  if (
    args[0] === '--help' ||
    (args.length &&
      !(args.length === 1 && args[0] === '--dry-run') &&
      !(apply && args.length === 2 && args[1] === '--maintenance-confirmed'))
  ) {
    console.info(
      'bun scripts/resetProviders.ts [--dry-run | --apply --maintenance-confirmed] [--ssh-tunnel]',
    );
    if (args[0] !== '--help') process.exitCode = 1;
    return;
  }
  if (!process.env.DATABASE_URL) throw new Error('Missing database configuration');
  const url = new URL(process.env.DATABASE_URL);
  if (tunnel) {
    if (
      url.searchParams.has('host') ||
      url.searchParams.has('port') ||
      !(
        (url.hostname === 'my-postgres' && url.port === '5432') ||
        (url.hostname === '127.0.0.1' && url.port === '15432')
      )
    ) {
      throw new Error('Unexpected tunnel target');
    }
    url.hostname = '127.0.0.1';
    url.port = '15432';
  }
  stage = 'vault configuration';
  const gate = await KeyVaultsGateKeeper.initWithEnvKey();
  stage = 'database connection';
  const db = new Client({
    connectionString: tunnel ? url.href : process.env.DATABASE_URL,
    connectionTimeoutMillis: 10000,
    ...(!apply && { options: '-c default_transaction_read_only=on' }),
  });
  try {
    await db.connect();
    stage = apply ? 'database reset' : 'database preview';
    const report = await resetProviders((sql, params) => db.query(sql, params), gate, apply);
    console.info(JSON.stringify({ mode: apply ? 'apply' : 'preview', ...report }));
    if (report.invalidVaults || report.ambiguous) process.exitCode = 2;
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  const hint =
    code === 'ENOTFOUND'
      ? ' Check the database host or use --ssh-tunnel.'
      : code === '28P01'
        ? ' PostgreSQL rejected the configured credentials.'
        : code === 'ECONNREFUSED'
          ? ' Check the database listener and SSH tunnel.'
          : '';
  console.error(`Reset failed during ${stage}.${hint}`);
  process.exitCode = 1;
});
