const { logger } = require('../config/logger');

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.publicMessage || err.message || 'Server Error';
  let code = err.code && typeof err.code === 'string' ? err.code : null;
  let details = err.details || undefined;

  if (process.env.NODE_ENV === 'development') {
    console.error('Error:', err);
  }

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    statusCode = 404;
    message = 'Resource not found / Invalid ID format';
    code = 'NOT_FOUND';
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    message = `${field} already exists`;
    code = 'CONFLICT';
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map((val) => val.message).join(', ');
    code = 'VALIDATION_FAILED';
  }

  // Zod validation error
  if (err.name === 'ZodError' && Array.isArray(err.issues)) {
    statusCode = 400;
    details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      issue: issue.message,
    }));
    message = details.map((d) => (d.field ? `${d.field}: ${d.issue}` : d.issue)).join('; ') || 'Validation failed';
    code = 'VALIDATION_FAILED';
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid token';
    code = 'UNAUTHENTICATED';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token expired';
    code = 'UNAUTHENTICATED';
  }

  // Always log 5xx errors in production (structured, redacted via logger)
  if (statusCode >= 500) {
    logger.error('Unhandled server error', {
      requestId: req?.requestId || req?.correlationId || null,
      method: req?.method,
      path: req?.originalUrl || req?.url,
      statusCode,
      code,
      errorName: err?.name,
      errorMessage: err?.message,
      stack: err?.stack,
    });
  }

  // Never leak internal 5xx error text in production
  if (statusCode >= 500 && process.env.NODE_ENV === 'production' && !err.publicMessage) {
    message = 'Internal server error';
  }

  const dialect = req?.clientDialect || 'website';
  const requestId = req?.requestId || req?.correlationId || null;

  if (dialect === 'canonical') {
    return res.status(statusCode).json({
      success: false,
      error: {
        code: code || (statusCode >= 500 ? 'INTERNAL' : 'VALIDATION_FAILED'),
        message,
        ...(details ? { details } : {}),
      },
      meta: { requestId },
    });
  }

  if (dialect === 'android') {
    return res.status(statusCode).json({
      detail: message,
      error: message,
      ...(details ? { details } : {}),
    });
  }

  return res.status(statusCode).json({
    success: false,
    message,
    ...(code ? { code } : {}),
    ...(details ? { details } : {}),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

module.exports = errorHandler;
