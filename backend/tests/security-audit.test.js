// SEC-020 (Phase 5.5) — security audit trail.
//
// Sensitive mutations must leave an attributable row in the insert-only
// `security_audit_log` (src/audit.js, pattern inherited from the attendance
// correction trail in routes/attendance.js). Covered surface: user create /
// update (with the role & status from→to diff) / toggle-status / delete /
// bulk-import, and college create / update / delete.
//
// These tests guard four promises:
//   1. every sensitive mutation writes exactly the right audit row
//      (action, target, actor, and the changed-field details);
//   2. the log is INSERT-ONLY — a static scan fails the build if any source
//      file ever mutates or deletes a `security_audit_log` document, and the
//      read route offers GET only;
//   3. the trail is RBAC-scoped: college_admins see their own college's rows,
//      super_admins see everything, students/faculty see nothing;
//   4. credentials never appear in the log (only the fact that a temporary
//      password was generated).

const fs = require('fs');
const path = require('path');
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

async function rows(filter = {}) {
  // _id as tiebreaker: two inserts can share a millisecond, and equal keys
  // sort nondeterministically otherwise.
  return getDB().collection('security_audit_log').find(filter).sort({ createdAt: 1, _id: 1 }).toArray();
}

describe('security audit trail (SEC-020)', () => {
  describe('one attributable row per sensitive mutation', () => {
    it('logs user creation with actor, target and details (no password)', async () => {
      const admin = await createUser({ role: 'college_admin', name: 'Head Honcho' });
      const res = await request(app)
        .post('/api/admin/users')
        .set('Authorization', auth(admin))
        .send({ name: 'New Kid', email: 'new-kid@test.com', role: 'student', password: 'super-secret-1' });
      expect(res.status).toBe(200);

      const log = await rows({ action: 'user.create' });
      expect(log).toHaveLength(1);
      const entry = log[0];
      expect(String(entry.actorId)).toBe(String(admin._id));
      expect(entry.actorName).toBe('Head Honcho');
      expect(entry.actorRole).toBe('college_admin');
      expect(String(entry.targetId)).toBe(String(res.body.id));
      expect(entry.targetType).toBe('user');
      expect(String(entry.collegeId)).toBe(String(admin.collegeId));
      expect(entry.details).toMatchObject({ email: 'new-kid@test.com', role: 'student', temporary_password: false });
      // promise 4: credentials never land in the log
      expect(JSON.stringify(entry)).not.toContain('super-secret-1');
    });

    it('logs a role change with the from→to diff (privilege escalation is attributable)', async () => {
      const superAdmin = await createUser({ role: 'super_admin' });
      const victim = await createUser({ role: 'student' });

      const res = await request(app)
        .put(`/api/admin/users/${victim.id}`)
        .set('Authorization', auth(superAdmin))
        .send({ role: 'college_admin' });
      expect(res.status).toBe(200);

      const log = await rows({ action: 'user.update' });
      expect(log).toHaveLength(1);
      expect(log[0].details.changes).toEqual({ role: { from: 'student', to: 'college_admin' } });
      expect(String(log[0].actorId)).toBe(String(superAdmin._id));
      expect(String(log[0].targetId)).toBe(String(victim._id));
    });

    it('logs suspend & reactivate as toggle_status with from→to', async () => {
      const admin = await createUser({ role: 'college_admin' });
      const target = await createUser({ role: 'faculty' });

      const suspended = await request(app)
        .post(`/api/admin/users/${target.id}/toggle-status`)
        .set('Authorization', auth(admin));
      expect(suspended.body.status).toBe('suspended');

      const reactivated = await request(app)
        .post(`/api/admin/users/${target.id}/toggle-status`)
        .set('Authorization', auth(admin));
      expect(reactivated.body.status).toBe('active');

      const log = await rows({ action: 'user.toggle_status' });
      expect(log).toHaveLength(2);
      expect(log[0].details).toMatchObject({ from: 'active', to: 'suspended' });
      expect(log[1].details).toMatchObject({ from: 'suspended', to: 'active' });
    });

    it('logs user deletion with the identity that is now gone', async () => {
      const admin = await createUser({ role: 'college_admin' });
      const target = await createUser({ role: 'student', name: 'Drop Out' });

      const res = await request(app)
        .delete(`/api/admin/users/${target.id}`)
        .set('Authorization', auth(admin));
      expect(res.status).toBe(200);

      const log = await rows({ action: 'user.delete' });
      expect(log).toHaveLength(1);
      expect(log[0].details).toMatchObject({ email: target.email, role: 'student', name: 'Drop Out' });
      expect(String(log[0].targetId)).toBe(String(target._id));
    });

    it('logs bulk-import as one summary row with counts', async () => {
      const admin = await createUser({ role: 'college_admin' });
      const csv = 'name,email,role\nA,a@test.com,student\nB,b@test.com,student\n';
      const res = await request(app)
        .post('/api/admin/users/bulk-import')
        .set('Authorization', auth(admin))
        .send({ csv_text: csv });
      expect(res.body.created).toBe(2);

      const log = await rows({ action: 'user.bulk_import' });
      expect(log).toHaveLength(1);
      expect(log[0].details).toMatchObject({ created: 2, parents_created: 0, skipped: 0 });
    });

    it('logs college create, update (diff) and delete for the super admin', async () => {
      const superAdmin = await createUser({ role: 'super_admin' });

      const created = await request(app)
        .post('/api/colleges')
        .set('Authorization', auth(superAdmin))
        .send({ name: 'State University', code: 'SU-1' });
      expect(created.status).toBe(200);
      const collegeId = created.body.id;

      const updated = await request(app)
        .put(`/api/colleges/${collegeId}`)
        .set('Authorization', auth(superAdmin))
        .send({ name: 'State University of Technology' });
      expect(updated.status).toBe(200);

      const deleted = await request(app)
        .delete(`/api/colleges/${collegeId}`)
        .set('Authorization', auth(superAdmin));
      expect(deleted.status).toBe(200);

      const log = await rows({ targetType: 'college' });
      expect(log.map((e) => e.action)).toEqual(['college.create', 'college.update', 'college.delete']);
      expect(log[0].details).toMatchObject({ name: 'State University', code: 'SU-1' });
      expect(log[1].details.changes).toEqual({ name: { from: 'State University', to: 'State University of Technology' } });
      // the deleted college's identity survives in the trail
      expect(log[2].details).toMatchObject({ name: 'State University of Technology', code: 'SU-1' });
      for (const entry of log) expect(String(entry.actorId)).toBe(String(superAdmin._id));
    });
  });

  describe('the log is insert-only (static guarantee)', () => {
    it('no source file mutates or deletes security_audit_log documents', async () => {
      const srcRoot = path.join(__dirname, '..', 'src');
      const offenders = [];
      const walk = (dir) => {
        for (const name of fs.readdirSync(dir)) {
          const full = path.join(dir, name);
          if (fs.statSync(full).isDirectory()) { walk(full); continue; }
          if (!/\.(js|ts)$/.test(name)) continue;
          const text = fs.readFileSync(full, 'utf8');
          // any mutating/reading call on the collection outside the two
          // sanctioned ones (insertOne in audit.js, find/countDocuments in
          // the read route) — update*, delete*, replace*, findOneAndUpdate …
          const re = /collection\(\s*['"`]security_audit_log['"`]\s*\)\s*\.\s*(\w+)/g;
          let m;
          while ((m = re.exec(text))) {
            if (!['insertOne', 'find', 'countDocuments'].includes(m[1])) {
              offenders.push(`${path.relative(srcRoot, full)}: .${m[1]}()`);
            }
          }
        }
      };
      walk(srcRoot);
      expect(offenders).toEqual([]);
    });

    it('the read route offers GET only — no PUT/PATCH/DELETE path exists', async () => {
      const routerSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'admin-audit.js'), 'utf8');
      const methods = [...routerSource.matchAll(/router\.(get|post|put|patch|delete)\(/g)].map((m) => m[1]);
      expect(methods).toEqual(['get']);
    });
  });

  describe('RBAC on GET /api/admin/audit-log', () => {
    it('forbids students and faculty from reading the trail', async () => {
      const student = await createUser({ role: 'student' });
      const faculty = await createUser({ role: 'faculty' });
      expect((await request(app).get('/api/admin/audit-log').set('Authorization', auth(student))).status).toBe(403);
      expect((await request(app).get('/api/admin/audit-log').set('Authorization', auth(faculty))).status).toBe(403);
    });

    it('scopes college_admins to their own college and gives super_admins everything', async () => {
      // two colleges, one mutation each
      const cidA = await getDB().collection('colleges').insertOne({ name: 'A', code: 'A-1' });
      const cidB = await getDB().collection('colleges').insertOne({ name: 'B', code: 'B-1' });
      const adminA = await createUser({ role: 'college_admin', collegeId: cidA.insertedId });
      const adminB = await createUser({ role: 'college_admin', collegeId: cidB.insertedId });
      const superAdmin = await createUser({ role: 'super_admin' });

      await request(app).post('/api/admin/users').set('Authorization', auth(adminA))
        .send({ name: 'In A', email: 'in-a@test.com', role: 'student' });
      await request(app).post('/api/admin/users').set('Authorization', auth(adminB))
        .send({ name: 'In B', email: 'in-b@test.com', role: 'student' });

      const seenByA = await request(app).get('/api/admin/audit-log').set('Authorization', auth(adminA));
      expect(seenByA.status).toBe(200);
      expect(seenByA.body).toHaveLength(1);
      expect(seenByA.body[0].details.email).toBe('in-a@test.com');

      const seenBySuper = await request(app).get('/api/admin/audit-log').set('Authorization', auth(superAdmin));
      expect(seenBySuper.status).toBe(200);
      expect(seenBySuper.body).toHaveLength(2);
      expect(seenBySuper.headers['x-total-count']).toBe('2');
    });

    it('filters by action and paginates like every other list (PERF-002)', async () => {
      const admin = await createUser({ role: 'college_admin' });
      await request(app).post('/api/admin/users').set('Authorization', auth(admin))
        .send({ name: 'One', email: 'one@test.com', role: 'student' });
      await request(app).post('/api/admin/users').set('Authorization', auth(admin))
        .send({ name: 'Two', email: 'two@test.com', role: 'student', parent_email: 'p2@test.com' });

      const creates = await request(app).get('/api/admin/audit-log?action=user.create').set('Authorization', auth(admin));
      expect(creates.body).toHaveLength(2);
      expect(creates.headers['x-total-count']).toBe('2');

      const page1 = await request(app).get('/api/admin/audit-log?action=user.create&pageSize=1').set('Authorization', auth(admin));
      expect(page1.body).toHaveLength(1);
      expect(page1.headers['x-total-count']).toBe('2');
      // newest first
      expect(page1.body[0].details.email).toBe('two@test.com');
    });
  });
});
