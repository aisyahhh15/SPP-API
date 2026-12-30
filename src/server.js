const { loadConfig } = require('./config/env');
const { createDatabasePool } = require('./config/database');
const { createApp } = require('./app');
const { createMailer } = require('./services/mailer');

async function start() {
  const config = loadConfig();
  const pool = createDatabasePool(config.database);
  const app = createApp(pool, config.jwt, config.fonnte, config.corsOrigins, {
    mailer: createMailer(config.mail),
    appUrl: config.appPublicUrl,
  });
  const server = app.listen(config.port, '0.0.0.0', () => {
    process.stdout.write(`SPP API listening on port ${config.port}\n`);
  });

  let isClosing = false;
  const shutdown = (signal) => {
    if (isClosing) return;
    isClosing = true;
    process.stdout.write(`Received ${signal}; shutting down\n`);
    const forceCloseTimer = setTimeout(() => {
      process.stderr.write('Graceful shutdown timed out\n');
      process.exit(1);
    }, 10000);
    forceCloseTimer.unref();

    server.close(async (error) => {
      try {
        await pool.end();
        if (error) throw error;
        clearTimeout(forceCloseTimer);
        process.exitCode = 0;
      } catch (_shutdownError) {
        process.stderr.write('Shutdown could not close resources cleanly\n');
        process.exitCode = 1;
      }
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
