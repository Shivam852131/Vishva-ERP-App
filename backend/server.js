require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const fs = require('fs');
const path = require('path');
const cluster = require('cluster');

const { connectDB, disconnectDB } = require('./config/db');
const { logger, requestLogger } = require('./config/logger');
const { buildCorsOptions, getTrustProxyHops, assertProductionCorsConfigured } = require('./config/cors');
const { createSocketServer } = require('./socket');
const User = require('./models/User');
const { generalLimiter } = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorMiddleware');
const correlationId = require('./middleware/correlationId');
const { dialectMiddleware } = require('./middleware/dialect');
const sanitize = require('./middleware/sanitize');
const { protect } = require('./middleware/auth');
const Upload = require('./models/Upload');
const { hasMasterKey } = require('./utils/encryption');
const { startAllJobs, stopAllJobs } = require('./jobs');

async function ensureSuperAdmin() {
  const email = process.env.SUPER_ADMIN_EMAIL;
  const password = process.env.SUPER_ADMIN_PASSWORD;

  if (!email || !password) {
    return;
  }

  const existing = await User.findOne({ email });
  if (existing) {
    return;
  }

  await User.create({
    name: 'Super Admin',
    email,
    password,
    role: 'superadmin',
    isActive: true,
  });

  logger.info(`Super admin bootstrapped: ${email}`);
}

const app = express();
const server = http.createServer(app);
const isProduction = process.env.NODE_ENV === 'production';
const frontendDir = path.resolve(__dirname, '../frontend');
const frontendIndex = path.join(frontendDir, 'index.html');
const corsOptions = buildCorsOptions();

// Socket.io Setup (fail-closed auth, dual role rooms, college/live/localshare guards)
const io = createSocketServer(server);

// Pass Socket.io to req so routes can use it
app.use((req, res, next) => {
  req.io = io;
  next();
});

// Middleware
app.disable('x-powered-by');
app.set('trust proxy', getTrustProxyHops());
app.use(compression({ level: 6, threshold: 1024 }));
app.use(correlationId);
app.use(dialectMiddleware());
app.use(cors(corsOptions));
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  // Allow Google Identity Services popups/iframes to exchange postMessage tokens safely
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  contentSecurityPolicy: isProduction ? {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com", "https://checkout.razorpay.com", "https://meet.jit.si", "https://8x8.vc", "https://accounts.google.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://accounts.google.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      connectSrc: ["'self'", "ws:", "wss:", "https://api.razorpay.com", "https://meet.jit.si", "https://8x8.vc", "https://accounts.google.com", "https://api.github.com"],
      frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com", "https://meet.jit.si", "https://8x8.vc", "https://accounts.google.com"],
      mediaSrc: ["'self'", "blob:", "data:", "https:"],
      workerSrc: ["'self'", "blob:"],
      manifestSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      // Clickjacking defence at the CSP layer (belt-and-braces with X-Frame-Options).
      frameAncestors: ["'self'"],
      // Blocks form-action hijacking (a page cannot silently POST our forms elsewhere).
      formAction: ["'self'"],
      upgradeInsecureRequests: isProduction ? [] : null,
    },
  } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
}));

// Razorpay webhooks need the untouched raw body for signature verification (website & Android paths).
const razorpayRawBody = express.raw({ type: ['application/json', 'application/*+json'], limit: '2mb' });
const razorpayWebhookHandler = (req, res, next) => {
  if (Buffer.isBuffer(req.body)) req.rawBody = req.body;
  return require('./controllers/razorpayWebhookController').handleRazorpayWebhook(req, res, next);
};
app.post('/api/razorpay/webhook', razorpayRawBody, razorpayWebhookHandler);
app.post('/api/webhooks/razorpay', razorpayRawBody, razorpayWebhookHandler);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(sanitize);
app.use(requestLogger);
app.use(generalLimiter);

// Deprecation header for legacy /api/ routes
app.use('/api', (req, res, next) => {
  res.setHeader('X-API-Deprecated', 'true');
  res.setHeader('X-API-Deprecation-Info', 'Use /api/v1/ instead');
  next();
});

