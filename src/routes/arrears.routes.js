const express = require('express');
const { createArrearsRepository } = require('../repositories/arrears.repository');
const { createArrearsService } = require('../services/arrears.service');
const { createArrearsController } = require('../controllers/arrears.controller');

function createArrearsRouter(pool) {
  const router = express.Router();
  const controller = createArrearsController(
    createArrearsService(createArrearsRepository(pool), pool),
  );
  router.get('/arrears', controller.list);
  return router;
}

module.exports = { createArrearsRouter };
