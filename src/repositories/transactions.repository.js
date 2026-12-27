function buildTransactionFilters(filters, { successfulOnly = false } = {}) {
  const clauses = [];
  const values = [];
  if (successfulOnly) {
    clauses.push('t.status = ?');
    values.push('Berhasil');
  }
  if (filters.from) {
    clauses.push('t.transaction_date >= ?');
    values.push(filters.from);
  }
  if (filters.to) {
    clauses.push('t.transaction_date <= ?');
    values.push(filters.to);
  }
  if (filters.classId) {
    clauses.push('s.class_id = ?');
    values.push(filters.classId);
  }
  if (filters.studentId) {
    clauses.push('t.student_id = ?');
    values.push(filters.studentId);
  }
  if (filters.status) {
    clauses.push('t.status = ?');
    values.push(filters.status);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

const transactionSelect = `
  SELECT t.id, t.transaction_number AS transactionNumber,
         t.invoice_id AS invoiceId, t.student_id AS studentId,
         t.amount, t.transaction_date AS date, t.status, t.method,
         s.nis AS studentNis, s.name AS studentName,
         s.class_id AS classId, c.name AS className,
         i.month, i.year, i.school_year AS schoolYear
  FROM transactions AS t
  INNER JOIN students AS s ON s.id = t.student_id
  INNER JOIN classes AS c ON c.id = s.class_id
  INNER JOIN invoices AS i ON i.id = t.invoice_id`;

function createTransactionsRepository(pool) {
  return {
    async count(filters, executor = pool) {
      const condition = buildTransactionFilters(filters);
      const [rows] = await executor.execute(
        `SELECT COUNT(*) AS total
         FROM transactions AS t
         INNER JOIN students AS s ON s.id = t.student_id
         ${condition.where}`,
        condition.values,
      );
      return rows[0].total;
    },

    async list(filters, limit, offset, executor = pool) {
      const condition = buildTransactionFilters(filters);
      const [rows] = await executor.execute(
        `${transactionSelect} ${condition.where}
         ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC
         LIMIT ? OFFSET ?`,
        [...condition.values, limit, offset],
      );
      return rows;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `SELECT t.id, t.transaction_number AS transactionNumber,
                t.invoice_id AS invoiceId, t.student_id AS studentId,
                t.amount, t.transaction_date AS date, t.status, t.method,
                s.nis AS studentNis, s.name AS studentName,
                s.class_id AS classId, c.name AS className,
                i.month, i.year, i.school_year AS schoolYear,
                i.amount AS invoiceAmount, COALESCE(p.paid_amount, 0) AS invoicePaidAmount,
                CASE WHEN COALESCE(p.paid_amount, 0) >= i.amount
                     THEN 0 ELSE i.amount - COALESCE(p.paid_amount, 0) END AS invoiceBalance
         FROM transactions AS t
         INNER JOIN students AS s ON s.id = t.student_id
         INNER JOIN classes AS c ON c.id = s.class_id
         INNER JOIN invoices AS i ON i.id = t.invoice_id
         LEFT JOIN (
           SELECT invoice_id, SUM(amount) AS paid_amount
           FROM transactions WHERE status = ? GROUP BY invoice_id
         ) AS p ON p.invoice_id = i.id
         WHERE t.id = ? LIMIT 1`,
        ['Berhasil', id],
      );
      return rows[0] ?? null;
    },

    async reportSummary(filters, executor = pool) {
      const condition = buildTransactionFilters(filters, { successfulOnly: true });
      const [rows] = await executor.execute(
        `SELECT COUNT(*) AS transactionCount, COALESCE(SUM(t.amount), 0) AS totalAmount
         FROM transactions AS t
         INNER JOIN students AS s ON s.id = t.student_id
         ${condition.where}`,
        condition.values,
      );
      return rows[0];
    },

    async reportRows(filters, limit, offset, executor = pool) {
      const condition = buildTransactionFilters(filters, { successfulOnly: true });
      const [rows] = await executor.execute(
        `${transactionSelect} ${condition.where}
         ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC
         LIMIT ? OFFSET ?`,
        [...condition.values, limit, offset],
      );
      return rows;
    },
  };
}

module.exports = { createTransactionsRepository };
