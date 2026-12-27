const { HttpError } = require('../utils/http-error');

function createAuthMiddleware(authService) {
  return async function requireAuth(req, _res, next) {
    const authorization = req.get('authorization');
    const match = typeof authorization === 'string'
      ? authorization.match(/^Bearer ([^\s]+)$/i)
      : null;
    if (!match) return next(new HttpError(401, 'Token Bearer diperlukan'));

    try {
      req.authUser = await authService.authenticate(match[1]);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

function createRoleMiddleware(...allowedRoles) {
  return function requireRole(req, _res, next) {
    if (!req.authUser || !allowedRoles.includes(req.authUser.role)) {
      return next(new HttpError(403, 'Role tidak memiliki izin untuk tindakan ini'));
    }
    return next();
  };
}

module.exports = { createAuthMiddleware, createRoleMiddleware };
