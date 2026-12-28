const express = require('express');
const { createClassesRouter } = require('./classes.routes');
const { createStudentsRouter } = require('./students.routes');
const { createTariffsRouter } = require('./tariffs.routes');
const { createStudentImportCandidatesRouter } = require('./student-import-candidates.routes');

function createMasterRouter(pool, requireAuth, requireAdmin) {
  const router = express.Router();

  // All master-data endpoints require authentication.
  router.use(['/classes', '/students', '/tariffs', '/student-import-candidates'], requireAuth);

  // Class and tariff data are needed by read-only workflows for both roles.
  // Keep every mutation restricted to admin/Bendahara.
  router.post('/classes', requireAdmin);
  router.put('/classes/:id', requireAdmin);
  router.delete('/classes/:id', requireAdmin);
  router.post('/tariffs', requireAdmin);
  router.put('/tariffs/:id', requireAdmin);
  router.delete('/tariffs/:id', requireAdmin);

  router.use(createClassesRouter(pool));
  router.use(createStudentsRouter(pool));
  router.use(createTariffsRouter(pool));
  router.use(createStudentImportCandidatesRouter(pool));
  return router;
}

module.exports = { createMasterRouter };
