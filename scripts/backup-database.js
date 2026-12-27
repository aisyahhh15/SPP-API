const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

async function main() {
  const config = loadConfig();
  const pool = createDatabasePool(config.database);
  let eventScheduler;
  try {
    const [rows] = await pool.query('SELECT @@event_scheduler AS eventScheduler');
    eventScheduler = String(rows[0].eventScheduler).toUpperCase();
  } finally {
    await pool.end();
  }
  const destination = path.resolve(process.argv[2] || path.join('database', 'backups', `${config.database.database}-backup.sql`));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const args = [
    `--host=${config.database.host}`,
    `--port=${config.database.port}`,
    `--user=${config.database.user}`,
    '--single-transaction', '--routines', '--triggers',
    '--no-tablespaces', '--skip-add-drop-table', config.database.database,
  ];
  if (eventScheduler === 'ON') args.splice(args.length - 1, 0, '--events');
  const dumpExecutable = process.env.MYSQLDUMP_PATH || 'C:\\xampp\\mysql\\bin\\mysqldump.exe';
  const child = spawn(dumpExecutable, args, {
    env: { ...process.env, MYSQL_PWD: config.database.password },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  let completed = false;
  try {
    await pipeline(child.stdout, fs.createWriteStream(destination, { flags: 'wx' }));
    const exitCode = await exit;
    if (exitCode !== 0) throw new Error(`mysqldump exited with code ${exitCode}`);
    completed = true;
    const eventNote = eventScheduler === 'ON' ? 'scheduled events included' : 'scheduled events omitted because the server event scheduler is off';
    process.stdout.write(`Database backup created (${fs.statSync(destination).size} bytes; ${eventNote})\n`);
  } finally {
    if (!completed) fs.rmSync(destination, { force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
