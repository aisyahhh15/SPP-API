const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

async function main() {
  const config = loadConfig();
  const pool = createDatabasePool(config.database);
  try {
    const [columns] = await pool.execute(
      `SELECT COUNT(*) AS total FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND
       ((TABLE_NAME='users' AND COLUMN_NAME='role') OR (TABLE_NAME='students' AND COLUMN_NAME='payment_scheme') OR
        (TABLE_NAME='spp_tariffs' AND COLUMN_NAME='scheme') OR (TABLE_NAME='transactions' AND COLUMN_NAME='method'))`,
      ['spp_db_restore_verify_20261225'],
    );
    const [indexes] = await pool.execute(
      `SELECT INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
       FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'spp_tariffs'
       AND NON_UNIQUE = 0 GROUP BY INDEX_NAME`, ['spp_db_restore_verify_20261225'],
    );
    if (Number(columns[0].total) !== 0 || !indexes.some((item) => item.INDEX_NAME === 'uq_spp_tariffs_school_year' && item.cols === 'school_year')) {
      throw new Error('Rollback schema verification failed');
    }
    process.stdout.write('Rollback verified in isolated test schema: added columns removed and original tariff unique index restored.\n');
  } finally { await pool.end(); }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
