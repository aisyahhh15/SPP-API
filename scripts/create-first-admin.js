const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');
const { hashPassword } = require('../src/utils/passwords');

function readHidden(prompt) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Run this command in an interactive terminal');
  return new Promise((resolve, reject) => {
    process.stdout.write(prompt);
    let value = '';
    const input = process.stdin;
    const previousRawMode = input.isRaw;
    input.setRawMode(true);
    input.resume();
    const finish = (error) => {
      input.off('data', onData);
      input.setRawMode(previousRawMode || false);
      process.stdout.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onData = (chunk) => {
      const text = chunk.toString('utf8');
      if (text === '\u0003') return finish(new Error('Cancelled'));
      if (text === '\r' || text === '\n') return finish();
      if (text === '\u007f' || text === '\b') { value = value.slice(0, -1); return; }
      if (text.length === 1 && text >= ' ' && value.length < 1024) value += text;
    };
    input.on('data', onData);
  });
}

async function main() {
  const username = String(process.argv[2] || '').trim();
  const displayName = String(process.argv[3] || '').trim();
  if (username.length < 3 || username.length > 80 || !displayName || displayName.length > 120) {
    throw new Error('Usage: node scripts/create-first-admin.js <username> <display-name>');
  }
  const password = await readHidden('Password admin (8+ characters): ');
  if (password.length < 8) throw new Error('Password must contain at least 8 characters');
  const config = loadConfig();
  if (config.database.database !== 'spp_db') throw new Error('Bootstrap is restricted to the spp_db database');
  const pool = createDatabasePool(config.database);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [lockRows] = await connection.execute("SELECT GET_LOCK('spp_first_admin_bootstrap', 10) AS acquired");
    if (Number(lockRows[0].acquired) !== 1) throw new Error('Could not acquire bootstrap lock');
    const [columnRows] = await connection.execute(
      `SELECT COUNT(*) AS total FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`,
    );
    if (Number(columnRows[0].total) !== 1) throw new Error('Apply the approved integration migration before creating the first admin');
    const [userRows] = await connection.execute('SELECT COUNT(*) AS total FROM users FOR UPDATE');
    if (Number(userRows[0].total) !== 0) throw new Error('Users already exist; bootstrap is only allowed on an empty users table');
    await connection.execute(
      'INSERT INTO users (username, password_hash, display_name, role, status) VALUES (?, ?, ?, ?, ?)',
      [username, await hashPassword(password), displayName, 'admin', 'Aktif'],
    );
    await connection.commit();
    process.stdout.write('First admin account created. Password was not displayed or saved to a file.\n');
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.execute("SELECT RELEASE_LOCK('spp_first_admin_bootstrap')").catch(() => {});
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
