const express = require('express');
const { createApiRouter } = require('./routes');
const { notFound } = require('./middleware/not-found');
const { errorHandler } = require('./middleware/error-handler');

function createApp(pool, jwtConfig, fonnteConfig, allowedOrigins = [], passwordReset = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('Origin');
    res.vary('Origin');
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, Idempotency-Key');
    }
    if (req.method === 'OPTIONS') return res.status(origin && !allowedOrigins.includes(origin) ? 403 : 204).end();
    return next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1', createApiRouter(pool, jwtConfig, fonnteConfig, passwordReset));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
