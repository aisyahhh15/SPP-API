const express = require('express');
const { createAccountsController } = require('../controllers/accounts.controller');
const { createAccountsService } = require('../services/accounts.service');
const { createUsersRepository } = require('../repositories/users.repository');

function createAccountsRouter(pool, requireAuth, requireAdmin) {
  const router = express.Router();
  const repository = createUsersRepository(pool);
  const controller = createAccountsController(createAccountsService(repository), repository);
  router.use(requireAuth, requireAdmin);
  router.get('/settings', controller.getSettings);
  router.put('/settings', controller.updateSettings);
  router.get('/users', controller.list);
  router.post('/users', controller.create);
  router.put('/users/:id', controller.update);
  router.delete('/users/:id', controller.delete);
  return router;
}

module.exports = { createAccountsRouter };
