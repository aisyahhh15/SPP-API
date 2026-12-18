const { HttpError } = require('../utils/http-error');
const { createId } = require('../utils/ids');
const { inTransaction } = require('../utils/db-transaction');

function safeInteger(value, field) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Database returned an unsafe integer for ${field}`);
  }
  return parsed;
}

function createPaymentsService(repository, pool) {
  return {
    async create(input) {
      return inTransaction(pool, async (connection) => {
        const invoice = await repository.lockInvoice(connection, input.invoiceId);
        if (!invoice) throw new HttpError(404, 'Tagihan tidak ditemukan');

        const invoiceAmount = safeInteger(invoice.amount, 'invoice amount');
        const paidAmount = safeInteger(
          await repository.getSuccessfulPaymentTotal(connection, invoice.id),
          'invoice paid amount',
        );
        const remaining = Math.max(invoiceAmount - paidAmount, 0);
        if (remaining === 0) {
          throw new HttpError(409, 'Tagihan sudah lunas');
        }
        if (input.amount > remaining) {
          throw new HttpError(400, 'Validasi gagal', {
            fieldErrors: { amount: `Melebihi sisa tagihan sebesar Rp${remaining}` },
          });
        }

        const invoiceStatus = input.amount === remaining ? 'paid' : 'unpaid';
        const transaction = {
          id: createId('TRX'),
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          amount: input.amount,
          date: input.date,
          status: 'Berhasil',
        };

        await repository.insertTransaction(connection, transaction);
        await repository.updateInvoiceStatus(connection, invoice.id, invoiceStatus);

        return {
          ...transaction,
          date: transaction.date,
          invoiceStatus,
        };
      });
    },
  };
}

module.exports = { createPaymentsService };
