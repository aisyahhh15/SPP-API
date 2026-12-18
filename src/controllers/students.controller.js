const { successResponse } = require('../utils/responses');
const { validateId, parsePagination } = require('../utils/validation');
const { studentInput, studentFilters } = require('../utils/master-input');

function createStudentsController(service) {
  return {
    list: async (req, res) => {
      const filters = studentFilters(req.query);
      const result = await service.list(filters, parsePagination(req.query));
      return successResponse(res, {
        data: { items: result.items },
        meta: result.meta,
      });
    },

    get: async (req, res) => successResponse(res, {
      data: await service.get(validateId(req.params.id)),
    }),

    create: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Siswa berhasil ditambahkan',
      data: await service.create(studentInput(req.body)),
    }),

    update: async (req, res) => successResponse(res, {
      message: 'Data siswa berhasil diperbarui',
      data: await service.update(validateId(req.params.id), studentInput(req.body)),
    }),

    delete: async (req, res) => {
      await service.delete(validateId(req.params.id));
      return res.status(204).end();
    },
  };
}

module.exports = { createStudentsController };
