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
    if (Boolean(recoveryUsername) !== Boolean(recoveryWhatsapp)) {
      throw new Error('RECOVERY_USERNAME dan RECOVERY_WHATSAPP harus diisi bersama');
    }
    if (recoveryUsername && recoveryWhatsapp) {
      if (!/^\+?[1-9]\d{8,14}$/.test(recoveryWhatsapp)) {
        throw new Error('RECOVERY_WHATSAPP tidak valid');
      }
      const [users] = await pool.execute(
        "SELECT id FROM users WHERE username = ? AND status = 'Aktif'",
        [recoveryUsername],
      );
      if (users.length !== 1) {
        throw new Error('Akun pemulihan tidak ditemukan atau tidak unik; tidak ada nomor yang diubah');
      }
      await pool.execute('UPDATE users SET recovery_whatsapp = ? WHERE id = ?',
        [recoveryWhatsapp, users[0].id],
      );
      const [verified] = await pool.execute(
        'SELECT recovery_whatsapp FROM users WHERE id = ? LIMIT 1',
        [users[0].id],
      );
      if (verified[0]?.recovery_whatsapp !== recoveryWhatsapp) {
        throw new Error('Verifikasi nomor pemulihan gagal');
      }
      process.stdout.write('Nomor pemulihan akun berhasil diverifikasi.\\n');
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
