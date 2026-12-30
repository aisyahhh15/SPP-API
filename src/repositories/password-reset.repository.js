const { timingSafeEqual } = require('node:crypto');

function hashesMatch(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== 64 || right.length !== 64) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

function createPasswordResetRepository(pool) {
  return {
    async findRecoveryAccount(username) {
      const [rows] = await pool.execute(
        "SELECT id, username, display_name, recovery_whatsapp, status FROM users WHERE username = ? AND status = 'Aktif' LIMIT 1",
        [username],
      );
      return rows[0] ?? null;
    },

    async countRecentRequests(userId, windowMinutes) {
      const [rows] = await pool.execute(
        'SELECT COUNT(*) AS total FROM password_reset_otps WHERE user_id = ? AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)',
        [userId, windowMinutes],
      );
      return Number(rows[0]?.total ?? 0);
    },

    async createOtp(userId, otpHash, ttlMinutes) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        await connection.execute(
          'UPDATE password_reset_otps SET consumed_at = UTC_TIMESTAMP() WHERE user_id = ? AND consumed_at IS NULL',
          [userId],
        );
        await connection.execute(
          'INSERT INTO password_reset_otps (user_id, otp_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))',
          [userId, otpHash, ttlMinutes],
        );
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },

    async invalidateLatestOtp(userId) {
      await pool.execute(
        'UPDATE password_reset_otps SET consumed_at = UTC_TIMESTAMP() WHERE user_id = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1',
        [userId],
      );
    },

    async verifyAndConsume({ userId, otpHash, newPasswordHash, hashPassword }) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
          'SELECT id, otp_hash, attempts FROM password_reset_otps WHERE user_id = ? AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1 FOR UPDATE',
          [userId],
        );
        const otp = rows[0];
        if (!otp || Number(otp.attempts) >= 5) {
          await connection.commit();
          return false;
        }

        if (!hashesMatch(otp.otp_hash, otpHash)) {
          await connection.execute(
            'UPDATE password_reset_otps SET attempts = attempts + 1, consumed_at = IF(attempts + 1 >= 5, UTC_TIMESTAMP(), consumed_at) WHERE id = ?',
            [otp.id],
          );
          await connection.commit();
          return false;
        }

        await connection.execute(
          'UPDATE users SET password_hash = ? WHERE id = ?',
          [newPasswordHash, userId],
        );
        await connection.execute(
          'UPDATE password_reset_otps SET consumed_at = UTC_TIMESTAMP() WHERE id = ?',
          [otp.id],
        );
        await connection.commit();
        return true;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },
  };
}

module.exports = { createPasswordResetRepository };
