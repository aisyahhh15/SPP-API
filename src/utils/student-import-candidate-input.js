const { fail, readObject, stringValue, normalizeWhatsappNumber, queryValue, parsePagination } = require('./validation');

const CANDIDATE_STATUSES = ['Data sementara', 'Belum lengkap', 'Perlu tinjauan nama', 'Data lengkap'];

function candidateFilters(query) {
  const search = queryValue(query, 'search')?.trim() || undefined;
  if (search?.length > 100) fail({ search: 'Maksimal 100 karakter' });
  const gradeValue = queryValue(query, 'gradeLevel');
  let gradeLevel;
  if (gradeValue !== undefined) {
    if (!/^(10|11|12)$/.test(gradeValue)) fail({ gradeLevel: 'Harus 10, 11, atau 12' });
    gradeLevel = Number(gradeValue);
  }
  const status = queryValue(query, 'status');
  if (status !== undefined && !CANDIDATE_STATUSES.includes(status)) {
    fail({ status: `Harus salah satu dari: ${CANDIDATE_STATUSES.join(', ')}` });
  }
  return { search, gradeLevel, status };
}

function candidateIdentityInput(body) {
  readObject(body, ['nis', 'parentWhatsapp', 'nameReviewed', 'verified'],
    ['nis', 'parentWhatsapp', 'nameReviewed', 'verified']);
  const nis = stringValue(body.nis, 'nis', { required: false, nullable: true, maxLength: 20 });
  const rawWhatsapp = stringValue(body.parentWhatsapp, 'parentWhatsapp', { required: false, nullable: true, maxLength: 20 });
  if (typeof body.nameReviewed !== 'boolean') fail({ nameReviewed: 'Harus berupa pilihan ya atau tidak' });
  if (typeof body.verified !== 'boolean') fail({ verified: 'Harus berupa pilihan ya atau tidak' });
  return {
    nis,
    parentWhatsapp: rawWhatsapp ? normalizeWhatsappNumber(rawWhatsapp) : null,
    nameReviewed: body.nameReviewed,
    verified: body.verified,
  };
}

function candidateConvertInput(body) {
  readObject(body, ['classId'], ['classId']);
  const classId = stringValue(body.classId, 'classId', { maxLength: 64 });
  if (!/^[A-Za-z0-9_-]+$/.test(classId)) fail({ classId: 'Format ID kelas tidak valid' });
  return { classId };
}

module.exports = { CANDIDATE_STATUSES, candidateFilters, candidateIdentityInput, candidateConvertInput, parsePagination };
