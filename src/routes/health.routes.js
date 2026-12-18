const express = require('express');
const { createHealthRepository } = require('../repositories/health.repository');
const { createHealthService } = require('../services/health.service');
const { createHealthController } = require('../controllers/health.controller');

function createHealthRouter(pool) {
  const router = express.Router();
  const controller = createHealthController(createHealthService(createHealthRepository(pool)));
  router.get('/health', controller.getHealth);
  return router;
}

module.exports = { createHealthRouter };
