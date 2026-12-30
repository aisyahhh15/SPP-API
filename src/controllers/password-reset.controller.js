const { successResponse } = require('../utils/responses');
const { HttpError } = require('../utils/http-error');

function createPasswordResetController(service) {
  return {
    requestOtp: async (req, res) => {
      const { username } = req.body ?? {};
      if (typeof username !== 'string' || username.trim().length < 1 || username.length > 80) {
        throw new HttpError(400, 'Username wajib diisi (maksimal 80 karakter)');
      }
      try {
        await service.requestOtp(username.trim());
      } catch (error) {
        if (error.status) throw error;
        // Do not reveal whether an account exists or whether Fonnte accepted the message.
      }
      return successResponse(res, {
        message: 'Jika akun tersedia dan nomor pemulihan terdaftar, kode OTP akan dikirim melalui WhatsApp.',
        data: {},
      });
    },

    confirmOtp: async (req, res) => {
      const { username, otp, newPassword } = req.body ?? {};
      const fieldErrors = {};
      if (typeof username !== 'string' || username.trim().length < 1 || username.length > 80) {
        fieldErrors.username = 'Username wajib diisi';
      }
      if (typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
        fieldErrors.otp = 'OTP harus terdiri dari 6 digit';
      }
      if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 1024) {
        fieldErrors.newPassword = 'Password baru minimal 8 karakter';
      }
      if (Object.keys(fieldErrors).length) throw new HttpError(400, 'Validasi gagal', { fieldErrors });
      await service.confirmOtp({ username: username.trim(), otp, newPassword });
      return successResponse(res, { message: 'Password berhasil diperbarui', data: {} });
    },
  };
}

module.exports = { createPasswordResetController };
