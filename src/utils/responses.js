function successResponse(res, { status = 200, message = 'OK', data = {}, meta = {} } = {}) {
  return res.status(status).json({ success: true, message, data, meta });
}

function errorResponse(res, { status = 500, message = 'Terjadi kesalahan', data = null, meta = {} } = {}) {
  return res.status(status).json({ success: false, message, data, meta });
}

module.exports = { successResponse, errorResponse };
