// Phase 10.3 — security hardening regression gate (part 3).
//
// Pins the P2 fixes: error-message masking, the regex-escape helper, the
// selfie payload guard, and the config hygiene items.

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { sendError, escapeRegex } = require('../src/utils');
const { validateSelfieBase64 } = require('../src/uploadGuard');

const app = buildTestApp();
const ROOT = path.join(__dirname, '..', '..');

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('10.3 — production error masking', () => {
  function fakeRes() {
    const res = { statusCode: 200, body: null };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (payload) => { res.body = payload; return res; };
    return res;
  }

  it('masks a 5xx STRING message in production (the sendError(res, e.message, 500) shape)', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = fakeRes();
      sendError(res, 'E11000 duplicate key error collection: users.index: email_1', 500);
      expect(res.statusCode).toBe(500);
      expect(res.body.detail).not.toContain('E11000');
      expect(res.body.detail).not.toContain('users.index');
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('masks a caught Error in production', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = fakeRes();
      sendError(res, new Error('connect ECONNREFUSED 10.0.0.5:27017'));
      expect(res.statusCode).toBe(500);
      expect(res.body.detail).not.toContain('ECONNREFUSED');
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('keeps 4xx messages intact (a client error is not an internal detail)', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = fakeRes();
      sendError(res, 'Name and email are required.', 400);
      expect(res.body.detail).toBe('Name and email are required.');
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('keeps a message explicitly marked public', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = fakeRes();
      sendError(res, { publicMessage: 'Razorpay API error: Authentication failed' }, 502);
      expect(res.statusCode).toBe(502);
      expect(res.body.detail).toBe('Razorpay API error: Authentication failed');
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});

describe('10.3 — user input cannot become a regex', () => {
  it('escapeRegex neutralises every metacharacter', () => {
    expect(escapeRegex('.*')).toBe('\\.\\*');
    expect(escapeRegex('(a+)+$')).toBe('\\(a\\+\\)\\+\\$');
    expect(escapeRegex('a|b')).toBe('a\\|b');
    expect(new RegExp(escapeRegex('.*')).test('anything')).toBe(false);
  });

  it('a wildcard search does not widen a library search to the whole collection', async () => {
    const college = (await getDB().collection('colleges').insertOne({
      name: 'Alpha College', code: 'ALP', createdAt: new Date().toISOString(),
    })).insertedId;
    const student = await createUser({ role: 'student', collegeId: college });
    await getDB().collection('books').insertMany([
      { title: 'Clean Code', isbn: '111', collegeId: college, available: 1, createdAt: new Date().toISOString() },
      { title: 'Design Patterns', isbn: '222', collegeId: college, available: 1, createdAt: new Date().toISOString() },
    ]);

    const wildcard = await request(app)
      .get('/api/library/books?search=.*')
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(wildcard.status).toBe(200);
    const rows = Array.isArray(wildcard.body) ? wildcard.body : wildcard.body.items || [];
    expect(rows).toHaveLength(0); // ".*" is a literal search, not "everything"

    const real = await request(app)
      .get('/api/library/books?search=Clean')
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    const found = Array.isArray(real.body) ? real.body : real.body.items || [];
    expect(found).toHaveLength(1);
  });
});

describe('10.3 — the selfie payload is bounded', () => {
  it('accepts a normal-size base64 payload', () => {
    const payload = Buffer.alloc(20000).toString('base64');
    const res = validateSelfieBase64(payload);
    expect(res.ok).toBe(true);
  });

  it('refuses an oversized payload before it reaches the ML worker', () => {
    const payload = Buffer.alloc(6 * 1024 * 1024).toString('base64');
    const res = validateSelfieBase64(payload);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(400);
  });

  it('refuses structurally invalid base64', () => {
    expect(validateSelfieBase64('not base64 !!').ok).toBe(false);
    expect(validateSelfieBase64('').ok).toBe(false);
  });
});

describe('10.3 — configuration hygiene (static)', () => {
  it('no seed script carries a literal database credential or a shared password', () => {
    for (const rel of ['backend/prisma/seed-atlas.js', 'backend/prisma/seed.js']) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect({ file: rel, cred: /ATLAS_(USER|PASS|HOSTS)\s*=\s*'/.test(src) }).toEqual({ file: rel, cred: false });
      expect({ file: rel, pwd: /bcrypt\.hash\(\s*'/.test(src) }).toEqual({ file: rel, pwd: false });
    }
  });

  it('the compose file takes its password from the environment and publishes no host ports', () => {
    const src = fs.readFileSync(path.join(ROOT, 'backend/docker-compose.yml'), 'utf8');
    expect(src).toContain('POSTGRES_PASSWORD: ${POSTGRES_PASSWORD');
    expect(src).not.toMatch(/POSTGRES_PASSWORD:\s*[^\n]*vishva/);
    expect(src).not.toMatch(/ports:/);
  });

  it('the CI workflows declare permissions and do not persist the token', () => {
    const backend = fs.readFileSync(path.join(ROOT, '.github/workflows/backend-ci.yml'), 'utf8');
    expect(backend).toMatch(/permissions:\s*\n\s+contents:\s*read/);
    expect(backend).toContain('persist-credentials: false');

    const release = fs.readFileSync(path.join(ROOT, '.github/workflows/android-release.yml'), 'utf8');
    expect(release).toMatch(/permissions:\s*\n\s+contents:\s*write/);
    expect(release).toContain('persist-credentials: false');
    // the release gates must be real, not `|| true` (the command form, not
    // the prose that explains what used to be there)
    expect(release).not.toMatch(/run: npm run lint \|\| true/);
    expect(release).not.toMatch(/run: npx tsc --noEmit \|\| true/);
    expect(release).toMatch(/run: npm run lint\s*$/m);
    expect(release).toMatch(/run: npx tsc --noEmit\s*$/m);
    // and a release build must not silently fall back to the debug key
    expect(release).toContain('ANDROID_KEYSTORE_BASE64');
    expect(release).toContain('apksigner');
  });

  it('the gitignore covers the common credential filenames', () => {
    const src = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    for (const pattern of ['*.jks', '*.p12', '*.mobileprovision', 'google-services.json', 'service-account*.json', 'credentials.json', 'secrets.json']) {
      expect(src).toContain(pattern);
    }
  });
});
