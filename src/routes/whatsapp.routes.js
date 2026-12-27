const express = require('express');
const { createWhatsAppRepository } = require('../repositories/whatsapp.repository');
const { createFonnteProvider } = require('../services/fonnte-provider');
const { createWhatsAppService } = require('../services/whatsapp.service');
const { createWhatsAppController } = require('../controllers/whatsapp.controller');

function createWhatsAppRouter(pool, requireAuth, requireAdmin, fonnteConfig) {
  const router = express.Router();
  const service = createWhatsAppService(
    createWhatsAppRepository(pool),
    createFonnteProvider(fonnteConfig),
    fonnteConfig,
  );
  const controller = createWhatsAppController(service);
  router.post('/wa-provider/status-webhook', controller.providerStatusWebhook);
  router.use(['/wa-templates', '/wa-messages', '/wa-provider'], requireAuth, requireAdmin);

  router.get('/wa-templates', controller.listTemplates);
  router.post('/wa-templates', controller.createTemplate);
  router.put('/wa-templates/:id', controller.updateTemplate);
  router.delete('/wa-templates/:id', controller.deleteTemplate);
  router.get('/wa-messages', controller.listMessages);
  router.post('/wa-messages/simulate', controller.simulate);
  router.post('/wa-messages/send', controller.send);
  router.get('/wa-provider/status', controller.providerStatus);
  return router;
}

module.exports = { createWhatsAppRouter };
