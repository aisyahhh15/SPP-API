const express = require('express');
const { createInvoicesRouter } = require('./invoices.routes');
const { createPaymentsRouter } = require('./payments.routes');

function createBillingRouter(pool, requireAuth) {
  const router = express.Router();
  router.use(['/invoices', '/payments'], requireAuth);
  router.use(createInvoicesRouter(pool));
  router.use(createPaymentsRouter(pool));
  return router;
}

module.exports = { createBillingRouter };
