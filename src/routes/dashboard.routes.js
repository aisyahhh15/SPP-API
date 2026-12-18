const express = require('express');
const { createDashboardRepository } = require('../repositories/dashboard.repository');
const { createDashboardService } = require('../services/dashboard.service');
const { createDashboardController } = require('../controllers/dashboard.controller');

function createDashboardRouter(pool, requireAuth) {
  const router = express.Router();
  const controller = createDashboardController(
    createDashboardService(createDashboardRepository(pool)),
  );
  router.get('/dashboard', requireAuth, controller.getDashboard);
  return router;
}

module.exports = { createDashboardRouter };
