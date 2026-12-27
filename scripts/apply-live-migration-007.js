const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

const migrationFile = path.resolve('database/migrations/007_student_name_candidates.sql');

async function readCoreSnapshot(pool) {
  const result = {};
  for (const [name, sql] of [
    ['students', 'SELECT id, nis, name, class_id, parent_whatsapp, status, payment_scheme FROM students ORDER BY id'],
    ['invoices', 'SELECT id, student_id, month, year, school_year, amount, status FROM invoices ORDER BY id'],
    ['transactions', `SELECT id, transaction_number, invoice_id, student_id, amount,
      DATE_FORMAT(transaction_date, '%Y-%m-%d') AS transaction_date, status, method
      FROM transactions ORDER BY id`],
  ]) {
    const [rows] = await pool.query(sql);
    result[name] = {
      count: rows.length,
      sumAmount: name === 'students' ? undefined : rows.reduce((sum, row) => sum + Number(row.amount), 0),
      sha256: crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    };
  }
  return result;
}

async function applyMigration(config) {
  const child = spawn(process.env.MYSQL_CLIENT_PATH || 'C:\\xampp\\mysql\\bin\\mysql.exe', [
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
  await pipeline(fs.createReadStream(migrationFile), child.stdin);
  const code = await exit;
  if (code !== 0) throw new Error(`Migration 007 failed (${code}): ${stderr.trim().slice(0, 1200)}`);
}

async function main() {
  fs.accessSync(migrationFile, fs.constants.R_OK);
  const config = loadConfig();
  if (config.database.database !== 'spp_db') {
    throw new Error('Migration 007 live script is restricted to the approved spp_db database');
  }
  const pool = createDatabasePool(config.database);
  try {
    const [existing] = await pool.execute(
      `SELECT COUNT(*) AS total FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_import_candidates' AND TABLE_TYPE = 'BASE TABLE'`,
    );
    if (Number(existing[0].total) !== 0) throw new Error('Migration 007 target table already exists; refusing to run twice');
    const before = await readCoreSnapshot(pool);

    await applyMigration(config);

    const [summaryRows] = await pool.query(
      `SELECT COUNT(*) AS total,
              SUM(grade_level = 12) AS grade12,
              SUM(grade_level = 11) AS grade11,
              SUM(grade_level = 10) AS grade10,
              SUM(nis IS NULL) AS nisNull,
              SUM(parent_whatsapp IS NULL) AS whatsappNull,
              SUM(review_status = 'Perlu tinjauan nama') AS nameReview
       FROM student_import_candidates`,
    );
    const summary = Object.fromEntries(Object.entries(summaryRows[0]).map(([key, value]) => [key, Number(value)]));
    const after = await readCoreSnapshot(pool);
    const validCandidateSet = summary.total === 87 && summary.grade12 === 35 && summary.grade11 === 27
      && summary.grade10 === 25 && summary.nisNull === 87 && summary.whatsappNull === 87 && summary.nameReview === 1;
    const coreDataUnchanged = JSON.stringify(before) === JSON.stringify(after);
    if (!validCandidateSet || !coreDataUnchanged) {
      throw new Error(`Post-migration verification failed: ${JSON.stringify({ summary, coreDataUnchanged })}`);
    }
    process.stdout.write(JSON.stringify({ migration: '007', appliedOnce: true, summary, coreDataUnchanged, core: after }, null, 2) + '\n');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
