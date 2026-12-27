const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

const requiredTables = ['app_settings', 'classes', 'invoices', 'spp_tariffs', 'students', 'transactions', 'users', 'wa_messages', 'wa_templates'];
const addedColumns = [
  ['users', 'role'], ['students', 'payment_scheme'], ['spp_tariffs', 'scheme'], ['transactions', 'method'],
];

async function counts(pool) {
  const result = {};
  for (const table of requiredTables) {
    const [rows] = await pool.query(`SELECT COUNT(*) AS total FROM \`spp_db\`.\`${table}\``);
    result[table] = Number(rows[0].total);
  }
  return result;
}

async function foreignKeys(pool) {
  const [rows] = await pool.execute(
    `SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = 'spp_db'
       AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, COLUMN_NAME`,
  );
  return rows.map((row) => `${row.TABLE_NAME}.${row.COLUMN_NAME}->${row.REFERENCED_TABLE_NAME}.${row.REFERENCED_COLUMN_NAME}`);
}

async function main() {
  const config = loadConfig();
  if (config.database.database !== 'spp_db') throw new Error('Configured database is not spp_db; migration refused');
  const migration = path.resolve('database/migrations/004_integration_fields.sql');
  fs.accessSync(migration, fs.constants.R_OK);
  const pool = createDatabasePool(config.database);
  let poolOpen = true;
  try {
    const [current] = await pool.query('SELECT DATABASE() AS schemaName');
    if (current[0].schemaName !== 'spp_db') throw new Error('Live connection is not using spp_db');
    const [tables] = await pool.execute(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'spp_db' AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`,
    );
    const tableNames = tables.map((row) => row.TABLE_NAME).sort();
    if (JSON.stringify(tableNames) !== JSON.stringify([...requiredTables].sort())) {
      throw new Error('Expected nine known application tables before migration; schema differs');
    }
    const [columns] = await pool.execute(
      `SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = 'spp_db'
       AND ((TABLE_NAME='users' AND COLUMN_NAME='role') OR (TABLE_NAME='students' AND COLUMN_NAME='payment_scheme')
       OR (TABLE_NAME='spp_tariffs' AND COLUMN_NAME='scheme') OR (TABLE_NAME='transactions' AND COLUMN_NAME='method'))`,
    );
    if (columns.length) throw new Error('One or more integration columns already exist; migration stopped for review');
    const [oldIndex] = await pool.execute(
      `SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA='spp_db' AND TABLE_NAME='spp_tariffs' AND INDEX_NAME='uq_spp_tariffs_school_year' AND NON_UNIQUE=0`,
    );
    if (oldIndex[0].cols !== 'school_year') throw new Error('Expected original tariff unique index was not found');
    const beforeCounts = await counts(pool);
    const beforeForeignKeys = await foreignKeys(pool);
    await pool.end();
    poolOpen = false;

    const child = spawn(process.env.MYSQL_CLIENT_PATH || 'C:\\xampp\\mysql\\bin\\mysql.exe', [
      `--host=${config.database.host}`, `--port=${config.database.port}`,
      `--user=${config.database.user}`, '--database=spp_db',
    ], { env: { ...process.env, MYSQL_PWD: config.database.password }, stdio: ['pipe', 'ignore', 'ignore'] });
    const exit = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    await pipeline(fs.createReadStream(migration), child.stdin);
    const code = await exit;
    if (code !== 0) throw new Error(`Migration 004 exited with code ${code}`);

    const verifyPool = createDatabasePool(config.database);
    try {
      const [afterColumns] = await verifyPool.execute(
        `SELECT TABLE_NAME, COLUMN_NAME, COLUMN_DEFAULT, IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA='spp_db'
         AND ((TABLE_NAME='users' AND COLUMN_NAME='role') OR (TABLE_NAME='students' AND COLUMN_NAME='payment_scheme')
         OR (TABLE_NAME='spp_tariffs' AND COLUMN_NAME='scheme') OR (TABLE_NAME='transactions' AND COLUMN_NAME='method'))
         ORDER BY TABLE_NAME, COLUMN_NAME`,
      );
      if (afterColumns.length !== addedColumns.length) throw new Error('One or more added columns could not be verified');
      const [indexes] = await verifyPool.execute(
        `SELECT INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
         FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA='spp_db' AND TABLE_NAME='spp_tariffs' AND NON_UNIQUE=0
         GROUP BY INDEX_NAME`,
      );
      const newIndex = indexes.find((row) => row.INDEX_NAME === 'uq_spp_tariffs_school_year_scheme');
      if (!newIndex || newIndex.cols !== 'school_year,scheme' || indexes.some((row) => row.INDEX_NAME === 'uq_spp_tariffs_school_year')) {
        throw new Error('Tariff unique index verification failed');
      }
      const afterCounts = await counts(verifyPool);
      const afterForeignKeys = await foreignKeys(verifyPool);
      if (JSON.stringify(beforeCounts) !== JSON.stringify(afterCounts)) throw new Error('Table row counts changed during migration');
      if (JSON.stringify(beforeForeignKeys) !== JSON.stringify(afterForeignKeys)) throw new Error('Foreign keys changed during migration');
      process.stdout.write(JSON.stringify({
        migration: '004_integration_fields.sql', database: 'spp_db', success: true,
        tables: Object.keys(afterCounts), rowCounts: afterCounts, foreignKeyCount: afterForeignKeys.length,
        addedColumns: afterColumns, newTariffUniqueIndex: newIndex,
      }, null, 2) + '\n');
    } finally { await verifyPool.end(); }
  } finally {
    if (poolOpen) await pool.end().catch(() => {});
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
