const LOG_LEVELS = { error: 0, warn: 1, info: 2, debug: 3, silent: -1 };

const REDACT_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'authorization',
  'cookie',
  'set-cookie',
  'token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'authtoken',
  'auth_token',
  'keysecret',
  'clientsecret',
  'client_secret',
  'webhooksecret',
  'apikey',
  'api_key',
  'secret',
  'privatekey',
  'private_key',
  'otp',
  'pan',
  'aadhaar',
  'bankaccount',
  'razorpay_signature',
  'razorpaysignature',
  'x-razorpay-signature',
  'twofactorsecret',
  'resetpasswordtoken',
]);

function redactObject(value, depth = 0) {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((item) => redactObject(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACT_KEYS.has(k.toLowerCase())) {
        out[k] = '[Redacted]';
      } else {
        out[k] = redactObject(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function getCurrentLevel() {
  const name = String(process.env.LOG_LEVEL || 'info').toLowerCase();
  return LOG_LEVELS[name] !== undefined ? LOG_LEVELS[name] : 2;
}

function formatLog(level, message, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...redactObject(meta),
  };
  if (process.env.NODE_ENV !== 'production') {
    return JSON.stringify(entry, null, 2);
  }
  return JSON.stringify(entry);
}

const logger = {
  error(message, meta = {}) {
    if (getCurrentLevel() >= 0) console.error(formatLog('error', message, meta));
  },
  warn(message, meta = {}) {
    if (getCurrentLevel() >= 1) console.warn(formatLog('warn', message, meta));
  },
  info(message, meta = {}) {
    if (getCurrentLevel() >= 2) console.log(formatLog('info', message, meta));
  },
  debug(message, meta = {}) {
    if (getCurrentLevel() >= 3) console.log(formatLog('debug', message, meta));
  },
};

function sanitizeLoggedPath(rawUrl) {
  return String(rawUrl || '').replace(/([?&](?:token|ticket|code|key)=)[^&]+/gi, '$1[Redacted]');
}

function requestLogger(req, res, next) {
  const start = Date.now();
  const originalEnd = res.end;

  res.end = function (...args) {
    const duration = Date.now() - start;
    const logData = {
      requestId: req.requestId || req.correlationId,
      correlationId: req.correlationId,
      method: req.method,
      path: sanitizeLoggedPath(req.originalUrl || req.url),
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    };

    if (req.user) {
      logData.userId = req.user._id;
      logData.userRole = req.canonicalRole || req.user.role;
      if (req.user.collegeId) logData.collegeId = String(req.user.collegeId);
    }

    if (res.statusCode >= 500) {
      logger.error('Request failed', logData);
    } else if (res.statusCode >= 400) {
      logger.warn('Request error', logData);
    } else {
      logger.info('Request completed', logData);
    }

    originalEnd.apply(res, args);
  };

  next();
}

module.exports = { logger, requestLogger, redactObject, sanitizeLoggedPath };
