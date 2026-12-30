const { fail, readObject, stringValue, enumValue, validateId } = require('./validation');
const { normalizeEmail } = require('./email');

const ACCOUNT_ROLES = ['admin', 'tu'];
const ACCOUNT_STATUSES = ['Aktif', 'Nonaktif'];

function accountInput(body, { partial = false } = {}) {
  const allowed = ['username', 'password', 'displayName', 'role', 'status', 'email'];
  readObject(body, allowed, partial ? [] : ['username', 'password', 'displayName', 'role']);
  const result = {};
  if (!partial || Object.hasOwn(body, 'username')) {
    const username = stringValue(body.username, 'username', { maxLength: 80 });
    if (username.length < 3) fail({ username: 'Minimal 3 karakter' });
    result.username = username;
  }
  if (Object.hasOwn(body, 'password') && body.password !== '') {
    if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 1024) {
      fail({ password: 'Password harus terdiri dari 8–1024 karakter' });
    }
    result.password = body.password;
  } else if (!partial) fail({ password: 'Password wajib diisi' });
  if (!partial || Object.hasOwn(body, 'displayName')) {
    result.displayName = stringValue(body.displayName, 'displayName', { maxLength: 120 });
  }
  if (!partial || Object.hasOwn(body, 'role')) result.role = enumValue(body.role, 'role', ACCOUNT_ROLES);
  if (Object.hasOwn(body, 'status')) result.status = enumValue(body.status, 'status', ACCOUNT_STATUSES);
  if (Object.hasOwn(body, 'email')) {
    if (body.email === null || body.email === '') result.email = null;
    else {
      result.email = normalizeEmail(body.email);
      if (!result.email) fail({ email: 'Format email tidak valid' });
    }
  }
  return result;
}

function settingsInput(body) {
  readObject(body, ['name', 'email', 'defaultPaymentMethod', 'acceptedPaymentMethods'], ['name', 'email', 'defaultPaymentMethod']);
  const name = stringValue(body.name, 'name', { maxLength: 120 });
  const email = stringValue(body.email, 'email', { maxLength: 254 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail({ email: 'Format email tidak valid' });
  const allowedMethods = ['Tunai', 'Transfer Bank', 'QRIS'];
  const acceptedPaymentMethods = body.acceptedPaymentMethods === undefined
    ? allowedMethods.slice(0, 2)
    : body.acceptedPaymentMethods;
  if (!Array.isArray(acceptedPaymentMethods) || acceptedPaymentMethods.length === 0
    || acceptedPaymentMethods.some((method) => !allowedMethods.includes(method))
    || new Set(acceptedPaymentMethods).size !== acceptedPaymentMethods.length) {
    fail({ acceptedPaymentMethods: 'Pilih minimal satu metode pembayaran yang valid dan tidak duplikat' });
  }
  const defaultPaymentMethod = enumValue(body.defaultPaymentMethod, 'defaultPaymentMethod', allowedMethods);
  if (!acceptedPaymentMethods.includes(defaultPaymentMethod)) {
    fail({ defaultPaymentMethod: 'Metode default harus termasuk metode yang diterima' });
  }
  return { name, email, defaultPaymentMethod, acceptedPaymentMethods };
}

module.exports = { accountInput, settingsInput, validateAccountId: validateId };
