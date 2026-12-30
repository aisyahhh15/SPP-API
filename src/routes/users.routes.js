const express = require('express');
const { HttpError } = require('../utils/http-error');
const { successResponse } = require('../utils/responses');

function createUsersRouter(pool, requireAuth) {
  const router = express.Router();
  router.patch('/users/:id/recovery-whatsapp', requireAuth, async (req, res) => {
    if (req.authUser.role !== 'admin') {
      throw new HttpError(403, 'Hanya Admin yang dapat mengubah nomor WhatsApp pemulihan');
    }
    const userId = Number(req.params.id);
    const { recoveryWhatsapp } = req.body ?? {};
    if (!Number.isSafeInteger(userId) || userId < 1
      || typeof recoveryWhatsapp !== 'string'
      || !/^\+?[1-9]\d{8,14}$/.test(recoveryWhatsapp.trim())) {
      throw new HttpError(400, 'ID pengguna atau nomor WhatsApp tidak valid');
    }
    const [result] = await pool.execute(
      'UPDATE users SET recovery_whatsapp = ? WHERE id = ?',
      [recoveryWhatsapp.trim(), userId],
    );
    if (!result.affectedRows) throw new HttpError(404, 'Pengguna tidak ditemukan');
    return successResponse(res, { message: 'Nomor WhatsApp pemulihan berhasil diperbarui', data: {} });
  });
  return router;
}

module.exports = { createUsersRouter };
