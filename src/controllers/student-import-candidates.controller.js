const { successResponse } = require('../utils/responses');
const { validateId } = require('../utils/validation');
const { candidateFilters, candidateIdentityInput, candidateConvertInput, parsePagination } = require('../utils/student-import-candidate-input');

function createStudentImportCandidatesController(service) {
  return {
    list: async (req, res) => {
      const result = await service.list(candidateFilters(req.query), parsePagination(req.query));
      return successResponse(res, { data: { items: result.items }, meta: result.meta });
    },
    update: async (req, res) => successResponse(res, {
      message: 'Data calon siswa berhasil diperbarui',
      data: await service.update(validateId(req.params.id), candidateIdentityInput(req.body)),
    }),
    convert: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Calon siswa berhasil dikonversi tanpa membuat tagihan atau transaksi',
      data: await service.convert(validateId(req.params.id), candidateConvertInput(req.body)),
    }),
  };
}

module.exports = { createStudentImportCandidatesController };
