const express = require('express');
const { createStudentsRepository } = require('../repositories/students.repository');
const { createStudentsService } = require('../services/students.service');
const { createStudentsController } = require('../controllers/students.controller');

function createStudentsRouter(pool) {
  const router = express.Router();
  const controller = createStudentsController(createStudentsService(createStudentsRepository(pool)));
  router.get('/students', controller.list);
  router.post('/students', controller.create);
  router.get('/students/:id', controller.get);
  router.put('/students/:id', controller.update);
  router.delete('/students/:id', controller.delete);
  return router;
}

module.exports = { createStudentsRouter };
