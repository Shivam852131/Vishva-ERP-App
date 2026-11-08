// Phase 9.2 — Super Admin payment gateway management.
//
// The platform owner could not see, toggle, or inspect a college's
// Razorpay configuration. The /api/admin/payments surface (super_admin
// only) now provides: college list with config status + search/filter,
// per-college detail (metrics, webhook log, config audit trail),
// enable/disable toggle, live connection test, and config deletion.
// College admins get a non-destructive toggle for their own college via
// POST /payment-config/toggle. college-payments history/stats now accept
// a super-admin college_id target.

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { encrypt } = require('../src/encryption');

const app = buildTestApp();

beforeEach(async () => {
  await resetDb();
  // Same local workaround as the other payment suites.
  await Promise.all(
    ['payment_configs', 'fee_payments', 'payment_receipts', 'processed_payments', 'webhook_logs']
      .map(c => getDB().collection(c).deleteMany({}).catch(() => {}))
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function insertCollege(name) {
  const { insertedId } = await getDB().collection('colleges').insertOne({
    name,
    code: `T-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    createdAt: new Date().toISOString(),
  });
  return insertedId;
}

async function insertConfig(collegeId, { status = 'active', keyId = 'rzp_test_keyid01', secret = 'gateway-secret' } = {}) {
  const { insertedId } = await getDB().collection('payment_configs').insertOne({
    collegeId,
    provider: 'razorpay',
    mode: 'test',
    keyId,
    keySecret: encrypt(secret),
    webhookSecret: encrypt('webhook-secret'),
    status,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return insertedId;
}

async function insertFeePayment(collegeId, { amount = 50000, status = 'completed', paymentId } = {}) {
  await getDB().collection('fee_payments').insertOne({
    feePaymentId: `fp_${paymentId || Date.now()}`,
    collegeId,
    studentId: '0000000000000000000000aa',
    amount,
    currency: 'INR',
    status,
    razorpayPaymentId: paymentId || `pay_${Date.now()}`,
    createdAt: new Date().toISOString(),
  });
}

describe('GET /api/admin/payments/colleges — RBAC', () => {
  it('denies students and college_admins; allows super_admin', async () => {
    const student = await createUser({ role: 'student' });
    const admin = await createUser({ role: 'college_admin' });
    const superAdmin = await createUser({ role: 'super_admin' });

    const asStudent = await request(app)
      .get('/api/admin/payments/colleges')
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(asStudent.status).toBe(403);

    const asAdmin = await request(app)
      .get('/api/admin/payments/colleges')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(asAdmin.status).toBe(403);

    const asSuper = await request(app)
      .get('/api/admin/payments/colleges')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(asSuper.status).toBe(200);
    expect(Array.isArray(asSuper.body)).toBe(true);
  });
});

describe('GET /api/admin/payments/colleges — list, search, filter', () => {
  it('summarises every college with masked credentials and never leaks the secret', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const alpha = await insertCollege('Alpha College');
    const beta = await insertCollege('Beta College');
    await insertConfig(alpha, { keyId: 'rzp_test_alpha01', secret: 'alpha-live-secret' });
    await insertFeePayment(alpha, { amount: 50000 });

    const res = await request(app)
      .get('/api/admin/payments/colleges')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(res.status).toBe(200);

    const row = res.body.find((r) => r.id === String(alpha));
    expect(row).toMatchObject({
      name: 'Alpha College',
      configured: true,
      status: 'active',
      keyId: 'rzp_test_alpha01',
      webhookConfigured: true,
      capturedTotal: 50000,
      capturedCount: 1,
    });
    expect(row.keySecretMasked).toBe('alpha-li****');

    const betaRow = res.body.find((r) => r.id === String(beta));
    expect(betaRow.configured).toBe(false);
    expect(betaRow.status).toBe('not_configured');

    // No raw secret anywhere in the payload.
    expect(JSON.stringify(res.body)).not.toContain('alpha-live-secret');
  });

  it('search narrows by name or code', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    await insertCollege('Gamma College');
    await insertCollege('Delta College');

    const res = await request(app)
      .get('/api/admin/payments/colleges?search=gamma')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe('Gamma College');
    expect(res.headers['x-total-count']).toBe('1');
  });

  it('status filters distinguish active / error / not configured', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const ok = await insertCollege('Active College');
    const broken = await insertCollege('Error College');
    const bare = await insertCollege('Bare College');
    await insertConfig(ok, { status: 'active' });
    await insertConfig(broken, { status: 'error' });

    const active = await request(app)
      .get('/api/admin/payments/colleges?status=active')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(active.body.map((r) => r.id)).toEqual([String(ok)]);

    const errored = await request(app)
      .get('/api/admin/payments/colleges?status=error')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(errored.body.map((r) => r.id)).toEqual([String(broken)]);

    const notConfigured = await request(app)
      .get('/api/admin/payments/colleges?status=not_configured')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(notConfigured.body.map((r) => r.id)).toContain(String(bare));
    expect(notConfigured.body.map((r) => r.id)).not.toContain(String(ok));
  });
});

describe('GET /api/admin/payments/colleges/:id — detail', () => {
  it('returns config summary, metrics, webhook log and config audit rows', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const alpha = await insertCollege('Alpha College');
    await insertConfig(alpha, { keyId: 'rzp_test_alpha01' });
    await insertFeePayment(alpha, { amount: 50000 });
    await getDB().collection('webhook_logs').insertOne({
      collegeId: alpha,
      event: 'payment.captured',
      paymentId: 'pay_x',
      orderId: 'order_x',
      createdAt: new Date().toISOString(),
    });
    await getDB().collection('security_audit_log').insertOne({
      action: 'payment_config.save',
      targetType: 'payment_config',
      targetId: 'cfg1',
      collegeId: alpha,
      actorId: alpha,
      actorName: 'Admin',
      actorRole: 'college_admin',
      ip: '',
      userAgent: '',
      details: { mode: 'test' },
      createdAt: new Date().toISOString(),
    });

    const res = await request(app)
      .get(`/api/admin/payments/colleges/${alpha}`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);

    expect(res.status).toBe(200);
    expect(res.body.college.name).toBe('Alpha College');
    expect(res.body.payment.keyId).toBe('rzp_test_alpha01');
    expect(res.body.payment.configured).toBe(true);
    expect(res.body.metrics).toMatchObject({ capturedTotal: 50000, capturedCount: 1 });
    expect(res.body.recentWebhooks).toHaveLength(1);
    expect(res.body.recentWebhooks[0].event).toBe('payment.captured');
    expect(res.body.recentConfigAudit).toHaveLength(1);
    expect(res.body.recentConfigAudit[0].action).toBe('payment_config.save');
  });

  it('404s on an unknown college', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const res = await request(app)
      .get('/api/admin/payments/colleges/000000000000000000000099')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/admin/payments/colleges/:id/toggle', () => {
  it('enables and disables a college gateway, audit-logged', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const alpha = await insertCollege('Alpha College');
    await insertConfig(alpha);

    const off = await request(app)
      .post(`/api/admin/payments/colleges/${alpha}/toggle`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`)
      .send({ enabled: false });
    expect(off.status).toBe(200);
    expect(off.body.status).toBe('inactive');
    expect((await getDB().collection('payment_configs').findOne({ collegeId: alpha })).status).toBe('inactive');

    const on = await request(app)
      .post(`/api/admin/payments/colleges/${alpha}/toggle`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`)
      .send({ enabled: true });
    expect(on.body.status).toBe('active');

    const audit = await getDB().collection('security_audit_log')
      .find({ action: 'payment_config.toggle' }).toArray();
    expect(audit).toHaveLength(2);
    expect(audit[0].details).toEqual({ from: 'inactive', to: 'active' });
  });

  it('validates the body and the target', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const alpha = await insertCollege('Alpha College');
    await insertConfig(alpha);
    const bare = await insertCollege('Bare College');

    const badBody = await request(app)
      .post(`/api/admin/payments/colleges/${alpha}/toggle`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`)
      .send({});
    expect(badBody.status).toBe(400);

    const noConfig = await request(app)
      .post(`/api/admin/payments/colleges/${bare}/toggle`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`)
      .send({ enabled: false });
    expect(noConfig.status).toBe(404);

    const unknown = await request(app)
      .post('/api/admin/payments/colleges/000000000000000000000099/toggle')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`)
      .send({ enabled: false });
    expect(unknown.status).toBe(404);
  });
});

describe('POST /api/admin/payments/colleges/:id/verify and DELETE — RBAC + targets', () => {
  it('denies non-super roles and 404s cleanly for the super admin', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const superAdmin = await createUser({ role: 'super_admin' });
    const alpha = await insertCollege('Alpha College');
    const bare = await insertCollege('Bare College');

    const asAdmin = await request(app)
      .post(`/api/admin/payments/colleges/${alpha}/verify`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(asAdmin.status).toBe(403);

    const noConfig = await request(app)
      .post(`/api/admin/payments/colleges/${bare}/verify`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(noConfig.status).toBe(404);

    const unknown = await request(app)
      .delete('/api/admin/payments/colleges/000000000000000000000099/config')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(unknown.status).toBe(404);
  });

  it('deletes a college config as super admin, audit-logged', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const alpha = await insertCollege('Alpha College');
    await insertConfig(alpha);

    const res = await request(app)
      .delete(`/api/admin/payments/colleges/${alpha}/config`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(res.status).toBe(200);
    expect(await getDB().collection('payment_configs').countDocuments({ collegeId: alpha })).toBe(0);

    const audit = await getDB().collection('security_audit_log')
      .find({ action: 'payment_config.delete' }).toArray();
    expect(audit).toHaveLength(1);
    expect(audit[0].details.via).toBe('super_admin');
  });
});

describe('POST /payment-config/toggle — college admin pauses own gateway', () => {
  it('toggles only the caller college and leaves other colleges alone', async () => {
    const alpha = await insertCollege('Alpha College');
    const beta = await insertCollege('Beta College');
    const adminA = await createUser({ role: 'college_admin', collegeId: alpha });
    await insertConfig(alpha);
    await insertConfig(beta);

    const off = await request(app)
      .post('/api/payment-config/toggle')
      .set('Authorization', `Bearer ${tokenFor(adminA)}`)
      .send({ enabled: false });
    expect(off.status).toBe(200);
    expect(off.body.status).toBe('inactive');

    expect((await getDB().collection('payment_configs').findOne({ collegeId: alpha })).status).toBe('inactive');
    expect((await getDB().collection('payment_configs').findOne({ collegeId: beta })).status).toBe('active');

    const on = await request(app)
      .post('/api/payment-config/toggle')
      .set('Authorization', `Bearer ${tokenFor(adminA)}`)
      .send({ enabled: true });
    expect(on.body.status).toBe('active');

    const audit = await getDB().collection('security_audit_log')
      .find({ action: 'payment_config.toggle', collegeId: alpha }).toArray();
    expect(audit).toHaveLength(2);
  });

  it('rejects a non-boolean body', async () => {
    const admin = await createUser({ role: 'college_admin' });
    await insertConfig(admin.collegeId);

    const res = await request(app)
      .post('/api/payment-config/toggle')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ enabled: 'yes' });
    expect(res.status).toBe(400);
  });
});

describe('college-payments history/stats — super admin targeting', () => {
  it('lets the super admin read another college via ?college_id=', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const beta = await insertCollege('Beta College');
    await insertFeePayment(beta, { amount: 50000, paymentId: 'pay_super_1' });

    const history = await request(app)
      .get(`/api/college-payments/history?college_id=${beta}`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(history.status).toBe(200);
    expect(history.body).toHaveLength(1);
    expect(history.body[0].razorpayPaymentId).toBe('pay_super_1');

    const stats = await request(app)
      .get(`/api/college-payments/stats?college_id=${beta}`)
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(stats.status).toBe(200);
    expect(stats.body.totalPayments).toBe(1);

    // The factory assigns the super admin their own college too; without a
    // target they stay inside it (no data there), never cross into Beta.
    const ownHistory = await request(app)
      .get('/api/college-payments/history')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`);
    expect(ownHistory.status).toBe(200);
    expect(ownHistory.body).toHaveLength(0);
  });
});
