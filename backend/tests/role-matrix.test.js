// SEC-013 (Phase 7.10) — per-route role matrix for the ten route files that had
// no `requireRole` declarations when the audit was taken (admission, canteen,
// gatepass, chat, twilio, reports, exam-prep, mentorship, notifications, ai).
//
// The finding's complaint was structural ("tenant scoping ≠ role authorization")
// and its remedy was: a documented role matrix covering every route in those ten
// files, plus test coverage. This file is both — the MATRIX below IS the matrix,
// and the tests fail if a route is added or removed without a recorded decision.
//
// Policy vocabulary:
//   'public'                 — authMiddleware skip via PUBLIC_PATHS (no session)
//   'all-roles'              — any authenticated college member; data inside is
//                              self-scoped (userId) or college-scoped (collegeFilter)
//   ['faculty', …]           — requireRole(...) middleware on the route
//   'inline:<description>'   — role decision enforced inside the handler body
//                              (isFacultyOrAbove / student check / isAdmin / …)
//
// Note on delivery: the finding suggested extending rbac.test.js; the per-route
// completeness check needed a keyed matrix, so it lives here and rbac.test.js
// keeps its behavioural style. `requireCollegeAccess` appears throughout as a
// TENANT control only — never as the role decision it is not.

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { enumerateEndpoints } = require('../../scripts/endpoint-usage');

const app = buildTestApp();

// Prefix selection for the ten files (twilio/notifications/reports mount at /api
// with exact paths; the rest own a prefix).
const PREFIXES = [
  '/api/admission',
  '/api/canteen',
  '/api/chat',
  '/api/ai',
  '/api/mentorship',
  '/api/exam-prep',
  '/api/gatepass',
];
const EXACT = [
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/twilio/whatsapp/send',
  '/api/twilio/whatsapp/broadcast',
  '/api/notifications',
  '/api/notifications/read/:id',
  '/api/notifications/read-all',
  '/api/announcements',
  '/api/reports/transcript',
];

const ADMIN = ['college_admin', 'super_admin'];
const FACULTY_PLUS = ['faculty', 'college_admin', 'super_admin'];

