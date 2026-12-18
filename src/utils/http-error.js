class HttpError extends Error {
  constructor(status, message, meta = {}, exposeMessage = false) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.meta = meta;
    this.exposeMessage = exposeMessage;
  }
}

module.exports = { HttpError };
