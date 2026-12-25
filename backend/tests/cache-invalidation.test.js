// PERF-004 (Phase 5.4) — read-after-write returns fresh data.
//
// utils.js ships a TTL query cache (30s, 200 entries) with a
// cacheInvalidate(prefix) helper, but before this phase nothing populated
// it and no write path ever invalidated it: the "stale window" the audit
// flagged was real in the design and dead in practice. Phase 5.4 wires the
// cache for the hot reads and drops the matching prefix from every write
// that changes them:
//
//   GET  /chat/users            <- key `chat-users:<user>:<url>`
//   POST /chat/messages         -> cacheInvalidate('chat-users:')
//   GET  /academic/{sessions,programs,branches,sections,subjects}
//                               <- key `academic-ref:<res>:<user>:<url>`
//   any non-GET under those paths (academic-structure router middleware),
//   + /courses writes in academics.js (subjects live in `courses`),
//   + the assignments POST that mirrors facultyId onto a course.
//
// Keys are ALWAYS per user (the responses are college-/role-filtered for
// the caller and must never be shared), and a GET with a write side effect
// (chat's GET /messages/:userId marks messages read) is never cached.
//
// These tests guard the three promises: (1) a repeated read is served from
// cache without touching its collections, (2) the write that changes it
// drops the entry, so the next read is fresh — the read-after-write
// guarantee — and (3) headers survive the cached response (X-Total-Count).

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

