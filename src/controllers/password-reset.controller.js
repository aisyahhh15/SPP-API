const { successResponse } = require('../utils/responses');
const { fail, readObject } = require('../utils/validation');
const { normalizeEmail } = require('../utils/email');

function createPasswordResetController(service) {
  return {
    forgot: async (req, res) => {
      const body = readObject(req.body, ['email'], ['email']);
      const email = normalizeEmail(body.email);
      if (!email) fail({ email: 'Format email tidak valid' });
      service.requestReset(email);
      return successResponse(res, {
        message: 'Jika email terdaftar, tautan reset kata sandi telah dikirim. Periksa kotak masuk dan folder spam.',
      });
    },

    reset: async (req, res) => {
      const { token, password } = readObject(req.body, ['token', 'password'], ['token', 'password']);
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail({ token: 'Tautan reset tidak valid' });
      // Same length rule as account management.
      if (typeof password !== 'string' || password.length < 8 || password.length > 1024) {
        fail({ password: 'Password harus terdiri dari 8–1024 karakter' });
      }
      await service.resetPassword(token, password);
      return successResponse(res, { message: 'Kata sandi berhasil diubah. Silakan masuk.' });
    },
  };
}

module.exports = { createPasswordResetController };
