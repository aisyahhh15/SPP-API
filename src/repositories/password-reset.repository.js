const { inTransaction } = require('../utils/db-transaction');

const TOKEN_TTL_MINUTES = 15;
const MAX_REQUESTS_PER_WINDOW = 3;
const MIN_SECONDS_BETWEEN_REQUESTS = 60;

function createPasswordResetRepository(pool) {
  return {
    // Stores a new token for an active admin with this email. Returns the user, or null
    // when there is no such account or it has asked too often.
    async issueToken(email, tokenHash) {
      return inTransaction(pool, async (connection) => {
        // The row lock serializes concurrent requests so the limits below cannot be raced.
        const [users] = await connection.execute(
          `SELECT id, email, display_name AS displayName FROM users
           WHERE email = ? AND role = 'admin' AND status = 'Aktif' LIMIT 1 FOR UPDATE`,
          [email],
        );
        const user = users[0];
        if (!user) return null;

        const [recent] = await connection.execute(
          `SELECT COUNT(*) AS total,
                  SUM(created_at > UTC_TIMESTAMP() - INTERVAL ${MIN_SECONDS_BETWEEN_REQUESTS} SECOND) AS justNow
           FROM password_reset_tokens
           WHERE user_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL ${TOKEN_TTL_MINUTES} MINUTE`,
          [user.id],
        );
        if (Number(recent[0].total) >= MAX_REQUESTS_PER_WINDOW || Number(recent[0].justNow) > 0) return null;

        // Only the newest link works.
        await connection.execute(
          'UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL',
          [user.id],
        );
        await connection.execute(
          `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at)
           VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ${TOKEN_TTL_MINUTES} MINUTE, UTC_TIMESTAMP())`,
          [user.id, tokenHash],
        );
        return user;
      });
    },

    // Spends the token and sets the password in one transaction. Returns false if the
    // token is unknown, used, expired, or its account is no longer an active admin.
    async consumeToken(tokenHash, passwordHash) {
      return inTransaction(pool, async (connection) => {
        const [rows] = await connection.execute(
          `SELECT t.user_id AS userId FROM password_reset_tokens t
           JOIN users u ON u.id = t.user_id
           WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > UTC_TIMESTAMP()
             AND u.role = 'admin' AND u.status = 'Aktif'
           FOR UPDATE`,
          [tokenHash],
        );
        if (!rows[0]) return false;
        await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, rows[0].userId]);
        await connection.execute(
          'UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL',
          [rows[0].userId],
        );
        return true;
      });
    },
  };
}

module.exports = { createPasswordResetRepository, TOKEN_TTL_MINUTES };
