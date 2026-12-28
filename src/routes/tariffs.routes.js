const express = require('express');
const { createTariffsRepository } = require('../repositories/tariffs.repository');
const { createTariffsService } = require('../services/tariffs.service');
const { createTariffsController } = require('../controllers/tariffs.controller');

function createTariffsRouter(pool, requireAdmin) {
  const router = express.Router();
  const controller = createTariffsController(createTariffsService(createTariffsRepository(pool)));
  router.get('/tariffs', controller.list);
  router.post('/tariffs', requireAdmin, controller.create);
  router.get('/tariffs/:id', controller.get);
  router.put('/tariffs/:id', requireAdmin, controller.update);
  router.delete('/tariffs/:id', requireAdmin, controller.delete);
  return router;
}

module.exports = { createTariffsRouter };
