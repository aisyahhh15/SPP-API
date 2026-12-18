const { successResponse } = require('../utils/responses');
const { validatePayment } = require('../utils/payment-input');

function createPaymentsController(service) {
  return {
    create: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Pembayaran berhasil dicatat',
      data: await service.create(validatePayment(req.body)),
    }),
  };
}

module.exports = { createPaymentsController };
