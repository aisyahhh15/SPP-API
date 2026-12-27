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
        const tariffs = await repository.listActiveTariffs(connection, period.schoolYear);
        const students = await repository.listActiveStudents(connection);
        const existingIds = new Set(await repository.existingStudentIds(connection, period));
        const tariffByScheme = new Map(tariffs.map((tariff) => [tariff.scheme || 'Reguler', tariff]));
        let createdCount = 0;
        let skippedCount = 0;
        let missingTariff = 0;
        for (const student of students) {
          if (existingIds.has(student.id)) {
            skippedCount += 1;
            continue;
          }
          const tariff = tariffByScheme.get(student.paymentScheme || 'Reguler');
          if (!tariff) { missingTariff += 1; continue; }
          await repository.insertGenerated(connection, {
            id: createId('inv'),
            studentId: student.id,
            month: period.month,
            year: period.year,
            schoolYear: period.schoolYear,
            amount: toSafeInteger(tariff.amount, 'tariff amount'),
            status: 'unpaid',
          });
          createdCount += 1;
        }

        return {
          period,
          totalActiveStudents: students.length,
          createdCount,
          skippedCount,
          missingTariff,
        };
      });
    },

    async generateRapel({ studentId, periods }) {
      return inTransaction(pool, async (connection) => {
        const student = await repository.findStudentForUpdate(connection, studentId);
        if (!student) throw new HttpError(404, 'Siswa tidak ditemukan');
        if (student.status !== 'Aktif') throw new HttpError(400, 'Tagihan rapel hanya dapat dibuat untuk siswa aktif');
        const results = [];
        for (const { month, year } of periods) {
          const start = month >= 7 ? year : year - 1;
          const schoolYear = `${start}/${start + 1}`;
          const existing = await repository.findInvoiceForPeriod(connection, studentId, month, year, schoolYear);
          if (existing) { results.push({ month, year, status: 'alreadyExists' }); continue; }
          const tariffs = await repository.listActiveTariffs(connection, schoolYear);
          const tariff = tariffs.find((item) => item.scheme === (student.paymentScheme || 'Reguler'));
          if (!tariff) { results.push({ month, year, status: 'missingTariff' }); continue; }
          await repository.insertGenerated(connection, {
            id: createId('inv'), studentId, month, year, schoolYear,
            amount: toSafeInteger(tariff.amount, 'tariff amount'), status: 'unpaid',
          });
          results.push({ month, year, status: 'created' });
        }
        return { studentId, results };
      });
    },
  };
}

module.exports = { createInvoicesService };
