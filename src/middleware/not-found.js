const { errorResponse } = require('../utils/responses');

function notFound(_req, res) {
  return errorResponse(res, { status: 404, message: 'Rute tidak ditemukan' });
}

module.exports = { notFound };
