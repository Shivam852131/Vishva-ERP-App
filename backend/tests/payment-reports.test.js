// Phase 9.5 — settlement report, receipt PDF, subscription webhooks.
//
// - GET /fees/reports/settlement: ledger-computed gross/refunded/net per
//   college (tenant-isolated, date-windowable, super/targetable).
// - GET /fees/receipts/:id/pdf: pdfkit receipt, owner or same-college
//   admin only (404 for everyone else — no cross-college enumeration).
// - webhook payment.captured for purpose=erp_subscription activates the
//   platform subscription without requiring /subscription/verify; replay
//   stays exactly-once; payment.failed notifies the buyer.

const crypto = require('crypto');
const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');

const app = buildTestApp();

const PLATFORM_SECRET = 'platform_webhook_secret_test';
const WEBHOOK_SECRET = 'college_webhook_secret_test';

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
  // Same local workaround as the other payment suites (plus subscriptions,
  // which the webhook branch writes).
  await Promise.all(
    ['payment_configs', 'fee_payments', 'payment_receipts', 'processed_payments', 'webhook_logs', 'subscriptions']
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

async function insertFeePayment({ collegeId, amount, status = 'captured', refundStatus, refundAmount, createdAt }) {
  const doc = {
    collegeId,
    studentId: '0000000000000000000000aa',
    amount,
    currency: 'INR',
    status,
    createdAt: createdAt || new Date().toISOString(),
  };
  if (refundStatus) {
    doc.refundStatus = refundStatus;
    doc.refundAmount = refundAmount;
  }
  await getDB().collection('fee_payments').insertOne(doc);
}

async function insertReceipt({ student, collegeId }) {
  const { insertedId } = await getDB().collection('payment_receipts').insertOne({
    feeId: null,
    userId: student._id,
    collegeId,
    amount: 50000,
    razorpayPaymentId: 'pay_receipt_1',
    type: 'fee',
    date: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  });
  return insertedId;
}

describe('GET /fees/reports/settlement', () => {
  it('computes gross / refunded / net for the caller college only', async () => {
    const collegeA = await insertCollege('Alpha College');
    const collegeB = await insertCollege('Beta College');
    const adminA = await createUser({ role: 'college_admin', collegeId: collegeA });

    await insertFeePayment({ collegeId: collegeA, amount: 50000, status: 'captured' });
    await insertFeePayment({ collegeId: collegeA, amount: 30000, status: 'completed' });
    await insertFeePayment({
      collegeId: collegeA, amount: 20000, status: 'captured', refundStatus: 'processed', refundAmount: 20000,
    });
    // other college must not leak into the numbers
    await insertFeePayment({ collegeId: collegeB, amount: 999900, status: 'captured' });

    const res = await request(app)
      .get('/api/fees/reports/settlement')
      .set('Authorization', `Bearer ${tokenFor(adminA)}`);

    expect(res.status).toBe(200);
    expect(res.body.collegeId).toBe(String(collegeA));
    expect(res.body.gross).toBe(100000);
    expect(res.body.refunded).toBe(20000);
    expect(res.body.net).toBe(80000);
    expect(res.body.payments).toBe(3);
    expect(res.body.refundCount).toBe(1);
    expect(res.body.note).toMatch(/Razorpay/);
  });

  it('honours the from/to window', async () => {
    const admin = await createUser({ role: 'college_admin' });
    await insertFeePayment({ collegeId: admin.collegeId, amount: 50000, createdAt: '2026-01-10T00:00:00.000Z' });
    await insertFeePayment({ collegeId: admin.collegeId, amount: 30000, createdAt: '2026-03-10T00:00:00.000Z' });

    const res = await request(app)
      .get('/api/fees/reports/settlement?from=2026-02-01&to=2026-04-01')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);

    expect(res.status).toBe(200);
    expect(res.body.gross).toBe(30000);
    expect(res.body.payments).toBe(1);

    const bad = await request(app)
      .get('/api/fees/reports/settlement?from=not-a-date')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(bad.status).toBe(400);
  });

  it('denies students and lets the super admin target a college', async () => {
    const student = await createUser({ role: 'student' });
    const superAdmin = await createUser({ role: 'super_admin' });
    const collegeB = await insertCollege('Beta College');
    await insertFeePayment({ collegeId: collegeB, amount: 70000, status: 'captured' });

    const asStudent = await request(app)
      .get('/api/fees/reports/settlement')
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(asStudent.status).toBe(403);

    const asSuper = await request(app)
      .get(`/api/fees/reports/settlement?college_id=${collegeB}`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(asSuper.status).toBe(200);
    expect(asSuper.body.gross).toBe(70000);
  });
});

describe('GET /fees/receipts/:id/pdf', () => {
  it('serves a PDF to the owning student', async () => {
    const student = await createUser({ role: 'student' });
    const receiptId = await insertReceipt({ student, collegeId: student.collegeId });

    const res = await request(app)
      .get(`/api/fees/receipts/${receiptId}/pdf`)
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .responseType('buffer');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body.toString().slice(0, 4)).toBe('%PDF');
    expect(res.body.length).toBeGreaterThan(100);
  });

  it('404s for another student and for a cross-college admin; serves the same-college admin', async () => {
    const owner = await createUser({ role: 'student' });
    const other = await createUser({ role: 'student' });
    const otherCollege = await insertCollege('Other College');
    const foreign = await createUser({ role: 'college_admin', collegeId: otherCollege });
    const receiptId = await insertReceipt({ student: owner, collegeId: owner.collegeId });

    const asOther = await request(app)
      .get(`/api/fees/receipts/${receiptId}/pdf`)
      .set('Authorization', `Bearer ${tokenFor(other)}`);
    expect(asOther.status).toBe(404);

    const asForeign = await request(app)
      .get(`/api/fees/receipts/${receiptId}/pdf`)
      .set('Authorization', `Bearer ${tokenFor(foreign)}`);
    expect(asForeign.status).toBe(404);

    const ownerAdmin = await createUser({ role: 'college_admin', collegeId: owner.collegeId });
    const asAdmin = await request(app)
      .get(`/api/fees/receipts/${receiptId}/pdf`)
      .set('Authorization', `Bearer ${tokenFor(ownerAdmin)}`)
      .responseType('buffer');
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.headers['content-type']).toContain('application/pdf');
  });
});

