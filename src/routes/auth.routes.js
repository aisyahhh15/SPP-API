const express = require('express');
const { createUsersRepository } = require('../repositories/users.repository');
const { createAuthService } = require('../services/auth.service');
const { createAuthController } = require('../controllers/auth.controller');
const { createAuthMiddleware } = require('../middleware/auth');

function createAuthRouter(authService) {
  const router = express.Router();
  const controller = createAuthController(authService);
  const requireAuth = createAuthMiddleware(authService);

  router.post('/auth/login', controller.login);
  router.get('/auth/me', requireAuth, controller.me);
  router.post('/auth/logout', requireAuth, controller.logout);
  return router;
}

function createAuthContext(pool, jwtConfig) {
  const authService = createAuthService(createUsersRepository(pool), jwtConfig);
  return { authService, router: createAuthRouter(authService) };
}

module.exports = { createAuthRouter, createAuthContext };
