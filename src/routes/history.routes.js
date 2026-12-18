const express = require('express');
const { createTransactionsRouter } = require('./transactions.routes');
const { createArrearsRouter } = require('./arrears.routes');
const { createReportsRouter } = require('./reports.routes');

function createHistoryRouter(pool, requireAuth) {
  const router = express.Router();
  router.use(['/transactions', '/arrears', '/reports'], requireAuth);
  router.use(createTransactionsRouter(pool));
  router.use(createArrearsRouter(pool));
  router.use(createReportsRouter(pool));
  return router;
}

module.exports = { createHistoryRouter };
