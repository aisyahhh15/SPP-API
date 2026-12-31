const express = require('express');
const { hashPassword } = require('../utils/passwords');
const { HttpError } = require('../utils/http-error');
const { successResponse } = require('../utils/responses');

function createUsersRouter(pool, requireAuth) {
  const router = express.Router();
  const requireAdmin = (req, _res, next) => {
    if (req.authUser?.role !== 'admin') return next(new HttpError(403, 'Hanya Bendahara yang dapat mengelola akun pengguna'));
    return next();
  };

  router.use('/users', requireAuth, requireAdmin);

  router.get('/users', async (_req, res) => {
    const [rows] = await pool.execute(
      'SELECT id, username, display_name, role, status FROM users ORDER BY role ASC, display_name ASC, id ASC',
    );
    return successResponse(res, {
      data: { items: rows.map((row) => ({ ...row, id: Number(row.id) })) },
      meta: { total: rows.length },
    });
  });

  router.post('/users', async (req, res) => {
    const { username, password, displayName, role } = req.body ?? {};
    if (typeof username !== 'string' || username.trim().length < 3 || username.trim().length > 80
      || typeof displayName !== 'string' || !displayName.trim() || displayName.trim().length > 120
      || typeof password !== 'string' || password.length < 8 || password.length > 1024
      || role !== 'tu') {
      throw new HttpError(400, 'Data akun Tata Usaha tidak valid. Periksa nama, username, dan kata sandi minimal 8 karakter.');
    }
    const passwordHash = await hashPassword(password);
    const [result] = await pool.execute(
      "INSERT INTO users (username, password_hash, display_name, role, status) VALUES (?, ?, ?, 'tu', 'Aktif')",
      [username.trim(), passwordHash, displayName.trim()],
    );
    const [rows] = await pool.execute(
      'SELECT id, username, display_name, role, status FROM users WHERE id = ? LIMIT 1',
      [result.insertId],
    );
    return successResponse(res, { status: 201, message: 'Akun Tata Usaha berhasil dibuat', data: { ...rows[0], id: Number(rows[0].id) } });
  });

  router.put('/users/:id', async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isSafeInteger(userId) || userId < 1) throw new HttpError(400, 'ID pengguna tidak valid');
    const { username, displayName, password } = req.body ?? {};
    if (typeof username !== 'string' || username.trim().length < 3 || username.trim().length > 80
      || typeof displayName !== 'string' || !displayName.trim() || displayName.trim().length > 120
      || (password !== undefined && (typeof password !== 'string' || password.length < 8 || password.length > 1024))) {
      throw new HttpError(400, 'Data akun tidak valid. Periksa nama, username, dan kata sandi minimal 8 karakter.');
    }
    const [targets] = await pool.execute('SELECT id, role FROM users WHERE id = ? LIMIT 1', [userId]);
    const target = targets[0];
    if (!target) throw new HttpError(404, 'Pengguna tidak ditemukan');
    if (target.role === 'admin' && userId !== Number(req.authUser.id)) {
      throw new HttpError(403, 'Akun Bendahara lain tidak dapat diubah');
    }
    if (target.role !== 'admin' && target.role !== 'tu') throw new HttpError(403, 'Peran akun tidak dapat diubah');
    const passwordHash = password ? await hashPassword(password) : null;
    if (passwordHash) {
      await pool.execute('UPDATE users SET username = ?, display_name = ?, password_hash = ? WHERE id = ?', [username.trim(), displayName.trim(), passwordHash, userId]);
    } else {
      await pool.execute('UPDATE users SET username = ?, display_name = ? WHERE id = ?', [username.trim(), displayName.trim(), userId]);
    }
    const [rows] = await pool.execute('SELECT id, username, display_name, role, status FROM users WHERE id = ? LIMIT 1', [userId]);
    return successResponse(res, { message: 'Akun berhasil diperbarui', data: { ...rows[0], id: Number(rows[0].id) } });
  });

  router.delete('/users/:id', async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isSafeInteger(userId) || userId < 1) throw new HttpError(400, 'ID pengguna tidak valid');
    if (userId === Number(req.authUser.id)) throw new HttpError(400, 'Akun yang sedang digunakan tidak dapat dihapus');
    const [result] = await pool.execute("UPDATE users SET status = 'Nonaktif' WHERE id = ? AND role = 'tu' AND status = 'Aktif'", [userId]);
    if (!result.affectedRows) throw new HttpError(404, 'Akun Tata Usaha tidak ditemukan');
    return successResponse(res, { message: 'Akun Tata Usaha berhasil dinonaktifkan', data: {} });
  });

  router.patch('/users/:id/recovery-whatsapp', requireAuth, async (req, res) => {
    if (req.authUser.role !== 'admin') throw new HttpError(403, 'Hanya Bendahara yang dapat mengubah nomor WhatsApp pemulihan');
    const userId = Number(req.params.id);
    const { recoveryWhatsapp } = req.body ?? {};
    if (!Number.isSafeInteger(userId) || userId < 1
      || typeof recoveryWhatsapp !== 'string'
      || !/^\\+?[1-9]\\d{8,14}$/.test(recoveryWhatsapp.trim())) {
      throw new HttpError(400, 'ID pengguna atau nomor WhatsApp tidak valid');
    }
    const [result] = await pool.execute('UPDATE users SET recovery_whatsapp = ? WHERE id = ?', [recoveryWhatsapp.trim(), userId]);
    if (!result.affectedRows) throw new HttpError(404, 'Pengguna tidak ditemukan');
    return successResponse(res, { message: 'Nomor WhatsApp pemulihan berhasil diperbarui', data: {} });
  });

  return router;
}

module.exports = { createUsersRouter };
