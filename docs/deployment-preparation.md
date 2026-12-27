# Deployment preparation (no deployment performed)

## Current layout

- Vercel serves the Vite/React SPA from the frontend project root. Its build output is `dist`.
- Railway runs the Express API from the backend project root. Railway injects `PORT`; the server binds `0.0.0.0`.
- Railway MySQL should remain private to the Railway project. Keep its database name `spp_db`; map its private service variables into the API variables instead of publishing the database TCP port.
- No migration is included in the deployment start or pre-deploy command. Keep the existing 005, 006, and 007 schema/data as exported; do not re-run migrations as part of deployment.

## Vercel settings

Connect the frontend repository and set its root directory to the repository root. Use the Vite preset, build command `npm run build`, and output directory `dist`. Set this build-time variable in Production and Preview as appropriate:

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://<railway-api-domain>/api/v1` |

Only the API base URL belongs in Vercel variables. Do not add database credentials, JWT signing key, Fonnte token, or webhook secret. `vercel.json` rewrites direct SPA paths to `index.html`; API requests must use the full Railway URL so they cannot fall through to that SPA rewrite.

## Railway API settings

Set the backend repository root directory to its root. Use `npm ci` for install/build preparation and `npm start` as the start command. Set healthcheck to `/api/v1/health`. Do not configure a migration as a pre-deploy command.

Set these variables on the API service:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Railway-provided; do not hardcode |
| `CORS_ORIGINS` | Exact frontend origin(s), comma separated, no path, for example `https://<frontend>.vercel.app` and the school's custom HTTPS domain |
| `DB_HOST` | Railway private MySQL `MYSQLHOST` reference |
| `DB_PORT` | Railway private MySQL `MYSQLPORT` reference |
| `DB_USER` | Railway MySQL `MYSQLUSER` reference |
| `DB_PASSWORD` | Railway MySQL `MYSQLPASSWORD` reference |
| `DB_NAME` | Railway MySQL `MYSQLDATABASE` reference; configure the MySQL service as `spp_db` before first initialization |
| `DB_POOL_LIMIT` | Start at 10; observe active connections and queueing before changing |
| `JWT_SECRET` | New randomly generated secret with at least 32 bytes; keep server-side only |
| `JWT_EXPIRES_IN_SECONDS` | `3600`, unless the operator session policy is deliberately changed |
| `FONNTE_API_TOKEN` | Existing value entered only in Railway's secret variables; never copy it to Vercel |
| `FONNTE_WEBHOOK_SECRET` | Existing webhook secret, server-side only |
| `PAYMENT_PROOF_STORAGE_DIR` | `/app/storage/payment-proofs` when a persistent Railway volume is mounted at `/app/storage` |

The payment-proof attachment code writes files under backend `storage/payment-proofs` by default. Railway container filesystems are not a persistence plan: mount a Railway volume at `/app/storage`, use the path above, and back up these private files separately. Verify access controls, capacity, and backup/restore before enabling attachments online.

The current webhook path is `POST /api/v1/wa-provider/status-webhook`. After the backend receives a stable public domain, update the provider webhook URL to `https://<railway-api-domain>/api/v1/wa-provider/status-webhook` only in the approved go-live step. This preparation did not contact Fonnte or change its settings.

## Database transfer and rollback procedure

1. Freeze payments for the cutover window and record the source database's table counts, transaction totals, transaction-number sequence values, and schema/migration state.
2. Run the existing `scripts/backup-database.js` against the current `spp_db`, with `MYSQLDUMP_PATH` pointing to the installed `mysqldump` binary. It uses `--single-transaction`, routines, triggers, and server events when the event scheduler is enabled. Save the `.sql` and its SHA-256 outside Git and outside the app container.
3. Verify the dump is readable, restore it to a newly created isolated schema using the matching `mysql` client (`MYSQL_CLIENT_PATH`), and compare every table's row count and selected financial totals. Never use the production schema as the restore-verification target.
4. Provision Railway MySQL with database name `spp_db`, private networking, and the chosen persistent storage/backup policy. Do not let the API start against an empty/default schema.
5. Import the verified dump into the Railway database. Do not apply migrations 005, 006, or 007 again. Confirm all expected tables, columns, indexes, candidate counts, transaction counts/totals, UUIDs, and monthly sequence values before routing operators to it.
6. Keep the local database read-only as the rollback source until online acceptance. If any comparison differs, stop the cutover and point the API back to the untouched local source; do not attempt an ad hoc repair against the online copy.
7. After import, take and verify a second backup from Railway. Maintain an off-platform encrypted copy; provider volume backups alone are not the complete school recovery plan.

Example local commands (run only during an approved cutover, with secret values supplied through the environment and not pasted into shell history):

```powershell
$env:MYSQLDUMP_PATH = 'C:\path\to\mysqldump.exe'
node scripts/backup-database.js database/backups/spp_db-predeploy.sql
$env:MYSQL_CLIENT_PATH = 'C:\path\to\mysql.exe'
node scripts/verify-backup-restore.js database/backups/spp_db-predeploy.sql spp_db_restore_verify_predeploy
```

The restore verifier creates a new isolated schema and intentionally refuses an existing or production schema name. Keep the SQL backup out of source control.

## Readiness and risks

- API login uses bearer JWTs and queries the user row on authenticated requests; operator roles are checked by route middleware. JWTs are stateless, so logout removes the browser token but does not revoke an already copied JWT before expiry. Keep expiry short, enforce HTTPS, and plan incident response for account disablement/secret rotation.
- The MySQL pool defaults to 10 connections with a bounded queue of 20. A single Railway API replica and two operators are a modest initial target; monitor pool saturation and database connection limits before increasing replicas.
- Payment requests run in a transaction, lock invoices, and lock the monthly sequence row. The transaction-number unique index remains the final collision guard. This does not make two identical partial-payment requests idempotent; add a client request idempotency key before promising exact retry deduplication under network retries.
- Dashboard and arrears data are read from MySQL on refresh. There is no push channel; separate operators may need to refresh to see another operator's latest changes.
- Fonnte status webhook requires its configured secret and should be tested against a staging/mock receiver. Do not send real messages during deployment checks.
- The local integration smoke test (`npm run test:integration`) assumes an isolated `spp_db_restore_verify_*` clone with the complete current schema. The regular `npm test` command is scoped to unit tests; run integration smoke only after preparing and verifying that clone.

## Pre-go-live checks

- Build the exact frontend commit with `VITE_API_BASE_URL` set to the API domain; search the built assets for localhost and secret material.
- Verify Vercel direct loads/refreshes for `/`, `/master/students`, `/payments/new`, `/payments/history`, `/arrears`, `/whatsapp`, `/reports`, and `/settings`.
- Verify `OPTIONS` from the approved Vercel origin succeeds; an unlisted origin gets no CORS permission. Verify API health and a real admin login without logging tokens.
- In a restored staging database, test two operator sessions, role restrictions, simultaneous payments for different invoices, same-invoice races, rapel, sequence uniqueness, dashboard/arrears refresh, and retry behavior. Never use the production database for load or payment tests.
- Verify webhook URL and secret using a mock only. Check no Fonnte request is issued.
- Compare pre/post migration state; deployment does not run any migration.
- Restore both a SQL database backup and a payment-proof file backup into an isolated target before go-live.
