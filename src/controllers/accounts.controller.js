const { successResponse } = require('../utils/responses');
const { accountInput, settingsInput, validateAccountId } = require('../utils/account-input');

function createAccountsController(service, repository) {
  return {
    list: async (_req, res) => successResponse(res, { data: { items: await service.list() } }),
    create: async (req, res) => successResponse(res, {
      status: 201, message: 'Akun berhasil dibuat', data: await service.create(accountInput(req.body)),
    }),
    update: async (req, res) => successResponse(res, {
      message: 'Akun berhasil diperbarui',
      data: await service.update(validateAccountId(req.params.id), accountInput(req.body, { partial: true })),
    }),
    delete: async (req, res) => {
      await service.delete(validateAccountId(req.params.id), req.authUser.id);
      return res.status(204).end();
    },
    getSettings: async (_req, res) => successResponse(res, {
      data: await repository.getSettings() || { name: 'Bendahara MA', email: '', defaultPaymentMethod: 'Tunai' },
    }),
    updateSettings: async (req, res) => {
      const settings = settingsInput(req.body);
      await repository.saveSettings(settings);
      return successResponse(res, { message: 'Pengaturan aplikasi berhasil disimpan', data: settings });
    },
  };
}

module.exports = { createAccountsController };