// Serve uploaded files at /uploads
const uploadsDir = path.resolve(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Only these types are safe to render inline in the browser. Everything else is
// forced to download so an uploaded document can never be interpreted as active
// content (HTML / SVG / JS) on our own origin.
const INLINE_SAFE_UPLOAD_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf']);

// Sensitive document sub-directories must require authentication (Bearer JWT or
// short-lived ?ticket= download ticket) plus tenant ownership check.
const PRIVATE_UPLOAD_SUBDIRS = new Set(['resumes', 'assignments', 'messages', 'library', 'notes', 'temp']);

app.use('/uploads', async (req, res, next) => {
  const parts = String(req.path || '').split('/').filter(Boolean);
  const subdir = (parts[0] || '').toLowerCase();
  if (!PRIVATE_UPLOAD_SUBDIRS.has(subdir)) return next();

  return protect(req, res, async () => {
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      if (req.isSuperAdmin) return next();
      const lookupUrl = `/uploads/${parts.join('/')}`;
      const record = await Upload.findOne({ url: lookupUrl }).select('collegeId uploadedBy').lean();
      if (!record) {
        return res.status(403).json({ success: false, message: 'Access denied: unregistered private upload' });
      }
      const callerCollege = String(req.userCollegeId || req.user?.collegeId || '');
      const recordCollege = record.collegeId ? String(record.collegeId) : '';
      if (!callerCollege || recordCollege !== callerCollege) {
        return res.status(403).json({ success: false, message: 'Access denied: cross-tenant upload' });
      }
      if (subdir === 'resumes' && req.canonicalRole === 'student' && String(record.uploadedBy) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied: resume belongs to another user' });
      }
      return next();
    } catch {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }
  });
}, express.static(uploadsDir, {
  maxAge: isProduction ? '7d' : 0,
  etag: true,
  lastModified: true,
  dotfiles: 'deny',
  setHeaders(res, filePath) {
    // Never let a browser sniff the content type of an uploaded file.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const ext = path.extname(filePath).toLowerCase();
    if (!INLINE_SAFE_UPLOAD_EXTENSIONS.has(ext)) {
      res.setHeader('Content-Disposition', 'attachment');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    }
  },
}));

// Serve the React build with aggressive caching for static assets
const STATIC_MAX_AGE = isProduction ? '30d' : 0;
app.use(express.static(frontendDir, {
  maxAge: isProduction ? '1d' : 0,
  index: false,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', `public, max-age=${isProduction ? 31536000 : 0}, immutable`);
    } else if (filePath.match(/\.(js|mjs)$/)) {
      res.setHeader('Cache-Control', `public, max-age=${isProduction ? 31536000 : 0}, immutable`);
    } else if (filePath.match(/\.(png|jpg|jpeg|gif|webp|svg|ico)$/)) {
      res.setHeader('Cache-Control', `public, max-age=${isProduction ? 604800 : 0}`);
    } else if (filePath.match(/\.(woff2?|ttf|eot)$/)) {
      res.setHeader('Cache-Control', `public, max-age=${isProduction ? 31536000 : 0}, immutable`);
    }
  },
}));

// Serve robots.txt and sitemap.xml from root
const rootPublic = path.resolve(__dirname, '..');
app.get('/robots.txt', (req, res) => {
  res.sendFile(path.join(rootPublic, 'robots.txt'));
});
app.get('/sitemap.xml', (req, res) => {
  const frontendSitemap = path.join(frontendDir, 'sitemap.xml');
  const rootSitemap = path.join(rootPublic, 'sitemap.xml');
  res.sendFile(fs.existsSync(frontendSitemap) ? frontendSitemap : rootSitemap);
});

// ── Health check root alias ──────────────────────────
app.use('/health', require('./routes/health'));

// ── API v1 (preferred) ───────────────────────────────
app.use('/api/v1', require('./routes/v1'));

