const express = require('express');
const { createClassesRepository } = require('../repositories/classes.repository');
const { createClassesService } = require('../services/classes.service');
const { createClassesController } = require('../controllers/classes.controller');

function createClassesRouter(pool, requireAdmin) {
  const router = express.Router();
  const controller = createClassesController(createClassesService(createClassesRepository(pool)));
  router.get('/classes', controller.list);
  router.post('/classes', requireAdmin, controller.create);
  router.get('/classes/:id', controller.get);
  router.put('/classes/:id', requireAdmin, controller.update);
  router.delete('/classes/:id', requireAdmin, controller.delete);
  return router;
}

module.exports = { createClassesRouter };
