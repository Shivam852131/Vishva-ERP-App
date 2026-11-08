// PERF-002 (Phase 5.2): every list endpoint must be paginated.
//
// Before: 85 of 103 list-ish GET handlers ran an unbounded find().toArray() —
// a college with 50k attendance rows shipped all of them on every screen load.
// After: list handlers use paginationParams(req.query) + sendPaginated(res,
// items, total): the body stays the same array (frontend-compatible) and
// X-Total-Count carries the unpaged total for future load-more UI.
//
// This gate has two halves:
//   1. STATIC — scan every route file; any GET handler whose body does
//      find().toArray() and answers with res.json must call paginationParams
//      OR appear in the EXEMPT table below (aggregates, exports, thread
//      page-windows, detail views, manual-pagination contracts). Exemptions
//      are two-way checked: an exemption pointing at a handler that no longer
//      exists (or is now paginated) fails, so the table cannot rot.
//   2. LIVE — a seeded endpoint honours page/pageSize and reports
//      X-Total-Count while keeping the plain-array response body.

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const ts = require(path.join(__dirname, '..', '..', 'frontend', 'node_modules', 'typescript'));
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');

const ROUTES = path.join(__dirname, '..', 'src', 'routes');

// Explicit, reviewed exemptions. Every entry needs a reason; the static scan
// fails if a listed handler disappears or becomes paginated (remove it then),
// and if an unlisted list-ish handler shows up.
const EXEMPT = {
  // ── aggregates / stats / reports: inputs are time windows and groupings,
  //    not pages; a "page" of a summary is meaningless
  "ai.js '/stats'": 'aggregate (AI usage stats)',
  "ai.js '/insights'": 'aggregate (per-user insight digest)',
  "attendance-analytics.js '/attendance/analytics'": 'aggregate (summary metrics)',
  "attendance-analytics.js '/attendance/heatmap'": 'aggregate (calendar heatmap matrix)',
  "attendance-analytics.js '/attendance/trends'": 'aggregate (daily/weekly trend series)',
  "attendance-analytics.js '/attendance/certificate'": 'aggregate (single certificate computation)',
  "attendance.js '/attendance/live'": 'aggregate (active-session overview with per-class stats)',
  "attendance.js '/attendance/daily'": 'aggregate (day summary)',
  "attendance.js '/attendance/reports'": 'aggregate (windowed report over bounded 500/5000 caps)',
  "attendance.js '/attendance/course-report'": 'aggregate (per-course present/absent summary)',
  "attendance.js '/attendance/faculty/overview'": 'aggregate (faculty dashboard roll-up)',
  "attendance.js '/attendance/faculty/course/:courseId'": 'aggregate (per-course faculty roll-up)',
  "campus.js '/hostel/stats'": 'aggregate (hostel occupancy stats)',
  "campus.js '/transport/stats'": 'aggregate (transport stats)',
  "chat.js '/users'": 'aggregate (PERF-001: last-message aggregation; gated in chat-users.test.js)',
  "dashboard.js '/analytics/student'": 'aggregate (student dashboard roll-up)',
  "dashboard.js '/analytics/faculty'": 'aggregate (faculty dashboard roll-up)',
  "exam-prep.js '/quizzes/:id/analytics'": 'aggregate (per-quiz performance analytics)',
  "exam-prep.js '/dashboard'": 'aggregate (exam-prep dashboard roll-up)',
  "exam-prep.js '/recommendations'": 'aggregate (recommendation computation)',
  "library.js '/stats'": 'aggregate (library stats)',
  "mentorship.js '/overview'": 'aggregate (mentorship overview roll-up)',
  "placement.js '/stats'": 'aggregate (placement stats)',

  // ── thread page-windows: naive skip/limit returns the OLDEST window first,
  //    visibly breaking chat screens; they need frontend load-more semantics
  "ai.js '/sessions/:id/messages'": 'thread page-window (needs frontend load-more)',
  "chat.js '/messages/:userId'": 'thread page-window (needs frontend load-more)',
  "live-classes.js '/:id/messages'": 'thread page-window (needs frontend load-more)',

  // ── detail / session / profile views: one parent entity plus its children;
  //    the children are bounded by the parent (a session, a student), not paged
  "attendance-analytics.js '/admin/attendance/live/:sid'": 'detail view (single session + roll entries)',
  "attendance.js '/attendance/sessions/active'": 'bounded envelope (active-window sessions only)',
  "ai.js '/interview-questions'": 'bounded lookup (10 seeded questions + AI fallback)',
  "exam-prep.js '/practice/:sid'": 'detail view (single practice session)',
  "live-classes.js '/:id'": 'detail view (single live session)',
  "live-classes.js '/:id/attendance'": 'detail view (single session participants)',
  "localshare.js '/localshare/sessions/:id'": 'detail view (single localshare session)',
  "localshare.js '/localshare/sessions/:id/monitor'": 'detail view (single session monitors)',
  "mentorship.js '/mentors/:id'": 'detail view (single mentor profile)',
  "admin-payments.js '/colleges/:id'": 'detail view (single college + bounded limit-10 webhook/audit reads)',
  "skills.js '/profile'": 'profile view (one student skills/certs/projects)',
  "skills.js '/dashboard'": 'aggregate (skills dashboard roll-up)',

  // ── manual pagination contracts: already paged, but with their own
  //    parameter/response contract that existing frontend screens depend on
  "attendance.js '/attendance/history'": 'manual pagination (own page/pageSize envelope + summary)',
  "attendance.js '/attendance/records/audit'": 'manual pagination (per-record audit trail, cap 200)',
  "exam-prep.js '/questions'": 'manual pagination (own limit/skip contract)',

  // ── exports: the payload IS the document
  "reports.js '/reports/transcript'": 'export (transcript document)',
};

