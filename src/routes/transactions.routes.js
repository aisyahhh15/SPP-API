const express = require('express');
const { createTransactionsRepository } = require('../repositories/transactions.repository');
const { createTransactionsService } = require('../services/transactions.service');
const { createTransactionsController } = require('../controllers/transactions.controller');

function createTransactionsRouter(pool) {
  const router = express.Router();
  const controller = createTransactionsController(
    createTransactionsService(createTransactionsRepository(pool), pool),
  );
  router.get('/transactions', controller.list);
  router.get('/transactions/:id', controller.receipt);
  return router;
}

module.exports = { createTransactionsRouter };
