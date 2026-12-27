const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

const integrationColumns = [
  'users.role', 'students.payment_scheme', 'spp_tariffs.scheme', 'transactions.method',
];
const providerColumns = [
  'wa_messages.provider_request_id', 'wa_messages.provider_message_id',
  'wa_messages.provider_message_ids', 'wa_messages.provider_api_status',
  'wa_messages.provider_process', 'wa_messages.provider_detail', 'wa_messages.provider_reason',
  'wa_messages.provider_delivery_status', 'wa_messages.provider_delivery_state',
  'wa_messages.provider_state_id', 'wa_messages.status_updated_at',
];
const transactionNumberColumn = 'transactions.transaction_number';

async function schemaState(pool, schema) {
  const [columns] = await pool.execute(
    `SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, COLUMN_NAME`, [schema],
  );
  const [indexes] = await pool.execute(
    `SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE,
       GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columnsInIndex
     FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ?
     GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE ORDER BY TABLE_NAME, INDEX_NAME`, [schema],
  );
  const [tables] = await pool.execute(
    `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`, [schema],
  );
  const [numbers] = await pool.execute(
    `SELECT id, transaction_number AS transactionNumber,
       DATE_FORMAT(transaction_date, '%Y%m') AS transactionMonth
     FROM transactions ORDER BY transaction_date, created_at, id`,
  );
  const expectedByMonth = new Map();
  let orderingMatches = true;
  let invalidNumberCount = 0;
  const seenNumbers = new Set();
  for (const row of numbers) {
    const next = (expectedByMonth.get(row.transactionMonth) || 0) + 1;
    expectedByMonth.set(row.transactionMonth, next);
    const expectedNumber = `TRX-${row.transactionMonth}-${String(next).padStart(3, '0')}`;
    if (row.transactionNumber !== expectedNumber) orderingMatches = false;
    if (!/^TRX-\d{6}-\d{3}$/.test(row.transactionNumber || '') || seenNumbers.has(row.transactionNumber)) invalidNumberCount += 1;
    seenNumbers.add(row.transactionNumber);
  }
  const [sequenceRows] = await pool.execute(
    'SELECT transaction_month AS transactionMonth, last_number AS lastNumber FROM transaction_number_sequences ORDER BY transaction_month',
  );
  const expectedSequences = [...expectedByMonth.entries()].sort(([a], [b]) => a.localeCompare(b));
  const sequencesMatch = JSON.stringify(sequenceRows.map((row) => [row.transactionMonth, Number(row.lastNumber)]))
    === JSON.stringify(expectedSequences);
  const [numberColumn] = await pool.execute(
    `SELECT IS_NULLABLE, COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'transactions' AND COLUMN_NAME = 'transaction_number'`, [schema],
  );
  return {
    columns: new Set(columns.map((row) => `${row.TABLE_NAME}.${row.COLUMN_NAME}`)),
    indexes,
    tables: new Set(tables.map((row) => row.TABLE_NAME)),
    numberColumn: numberColumn[0] || null,
    transactionNumbers: { count: numbers.length, orderingMatches, invalidNumberCount, sequencesMatch },
  };
}

async function tableCounts(pool, schema) {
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

async function main() {
  const config = loadConfig();
  if (config.database.database !== 'spp_db') throw new Error('Configured database is not spp_db');
  const pool = createDatabasePool(config.database);
  try {
    const primary = await schemaState(pool, config.database.database);
    const requiredColumns = [...integrationColumns, ...providerColumns];
    const missingColumns = requiredColumns.filter((column) => !primary.columns.has(column));
    const tariffSchemeIndex = primary.indexes.some((index) => index.TABLE_NAME === 'spp_tariffs'
      && index.INDEX_NAME === 'uq_spp_tariffs_school_year_scheme'
      && Number(index.NON_UNIQUE) === 0 && index.columnsInIndex === 'school_year,scheme');
    const oldTariffIndexRemoved = !primary.indexes.some((index) => index.TABLE_NAME === 'spp_tariffs'
      && index.INDEX_NAME === 'uq_spp_tariffs_school_year');
    const providerMessageIndex = primary.indexes.some((index) => index.TABLE_NAME === 'wa_messages'
      && index.INDEX_NAME === 'idx_wa_messages_provider_message_id'
      && Number(index.NON_UNIQUE) === 1 && index.columnsInIndex === 'provider_message_id');
    const eventHashUnique = primary.indexes.some((index) => index.TABLE_NAME === 'wa_message_status_events'
      && index.INDEX_NAME === 'event_hash' && Number(index.NON_UNIQUE) === 0 && index.columnsInIndex === 'event_hash');
    const transactionNumberUnique = primary.indexes.some((index) => index.TABLE_NAME === 'transactions'
      && index.INDEX_NAME === 'uq_transactions_transaction_number'
      && Number(index.NON_UNIQUE) === 0 && index.columnsInIndex === 'transaction_number');
    const requiredEventColumns = [
      'wa_message_status_events.event_id', 'wa_message_status_events.event_hash',
      'wa_message_status_events.provider_message_id', 'wa_message_status_events.provider_state_id',
      'wa_message_status_events.provider_status', 'wa_message_status_events.provider_state',
      'wa_message_status_events.received_at',
    ];
    const missingEventColumns = requiredEventColumns.filter((column) => !primary.columns.has(column));
    const primaryCounts = await tableCounts(pool, config.database.database);
    const transactionNumberVerified = primary.numberColumn?.IS_NULLABLE === 'NO'
      && primary.numberColumn?.COLUMN_TYPE === 'varchar(14)'
      && primary.tables.has('transaction_number_sequences') && transactionNumberUnique
      && primary.transactionNumbers.orderingMatches
      && primary.transactionNumbers.invalidNumberCount === 0
      && primary.transactionNumbers.sequencesMatch;
    const verified = missingColumns.length === 0 && missingEventColumns.length === 0
      && tariffSchemeIndex && oldTariffIndexRemoved && providerMessageIndex && eventHashUnique
      && transactionNumberVerified;
    const result = {
      database: config.database.database,
      migration004: {
        columnsPresent: integrationColumns.length - requiredColumns.filter((column) => integrationColumns.includes(column) && missingColumns.includes(column)).length,
        requiredColumns: integrationColumns.length,
        tariffSchemeIndex,
        oldTariffIndexRemoved,
      },
      migration005: {
        providerColumnsPresent: providerColumns.length - missingColumns.filter((column) => providerColumns.includes(column)).length,
        requiredProviderColumns: providerColumns.length,
        providerMessageIndex,
        eventTablePresent: primary.tables.has('wa_message_status_events'),
        eventColumnsMissing: missingEventColumns,
        eventHashUnique,
      },
      migration006: {
        transactionNumberColumn: primary.numberColumn,
        sequenceTablePresent: primary.tables.has('transaction_number_sequences'),
        transactionNumberUnique,
        transactionNumbers: primary.transactionNumbers,
        verified: transactionNumberVerified,
      },
      primaryRowCounts: primaryCounts,
      verified,
    };
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (!verified) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.code || error.name}: ${error.message}\n`);
  process.exitCode = 1;
});
