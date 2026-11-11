require('express-async-errors');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const pino = require('pino');
const pinoHttp = require('pino-http');
const { REDACT_OPTIONS } = require('./logRedaction');

const compression = require('compression');
const { authMiddleware } = require('./auth');
const { sendError } = require('./utils');

const authRoutes = require('./routes/auth');
const { router: dashboardRoutes } = require('./routes/dashboard');
const academicsRoutes = require('./routes/academics');
const { createAcademicRouter } = require('./routes/academic-structure');
const { createAttendanceRouter } = require('./routes/attendance');
const { createAttendanceAnalyticsRouter } = require('./routes/attendance-analytics');
const { createFeesRouter } = require('./routes/fees');
const { createNotificationsRouter } = require('./routes/notifications');
const { createChatRouter } = require('./routes/chat');
const libraryRoutes = require('./routes/library');
const { createCampusRouter } = require('./routes/campus');
const adminUsersRoutes = require('./routes/admin-users');
const adminAuditRoutes = require('./routes/admin-audit');
const adminPaymentsRoutes = require('./routes/admin-payments');
const collegesRoutes = require('./routes/colleges');
const { router: paymentConfigRoutes } = require('./routes/payment-config');
const collegePaymentsRoutes = require('./routes/college-payments');
const { createWebhookRouter } = require('./routes/webhooks');
const { createAiRouter } = require('./routes/ai');
const twilioRoutes = require('./routes/twilio');
const { createLiveClassesRouter } = require('./routes/live-classes');
const { createPlacementRouter } = require('./routes/placement');
const { createAssessmentsRouter } = require('./routes/assessments');
const { createMentorshipRouter } = require('./routes/mentorship');
const { createSkillsRouter, createCareerRouter } = require('./routes/skills');
const uploadRoutes = require('./routes/upload');
const { createLocalShareRouter } = require('./routes/localshare');
const { createExamPrepRouter } = require('./routes/exam-prep');
const { createReportsRouter } = require('./routes/reports');
const gatepassRoutes = require('./routes/gatepass');
const canteenRoutes = require('./routes/canteen');
const admissionRoutes = require('./routes/admission');
const { createGoogleRouter } = require('./routes/google');
const { startSheetSyncWorker } = require('./services/googleSheets');

