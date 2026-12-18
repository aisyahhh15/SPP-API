const { currentPeriodJakarta, getMonthWindow } = require('../utils/dashboard-period');

function asSafeInteger(value, field) {
  const integer = typeof value === 'bigint' ? Number(value) : Number(value);
  if (!Number.isSafeInteger(integer)) {
    throw new Error(`Database returned an unsafe integer for ${field}`);
  }
  return integer;
}

function createDashboardService(repository) {
  return {
    async getDashboard(period) {
      const selectedPeriod = period ?? currentPeriodJakarta();
      const monthWindow = getMonthWindow(selectedPeriod.month, selectedPeriod.year);
      const [totalStudents, invoiceCounts, arrearsAmount, monthlyRows, recentRows] = await Promise.all([
        repository.getTotalStudents(),
        repository.getPeriodInvoiceCounts(selectedPeriod.month, selectedPeriod.year),
        repository.getSelectedSchoolYearArrears(selectedPeriod.month, selectedPeriod.year),
        repository.getMonthlyCollections(monthWindow.fromDate, monthWindow.toDate),
        repository.getRecentTransactions(5),
      ]);

      const monthlyAmounts = new Map(monthlyRows.map((row) => [
        `${Number(row.year)}-${Number(row.month)}`,
        asSafeInteger(row.amount, 'monthly collection'),
      ]));
      const monthlyCollections = monthWindow.periods.map(({ month, year }) => ({
        month,
        amount: monthlyAmounts.get(`${year}-${month}`) ?? 0,
      }));

      return {
        period: selectedPeriod,
        totalStudents: asSafeInteger(totalStudents, 'student count'),
        collectedAmount: monthlyCollections.at(-1).amount,
        paidInvoices: asSafeInteger(invoiceCounts.paidInvoices, 'paid invoice count'),
        unpaidInvoices: asSafeInteger(invoiceCounts.unpaidInvoices, 'unpaid invoice count'),
        arrearsAmount: asSafeInteger(arrearsAmount, 'arrears amount'),
        monthlyCollections,
        recentTransactions: recentRows.map((row) => ({
          id: row.id,
          date: typeof row.date === 'string' ? row.date : row.date.toISOString().slice(0, 10),
          studentNis: row.studentNis,
          studentName: row.studentName,
          month: Number(row.month),
          year: Number(row.year),
          amount: asSafeInteger(row.amount, 'transaction amount'),
          status: row.status,
        })),
      };
    },
  };
}

module.exports = { createDashboardService };
