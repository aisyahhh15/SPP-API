const { successResponse } = require('../utils/responses');
const { HttpError } = require('../utils/http-error');

function createAuthController(authService) {
  return {
    login: async (req, res) => {
      const { username, password } = req.body ?? {};
      if (typeof username !== 'string' || username.trim().length < 1 || username.length > 80
        || typeof password !== 'string' || password.length < 1 || password.length > 1024) {
        throw new HttpError(400, 'Validasi gagal', {
          fieldErrors: {
            ...((typeof username !== 'string' || username.trim().length < 1 || username.length > 80)
              ? { username: 'Username wajib diisi (maksimal 80 karakter)' } : {}),
            ...((typeof password !== 'string' || password.length < 1 || password.length > 1024)
              ? { password: 'Password wajib diisi (maksimal 1024 karakter)' } : {}),
          },
        });
      }

      const data = await authService.login(username.trim(), password);
      return successResponse(res, { message: 'Login berhasil', data });
    },

    me: async (req, res) => successResponse(res, { data: req.authUser }),

    logout: async (_req, res) => successResponse(res, { message: 'Logout berhasil', data: {} }),
  };
}

module.exports = { createAuthController };
