const { successResponse } = require('../utils/responses');
const { validatePeriod, validateRapel, parseInvoiceListQuery, validateInvoiceId } = require('../utils/invoice-input');

function createInvoicesController(service) {
  return {
    list: async (req, res) => {
      const { filters, pagination } = parseInvoiceListQuery(req.query);
      const result = await service.list(filters, pagination);
      return successResponse(res, {
        data: { items: result.items },
        meta: result.meta,
      });
    },

    get: async (req, res) => successResponse(res, {
      data: await service.get(validateInvoiceId(req.params.id)),
    }),

    generate: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Tagihan periode berhasil dibuat',
      data: await service.generatePeriod(validatePeriod(req.body)),
    }),
    generateRapel: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Tagihan rapel diproses',
      data: await service.generateRapel(validateRapel(req.body)),
    }),
  };
}

module.exports = { createInvoicesController };
