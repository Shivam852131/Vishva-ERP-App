// Phase 9.7 — which Razorpay account is used, and what happens when the
// credentials are wrong.
//
// This file proves the separation the whole payment design rests on:
//
//   - a college fee order is created with THAT college's credentials;
//   - a Vishva ERP subscription order is created with the PLATFORM
//     (Vishva Technologies) credentials — never a college's;
//   - a student cannot make a college's fee flow work with ANOTHER
//     college's secret;
//   - invalid credentials are rejected and the config is marked `error`.
//
// The Razorpay HTTP boundary is the only thing stubbed (global.fetch) — no
// business logic is mocked, and nothing here writes mock data into the
// application: the stub only answers the outbound gateway call.

const crypto = require('crypto');

const COLLEGE_A_KEY_ID = 'rzp_test_collegeA01';
const COLLEGE_A_SECRET = 'college_a_gateway_secret';
const COLLEGE_B_KEY_ID = 'rzp_test_collegeB01';
const COLLEGE_B_SECRET = 'college_b_gateway_secret';
const PLATFORM_KEY_ID = 'rzp_test_platform01';
const PLATFORM_SECRET = 'platform_gateway_secret';

// The platform (Vishva Technologies) Razorpay keys are read at MODULE LOAD
// time by routes/fees.js (`const PLATFORM_KEY_ID = process.env.…`), so they
// must exist in the environment before the app is required — that is also
// how production works (env before process start).
process.env.PLATFORM_RAZORPAY_KEY_ID = PLATFORM_KEY_ID;
process.env.PLATFORM_RAZORPAY_KEY_SECRET = PLATFORM_SECRET;

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { encrypt } = require('../src/encryption');

const app = buildTestApp();

const hmac = (body, secret) => crypto.createHmac('sha256', secret).update(body).digest('hex');
let previousNodeEnv;
let previousPlatformKeyId;
let previousPlatformSecret;

/** Decodes the Basic auth header of a captured Razorpay call. */
function capturedCredentials() {
  const call = fetchCalls[fetchCalls.length - 1];
  if (!call) return null;
  const header = call.headers.Authorization || call.headers.authorization || '';
  const decoded = Buffer.from(header.replace(/^Basic\s+/i, ''), 'base64').toString('utf8');
  const idx = decoded.indexOf(':');
  return { keyId: decoded.slice(0, idx), keySecret: decoded.slice(idx + 1), url: call.url };
}

let fetchCalls = [];

beforeAll(() => {
  realFetch = global.fetch;
  previousNodeEnv = process.env.NODE_ENV;
  previousPlatformKeyId = process.env.PLATFORM_RAZORPAY_KEY_ID;
  previousPlatformSecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET;
  process.env.PLATFORM_RAZORPAY_KEY_ID = PLATFORM_KEY_ID;
  process.env.PLATFORM_RAZORPAY_KEY_SECRET = PLATFORM_SECRET;
});

afterAll(async () => {
  global.fetch = realFetch;
  process.env.NODE_ENV = previousNodeEnv;
  if (previousPlatformKeyId === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_ID;
  else process.env.PLATFORM_RAZORPAY_KEY_ID = previousPlatformKeyId;
  if (previousPlatformSecret === undefined) delete process.env.PLATFORM_RAZORPAY_KEY_SECRET;
  else process.env.PLATFORM_RAZORPAY_KEY_SECRET = previousPlatformSecret;
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetDb();
  await Promise.all(
    ['payment_configs', 'fee_payments', 'payment_receipts', 'processed_payments', 'webhook_logs', 'subscriptions']
      .map(c => getDB().collection(c).deleteMany({}).catch(() => {}))
  );
  fetchCalls = [];
  // The production order path is guarded by NODE_ENV === 'test' (the test
  // shortcut), so the real branch runs with a non-test NODE_ENV while the
  // outbound HTTP call is stubbed.
  process.env.NODE_ENV = 'development';
  global.fetch = async (url, opts = {}) => {
    fetchCalls.push({ url: String(url), headers: opts.headers || {}, body: opts.body });
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: 'order_stub_1', amount: 50000, currency: 'INR', receipt: 'rcpt_1' }),
    };
  };
});

