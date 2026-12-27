const express = require('express');
const { createPaymentsRepository } = require('../repositories/payments.repository');
const { createPaymentsService } = require('../services/payments.service');
const { createPaymentsController } = require('../controllers/payments.controller');

function createPaymentsRouter(pool) {
  const router = express.Router();
  const controller = createPaymentsController(createPaymentsService(createPaymentsRepository(), pool));
  router.post('/payments/batch', controller.createBatch);
  router.post('/payments', controller.create);
  return router;
}

module.exports = { createPaymentsRouter };
