const SUCCESSFUL_PAYMENT_STATUS = 'Berhasil';

function buildFilters(filters) {
  const clauses = [];
  const values = [];
  if (filters.month !== undefined) {
    clauses.push('i.month = ?');
    values.push(filters.month);
  }
  if (filters.year !== undefined) {
    clauses.push('i.year = ?');
    values.push(filters.year);
  }
  if (filters.schoolYear !== undefined) {
    clauses.push('i.school_year = ?');
    values.push(filters.schoolYear);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

const invoiceSelect = `
  SELECT i.id, i.student_id AS studentId, s.nis AS studentNis, s.name AS studentName,
         s.class_id AS classId, c.name AS className, i.month, i.year,
         i.school_year AS schoolYear, i.amount,
         COALESCE(p.paid_amount, 0) AS paidAmount,
         CASE WHEN COALESCE(p.paid_amount, 0) >= i.amount
              THEN 0 ELSE i.amount - COALESCE(p.paid_amount, 0) END AS balance,
         i.status
  FROM invoices AS i
  INNER JOIN students AS s ON s.id = i.student_id
  INNER JOIN classes AS c ON c.id = s.class_id
  LEFT JOIN (
    SELECT invoice_id, SUM(amount) AS paid_amount
    FROM transactions WHERE status = ? GROUP BY invoice_id
  ) AS p ON p.invoice_id = i.id`;

function createInvoicesRepository(pool) {
  return {
    async count(filters) {
      const condition = buildFilters(filters);
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS total FROM invoices AS i ${condition.where}`,
        condition.values,
      );
      return rows[0].total;
    },

    async list(filters, limit, offset) {
      const condition = buildFilters(filters);
      const [rows] = await pool.execute(
        `${invoiceSelect} ${condition.where}
         ORDER BY i.year DESC, i.month DESC, s.name ASC, i.id ASC
         LIMIT ? OFFSET ?`,
        [SUCCESSFUL_PAYMENT_STATUS, ...condition.values, limit, offset],
      );
      return rows;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `${invoiceSelect} WHERE i.id = ? LIMIT 1`,
        [SUCCESSFUL_PAYMENT_STATUS, id],
      );
      return rows[0] ?? null;
    },

    async listActiveTariffs(connection, schoolYear) {
      const [rows] = await connection.execute(
        `SELECT scheme, amount FROM spp_tariffs
         WHERE school_year = ? AND status = ?
         ORDER BY scheme FOR UPDATE`,
        [schoolYear, 'Aktif'],
      );
      return rows;
    },

    async listActiveStudents(connection) {
      const [rows] = await connection.execute(
        'SELECT id, payment_scheme AS paymentScheme FROM students WHERE status = ? ORDER BY id FOR UPDATE',
        ['Aktif'],
      );
      return rows;
    },

    async existingStudentIds(connection, { month, year, schoolYear }) {
      const [rows] = await connection.execute(
        'SELECT student_id AS studentId FROM invoices WHERE month = ? AND year = ? AND school_year = ? FOR UPDATE',
        [month, year, schoolYear],
      );
      return rows.map((row) => row.studentId);
    },

    async findStudentForUpdate(connection, studentId) {
      const [rows] = await connection.execute(
        'SELECT id, payment_scheme AS paymentScheme, status FROM students WHERE id = ? FOR UPDATE', [studentId],
      );
      return rows[0] ?? null;
    },

    async findInvoiceForPeriod(connection, studentId, month, year, schoolYear) {
      const [rows] = await connection.execute(
        'SELECT id FROM invoices WHERE student_id = ? AND month = ? AND year = ? AND school_year = ? LIMIT 1',
        [studentId, month, year, schoolYear],
      );
      return rows[0] ?? null;
    },

    async insertGenerated(connection, invoice) {
      await connection.execute(
        `INSERT INTO invoices
           (id, student_id, month, year, school_year, amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [invoice.id, invoice.studentId, invoice.month, invoice.year,
          invoice.schoolYear, invoice.amount, invoice.status],
      );
    },
  };
}

module.exports = { createInvoicesRepository };
