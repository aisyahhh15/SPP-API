const {
  fail,
  readObject,
  stringValue,
  enumValue,
  validateId,
  normalizeWhatsappNumber,
  queryValue,
  parsePagination,
} = require('./validation');

const STUDENT_STATUSES = ['Aktif', 'Nonaktif'];
const TARIFF_STATUSES = ['Aktif', 'Nonaktif'];

function classInput(body) {
  readObject(body, ['name', 'homeroomTeacher'], ['name']);
  const name = stringValue(body.name, 'name', { maxLength: 50 }).toLocaleUpperCase('id-ID');
  const homeroomTeacher = body.homeroomTeacher === undefined || body.homeroomTeacher === ''
    ? null
    : stringValue(body.homeroomTeacher, 'homeroomTeacher', { required: false, nullable: true, maxLength: 120 });
  return { name, homeroomTeacher };
}

function studentInput(body) {
  readObject(
    body,
    ['nis', 'name', 'classId', 'parentWhatsapp', 'status', 'paymentScheme'],
    ['nis', 'name', 'classId', 'parentWhatsapp', 'status'],
  );
  const nis = stringValue(body.nis, 'nis', { maxLength: 20 });
  const name = stringValue(body.name, 'name', { maxLength: 150 });
  const classId = stringValue(body.classId, 'classId', { maxLength: 64 });
  if (!/^[A-Za-z0-9_-]+$/.test(classId)) fail({ classId: 'Format ID kelas tidak valid' });

  const parentWhatsapp = normalizeWhatsappNumber(body.parentWhatsapp, 'parentWhatsapp');

  const status = enumValue(body.status, 'status', STUDENT_STATUSES);
  const paymentScheme = body.paymentScheme === undefined ? 'Reguler'
    : stringValue(body.paymentScheme, 'paymentScheme', { maxLength: 30 });
  return { nis, name, classId, parentWhatsapp, status, paymentScheme };
}

function tariffInput(body) {
  readObject(body, ['schoolYear', 'amount', 'status', 'scheme'], ['schoolYear', 'amount']);
  const schoolYear = stringValue(body.schoolYear, 'schoolYear', { maxLength: 20 });
  const yearMatch = schoolYear.match(/^(\d{4})\/(\d{4})$/);
  if (!yearMatch) {
    fail({ schoolYear: 'Gunakan format YYYY/YYYY (contoh: 2026/2027)' });
  }
  const startYear = Number(yearMatch[1]);
  const endYear = Number(yearMatch[2]);
  if (startYear < 2000 || startYear > 2100 || endYear !== startYear + 1) {
    fail({ schoolYear: `Tahun akhir harus tepat satu tahun setelah tahun awal (contoh: ${startYear}/${startYear + 1})` });
  }
  if (!Number.isSafeInteger(body.amount) || body.amount < 1) {
    fail({ amount: 'Harus berupa bilangan bulat Rupiah yang lebih dari 0' });
  }
  const status = body.status === undefined
    ? undefined
    : enumValue(body.status, 'status', TARIFF_STATUSES);
  const scheme = body.scheme === undefined ? 'Reguler' : stringValue(body.scheme, 'scheme', { maxLength: 30 });
  return { schoolYear, amount: body.amount, status, scheme };
}

function listPagination(query) {
  return parsePagination(query);
}

function studentFilters(query) {
  const searchValue = queryValue(query, 'search');
  if (searchValue !== undefined && searchValue.length > 100) {
    fail({ search: 'Maksimal 100 karakter' });
  }
  const classId = queryValue(query, 'classId');
  if (classId !== undefined && !/^[A-Za-z0-9_-]{1,64}$/.test(classId)) {
    fail({ classId: 'Format ID kelas tidak valid' });
  }
  const status = queryValue(query, 'status');
  if (status !== undefined && !STUDENT_STATUSES.includes(status)) {
    fail({ status: `Harus salah satu dari: ${STUDENT_STATUSES.join(', ')}` });
  }
  return {
    search: searchValue?.trim() || undefined,
    classId: classId || undefined,
    status: status || undefined,
  };
}

module.exports = {
  classInput,
  studentInput,
  tariffInput,
  listPagination,
  studentFilters,
  validateId,
};
