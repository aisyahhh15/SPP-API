const { fail, readObject, stringValue } = require('./validation');

function validatePayment(body) {
  readObject(body, ['invoiceId', 'amount', 'date'], ['invoiceId', 'amount', 'date']);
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
  return { invoiceId, amount: body.amount, date };
}

module.exports = { validatePayment };
