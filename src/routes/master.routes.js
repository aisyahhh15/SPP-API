const express = require('express');
const { createClassesRouter } = require('./classes.routes');
const { createStudentsRouter } = require('./students.routes');
const { createTariffsRouter } = require('./tariffs.routes');
const { createStudentImportCandidatesRouter } = require('./student-import-candidates.routes');

function createMasterRouter(pool, requireAuth, requireAdmin) {
  const router = express.Router();
  router.use(['/classes', '/students', '/tariffs', '/student-import-candidates'], requireAuth);
  router.use(createClassesRouter(pool, requireAdmin));
  router.use(createStudentsRouter(pool));
  router.use(createTariffsRouter(pool, requireAdmin));
  router.use(createStudentImportCandidatesRouter(pool));
  return router;
}

module.exports = { createMasterRouter };
