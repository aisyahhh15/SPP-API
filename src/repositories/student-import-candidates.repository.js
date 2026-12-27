function createStudentImportCandidatesRepository(pool) {
  return {
    async count(filters = {}) {
      const condition = buildFilters(filters);
      const [rows] = await pool.execute(`SELECT COUNT(*) AS total FROM student_import_candidates ${condition.where}`, condition.values);
      return Number(rows[0].total);
    },

    async list(filters, limit, offset) {
      const condition = buildFilters(filters);
      const [rows] = await pool.execute(
        `SELECT id, source_sheet AS sourceSheet, source_row AS sourceRow,
                grade_level AS gradeLevel, student_name AS name, nis,
                parent_whatsapp AS parentWhatsapp, review_status AS reviewStatus,
                name_review_required AS nameReviewRequired, verified_at AS verifiedAt,
                student_id AS studentId
         FROM student_import_candidates
         ${condition.where}
         ORDER BY grade_level DESC, student_name ASC, id ASC
         LIMIT ? OFFSET ?`,
        [...condition.values, limit, offset],
      );
      return rows.map((row) => ({
        ...row,
        gradeLevel: Number(row.gradeLevel),
        nameReviewRequired: Boolean(row.nameReviewRequired),
      }));
    },

    async findById(connection, id, { lock = false } = {}) {
      const executor = connection || pool;
      const [rows] = await executor.execute(
        `SELECT id, student_name AS name, grade_level AS gradeLevel, nis,
                parent_whatsapp AS parentWhatsapp, review_status AS reviewStatus,
                name_review_required AS nameReviewRequired, verified_at AS verifiedAt,
                student_id AS studentId
         FROM student_import_candidates WHERE id = ? ${lock ? 'FOR UPDATE' : ''}`,
        [id],
      );
      if (!rows[0]) return null;
      return { ...rows[0], gradeLevel: Number(rows[0].gradeLevel), nameReviewRequired: Boolean(rows[0].nameReviewRequired) };
    },

    async studentNisExists(nis) {
      const [rows] = await pool.execute('SELECT id FROM students WHERE nis = ? LIMIT 1', [nis]);
      return Boolean(rows[0]);
    },

    async candidateNisExists(nis, exceptId) {
      const [rows] = await pool.execute(
        'SELECT id FROM student_import_candidates WHERE nis = ? AND id <> ? LIMIT 1', [nis, exceptId],
      );
      return Boolean(rows[0]);
    },

    async updateIdentity(connection, { id, nis, parentWhatsapp, reviewStatus, nameReviewRequired, verified }) {
      await connection.execute(
        `UPDATE student_import_candidates
         SET nis = ?, parent_whatsapp = ?, review_status = ?, name_review_required = ?,
             verified_at = IF(?, CURRENT_TIMESTAMP, NULL)
         WHERE id = ?`,
        [nis, parentWhatsapp, reviewStatus, nameReviewRequired, verified, id],
      );
    },

    async classExists(connection, classId) {
      const [rows] = await connection.execute('SELECT 1 FROM classes WHERE id = ? LIMIT 1', [classId]);
      return Boolean(rows[0]);
    },

    async insertOfficialStudent(connection, { id, nis, name, classId, parentWhatsapp }) {
      await connection.execute(
        `INSERT INTO students (id, nis, name, class_id, parent_whatsapp, status, payment_scheme)
         VALUES (?, ?, ?, ?, ?, 'Aktif', 'Reguler')`,
        [id, nis, name, classId, parentWhatsapp],
      );
    },

    async markConverted(connection, candidateId, studentId) {
      await connection.execute(
        'UPDATE student_import_candidates SET student_id = ? WHERE id = ?', [studentId, candidateId],
      );
    },
  };
}

function buildFilters(filters) {
  const clauses = [];
  const values = [];
  if (filters.search) {
    const escaped = filters.search.replace(/[!%_]/g, '!$&');
    clauses.push("student_name LIKE ? ESCAPE '!'");
    values.push(`%${escaped}%`);
  }
  if (filters.gradeLevel) {
    clauses.push('grade_level = ?');
    values.push(filters.gradeLevel);
  }
  if (filters.status) {
    clauses.push('review_status = ?');
    values.push(filters.status);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

module.exports = { createStudentImportCandidatesRepository };
