const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

const backupFile = path.resolve(process.argv[2] || path.join('database', 'backups', 'spp_db-before-integration-20261225.sql'));
const testDatabase = process.argv[3] || 'spp_db_restore_verify_20261225';

async function restore(config) {
  const child = spawn(process.env.MYSQL_CLIENT_PATH || 'C:\\xampp\\mysql\\bin\\mysql.exe', [
    `--host=${config.database.host}`, `--port=${config.database.port}`,
    `--user=${config.database.user}`, `--database=${testDatabase}`,
  ], { env: { ...process.env, MYSQL_PWD: config.database.password }, stdio: ['pipe', 'ignore', 'ignore'] });
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  await pipeline(fs.createReadStream(backupFile), child.stdin);
  const code = await exit;
  if (code !== 0) throw new Error(`mysql restore exited with code ${code}`);
}

async function tableCounts(pool, schema) {
  const [tables] = await pool.execute(
    `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`, [schema],
  );
  const result = {};
  for (const { TABLE_NAME: table } of tables) {
    const [rows] = await pool.query(`SELECT COUNT(*) AS total FROM \`${schema}\`.\`${table}\``);
    result[table] = Number(rows[0].total);
  }
  return result;
}

async function main() {
  fs.accessSync(backupFile, fs.constants.R_OK);
  const digest = crypto.createHash('sha256').update(fs.readFileSync(backupFile)).digest('hex');
  const config = loadConfig();
  if (!/^spp_db_restore_verify_[a-zA-Z0-9_]+$/.test(testDatabase) || testDatabase === config.database.database) {
    throw new Error('Restore target must be an isolated spp_db_restore_verify_* schema');
  }
  const pool = createDatabasePool(config.database);
  try {
    const [existing] = await pool.execute('SELECT COUNT(*) AS total FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ?', [testDatabase]);
    if (Number(existing[0].total) !== 0) throw new Error(`Test schema already exists: ${testDatabase}`);
    const [accounts] = await pool.execute(
      `SELECT COUNT(*) AS total,
        SUM(CASE WHEN LOWER(CONCAT(username, ' ', display_name)) REGEXP 'admin|bendahara' THEN 1 ELSE 0 END) AS probableAdmin,
        SUM(CASE WHEN LOWER(CONCAT(username, ' ', display_name)) REGEXP '(^|[[:space:]])tu([[:space:]]|$)|tata usaha|petugas tu' THEN 1 ELSE 0 END) AS probableTu
       FROM users`,
    );
    await pool.query(`CREATE DATABASE \`${testDatabase}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await restore(config);
    const [source, restored] = await Promise.all([
      tableCounts(pool, config.database.database), tableCounts(pool, testDatabase),
    ]);
    const countsMatch = JSON.stringify(source) === JSON.stringify(restored);
    if (!countsMatch) throw new Error('Restore completed but source and restored table row counts differ');
    const total = Number(accounts[0].total || 0);
    const probableAdmin = Number(accounts[0].probableAdmin || 0);
    const probableTu = Number(accounts[0].probableTu || 0);
    process.stdout.write(JSON.stringify({
      backupReadable: true,
      backupBytes: fs.statSync(backupFile).size,
      backupSha256: digest,
      restoredTo: testDatabase,
      tableCount: Object.keys(source).length,
      rowCountsMatch: countsMatch,
      oldAccounts: total,
      probableAdminByNameOnly: probableAdmin,
      probableTuByNameOnly: probableTu,
      unresolvedRole: Math.max(0, total - probableAdmin - probableTu),
    }, null, 2) + '\n');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
