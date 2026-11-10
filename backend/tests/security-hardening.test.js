// Phase 10.1 — security hardening regression gate.
//
// Every test here pins a fix for a defect that was found by static review
// (no exploitation, no attack tooling — the defects were read out of the
// source and reproduced with ordinary API calls from a test client).
//
//   1. role aliases must not bypass a privilege guard
//   2. an unknown role must be rejected
//   3. the tenant filter must FAIL CLOSED for a college-less account
//   4. only a super admin may target another college (academic structure)
//   5. the email is an identity key: it must stay unique, and changing it
//      must invalidate the account's sessions
//   6. a new account must always belong to a resolvable college
//   7. the bulk import must be bounded
//   8. the seed scripts must not carry credentials or a shared password

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { issueToken, hashPassword } = require('../src/auth');

const app = buildTestApp();
const ROOT = path.join(__dirname, '..', '..');

beforeEach(async () => {
  await resetDb();
  await Promise.all(
    ['users', 'academic_sessions', 'programs', 'courses', 'colleges', 'security_audit_log']
      .map(c => getDB().collection(c).deleteMany({}).catch(() => {}))
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function insertCollege(name, code) {
  const { insertedId } = await getDB().collection('colleges').insertOne({
    name, code, address: '', phone: '', email: '', createdAt: new Date().toISOString(),
  });
  return insertedId;
}

/** A user with NO college — the "orphan" account shape. */
async function insertCollegelessUser({ role = 'student' } = {}) {
  const doc = {
    name: 'Orphan Account',
    email: `orphan-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.com`,
    passwordHash: await hashPassword('password123'),
    role,
    college: 'Unknown College',
    collegeId: null,
    status: 'active',
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  const { insertedId } = await getDB().collection('users').insertOne(doc);
  return { ...doc, _id: insertedId, id: String(insertedId) };
}

describe('10.1 — role aliases cannot bypass a privilege guard', () => {
  it('a college_admin cannot create an account with the legacy "superadmin" alias', async () => {
    const admin = await createUser({ role: 'college_admin' });

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ name: 'Sneaky', email: `sneaky-${Date.now()}@test.com`, role: 'superadmin' });

    expect(res.status).toBe(403);
    expect(await getDB().collection('users').countDocuments({ role: 'superadmin' })).toBe(0);
    expect(await getDB().collection('users').countDocuments({ role: 'super_admin' })).toBe(0);
  });

  it('a college_admin cannot create an account with the legacy "collegeAdmin" alias', async () => {
    const admin = await createUser({ role: 'college_admin' });

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ name: 'Sneaky2', email: `sneaky2-${Date.now()}@test.com`, role: 'collegeAdmin' });

    expect(res.status).toBe(403);
    expect(await getDB().collection('users').countDocuments({ role: 'collegeAdmin' })).toBe(0);
  });

  it('a college_admin cannot PROMOTE an existing user with the alias', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const victim = await createUser({ role: 'student', collegeId: admin.collegeId });

    const res = await request(app)
      .put(`/api/admin/users/${victim._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ role: 'superadmin' });

    expect(res.status).toBe(403);
    const after = await getDB().collection('users').findOne({ _id: victim._id });
    expect(after.role).toBe('student');
  });

  it('rejects an unknown role outright', async () => {
    const admin = await createUser({ role: 'college_admin' });

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ name: 'Bogus', email: `bogus-${Date.now()}@test.com`, role: 'hacker' });

    expect(res.status).toBe(400);
    expect(await getDB().collection('users').countDocuments({ role: 'hacker' })).toBe(0);
  });

  it('a super admin can still create a super admin (canonical role)', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const collegeId = await insertCollege('Alpha College', 'ALP');

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`)
      .send({ name: 'Real Admin', email: `real-${Date.now()}@test.com`, role: 'super_admin', collegeId });

    expect(res.status).toBe(200);
    const created = await getDB().collection('users').findOne({ email: res.body?.email || /^real-/ });
    expect(created).toBeTruthy();
  });
});

