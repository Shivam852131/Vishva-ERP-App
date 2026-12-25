// PERF-001 (Phase 5.1): GET /api/chat/users must not fan out.
//
// Before: 1 users query + one `findOne` per user — an N+1 (a college with 500
// users made 501 database round trips every time the chat screen loaded).
// After: exactly 2 queries — the users list, and one aggregation that takes
// the last message of every conversation at once (`$sort` desc, then `$group`
// by the conversation partner keeping `$first`).
//
// These tests guard the three promises of the rewrite:
//   1. the response shape and semantics are unchanged (latest message wins in
//      both directions, users with no conversation get `null`);
//   2. the number of chat_messages queries is 1 regardless of user count;
//   3. the aggregation's winning plan is index scans on the forward + reverse
//      compound indexes (src/db.js) — no collection scan.

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');

const app = buildTestApp();

let me;
let alice; // we last-wrote
let bob;   // they last-wrote
let carol; // no conversation yet

async function seed() {
  me = await createUser({ role: 'student' });
  alice = await createUser({ role: 'student' });
  bob = await createUser({ role: 'faculty' });
  carol = await createUser({ role: 'student' });

  const db = getDB();
  const msg = (sender, receiver, content, createdAt) => ({
    collegeId: me.collegeId,
    senderId: sender._id,
    receiverId: receiver._id,
    content,
    read: false,
    createdAt, // stored as an ISO string, like the live POST /messages route
  });

  await db.collection('chat_messages').insertMany([
    // alice conversation — inserted out of order on purpose: the latest by
    // createdAt is mine
    msg(alice, me, 'old', '2026-01-01T10:00:00.000Z'),
    msg(me, alice, 'newest', '2026-01-03T10:00:00.000Z'),
    msg(alice, me, 'middle', '2026-01-02T10:00:00.000Z'),
    // bob conversation — theirs is the latest
    msg(me, bob, 'hello', '2026-01-01T09:00:00.000Z'),
    msg(bob, me, 'hi back', '2026-01-02T09:00:00.000Z'),
    // filler between two other users: irrelevant to my $or, but enough docs
    // that the planner prefers the selective index over a collection scan
    ...Array.from({ length: 300 }, (_, i) =>
      msg(alice, bob, `filler ${i}`, `2026-02-01T00:00:${String(i % 60).padStart(2, '0')}.000Z`)),
  ]);
}

beforeEach(async () => {
  await resetDb();
  await seed();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/chat/users (PERF-001)', () => {
  it('returns every other college user with their true last message', async () => {
    const res = await request(app)
      .get('/api/chat/users')
      .set('Authorization', `Bearer ${tokenFor(me)}`);

    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.map((u) => [u.id, u]));
    expect(Object.keys(byId).sort()).toEqual([alice, bob, carol].map((u) => u.id).sort());

    expect(byId[alice.id].lastMessage).toEqual({ content: 'newest', createdAt: '2026-01-03T10:00:00.000Z' });
    expect(byId[bob.id].lastMessage).toEqual({ content: 'hi back', createdAt: '2026-01-02T09:00:00.000Z' });
    expect(byId[carol.id].lastMessage).toBeNull();

    expect(byId[alice.id].name).toBe(alice.name);
    expect(byId[alice.id].role).toBe('student');
  });

  it('issues a constant query count (auth + users + one aggregation), not one per user', async () => {
    const db = getDB();
    const realCollection = db.collection.bind(db);
    const counts = { users: 0, chat_messages: 0 };

    db.collection = (name, ...rest) => {
      const c = realCollection(name, ...rest);
      if (name in counts) {
        // depth guard: the driver's findOne() is implemented on top of
        // find(), and that inner call lands on the same wrapped instance
        let depth = 0;
        for (const m of ['find', 'findOne', 'aggregate']) {
          const orig = c[m].bind(c);
          c[m] = (...args) => {
            if (depth === 0) counts[name] += 1;
            depth += 1;
            try { return orig(...args); } finally { depth -= 1; }
          };
        }
      }
      return c;
    };

    try {
      const res = await request(app)
        .get('/api/chat/users')
        .set('Authorization', `Bearer ${tokenFor(me)}`);
      expect(res.status).toBe(200);
      expect(res.body.length).toBe(3);
    } finally {
      db.collection = realCollection;
    }

    // auth middleware (userFromToken) + the route's users list
    expect(counts.users).toBe(2);
    // the whole point: one query for every conversation's last message,
    // not one per user (was 2 + N with 3 users → 5)
    expect(counts.chat_messages).toBe(1);
  });

  it('the last-message aggregation is served by indexes — IXSCAN, no COLLSCAN', async () => {
    const db = getDB();
    // createIndexes() runs in the background at connect time; pin both
    // directions here so the assertion is about plan choice, not timing
    await db.collection('chat_messages').createIndex({ senderId: 1, receiverId: 1, createdAt: -1 });
    await db.collection('chat_messages').createIndex({ receiverId: 1, senderId: 1, createdAt: -1 });

    // the exact pipeline the route runs (command API: the cursor-level
    // .explain() conflicts with the pool's writeConcern option)
    const currentUserId = me._id;
    const pipeline = [
      { $match: { $or: [
        { senderId: currentUserId },
        { receiverId: currentUserId },
      ] } },
      { $sort: { createdAt: -1 } },
      { $group: {
        _id: { $cond: [{ $eq: ['$senderId', currentUserId] }, '$receiverId', '$senderId'] },
        content: { $first: '$content' },
        createdAt: { $first: '$createdAt' },
      } },
    ];

    const explained = await db.command({
      explain: { aggregate: 'chat_messages', pipeline, cursor: {} },
      verbosity: 'queryPlanner',
    });
    const stages = [];
    // explainVersion 2 nests the plan under `queryPlan`; the $or branches are
    // `inputStages` of the OR stage (a subplan), one IXSCAN per branch
    (function walk(plan) {
      if (!plan) return;
      if (plan.stage) stages.push(plan.stage);
      for (const key of ['queryPlan', 'inputStage', 'inputStages', 'innerStage', 'outerStage']) {
        const v = plan[key];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v) walk(v);
      }
    })(explained.queryPlanner.winningPlan);

    expect(stages).toContain('IXSCAN');
    expect(stages).not.toContain('COLLSCAN');
  });
});
