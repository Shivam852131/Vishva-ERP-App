// Phase 9.1 — Multi-College Razorpay Payment Management: security and
// correctness fixes.
//
// Covers the defects found in the payment audit:
// - webhook raw-Buffer body parse bug (college resolution + event dispatch
//   silently no-op'd in production — every event must now act on state)
// - webhook secret fail-closed (no platform-secret fallback for college
//   events, and the audit row in `webhook_logs`)
// - exactly-once ledger recording across verify/webhook/replays
//   (`processed_payments` claim, no duplicate fee_payments rows)
// - fees/verify order binding + student ownership + no stored signature
// - college-payments/verify server amount authority + no orphan rows
// - GET /fees intra-college enumeration closed for non-admins
// - payment-config: collegeId-first resolution, tail-free masking,
//   keep-existing-secret update, config-change audit logging

const crypto = require('crypto');
const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { encrypt } = require('../src/encryption');

const app = buildTestApp();

const PLATFORM_SECRET = 'platform_webhook_secret_test';
const COLLEGE_SECRET = 'college_gateway_secret_test';
const WEBHOOK_SECRET = 'college_webhook_secret_test';
const KEY_ID = 'rzp_test_keyid01';

let previousWebhookSecret;

beforeAll(() => {
  previousWebhookSecret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
  process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET = PLATFORM_SECRET;
});

afterAll(async () => {
  if (previousWebhookSecret === undefined) {
    delete process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
  } else {
    process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET = previousWebhookSecret;
  }
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetDb();
  // resetDb's list predates the payment collections (same workaround as
  // timing-safe.test.js) — plus the two collections this phase writes.
  await Promise.all(
    ['payment_configs', 'fee_payments', 'payment_receipts', 'processed_payments', 'webhook_logs']
      .map(c => getDB().collection(c).deleteMany({}).catch(() => {}))
  );
});

const hmac = (body, secret) => crypto.createHmac('sha256', secret).update(body).digest('hex');
const sigFor = (orderId, paymentId, secret) => hmac(`${orderId}|${paymentId}`, secret);

