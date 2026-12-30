const { loadConfig } = require('../src/config/env');
const { createDatabasePool } = require('../src/config/database');

async function migrate() {
  const config = loadConfig();
  const pool = createDatabasePool(config.database);
  try {
    const [columns] = await pool.execute(
      "SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'id' LIMIT 1",
    );
    if (!columns[0]) throw new Error('users.id tidak ditemukan; migrasi dibatalkan');

    const idType = String(columns[0].COLUMN_TYPE).toLowerCase();
    if (!/^(tinyint|smallint|mediumint|int|bigint)( unsigned)?$/.test(idType)) {
      throw new Error('Tipe users.id tidak didukung; migrasi dibatalkan');
    }

    const [recoveryColumn] = await pool.execute(
      "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'recovery_whatsapp' LIMIT 1",
    );
    if (!recoveryColumn.length) {
      await pool.query('ALTER TABLE users ADD COLUMN recovery_whatsapp VARCHAR(30) NULL');
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS password_reset_otps (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id ${idType} NOT NULL,
        otp_hash CHAR(64) NOT NULL,
        expires_at DATETIME NOT NULL,
        attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
        consumed_at DATETIME NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_password_reset_user_created (user_id, created_at),
        INDEX idx_password_reset_expiry (expires_at),
        CONSTRAINT fk_password_reset_user
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    const recoveryUsername = process.env.RECOVERY_USERNAME?.trim();
    const recoveryWhatsapp = process.env.RECOVERY_WHATSAPP?.trim();
    const recoveryNewUsername = process.env.RECOVERY_NEW_USERNAME?.trim();
    if (Boolean(recoveryUsername) !== Boolean(recoveryWhatsapp)) {
      throw new Error('RECOVERY_USERNAME dan RECOVERY_WHATSAPP harus diisi bersama');
    }
    if (recoveryNewUsername && !recoveryUsername) {
      throw new Error('RECOVERY_NEW_USERNAME memerlukan RECOVERY_USERNAME');
    }
    if (recoveryUsername && recoveryWhatsapp) {
      if (!/^\+?[1-9]\d{8,14}$/.test(recoveryWhatsapp)) {
        throw new Error('RECOVERY_WHATSAPP tidak valid');
      }
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [users] = await connection.execute(
          "SELECT id, username FROM users WHERE username = ? AND status = 'Aktif' FOR UPDATE",
          [recoveryUsername],
        );
        if (users.length !== 1) {
          throw new Error('Akun pemulihan tidak ditemukan atau tidak unik; tidak ada data yang diubah');
        }
        const userId = users[0].id;
        if (recoveryNewUsername && recoveryNewUsername !== recoveryUsername) {
          const [targetUsers] = await connection.execute(
            'SELECT id FROM users WHERE username = ? LIMIT 1',
            [recoveryNewUsername],
          );
          if (targetUsers.length) {
            throw new Error('Username tujuan sudah digunakan; tidak ada data yang diubah');
          }
        }
        await connection.execute(
          'UPDATE users SET recovery_whatsapp = ?, username = ? WHERE id = ?',
          [recoveryWhatsapp, recoveryNewUsername || recoveryUsername, userId],
        );
        const [verified] = await connection.execute(
          'SELECT username, recovery_whatsapp FROM users WHERE id = ? LIMIT 1',
          [userId],
        );
        if (verified[0]?.recovery_whatsapp !== recoveryWhatsapp
          || verified[0]?.username !== (recoveryNewUsername || recoveryUsername)) {
          throw new Error('Verifikasi username atau nomor pemulihan gagal');
        }
        await connection.commit();
        process.stdout.write('Username dan nomor WhatsApp pemulihan berhasil diverifikasi.\n');
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    process.stdout.write('Migrasi pemulihan password WhatsApp selesai.\\n');
  } finally {
    await pool.end();
  }
}

migrate().catch((error) => {
  process.stderr.write(`Migrasi pemulihan password gagal: ${error.message}\\n`);
  process.exitCode = 1;
});
