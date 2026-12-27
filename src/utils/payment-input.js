const { fail, readObject, stringValue } = require('./validation');

function validatePayment(body) {
  readObject(body, ['invoiceId', 'amount', 'date', 'method'], ['invoiceId', 'amount', 'date']);
  const invoiceId = stringValue(body.invoiceId, 'invoiceId', { maxLength: 64 });
  if (!/^[A-Za-z0-9_-]+$/.test(invoiceId)) {
    fail({ invoiceId: 'Format ID tagihan tidak valid' });
  }
  if (!Number.isSafeInteger(body.amount) || body.amount < 1) {
    fail({ amount: 'Harus berupa bilangan bulat Rupiah yang lebih dari 0' });
  }
  const date = stringValue(body.date, 'date', { maxLength: 10 });
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) fail({ date: 'Gunakan format YYYY-MM-DD' });
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 2000 || year > 2100
    || new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== date) {
    fail({ date: 'Tanggal tidak valid' });
  }
  const method = body.method === undefined ? 'Tunai' : body.method;
  if (!['Tunai', 'Transfer Bank', 'QRIS'].includes(method)) fail({ method: 'Metode pembayaran tidak valid' });
  return { invoiceId, amount: body.amount, date, method };
}

function validatePaymentBatch(body) {
  readObject(body, ['payments', 'date', 'method'], ['payments', 'date']);
  if (!Array.isArray(body.payments) || body.payments.length < 1 || body.payments.length > 24) {
    fail({ payments: 'Harus berisi 1–24 pembayaran' });
  }
  const date = body.date;
  const method = body.method === undefined ? 'Tunai' : body.method;
  if (!['Tunai', 'Transfer Bank', 'QRIS'].includes(method)) fail({ method: 'Metode pembayaran tidak valid' });
  const invoiceIds = new Set();
  const payments = body.payments.map((payment) => {
    readObject(payment, ['invoiceId', 'amount'], ['invoiceId', 'amount']);
    const invoiceId = stringValue(payment.invoiceId, 'invoiceId', { maxLength: 64 });
    if (!/^[A-Za-z0-9_-]+$/.test(invoiceId)) fail({ invoiceId: 'Format ID tagihan tidak valid' });
    if (invoiceIds.has(invoiceId)) fail({ payments: 'Satu tagihan hanya boleh muncul satu kali' });
    invoiceIds.add(invoiceId);
    if (!Number.isSafeInteger(payment.amount) || payment.amount < 1) fail({ amount: 'Harus lebih dari 0 Rupiah' });
    return { invoiceId, amount: payment.amount };
  });
  const dateResult = validatePayment({ invoiceId: payments[0].invoiceId, amount: payments[0].amount, date, method });
  return { payments, date: dateResult.date, method };
}

module.exports = { validatePayment, validatePaymentBatch };
