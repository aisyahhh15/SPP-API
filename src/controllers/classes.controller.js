const { successResponse } = require('../utils/responses');
const { validateId, parsePagination } = require('../utils/validation');
const { classInput } = require('../utils/master-input');

function createClassesController(service) {
  return {
    list: async (req, res) => {
      const result = await service.list(parsePagination(req.query));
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
      message: 'Kelas berhasil ditambahkan',
      data: await service.create(classInput(req.body)),
    }),

    update: async (req, res) => successResponse(res, {
      message: 'Kelas berhasil diperbarui',
      data: await service.update(
        validateId(req.params.id),
        classInput(req.body),
      ),
    }),

    delete: async (req, res) => {
      await service.delete(validateId(req.params.id));
      return res.status(204).end();
    },
  };
}

module.exports = { createClassesController };
