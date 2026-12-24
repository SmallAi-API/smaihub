# smai.ai Santa 2026

The authenticated Santa Agent opens from home at `/agent/santa-2026` on desktop and mobile. This dedicated route uses its own PostgreSQL pool and restores the signed-in user's event progress. Keep it outside the editable Agent catalog and the personal provider flow. The promotion stays off by default.

## Production inventory

Use a dedicated PostgreSQL database on the application network. The only connection the server needs is the event application's `SANTA_DATABASE_URL`. Never point it at the main database or the development preview.

1. Run `psql -X -d postgres -f scripts/santa/bootstrap.sql` once as the cluster administrator on the intended host. This creates `santa_2026`, applies `stock.sql`, and grants separate privileges to two initially non-login roles. A name collision stops the script. If setup fails after creating the database, inspect the partial setup before proceeding.
2. Provision login credentials for `santa_2026_app` via the server's protected secret store. Use `santa_2026_import` only for stocking, with separate credentials or a local administrator session using `SET ROLE`. Keep import credentials out of the web application. The service can read rows and update progress but cannot change codes, gift types or tickets. The database stores redeemable values in clear text. Restrict access to backups and database logs.
3. Export plain TXT from New API without the name or entitlement columns. Put the three UTF-8 files in a protected directory outside the repository. Each nonblank line must contain one original 32-character lowercase hex code. Check the issuing system for the actual entitlement, expiry and unused status before import. The files alone cannot establish these properties.

| File           | Gift                                               |
| -------------- | -------------------------------------------------- |
| `quota.txt`    | 12.25 account credits                              |
| `plus.txt`     | 7 days of Plus                                     |
| `discount.txt` | 66% of the original price, including subscriptions |

Run `node scripts/santa/provision.mjs --check /private/batch` offline. This mode needs no database. A missing file, an empty category, an invalid line or a duplicate within the batch stops the check.

With the import role's dedicated `SANTA_DATABASE_URL` supplied through the process environment, use `node scripts/santa/provision.mjs --apply /private/batch`. It checks the database name and public schema, rejects non-production stock, and commits the three files together. Existing codes of the same kind keep their assignments. A conflicting kind rolls back the whole batch. To replenish one category, keep the original two files alongside the updated file.

Run `node scripts/santa/provision.mjs --status` with either role to read aggregate counts. The four columns represent unassigned, reserved but unfinished, earned but unopened, and opened gifts. Only the issuer tracks redemption. A participant reserves a gift on the first send even if their first model call fails or they leave. Empty stock affects new participants only.

## Existing JSON inventory and preview

1. Provision a dedicated PostgreSQL database and set SANTA\_DATABASE\_URL in the importer environment. Use a secure connection and restrict access to the inventory, transcripts and backups. The application role needs SELECT and UPDATE only on santa\_2026. Keep the schema owner separate.
2. Prepare a UTF-8 JSON array outside the repository with actual, unique, single-use smai.ai redemption codes. Verify their denomination, terms and expiry in the issuing system. Example shape with placeholders only

```json
[
  { "kind": "quota", "code": "<12.25-credits>" },
  { "kind": "plus", "code": "<Plus-7-days>" },
  { "kind": "discount", "code": "<66-percent-price-including-subscriptions>" }
]
```

3. From the repo root run `node scripts/santa/provision.mjs /private/path/codes.json`. This applies stock.sql in the event database and adds new codes atomically. Duplicate imports keep previous assignments. Stock is sampled without replacement in random UUID order. Mix the three kinds in the desired proportions. One account reserves one code on first send, including a failed first call. Reservations persist even if a participant leaves. Stock exhaustion blocks new sends for new participants only.

## Activate the event

1. Set SANTA\_DATABASE\_URL, SANTA\_API\_KEY and SANTA\_MODE=live on the server. Use an event-only smai.ai key with a spending ceiling and access limited to `deepseek-v4.1-flash`. Both dialogue and gift messages use `https://api.smai.ai/v1/chat/completions`. The gateway must support streaming function arguments with a named tool choice and thinking disabled. Optional SANTA\_START\_AT and SANTA\_END\_AT default to 2026-12-24T00:00:00+08:00 and 2026-12-27T00:00:00+08:00 (exclusive). Restart after configuration changes.
2. Before release, test on staging with a separate inventory and key. Check ordinary chat and draft preservation, no personal key, normal personal key, zero balance, concurrent sends, both mobile and desktop, early gifts, a gift on exchange ten, archived gifts, all three gift types and clipboard fallback. Compare the ordinary account ledger before and after with event-key usage. Confirm redemption on the smai.ai top-up page with designated test codes. The app does not infer redemption from a click.

## Operations

- In development, local `santa_preview` rows with `TEST-` codes show a replay button after the first attempt. Confirming clears the current visit and restores its attempt budget while retaining the same reservation. Further messages still use the event key.
- Run `stock.sql` as the activity schema owner before upgrading an existing preview. It widens the original six-turn constraint in place without importing inventory.
- New participants must have registered before 2026-12-25 00:00 in Beijing. A gift can be earned as early as the first exchange. Exchange 10 always ends the conversation. Previously opened gifts remain available. The event allows twelve attempts including failures, with up to 8,000 estimated input bytes per attempt. No database transaction is held during model calls. There is no automatic retry. For exhausted attempts or a failed last generation, inspect the event inventory and reconcile with the provider before any manual intervention.
- SANTA\_MODE=archive allows reading prior messages and opening an earned gift. End time switches live to archive automatically. SANTA\_MODE=off hides the entry and rejects requests. Reload clients after a mode change. No ordinary chat migration is involved.
- Inventory count without secrets: `SELECT kind, count(*) FILTER (WHERE owner_id IS NULL) AS available, count(*) FILTER (WHERE complete) AS awarded FROM santa_2026 GROUP BY kind;`
- Never log raw inputs, responses or codes. Apply the deployment's retention and deletion rules to the separate database too.
