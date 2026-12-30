function createUsersRepository(pool) {
  return {
    async findByUsername(username) {
      const [rows] = await pool.execute(
        'SELECT id, username, password_hash, display_name, role, status FROM users WHERE username = ? LIMIT 1',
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

    async list() {
      const [rows] = await pool.execute(
        'SELECT id, username, display_name AS displayName, role, status, email FROM users ORDER BY display_name, id',
      );
      return rows.map((row) => ({ ...row, id: String(row.id) }));
    },

    async findById(id, executor = pool) {
      const [rows] = await executor.execute(
        'SELECT id, username, display_name AS displayName, role, status, email FROM users WHERE id = ? LIMIT 1', [id],
      );
      return rows[0] ? { ...rows[0], id: String(rows[0].id) } : null;
    },

    async insert(account) {
      const [result] = await pool.execute(
        'INSERT INTO users (username, password_hash, display_name, role, status, email) VALUES (?, ?, ?, ?, ?, ?)',
        [account.username, account.passwordHash, account.displayName, account.role, account.status, account.email],
      );
      return String(result.insertId);
    },

    async update(id, account) {
      if (account.passwordHash) {
        await pool.execute(
          'UPDATE users SET username = ?, display_name = ?, role = ?, status = ?, email = ?, password_hash = ? WHERE id = ?',
          [account.username, account.displayName, account.role, account.status, account.email, account.passwordHash, id],
        );
      } else {
        await pool.execute(
          'UPDATE users SET username = ?, display_name = ?, role = ?, status = ?, email = ? WHERE id = ?',
          [account.username, account.displayName, account.role, account.status, account.email, id],
        );
      }
    },

    async revokeResetTokens(userId) {
      await pool.execute(
        'UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL', [userId],
      );
    },

    async countActiveAdmins(excludingId = null) {
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND status = 'Aktif'
         ${excludingId === null ? '' : 'AND id <> ?'}`,
        excludingId === null ? [] : [excludingId],
      );
      return Number(rows[0].total);
    },

    async delete(id) {
      await pool.execute('DELETE FROM users WHERE id = ?', [id]);
    },

    async getSettings() {
      const [rows] = await pool.execute(
        'SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1', ['application_profile'],
      );
      if (!rows[0]) return null;
      const value = rows[0].setting_value;
      return typeof value === 'string' ? JSON.parse(value) : value;
    },

    async saveSettings(settings) {
      await pool.execute(
        `INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        ['application_profile', JSON.stringify(settings)],
      );
    },
  };
}

module.exports = { createUsersRepository };
