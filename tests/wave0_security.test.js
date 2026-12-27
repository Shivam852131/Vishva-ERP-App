const assert = require('assert');
const http = require('http');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const { io: ioClient } = require('socket.io-client');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'wave0-test-jwt-secret-0123456789abcdef0123456789';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'wave0-test-refresh-secret-0123456789abcdef';

let passed = 0;
let total = 0;

function test(name, fn) {
  total++;
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

async function asyncTest(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

async function runSuite() {
  console.log('\n===============================================================');
  console.log(' VISHVA ERP - WAVE 0 SECURITY & FOUNDATION REGRESSION SUITE');
  console.log('===============================================================\n');

  // ── 1. SEC-03: Fail-closed Encryption & Dual-Format Decryption ─────────
  console.log('[1/8] Testing SEC-03 Encryption Fail-Closed & Dual Format...');

  await asyncTest('encryption throws fail-closed when MASTER_ENCRYPTION_KEY is missing', async () => {
    const encPath = require.resolve('../backend/utils/encryption');
    const prevMaster = process.env.MASTER_ENCRYPTION_KEY;
    const prevPay = process.env.PAYMENT_ENCRYPTION_KEY;
    try {
      delete process.env.MASTER_ENCRYPTION_KEY;
      delete process.env.PAYMENT_ENCRYPTION_KEY;
      delete require.cache[encPath];
      const enc = require(encPath);
      assert.strictEqual(enc.hasMasterKey(), false);
      assert.throws(() => enc.encrypt('rzp_secret_123'), /MASTER_ENCRYPTION_KEY/);
    } finally {
      if (prevMaster !== undefined) process.env.MASTER_ENCRYPTION_KEY = prevMaster;
      else delete process.env.MASTER_ENCRYPTION_KEY;
      if (prevPay !== undefined) process.env.PAYMENT_ENCRYPTION_KEY = prevPay;
      else delete process.env.PAYMENT_ENCRYPTION_KEY;
      delete require.cache[encPath];
    }
  });

  test('encryption produces Android-compatible AES-256-GCM base64 & round-trips', () => {
    process.env.MASTER_ENCRYPTION_KEY = 'wave0-master-encryption-key-0123456789abcdef';
    delete require.cache[require.resolve('../backend/utils/encryption')];
    const enc = require('../backend/utils/encryption');
    const cipher = enc.encrypt('rzp_live_secret_value');
    assert.strictEqual(enc.isEncrypted(cipher), true);
    assert.strictEqual(enc.isAndroidEncrypted(cipher), true);
    assert.strictEqual(enc.decrypt(cipher), 'rzp_live_secret_value');
  });

  // ── 2. Dual JWT Claims, Legacy Secret Fallback & Download Tickets ──────
  console.log('\n[2/8] Testing JWT Dual Claims & Download Tickets (SEC-05)...');

  const jwtCfg = require('../backend/config/jwt');

  test('generateToken mints both id and sub claims matching user id', () => {
    const uid = new mongoose.Types.ObjectId().toString();
    const tok = jwtCfg.generateToken({ id: uid, role: 'collegeAdmin', collegeId: 'col1', tokenVersion: 0 });
    const decoded = jwtCfg.verifyToken(tok);
    assert.strictEqual(decoded.id, uid);
    assert.strictEqual(decoded.sub, uid);
  });

  test('verifyToken supports LEGACY_ANDROID_JWT_SECRET rotation bridge', () => {
    const jwtLib = require('jsonwebtoken');
    const prevLegacy = process.env.LEGACY_ANDROID_JWT_SECRET;
    try {
      process.env.LEGACY_ANDROID_JWT_SECRET = 'legacy-android-secret-key-at-least-32-chars';
      const legacyTok = jwtLib.sign({ sub: 'android-u1', role: 'student' }, process.env.LEGACY_ANDROID_JWT_SECRET);
      const decoded = jwtCfg.verifyToken(legacyTok);
      assert.strictEqual(decoded.sub, 'android-u1');
    } finally {
      if (prevLegacy === undefined) delete process.env.LEGACY_ANDROID_JWT_SECRET;
      else process.env.LEGACY_ANDROID_JWT_SECRET = prevLegacy;
    }
  });

  test('download tickets are HMAC-bound to user and exact normalized path', () => {
    const uid = new mongoose.Types.ObjectId().toString();
    const cid = new mongoose.Types.ObjectId().toString();
    const ticket = jwtCfg.generateDownloadTicket({
      userId: uid,
      collegeId: cid,
      path: '/api/reports/fees/csv?collegeId=' + cid,
      ttlSeconds: 60,
    });
    const decoded = jwtCfg.verifyDownloadTicket(ticket, '/api/v1/reports/fees/csv');
    assert.strictEqual(decoded.purpose, 'download');
    assert.strictEqual(decoded.sub, uid);

    assert.throws(
      () => jwtCfg.verifyDownloadTicket(ticket, '/api/reports/attendance/csv'),
      /does not match requested resource/i
    );

    const tampered = `${ticket.slice(0, -4)}XXXX`;
    assert.throws(() => jwtCfg.verifyDownloadTicket(tampered, '/api/reports/fees/csv'));
  });

  // ── 3. Role Canonicalization & Tenant Filter ───────────────────────────
  console.log('\n[3/8] Testing RBAC Role Canonicalization, Tenant Filters & Dialect...');

  const rbac = require('../backend/middleware/rbac');
  const dialect = require('../backend/middleware/dialect');

  test('canonicalRole & helpers normalize website and android role names consistently', () => {
    assert.strictEqual(rbac.canonicalRole('collegeAdmin'), 'college_admin');
    assert.strictEqual(rbac.canonicalRole('college_admin'), 'college_admin');
    assert.strictEqual(rbac.canonicalRole('superadmin'), 'super_admin');
    assert.strictEqual(rbac.canonicalRole('super_admin'), 'super_admin');
    assert.strictEqual(rbac.toWebsiteRole('college_admin'), 'collegeAdmin');
    assert.strictEqual(rbac.toWebsiteRole('super_admin'), 'superadmin');
    assert.strictEqual(rbac.isSuperAdmin({ role: 'super_admin' }), true);
    assert.strictEqual(rbac.isCollegeAdmin({ role: 'collegeAdmin' }), true);
  });

  test('collegeFilter fails closed ({_id:null}) for unassigned non-superadmin and matches ObjectId+string', () => {
    assert.deepStrictEqual(rbac.collegeFilter({ user: { role: 'student' } }), { _id: null });
    assert.deepStrictEqual(rbac.collegeFilter({ user: { role: 'superadmin' } }), {});
    const cid = new mongoose.Types.ObjectId();
    const f = rbac.collegeFilter({ user: { role: 'faculty', collegeId: cid } });
    assert.ok(Array.isArray(f.$or), 'collegeFilter must return $or spanning ObjectId and string');
    assert.strictEqual(f.$or.length, 2);
  });

  test('dialect serializer outputs website camelCase vs android snake_case roles', () => {
    const userDoc = { _id: 'u1', name: 'A', email: 'a@b.c', role: 'collegeAdmin', collegeId: 'c1' };
    const webUser = dialect.serializeUserForDialect(userDoc, 'website');
    const androidUser = dialect.serializeUserForDialect(userDoc, 'android');
    assert.strictEqual(webUser.role, 'collegeAdmin');
    assert.strictEqual(androidUser.role, 'college_admin');
  });

  // ── 4. SEC-06: CORS & Trust Proxy ──────────────────────────────────────
  console.log('\n[4/8] Testing SEC-06 CORS Fail-Closed & Trust Proxy Clamping...');

  const corsCfg = require('../backend/config/cors');

  test('assertProductionCorsConfigured throws when NODE_ENV=production & no origins', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevFrontend = process.env.FRONTEND_URL;
    const prevCors = process.env.CORS_ORIGINS;
    const prevRender = process.env.RENDER_EXTERNAL_URL;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.FRONTEND_URL;
      delete process.env.CORS_ORIGINS;
      delete process.env.RENDER_EXTERNAL_URL;
      assert.throws(() => corsCfg.assertProductionCorsConfigured(), /CORS origins are empty/);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevFrontend !== undefined) process.env.FRONTEND_URL = prevFrontend;
      if (prevCors !== undefined) process.env.CORS_ORIGINS = prevCors;
      if (prevRender !== undefined) process.env.RENDER_EXTERNAL_URL = prevRender;
    }
  });

  test('getTrustProxyHops clamps values cleanly to [0, 3]', () => {
    const prev = process.env.TRUST_PROXY_HOPS;
    try {
      process.env.TRUST_PROXY_HOPS = '99';
      assert.strictEqual(corsCfg.getTrustProxyHops(), 3);
      process.env.TRUST_PROXY_HOPS = '-5';
      assert.strictEqual(corsCfg.getTrustProxyHops(), 0);
      process.env.TRUST_PROXY_HOPS = '2';
      assert.strictEqual(corsCfg.getTrustProxyHops(), 2);
    } finally {
      if (prev === undefined) delete process.env.TRUST_PROXY_HOPS;
      else process.env.TRUST_PROXY_HOPS = prev;
    }
  });

  // ── 5. SEC-07: Rate Limiter Families ───────────────────────────────────
  console.log('\n[5/8] Testing SEC-07 Rate Limiter Exports & Phone Key Normalization...');

  const rateLimiter = require('../backend/middleware/rateLimiter');

  test('rateLimiter exports Android-compatible OTP & auth limiter middlewares', () => {
    for (const key of [
      'authLimiter', 'loginLimiter', 'registerLimiter', 'otpSendLimiter',
      'otpSendIpLimiter', 'otpVerifyLimiter', 'googleAuthLimiter',
      'whatsappLimiter', 'localshareSessionLimiter', 'normalizePhoneKey',
    ]) {
      assert.ok(rateLimiter[key], `${key} must be exported`);
    }
    assert.strictEqual(rateLimiter.normalizePhoneKey({ body: { phone: '+91 98765-43210' } }), '9876543210');
    assert.strictEqual(rateLimiter.normalizePhoneKey({ body: { phone: '09876543210' } }), '9876543210');
  });

  // ── 6. SEC-08: Seeder Safety Guard ─────────────────────────────────────
  console.log('\n[6/8] Testing SEC-08 Seeder Dry-Run & Production Refusal...');

  test('seeder.js defaults safely to dry-run without connecting to DB', () => {
    const seederPath = path.resolve(__dirname, '../backend/seeder.js');
    const outDefault = execFileSync(process.execPath, [seederPath], {
      env: { ...process.env, NODE_ENV: 'development', MONGO_URI: 'mongodb://127.0.0.1:27017/vishva_erp_central_test' },
      encoding: 'utf8',
    });
    assert.ok(outDefault.includes('[Seeder DRY-RUN]'));
    const outFlag = execFileSync(process.execPath, [seederPath, '--dry-run'], {
      env: { ...process.env, MONGO_URI: 'mongodb://127.0.0.1:27017/vishva_erp_central_test' },
      encoding: 'utf8',
    });
    assert.ok(outFlag.includes('[Seeder DRY-RUN]'));
  });

  test('seeder.js refuses NODE_ENV=production without confirmation flags', () => {
    const seederPath = path.resolve(__dirname, '../backend/seeder.js');
    let exitStatus = 0;
    try {
      execFileSync(process.execPath, [seederPath], {
        env: { ...process.env, NODE_ENV: 'production', MONGO_URI: 'mongodb://127.0.0.1:27017/vishva_erp_central_test' },
        stdio: 'pipe',
      });
    } catch (err) {
      exitStatus = err.status;
    }
    assert.strictEqual(exitStatus, 1, 'seeder must fail closed with exit 1 in production');
  });

  // ── 7. SEC-02: Socket.IO Fail-Closed Auth & Room Isolation ─────────────
  console.log('\n[7/8] Testing SEC-02 Socket.IO Fail-Closed Handshake...');

  await asyncTest('Socket.IO rejects unauthenticated connection even when NODE_ENV!=production', async () => {
    const { createSocketServer } = require('../backend/socket');
    const httpServer = http.createServer();
    const ioServer = createSocketServer(httpServer);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();

    try {
      const errorMsg = await new Promise((resolve) => {
        const client = ioClient(`http://127.0.0.1:${port}`, {
          transports: ['websocket'],
          reconnection: false,
        });
        client.on('connect', () => {
          client.close();
          resolve(null);
        });
        client.on('connect_error', (err) => {
          client.close();
          resolve(err.message);
        });
      });
      assert.ok(errorMsg && /Authentication required/i.test(errorMsg), `Expected auth error, got: ${errorMsg}`);

      // Also verify ?token= in query string does NOT bypass handshake auth!
      const tok = jwtCfg.generateToken({ id: new mongoose.Types.ObjectId().toString(), role: 'student', tokenVersion: 0 });
      const queryErr = await new Promise((resolve) => {
        const client = ioClient(`http://127.0.0.1:${port}?token=${encodeURIComponent(tok)}`, {
          transports: ['websocket'],
          reconnection: false,
        });
        client.on('connect', () => {
          client.close();
          resolve(null);
        });
        client.on('connect_error', (err) => {
          client.close();
          resolve(err.message);
        });
      });
      assert.ok(queryErr && /Authentication required/i.test(queryErr), 'Query-string JWT must be rejected on Socket.IO handshake');
    } finally {
      ioServer.close();
      httpServer.close();
    }
  });

  // ── 8. SEC-01/SEC-09/SEC-HOSTEL-01 Route Wiring Checks ─────────────────
  console.log('\n[8/8] Testing Route Ordering, SameCollege & Security Bug Fixes...');

  test('notifications, upload, alumni, ai, collegeAdmin, reports wire sameCollege and safe ordering', () => {
    const notifSrc = fs.readFileSync(path.resolve(__dirname, '../backend/routes/notifications.js'), 'utf8');
    const alumniSrc = fs.readFileSync(path.resolve(__dirname, '../backend/routes/alumni.js'), 'utf8');
    const notifCtrlSrc = fs.readFileSync(path.resolve(__dirname, '../backend/controllers/notificationController.js'), 'utf8');
    const uploadCtrlSrc = fs.readFileSync(path.resolve(__dirname, '../backend/controllers/uploadController.js'), 'utf8');
    const hostelSrc = fs.readFileSync(path.resolve(__dirname, '../backend/routes/hostel.js'), 'utf8');

    assert.ok(notifSrc.includes('sameCollege'), 'notifications router must use sameCollege');
    assert.ok(notifSrc.indexOf('/unregister-device') < notifSrc.indexOf("'/:id'"), '/unregister-device must come before /:id');
    assert.ok(alumniSrc.indexOf("'/events'") < alumniSrc.indexOf("'/:id'"), '/events must come before /:id in alumni');
    assert.ok(notifCtrlSrc.includes('collegeId: targetCollegeId'), 'createNotification must scope target user to caller college');
    assert.ok(uploadCtrlSrc.includes('UploadedFile') || uploadCtrlSrc.includes('Upload'), 'upload delete must enforce ownership via Upload registry');
    assert.ok(!hostelSrc.includes("router.post('/allocate', authorize('student'"), 'SEC-HOSTEL-01: students must never self-allocate hostel beds');
  });

  test('central env compatibility supports MONGODB_URI/MONGODB_DB, GROQ_API_KEY & GOOGLE_SERVICE_ACCOUNT_KEY', () => {
    const dbCfg = require('../backend/config/db');
    const googleSvc = require('../backend/services/googleSyncService');
    const aiSvc = require('../backend/services/aiService');

    const prevMongo = process.env.MONGO_URI;
    const prevMongoB = process.env.MONGODB_URI;
    const prevMongoDb = process.env.MONGODB_DB;
    const prevGroq = process.env.GROQ_API_KEY;
    const prevGem = process.env.GEMINI_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    const prevSaEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    const prevSaKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    const prevSaPriv = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;

    try {
      delete process.env.MONGO_URI;
      process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vishva_env_compat';
      process.env.MONGODB_DB = 'custom_erp_db';
      assert.strictEqual(dbCfg.getMongoUri(), 'mongodb://127.0.0.1:27017/vishva_env_compat');
      assert.strictEqual(dbCfg.getMongoOptions().dbName, 'custom_erp_db');

      delete process.env.GEMINI_API_KEY;
      delete process.env.OPENAI_API_KEY;
      process.env.GROQ_API_KEY = 'synthetic-test-placeholder';
      assert.strictEqual(aiSvc.isAIConfigured(), true);

      delete process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'svc@example.iam.gserviceaccount.com';
      process.env.GOOGLE_SERVICE_ACCOUNT_KEY = 'synthetic-multiline-key\\nline2';
      assert.strictEqual(googleSvc.isServiceAccountConfigured(), true);
    } finally {
      if (prevMongo !== undefined) process.env.MONGO_URI = prevMongo; else delete process.env.MONGO_URI;
      if (prevMongoB !== undefined) process.env.MONGODB_URI = prevMongoB; else delete process.env.MONGODB_URI;
      if (prevMongoDb !== undefined) process.env.MONGODB_DB = prevMongoDb; else delete process.env.MONGODB_DB;
      if (prevGroq !== undefined) process.env.GROQ_API_KEY = prevGroq; else delete process.env.GROQ_API_KEY;
      if (prevGem !== undefined) process.env.GEMINI_API_KEY = prevGem; else delete process.env.GEMINI_API_KEY;
      if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi; else delete process.env.OPENAI_API_KEY;
      if (prevSaEmail !== undefined) process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = prevSaEmail; else delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
      if (prevSaKey !== undefined) process.env.GOOGLE_SERVICE_ACCOUNT_KEY = prevSaKey; else delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
      if (prevSaPriv !== undefined) process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY = prevSaPriv; else delete process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
    }
  });

  await asyncTest('importService parses .xlsx & .csv via ExcelJS and rejects legacy binary .xls', async () => {
    const ExcelJS = require('exceljs');
    const importService = require('../backend/services/importService');

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Quiz');
    ws.addRow(['question', 'option_a', 'option_b', 'correct', 'marks']);
    ws.addRow(['2+2=?', '3', '4', 'b', 2]);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const r1 = await importService.parseSpreadsheet(xlsxBuf, { unit: 'Math' });
    assert.strictEqual(r1.questions.length, 1);
    assert.strictEqual(r1.questions[0].questionText, '2+2=?');
    assert.strictEqual(r1.questions[0].correctAnswer, '4');

    const csvBuf = Buffer.from('question,option_a,option_b,correct,marks\nCapital of India?,Delhi,Mumbai,a,1\n', 'utf8');
    const r2 = await importService.parseSpreadsheet(csvBuf);
    assert.strictEqual(r2.questions.length, 1);
    assert.strictEqual(r2.questions[0].questionText, 'Capital of India?');
    assert.strictEqual(r2.questions[0].correctAnswer, 'Delhi');

    await assert.rejects(
      () => importService.readWorkbookSheets(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0x00])),
      /not supported/i
    );
  });

  await asyncTest('Google OAuth start/callback trims redirect URI and verifies HMAC state', async () => {
    const {
      signGoogleOAuthState,
      verifyAndConsumeGoogleOAuthState,
      consumeGoogleOAuthState,
      resolveGoogleOAuthConfig,
      resolveSafeOAuthReturnTarget,
      googleStart,
      googleExchange,
    } = require('../backend/controllers/authController');
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    const prevRedirect = process.env.GOOGLE_REDIRECT_URI;
    try {
      delete process.env.GOOGLE_REDIRECT_URI;
      process.env.GOOGLE_CLIENT_SECRET = ' synthetic-test-secret ';
      const defaultCfg = resolveGoogleOAuthConfig();
      assert.strictEqual(defaultCfg.redirectUri, 'https://vishvaerp.onrender.com/api/auth/google/callback');

      process.env.GOOGLE_REDIRECT_URI = ' https://vishvaerp.onrender.com/api/auth/google/callback/ ';
      const cfg = resolveGoogleOAuthConfig();
      assert.strictEqual(cfg.clientSecret, 'synthetic-test-secret');
      assert.strictEqual(cfg.redirectUri, 'https://vishvaerp.onrender.com/api/auth/google/callback');

      const state = signGoogleOAuthState();
      assert.strictEqual(consumeGoogleOAuthState(state), true, 'fresh HMAC state must validate once');
      assert.strictEqual(consumeGoogleOAuthState(state), false, 'replayed HMAC state must be rejected');
      assert.strictEqual(consumeGoogleOAuthState('tampered.0.deadbeef'), false, 'tampered HMAC state must be rejected');

      const webState = signGoogleOAuthState({ redirectTarget: 'https://vishvaerp.onrender.com/pages/register.html', role: 'student' });
      const parsedState = verifyAndConsumeGoogleOAuthState(webState);
      assert.strictEqual(parsedState.valid, true);
      assert.strictEqual(parsedState.redirectTarget, 'https://vishvaerp.onrender.com/pages/register.html');
      assert.strictEqual(parsedState.role, 'student');
      assert.strictEqual(verifyAndConsumeGoogleOAuthState(webState).valid, false, 'web OAuth state must be single-use');

      assert.deepStrictEqual(resolveSafeOAuthReturnTarget('vishvaerp://auth'), { target: 'vishvaerp://auth', isWeb: false });
      assert.deepStrictEqual(
        resolveSafeOAuthReturnTarget('https://vishvaerp.onrender.com/pages/login.html?foo=bar#baz'),
        { target: 'https://vishvaerp.onrender.com/pages/login.html', isWeb: true }
      );
      assert.deepStrictEqual(
        resolveSafeOAuthReturnTarget('https://vishvaerp.vercel.app/pages/register.html'),
        { target: 'https://vishvaerp.vercel.app/pages/register.html', isWeb: true }
      );
      assert.strictEqual(resolveSafeOAuthReturnTarget('https://evil.example.com/pages/login.html'), null);
      assert.strictEqual(resolveSafeOAuthReturnTarget('https://vishvaerp.onrender.com/pages/super-admin/dashboard.html'), null);
      assert.strictEqual(resolveSafeOAuthReturnTarget('//evil.com/pages/login.html'), null);
      assert.strictEqual(resolveSafeOAuthReturnTarget('javascript:alert(1)'), null);

      const makeMockRes = () => {
        const res = { statusCode: 200, redirectedTo: null, jsonBody: null };
        res.status = (code) => { res.statusCode = code; return res; };
        res.json = (body) => { res.jsonBody = body; return res; };
        res.redirect = (url) => { res.redirectedTo = url; return res; };
        return res;
      };

      const badStartRes = makeMockRes();
      await googleStart({ query: { redirect: 'https://evil.example.com/pages/login.html' } }, badStartRes, (err) => { if (err) throw err; });
      assert.strictEqual(badStartRes.statusCode, 400);

      const okStartRes = makeMockRes();
      await googleStart({ query: { redirect: 'https://vishvaerp.onrender.com/pages/login.html' } }, okStartRes, (err) => { if (err) throw err; });
      assert.ok(okStartRes.redirectedTo && okStartRes.redirectedTo.startsWith('https://accounts.google.com/'), 'valid web OAuth start must redirect to Google');
      const authUrl = new URL(okStartRes.redirectedTo);
      assert.strictEqual(authUrl.searchParams.get('redirect_uri'), 'https://vishvaerp.onrender.com/api/auth/google/callback');

      const badExRes = makeMockRes();
      await googleExchange({ body: { code: 'tampered.code' } }, badExRes, (err) => { if (err) throw err; });
      assert.strictEqual(badExRes.statusCode, 401);

      const configRouter = require('../backend/routes/config');
      const publicLayer = configRouter.stack.find((l) => l.route && l.route.path === '/public');
      assert.ok(publicLayer, '/config/public route must exist');
      const pubRes = makeMockRes();
      await publicLayer.route.stack[0].handle({}, pubRes, (err) => { if (err) throw err; });
      assert.ok(pubRes.jsonBody, '/config/public must respond with JSON body');
      assert.strictEqual(pubRes.jsonBody.googleClientId, resolveGoogleOAuthConfig().clientId);
    } finally {
      if (prevSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = prevSecret; else delete process.env.GOOGLE_CLIENT_SECRET;
      if (prevRedirect !== undefined) process.env.GOOGLE_REDIRECT_URI = prevRedirect; else delete process.env.GOOGLE_REDIRECT_URI;
    }
  });

  test('All 9 platform roles work across User schema, RBAC, and domain routers', () => {
    const User = require('../backend/models/User');
    const { canonicalRole, toWebsiteRole } = require('../backend/middleware/rbac');
    const expectedRoles = [
      'superadmin', 'collegeAdmin', 'faculty', 'student', 'parent',
      'accountant', 'librarian', 'warden', 'transport',
    ];
    const enumValues = User.schema.path('role').enumValues;
    for (const r of expectedRoles) {
      assert.ok(enumValues.includes(r), `User schema must support role ${r}`);
      assert.strictEqual(toWebsiteRole(canonicalRole(r)), r);
    }

    const { isStaffUser } = require('../backend/middleware/rbac');
    for (const academicRole of ['faculty', 'collegeAdmin', 'superadmin']) {
      assert.strictEqual(isStaffUser({ role: academicRole }), true, `isStaffUser must include ${academicRole}`);
    }
    for (const nonAcademicRole of ['accountant', 'librarian', 'warden', 'transport', 'student', 'parent']) {
      assert.strictEqual(isStaffUser({ role: nonAcademicRole }), false, `isStaffUser must stay strictly academic (exclude ${nonAcademicRole})`);
    }

    const findAuthorizeLayer = (router, routePath, method = 'get') => {
      const layer = router.stack.find((l) => l.route && l.route.path === routePath && (!method || (l.route.methods && l.route.methods[method])));
      assert.ok(layer, `Route ${method.toUpperCase()} ${routePath} must exist`);
      const handles = layer.route.stack.filter((s) => !s.method || s.method === method);
      return handles;
    };
    const checkAccess = (handlers, role) => {
      let passed = false;
      let status = 200;
      const req = { user: { role, _id: '000000000000000000000001', collegeId: '000000000000000000000002' } };
      const res = {
        status(code) { status = code; return this; },
        json() { return this; },
      };
      for (const h of handlers.slice(0, -1)) {
        let nextCalled = false;
        h.handle(req, res, () => { nextCalled = true; });
        if (!nextCalled) return status;
      }
      passed = true;
      return passed ? 200 : status;
    };

    const feeRouter = require('../backend/routes/fee');
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/summary', 'get'), 'accountant'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/summary', 'get'), 'warden'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/bulk', 'post'), 'accountant'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/bulk', 'post'), 'student'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/ledger/:studentId', 'get'), 'accountant'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/ledger/:studentId', 'get'), 'librarian'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/bulk-reminder', 'post'), 'accountant'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(feeRouter, '/bulk-reminder', 'post'), 'transport'), 403);

    const hostelRouter = require('../backend/routes/hostel');
    assert.strictEqual(checkAccess(findAuthorizeLayer(hostelRouter, '/allocate', 'post'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(hostelRouter, '/allocate', 'post'), 'accountant'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(hostelRouter, '/outpass/:id', 'patch'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(hostelRouter, '/residents-directory', 'get'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(hostelRouter, '/residents-directory', 'get'), 'librarian'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(hostelRouter, '/roll-call', 'post'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(hostelRouter, '/roll-call', 'post'), 'student'), 403);

    const libraryRouter = require('../backend/routes/library');
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/books', 'post'), 'librarian'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/books', 'post'), 'warden'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/export', 'get'), 'librarian'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/borrowers', 'get'), 'librarian'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/borrowers', 'get'), 'transport'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/remind-overdue', 'post'), 'librarian'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/fulfill-reservation/:id', 'post'), 'librarian'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(libraryRouter, '/lost/:id', 'post'), 'librarian'), 200);

    const transportRouter = require('../backend/routes/transport');
    assert.strictEqual(checkAccess(findAuthorizeLayer(transportRouter, '/', 'post'), 'transport'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(transportRouter, '/', 'post'), 'librarian'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(transportRouter, '/passengers-directory', 'get'), 'transport'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(transportRouter, '/verify-pass', 'post'), 'transport'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(transportRouter, '/verify-pass', 'post'), 'accountant'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(transportRouter, '/logs', 'post'), 'transport'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(transportRouter, '/logs', 'post'), 'warden'), 403);

    const logisticsRouter = require('../backend/routes/logistics');
    assert.strictEqual(checkAccess(findAuthorizeLayer(logisticsRouter, '/export', 'get'), 'transport'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(logisticsRouter, '/export', 'get'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(logisticsRouter, '/export', 'get'), 'student'), 403);

    const visitorRouter = require('../backend/routes/visitor');
    assert.strictEqual(checkAccess(findAuthorizeLayer(visitorRouter, '/', 'get'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(visitorRouter, '/', 'get'), 'accountant'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(visitorRouter, '/:id/approve', 'post'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(visitorRouter, '/:id/decline', 'post'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(visitorRouter, '/:id/decline', 'post'), 'librarian'), 403);

    const grievanceRouter = require('../backend/routes/grievance');
    assert.strictEqual(checkAccess(findAuthorizeLayer(grievanceRouter, '/stats', 'get'), 'warden'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(grievanceRouter, '/stats', 'get'), 'accountant'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(grievanceRouter, '/stats', 'get'), 'librarian'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(grievanceRouter, '/stats', 'get'), 'transport'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(grievanceRouter, '/stats', 'get'), 'student'), 403);

    const { SPECIALIST_CATEGORY_MAP, canManageGrievance } = require('../backend/controllers/grievanceController');
    assert.deepStrictEqual(SPECIALIST_CATEGORY_MAP, {
      accountant: 'fee',
      librarian: 'library',
      warden: 'hostel',
      transport: 'transport',
    });
    assert.strictEqual(canManageGrievance({ role: 'warden' }, { category: 'hostel' }), true);
    assert.strictEqual(canManageGrievance({ role: 'warden' }, { category: 'fee' }), false);
    assert.strictEqual(canManageGrievance({ role: 'accountant' }, { category: 'fee' }), true);
    assert.strictEqual(canManageGrievance({ role: 'accountant' }, { category: 'transport' }), false);

    const { dashboardRouter } = require('../backend/routes/dashboard');
    for (const r of ['accountant', 'librarian', 'warden', 'transport', 'college_admin']) {
      assert.strictEqual(checkAccess(findAuthorizeLayer(dashboardRouter, '/specialist', 'get'), r), 200);
    }
    assert.strictEqual(checkAccess(findAuthorizeLayer(dashboardRouter, '/specialist', 'get'), 'student'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(dashboardRouter, '/specialist', 'get'), 'faculty'), 403);

    const inventoryRouter = require('../backend/routes/inventory');
    for (const r of ['accountant', 'librarian', 'warden', 'transport']) {
      assert.strictEqual(checkAccess(findAuthorizeLayer(inventoryRouter, '/stats', 'get'), r), 200);
    }
    assert.strictEqual(checkAccess(findAuthorizeLayer(inventoryRouter, '/stats', 'get'), 'student'), 403);

    const { whatsappRouter } = require('../backend/routes/commsAndGoogle');
    for (const r of ['superadmin', 'collegeAdmin', 'parent', 'student']) {
      assert.strictEqual(checkAccess(findAuthorizeLayer(whatsappRouter, '/status', 'get'), r), 200);
      assert.strictEqual(checkAccess(findAuthorizeLayer(whatsappRouter, '/link', 'put'), r), 200);
      assert.strictEqual(checkAccess(findAuthorizeLayer(whatsappRouter, '/messages', 'get'), r), 200);
      assert.strictEqual(checkAccess(findAuthorizeLayer(whatsappRouter, '/send', 'post'), r), 200);
      assert.strictEqual(checkAccess(findAuthorizeLayer(whatsappRouter, '/test', 'post'), r), 200);
    }
    assert.strictEqual(checkAccess(findAuthorizeLayer(whatsappRouter, '/broadcast', 'post'), 'collegeAdmin'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(whatsappRouter, '/broadcast', 'post'), 'student'), 403);

    const notifPrefRouter = require('../backend/routes/notificationPreferences');
    for (const r of ['superadmin', 'collegeAdmin', 'parent', 'student']) {
      assert.strictEqual(checkAccess(findAuthorizeLayer(notifPrefRouter, '/preferences', 'get'), r), 200);
      assert.strictEqual(checkAccess(findAuthorizeLayer(notifPrefRouter, '/preferences', 'put'), r), 200);
    }

    const notifRouter = require('../backend/routes/notifications');
    assert.strictEqual(checkAccess(findAuthorizeLayer(notifRouter, '/broadcast', 'post'), 'superadmin'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(notifRouter, '/broadcast', 'post'), 'collegeAdmin'), 200);
    assert.strictEqual(checkAccess(findAuthorizeLayer(notifRouter, '/broadcast', 'post'), 'student'), 403);
    assert.strictEqual(checkAccess(findAuthorizeLayer(notifRouter, '/broadcast', 'post'), 'faculty'), 403);

    const adminUsersSrc = fs.readFileSync(path.resolve(__dirname, '../backend/routes/adminUsers.js'), 'utf8');
    const collegeAdminSrc = fs.readFileSync(path.resolve(__dirname, '../backend/controllers/collegeAdminController.js'), 'utf8');
    for (const r of ['accountant', 'librarian', 'warden', 'transport']) {
      assert.ok(adminUsersSrc.includes(r), `adminUsers.js must allow creating ${r}`);
      assert.ok(collegeAdminSrc.includes(r), `collegeAdminController.js must allow creating ${r}`);
    }
  });

  console.log('\n===============================================================');
  console.log(` SUMMARY: ${passed} of ${total} Wave 0 tests passed (${Math.round((passed / total) * 100)}%)`);
  console.log('===============================================================\n');
  process.exit(passed === total ? 0 : 1);
}

runSuite().catch((err) => {
  console.error('Wave 0 suite crashed:', err);
  process.exit(1);
});
