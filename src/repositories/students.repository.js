function buildFilters(filters) {
  const clauses = [];
  const values = [];
  if (filters.search) {
    const escaped = filters.search.replace(/[!%_]/g, '!$&');
    const pattern = `%${escaped}%`;
    clauses.push("(s.name LIKE ? ESCAPE '!' OR s.nis LIKE ? ESCAPE '!')");
    values.push(pattern, pattern);
  }
  if (filters.classId) {
    clauses.push('s.class_id = ?');
    values.push(filters.classId);
  }
  if (filters.status) {
    clauses.push('s.status = ?');
    values.push(filters.status);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

function createStudentsRepository(pool) {
  return {
    async list(filters, limit, offset) {
      const condition = buildFilters(filters);
      const [rows] = await pool.execute(
        `SELECT s.id, s.nis, s.name, s.class_id AS classId, s.payment_scheme AS paymentScheme,
                c.name AS className, s.parent_whatsapp AS parentWhatsapp, s.status
         FROM students AS s
         INNER JOIN classes AS c ON c.id = s.class_id
         ${condition.where}
         ORDER BY s.name ASC, s.id ASC
         LIMIT ? OFFSET ?`,
        [...condition.values, limit, offset],
      );
      return rows;
    },

    async count(filters) {
      const condition = buildFilters(filters);
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS total FROM students AS s ${condition.where}`,
        condition.values,
      );
      return rows[0].total;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `SELECT s.id, s.nis, s.name, s.class_id AS classId, s.payment_scheme AS paymentScheme,
                c.name AS className, s.parent_whatsapp AS parentWhatsapp, s.status
         FROM students AS s
         INNER JOIN classes AS c ON c.id = s.class_id
         WHERE s.id = ?`,
        [id],
      );
      return rows[0] ?? null;
    },

    async classExists(classId) {
      const [rows] = await pool.execute('SELECT 1 FROM classes WHERE id = ? LIMIT 1', [classId]);
      return rows.length > 0;
    },

    async insert(student) {
      await pool.execute(
        `INSERT INTO students (id, nis, name, class_id, parent_whatsapp, status, payment_scheme)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [student.id, student.nis, student.name, student.classId, student.parentWhatsapp, student.status, student.paymentScheme],
      );
    },

    async update(id, student) {
      const [result] = await pool.execute(
        `UPDATE students
         SET nis = ?, name = ?, class_id = ?, parent_whatsapp = ?, status = ?, payment_scheme = ?
         WHERE id = ?`,
        [student.nis, student.name, student.classId, student.parentWhatsapp, student.status, student.paymentScheme, id],
      );
      return result.affectedRows;
    },

    async hasReferences(id) {
      const [rows] = await pool.execute(
        `SELECT (
           EXISTS (SELECT 1 FROM invoices WHERE student_id = ?)
           OR EXISTS (SELECT 1 FROM wa_messages WHERE student_id = ?)
         ) AS hasReferences`,
        [id, id],
      );
      return Boolean(rows[0].hasReferences);
    },

    async delete(id) {
      const [result] = await pool.execute('DELETE FROM students WHERE id = ?', [id]);
      return result.affectedRows;
    },
  };
}

module.exports = { createStudentsRepository };
