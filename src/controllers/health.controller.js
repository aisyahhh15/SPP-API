const { successResponse, errorResponse } = require('../utils/responses');

function createHealthController(service) {
  return {
    getHealth: async (_req, res) => {
      try {
        const data = await service.getReadiness();
        return successResponse(res, { message: 'Healthy', data });
      } catch (_error) {
        return errorResponse(res, {
          status: 503,
          message: 'Layanan belum siap',
          data: { service: 'spp-api', database: 'unavailable' },
        });
      }
    },
  };
}

module.exports = { createHealthController };
