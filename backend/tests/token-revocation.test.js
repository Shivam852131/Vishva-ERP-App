// SEC-017 (Phase 7.4) — tokenVersion revocation.
//
// Tokens now carry the user's `tokenVersion` at issue time;
// `userFromToken` rejects any token whose claim no longer matches the user
// record. A role change (`PUT /admin/users/:id`) bumps the version with
// `$inc`, so every session the target already holds dies immediately instead
// of surviving until JWT_EXPIRES_IN (7d in production). The socket layer
// shares `userFromToken`, so live connections are covered by the same rule.

const request = require('supertest');
const jwt = require('jsonwebtoken');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { issueToken, userFromToken } = require('../src/auth');

const app = buildTestApp();

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const auth = (user) => `Bearer ${tokenFor(user)}`;

describe('SEC-017: tokenVersion revocation on role change', () => {
  it('revokes every token the target already holds the moment their role changes', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const target = await createUser({ role: 'faculty', password: 'password123' });
    const stale = tokenFor(target);

    // the token is valid BEFORE the role change
    const before = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${stale}`);
    expect(before.status).toBe(200);

    // super admin changes the role (the only route that can)
    const changed = await request(app)
      .put(`/api/admin/users/${target.id}`)
      .set('Authorization', auth(superAdmin))
      .send({ role: 'student' });
    expect(changed.status).toBe(200);

    // the SAME token is now rejected outright — no waiting for expiry
    const after = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${stale}`);
    expect(after.status).toBe(401);

    // a fresh login carries the bumped version and works again
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: target.email, password: 'password123' });
    expect(login.status).toBe(200);
    const fresh = login.body.token;
    const ok = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${fresh}`);
    expect(ok.status).toBe(200);
    expect(ok.body.role).toBe('student');
  });

  it('does NOT revoke on non-role edits — a cosmetic rename keeps sessions alive', async () => {
    const superAdmin = await createUser({ role: 'super_admin' });
    const target = await createUser({ role: 'faculty' });
    const session = tokenFor(target);

    const changed = await request(app)
      .put(`/api/admin/users/${target.id}`)
      .set('Authorization', auth(superAdmin))
      .send({ name: 'Renamed Lecturer' });
    expect(changed.status).toBe(200);

    const still = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${session}`);
    expect(still.status).toBe(200);
  });

  it('keeps pre-7.4 tokens valid: no claim on the token AND no field on the user both read as version 0', async () => {
    const target = await createUser({ role: 'student' });
    const legacy = jwt.sign(
      { sub: String(target._id), role: target.role, collegeId: null },
      process.env.JWT_SECRET,
      { expiresIn: '1h' },
    );

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${legacy}`);
    expect(res.status).toBe(200);
    expect(await userFromToken(legacy)).not.toBeNull();
  });

  it('userFromToken enforces the claim directly (unit): bump → old null, new issued token accepted', async () => {
    const target = await createUser({ role: 'college_admin' });
    const oldToken = tokenFor(target); // claims version 0
    expect(await userFromToken(oldToken)).not.toBeNull();

    // simulate the role-change bump without going through the route
    await getDB().collection('users').updateOne({ _id: target._id }, { $inc: { tokenVersion: 1 } });
    expect(await userFromToken(oldToken)).toBeNull();

    const bumped = await getDB().collection('users').findOne({ _id: target._id });
    expect(bumped.tokenVersion).toBe(1);
    const newToken = issueToken(bumped); // claims version 1
    expect(await userFromToken(newToken)).not.toBeNull();

    // a token claiming the WRONG version is rejected even though it verifies
    const forged = jwt.sign(
      { sub: String(target._id), role: bumped.role, collegeId: null, tokenVersion: 5 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' },
    );
    expect(await userFromToken(forged)).toBeNull();
  });
});
