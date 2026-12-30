function createUsersRepository(pool) {
  return {
    async findByUsername(username) {
      const [rows] = await pool.execute(
        'SELECT id, username, password_hash, display_name, status, role FROM users WHERE username = ? LIMIT 1',
        [username],
      );
      return rows[0] ?? null;
    },

    async findActiveById(id) {
      const [rows] = await pool.execute(
        'SELECT id, username, display_name, role FROM users WHERE id = ? AND status = ? LIMIT 1',
        [id, 'Aktif'],
      );
      return rows[0] ?? null;
    },
  };
}

module.exports = { createUsersRepository };
