const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

async function main() {
  process.env.DB_NAME = 'spp_db_restore_verify_20261225';
  const config = loadConfig();
  if (config.database.database === 'spp_db') throw new Error('Refusing to clean the primary database');
  const pool = createDatabasePool(config.database);
  try {
    const [result] = await pool.execute(
      'DELETE FROM invoices WHERE year = ? AND school_year = ?', [2098, '2098/2099'],
    );
    process.stdout.write(`Removed ${result.affectedRows} reserved smoke-test invoices from the isolated restore schema\n`);
  } finally { await pool.end(); }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
