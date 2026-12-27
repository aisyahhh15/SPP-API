const { fail, readObject, stringValue, queryValue, parsePagination } = require('./validation');

function templateInput(body) {
  readObject(body, ['name', 'body', 'status'], ['name', 'body']);
  const name = stringValue(body.name, 'name', { maxLength: 120 });
  const content = stringValue(body.body, 'body', { maxLength: 60000 });
  const status = body.status === undefined
    ? undefined
    : stringValue(body.status, 'status', { maxLength: 40 });
  if (status !== undefined && !['Aktif', 'Nonaktif', 'Siap (Simulasi)'].includes(status)) {
    fail({ status: 'Status template tidak didukung' });
  }
  return { name, body: content, status };
}

function messageInput(body, { requireConfirmation = false } = {}) {
  readObject(
    body,
    ['templateId', 'studentId', 'invoiceId', 'transactionId', 'confirmed'],
    ['templateId', 'studentId', 'invoiceId'],
  );
  if (body.confirmed !== undefined && typeof body.confirmed !== 'boolean') {
    fail({ confirmed: 'Harus bernilai boolean' });
  }
  if (requireConfirmation && body.confirmed !== true) {
    fail({ confirmed: 'Konfirmasi operator wajib diberikan sebelum mengirim pesan sungguhan' });
  }
  const templateId = stringValue(body.templateId, 'templateId', { maxLength: 64 });
  const studentId = stringValue(body.studentId, 'studentId', { maxLength: 64 });
  const invoiceId = stringValue(body.invoiceId, 'invoiceId', { maxLength: 64 });
  const transactionId = body.transactionId === undefined || body.transactionId === null || body.transactionId === ''
    ? undefined
    : stringValue(body.transactionId, 'transactionId', { maxLength: 64 });
  for (const [field, value] of Object.entries({ templateId, studentId, invoiceId, ...(transactionId ? { transactionId } : {}) })) {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) fail({ [field]: 'Format ID tidak valid' });
  }
  return { templateId, studentId, invoiceId, ...(transactionId ? { transactionId } : {}), confirmed: body.confirmed === true };
}

function pagination(query) {
  const page = queryValue(query, 'page');
  const pageSize = queryValue(query, 'pageSize');
  return parsePagination({ page, pageSize });
}

module.exports = { templateInput, messageInput, pagination };
