function balanceCte(filters) {
  const clauses = [
    'i.school_year = ?',
    '(i.year < ? OR (i.year = ? AND i.month <= ?))',
  ];
  const values = [
    'Berhasil',
    filters.schoolYear,
    filters.year,
    filters.year,
    filters.month,
  ];
  if (filters.classId) {
    clauses.push('s.class_id = ?');
    values.push(filters.classId);
  }

  return {
    sql: `WITH invoice_balances AS (
      SELECT i.student_id AS studentId, s.nis, s.name, s.class_id AS classId,
             c.name AS className, i.month, i.year,
             CASE WHEN COALESCE(p.paid_amount, 0) >= i.amount
                  THEN 0 ELSE i.amount - COALESCE(p.paid_amount, 0) END AS balance
      FROM invoices AS i
      INNER JOIN students AS s ON s.id = i.student_id
      INNER JOIN classes AS c ON c.id = s.class_id
      LEFT JOIN (
        SELECT invoice_id, SUM(amount) AS paid_amount
        FROM transactions WHERE status = ? GROUP BY invoice_id
      ) AS p ON p.invoice_id = i.id
      WHERE ${clauses.join(' AND ')}
    )`,
    values,
  };
}

function createArrearsRepository(pool) {
  return {
    async count(filters, executor = pool) {
      const cte = balanceCte(filters);
      const [rows] = await executor.execute(
        `${cte.sql}
         SELECT COUNT(*) AS total
         FROM (
           SELECT studentId FROM invoice_balances
           WHERE balance > 0 GROUP BY studentId
         ) AS outstanding_students`,
        cte.values,
      );
      return rows[0].total;
    },

    async listStudents(filters, limit, offset, executor = pool) {
      const cte = balanceCte(filters);
      const [rows] = await executor.execute(
        `${cte.sql}
         SELECT studentId, nis, name, classId, className,
                COUNT(*) AS overdueMonths, SUM(balance) AS totalBalance
         FROM invoice_balances
         WHERE balance > 0
         GROUP BY studentId, nis, name, classId, className
         ORDER BY totalBalance DESC, name ASC, studentId ASC
         LIMIT ? OFFSET ?`,
        [...cte.values, limit, offset],
      );
      return rows;
    },

    async listPeriods(filters, studentIds, executor = pool) {
      if (studentIds.length === 0) return [];
      const cte = balanceCte(filters);
      const placeholders = studentIds.map(() => '?').join(', ');
      const [rows] = await executor.execute(
        `${cte.sql}
         SELECT studentId, month, year, balance
         FROM invoice_balances
         WHERE balance > 0 AND studentId IN (${placeholders})
         ORDER BY studentId ASC, year DESC, month DESC`,
        [...cte.values, ...studentIds],
      );
      return rows;
    },
  };
}

module.exports = { createArrearsRepository };