async function insertCollege(name) {
  const { insertedId } = await getDB().collection('colleges').insertOne({
    name,
    code: `T-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    createdAt: new Date().toISOString(),
  });
  return insertedId;
}

async function insertConfig(collegeId, { keyId, secret }) {
  await getDB().collection('payment_configs').insertOne({
    collegeId,
    provider: 'razorpay',
    mode: 'live',
    keyId,
    keySecret: encrypt(secret),
    webhookSecret: encrypt('college_webhook_secret_test'),
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

async function insertFee({ user, amount = 50000 }) {
  const { insertedId } = await getDB().collection('fees').insertOne({
    userId: user._id,
    collegeId: user.collegeId,
    type: 'tuition',
    amount,
    status: 'pending',
    receiptId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return insertedId;
}

describe('scenario 1-4: each college pays through its OWN Razorpay account', () => {
  it('College A fee order is created with College A credentials', async () => {
    const collegeA = await insertCollege('Alpha College');
    const student = await createUser({ role: 'student', collegeId: collegeA });
    await insertConfig(collegeA, { keyId: COLLEGE_A_KEY_ID, secret: COLLEGE_A_SECRET });
    const fee = await insertFee({ user: student });

    const res = await request(app)
      .post('/api/fees/pay')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ feeId: String(fee) });

    expect(res.status).toBe(200);
    expect(res.body.keyId).toBe(COLLEGE_A_KEY_ID);

    const creds = capturedCredentials();
    expect(creds.url).toBe('https://api.razorpay.com/v1/orders');
    expect(creds.keyId).toBe(COLLEGE_A_KEY_ID);
    expect(creds.keySecret).toBe(COLLEGE_A_SECRET);
    // the college id rides along so the webhook can pick the right secret
    expect(JSON.parse(fetchCalls[0].body).notes.collegeId).toBe(String(collegeA));
  });

  it('College B fee order is created with College B credentials', async () => {
    const collegeB = await insertCollege('Beta College');
    const student = await createUser({ role: 'student', collegeId: collegeB });
    await insertConfig(collegeB, { keyId: COLLEGE_B_KEY_ID, secret: COLLEGE_B_SECRET });
    const fee = await insertFee({ user: student });

    const res = await request(app)
      .post('/api/fees/pay')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ feeId: String(fee) });

    expect(res.status).toBe(200);
    expect(res.body.keyId).toBe(COLLEGE_B_KEY_ID);
    const creds = capturedCredentials();
    expect(creds.keyId).toBe(COLLEGE_B_KEY_ID);
    expect(creds.keySecret).toBe(COLLEGE_B_SECRET);
  });

  it('College A student pays College A fees, College B student pays College B fees', async () => {
    const collegeA = await insertCollege('Alpha College');
    const collegeB = await insertCollege('Beta College');
    const studentA = await createUser({ role: 'student', collegeId: collegeA });
    const studentB = await createUser({ role: 'student', collegeId: collegeB });
    await insertConfig(collegeA, { keyId: COLLEGE_A_KEY_ID, secret: COLLEGE_A_SECRET });
    await insertConfig(collegeB, { keyId: COLLEGE_B_KEY_ID, secret: COLLEGE_B_SECRET });
    const feeA = await insertFee({ user: studentA });
    const feeB = await insertFee({ user: studentB });

    // A pays A
    const orderA = await request(app)
      .post('/api/fees/pay')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`)
      .send({ feeId: String(feeA) });
    expect(orderA.status).toBe(200);
    expect(orderA.body.keyId).toBe(COLLEGE_A_KEY_ID);

    // A pays A (verify with A's secret)
    const verifyA = await request(app)
      .post('/api/fees/verify')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`)
      .send({
        feeId: String(feeA),
        razorpayOrderId: 'order_stub_1',
        razorpayPaymentId: 'pay_A_1',
        razorpaySignature: hmac('order_stub_1|pay_A_1', COLLEGE_A_SECRET),
      });
    expect(verifyA.status).toBe(200);

    // B pays B (verify with B's secret)
    const orderB = await request(app)
      .post('/api/fees/pay')
      .set('Authorization', `Bearer ${tokenFor(studentB)}`)
      .send({ feeId: String(feeB) });
    expect(orderB.status).toBe(200);
    expect(orderB.body.keyId).toBe(COLLEGE_B_KEY_ID);

    const verifyB = await request(app)
      .post('/api/fees/verify')
      .set('Authorization', `Bearer ${tokenFor(studentB)}`)
      .send({
        feeId: String(feeB),
        razorpayOrderId: 'order_stub_1',
        razorpayPaymentId: 'pay_B_1',
        razorpaySignature: hmac('order_stub_1|pay_B_1', COLLEGE_B_SECRET),
      });
    expect(verifyB.status).toBe(200);

    const rows = await getDB().collection('fee_payments').find({}).toArray();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'captured')).toBe(true);
  });
});

describe('scenario 5/11: a college never uses another account', () => {
  it('a College A student cannot verify a College A fee with College B credentials', async () => {
    const collegeA = await insertCollege('Alpha College');
    const collegeB = await insertCollege('Beta College');
    const studentA = await createUser({ role: 'student', collegeId: collegeA });
    await insertConfig(collegeA, { keyId: COLLEGE_A_KEY_ID, secret: COLLEGE_A_SECRET });
    await insertConfig(collegeB, { keyId: COLLEGE_B_KEY_ID, secret: COLLEGE_B_SECRET });
    const fee = await insertFee({ user: studentA });

    // signature produced with B's secret — the server verifies with A's
    const res = await request(app)
      .post('/api/fees/verify')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`)
      .send({
        feeId: String(fee),
        razorpayOrderId: 'order_stub_1',
        razorpayPaymentId: 'pay_cross_1',
        razorpaySignature: hmac('order_stub_1|pay_cross_1', COLLEGE_B_SECRET),
      });

    expect(res.status).toBe(403);
    expect(await getDB().collection('fee_payments').countDocuments({})).toBe(0);
    expect((await getDB().collection('fees').findOne({ _id: fee })).status).toBe('pending');
  });

  it('an ERP subscription order uses the PLATFORM account, never the college one', async () => {
    const collegeA = await insertCollege('Alpha College');
    const admin = await createUser({ role: 'college_admin', collegeId: collegeA });
    await insertConfig(collegeA, { keyId: COLLEGE_A_KEY_ID, secret: COLLEGE_A_SECRET });

    const res = await request(app)
      .post('/api/subscription/create-order')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ plan: 'pro' });

    expect(res.status).toBe(200);
    expect(res.body.keyId).toBe(PLATFORM_KEY_ID);

    const creds = capturedCredentials();
    expect(creds.keyId).toBe(PLATFORM_KEY_ID);
    expect(creds.keySecret).toBe(PLATFORM_SECRET);
    expect(creds.keyId).not.toBe(COLLEGE_A_KEY_ID);
    // and the subscription order carries no college note (it is not a college
    // fee) — the platform secret is what verifies its webhook
    const body = JSON.parse(fetchCalls[0].body);
    expect(body.notes.purpose).toBe('erp_subscription');
    expect(body.notes.collegeId).toBeUndefined();
  });
});

