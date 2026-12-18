const { HttpError } = require('./http-error');
const { fail, readObject, stringValue, parsePagination, queryValue } = require('./validation');

function validatePeriod(body) {
  readObject(body, ['month', 'year', 'schoolYear'], ['month', 'year', 'schoolYear']);
  if (!Number.isInteger(body.month) || body.month < 1 || body.month > 12) {
    fail({ month: 'Harus berupa bilangan bulat antara 1 dan 12' });
  }
  if (!Number.isInteger(body.year) || body.year < 2000 || body.year > 2100) {
    fail({ year: 'Harus berupa bilangan bulat antara 2000 dan 2100' });
  }
  const schoolYear = stringValue(body.schoolYear, 'schoolYear', { maxLength: 20 });
  if (!/^\d{4}\/\d{4}$/.test(schoolYear)) {
    fail({ schoolYear: 'Gunakan format YYYY/YYYY' });
  }
  return { month: body.month, year: body.year, schoolYear };
}

function parseInvoiceListQuery(query) {
  const filters = {};
  const monthValue = queryValue(query, 'month');
  const yearValue = queryValue(query, 'year');
  const schoolYearValue = queryValue(query, 'schoolYear');

  if (monthValue !== undefined) {
    if (!/^\d+$/.test(monthValue) || Number(monthValue) < 1 || Number(monthValue) > 12) {
      fail({ month: 'Harus berupa bilangan bulat antara 1 dan 12' });
    }
    filters.month = Number(monthValue);
  }
  if (yearValue !== undefined) {
    if (!/^\d+$/.test(yearValue) || Number(yearValue) < 2000 || Number(yearValue) > 2100) {
      fail({ year: 'Harus berupa bilangan bulat antara 2000 dan 2100' });
    }
    filters.year = Number(yearValue);
  }
  if (schoolYearValue !== undefined) {
    const schoolYear = schoolYearValue.trim();
    if (!/^\d{4}\/\d{4}$/.test(schoolYear)) {
      fail({ schoolYear: 'Gunakan format YYYY/YYYY' });
    }
    filters.schoolYear = schoolYear;
  }
  return { filters, pagination: parsePagination(query) };
}

function validateInvoiceId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    throw new HttpError(400, 'ID tagihan tidak valid', {
      fieldErrors: { id: 'Format ID tagihan tidak valid' },
    });
  }
  return id;
}

module.exports = { validatePeriod, parseInvoiceListQuery, validateInvoiceId };
