const express = require('express');
const { createHealthRouter } = require('./health.routes');
const { createAuthContext } = require('./auth.routes');
const { createAuthMiddleware, createRoleMiddleware } = require('../middleware/auth');
const { createDashboardRouter } = require('./dashboard.routes');
const { createMasterRouter } = require('./master.routes');
const { createBillingRouter } = require('./billing.routes');
const { createHistoryRouter } = require('./history.routes');
const { createWhatsAppRouter } = require('./whatsapp.routes');
const { createAccountsRouter } = require('./accounts.routes');
const { createPasswordResetRouter } = require('./password-reset.routes');

function createApiRouter(pool, jwtConfig, fonnteConfig, passwordReset) {
  const router = express.Router();
  const { authService, router: authRouter } = createAuthContext(pool, jwtConfig);
  const requireAuth = createAuthMiddleware(authService);
  const requireAdmin = createRoleMiddleware('admin');

  router.use(createHealthRouter(pool));
  router.use(authRouter);
  router.use(createPasswordResetRouter(pool, passwordReset));
  router.use(createDashboardRouter(pool, requireAuth));
  router.use(createMasterRouter(pool, requireAuth, requireAdmin));
  router.use(createBillingRouter(pool, requireAuth));
  router.use(createHistoryRouter(pool, requireAuth));
  router.use(createWhatsAppRouter(pool, requireAuth, requireAdmin, fonnteConfig));
  router.use(createAccountsRouter(pool, requireAuth, requireAdmin));
  return router;
}

module.exports = { createApiRouter };
