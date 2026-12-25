// Phase 9.3 — admin-initiated Razorpay refunds.
//
// Refunds are issued with the payment's OWN college keys (never another
// college's, never the platform account), recorded on fee_payments, and
// completed via refund.* webhooks. The fee obligation itself is untouched
// (fees.status stays 'paid' — a refund settles money, not the debt).

const crypto = require('crypto');
const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { encrypt } = require('../src/encryption');

const app = buildTestApp();

const WEBHOOK_SECRET = 'college_webhook_secret_test';
const KEY_ID = 'rzp_test_keyid01';

let previousWebhookSecret;

beforeAll(() => {
  previousWebhookSecret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
  process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET = 'platform_webhook_secret_test';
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
  // Same local workaround as the other payment suites.
  await Promise.all(
    ['payment_configs', 'fee_payments', 'payment_receipts', 'processed_payments', 'webhook_logs']
      .map(c => getDB().collection(c).deleteMany({}).catch(() => {}))
  );
});

const hmac = (body, secret) => crypto.createHmac('sha256', secret).update(body).digest('hex');

async function insertCollege(name) {
  const { insertedId } = await getDB().collection('colleges').insertOne({
    name,
    code: `T-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    createdAt: new Date().toISOString(),
  });
  return insertedId;
}

async function insertConfig(collegeId) {
  await getDB().collection('payment_configs').insertOne({
    collegeId,
    provider: 'razorpay',
    mode: 'test',
    keyId: KEY_ID,
    keySecret: encrypt('college_gateway_secret_test'),
    webhookSecret: encrypt(WEBHOOK_SECRET),
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

async function insertFeePayment({ student, collegeId, amount = 50000, status = 'captured', paymentId = 'pay_refund_1', refundStatus } = {}) {
  const doc = {
    collegeId,
    studentId: student ? student._id : '0000000000000000000000aa',
    amount,
    currency: 'INR',
    status,
    razorpayPaymentId: paymentId,
    createdAt: new Date().toISOString(),
  };
  if (refundStatus) doc.refundStatus = refundStatus;
  const { insertedId } = await getDB().collection('fee_payments').insertOne(doc);
  return insertedId;
}

describe('POST /api/fees/:id/refund — initiation', () => {
  it('issues a full refund in the test environment and records it', async () => {
    const student = await createUser({ role: 'student' });
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(student.collegeId);
    const feeId = await insertFeePayment({ student, collegeId: student.collegeId });

    const res = await request(app)
      .post(`/api/fees/${feeId}/refund`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ reason: 'paid twice' });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.refundId).toMatch(/^rfnd_test_/);
    expect(res.body.refundAmount).toBe(50000);
    expect(res.body.fullRefund).toBe(true);
    expect(res.body.refundStatus).toBe('processed');

    const row = await getDB().collection('fee_payments').findOne({ _id: feeId });
    expect(row.refundStatus).toBe('processed');
    expect(row.refundReason).toBe('paid twice');
    expect(row.refundedAt).toBeTruthy();

    // fee obligation unchanged — the refund settles money, not the debt
    const fee = await getDB().collection('fees').findOne({});
    expect(fee).toBeNull();

    // student notified
    const notif = await getDB().collection('notifications').findOne({ title: 'Refund Initiated' });
    expect(notif).not.toBeNull();
  });

  it('supports a partial refund and records the exact amount', async () => {
    const student = await createUser({ role: 'student' });
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(student.collegeId);
    const feeId = await insertFeePayment({ student, collegeId: student.collegeId, amount: 50000 });

    const res = await request(app)
      .post(`/api/fees/${feeId}/refund`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ amount: 20000 });
    expect(res.status).toBe(200);
    expect(res.body.refundAmount).toBe(20000);
    expect(res.body.fullRefund).toBe(false);
  });

  it('is idempotent: a completed refund is reported, never re-issued', async () => {
    const student = await createUser({ role: 'student' });
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(student.collegeId);
    const feeId = await insertFeePayment({
      student, collegeId: student.collegeId, refundStatus: 'processed',
    });
    await getDB().collection('fee_payments').updateOne(
      { _id: feeId },
      { $set: { refundId: 'rfnd_existing', refundAmount: 50000, refundedAt: new Date().toISOString() } }
    );

    const res = await request(app)
      .post(`/api/fees/${feeId}/refund`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.alreadyRefunded).toBe(true);
    expect(res.body.refundId).toBe('rfnd_existing');

    const row = await getDB().collection('fee_payments').findOne({ _id: feeId });
    expect(row.refundId).toBe('rfnd_existing');
  });

  it('rejects unrefudable statuses, over-amounts and non-positive amounts', async () => {
    const student = await createUser({ role: 'student' });
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(student.collegeId);

    const failed = await insertFeePayment({ student, collegeId: student.collegeId, status: 'failed' });
    const notRefundable = await request(app)
      .post(`/api/fees/${failed}/refund`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({});
    expect(notRefundable.status).toBe(400);

    const ok = await insertFeePayment({ student, collegeId: student.collegeId, paymentId: 'pay_refund_2' });
    const over = await request(app)
      .post(`/api/fees/${ok}/refund`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ amount: 50001 });
    expect(over.status).toBe(400);

    const zero = await request(app)
      .post(`/api/fees/${ok}/refund`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ amount: 0 });
    expect(zero.status).toBe(400);
  });

  it('denies students and cross-college admins', async () => {
    const student = await createUser({ role: 'student' });
    const otherCollege = await insertCollege('Other College');
    const foreignAdmin = await createUser({ role: 'college_admin', collegeId: otherCollege });
    await insertConfig(student.collegeId);
    const feeId = await insertFeePayment({ student, collegeId: student.collegeId });

    const asStudent = await request(app)
      .post(`/api/fees/${feeId}/refund`)
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({});
    expect(asStudent.status).toBe(403);

    const asForeign = await request(app)
      .post(`/api/fees/${feeId}/refund`)
      .set('Authorization', `Bearer ${tokenFor(foreignAdmin)}`)
      .send({});
    expect(asForeign.status).toBe(404);
  });

  it('writes a payment_refund audit row', async () => {
    const student = await createUser({ role: 'student' });
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(student.collegeId);
    const feeId = await insertFeePayment({ student, collegeId: student.collegeId });

    const res = await request(app)
      .post(`/api/fees/${feeId}/refund`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ amount: 50000, reason: 'wrong amount' });
    expect(res.status).toBe(200);

    const rows = await getDB().collection('security_audit_log')
      .find({ action: 'payment_refund.initiate' }).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0].details.refundAmount).toBe(50000);
    expect(rows[0].details.reason).toBe('wrong amount');
  });
});

describe('refund webhooks — completion side', () => {
  function refundBody({ refundId, paymentId, collegeId, event = 'refund.processed' }) {
    return JSON.stringify({
      entity: 'event',
      event,
      payload: {
        refund: {
          entity: {
            id: refundId,
            payment_id: paymentId,
            amount: 50000,
            status: 'processed',
            notes: { collegeId: String(collegeId) },
          },
        },
      },
    });
  }

  it('marks the payment refund processed on refund.processed', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);
    const feeId = await insertFeePayment({
      student, collegeId: student.collegeId, paymentId: 'pay_wh_r1', refundStatus: 'created',
    });

    const body = refundBody({ refundId: 'rfnd_wh_1', paymentId: 'pay_wh_r1', collegeId: student.collegeId });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(body, WEBHOOK_SECRET))
      .send(body);
    expect(res.status).toBe(200);

    const row = await getDB().collection('fee_payments').findOne({ _id: feeId });
    expect(row.refundStatus).toBe('processed');
    expect(row.refundId).toBe('rfnd_wh_1');
    expect(row.refundedAt).toBeTruthy();
  });

  it('never clobbers a terminal refund with a late refund.created', async () => {
    const student = await createUser({ role: 'student' });
    await insertConfig(student.collegeId);
    const feeId = await insertFeePayment({
      student, collegeId: student.collegeId, paymentId: 'pay_wh_r2', refundStatus: 'processed',
    });

    const body = refundBody({
      refundId: 'rfnd_wh_2', paymentId: 'pay_wh_r2', collegeId: student.collegeId, event: 'refund.created',
    });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(body, WEBHOOK_SECRET))
      .send(body);
    expect(res.status).toBe(200);

    const row = await getDB().collection('fee_payments').findOne({ _id: feeId });
    expect(row.refundStatus).toBe('processed');
  });
});