describe('webhook subscription activation (erp_subscription)', () => {
  function subscriptionBody({ userId, plan, paymentId }) {
    return JSON.stringify({
      entity: 'event',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: 'order_sub_1',
            amount: 299900,
            currency: 'INR',
            status: 'captured',
            notes: { purpose: 'erp_subscription', plan, userId: String(userId) },
          },
        },
      },
    });
  }

  it('activates the plan without the client verify call, exactly once on replay', async () => {
    const student = await createUser({ role: 'student' });
    const body = subscriptionBody({ userId: student._id, plan: 'pro', paymentId: 'pay_sub_1' });
    const sig = hmac(body, PLATFORM_SECRET);

    const first = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(body);
    expect(first.status).toBe(200);

    let subs = await getDB().collection('subscriptions').find({}).toArray();
    expect(subs).toHaveLength(1);
    expect(subs[0].status).toBe('active');
    expect(subs[0].plan).toBe('pro');
    expect(subs[0].amount).toBe(299900);
    expect(subs[0].razorpayPaymentId).toBe('pay_sub_1');
    expect(subs[0].userId.toString()).toBe(student._id.toString());

    const second = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(body);
    expect(second.status).toBe(200);

    subs = await getDB().collection('subscriptions').find({}).toArray();
    expect(subs).toHaveLength(1);

    const notif = await getDB().collection('notifications').findOne({ title: 'Subscription Activated' });
    expect(notif).not.toBeNull();
  });

  it('notifies the buyer on a failed subscription payment', async () => {
    const student = await createUser({ role: 'student' });
    const body = JSON.stringify({
      entity: 'event',
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_sub_failed',
            order_id: 'order_sub_2',
            amount: 299900,
            notes: { purpose: 'erp_subscription', plan: 'pro', userId: String(student._id), feeId: 'not-a-fee' },
            error_description: 'insufficient funds',
          },
        },
      },
    });

    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', hmac(body, PLATFORM_SECRET))
      .send(body);
    expect(res.status).toBe(200);

    const notif = await getDB().collection('notifications')
      .findOne({ title: 'Payment Failed', 'recipientIds.0': student._id });
    expect(notif).not.toBeNull();
  });
});
