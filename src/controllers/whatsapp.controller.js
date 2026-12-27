const { successResponse } = require('../utils/responses');
const { validateId } = require('../utils/validation');
const { templateInput, messageInput, pagination } = require('../utils/whatsapp-input');

function createWhatsAppController(service) {
  return {
    listTemplates: async (req, res) => {
      const result = await service.listTemplates(pagination(req.query));
      return successResponse(res, {
        data: { items: result.items },
        meta: result.meta,
      });
    },

    createTemplate: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Template berhasil ditambahkan',
      data: await service.createTemplate(templateInput(req.body)),
    }),

    updateTemplate: async (req, res) => successResponse(res, {
      message: 'Template berhasil diperbarui',
      data: await service.updateTemplate(validateId(req.params.id), templateInput(req.body)),
    }),

    deleteTemplate: async (req, res) => {
      await service.deleteTemplate(validateId(req.params.id));
      return res.status(204).end();
    },

    listMessages: async (req, res) => {
      const result = await service.listMessages(pagination(req.query));
      return successResponse(res, {
        data: { items: result.items },
        meta: result.meta,
      });
    },

    simulate: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Simulasi dicatat',
      data: await service.simulate(messageInput(req.body)),
    }),

    send: async (req, res) => successResponse(res, {
      status: 201,
      message: 'Permintaan pesan diterima Fonnte',
      data: await service.send(messageInput(req.body, { requireConfirmation: true })),
    }),

    providerStatusWebhook: async (req, res) => successResponse(res, {
      message: 'Status pesan Fonnte diterima',
      data: await service.providerStatusWebhook(req.body),
    }),

    providerStatus: async (_req, res) => successResponse(res, {
      message: 'Status Fonnte diperiksa',
      data: await service.providerStatus(),
    }),
  };
}

module.exports = { createWhatsAppController };