const MATRIX = {
  // ── admission.js ──
  'GET /api/admission/admin/list': ADMIN,
  'POST /api/admission/admin/update-status': ADMIN,
  'POST /api/admission/apply': 'all-roles', // auth-only; college stamped server-side
  'GET /api/admission/status': 'all-roles', // ownership-checked (SEC-005)

  // ── ai.js — every route scopes by userId + collegeFilter ──
  'POST /api/ai/academic-advisor': 'all-roles',
  'POST /api/ai/chat': 'all-roles',
  'POST /api/ai/chat/stream': 'all-roles',
  'POST /api/ai/check-assignment': 'all-roles',
  'POST /api/ai/doubt-solver': 'all-roles',
  'GET /api/ai/insights': 'all-roles',
  'GET /api/ai/interview-questions': 'all-roles',
  'GET /api/ai/performance-insights': 'all-roles',
  'GET /api/ai/providers': 'all-roles',
  'GET /api/ai/sessions': 'all-roles',
  'GET /api/ai/sessions/:id/messages': 'all-roles',
  'GET /api/ai/stats': 'all-roles',
  'POST /api/ai/study-plan': 'all-roles',
  'GET /api/ai/study-plans': 'all-roles',
  'DELETE /api/ai/study-plans/:id': 'all-roles',
  'POST /api/ai/study-plans/:id/toggle': 'all-roles',
  'POST /api/ai/study-recommendations': 'all-roles',
  'GET /api/ai/submissions': 'all-roles',

  // ── notifications.js — reads are self/college-scoped; the broadcast is a write ──
  'GET /api/announcements': 'all-roles', // college broadcast, collegeFilter'd
  'POST /api/announcements': ADMIN, // SEC-013: NEW requireRole guard (Phase 7.10)
  'GET /api/notifications': 'all-roles',
  'POST /api/notifications/read/:id': 'all-roles', // own readBy
  'POST /api/notifications/read-all': 'all-roles', // own readBy

  // ── twilio.js — OTP is the login flow; WhatsApp send is admin-or-own-number ──
  'POST /api/auth/send-otp': 'public',
  'POST /api/auth/verify-otp': 'public',
  'POST /api/twilio/whatsapp/send': 'inline:admin or own registered number (isAdmin, line 164)',
  'POST /api/twilio/whatsapp/broadcast': ADMIN,

  // ── canteen.js — menu is college read; wallet + orders are the caller's own ──
  'GET /api/canteen/menu': 'all-roles',
  'POST /api/canteen/order': 'all-roles',
  'GET /api/canteen/orders': 'all-roles', // { studentId: caller }
  'GET /api/canteen/wallet': 'all-roles', // own wallet
  'POST /api/canteen/wallet/topup': 'all-roles',
  'POST /api/canteen/wallet/topup/verify': 'all-roles',

  // ── chat.js — college member list + self-scoped conversations ──
  'GET /api/chat/users': 'all-roles',
  'GET /api/chat/messages/:userId': 'all-roles',
  'POST /api/chat/messages': 'all-roles',

  // ── exam-prep.js — management is faculty+, attempts are students-only ──
  'POST /api/exam-prep/questions': 'inline:faculty+ (isFacultyOrAbove)',
  'POST /api/exam-prep/questions/bulk': 'inline:faculty+ (isFacultyOrAbove)',
  'POST /api/exam-prep/questions/upload': 'inline:faculty+ (isFacultyOrAbove)',
  'PATCH /api/exam-prep/questions/:id': 'inline:faculty+ (isFacultyOrAbove)',
  'DELETE /api/exam-prep/questions/:id': 'inline:faculty+ (isFacultyOrAbove)',
  'POST /api/exam-prep/generate-ai': 'inline:faculty+ (isFacultyOrAbove)',
  'POST /api/exam-prep/extract-image': 'inline:faculty+ (isFacultyOrAbove)',
  'POST /api/exam-prep/quizzes': 'inline:faculty+ (isFacultyOrAbove)',
  'PATCH /api/exam-prep/quizzes/:id': 'inline:faculty+ (isFacultyOrAbove)',
  'DELETE /api/exam-prep/quizzes/:id': 'inline:faculty+ (isFacultyOrAbove)',
  'POST /api/exam-prep/quizzes/:id/schedule': 'inline:faculty+ (isFacultyOrAbove)',
  'GET /api/exam-prep/quizzes/:id/analytics': 'inline:faculty+ (isFacultyOrAbove)',
  'POST /api/exam-prep/quizzes/:id/start': 'inline:students-only (role check line 1164)',
  'POST /api/exam-prep/attempts/:aid/answer': 'inline:students-only (role check line 1244)',
  'POST /api/exam-prep/attempts/:aid/submit': 'inline:students-only (role check line 1302)',
  'GET /api/exam-prep/attempts/:aid': 'all-roles', // { studentId: caller }
  'GET /api/exam-prep/attempts/:aid/result': 'all-roles',
  'GET /api/exam-prep/my-attempts': 'all-roles',
  'GET /api/exam-prep/bookmarks': 'all-roles',
  'POST /api/exam-prep/bookmarks': 'all-roles',
  'DELETE /api/exam-prep/bookmarks/:qid': 'all-roles',
  'POST /api/exam-prep/practice/start': 'all-roles',
  'GET /api/exam-prep/practice/:sid': 'all-roles',
  'POST /api/exam-prep/practice/:sid/answer': 'all-roles',
  'POST /api/exam-prep/practice/:sid/submit': 'all-roles',
  'GET /api/exam-prep/questions': 'all-roles', // browse; answers hidden from students
  'GET /api/exam-prep/questions/stats': 'all-roles',
  'GET /api/exam-prep/quizzes': 'all-roles', // students see published only
  'GET /api/exam-prep/quizzes/:id': 'all-roles',
  'GET /api/exam-prep/dashboard': 'all-roles',
  'GET /api/exam-prep/recommendations': 'all-roles',

  // ── gatepass.js — approvers are admins; request/my-passes are the caller's ──
  'GET /api/gatepass/all': ADMIN,
  'POST /api/gatepass/approve': ADMIN,
  'POST /api/gatepass/verify': ADMIN,
  'POST /api/gatepass/request': 'all-roles',
  'GET /api/gatepass/my-passes': 'all-roles',

  // ── mentorship.js — connections/goals/sessions are ownership-scoped ──
  'POST /api/mentorship/connections/:id/accept': 'inline:staff (isStaff, line 267)',
  'GET /api/mentorship/connections': 'all-roles',
  'PATCH /api/mentorship/connections/:id': 'all-roles',
  'GET /api/mentorship/goals': 'all-roles',
  'POST /api/mentorship/goals': 'all-roles',
  'PATCH /api/mentorship/goals/:id': 'all-roles',
  'DELETE /api/mentorship/goals/:id': 'all-roles',
  'GET /api/mentorship/mentors': 'all-roles',
  'GET /api/mentorship/mentors/:id': 'all-roles',
  'POST /api/mentorship/mentors/:id/request': 'all-roles',
  'GET /api/mentorship/overview': 'all-roles',
  'GET /api/mentorship/sessions': 'all-roles',
  'POST /api/mentorship/sessions': 'all-roles',
  'PATCH /api/mentorship/sessions/:id': 'all-roles',
  'POST /api/mentorship/sessions/:id/feedback': 'all-roles',

  // ── reports.js — the transcript is built from the CALLER's own record ──
  'GET /api/reports/transcript': 'all-roles',
};

