const { successResponse } = require('../utils/responses');
const { transactionQuery, validateTransactionId } = require('../utils/history-input');

function createTransactionsController(service) {
  return {
    list: async (req, res) => {
      const { filters, pagination } = transactionQuery(req.query);
      const result = await service.list(filters, pagination);
      return successResponse(res, {
        data: { items: result.items },
        meta: result.meta,
      });
    },

    receipt: async (req, res) => successResponse(res, {
      data: await service.getReceipt(validateTransactionId(req.params.id)),
    }),
  };
}

module.exports = { createTransactionsController };
