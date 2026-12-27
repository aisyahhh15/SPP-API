function createPaymentsRepository() {
  return {
    async insertIdempotencyRequest(connection, idempotencyKey, requestHash) {
      await connection.execute(
        `INSERT INTO payment_idempotency_requests (idempotency_key, request_hash)
         VALUES (?, ?)`,
        [idempotencyKey, requestHash],
      );
    },

    async completeIdempotencyRequest(connection, idempotencyKey, responseItems) {
      await connection.execute(
        `UPDATE payment_idempotency_requests SET response_payload = ?
         WHERE idempotency_key = ?`,
        [JSON.stringify(responseItems), idempotencyKey],
      );
    },

    async findIdempotencyRequest(idempotencyKey, executor) {
      const [rows] = await executor.execute(
        `SELECT request_hash AS requestHash, CAST(response_payload AS CHAR) AS responseJson
         FROM payment_idempotency_requests WHERE idempotency_key = ?`,
        [idempotencyKey],
      );
      return rows[0] ?? null;
    },

    async allocateTransactionNumbers(connection, transactionMonth, count) {
      await connection.execute(
        `INSERT INTO transaction_number_sequences (transaction_month, last_number)
         VALUES (?, 0)
         ON DUPLICATE KEY UPDATE transaction_month = VALUES(transaction_month)`,
        [transactionMonth],
      );
      const [rows] = await connection.execute(
        `SELECT last_number AS lastNumber FROM transaction_number_sequences
         WHERE transaction_month = ? FOR UPDATE`,
        [transactionMonth],
      );
      const [storedRows] = await connection.execute(
        `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(transaction_number, '-', -1) AS UNSIGNED)), 0) AS maxStoredNumber
         FROM transactions WHERE transaction_number LIKE ?`,
        [`TRX-${transactionMonth}-%`],
      );
      const current = Math.max(Number(rows[0]?.lastNumber), Number(storedRows[0]?.maxStoredNumber));
      if (!Number.isSafeInteger(current) || current < 0 || current + count > 999) return null;
      const next = Array.from({ length: count }, (_, index) => current + index + 1);
      await connection.execute(
        'UPDATE transaction_number_sequences SET last_number = ? WHERE transaction_month = ?',
        [next[next.length - 1], transactionMonth],
      );
      return next.map((number) => `TRX-${transactionMonth}-${String(number).padStart(3, '0')}`);
    },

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
           (id, transaction_number, invoice_id, student_id, amount, transaction_date, status, method)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [transaction.id, transaction.transactionNumber, transaction.invoiceId, transaction.studentId,
          transaction.amount, transaction.date, transaction.status, transaction.method],
      );
    },

    async updateInvoiceStatus(connection, invoiceId, status) {
      await connection.execute('UPDATE invoices SET status = ? WHERE id = ?', [status, invoiceId]);
    },
  };
}

module.exports = { createPaymentsRepository };
