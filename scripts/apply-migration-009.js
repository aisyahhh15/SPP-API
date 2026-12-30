const fs = require('node:fs');
const path = require('node:path');
const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

// Errors meaning "this statement was already applied", so the script is safe to re-run.
const ALREADY_APPLIED = new Set(['ER_DUP_FIELDNAME', 'ER_DUP_KEYNAME']);

async function main() {
  const sql = fs.readFileSync(path.resolve(__dirname, '../database/migrations/009_password_reset.sql'), 'utf8');
  const statements = sql.replace(/^--.*$/gm, '').split(';').map((statement) => statement.trim()).filter(Boolean);
  const pool = createDatabasePool(loadConfig().database);
  try {
    const [before] = await pool.query('SELECT COUNT(*) AS total FROM users');
    for (const statement of statements) {
      try {
        await pool.query(statement);
      } catch (error) {
        if (!ALREADY_APPLIED.has(error.code)) throw error;
      }
    }
    const [after] = await pool.query('SELECT COUNT(*) AS total FROM users');
    process.stdout.write(`Migration 009 applied. users before=${before[0].total} after=${after[0].total}\n`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Migration 009 failed: ${error.message}\n`);
  process.exitCode = 1;
});
