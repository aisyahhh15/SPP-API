const express = require('express');
const { createStudentImportCandidatesRepository } = require('../repositories/student-import-candidates.repository');
const { createStudentImportCandidatesService } = require('../services/student-import-candidates.service');
const { createStudentImportCandidatesController } = require('../controllers/student-import-candidates.controller');

function createStudentImportCandidatesRouter(pool) {
  const router = express.Router();
  const controller = createStudentImportCandidatesController(
    createStudentImportCandidatesService(createStudentImportCandidatesRepository(pool), pool),
  );
  router.get('/student-import-candidates', controller.list);
  router.put('/student-import-candidates/:id', controller.update);
  router.post('/student-import-candidates/:id/convert', controller.convert);
  return router;
}

module.exports = { createStudentImportCandidatesRouter };
