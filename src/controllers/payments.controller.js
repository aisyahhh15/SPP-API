const { successResponse } = require('../utils/responses');
const { validatePayment, validatePaymentBatch } = require('../utils/payment-input');

function createPaymentsController(service) {
  return {
    create: async (req, res) => {
      const result = await service.create(validatePayment(req.body), req.get('Idempotency-Key'));
      return successResponse(res, {
        status: result.replayed ? 200 : 201,
        message: result.replayed ? 'Hasil pembayaran sebelumnya dikembalikan' : 'Pembayaran berhasil dicatat',
        data: result.item,
        meta: { replayed: result.replayed },
      });
    },
    createBatch: async (req, res) => {
      const result = await service.createBatch(validatePaymentBatch(req.body), req.get('Idempotency-Key'));
      return successResponse(res, {
        status: result.replayed ? 200 : 201,
        message: result.replayed ? 'Hasil pembayaran sebelumnya dikembalikan' : 'Pembayaran rapel berhasil dicatat',
        data: { items: result.items, replayed: result.replayed },
      });
    },
  };
}

module.exports = { createPaymentsController };
