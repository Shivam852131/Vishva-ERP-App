// FUNC-003 (Phase 6.1) — Super Admin cross-tenant user management.
//
// The backend has always been cross-tenant for super_admin (`collegeFilter`
// returns `{}`); Phase 6.1 added one affordance: `?college_id=` narrows the
// platform-wide list to a single college. These tests pin down:
//   1. a super_admin sees users from EVERY college;
//   2. `?college_id=` narrows that list (and rejects malformed ids);
//   3. a college_admin can NEVER widen their scope with the same parameter
//      (it is ignored for them — collegeFilter still applies).

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');

const app = buildTestApp();

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const auth = (user) => `Bearer ${tokenFor(user)}`;

describe('super_admin cross-tenant /admin/users (FUNC-003)', () => {
  it('lists users from every college and narrows with ?college_id=', async () => {
    // Create the super admin FIRST: the factory reuses the first existing
    // college, and we want its account out of colA/colB.
    const superAdmin = await createUser({ role: 'super_admin' });
    const colA = await getDB().collection('colleges').insertOne({ name: 'Alpha Institute', code: 'AI-1' });
    const colB = await getDB().collection('colleges').insertOne({ name: 'Beta University', code: 'BU-2' });
    const inA = await createUser({ role: 'student', collegeId: colA.insertedId });
    const inB = await createUser({ role: 'student', collegeId: colB.insertedId });

    // platform-wide: both students plus the super admin's own account
    const all = await request(app).get('/api/admin/users').set('Authorization', auth(superAdmin));
    expect(all.status).toBe(200);
    expect(all.headers['x-total-count']).toBe('3');

    // narrowed to college A
    const narrowed = await request(app)
      .get(`/api/admin/users?college_id=${colA.insertedId}`)
      .set('Authorization', auth(superAdmin));
    expect(narrowed.status).toBe(200);
    expect(narrowed.headers['x-total-count']).toBe('1');
    expect(narrowed.body[0].email).toBe(inA.email);

    // malformed ids are a 400, not a silently unfiltered list
    const bad = await request(app)
      .get('/api/admin/users?college_id=not-an-id')
      .set('Authorization', auth(superAdmin));
    expect(bad.status).toBe(400);

    // and the unfiltered call still covers college B
    expect(all.body.map((u) => u.email).sort()).toEqual([inA.email, inB.email, superAdmin.email].sort());
  });

  it('a college_admin cannot widen their scope with ?college_id=', async () => {
    const colA = await getDB().collection('colleges').insertOne({ name: 'Alpha Institute', code: 'AI-1' });
    const colB = await getDB().collection('colleges').insertOne({ name: 'Beta University', code: 'BU-2' });
    const adminA = await createUser({ role: 'college_admin', collegeId: colA.insertedId });
    await createUser({ role: 'student', collegeId: colA.insertedId });
    const inB = await createUser({ role: 'student', collegeId: colB.insertedId });

    // asking for college B while being admin of college A must not leak B
    const res = await request(app)
      .get(`/api/admin/users?college_id=${colB.insertedId}`)
      .set('Authorization', auth(adminA));
    expect(res.status).toBe(200);
    expect(res.headers['x-total-count']).toBe('2'); // adminA + own student
    expect(res.body.map((u) => u.email)).not.toContain(inB.email);
  });
});