describe('10.1 — the tenant filter fails closed', () => {
  it('an account with no college sees NO courses (not every college\'s)', async () => {
    await insertCollege('Alpha College', 'ALP');
    await getDB().collection('courses').insertOne({
      name: 'Secret Course', code: 'SEC101', collegeId: oidOf(await insertCollege('Beta College', 'BET')), department: 'CS',
    });
    const orphan = await insertCollegelessUser();

    const res = await request(app)
      .get('/api/courses')
      .set('Authorization', `Bearer ${issueToken({ _id: String(orphan._id), role: orphan.role, collegeId: null })}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body) ? res.body : res.body.items || []).toHaveLength(0);
  });

  it('a college-less account is refused by the tenant gate', async () => {
    const orphan = await insertCollegelessUser();
    const res = await request(app)
      .get('/api/fees/me')
      .set('Authorization', `Bearer ${issueToken({ _id: String(orphan._id), role: orphan.role, collegeId: null })}`);
    expect(res.status).toBe(403);
  });
});

describe('10.1 — cross-tenant academic writes', () => {
  it('a college_admin cannot write into another college (college_id is ignored)', async () => {
    const collegeA = await insertCollege('Alpha College', 'ALP');
    const collegeB = await insertCollege('Beta College', 'BET');
    const adminA = await createUser({ role: 'college_admin', collegeId: collegeA });

    // Beta has a current session that must survive Alpha's attempt.
    await getDB().collection('academic_sessions').insertOne({
      name: 'Beta 2026', collegeId: collegeB, isCurrent: true, startDate: '2026-01-01', endDate: '2026-12-31',
      createdAt: new Date().toISOString(),
    });

    const res = await request(app)
      .post('/api/academic/sessions')
      .set('Authorization', `Bearer ${tokenFor(adminA)}`)
      .send({ name: 'Injected 2026', college_id: String(collegeB), is_current: true });

    expect([200, 201]).toContain(res.status);

    const betaSessions = await getDB().collection('academic_sessions').find({ collegeId: collegeB }).toArray();
    expect(betaSessions).toHaveLength(1);
    expect(betaSessions[0].isCurrent).toBe(true); // Beta's flag untouched

    const alphaSessions = await getDB().collection('academic_sessions').find({ collegeId: collegeA }).toArray();
    expect(alphaSessions).toHaveLength(1);
    expect(alphaSessions[0].collegeId.toString()).toBe(String(collegeA));
  });
});

describe('10.1 — the email is an identity key', () => {
  it('refuses to move an account onto an email that is already taken', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const target = await createUser({ role: 'student', collegeId: admin.collegeId });
    // a DIFFERENT account already owns this address
    const taken = 'taken-email@example.com';
    await getDB().collection('users').insertOne({
      name: 'Owner Of Email',
      email: taken,
      passwordHash: 'x',
      role: 'student',
      collegeId: admin.collegeId,
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    const res = await request(app)
      .put(`/api/admin/users/${target._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ email: taken });

    expect(res.status).toBe(409);
    const after = await getDB().collection('users').findOne({ _id: target._id });
    expect(after.email).not.toBe(taken);
  });

  it('changing the email forces a password change and invalidates existing sessions', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const target = await createUser({ role: 'student', collegeId: admin.collegeId });
    const before = await getDB().collection('users').findOne({ _id: target._id });
    const tokenVersionBefore = before.tokenVersion || 0;

    const res = await request(app)
      .put(`/api/admin/users/${target._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ email: `moved-${Date.now()}@example.com` });

    expect(res.status).toBe(200);
    const after = await getDB().collection('users').findOne({ _id: target._id });
    expect(after.email).toMatch(/^moved-/);
    expect(after.mustChangePassword).toBe(true);
    expect(after.tokenVersion || 0).toBe(tokenVersionBefore + 1);

    // the old token is now rejected (SEC-017 revocation path)
    const old = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tokenFor(target)}`);
    expect(old.status).toBe(401);
  });
});

describe('10.1 — a new account always belongs to a resolvable college', () => {
  it('resolves the college from the NAME the admin UI sends', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const collegeName = `Phase 10.1 College ${Date.now()}`;
    const collegeId = await insertCollege(collegeName, `P${Date.now() % 100000}`);

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${tokenFor(superAdmin)}`)
      .send({ name: 'Named Student', email: `named-${Date.now()}@test.com`, college: collegeName });

    expect(res.status).toBe(200);
    const created = await getDB().collection('users').findOne({ email: /^named-/ });
    expect(created).toBeTruthy();
    expect(String(created.collegeId)).toBe(String(collegeId));
    expect(created.collegeId).not.toBeNull();
  });

  it('refuses to create an account with no college at all', async () => {
    // A super admin whose OWN account has no college (the legacy Atlas shape
    // the UI never produces, but the data still contains) must not be able
    // to mint an account that belongs to no college either.
    const orphanSuper = await insertCollegelessUser({ role: 'super_admin' });
    await insertCollege('Some College', 'SOM');

    const res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${issueToken({ _id: String(orphanSuper._id), role: 'super_admin', collegeId: null })}`)
      .send({ name: 'Orphan', email: `orphan-create-${Date.now()}@test.com` });

    expect(res.status).toBe(400);
    expect(await getDB().collection('users').countDocuments({ email: /^orphan-create-/ })).toBe(0);
  });
});

describe('10.1 — the bulk import is bounded', () => {
  it('refuses a CSV with more than 2000 rows', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const header = 'name,email,role\n';
    const rows = Array.from({ length: 2100 }, (_, i) => `User${i},bulk${i}@test.com,student`).join('\n');

    const res = await request(app)
      .post('/api/admin/users/bulk-import')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ csv_text: header + rows });

    expect(res.status).toBe(413);
    expect(await getDB().collection('users').countDocuments({ email: /^bulk/ })).toBe(0);
  });

  it('refuses a CSV larger than 2 MB', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const big = `name,email,role\n${'x'.repeat(3 * 1024 * 1024)},big@test.com,student`;

    const res = await request(app)
      .post('/api/admin/users/bulk-import')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ csv_text: big });

    expect(res.status).toBe(413);
  });
});

describe('10.1 — the seed scripts carry no credentials', () => {
  const seeds = ['backend/prisma/seed-atlas.js', 'backend/prisma/seed.js'];

  it('no hardcoded Atlas user/password and no shared seed password', () => {
    for (const rel of seeds) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect({ file: rel, literalCredential: /ATLAS_(USER|PASS|HOSTS)\s*=\s*'/.test(src) }).toEqual({ file: rel, literalCredential: false });
      expect({ file: rel, literalPassword: /bcrypt\.hash\(\s*'/.test(src) }).toEqual({ file: rel, literalPassword: false });
    }
  });

  it('the Atlas seed refuses to run without the env credentials', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/prisma/seed-atlas.js'), 'utf8');
    expect(src).toMatch(/process\.env\.ATLAS_USER/);
    expect(src).toMatch(/process\.env\.ATLAS_PASS/);
    expect(src).toMatch(/refusing to connect/);
  });
});

// helper: ObjectId of a freshly inserted college
function oidOf(id) {
  const { oid } = require('../src/db');
  return oid(id);
}
