const express = require('express');
const { createClassesRouter } = require('./classes.routes');
const { createStudentsRouter } = require('./students.routes');
const { createTariffsRouter } = require('./tariffs.routes');

function createMasterRouter(pool, requireAuth) {
  const router = express.Router();
  router.use(['/classes', '/students', '/tariffs'], requireAuth);
  router.use(createClassesRouter(pool));
  router.use(createStudentsRouter(pool));
  router.use(createTariffsRouter(pool));
  return router;
}

module.exports = { createMasterRouter };
