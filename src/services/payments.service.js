const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');
const { inTransaction } = require('../utils/db-transaction');
const { createHash } = require('node:crypto');

function safeInteger(value, field) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Database returned an unsafe integer for ${field}`);
  }
  return parsed;
}

function createPaymentsService(repository, pool) {
  async function assertMethodAccepted(method) {
    const [rows] = await pool.execute(
      'SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1', ['application_profile'],
    );
    if (!rows[0]) return;
    let settings;
    try { settings = typeof rows[0].setting_value === 'string' ? JSON.parse(rows[0].setting_value) : rows[0].setting_value; }
    catch { throw new HttpError(500, 'Pengaturan metode pembayaran tidak dapat dibaca', {}, true); }
    const accepted = Array.isArray(settings?.acceptedPaymentMethods)
      ? settings.acceptedPaymentMethods
      : ['Tunai', 'Transfer Bank'];
    if (!accepted.includes(method)) {
      throw new HttpError(400, 'Metode pembayaran sedang dinonaktifkan', {
        fieldErrors: { method: 'Pilih metode pembayaran yang masih diterima sekolah' },
      });
    }
  }

  return {
    async create(input, idempotencyKey) {
      const result = await this.createBatch({
        payments: [{ invoiceId: input.invoiceId, amount: input.amount }],
        date: input.date,
        method: input.method || 'Tunai',
      }, idempotencyKey);
      return { item: result.items[0], replayed: result.replayed };
    },

    async createBatch(input, idempotencyKey) {
      if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(idempotencyKey)) {
        throw new HttpError(400, 'Header Idempotency-Key wajib diisi dengan kunci 16–64 karakter');
      }
      const requestHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const replay = async () => {
        const prior = await repository.findIdempotencyRequest(idempotencyKey, pool);
        if (!prior) return null;
        if (prior.requestHash !== requestHash) {
          throw new HttpError(409, 'Kunci idempotensi sudah digunakan untuk permintaan pembayaran yang berbeda');
        }
        if (!prior.responseJson) {
          throw new HttpError(409, 'Permintaan pembayaran dengan kunci ini belum memiliki hasil tersimpan');
        }
        return {
          items: JSON.parse(prior.responseJson),
          replayed: true,
        };
      };

      const existing = await replay();
      if (existing) return existing;
      await assertMethodAccepted(input.method || 'Tunai');
      try {
        const items = await inTransaction(pool, async (connection) => {
          await repository.insertIdempotencyRequest(connection, idempotencyKey, requestHash);
          const results = [];
          const transactionMonth = input.date.slice(0, 7).replace('-', '');
          const transactionNumbers = await repository.allocateTransactionNumbers(
            connection, transactionMonth, input.payments.length,
          );
          if (!transactionNumbers) {
            throw new HttpError(409, 'Nomor transaksi bulan ini sudah mencapai batas 999');
          }
          let studentId = null;
          for (const [index, payment] of input.payments.entries()) {
            const invoice = await repository.lockInvoice(connection, payment.invoiceId);
            if (!invoice) throw new HttpError(404, `Tagihan ${payment.invoiceId} tidak ditemukan`);
            if (studentId !== null && String(studentId) !== String(invoice.studentId)) {
              throw new HttpError(400, 'Pembayaran rapel hanya dapat mencakup satu siswa');
            }
            studentId = invoice.studentId;
            const invoiceAmount = safeInteger(invoice.amount, 'invoice amount');
            const paidAmount = safeInteger(await repository.getSuccessfulPaymentTotal(connection, invoice.id), 'invoice paid amount');
            const remaining = Math.max(invoiceAmount - paidAmount, 0);
            if (remaining === 0) throw new HttpError(409, `Tagihan ${invoice.id} sudah lunas`);
            if (payment.amount > remaining) {
              throw new HttpError(400, 'Validasi gagal', {
                fieldErrors: { amount: `Pembayaran untuk tagihan ${invoice.id} melebihi sisa Rp${remaining}` },
              });
            }
            const transaction = {
              id: createId('TRX'), invoiceId: invoice.id, studentId: invoice.studentId,
              transactionNumber: transactionNumbers[index],
              amount: payment.amount, date: input.date, method: input.method || 'Tunai', status: 'Berhasil',
            };
            await repository.insertTransaction(connection, transaction);
            const newPaid = paidAmount + payment.amount;
            const invoiceStatus = newPaid >= invoiceAmount ? 'paid' : 'unpaid';
            await repository.updateInvoiceStatus(connection, invoice.id, invoiceStatus);
            results.push({ ...transaction, invoiceStatus });
          }
          await repository.completeIdempotencyRequest(connection, idempotencyKey, results);
          return results;
        });
        return { items, replayed: false };
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
        const prior = await replay();
        if (prior) return prior;
        throw error;
      }
    },
  };
}

module.exports = { createPaymentsService };
