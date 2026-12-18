const { HttpError } = require('../utils/http-error');
const { inReadTransaction } = require('../utils/db-transaction');

function safeInteger(value, field) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Database returned an unsafe integer for ${field}`);
  }
  return parsed;
}

function createArrearsService(repository, pool) {
  return {
    async list(filters, { page, pageSize }) {
      return inReadTransaction(pool, async (connection) => {
        const total = await repository.count(filters, connection);
        const rows = await repository.listStudents(
          filters,
          pageSize,
          (page - 1) * pageSize,
          connection,
        );
        const periods = await repository.listPeriods(
          filters,
          rows.map((row) => row.studentId),
          connection,
        );
        const periodsByStudent = new Map();
        for (const row of periods) {
          const items = periodsByStudent.get(row.studentId) ?? [];
          items.push({
            month: Number(row.month),
            year: Number(row.year),
            balance: safeInteger(row.balance, 'arrears period balance'),
          });
          periodsByStudent.set(row.studentId, items);
        }

        const items = rows.map((row) => {
          const studentPeriods = periodsByStudent.get(row.studentId) ?? [];
          const overdueMonths = safeInteger(row.overdueMonths, 'overdue months');
          const totalBalance = safeInteger(row.totalBalance, 'total arrears');
          const periodBalanceTotal = studentPeriods.reduce((sum, period) => sum + period.balance, 0);
          if (studentPeriods.length !== overdueMonths || periodBalanceTotal !== totalBalance) {
            throw new HttpError(500, 'Data tunggakan tidak konsisten');
          }

          return {
            studentId: row.studentId,
            name: row.name,
            className: row.className,
            periods: studentPeriods,
            overdueMonths,
            totalBalance,
          };
        });

        return {
          items,
          meta: { page, pageSize, total: safeInteger(total, 'arrears student count') },
        };
      });
    },
  };
}

module.exports = { createArrearsService };