function selectTenFileRoutes() {
  return enumerateEndpoints(app).filter(
    (e) => PREFIXES.some((p) => e.path.startsWith(p)) || EXACT.includes(e.path)
  );
}

describe('SEC-013 role matrix completeness (Phase 7.10)', () => {
  // One enumeration for the whole suite (the live stack cannot change mid-run),
  // same pattern as endpoint-triage.test.js.
  const stack = selectTenFileRoutes();
  const stackKeys = stack.map((e) => `${e.method} ${e.path}`).sort();
  const matrixKeys = Object.keys(MATRIX).sort();

  it('every route of the ten files carries an explicit role decision', () => {
    expect(stack.length).toBeGreaterThanOrEqual(85); // guard against a selector typo
    const missing = stackKeys.filter((k) => !(k in MATRIX));
    const stale = matrixKeys.filter((k) => !stackKeys.includes(k));
    expect({ missing, stale }).toEqual({ missing: [], stale: [] });
    expect(matrixKeys).toEqual(stackKeys);
  });

  it('every policy is one of the four declared forms with known roles', () => {
    const KNOWN_ROLES = ['student', 'faculty', 'college_admin', 'super_admin'];
    for (const [key, policy] of Object.entries(MATRIX)) {
      const ok =
        policy === 'public' ||
        policy === 'all-roles' ||
        (typeof policy === 'string' && policy.startsWith('inline:') && policy.length > 8) ||
        (Array.isArray(policy) && policy.length > 0 && policy.every((r) => KNOWN_ROLES.includes(r)));
      expect({ key, ok }).toEqual({ key, ok: true });
    }
  });

  it('the public entries are exactly the OTP login routes (PUBLIC_PATHS)', () => {
    const publicKeys = Object.entries(MATRIX)
      .filter(([, p]) => p === 'public')
      .map(([k]) => k)
      .sort();
    expect(publicKeys).toEqual(['POST /api/auth/send-otp', 'POST /api/auth/verify-otp']);
  });
});

describe('SEC-013 behavioural guards (Phase 7.10)', () => {
  beforeEach(async () => {
    await resetDb();
    // resetDb does not know these collections — clear the ones these tests write.
    const db = getDB();
    await Promise.all([
      db.collection('announcements').deleteMany({}).catch(() => {}),
      db.collection('exam_prep_questions').deleteMany({}).catch(() => {}),
      db.collection('exam_prep_quizzes').deleteMany({}).catch(() => {}),
    ]);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('POST /api/announcements is admin-only: student 403, faculty 403, college_admin 200', async () => {
    const student = await createUser({ role: 'student' });
    const faculty = await createUser({ role: 'faculty' });
    const admin = await createUser({ role: 'college_admin' });
    const body = { title: 'Term starts Monday', body: 'Back to class.', audience: 'all' };

    const asStudent = await request(app)
      .post('/api/announcements')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send(body);
    expect(asStudent.status).toBe(403);

    const asFaculty = await request(app)
      .post('/api/announcements')
      .set('Authorization', `Bearer ${tokenFor(faculty)}`)
      .send(body);
    expect(asFaculty.status).toBe(403);

    const asAdmin = await request(app)
      .post('/api/announcements')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send(body);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.title).toBe(body.title);

    // the broadcast fans out exactly one college-scoped notification
    const notif = await getDB().collection('notifications').findOne({});
    expect(notif).not.toBeNull();
    expect(String(notif.collegeId)).toBe(String(admin.collegeId));
  });

  it('exam-prep management stays faculty+ (inline check) while reads stay open', async () => {
    const student = await createUser({ role: 'student' });
    const faculty = await createUser({ role: 'faculty' });

    const studentWrite = await request(app)
      .post('/api/exam-prep/questions')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ question: 'Should never insert.' });
    expect(studentWrite.status).toBe(403);

    // faculty passes the role gate and fails validation instead (400 ≠ 403)
    const facultyWrite = await request(app)
      .post('/api/exam-prep/questions')
      .set('Authorization', `Bearer ${tokenFor(faculty)}`)
      .send({});
    expect(facultyWrite.status).toBe(400);

    // students keep their read path (browse the bank)
    const studentRead = await request(app)
      .get('/api/exam-prep/questions')
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(studentRead.status).toBe(200);
  });

  it('quiz attempts remain students-only even for staff', async () => {
    const faculty = await createUser({ role: 'faculty' });
    const res = await request(app)
      .post('/api/exam-prep/quizzes/000000000000000000000000/start')
      .set('Authorization', `Bearer ${tokenFor(faculty)}`)
      .send({});
    expect(res.status).toBe(403);
  });

  it('an all-roles route is auth-only: 401 without a token, 200 with any role', async () => {
    const anonymous = await request(app).get('/api/chat/users');
    expect(anonymous.status).toBe(401);

    const student = await createUser({ role: 'student' });
    const authed = await request(app)
      .get('/api/chat/users')
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(authed.status).toBe(200);
  });
});
