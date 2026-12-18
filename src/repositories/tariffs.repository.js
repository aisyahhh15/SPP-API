function createTariffsRepository(pool) {
  return {
    async count() {
      const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM spp_tariffs');
      return rows[0].total;
    },

    async list(limit, offset) {
      const [rows] = await pool.execute(
        `SELECT id, school_year AS schoolYear, amount, status
         FROM spp_tariffs
         ORDER BY school_year DESC, id ASC
         LIMIT ? OFFSET ?`,
        [limit, offset],
      );
      return rows;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        'SELECT id, school_year AS schoolYear, amount, status FROM spp_tariffs WHERE id = ?',
        [id],
      );
      return rows[0] ?? null;
    },

    async insert(tariff) {
      await pool.execute(
        'INSERT INTO spp_tariffs (id, school_year, amount, status) VALUES (?, ?, ?, ?)',
        [tariff.id, tariff.schoolYear, tariff.amount, tariff.status],
      );
    },

    async update(id, tariff) {
      const [result] = await pool.execute(
        'UPDATE spp_tariffs SET school_year = ?, amount = ?, status = ? WHERE id = ?',
        [tariff.schoolYear, tariff.amount, tariff.status, id],
      );
      return result.affectedRows;
    },

    async delete(id) {
      const [result] = await pool.execute('DELETE FROM spp_tariffs WHERE id = ?', [id]);
      return result.affectedRows;
    },
  };
}

module.exports = { createTariffsRepository };
