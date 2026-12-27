const test = require('node:test');
const assert = require('node:assert/strict');
const { extractDuplicateConstraint } = require('../src/utils/database-constraint');
const { errorHandler } = require('../src/middleware/error-handler');

test('duplicate error parser exposes only the constraint name', () => {
  assert.equal(
    extractDuplicateConstraint({ sqlMessage: "Duplicate entry 'TRX-202612-019' for key 'spp_db.uq_transactions_transaction_number'" }),
    'uq_transactions_transaction_number',
  );
});

test('transaction-number conflicts return a specific safe response and redact duplicate values from logs', () => {
  const originalError = console.error;
  const logged = [];
  console.error = (value) => logged.push(String(value));
  try {
    let response;
    const res = {
      headersSent: false,
      status(code) { this.statusCode = code; return this; },
      json(body) { response = body; return this; },
    };
    errorHandler(
      { code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry 'TRX-202612-019' for key 'uq_transactions_transaction_number'" },
      { method: 'POST', route: { path: '/payments' }, baseUrl: '/api/v1' },
      res,
      () => {},
    );
    assert.equal(res.statusCode, 409);
    assert.match(response.message, /Nomor transaksi berbenturan/);
    assert.match(logged[0], /uq_transactions_transaction_number/);
    assert.doesNotMatch(logged[0], /TRX-202612-019/);
  } finally {
    console.error = originalError;
  }
});
