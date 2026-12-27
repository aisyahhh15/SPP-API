const { errorResponse } = require('../utils/responses');
const { extractDuplicateConstraint } = require('../utils/database-constraint');

function errorHandler(err, req, res, _next) {
  if (res.headersSent) return;

  const duplicateConstraint = err.code === 'ER_DUP_ENTRY' ? extractDuplicateConstraint(err) : null;
  if (err.code === 'ER_DUP_ENTRY') {
    console.error(JSON.stringify({
      event: 'database_unique_constraint_conflict',
      constraint: duplicateConstraint || 'unknown',
      method: req.method,
      route: req.route?.path || req.baseUrl || 'unmatched',
    }));
  }
  const databaseErrors = {
    ER_DUP_ENTRY: {
      status: 409,
      message: duplicateConstraint === 'uq_transactions_transaction_number'
        ? 'Nomor transaksi berbenturan dengan nomor yang sudah ada. Pembayaran belum tersimpan; segarkan data lalu coba kembali.'
        : 'Data dengan nilai tersebut sudah digunakan',
    },
    ER_ROW_IS_REFERENCED_2: { status: 409, message: 'Data masih digunakan dan tidak dapat dihapus' },
    ER_NO_REFERENCED_ROW_2: { status: 400, message: 'Referensi data tidak ditemukan' },
    ER_DATA_TOO_LONG: { status: 400, message: 'Nilai salah satu field terlalu panjang' },
    ECONNREFUSED: { status: 503, message: 'Layanan database tidak tersedia' },
    ECONNRESET: { status: 503, message: 'Layanan database tidak tersedia' },
    ETIMEDOUT: { status: 503, message: 'Layanan database tidak tersedia' },
    PROTOCOL_CONNECTION_LOST: { status: 503, message: 'Layanan database tidak tersedia' },
    ER_CON_COUNT_ERROR: { status: 503, message: 'Layanan database tidak tersedia' },
    ER_ACCESS_DENIED_ERROR: { status: 503, message: 'Layanan database tidak tersedia' },
  };
  const mappedError = databaseErrors[err.code];
  const status = mappedError?.status
    ?? (Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500);
  const message = mappedError?.message
    ?? ((status < 500 || err.exposeMessage === true) && typeof err.message === 'string'
      ? err.message
      : 'Terjadi kesalahan pada server');

  return errorResponse(res, { status, message, meta: status < 500 && err.meta ? err.meta : {} });
}

module.exports = { errorHandler };