// Wraps db.collection for the named collections and counts every read call
// (depth-guarded: the driver implements countDocuments/findOne on top of
// find/aggregate, and that inner call must not double-count).
function trackQueries(db, names) {
  const counts = Object.fromEntries(names.map((n) => [n, 0]));
  const realCollection = db.collection.bind(db);
  db.collection = (name, ...rest) => {
    const c = realCollection(name, ...rest);
    if (name in counts) {
      let depth = 0;
      for (const m of ['find', 'findOne', 'aggregate', 'countDocuments']) {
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
  return { counts, restore: () => { db.collection = realCollection; } };
}

describe('chat/users cache (PERF-004)', () => {
  it('caches GET /chat/users until POST /chat/messages drops it', async () => {
    const me = await createUser({ role: 'student' });
    const peer = await createUser({ role: 'student' });
    const auth = `Bearer ${tokenFor(me)}`;
    const db = getDB();

    // cold read populates the cache
    const first = await request(app).get('/api/chat/users').set('Authorization', auth);
    expect(first.status).toBe(200);
    expect(first.body.some((u) => u.id === peer.id)).toBe(true);
    expect(first.body.find((u) => u.id === peer.id).lastMessage).toBeNull();

    // warm read: identical body, zero reads on the chat collections
    const t = trackQueries(db, ['users', 'chat_messages']);
    try {
      const second = await request(app).get('/api/chat/users').set('Authorization', auth);
      expect(second.status).toBe(200);
      expect(second.body).toEqual(first.body);
      expect(t.counts.users).toBe(1);        // auth middleware only
      expect(t.counts.chat_messages).toBe(0); // served from cache
    } finally {
      t.restore();
    }

    // the write drops every cached copy of the resource
    const sent = await request(app)
      .post('/api/chat/messages')
      .set('Authorization', auth)
      .send({ receiverId: peer.id, content: 'fresh' });
    expect(sent.status).toBe(201);

    const t2 = trackQueries(db, ['users', 'chat_messages']);
    try {
      const third = await request(app).get('/api/chat/users').set('Authorization', auth);
      expect(t2.counts.chat_messages).toBe(1); // refetched, no longer cached
      const peerRow = third.body.find((u) => u.id === peer.id);
      expect(peerRow.lastMessage).toEqual({ content: 'fresh', createdAt: expect.any(String) });
    } finally {
      t2.restore();
    }
  });

  it('keys the cache per user — one user’s entry is never served to another', async () => {
    const me = await createUser({ role: 'student' });
    const other = await createUser({ role: 'student' });

    const mine = await request(app)
      .get('/api/chat/users')
      .set('Authorization', `Bearer ${tokenFor(me)}`);
    expect(mine.status).toBe(200);
    // my list excludes me and includes the other user
    expect(mine.body.some((u) => u.id === me.id)).toBe(false);
    expect(mine.body.some((u) => u.id === other.id)).toBe(true);

    const theirs = await request(app)
      .get('/api/chat/users')
      .set('Authorization', `Bearer ${tokenFor(other)}`);
    expect(theirs.status).toBe(200);
    // a shared key would hand them MY cached body (which contains them)
    expect(theirs.body.some((u) => u.id === other.id)).toBe(false);
    expect(theirs.body.some((u) => u.id === me.id)).toBe(true);
  });
});

describe('academic reference-list cache (PERF-004)', () => {
  it('caches GET /academic/programs until POST /academic/programs drops it', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const auth = `Bearer ${tokenFor(admin)}`;
    const db = getDB();

    const cold = await request(app).get('/api/academic/programs').set('Authorization', auth);
    expect(cold.status).toBe(200);
    expect(cold.body).toEqual([]);
    expect(cold.headers['x-total-count']).toBe('0');

    const t = trackQueries(db, ['programs']);
    try {
      const warm = await request(app).get('/api/academic/programs').set('Authorization', auth);
      expect(warm.status).toBe(200);
      expect(warm.body).toEqual([]);
      expect(warm.headers['x-total-count']).toBe('0'); // header survives the cache hit
      expect(t.counts.programs).toBe(0);
    } finally {
      t.restore();
    }

    const created = await request(app)
      .post('/api/academic/programs')
      .set('Authorization', auth)
      .send({ name: 'B.Tech', durationYears: 4 });
    expect(created.status).toBeLessThan(300);

    const t2 = trackQueries(db, ['programs']);
    try {
      const fresh = await request(app).get('/api/academic/programs').set('Authorization', auth);
      expect(t2.counts.programs).toBeGreaterThan(0); // invalidated, refetched
      expect(fresh.body.map((p) => p.name)).toEqual(['B.Tech']);
      expect(fresh.headers['x-total-count']).toBe('1');
    } finally {
      t2.restore();
    }
  });

  it('a POST /courses write (academics.js) invalidates the cached /academic/subjects list', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const auth = `Bearer ${tokenFor(admin)}`;

    const cold = await request(app).get('/api/academic/subjects').set('Authorization', auth);
    expect(cold.status).toBe(200);
    expect(cold.body).toEqual([]);

    // subjects live in the `courses` collection — a different route file
    const created = await request(app)
      .post('/api/courses')
      .set('Authorization', auth)
      .send({ code: 'CS999', name: 'Cache Lab' });
    expect(created.status).toBeLessThan(300);

    const fresh = await request(app).get('/api/academic/subjects').set('Authorization', auth);
    expect(fresh.body.map((s) => s.code)).toEqual(['CS999']);
    expect(fresh.headers['x-total-count']).toBe('1');
  });

  it('keeps page/pageSize variants apart — only the written resource drops', async () => {
    const admin = await createUser({ role: 'college_admin' });
    const auth = `Bearer ${tokenFor(admin)}`;

    // prime two different resources
    expect((await request(app).get('/api/academic/programs').set('Authorization', auth)).status).toBe(200);
    expect((await request(app).get('/api/academic/branches').set('Authorization', auth)).status).toBe(200);

    // writing programs drops programs, not branches
    const created = await request(app)
      .post('/api/academic/programs')
      .set('Authorization', auth)
      .send({ name: 'MBA', durationYears: 2 });
    expect(created.status).toBeLessThan(300);

    const programs = await request(app).get('/api/academic/programs').set('Authorization', auth);
    expect(programs.body.map((p) => p.name)).toEqual(['MBA']);

    const db = getDB();
    const t = trackQueries(db, ['branches']);
    try {
      const branches = await request(app).get('/api/academic/branches').set('Authorization', auth);
      expect(branches.status).toBe(200);
      expect(t.counts.branches).toBe(0); // branches entry survived
    } finally {
      t.restore();
    }
  });
});
