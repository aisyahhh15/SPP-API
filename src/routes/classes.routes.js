const express = require('express');
const { createClassesRepository } = require('../repositories/classes.repository');
const { createClassesService } = require('../services/classes.service');
const { createClassesController } = require('../controllers/classes.controller');

function createClassesRouter(pool) {
  const router = express.Router();
  const controller = createClassesController(createClassesService(createClassesRepository(pool)));
  router.get('/classes', controller.list);
  router.post('/classes', controller.create);
  router.get('/classes/:id', controller.get);
  router.put('/classes/:id', controller.update);
  router.delete('/classes/:id', controller.delete);
  return router;
}

module.exports = { createClassesRouter };
