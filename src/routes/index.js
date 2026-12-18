const express = require('express');
const { createHealthRouter } = require('./health.routes');
const { createAuthContext } = require('./auth.routes');
const { createAuthMiddleware } = require('../middleware/auth');
const { createDashboardRouter } = require('./dashboard.routes');
const { createMasterRouter } = require('./master.routes');
const { createBillingRouter } = require('./billing.routes');
const { createHistoryRouter } = require('./history.routes');
const { createWhatsAppRouter } = require('./whatsapp.routes');

function createApiRouter(pool, jwtConfig, fonnteConfig) {
  const router = express.Router();
  const { authService, router: authRouter } = createAuthContext(pool, jwtConfig);
  const requireAuth = createAuthMiddleware(authService);

  router.use(createHealthRouter(pool));
  router.use(authRouter);
  router.use(createDashboardRouter(pool, requireAuth));
  router.use(createMasterRouter(pool, requireAuth));
  router.use(createBillingRouter(pool, requireAuth));
  router.use(createHistoryRouter(pool, requireAuth));
  router.use(createWhatsAppRouter(pool, requireAuth, fonnteConfig));
  return router;
}

module.exports = { createApiRouter };