function collectGetHandlers(file) {
  const src = fs.readFileSync(path.join(ROUTES, file), 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const out = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.getText() === 'get'
      && ts.isIdentifier(node.expression.expression)
      && node.expression.expression.getText() === 'router') {
      const route = node.arguments[0].getText(sf).replace(/['"`]/g, '');
      const handler = node.arguments[node.arguments.length - 1];
      if ((ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) && ts.isBlock(handler.body)) {
        out.push({ route, bodyText: handler.body.getText(sf) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

describe('PERF-002 static coverage: list handlers are paginated or exempt', () => {
  const files = fs.readdirSync(ROUTES).filter((f) => f.endsWith('.js'));
  const seenExempt = new Set();

  it('every find().toArray() GET handler paginates or is in the EXEMPT table', () => {
    const violations = [];
    for (const f of files) {
      for (const { route, bodyText } of collectGetHandlers(f)) {
        const isList = /\.\s*find\s*\(/.test(bodyText) && /\.\s*toArray\s*\(/.test(bodyText) && /res\.json/.test(bodyText);
        if (!isList) continue;
        if (/paginationParams/.test(bodyText)) continue; // paginated
        const key = `${f} '${route}'`;
        if (key in EXEMPT) { seenExempt.add(key); continue; }
        violations.push(key);
      }
    }
    expect(violations).toEqual([]);
  });

  it('the EXEMPT table has no stale entries', () => {
    // run the coverage scan first so seenExempt is populated even when jest
    // runs this test before the one above in a future refactor
    if (seenExempt.size === 0) {
      for (const f of files) {
        for (const { route, bodyText } of collectGetHandlers(f)) {
          const key = `${f} '${route}'`;
          if ((key in EXEMPT)
            && /\.\s*find\s*\(/.test(bodyText) && /\.\s*toArray\s*\(/.test(bodyText) && /res\.json/.test(bodyText)
            && !/paginationParams/.test(bodyText)) seenExempt.add(key);
        }
      }
    }
    const stale = Object.keys(EXEMPT).filter((k) => !seenExempt.has(k));
    expect(stale).toEqual([]);
  });
});

describe('PERF-002 live behaviour (GET /api/colleges)', () => {
  let me;

  beforeAll(async () => {
    await resetDb();
    me = await createUser({ role: 'student' });
    const db = getDB();
    const college = (i) => ({
      name: `Paginated College ${i}`,
      code: `PG${i}`,
      address: '', phone: '', email: '', logo: '',
      createdAt: new Date().toISOString(),
    });
    await db.collection('colleges').insertMany([1, 2, 3, 4, 5].map(college));
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns the array body plus X-Total-Count for the full set', async () => {
    const db = getDB();
    const total = await db.collection('colleges').countDocuments();

    const res = await request(buildTestApp())
      .get('/api/colleges')
      .set('Authorization', `Bearer ${tokenFor(me)}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeLessThanOrEqual(500); // defaultSize cap
    expect(res.headers['x-total-count']).toBe(String(total));
  });

  it('honours page/pageSize and keeps X-Total-Count unpaged', async () => {
    const db = getDB();
    const total = await db.collection('colleges').countDocuments();
    expect(total).toBeGreaterThanOrEqual(6); // seeded 5 + the factory's college

    const p1 = await request(buildTestApp())
      .get('/api/colleges?page=1&pageSize=2')
      .set('Authorization', `Bearer ${tokenFor(me)}`);
    const p2 = await request(buildTestApp())
      .get('/api/colleges?page=2&pageSize=2')
      .set('Authorization', `Bearer ${tokenFor(me)}`);

    expect(p1.status).toBe(200);
    expect(p2.status).toBe(200);
    expect(p1.body.length).toBe(2);
    expect(p2.body.length).toBe(2);
    expect(p1.headers['x-total-count']).toBe(String(total));
    expect(p2.headers['x-total-count']).toBe(String(total));

    // pages must not overlap
    const ids1 = new Set(p1.body.map((c) => c.id));
    expect(p2.body.some((c) => ids1.has(c.id))).toBe(false);
  });
});
