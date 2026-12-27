'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

async function run(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

async function main() {
  console.log('\nAudit P0 Fixes Verification\n');

  await run('csvSafe neutralizes formula prefixes and quotes commas/quotes', () => {
    const { safeCsvCell, safeCsvRow, safeCsvFilename } = require('../backend/utils/csvSafe');
    assert.strictEqual(safeCsvCell('=CMD()'), '"\'=CMD()"');
    assert.strictEqual(safeCsvCell('+1+2'), '"\'+1+2"');
    assert.strictEqual(safeCsvCell('-2+3'), '"\'-2+3"');
    assert.strictEqual(safeCsvCell('@SUM(A1)'), '"\'@SUM(A1)"');
    assert.strictEqual(safeCsvCell('\tcmd'), '"\'\tcmd"');
    assert.strictEqual(safeCsvCell('\rcmd'), '"\'\rcmd"');
    assert.strictEqual(safeCsvCell('Doe, "Jane"'), '"Doe, ""Jane"""');
    assert.strictEqual(safeCsvCell(null), '""');
    assert.strictEqual(safeCsvRow(['a', '=1']), '"a","\'=1"');
    assert.strictEqual(safeCsvFilename('bad/name;csv', 'x.csv'), 'bad_name_csv.csv');
  });

  await run('All 10 CSV export handlers use safeCsvCell/safeCsvRow', () => {
    const files = [
      'backend/controllers/attendanceController.js',
      'backend/controllers/eventController.js',
      'backend/controllers/examController.js',
      'backend/controllers/feeController.js',
      'backend/controllers/leaveController.js',
      'backend/controllers/libraryController.js',
      'backend/controllers/logisticsController.js',
      'backend/controllers/placementController.js',
      'backend/controllers/visitorController.js',
      'backend/routes/attendanceFacade.js',
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert(content.includes('utils/csvSafe'), `${rel} must use utils/csvSafe`);
    }
  });

  await run('claimPayment exports releasePaymentClaim', () => {
    const mod = require('../backend/services/payment/claimPayment');
    assert.strictEqual(typeof mod.claimPayment, 'function');
    assert.strictEqual(typeof mod.releasePaymentClaim, 'function');
  });

  await run('feeController disables unguarded sandbox fallback', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/controllers/feeController.js'), 'utf8');
    assert(src.includes("process.env.NODE_ENV !== 'production' && process.env.ALLOW_SANDBOX_PAYMENTS === 'true'"));
    assert(!src.includes('catch (err) {\n      isSandbox = true;') && !src.includes('catch (err) {\r\n      isSandbox = true;'));
    assert(src.includes('Sandbox payment orders are disabled in this environment'));
    assert(src.includes('releasePaymentClaim'));
  });

  await run('paymentsAndroid enforces student ownership, order binding, and atomic refund lock', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/routes/paymentsAndroid.js'), 'utf8');
    assert(src.includes('confirmRazorpayPayment'));
    assert(src.includes('releasePaymentClaim'));
    assert(src.includes("refundStatus: { $nin: ['pending', 'created', 'processed'] }"));
    assert(src.includes('Fee ID is required for student payment verification.'));
    assert(src.includes('!fee.razorpayOrderId || String(fee.razorpayOrderId) !== String(razorpayOrderId)'));
  });

  await run('razorpayWebhookController handles malformed JSON, missing collegeId, claim release, and refund revert', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/controllers/razorpayWebhookController.js'), 'utf8');
    assert(src.includes('Malformed JSON webhook payload'));
    assert(src.includes('Missing college scope on webhook event'));
    assert(src.includes('releasePaymentClaim(paymentEntity.id)'));
    assert(src.includes('expectedPaise !== capturedPaise'));
    assert(src.includes("fee.status = fee.paidAmount <= 0 ? 'pending'"));
  });

  await run('payment-gateway blocks silent sandbox checkout off localhost', () => {
    const src = fs.readFileSync(path.join(ROOT, 'frontend/live/payment-gateway.js'), 'utf8');
    assert(src.includes("['localhost', '127.0.0.1'].includes(window.location.hostname)"));
  });

  await run('emailService escapes HTML interpolations and validates reset URL scheme', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/services/emailService.js'), 'utf8');
    assert(src.includes('function escapeHtml(value)'));
    assert(src.includes('function safeHref(url)'));
    assert(src.includes('safeHref(resetUrl)'));
    assert(src.includes('escapeHtml(name'));
    assert(src.includes('escapeHtml(otpCode)'));
  });

  await run('User model hides twoFactorSecret and resetPasswordToken', () => {
    const User = require('../backend/models/User');
    assert.strictEqual(User.schema.path('twoFactorSecret').options.select, false);
    assert.strictEqual(User.schema.path('resetPasswordToken').options.select, false);
    const doc = new User({
      name: 'Test',
      email: 'test@example.com',
      password: 'Password@123',
      twoFactorSecret: 'SECRET',
      resetPasswordToken: 'HASH',
      resetPasswordExpire: new Date(),
    });
    const json = doc.toJSON();
    assert.strictEqual(json.twoFactorSecret, undefined);
    assert.strictEqual(json.resetPasswordToken, undefined);
    assert.strictEqual(json.resetPasswordExpire, undefined);
  });

  await run('fileService enforces UPLOAD_DIR + path.sep boundary', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/services/fileService.js'), 'utf8');
    assert(src.includes('uploadRoot + path.sep'));
    assert(src.includes('UPLOAD_DIR + path.sep'));
  });

  await run('upload.js aborts oversized CSVs instead of truncating', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/middleware/upload.js'), 'utf8');
    assert(src.includes('CSV file exceeds maximum allowed size'));
    assert(src.includes("err.code = 'LIMIT_FILE_SIZE'"));
  });

  await run('Web & mobile crash fixes are in place', () => {
    const shared = fs.readFileSync(path.join(ROOT, 'frontend/js/shared.js'), 'utf8');
    assert(!shared.includes('formatters.timeAgo'));
    assert(shared.includes('dateHelpers.timeAgo'));

    const profile = fs.readFileSync(path.join(ROOT, 'frontend/js/profile-page.js'), 'utf8');
    assert(profile.includes("v !== $('fCurPwd').value"));

    const verifyCtrl = fs.readFileSync(path.join(ROOT, 'backend/controllers/verificationController.js'), 'utf8');
    assert(verifyCtrl.includes('createTotpSecret(identity, label || req.user.name)'));

    const ui = fs.readFileSync(path.join(ROOT, 'frontend/src/ui.tsx'), 'utf8');
    assert(ui.includes('t.key ?? t.id'));
    assert(!ui.includes('accessibilityLabel={`label`}'));

    assert(!fs.readFileSync(path.join(ROOT, 'frontend/app/whatsapp.tsx'), 'utf8').includes("'/qr'"));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/app/hostel.tsx'), 'utf8').includes("'/dashboard/parent'"));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/app/library.tsx'), 'utf8').includes("'/dashboard/parent'"));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/app/transport.tsx'), 'utf8').includes("'/dashboard/parent'"));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/app/canteen.tsx'), 'utf8').includes('walletData?.balance ?? 0'));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/app/attendance.tsx'), 'utf8').includes('bgAutoEnabledRef.current'));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/app/attendance-advanced.tsx'), 'utf8').includes('bgAutoEnabledRef.current'));
    assert(fs.readFileSync(path.join(ROOT, 'backend/routes/commsAndGoogle.js'), 'utf8').includes("liveClassesExtRouter.delete('/:id'"));
    assert(fs.existsSync(path.join(ROOT, 'frontend/pages/reset-password.html')));
  });

  await run('Deployment configs and headers are fixed', () => {
    assert(fs.existsSync(path.join(ROOT, '.vercelignore')));
    const vi = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8');
    assert(vi.includes('frontend/android/'));
    assert(vi.includes('**/*.keystore'));

    const dc = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
    assert(dc.includes('dockerfile: Dockerfile'));
    assert(dc.includes('uploads_data:/app/backend/uploads'));
    assert(dc.includes('MASTER_ENCRYPTION_KEY:'));
    assert(!dc.includes('password123'));
    assert(!dc.includes('SuperAdmin@123'));

    const render = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
    assert(render.includes('MASTER_ENCRYPTION_KEY'));
    assert(render.includes('TRUST_PROXY_HOPS'));

    const nginx = fs.readFileSync(path.join(ROOT, 'nginx.conf'), 'utf8');
    assert(nginx.includes('camera=(self), microphone=(self), geolocation=()'));
    assert(nginx.includes('location = /service-worker.js'));
    assert(nginx.includes('private, no-store'));
    assert(nginx.includes('Content-Security-Policy'));

    const rootVercel = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
    assert(rootVercel.includes('Content-Security-Policy'));
    assert(rootVercel.includes('/service-worker.js'));

    const dep = fs.readFileSync(path.join(ROOT, '.github/dependabot.yml'), 'utf8');
    assert(dep.includes('directory: /'));

    const server = fs.readFileSync(path.join(ROOT, 'backend/server.js'), 'utf8');
    assert(server.includes("path.join(frontendDir, 'sitemap.xml')"));
    assert(!server.includes('frontend-react/dist'));

    const v1 = fs.readFileSync(path.join(ROOT, 'backend/routes/v1.js'), 'utf8');
    assert(v1.includes("router.use('/payment-config'"));

    const pkg = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8');
    assert(!pkg.includes('frontend-react'));
  });

  await run('Phase 2 hardening: logging, AI, Google sync, WhatsApp, jobs, email, uploads, legal, mobile', () => {
    const errMw = fs.readFileSync(path.join(ROOT, 'backend/middleware/errorMiddleware.js'), 'utf8');
    assert(errMw.includes("logger.error('Unhandled server error'"));

    const logger = require('../backend/config/logger');
    const redacted = logger.redactObject({ apiKey: 'secret1', otp: '123456', aadhaar: '1234', ok: 'yes' });
    assert.strictEqual(redacted.apiKey, '[Redacted]');
    assert.strictEqual(redacted.otp, '[Redacted]');
    assert.strictEqual(redacted.aadhaar, '[Redacted]');
    assert.strictEqual(redacted.ok, 'yes');

    const aiSrc = fs.readFileSync(path.join(ROOT, 'backend/services/aiService.js'), 'utf8');
    assert(aiSrc.includes('AbortSignal.timeout(30000)'));
    assert(!aiSrc.includes('Conceptual Accuracy (9/10)'));
    assert(aiSrc.includes('GEMINI_RETRY_PRIMARY_MS'));

    const gsync = fs.readFileSync(path.join(ROOT, 'backend/services/googleSyncService.js'), 'utf8');
    assert(!gsync.includes("item.status = 'synced';"));
    assert(gsync.includes('query.collegeId = cid'));

    const wa = fs.readFileSync(path.join(ROOT, 'backend/services/whatsappService.js'), 'utf8');
    assert(wa.includes('success: recipients.length === 0 || sent > 0'));
    assert(wa.includes('statuses'));

    const jobs = fs.readFileSync(path.join(ROOT, 'backend/jobs/index.js'), 'utf8');
    assert(jobs.includes('stopAllJobs();'));
    const server = fs.readFileSync(path.join(ROOT, 'backend/server.js'), 'utf8');
    assert(!server.includes('if (!cluster.isWorker)'));

    const email = fs.readFileSync(path.join(ROOT, 'backend/services/emailService.js'), 'utf8');
    assert(email.includes('process.env.SMTP_HOST'));
    assert(email.includes('skipped: false'));

    const uploadCtrl = fs.readFileSync(path.join(ROOT, 'backend/controllers/uploadController.js'), 'utf8');
    assert(!uploadCtrl.includes('fs.readFileSync'));
    assert(uploadCtrl.includes('verifyMagicBytes(req.file.path, req.file.mimetype)'));

    const uploadMw = fs.readFileSync(path.join(ROOT, 'backend/middleware/upload.js'), 'utf8');
    assert(uploadMw.includes("mimetype === 'image/webp'"));

    assert(fs.existsSync(path.join(ROOT, 'frontend/pages/legal/terms.html')));
    assert(fs.existsSync(path.join(ROOT, 'frontend/pages/legal/refund.html')));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/pages/legal/privacy.html'), 'utf8').includes('Biometric'));
    assert(fs.readFileSync(path.join(ROOT, 'frontend/pages/register.html'), 'utf8').includes('./legal/terms.html'));
    assert(!fs.readFileSync(path.join(ROOT, 'frontend/pages/login.html'), 'utf8').includes('SuperAdmin@123'));
    assert(!fs.readFileSync(path.join(ROOT, 'frontend/pages/login.html'), 'utf8').includes('window.prompt'));

    const shared = fs.readFileSync(path.join(ROOT, 'frontend/js/shared.js'), 'utf8');
    assert(shared.includes('getSafeRedirectUrl(item.link'));
    assert(shared.includes('${escapeHTML(message)}'));
    assert(shared.includes('${escapeHTML(title)}'));

    const cam = fs.readFileSync(path.join(ROOT, 'frontend/src/native/camera.tsx'), 'utf8');
    assert(cam.includes('outputs={onBarcodeScanned ? [photoOutput, objectOutput] : [photoOutput]}'));
    assert(cam.includes('visionPerm.requestPermission()'));

    const selfie = fs.readFileSync(path.join(ROOT, 'frontend/app/selfie.tsx'), 'utf8');
    assert(!selfie.includes('confidence: 85'));
    assert(!selfie.includes('Spoof: Clear'));

    const checker = fs.readFileSync(path.join(ROOT, 'frontend/app/assignment-checker.tsx'), 'utf8');
    assert(!checker.includes("content: '...'"));

    const adm = fs.readFileSync(path.join(ROOT, 'frontend/app/admission.tsx'), 'utf8');
    assert(!adm.includes("|| 'ADM-883921'"));
    assert(adm.includes('/admission/status?'));
  });

  await run('Phase 3 hardening: workflows, CodeQL, NetInfo banner, location perms, and honest web saves', () => {
    const codeql = fs.readFileSync(path.join(ROOT, '.github/workflows/codeql.yml'), 'utf8');
    assert(!codeql.includes('language: java-kotlin'));
    assert(!codeql.includes('language: swift'));

    for (const wf of ['security.yml', 'backend-ci.yml', 'e2e.yml', 'migration-check.yml', 'secret-scan.yml']) {
      const yml = fs.readFileSync(path.join(ROOT, '.github/workflows', wf), 'utf8');
      assert(yml.includes('contents: read'), `${wf} must declare permissions contents: read`);
      assert(yml.includes('persist-credentials: false'), `${wf} must set persist-credentials: false`);
      if (wf !== 'secret-scan.yml') {
        assert(yml.includes('node-version: 20'), `${wf} must pin node-version: 20`);
      }
    }

    const nb = fs.readFileSync(path.join(ROOT, 'frontend/src/components/NetworkBanner.tsx'), 'utf8');
    assert(nb.includes('@react-native-community/netinfo'));
    assert(!nb.includes('#DC2626'));

    const loc = fs.readFileSync(path.join(ROOT, 'frontend/src/native/location.ts'), 'utf8');
    assert(loc.includes('ACCESS_BACKGROUND_LOCATION'));
    assert(loc.includes('const fg = await requestAndroidPermissions(LOCATION_PERMISSIONS)'));

    assert(!fs.readFileSync(path.join(ROOT, 'frontend/pages/faculty/assignments.html'), 'utf8').includes('Assignment created and published!'));
    assert(!fs.readFileSync(path.join(ROOT, 'frontend/pages/faculty/timetable.html'), 'utf8').includes('saved (local mode)'));
    assert(!fs.readFileSync(path.join(ROOT, 'frontend/pages/college-admin/sustainability.html'), 'utf8').includes('/* demo mode */'));
    const pl = fs.readFileSync(path.join(ROOT, 'frontend/pages/student/placements.html'), 'utf8');
    assert(!pl.includes('      loadFallbackJobs();'));
    assert(!pl.includes('      loadFallbackApplications();'));
  });

  await run('Phase 4 hardening: private /uploads auth, face AND/lockout/subject, auth tokenVersion, sub guard, headers, cache', () => {
    const server = fs.readFileSync(path.join(ROOT, 'backend/server.js'), 'utf8');
    assert(server.includes('PRIVATE_UPLOAD_SUBDIRS'));
    assert(server.includes('cross-tenant upload'));

    const face = fs.readFileSync(path.join(ROOT, 'backend/controllers/faceController.js'), 'utf8');
    assert(face.includes('bestDistance < VERIFY_THRESHOLD && bestSimilarity > 0.7'));
    assert(face.includes('isValidDescriptor(descriptor)'));
    assert(face.includes('Subject.findOne({ _id: subjectId, collegeId })'));

    const auth = fs.readFileSync(path.join(ROOT, 'backend/middleware/auth.js'), 'utf8');
    assert(auth.includes('if (jwtVersion !== dbVersion)'));

    const sub = fs.readFileSync(path.join(ROOT, 'backend/services/subscriptionService.js'), 'utf8');
    assert(sub.includes("process.env.NODE_ENV !== 'test' || !plan"));

    const rzp = fs.readFileSync(path.join(ROOT, 'backend/services/razorpayService.js'), 'utf8');
    assert(rzp.includes('hashedCacheKey'));
    assert(rzp.includes('MAX_RZP_CACHE'));

    const pc = fs.readFileSync(path.join(ROOT, 'backend/routes/paymentConfig.js'), 'utf8');
    assert(pc.includes("router.delete('/'"));

    assert(!fs.readFileSync(path.join(ROOT, 'frontend/pages/student/assignments.html'), 'utf8').includes('studentAssignments = MOCK_STUDENT_ASSIGNMENTS'));
    assert(!fs.readFileSync(path.join(ROOT, 'frontend/pages/student/timetable.html'), 'utf8').includes('timetableSlots = MOCK_STUDENT_TIMETABLE'));
  });

  await run('RapidAPI Email OTP provider works cleanly with mocked fetch and no hardcoded secrets', async () => {
    const emailSvc = require('../backend/services/emailService');
    const origKey = process.env.RAPIDAPI_EMAIL_OTP_KEY;
    const origHost = process.env.RAPIDAPI_EMAIL_OTP_HOST;
    const origFetch = global.fetch;

    try {
      delete process.env.RAPIDAPI_EMAIL_OTP_KEY;
      delete process.env.RAPIDAPI_KEY;
      assert.strictEqual(emailSvc.isRapidApiEmailOtpConfigured(), false);
      const skipped = await emailSvc.sendRapidApiOtp('user@example.com');
      assert.strictEqual(skipped.skipped, true);

      process.env.RAPIDAPI_EMAIL_OTP_KEY = 'dummy-test-key-never-real';
      process.env.RAPIDAPI_EMAIL_OTP_HOST = 'https://evil.invalid/steal';
      assert.strictEqual(emailSvc.getRapidApiEmailOtpConfig().host, 'email-otp-provider.p.rapidapi.com');

      const calls = [];
      global.fetch = async (url, init) => {
        calls.push({ url, init });
        if (String(url).endsWith('/send_otp')) {
          return { ok: true, status: 200, json: async () => ({ status: 'success', message: 'OTP sent' }) };
        }
        return { ok: true, status: 200, json: async () => ({ verified: true }) };
      };

      const sent = await emailSvc.sendRapidApiOtp('User@Example.com');
      assert.strictEqual(sent.success, true);
      assert.strictEqual(calls[0].url, 'https://email-otp-provider.p.rapidapi.com/send_otp');
      assert.strictEqual(calls[0].init.headers['x-rapidapi-host'], 'email-otp-provider.p.rapidapi.com');

      const verified = await emailSvc.verifyRapidApiOtp('user@example.com', '123456');
      assert.strictEqual(verified.success, true);
      assert.strictEqual(verified.providerError, false);

      global.fetch = async () => ({ ok: false, status: 503, json: async () => ({ message: 'down' }) });
      const errRes = await emailSvc.verifyRapidApiOtp('user@example.com', '123456');
      assert.strictEqual(errRes.success, false);
      assert.strictEqual(errRes.providerError, true);

      // Schema fallback test: 422 on { email } retries with { company_name, recipient_email, expire, OTP }
      const retryBodies = [];
      global.fetch = async (url, init) => {
        retryBodies.push(JSON.parse(init.body));
        if (retryBodies.length === 1) return { ok: false, status: 422, json: async () => ({ detail: 'recipient_email required' }) };
        return { ok: true, status: 200, json: async () => ({ status: 'success' }) };
      };
      const fallbackSent = await emailSvc.sendRapidApiOtp('user@example.com', '654321');
      assert.strictEqual(fallbackSent.success, true);
      assert.strictEqual(retryBodies.length, 2);
      assert.strictEqual(retryBodies[1].recipient_email, 'user@example.com');
      assert.strictEqual(retryBodies[1].OTP, 654321);

      const authSrc = fs.readFileSync(path.join(ROOT, 'backend/controllers/authController.js'), 'utf8');
      assert(authSrc.includes('RAPIDAPI_OTP_MARKER'));
      assert(authSrc.includes('if (!result.success && isRapidApiEmailOtpConfigured())'));
      assert(fs.readFileSync(path.join(ROOT, 'backend/services/emailService.js'), 'utf8').includes('connectionTimeout: 10000'));
      assert(!/x-rapidapi-key['"]?\s*:\s*['"][A-Za-z0-9]{16,}/i.test(fs.readFileSync(path.join(ROOT, 'backend/services/emailService.js'), 'utf8')));
    } finally {
      global.fetch = origFetch;
      if (origKey === undefined) delete process.env.RAPIDAPI_EMAIL_OTP_KEY;
      else process.env.RAPIDAPI_EMAIL_OTP_KEY = origKey;
      if (origHost === undefined) delete process.env.RAPIDAPI_EMAIL_OTP_HOST;
      else process.env.RAPIDAPI_EMAIL_OTP_HOST = origHost;
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
