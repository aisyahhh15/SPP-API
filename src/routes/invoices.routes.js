const express = require('express');
const { createInvoicesRepository } = require('../repositories/invoices.repository');
const { createInvoicesService } = require('../services/invoices.service');
const { createInvoicesController } = require('../controllers/invoices.controller');

function createInvoicesRouter(pool) {
  const router = express.Router();
  const controller = createInvoicesController(createInvoicesService(createInvoicesRepository(pool), pool));
  router.get('/invoices', controller.list);
  router.post('/invoices', controller.generate);
  router.post('/invoices/rapel', controller.generateRapel);
  router.get('/invoices/:id', controller.get);
  return router;
}

module.exports = { createInvoicesRouter };
