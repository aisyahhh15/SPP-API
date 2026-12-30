const express = require('express');
const { createApiRouter } = require('./routes');
const { notFound } = require('./middleware/not-found');
const { errorHandler } = require('./middleware/error-handler');

function createApp(pool, jwtConfig, fonnteConfig, passwordResetConfig) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1', createApiRouter(pool, jwtConfig, fonnteConfig, passwordResetConfig));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
