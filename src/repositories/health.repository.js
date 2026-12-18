function createHealthRepository(pool) {
  return {
    async checkDatabase() {
      await pool.query('SELECT 1');
    },
  };
}

module.exports = { createHealthRepository };
