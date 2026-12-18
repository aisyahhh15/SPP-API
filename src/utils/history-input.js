const { fail, queryValue, parsePagination } = require('./validation');

function validDate(value, field) {
  if (value === undefined) return undefined;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) fail({ [field]: 'Gunakan format YYYY-MM-DD' });
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 2000 || year > 2100
    || new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== value) {
    fail({ [field]: 'Tanggal tidak valid' });
  }
  return value;
}

function validIdFilter(value, field) {
  if (value === undefined) return undefined;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    fail({ [field]: 'Format ID tidak valid' });
  }
  return value;
}

function validateDateRange(from, to) {
  if (from && to && from > to) {
    fail({ to: 'Tanggal akhir tidak boleh lebih awal dari tanggal awal' });
  }
}

function transactionQuery(query) {
  const from = validDate(queryValue(query, 'from'), 'from');
  const to = validDate(queryValue(query, 'to'), 'to');
  validateDateRange(from, to);

  const status = queryValue(query, 'status');
  if (status !== undefined && (status.trim().length === 0 || status.length > 30)) {
    fail({ status: 'Maksimal 30 karakter dan tidak boleh kosong' });
  }

  return {
    filters: {
      from,
      to,
      classId: validIdFilter(queryValue(query, 'classId'), 'classId'),
      status,
    },
    pagination: parsePagination(query),
  };
}

function reportQuery(query) {
  const from = validDate(queryValue(query, 'from'), 'from');
  const to = validDate(queryValue(query, 'to'), 'to');
  validateDateRange(from, to);
  return {
    filters: {
      from,
      to,
      classId: validIdFilter(queryValue(query, 'classId'), 'classId'),
      studentId: validIdFilter(queryValue(query, 'studentId'), 'studentId'),
    },
    pagination: parsePagination(query),
  };
}

function arrearsQuery(query) {
  const monthValue = queryValue(query, 'month');
  const yearValue = queryValue(query, 'year');
  const schoolYear = queryValue(query, 'schoolYear');
  const errors = {};

  if (monthValue === undefined || !/^\d+$/.test(monthValue)
    || Number(monthValue) < 1 || Number(monthValue) > 12) {
    errors.month = 'Wajib berupa bilangan bulat antara 1 dan 12';
  }
  if (yearValue === undefined || !/^\d+$/.test(yearValue)
    || Number(yearValue) < 2000 || Number(yearValue) > 2100) {
    errors.year = 'Wajib berupa bilangan bulat antara 2000 dan 2100';
  }
  if (schoolYear === undefined || !/^\d{4}\/\d{4}$/.test(schoolYear.trim())) {
    errors.schoolYear = 'Wajib menggunakan format YYYY/YYYY';
  }
  if (Object.keys(errors).length) fail(errors);

  return {
    filters: {
      month: Number(monthValue),
      year: Number(yearValue),
      schoolYear: schoolYear.trim(),
      classId: validIdFilter(queryValue(query, 'classId'), 'classId'),
    },
    pagination: parsePagination(query),
  };
}

function validateTransactionId(id) {
  return validIdFilter(id, 'id');
}

module.exports = { transactionQuery, reportQuery, arrearsQuery, validateTransactionId };
