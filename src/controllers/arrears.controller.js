const { successResponse } = require('../utils/responses');
const { arrearsQuery } = require('../utils/history-input');

function createArrearsController(service) {
  return {
    list: async (req, res) => {
      const { filters, pagination } = arrearsQuery(req.query);
      const result = await service.list(filters, pagination);
      return successResponse(res, {
        data: { items: result.items },
        meta: result.meta,
      });
    },
  };
}

module.exports = { createArrearsController };
