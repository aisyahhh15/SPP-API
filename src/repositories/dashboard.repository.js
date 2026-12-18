function createDashboardRepository(pool) {
  return {
    async getTotalStudents() {
      const [rows] = await pool.execute('SELECT COUNT(*) AS totalStudents FROM students');
      return rows[0].totalStudents;
    },

    async getPeriodInvoiceCounts(month, year) {
      const [rows] = await pool.execute(
        `SELECT
           COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) AS paidInvoices,
           COALESCE(SUM(CASE WHEN status <> ? THEN 1 ELSE 0 END), 0) AS unpaidInvoices
         FROM invoices WHERE month = ? AND year = ?`,
        ['paid', 'paid', month, year],
      );
      return rows[0];
    },

    async getSelectedSchoolYearArrears(month, year) {
      const [rows] = await pool.execute(
        `SELECT COALESCE(SUM(
           CASE WHEN COALESCE(p.paid_amount, 0) >= i.amount
                THEN 0 ELSE i.amount - COALESCE(p.paid_amount, 0) END
         ), 0) AS arrearsAmount
         FROM invoices AS i
         LEFT JOIN (
           SELECT invoice_id, SUM(amount) AS paid_amount
           FROM transactions WHERE status = ? GROUP BY invoice_id
         ) AS p ON p.invoice_id = i.id
         WHERE i.school_year IN (
           SELECT DISTINCT school_year FROM invoices WHERE month = ? AND year = ?
         )`,
        ['Berhasil', month, year],
      );
      return rows[0].arrearsAmount;
    },

    async getMonthlyCollections(fromDate, toDate) {
      const [rows] = await pool.execute(
        `SELECT MONTH(transaction_date) AS month, YEAR(transaction_date) AS year,
                COALESCE(SUM(amount), 0) AS amount
         FROM transactions
         WHERE status = ? AND transaction_date >= ? AND transaction_date < ?
         GROUP BY YEAR(transaction_date), MONTH(transaction_date)
         ORDER BY YEAR(transaction_date), MONTH(transaction_date)`,
        ['Berhasil', fromDate, toDate],
      );
      return rows;
    },

    async getRecentTransactions(limit) {
      const [rows] = await pool.execute(
        `SELECT t.id, t.transaction_date AS date, s.nis AS studentNis,
                s.name AS studentName, i.month, i.year, t.amount, t.status
         FROM transactions AS t
         INNER JOIN students AS s ON s.id = t.student_id
         INNER JOIN invoices AS i ON i.id = t.invoice_id
         WHERE t.status = ?
         ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC
         LIMIT ?`,
        ['Berhasil', limit],
      );
      return rows;
    },
  };
}

module.exports = { createDashboardRepository };
