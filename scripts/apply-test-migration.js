const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { loadConfig } = require('../src/config/env');

async function main() {
  const config = loadConfig();
  const target = process.argv[2];
  if (!target || !/^spp_db_restore_verify_[a-zA-Z0-9_]+$/.test(target) || target === config.database.database) {
    throw new Error('This script only applies migrations to an isolated spp_db_restore_verify_* schema');
  }
  const migration = path.resolve(process.argv[3] || path.join('database', 'migrations', '004_integration_fields.sql'));
  fs.accessSync(migration, fs.constants.R_OK);
  const child = spawn(process.env.MYSQL_CLIENT_PATH || 'C:\\xampp\\mysql\\bin\\mysql.exe', [
    `--host=${config.database.host}`, `--port=${config.database.port}`,
    `--user=${config.database.user}`, `--database=${target}`,
  ], { env: { ...process.env, MYSQL_PWD: config.database.password }, stdio: ['pipe', 'ignore', 'ignore'] });
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  await pipeline(fs.createReadStream(migration), child.stdin);
  const code = await exit;
  if (code !== 0) throw new Error(`Migration failed with exit code ${code}`);
  process.stdout.write(`Migration applied to isolated test schema ${target}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
