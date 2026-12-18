const { successResponse } = require('../utils/responses');
const { reportQuery } = require('../utils/history-input');

function createReportsController(service) {
  return {
    payments: async (req, res) => {
      const { filters, pagination } = reportQuery(req.query);
      const result = await service.report(filters, pagination);
      return successResponse(res, {
        data: { summary: result.summary, items: result.items },
        meta: result.meta,
      });
    },
  };
}

module.exports = { createReportsController };