// ── Legacy /api/ routes (backward-compatible, with deprecation headers) ──
app.use('/api/public', require('./routes/public'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/super-admin', require('./routes/superAdmin'));
app.use('/api/college-admin', require('./routes/collegeAdmin'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/exams', require('./routes/exam'));
app.use('/api/assignments', require('./routes/assignment'));
app.use('/api/timetable', require('./routes/timetable'));
app.use('/api/fees', require('./routes/fee'));
app.use('/api/payment-config', require('./routes/paymentConfig'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/leave', require('./routes/leave'));
app.use('/api/hr', require('./routes/leave'));
app.use('/api/logistics', require('./routes/logistics'));
app.use('/api/transport', require('./routes/transport'));
app.use('/api/hostel', require('./routes/hostel'));
app.use('/api/hostels', require('./routes/hostel'));
app.use('/api/complaints', require('./routes/grievance'));
app.use('/api/live-classes', require('./routes/liveClasses'));
app.use('/api/academics', require('./modules/academicsRoutes'));
app.use('/api/notices', require('./modules/noticesRoutes'));
app.use('/api/communications', require('./modules/communicationsRoutes'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/notification-preferences', require('./routes/notificationPreferences'));
app.use('/api/config', require('./routes/config'));
app.use('/api/health', require('./routes/health'));
app.use('/api/upload', require('./routes/upload'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/subscriptions', require('./routes/subscription'));
app.use('/api/exam-generator', require('./routes/examGenerator'));
app.use('/api/grievances', require('./routes/grievance'));
app.use('/api/feedback', require('./routes/feedback'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/visitors', require('./routes/visitor'));
app.use('/api/library', require('./routes/library'));
app.use('/api/books', require('./routes/library'));
app.use('/api/verification', require('./routes/verification'));
app.use('/api/placements', require('./routes/placement'));
app.use('/api/placement', require('./routes/placement'));
app.use('/api/career', require('./modules/careerRoutes'));
app.use('/api/assessments', require('./modules/assessmentRoutes'));
app.use('/api/quizzes', require('./modules/quizRoutes'));
app.use('/api/placement-drives', require('./modules/placementDriveRoutes'));
app.use('/api/mentorship', require('./modules/mentorshipRoutes'));
app.use('/api/intelligence', require('./modules/intelligenceRoutes'));
app.use('/api/alumni', require('./routes/alumni'));
app.use('/api/events', require('./routes/event'));
app.use('/api/face', require('./routes/face'));
app.use('/api/campus', require('./modules/campusRoutes'));
app.use('/api/energy', require('./modules/energyRoutes'));
app.use('/api/notes', require('./modules/notesRoutes'));
app.use('/api/colleges', require('./routes/colleges'));
app.use('/api/admin/users', require('./routes/adminUsers'));
app.use('/api/admin/audit-log', require('./routes/adminAudit'));
app.use('/api/academic', require('./routes/academicStructure'));
app.use('/api/courses', require('./routes/courses'));
app.use('/api/admin/courses', require('./routes/courses'));
app.use('/api/dashboard', require('./routes/dashboard').dashboardRouter);
app.use('/api/analytics', require('./routes/dashboard').analyticsRouter);
app.use('/api/reminders', require('./routes/dashboard').remindersRouter);
app.use('/api/announcements', require('./routes/announcements'));
app.use('/api/classrooms', require('./routes/classroomsAndSchedules').classroomRouter);
app.use('/api/schedules', require('./routes/classroomsAndSchedules').scheduleRouter);
app.use('/api/generated-exams', require('./routes/generatedExamsAndQuestionBank').generatedExamsRouter);
app.use('/api/question-bank', require('./routes/generatedExamsAndQuestionBank').questionBankRouter);
app.use('/api/results', require('./routes/generatedExamsAndQuestionBank').resultsRouter);
app.use('/api/admin/attendance', require('./routes/attendanceFacade').adminAttendanceRouter);
app.use('/api/admin/notifications', require('./routes/attendanceFacade').adminNotificationsRouter);
app.use('/api/college-payments', require('./routes/paymentsAndroid').collegePaymentsRouter);
app.use('/api/admin/payments', require('./routes/paymentsAndroid').adminPaymentsRouter);
app.use('/api/subscription', require('./routes/paymentsAndroid').subscriptionAliasRouter);
app.use('/api/assets', require('./routes/campusOpsAndroid').assetsRouter);
app.use('/api/maintenance', require('./routes/campusOpsAndroid').maintenanceRouter);
app.use('/api/gatepass', require('./routes/campusOpsAndroid').gatepassRouter);
app.use('/api/gate-passes', require('./routes/campusOpsAndroid').gatepassRouter);
app.use('/api/canteen', require('./routes/campusOpsAndroid').canteenRouter);
app.use('/api/admission', require('./routes/campusOpsAndroid').admissionRouter);
app.use('/api/google', require('./routes/commsAndGoogle').googleRouter);
app.use('/api/chat', require('./routes/commsAndGoogle').chatRouter);
app.use('/api/localshare', require('./routes/commsAndGoogle').localShareRouter);
app.use('/api/twilio/whatsapp', require('./routes/commsAndGoogle').whatsappRouter);
app.use('/api/exam-prep', require('./routes/aiPrepCareer').examPrepRouter);
app.use('/api/skills', require('./routes/aiPrepCareer').skillsRouter);

// Enterprise Company ERP Suite (legacy alias; prefer /api/v1/company)
app.use('/api/company', require('./routes/company'));

// Fallback for frontend routing (SPA support)
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ success: false, message: 'API route not found' });
  }

  if (req.path.startsWith('/uploads')) {
    return res.status(404).send('File not found');
  }

  if (!fs.existsSync(frontendIndex)) {
    return res.status(404).send('Frontend assets not found.');
  }

  res.sendFile(frontendIndex);
});

// Global Error Handler
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    assertProductionCorsConfigured();
    if (isProduction && !hasMasterKey()) {
      logger.error('CRITICAL: MASTER_ENCRYPTION_KEY (or PAYMENT_ENCRYPTION_KEY) is not set. Payment config encryption/decryption will fail closed until configured.');
    }
    await connectDB();
    await ensureSuperAdmin();
    await startAllJobs();
    server.listen(PORT, () => {
      logger.info(`Worker ${cluster.isWorker ? cluster.worker.id : 'master'} running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
    });
  } catch (error) {
    logger.error('Server startup failed', { error: error.message });
    process.exit(1);
  }
}

// Graceful Shutdown
async function shutdown(signal) {
  logger.info(`${signal} received. Closing Vishva ERP API...`);
  stopAllJobs();
  server.close(async () => {
    await disconnectDB();
    logger.info('Server closed gracefully');
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 15000).unref();
}

// Start server only when running directly (not as Vercel serverless or in-process tests)
const isVercel = process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME;
if (!isVercel && process.env.DISABLE_AUTO_START !== 'true') {
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('unhandledRejection', (error) => {
    logger.error('Unhandled promise rejection', { error: error.message, stack: error.stack });
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error: error.message, stack: error.stack });
    process.exit(1);
  });

  startServer();
}

app.server = server;
app.io = io;
app.startServer = startServer;

// Export for Vercel serverless
module.exports = app;
