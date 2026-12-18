function createClassesRepository(pool) {
  return {
    async count() {
      const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM classes');
      return rows[0].total;
    },

    async list(limit, offset) {
      const [rows] = await pool.execute(
        `SELECT c.id, c.name, c.homeroom_teacher AS homeroomTeacher,
                COUNT(s.id) AS studentCount
         FROM classes AS c
         LEFT JOIN students AS s ON s.class_id = c.id
         GROUP BY c.id, c.name, c.homeroom_teacher
         ORDER BY c.name ASC, c.id ASC
         LIMIT ? OFFSET ?`,
        [limit, offset],
      );
      return rows;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `SELECT c.id, c.name, c.homeroom_teacher AS homeroomTeacher,
                COUNT(s.id) AS studentCount
         FROM classes AS c
         LEFT JOIN students AS s ON s.class_id = c.id
         WHERE c.id = ?
         GROUP BY c.id, c.name, c.homeroom_teacher`,
        [id],
      );
      return rows[0] ?? null;
    },

    async insert({ id, name, homeroomTeacher }) {
      await pool.execute(
        'INSERT INTO classes (id, name, homeroom_teacher) VALUES (?, ?, ?)',
        [id, name, homeroomTeacher],
      );
    },

    async update(id, { name, homeroomTeacher }) {
      const [result] = await pool.execute(
        'UPDATE classes SET name = ?, homeroom_teacher = ? WHERE id = ?',
        [name, homeroomTeacher, id],
      );
      return result.affectedRows;
    },

    async delete(id) {
      const [result] = await pool.execute('DELETE FROM classes WHERE id = ?', [id]);
      return result.affectedRows;
    },
  };
}

module.exports = { createClassesRepository };
