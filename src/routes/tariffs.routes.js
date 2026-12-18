const express = require('express');
const { createTariffsRepository } = require('../repositories/tariffs.repository');
const { createTariffsService } = require('../services/tariffs.service');
const { createTariffsController } = require('../controllers/tariffs.controller');

function createTariffsRouter(pool) {
  const router = express.Router();
  const controller = createTariffsController(createTariffsService(createTariffsRepository(pool)));
  router.get('/tariffs', controller.list);
  router.post('/tariffs', controller.create);
  router.get('/tariffs/:id', controller.get);
  router.put('/tariffs/:id', controller.update);
  router.delete('/tariffs/:id', controller.delete);
  return router;
}

module.exports = { createTariffsRouter };
