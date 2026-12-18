const { successResponse } = require('../utils/responses');
const { validateId, parsePagination } = require('../utils/validation');
const { tariffInput } = require('../utils/master-input');

function createTariffsController(service) {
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
      message: 'Tarif berhasil ditambahkan',
      data: await service.create(tariffInput(req.body)),
    }),

    update: async (req, res) => successResponse(res, {
      message: 'Tarif berhasil diperbarui. Nominal tagihan historis tetap.',
      data: await service.update(validateId(req.params.id), tariffInput(req.body)),
    }),

    delete: async (req, res) => {
      await service.delete(validateId(req.params.id));
      return res.status(204).end();
    },
  };
}

module.exports = { createTariffsController };
