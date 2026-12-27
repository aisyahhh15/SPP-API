const { HttpError } = require('../utils/http-error');
const { inReadTransaction } = require('../utils/db-transaction');

function safeInteger(value, field) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Database returned an unsafe integer for ${field}`);
  }
  return parsed;
}

function transactionDate(value) {
  return typeof value === 'string' ? value : value.toISOString().slice(0, 10);
}

function mapTransaction(row) {
  return {
    id: row.id,
    transactionNumber: row.transactionNumber,
    invoiceId: row.invoiceId,
    studentId: row.studentId,
    date: transactionDate(row.date),
    studentNis: row.studentNis,
    studentName: row.studentName,
    classId: row.classId,
    className: row.className,
    month: Number(row.month),
    year: Number(row.year),
    schoolYear: row.schoolYear,
    amount: safeInteger(row.amount, 'transaction amount'),
    status: row.status,
    method: row.method || 'Tunai',
  };
}

function createTransactionsService(repository, pool) {
  return {
    async list(filters, { page, pageSize }) {
      return inReadTransaction(pool, async (connection) => {
        const total = await repository.count(filters, connection);
        const rows = await repository.list(filters, pageSize, (page - 1) * pageSize, connection);
        return {
          items: rows.map(mapTransaction),
          meta: { page, pageSize, total: safeInteger(total, 'transaction count') },
        };
      });
    },

    async getReceipt(id) {
      const row = await repository.findById(id);
      if (!row) throw new HttpError(404, 'Transaksi tidak ditemukan');
      return {
        ...mapTransaction(row),
        invoiceAmount: safeInteger(row.invoiceAmount, 'invoice amount'),
        invoicePaidAmount: safeInteger(row.invoicePaidAmount, 'invoice paid amount'),
        invoiceBalance: safeInteger(row.invoiceBalance, 'invoice balance'),
      };
    },

    async report(filters, { page, pageSize }) {
      return inReadTransaction(pool, async (connection) => {
        const summary = await repository.reportSummary(filters, connection);
        const rows = await repository.reportRows(
          filters,
          pageSize,
          (page - 1) * pageSize,
          connection,
        );
        return {
          summary: {
            transactionCount: safeInteger(summary.transactionCount, 'report transaction count'),
            totalAmount: safeInteger(summary.totalAmount, 'report total amount'),
          },
          items: rows.map(mapTransaction),
          meta: { page, pageSize, total: safeInteger(summary.transactionCount, 'report row count') },
        };
      });
    },
  };
}

module.exports = { createTransactionsService };