async function insertCollege(name) {
  const { insertedId } = await getDB().collection('colleges').insertOne({
    name,
    code: `T-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    createdAt: new Date().toISOString(),
  });
  return insertedId;
}

async function insertConfig(collegeId, { gatewaySecret = COLLEGE_SECRET, webhookSecret = WEBHOOK_SECRET, keyId = KEY_ID } = {}) {
  await getDB().collection('payment_configs').insertOne({
    collegeId,
    provider: 'razorpay',
    mode: 'test',
    keyId,
    keySecret: encrypt(gatewaySecret),
    webhookSecret: webhookSecret ? encrypt(webhookSecret) : null,
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

async function insertFee({ user, amount = 50000, razorpayOrderId } = {}) {
  const doc = {
    userId: user._id,
    collegeId: user.collegeId,
    type: 'tuition',
    amount,
    status: 'pending',
    receiptId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (razorpayOrderId) doc.razorpayOrderId = razorpayOrderId;
  const { insertedId } = await getDB().collection('fees').insertOne(doc);
  return insertedId;
}

function webhookBody({ event, payment }) {
  return JSON.stringify({ entity: 'event', event, payload: { payment: { entity: payment } } });
}

function capturedPayment({ paymentId, orderId, fee, collegeId, amount = 50000 }) {
  return {
    id: paymentId,
    order_id: orderId,
    amount,
    currency: 'INR',
    status: 'captured',
    notes: { feeId: String(fee), collegeId: String(collegeId), feeType: 'tuition' },
  };
}

describe('POST /api/webhooks/razorpay — raw-Buffer parsing (production regression)', () => {
  it('marks the fee paid and records one ledger row for a properly signed captured event', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);
    const fee = await insertFee({ user: student });

    const payment = capturedPayment({
      paymentId: 'pay_wh_1',
      orderId: 'order_wh_1',
      fee,
      collegeId: student.collegeId,
    });
    const body = webhookBody({ event: 'payment.captured', payment });

    // Raw string body => express.raw delivers a Buffer (the production path
    // that the old parse branch silently dropped).
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(body, WEBHOOK_SECRET))
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const feeAfter = await getDB().collection('fees').findOne({ _id: fee });
    expect(feeAfter.status).toBe('paid');
    const ledgerRows = await getDB().collection('fee_payments')
      .countDocuments({ razorpayPaymentId: 'pay_wh_1' });
    expect(ledgerRows).toBe(1);
  });

  it('fails closed when the note names a college that has no webhook secret (no platform fallback)', async () => {
    const unknownCollege = await insertCollege('Unconfigured College');
    const payment = capturedPayment({
      paymentId: 'pay_wh_2',
      orderId: 'order_wh_2',
      fee: '000000000000000000000001',
      collegeId: unknownCollege,
    });
    const body = webhookBody({ event: 'payment.captured', payment });

    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(body, PLATFORM_SECRET))
      .send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No webhook secret');
  });

  it('writes a replay-audit row for a valid platform event', async () => {
    const body = JSON.stringify({ event: 'payment.authorized' });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(body, PLATFORM_SECRET))
      .send(body);

    expect(res.status).toBe(200);
    const logs = await getDB().collection('webhook_logs').find({}).toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0].event).toBe('payment.authorized');
  });
});

describe('webhook idempotency — same payment processed once', () => {
  it('records exactly one ledger row when the captured event is delivered twice', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);
    const fee = await insertFee({ user: student });

    const payment = capturedPayment({
      paymentId: 'pay_wh_dup',
      orderId: 'order_wh_dup',
      fee,
      collegeId: student.collegeId,
    });
    const body = webhookBody({ event: 'payment.captured', payment });
    const sig = hmac(body, WEBHOOK_SECRET);

    const first = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(body);
    expect(first.status).toBe(200);

    const second = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(body);
    expect(second.status).toBe(200);

    expect(await getDB().collection('fee_payments').countDocuments({ razorpayPaymentId: 'pay_wh_dup' })).toBe(1);
    expect(await getDB().collection('processed_payments').countDocuments({})).toBe(1);
    expect(await getDB().collection('webhook_logs').countDocuments({})).toBe(2);
    expect(await getDB().collection('payment_receipts').countDocuments({ razorpayPaymentId: 'pay_wh_dup' })).toBe(1);
  });
});

describe('POST /api/fees/verify — binding, ownership, idempotency', () => {
  it('rejects a verify whose order id does not match the fee, writing nothing', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);
    const fee = await insertFee({ user: student, razorpayOrderId: 'order_right' });

    const res = await request(app)
      .post('/api/fees/verify')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        feeId: String(fee),
        razorpayOrderId: 'order_wrong',
        razorpayPaymentId: 'pay_v1',
        razorpaySignature: sigFor('order_wrong', 'pay_v1', COLLEGE_SECRET),
      });

    expect(res.status).toBe(400);
    expect(res.body.detail).toBe('Payment order does not match this fee.');
    expect(await getDB().collection('fee_payments').countDocuments({})).toBe(0);
    expect((await getDB().collection('fees').findOne({ _id: fee })).status).toBe('pending');
  });

  it('forbids a student from verifying another student fee', async () => {
    const owner = await createUser({ role: 'student' });
    const other = await createUser({ role: 'student' });
    await insertConfig(owner.collegeId);
    const fee = await insertFee({ user: owner });

    const res = await request(app)
      .post('/api/fees/verify')
      .set('Authorization', `Bearer ${tokenFor(other)}`)
      .send({
        feeId: String(fee),
        razorpayOrderId: 'order_v2',
        razorpayPaymentId: 'pay_v2',
        razorpaySignature: sigFor('order_v2', 'pay_v2', COLLEGE_SECRET),
      });

    expect(res.status).toBe(403);
    expect(await getDB().collection('fee_payments').countDocuments({})).toBe(0);
  });

  it('accepts the owner, is idempotent, and never persists the raw signature', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);
    const fee = await insertFee({ user: student });

    const payload = {
      feeId: String(fee),
      razorpayOrderId: 'order_v3',
      razorpayPaymentId: 'pay_v3',
      razorpaySignature: sigFor('order_v3', 'pay_v3', COLLEGE_SECRET),
    };

    const first = await request(app)
      .post('/api/fees/verify')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send(payload);
    expect(first.status).toBe(200);
    expect(first.body.amount).toBe(50000);

    const second = await request(app)
      .post('/api/fees/verify')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send(payload);
    expect(second.status).toBe(200);
    expect(second.body.feeId).toBe(first.body.feeId);
    expect(second.body.razorpayPaymentId).toBe('pay_v3');

    expect(await getDB().collection('fee_payments').countDocuments({})).toBe(1);
    expect(await getDB().collection('processed_payments').countDocuments({})).toBe(1);

    const row = await getDB().collection('fee_payments').findOne({ razorpayPaymentId: 'pay_v3' });
    expect(row.razorpaySignature).toBeUndefined();
    expect((await getDB().collection('fees').findOne({ _id: fee })).status).toBe('paid');
  });
});

describe('POST /api/college-payments/verify — server amount authority', () => {
  it('records the fee amount, never the client amount', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);
    const fee = await insertFee({ user: student, amount: 50000 });

    const res = await request(app)
      .post('/api/college-payments/verify')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        feeId: String(fee),
        razorpayOrderId: 'order_cp1',
        razorpayPaymentId: 'pay_cp1',
        razorpaySignature: sigFor('order_cp1', 'pay_cp1', COLLEGE_SECRET),
        amount: 999999, // forged — must not be recorded
      });

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(50000);
    const row = await getDB().collection('fee_payments').findOne({ razorpayPaymentId: 'pay_cp1' });
    expect(row.amount).toBe(50000);
    expect(row.amountSource).toBe('fee_record');
    expect(row.razorpaySignature).toBeUndefined();
  });

  it('writes no orphan row for an unknown fee id', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);

    const res = await request(app)
      .post('/api/college-payments/verify')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        feeId: '000000000000000000000099',
        razorpayOrderId: 'order_cp2',
        razorpayPaymentId: 'pay_cp2',
        razorpaySignature: sigFor('order_cp2', 'pay_cp2', COLLEGE_SECRET),
        amount: 50000,
      });

    expect(res.status).toBe(404);
    expect(await getDB().collection('fee_payments').countDocuments({})).toBe(0);
  });
});

describe('GET /api/fees — role scoping', () => {
  it('students list only their own fees; college_admins list the college', async () => {
    const studentA = await createUser({ role: 'student' });
    const studentB = await createUser({ role: 'student' });
    const admin = await createUser({ role: 'college_admin' });
    await insertFee({ user: studentA });
    await insertFee({ user: studentB });

    const asStudent = await request(app)
      .get('/api/fees')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`);
    expect(asStudent.status).toBe(200);
    expect(asStudent.body).toHaveLength(1);
    expect(asStudent.headers['x-total-count']).toBe('1');

    const asAdmin = await request(app)
      .get('/api/fees')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body).toHaveLength(2);
  });
});

