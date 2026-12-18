const {
  fail,
  readObject,
  stringValue,
  enumValue,
  validateId,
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
    ['nis', 'name', 'classId', 'parentWhatsapp', 'status'],
    ['nis', 'name', 'classId', 'parentWhatsapp', 'status'],
  );
  const nis = stringValue(body.nis, 'nis', { maxLength: 20 });
  const name = stringValue(body.name, 'name', { maxLength: 150 });
  const classId = stringValue(body.classId, 'classId', { maxLength: 64 });
  if (!/^[A-Za-z0-9_-]+$/.test(classId)) fail({ classId: 'Format ID kelas tidak valid' });

  const parentWhatsapp = stringValue(body.parentWhatsapp, 'parentWhatsapp', { maxLength: 20 });
  if (!/^\+?[1-9]\d{7,18}$/.test(parentWhatsapp)) {
    fail({ parentWhatsapp: 'Gunakan nomor internasional berisi 8–19 digit' });
  }

  const status = enumValue(body.status, 'status', STUDENT_STATUSES);
  return { nis, name, classId, parentWhatsapp, status };
}

function tariffInput(body) {
  readObject(body, ['schoolYear', 'amount', 'status'], ['schoolYear', 'amount']);
  const schoolYear = stringValue(body.schoolYear, 'schoolYear', { maxLength: 20 });
  if (!/^\d{4}\/\d{4}$/.test(schoolYear)) {
    fail({ schoolYear: 'Gunakan format YYYY/YYYY' });
  }
  if (!Number.isSafeInteger(body.amount) || body.amount < 1) {
    fail({ amount: 'Harus berupa bilangan bulat Rupiah yang lebih dari 0' });
  }
  const status = body.status === undefined
    ? undefined
    : enumValue(body.status, 'status', TARIFF_STATUSES);
  return { schoolYear, amount: body.amount, status };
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
