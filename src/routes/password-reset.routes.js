const express = require('express');
const { createPasswordResetRepository } = require('../repositories/password-reset.repository');
const { createPasswordResetService } = require('../services/password-reset.service');
const { createPasswordResetController } = require('../controllers/password-reset.controller');
const { createFonnteProvider } = require('../services/fonnte-provider');

function createPasswordResetRouter(pool, fonnteConfig, otpConfig) {
  const router = express.Router();
  const service = createPasswordResetService(
    createPasswordResetRepository(pool),
    createFonnteProvider(fonnteConfig),
    otpConfig,
  );
  const controller = createPasswordResetController(service);
  router.post('/auth/password-reset/request', controller.requestOtp);
  router.post('/auth/password-reset/confirm', controller.confirmOtp);
  return router;
}

module.exports = { createPasswordResetRouter };