describe('scenario 7: invalid credentials are rejected', () => {
  it('the connection test fails and the config is marked error', async () => {
    const collegeA = await insertCollege('Alpha College');
    const admin = await createUser({ role: 'college_admin', collegeId: collegeA });
    await insertConfig(collegeA, { keyId: 'rzp_test_bogus0001', secret: 'wrong-secret' });

    // the gateway answers 401 for bad credentials
    global.fetch = async (url, opts = {}) => {
      fetchCalls.push({ url: String(url), headers: opts.headers || {}, body: opts.body });
      return {
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({ error: { description: 'Authentication failed' } }),
      };
    };

    const res = await request(app)
      .post('/api/payment-config/verify')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);

    expect(res.status).toBe(400);
    expect(res.body.detail).toContain('Authentication failed');

    const stored = await getDB().collection('payment_configs').findOne({ collegeId: collegeA });
    expect(stored.status).toBe('error');
    expect(stored.lastVerifiedAt).toBeTruthy();

    // a config in `error` state does not serve payments
    const { getCollegePaymentConfig } = require('../src/routes/payment-config');
    expect(await getCollegePaymentConfig(collegeA)).toBeNull();
  });

  it('a college whose gateway is misconfigured cannot create fee orders', async () => {
    const collegeA = await insertCollege('Alpha College');
    const student = await createUser({ role: 'student', collegeId: collegeA });
    await insertConfig(collegeA, { keyId: 'rzp_test_bogus0001', secret: 'wrong-secret' });
    await getDB().collection('payment_configs').updateOne(
      { collegeId: collegeA },
      { $set: { status: 'error' } }
    );
    const fee = await insertFee({ user: student });

    const res = await request(app)
      .post('/api/fees/pay')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ feeId: String(fee) });

    expect(res.status).toBe(400);
    expect(res.body.detail).toContain('not configured');
    // and no outbound gateway call was made at all
    expect(fetchCalls).toHaveLength(0);
  });
});