describe('payment-config — resolution, masking, update, audit', () => {
  it('resolves a college_admin by collegeId even when the college name does not match', async () => {
    // createUser stamps `college: 'Vishva Institute of Technology'` but the
    // colleges we inserted have other names — the old name-lookup branch
    // 404'd here.
    const collegeB = await insertCollege('Beta College');
    const admin = await createUser({ role: 'college_admin', collegeId: collegeB });
    await insertConfig(collegeB, { keyId: 'rzp_test_beta01' });

    const res = await request(app)
      .get('/api/payment-config')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(true);
    expect(res.body.keyId).toBe('rzp_test_beta01');
  });

  it('lets a super_admin read a targeted college via ?collegeId=', async () => {
    const collegeB = await insertCollege('Beta College');
    const superAdmin = await createUser({ role: 'super_admin' });
    await insertConfig(collegeB, { keyId: 'rzp_test_beta02' });

    const res = await request(app)
      .get(`/api/payment-config?collegeId=${collegeB}`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(res.status).toBe(200);
    expect(res.body.keyId).toBe('rzp_test_beta02');
  });

  it('masks the secret without revealing its tail', async () => {
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(admin.collegeId, { gatewaySecret: 'supersecretpassword' });

    const res = await request(app)
      .get('/api/payment-config')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.keySecretMasked).toBe('supersec****');
    expect(res.body.keySecretMasked).not.toContain('word'); // old mask leaked the last 4
  });

  it('allows updating credentials without repeating the secret', async () => {
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(admin.collegeId, { gatewaySecret: 'original-secret' });

    const res = await request(app)
      .post('/api/payment-config')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ keyId: 'rzp_test_rotated1', mode: 'live' });
    expect(res.status).toBe(200);

    const stored = await getDB().collection('payment_configs').findOne({ collegeId: admin.collegeId });
    expect(stored.keyId).toBe('rzp_test_rotated1');
    expect(stored.mode).toBe('live');
    const { decrypt } = require('../src/encryption');
    expect(decrypt(stored.keySecret)).toBe('original-secret');
  });

  it('rejects a first-time save without a secret', async () => {
    const admin = await createUser({ role: 'college_admin' });

    const res = await request(app)
      .post('/api/payment-config')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ keyId: 'rzp_test_newcfg01' });

    expect(res.status).toBe(400);
    expect(await getDB().collection('payment_configs').countDocuments({})).toBe(0);
  });

  it('writes a security audit row on save, with no secret material in it', async () => {
    const admin = await createUser({ role: 'college_admin' });

    const res = await request(app)
      .post('/api/payment-config')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ keyId: 'rzp_test_audit01', keySecret: 'audit-check-secret' });
    expect(res.status).toBe(200);

    const rows = await getDB().collection('security_audit_log')
      .find({ action: 'payment_config.save' }).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0].collegeId.toString()).toBe(admin.collegeId.toString());
    expect(JSON.stringify(rows[0].details)).not.toContain('audit-check-secret');
    expect(rows[0].details.keyIdPrefix).toBe('rzp_test');
  });
});
