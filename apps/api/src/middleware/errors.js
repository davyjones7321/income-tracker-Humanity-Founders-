export class ApiError extends Error {
  constructor(status, message, code = 'request_error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function notFound(req, res) {
  res.status(404).json({
    error: { message: `No route for ${req.method} ${req.originalUrl}`, code: 'not_found' },
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) {
    return res.status(error.status).json({ error: { message: error.message, code: error.code } });
  }
  if (error?.name === 'MulterError') {
    const message =
      error.code === 'LIMIT_FILE_SIZE'
        ? 'That file is too large. Upload a PDF under 10 MB.'
        : 'We could not read that upload. Try a PDF bank statement.';
    return res.status(400).json({ error: { message, code: 'upload_error' } });
  }
  if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({
      error: { message: error.expose ? error.message : 'That request could not be read.', code: 'bad_request' },
    });
  }
  console.error('[api] unhandled error', error);
  res.status(500).json({ error: { message: 'Something went wrong on our side.', code: 'internal' } });
}