// SEC-014 (Phase 7.2): CORS allow-list parsing + production fail-fast.
// `CORS_ORIGINS` is a comma-separated list of exact browser origins
// (e.g. "https://app.example.com,https://staging.example.com").
function parseCorsOrigins(envValue = process.env.CORS_ORIGINS) {
  return String(envValue || '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
}

// In production an empty allow-list is a misconfiguration: the fallback
// (`origin: true`) would reflect any origin WITH credentials. Refuse to
// start instead — checked here AND at the top of server.js's main() so a
// cluster primary fails before it can fork crash-looping workers.
function assertProductionCorsConfigured() {
  if (process.env.NODE_ENV !== 'production') return;
  if (parseCorsOrigins().length) return;
  throw new Error(
    'CORS_ORIGINS is empty in production — refusing to start (SEC-014). '
      + 'Set CORS_ORIGINS to a comma-separated list of allowed browser origins '
      + '(e.g. https://app.example.com) and restart.',
  );
}

// Phase 7.7: `opts.logStream` is a test seam — it lets log-redaction.test.js
// capture the app's real log output and assert no token reaches it. Omitting
// it keeps pino's default stdout destination.
function createApp(io, opts = {}) {
  const logger = pino({ level: process.env.LOG_LEVEL || 'info', redact: REDACT_OPTIONS }, opts.logStream);
  const app = express();

  // Trust exactly one proxy hop so `req.ip` — and therefore every rate limiter —
  // resolves to the real client instead of the proxy. Without this, Express keeps
  // the default `false`, all users share one bucket (10 logins / 15 min for the
  // whole deployment) and express-rate-limit logs ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
  // NEVER set this to `true`: that lets anyone spoof X-Forwarded-For and bypass
  // every IP-based limiter (ERR_ERL_PERMISSIVE_TRUST_PROXY).
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
  // Phase 10.1 (security hardening): the hop count is now CLAMPED to
  // [0, 3]. An unbounded value (e.g. TRUST_PROXY_HOPS=1000) made Express
  // trust the whole X-Forwarded-For chain, so `req.ip` became
  // attacker-controlled and every IP-keyed rate limiter (login, OTP, API)
  // could be bypassed with a forged header. 1 is correct behind Render's
  // single proxy; a directly exposed service must set 0.
  app.set('trust proxy', Number.isFinite(proxyHops) ? Math.min(Math.max(proxyHops, 0), 3) : 1);

  const corsOrigins = parseCorsOrigins();
  // SEC-014 (Phase 7.2): fail fast — an empty allow-list in production would
  // otherwise fall through to `origin: true`, reflecting ANY origin WITH
  // credentials. The mobile app is not CORS-bound, so an empty production
  // value is always a misconfiguration, never a legitimate need.
  assertProductionCorsConfigured();

  if (!corsOrigins.length) {
    logger.warn('CORS_ORIGINS is not set — allowing all origins. Set CORS_ORIGINS in production.');
  }

  app.use(helmet());
  app.use(compression());
  app.use(cors({ origin: corsOrigins.length ? corsOrigins : true, credentials: true }));

  app.use('/api/webhooks/razorpay', express.raw({ type: 'application/json' }));
  app.use(express.json({ limit: '10mb' }));
  app.use(pinoHttp({ logger, autoLogging: { ignore: req => req.url === '/health' } }));

  app.get('/', (_req, res) => {
    res.json({ service: 'Vishva ERP API', version: '1.0.0', health: '/health', docs: '/api' });
  });

  app.get('/health', (_req, res) => {
    const getMl = app.get('mlStatus');
    const ml = getMl ? getMl() : { loaded: false, loading: false };
    res.json({
      ok: true,
      service: 'vishva-erp-backend',
      time: new Date().toISOString(),
      ml: { modelsLoaded: ml.loaded, modelsLoading: ml.loading },
    });
  });

  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false });
  const registerLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });
  const googleAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many Google sign-in attempts. Please try again later.' } });
  const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });
  const whatsappLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many WhatsApp requests. Please try again later.' } });
  const aiLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many AI requests. Please slow down.' } });

  // OTP endpoints are public (they predate auth) and trigger paid WhatsApp/SMS,
  // so they need their own tight limit. Previously they fell through to the
  // 300/min global limiter (SEC-007). Keyed per phone number, falling back to IP.
  //
  // Phase 10.1 (security hardening): the key used the RAW body value while
  // the route normalises the number to its last 10 digits — so
  // "9876543210", "+919876543210", "09876543210" and "98 765 43210" were
  // four different buckets for ONE number (the cap was bypassable), and
  // because a phone is always present the IP never entered the key at all
  // (one IP could trigger 300 paid messages a minute, each to a different
  // number). The key is now built from the NORMALISED number, and a second
  // per-IP limiter caps the "many different numbers" pattern.
  const normalizedPhoneKey = (req) => {
    const digits = String((req.body && req.body.phone) || '').replace(/\D/g, '');
    const phone = digits.length > 10 ? digits.slice(-10) : digits;
    return phone || String(req.ip || '');
  };
  const otpSendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => `send-otp:${normalizedPhoneKey(req)}`,
    message: { detail: 'Too many OTP requests for this number. Please try again later.' },
  });
  const otpSendIpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => `send-otp-ip:${String(req.ip || '')}`,
    message: { detail: 'Too many OTP requests from this device. Please try again later.' },
  });
  const otpVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => `verify-otp:${normalizedPhoneKey(req)}`,
    message: { detail: 'Too many verification attempts. Please try again later.' },
  });

  app.use('/api/auth/login', loginLimiter);
  app.use('/api/auth/register', registerLimiter);
  app.use('/api/auth/google', googleAuthLimiter);
  app.use('/api/auth/send-otp', otpSendLimiter);
  app.use('/api/auth/send-otp', otpSendIpLimiter);
  app.use('/api/auth/verify-otp', otpVerifyLimiter);
  app.post('/api/localshare/sessions', rateLimit({ windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { detail: 'Too many sessions. Please try again later.' } }));

  // Phase 10.1 (security hardening): the webhook router is mounted BEFORE
  // the global API limiter. It is a machine-to-machine delivery from
  // Razorpay's shared egress IP; inside the human-traffic bucket it could
  // be throttled together with human traffic (a dropped confirmation means
  // a fee that stays unpaid until a retry). The route is unauthenticated
  // but HMAC-verified, and it has its own raw-body requirement — so it does
  // not need the API limiter, and it must not be starved by it.
  app.use('/api', createWebhookRouter(io));

  app.use('/api', apiLimiter);

  app.use('/api', authMiddleware);

  app.use('/api', authRoutes);
  app.use('/api', dashboardRoutes);
  app.use('/api', academicsRoutes);
  app.use('/api', createAcademicRouter());
  app.use('/api', createAttendanceRouter(io));
  app.use('/api', createAttendanceAnalyticsRouter(io));
  app.use('/api', createFeesRouter(io));
  app.use('/api', createNotificationsRouter(io));
  app.use('/api/chat', createChatRouter(io));
  app.use('/api/library', libraryRoutes);
  app.use('/api', createCampusRouter(io));
  app.use('/api/admin/users', adminUsersRoutes);
  app.use('/api/admin/audit-log', adminAuditRoutes);
  app.use('/api/admin/payments', adminPaymentsRoutes);
  app.use('/api', collegesRoutes);
  app.use('/api', paymentConfigRoutes);
  app.use('/api', collegePaymentsRoutes);
  app.use('/api/ai', aiLimiter, createAiRouter(io));
  app.use('/api/twilio/whatsapp', whatsappLimiter);
  app.use('/api', twilioRoutes);
  app.use('/api/live-classes', createLiveClassesRouter(io));
  app.use('/api/placement', createPlacementRouter(io));
  app.use('/api/assessments', createAssessmentsRouter(io));
  app.use('/api/mentorship', createMentorshipRouter(io));
  app.use('/api/skills', createSkillsRouter(io));
  app.use('/api/career', createCareerRouter(io));

  app.use('/api', uploadRoutes);
  app.use('/api', createLocalShareRouter(io));
  app.use('/api/exam-prep', createExamPrepRouter(io));
  app.use('/api', createReportsRouter());
  app.use('/api/gatepass', gatepassRoutes);
  app.use('/api/canteen', canteenRoutes);
  app.use('/api/admission', admissionRoutes);
  app.use('/api', createGoogleRouter(io));
  startSheetSyncWorker();
  app.use('/api', (_req, res) => {
    sendError(res, 'Route not found.', 404);
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    (req.log || logger).error({ err }, 'Unhandled request error');
    if (res.headersSent) return;
    sendError(res, err.publicMessage || 'Internal server error.', err.status || 500);
  });

  return app;
}

module.exports = { createApp, parseCorsOrigins, assertProductionCorsConfigured };
