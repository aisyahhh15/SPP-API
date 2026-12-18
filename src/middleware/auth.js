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

module.exports = { createAuthMiddleware };
