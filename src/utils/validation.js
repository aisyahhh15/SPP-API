const { HttpError } = require('./http-error');

function fail(fieldErrors) {
  throw new HttpError(400, 'Validasi gagal', { fieldErrors });
}

function readObject(body, allowedFields, requiredFields = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    fail({ body: 'Harus berupa objek JSON' });
  }

  const errors = {};
  for (const field of Object.keys(body)) {
    if (!allowedFields.includes(field)) errors[field] = 'Field tidak dikenal';
  }
  for (const field of requiredFields) {
    if (!Object.hasOwn(body, field)) errors[field] = 'Field wajib diisi';
  }
  if (Object.keys(errors).length) fail(errors);
  return body;
}

function stringValue(value, field, { required = true, maxLength, nullable = false } = {}) {
  if (nullable && value === null) return null;
  if (value === undefined && !required) return null;
  if (typeof value !== 'string') fail({ [field]: 'Harus berupa teks' });
  const normalized = value.trim();
  if (required && normalized.length === 0) fail({ [field]: 'Wajib diisi' });
  if (!required && normalized.length === 0) return null;
  if (maxLength && normalized.length > maxLength) {
    fail({ [field]: `Maksimal ${maxLength} karakter` });
  }
  return normalized;
}

function enumValue(value, field, allowed) {
  if (!allowed.includes(value)) fail({ [field]: `Harus salah satu dari: ${allowed.join(', ')}` });
  return value;
}

function validateId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    throw new HttpError(400, 'ID tidak valid', { fieldErrors: { id: 'Format ID tidak valid' } });
  }
  return value;
}

function queryValue(query, field) {
  const value = query[field];
  if (Array.isArray(value) || (value !== undefined && typeof value !== 'string')) {
    fail({ [field]: 'Parameter harus diberikan satu kali sebagai teks' });
  }
  return value;
}

function parseIntegerQuery(query, field, fallback, minimum, maximum) {
  const value = queryValue(query, field);
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) fail({ [field]: 'Harus berupa bilangan bulat positif' });
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    fail({ [field]: `Harus berada antara ${minimum} dan ${maximum}` });
  }
  return parsed;
}

function parsePagination(query) {
  return {
    page: parseIntegerQuery(query, 'page', 1, 1, 1000000),
    pageSize: parseIntegerQuery(query, 'pageSize', 20, 1, 100),
  };
}

function normalizeWhatsappNumber(value, field = 'parentWhatsapp') {
  if (typeof value !== 'string') fail({ [field]: 'Nomor WhatsApp harus berupa teks' });
  const trimmed = value.trim();
  if (!trimmed) fail({ [field]: 'Nomor WhatsApp wajib diisi' });
  if (!/^[\d+\s()-]+$/.test(trimmed)) {
    fail({ [field]: 'Nomor WhatsApp hanya boleh berisi angka, awalan +, spasi, atau tanda hubung' });
  }
  let normalized = trimmed.replace(/[\s()-]/g, '');
  if (normalized.startsWith('+')) normalized = normalized.slice(1);
  if (/^08\d+$/.test(normalized)) {
    normalized = `62${normalized.slice(1)}`;
  }
  if (!/^[1-9]\d{7,18}$/.test(normalized)) {
    fail({ [field]: 'Gunakan nomor WhatsApp valid (contoh 62812... atau 0812..., 8–19 digit)' });
  }
  return normalized;
}

module.exports = {
  fail,
  readObject,
  stringValue,
  enumValue,
  validateId,
  normalizeWhatsappNumber,
  queryValue,
  parseIntegerQuery,
  parsePagination,
};
