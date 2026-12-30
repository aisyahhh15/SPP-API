const express = require('express');
const { createPasswordResetRepository } = require('../repositories/password-reset.repository');
const { createPasswordResetService } = require('../services/password-reset.service');
const { createPasswordResetController } = require('../controllers/password-reset.controller');
const { createRateLimiter } = require('../utils/rate-limit');
const { HttpError } = require('../utils/http-error');

const WINDOW_MS = 15 * 60 * 1000;

function limitByClient(limit) {
  const allow = createRateLimiter({ limit, windowMs: WINDOW_MS });
  return (req, _res, next) => {
    // Railway's edge sets X-Real-IP; req.ip alone would be the proxy's address.
    if (allow(req.get('x-real-ip') || req.ip)) return next();
    return next(new HttpError(429, 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'));
  };
}

function createPasswordResetRouter(pool, options) {
  const router = express.Router();
  const controller = createPasswordResetController(
    createPasswordResetService(createPasswordResetRepository(pool), options),
  );
  router.post('/auth/forgot-password', limitByClient(10), controller.forgot);
  router.post('/auth/reset-password', limitByClient(20), controller.reset);
  return router;
}

module.exports = { createPasswordResetRouter };
