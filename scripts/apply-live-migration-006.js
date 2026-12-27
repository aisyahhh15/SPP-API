const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

const MIGRATION_FILE = path.resolve('database/migrations/006_transaction_numbers.sql');

async function readSchema(pool, schema) {
  const [columns] = await pool.execute(
    `SELECT COLUMN_NAME, IS_NULLABLE, COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'transactions'`, [schema],
  );
  const [indexes] = await pool.execute(
    `SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columnsInIndex
     FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'transactions'
     GROUP BY INDEX_NAME, NON_UNIQUE`, [schema],
  );
  const [table] = await pool.execute(
    `SELECT COUNT(*) AS total FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'transaction_number_sequences' AND TABLE_TYPE = 'BASE TABLE'`, [schema],
  );
  return {
    columns: new Map(columns.map((row) => [row.COLUMN_NAME, row])),
    indexes,
    sequenceTable: Number(table[0].total) === 1,
  };
}

async function readTransactionSnapshot(pool) {
  const [rows] = await pool.query(
    `SELECT id, invoice_id AS invoiceId, student_id AS studentId, amount,
       DATE_FORMAT(transaction_date, '%Y-%m-%d') AS transactionDate, status, method
     FROM transactions ORDER BY id`,
  );
  return rows.map((row) => ({ ...row, amount: Number(row.amount) }));
}

async function readTransactionNumbers(pool) {
  const [rows] = await pool.query(
    `SELECT id, transaction_number AS transactionNumber,
       DATE_FORMAT(transaction_date, '%Y%m') AS transactionMonth
     FROM transactions ORDER BY transaction_date, created_at, id`,
  );
  const sequenceByMonth = new Map();
  return rows.map((row) => {
    const next = (sequenceByMonth.get(row.transactionMonth) || 0) + 1;
    sequenceByMonth.set(row.transactionMonth, next);
    return { ...row, expected: `TRX-${row.transactionMonth}-${String(next).padStart(3, '0')}` };
  });
}

async function readTableCounts(pool, schema) {
  const [tables] = await pool.execute(
    `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`, [schema],
  );
  const result = {};
  for (const { TABLE_NAME } of tables) {
    const [rows] = await pool.query(`SELECT COUNT(*) AS total FROM \`${schema}\`.\`${TABLE_NAME}\``);
    result[TABLE_NAME] = Number(rows[0].total);
  }
  return result;
}

async function executeMigration(config) {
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
  child.stdin.end(fs.readFileSync(MIGRATION_FILE));
  const code = await exit;
  if (code !== 0) throw new Error(`mysql migration failed (${code}): ${stderr.trim().slice(0, 1200)}`);
}

function hasUniqueNumberIndex(schema) {
  return schema.indexes.some((index) => index.INDEX_NAME === 'uq_transactions_transaction_number'
    && Number(index.NON_UNIQUE) === 0 && index.columnsInIndex === 'transaction_number');
}

async function verifyNumberData(pool) {
  const [invalid] = await pool.query(
    `SELECT COUNT(*) AS total FROM transactions
     WHERE transaction_number NOT REGEXP '^TRX-[0-9]{6}-[0-9]{3}$'`,
  );
  const [duplicates] = await pool.query(
    `SELECT COUNT(*) AS total FROM (
       SELECT transaction_number FROM transactions GROUP BY transaction_number HAVING COUNT(*) > 1
     ) AS duplicate_numbers`,
  );
  const numbers = await readTransactionNumbers(pool);
  const orderingMatches = numbers.every((row) => row.transactionNumber === row.expected);
  const [sequenceRows] = await pool.query(
    `SELECT transaction_month AS transactionMonth, last_number AS lastNumber
     FROM transaction_number_sequences ORDER BY transaction_month`,
  );
  const expectedSequences = [...new Map(numbers.map((row) => [row.transactionMonth,
    numbers.filter((item) => item.transactionMonth === row.transactionMonth).length])).entries()]
    .sort(([a], [b]) => a.localeCompare(b));
  const sequencesMatch = JSON.stringify(sequenceRows.map((row) => [row.transactionMonth, Number(row.lastNumber)]))
    === JSON.stringify(expectedSequences);
  return {
    invalidFormatCount: Number(invalid[0].total),
    duplicateNumberGroups: Number(duplicates[0].total),
    orderingMatches,
    sequencesMatch,
    numberCount: numbers.length,
    firstNumbers: numbers.slice(0, 5).map((row) => row.transactionNumber),
  };
}

