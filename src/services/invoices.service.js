const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');
const { inTransaction } = require('../utils/db-transaction');

function toSafeInteger(value, field) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Database returned an unsafe integer for ${field}`);
  }
  return parsed;
}

function mapInvoice(row) {
  return {
    id: row.id,
    studentId: row.studentId,
    studentNis: row.studentNis,
    studentName: row.studentName,
    classId: row.classId,
    className: row.className,
    month: Number(row.month),
    year: Number(row.year),
    schoolYear: row.schoolYear,
    amount: toSafeInteger(row.amount, 'invoice amount'),
    paidAmount: toSafeInteger(row.paidAmount, 'invoice paid amount'),
    balance: toSafeInteger(row.balance, 'invoice balance'),
    status: row.status,
  };
}

function createInvoicesService(repository, pool) {
  return {
    async list(filters, { page, pageSize }) {
      const [total, rows] = await Promise.all([
        repository.count(filters),
        repository.list(filters, pageSize, (page - 1) * pageSize),
      ]);
      return {
        items: rows.map(mapInvoice),
        meta: { page, pageSize, total: toSafeInteger(total, 'invoice count') },
      };
    },

    async get(id) {
      const row = await repository.findById(id);
      if (!row) throw new HttpError(404, 'Tagihan tidak ditemukan');
      return mapInvoice(row);
    },

    async generatePeriod(period) {
      return inTransaction(pool, async (connection) => {
        const tariff = await repository.findActiveTariff(connection, period.schoolYear);
        if (!tariff) {
          throw new HttpError(400, 'Tarif aktif untuk tahun ajaran tersebut tidak ditemukan', {
            fieldErrors: { schoolYear: 'Tambahkan atau aktifkan tarif sebelum membuat tagihan' },
          });
        }
        const amount = toSafeInteger(tariff.amount, 'tariff amount');
        const studentIds = await repository.listActiveStudentIds(connection);

        for (const studentId of studentIds) {
          await repository.insertGenerated(connection, {
            id: createId('inv'),
            studentId,
            month: period.month,
            year: period.year,
            schoolYear: period.schoolYear,
            amount,
            status: 'unpaid',
          });
        }

        return {
          period,
          createdCount: studentIds.length,
          amount,
        };
      });
    },
  };
}

module.exports = { createInvoicesService };
