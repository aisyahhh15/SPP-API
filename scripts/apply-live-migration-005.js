const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

const REQUIRED_COLUMNS = [
  'provider_request_id', 'provider_message_id', 'provider_message_ids', 'provider_api_status',
  'provider_process', 'provider_detail', 'provider_reason', 'provider_delivery_status',
  'provider_delivery_state', 'provider_state_id', 'status_updated_at',
];

async function schemaState(pool, schema) {
  const [columns] = await pool.execute(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'wa_messages'`, [schema],
  );
  const [table] = await pool.execute(
    `SELECT COUNT(*) AS total FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'wa_message_status_events' AND TABLE_TYPE = 'BASE TABLE'`, [schema],
  );
  const [indexes] = await pool.execute(
    `SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columnsInIndex
     FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'wa_messages'
       AND INDEX_NAME = 'idx_wa_messages_provider_message_id'
     GROUP BY INDEX_NAME, NON_UNIQUE`, [schema],
  );
  return { columns: new Set(columns.map((row) => row.COLUMN_NAME)), eventsTable: Number(table[0].total) === 1, indexes };
}

async function integritySnapshot(pool, schema) {
  const [tables] = await pool.execute(
    `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`, [schema],
  );
  const counts = {};
  for (const { TABLE_NAME } of tables) {
    if (TABLE_NAME === 'wa_message_status_events') continue;
    const [rows] = await pool.query(`SELECT COUNT(*) AS total FROM \`${schema}\`.\`${TABLE_NAME}\``);
    counts[TABLE_NAME] = Number(rows[0].total);
  }
  const [transactions] = await pool.query(
    `SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amountTotal,
       COALESCE(SUM(CASE WHEN status = 'Berhasil' THEN amount ELSE 0 END), 0) AS successfulAmountTotal
     FROM \`${schema}\`.transactions`,
  );
  const [invoices] = await pool.query(
    `SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amountTotal FROM \`${schema}\`.invoices`,
  );
  return {
    counts,
    transactions: Object.fromEntries(Object.entries(transactions[0]).map(([key, value]) => [key, Number(value)])),
    invoices: Object.fromEntries(Object.entries(invoices[0]).map(([key, value]) => [key, Number(value)])),
  };
}

async function runMigration(config, migrationFile) {
  const executable = process.env.MYSQL_CLIENT_PATH || 'C:\\xampp\\mysql\\bin\\mysql.exe';
  const child = spawn(executable, [
    `--host=${config.database.host}`, `--port=${config.database.port}`,
    `--user=${config.database.user}`, `--database=${config.database.database}`,
  ], { env: { ...process.env, MYSQL_PWD: config.database.password }, stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  child.stdin.end(fs.readFileSync(migrationFile));
  const code = await exit;
  if (code !== 0) throw new Error(`mysql migration failed with code ${code}: ${stderr.trim().slice(0, 1000)}`);
}

async function main() {
  const config = loadConfig();
  if (config.database.database !== 'spp_db') throw new Error('Configured database is not spp_db; migration refused');
  const migrationFile = path.resolve('database/migrations/005_fonnte_message_status.sql');
  fs.accessSync(migrationFile, fs.constants.R_OK);
  const pool = createDatabasePool(config.database);
  try {
    const beforeSchema = await schemaState(pool, config.database.database);
    const existingColumns = REQUIRED_COLUMNS.filter((column) => beforeSchema.columns.has(column));
    if (existingColumns.length === REQUIRED_COLUMNS.length && beforeSchema.eventsTable) {
      const [eventColumns] = await pool.execute(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'wa_message_status_events'`, [config.database.database],
      );
      const eventColumnNames = new Set(eventColumns.map((row) => row.COLUMN_NAME));
      const requiredEventColumns = ['event_id', 'event_hash', 'provider_message_id', 'provider_state_id', 'provider_status', 'provider_state', 'received_at'];
      const indexVerified = beforeSchema.indexes.some((index) => index.INDEX_NAME === 'idx_wa_messages_provider_message_id'
        && Number(index.NON_UNIQUE) === 1 && index.columnsInIndex === 'provider_message_id');
      const eventTableVerified = requiredEventColumns.every((column) => eventColumnNames.has(column));
      if (!indexVerified || !eventTableVerified) throw new Error('Migration 005 exists in an incomplete state; no SQL was executed');
      process.stdout.write(JSON.stringify({
        migration: '005_fonnte_message_status.sql', database: config.database.database,
        alreadyApplied: true, sqlExecuted: false, columnsVerified: true, indexVerified, eventTableVerified,
        data: await integritySnapshot(pool, config.database.database),
      }, null, 2) + '\n');
      return;
    }
    if (existingColumns.length || beforeSchema.eventsTable || beforeSchema.indexes.length) {
      throw new Error(`Partial migration 005 state requires manual review: ${JSON.stringify({ existingColumns, eventsTable: beforeSchema.eventsTable, indexes: beforeSchema.indexes })}`);
    }
    const [routine] = await pool.execute(
      `SELECT COUNT(*) AS total FROM INFORMATION_SCHEMA.ROUTINES
       WHERE ROUTINE_SCHEMA = ? AND ROUTINE_NAME = 'migrate_spp_fonnte_message_status'`,
      [config.database.database],
    );
    if (Number(routine[0].total)) throw new Error('Migration helper routine already exists; migration refused');
    const beforeData = await integritySnapshot(pool, config.database.database);
    await runMigration(config, migrationFile);
    const afterSchema = await schemaState(pool, config.database.database);
    const columnsVerified = REQUIRED_COLUMNS.every((column) => afterSchema.columns.has(column));
    const indexVerified = afterSchema.indexes.some((index) => index.INDEX_NAME === 'idx_wa_messages_provider_message_id'
      && Number(index.NON_UNIQUE) === 1 && index.columnsInIndex === 'provider_message_id');
    const [eventColumns] = await pool.execute(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'wa_message_status_events'`, [config.database.database],
    );
    const eventColumnNames = new Set(eventColumns.map((row) => row.COLUMN_NAME));
    const requiredEventColumns = ['event_id', 'event_hash', 'provider_message_id', 'provider_state_id', 'provider_status', 'provider_state', 'received_at'];
    const eventTableVerified = afterSchema.eventsTable && requiredEventColumns.every((column) => eventColumnNames.has(column));
    const afterData = await integritySnapshot(pool, config.database.database);
    const integrityMatches = JSON.stringify(beforeData) === JSON.stringify(afterData);
    if (!columnsVerified || !indexVerified || !eventTableVerified || !integrityMatches) {
      throw new Error(`Post-migration verification failed: ${JSON.stringify({ columnsVerified, indexVerified, eventTableVerified, integrityMatches, beforeData, afterData })}`);
    }
    process.stdout.write(JSON.stringify({
      migration: '005_fonnte_message_status.sql', database: config.database.database,
      columnsAdded: REQUIRED_COLUMNS, indexVerified, eventTableVerified,
      transactionAndTableIntegrityUnchanged: integrityMatches,
      before: beforeData, after: afterData,
    }, null, 2) + '\n');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
