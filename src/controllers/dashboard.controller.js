const { successResponse } = require('../utils/responses');
const { HttpError } = require('../utils/http-error');
const { currentPeriodJakarta } = require('../utils/dashboard-period');

function parsePeriodValue(value, field, minimum, maximum) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new HttpError(400, 'Validasi gagal', {
      fieldErrors: { [field]: 'Harus berupa bilangan bulat yang valid' },
    });
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new HttpError(400, 'Validasi gagal', {
      fieldErrors: { [field]: `Harus berada antara ${minimum} dan ${maximum}` },
    });
  }
  return parsed;
}

function createDashboardController(service) {
  return {
    getDashboard: async (req, res) => {
      const defaults = currentPeriodJakarta();
      const month = parsePeriodValue(req.query.month, 'month', 1, 12) ?? defaults.month;
      const year = parsePeriodValue(req.query.year, 'year', 2000, 2100) ?? defaults.year;
      const data = await service.getDashboard({ month, year });
      return successResponse(res, { data });
    },
  };
}

module.exports = { createDashboardController };
