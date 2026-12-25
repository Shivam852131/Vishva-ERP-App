// SEC-019 (Phase 7.6) — constant-time comparisons for webhook HMACs and OTPs.
//
// Before this, `webhooks.js` compared Razorpay HMACs with `===` and
// `twilio.js` compared OTPs with `!==`; `college-payments.js` duplicated the
// HMAC inline with `!==`. All three now run through a guarded
// `crypto.timingSafeEqual` (shared `safeCompare` in utils.js, or the
// pre-existing `verifyRazorpaySignature` in razorpay.js).
//
// The length guard matters: `timingSafeEqual` THROWS on a byte-length
// mismatch, so a wrong-length signature/OTP must be rejected without
// reaching it — otherwise a 403/401 becomes a 500. The tests below pin both
// the outcomes and that regression.

const crypto = require('crypto');
const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { encrypt } = require('../src/encryption');
const { safeCompare } = require('../src/utils');

const app = buildTestApp();

const WEBHOOK_SECRET = 'whsec_test_secret_do_not_log';

let previousWebhookSecret;

beforeAll(() => {
  previousWebhookSecret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
  process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
});

afterAll(() => {
  if (previousWebhookSecret === undefined) {
    delete process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
  } else {
    process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET = previousWebhookSecret;
  }
  return prisma.$disconnect();
});

beforeEach(async () => {
  await resetDb();
  // resetDb's list predates these collections — they must be cleared here or
  // rows left by a previous run (standalone, then full suite) leak into the
  // exact-count assertions below. Local to this file on purpose.
  await Promise.all(
    ['payment_configs', 'fee_payments', 'payment_receipts']
      .map(c => getDB().collection(c).deleteMany({}).catch(() => {}))
  );
});

const hmac = (body, secret) =>
  crypto.createHmac('sha256', secret).update(body).digest('hex');

describe('safeCompare (unit)', () => {
  it('accepts equal strings and rejects a single flipped byte', () => {
    const digest = hmac('payload', 'secret');
    expect(safeCompare(digest, digest)).toBe(true);
    const flipped = (digest[0] === 'a' ? 'b' : 'a') + digest.slice(1);
    expect(safeCompare(digest, flipped)).toBe(false);
  });

  it('returns false on differing lengths WITHOUT throwing', () => {
    // raw crypto.timingSafeEqual would throw here — this is the regression
    // the guard exists for.
    expect(safeCompare('abcdef', 'abc')).toBe(false);
    expect(safeCompare('', 'x')).toBe(false);
  });

  it('measures length in bytes, so equal code-unit counts of multi-byte text do not throw', () => {
    // 'éé' and 'ab' are both 2 UTF-16 code units but 4 vs 2 bytes — a
    // naive `timingSafeEqual(Buffer.from(a), Buffer.from(b))` on these
    // would throw and turn a rejection into a 500.
    expect(safeCompare('éé', 'ab')).toBe(false);
    expect(safeCompare('éé', 'éé')).toBe(true);
  });

  it('coerces non-string inputs instead of throwing', () => {
    expect(safeCompare(123, '123')).toBe(true);
    expect(safeCompare(undefined, '')).toBe(true);
    expect(safeCompare(null, 'x')).toBe(false);
  });
});

describe('POST /api/webhooks/razorpay — SEC-019 constant-time signature check', () => {
  const body = JSON.stringify({ event: 'payment.authorized' });

  it('accepts a correctly signed payload', async () => {
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(body, WEBHOOK_SECRET))
      .send(body);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('rejects a wrong signature of the SAME length with 403 (the case === leaked on)', async () => {
    const wrong = hmac(body, 'another-secret');
    expect(wrong).toHaveLength(64);
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', wrong)
      .send(body);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Invalid signature');
  });

  it('rejects a signature for a TAMPERED body with 403', async () => {
    const signed = JSON.stringify({ event: 'payment.authorized' });
    const tampered = JSON.stringify({ event: 'payment.captured' });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(signed, WEBHOOK_SECRET))
      .send(tampered);
    expect(res.status).toBe(403);
  });

  it('rejects a WRONG-LENGTH signature with 403, not 500', async () => {
    // timingSafeEqual throws on length mismatch — safeCompare must guard it.
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'deadbeef')
      .send(body);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Invalid signature');
  });

  it('rejects a missing signature header with 400', async () => {
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Missing signature');
  });
});

describe('POST /api/auth/verify-otp — SEC-019 constant-time OTP check', () => {
  // Phase 10.1: /auth/send-otp no longer discloses the OTP unless
  // ALLOW_DEV_OTP is set — the constant-time check still needs the code.
  let previousAllowDevOtp;

  beforeAll(() => {
    previousAllowDevOtp = process.env.ALLOW_DEV_OTP;
    process.env.ALLOW_DEV_OTP = 'true';
  });

  afterAll(() => {
    if (previousAllowDevOtp === undefined) delete process.env.ALLOW_DEV_OTP;
    else process.env.ALLOW_DEV_OTP = previousAllowDevOtp;
  });

  it('accepts the correct OTP and issues a token', async () => {
    const existing = await createUser({
      name: 'OTP Constant Time',
      email: 'otptiming@test.com',
      phone: '+919876543230',
      role: 'student',
    });

    const sendRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '9876543230' });
    expect(sendRes.status).toBe(200);

    const verifyRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '9876543230', otp: sendRes.body.otp });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.user.email).toBe(existing.email);
  });

  it('rejects a wrong same-length OTP with 401 and keeps the attempts countdown', async () => {
    await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '9876543231' });

    const verifyRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '9876543231', otp: '000000' });
    expect(verifyRes.status).toBe(401);
    expect(verifyRes.body.detail).toMatch(/attempts remaining/);
  });

  it('rejects a wrong-length OTP at the schema boundary (400) — never reaches the comparator', async () => {
    await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '9876543232' });

    const verifyRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '9876543232', otp: '12345' });
    expect(verifyRes.status).toBe(400);
  });
});

describe('POST /api/college-payments/verify — SEC-019 shared razorpay.js verifier', () => {
  const SECRET = 'college_key_secret_test';

  async function insertConfig(collegeId) {
    await getDB().collection('payment_configs').insertOne({
      collegeId,
      status: 'active',
      provider: 'razorpay',
      keyId: 'rzp_test_key',
      keySecret: encrypt(SECRET),
      mode: 'test',
      createdAt: new Date().toISOString(),
    });
  }

  it('accepts a correctly signed payment (HMAC through the constant-time helper)', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);

    const orderId = 'order_test_1';
    const paymentId = 'pay_test_1';
    const signature = hmac(`${orderId}|${paymentId}`, SECRET);

    const res = await request(app)
      .post('/api/college-payments/verify')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
        amount: 50000,
        feeType: 'tuition',
      });

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
    const rows = await getDB().collection('fee_payments')
      .countDocuments({ razorpayPaymentId: paymentId });
    expect(rows).toBe(1);
  });

  it('rejects a wrong signature with 400 and records NO payment', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);

    const res = await request(app)
      .post('/api/college-payments/verify')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        razorpayOrderId: 'order_test_2',
        razorpayPaymentId: 'pay_test_2',
        // same length as a real HMAC so only the comparison (not the
        // length guard) decides the outcome
        razorpaySignature: hmac('order_test_2|pay_test_2', 'wrong-secret'),
        amount: 50000,
      });

    expect(res.status).toBe(400);
    expect(res.body.detail).toBe('Payment verification failed. Invalid signature.');
    const rows = await getDB().collection('fee_payments')
      .countDocuments({ razorpayPaymentId: 'pay_test_2' });
    expect(rows).toBe(0);
  });
});
