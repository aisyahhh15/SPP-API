const express = require('express');
const { createTransactionsRepository } = require('../repositories/transactions.repository');
const { createTransactionsService } = require('../services/transactions.service');
const { createReportsController } = require('../controllers/reports.controller');

function createReportsRouter(pool) {
  const router = express.Router();
  const service = createTransactionsService(createTransactionsRepository(pool), pool);
  const controller = createReportsController(service);
  router.get('/reports/payments', controller.payments);
  return router;
}

module.exports = { createReportsRouter };
