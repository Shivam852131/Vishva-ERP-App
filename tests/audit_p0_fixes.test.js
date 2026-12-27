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

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