async function main() {
  const config = loadConfig();
  if (config.database.database !== 'spp_db') throw new Error('Configured database is not spp_db; migration refused');
  fs.accessSync(MIGRATION_FILE, fs.constants.R_OK);
  const pool = createDatabasePool(config.database);
  try {
    const beforeSchema = await readSchema(pool, config.database.database);
    const hasNumberColumn = beforeSchema.columns.has('transaction_number');
    if (hasNumberColumn && beforeSchema.sequenceTable && hasUniqueNumberIndex(beforeSchema)) {
      const numberData = await verifyNumberData(pool);
      const valid = beforeSchema.columns.get('transaction_number').IS_NULLABLE === 'NO'
        && numberData.invalidFormatCount === 0 && numberData.duplicateNumberGroups === 0
        && numberData.orderingMatches && numberData.sequencesMatch;
      process.stdout.write(JSON.stringify({ alreadyApplied: true, sqlExecuted: false, valid, numberData }, null, 2) + '\n');
      if (!valid) process.exitCode = 1;
      return;
    }
    if (hasNumberColumn || beforeSchema.sequenceTable || beforeSchema.indexes.some((index) => index.INDEX_NAME === 'uq_transactions_transaction_number')) {
      throw new Error('Partial transaction-number migration state; no SQL was executed');
    }

    const beforeRows = await readTransactionSnapshot(pool);
    const beforeCounts = await readTableCounts(pool, config.database.database);
    const [oversizedMonths] = await pool.query(
      `SELECT DATE_FORMAT(transaction_date, '%Y%m') AS transactionMonth, COUNT(*) AS total
       FROM transactions GROUP BY DATE_FORMAT(transaction_date, '%Y%m') HAVING COUNT(*) > 999`,
    );
    if (oversizedMonths.length) throw new Error('A transaction month exceeds the 999-number format limit');

    try {
      await executeMigration(config);
    } catch (error) {
      const currentRows = await readTransactionSnapshot(pool).catch(() => null);
      if (currentRows && JSON.stringify(currentRows) === JSON.stringify(beforeRows)) {
        const currentSchema = await readSchema(pool, config.database.database);
        if (currentSchema.columns.has('transaction_number')) {
          await pool.query('ALTER TABLE transactions DROP COLUMN transaction_number');
        }
        if (currentSchema.sequenceTable) await pool.query('DROP TABLE transaction_number_sequences');
      }
      throw error;
    }

    const afterRows = await readTransactionSnapshot(pool);
    const afterCounts = await readTableCounts(pool, config.database.database);
    const afterSchema = await readSchema(pool, config.database.database);
    const numberData = await verifyNumberData(pool);
    const originalRowsUnchanged = JSON.stringify(beforeRows) === JSON.stringify(afterRows);
    const existingTableCountsUnchanged = Object.entries(beforeCounts)
      .every(([table, count]) => afterCounts[table] === count);
    const valid = afterSchema.columns.get('transaction_number')?.IS_NULLABLE === 'NO'
      && hasUniqueNumberIndex(afterSchema) && afterSchema.sequenceTable
      && originalRowsUnchanged && existingTableCountsUnchanged
      && numberData.invalidFormatCount === 0 && numberData.duplicateNumberGroups === 0
      && numberData.orderingMatches && numberData.sequencesMatch;
    if (!valid) {
      if (originalRowsUnchanged) {
        if (hasUniqueNumberIndex(afterSchema)) await pool.query('ALTER TABLE transactions DROP INDEX uq_transactions_transaction_number');
        if (afterSchema.columns.has('transaction_number')) await pool.query('ALTER TABLE transactions DROP COLUMN transaction_number');
        if (afterSchema.sequenceTable) await pool.query('DROP TABLE transaction_number_sequences');
        throw new Error(`Post-migration check failed; added schema was rolled back. ${JSON.stringify({ originalRowsUnchanged, existingTableCountsUnchanged, numberData })}`);
      }
      throw new Error(`Post-migration financial integrity failed; stop the application and restore the verified pre-migration backup. ${JSON.stringify({ originalRowsUnchanged, existingTableCountsUnchanged, numberData })}`);
    }
    process.stdout.write(JSON.stringify({
      migration: '006_transaction_numbers.sql', database: config.database.database,
      transactionNumberColumn: 'transaction_number VARCHAR(14) NOT NULL',
      uniqueIndex: 'uq_transactions_transaction_number',
      sequenceTable: 'transaction_number_sequences',
      originalTransactionFieldsUnchanged: originalRowsUnchanged,
      existingTableCountsUnchanged,
      newTableCounts: afterCounts.transaction_number_sequences,
      numberData,
    }, null, 2) + '\n');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.code || error.name}: ${error.message}\n`);
  process.exitCode = 1;
});
