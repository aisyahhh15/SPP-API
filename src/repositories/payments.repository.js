function createPaymentsRepository() {
  return {
    async lockInvoice(connection, invoiceId) {
      const [rows] = await connection.execute(
        `SELECT id, student_id AS studentId, amount, status
         FROM invoices WHERE id = ? FOR UPDATE`,
        [invoiceId],
      );
      return rows[0] ?? null;
    },

    async getSuccessfulPaymentTotal(connection, invoiceId) {
      const [rows] = await connection.execute(
        `SELECT COALESCE(SUM(amount), 0) AS paidAmount
         FROM transactions WHERE invoice_id = ? AND status = ?`,
        [invoiceId, 'Berhasil'],
      );
      return rows[0].paidAmount;
    },

    async insertTransaction(connection, transaction) {
      await connection.execute(
        `INSERT INTO transactions
           (id, invoice_id, student_id, amount, transaction_date, status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [transaction.id, transaction.invoiceId, transaction.studentId,
          transaction.amount, transaction.date, transaction.status],
      );
    },

    async updateInvoiceStatus(connection, invoiceId, status) {
      await connection.execute('UPDATE invoices SET status = ? WHERE id = ?', [status, invoiceId]);
    },
  };
}

module.exports = { createPaymentsRepository };
