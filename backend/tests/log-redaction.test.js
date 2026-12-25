// Phase 7.7 — no token material in the log drain.
//
// pino-http logs every completed request with its FULL headers (and pino's
// res serializer logs response headers too), which used to write
// `Authorization: Bearer <JWT>` into stdout on every authenticated call —
// 397 such lines in a single full-suite run — plus the Razorpay webhook
// signature header and the OAuth redirect's `?token=<JWT>` target.
//
// The app is built with an injected `logStream`, so these tests assert on
// the app's REAL log output rather than on config alone. A standalone
// logger in the unit block pins every configured path (including the two
// no HTTP route in the suite exercises), and a static check keeps both
// logger creation sites wired to the shared config.

const fs = require('fs');
const path = require('path');
const pino = require('pino');
const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { REDACT_OPTIONS, REDACT_PATHS, censorValue } = require('../src/logRedaction');

const chunks = [];
const stream = { write: (chunk) => { chunks.push(String(chunk)); } };
const app = buildTestApp(undefined, { logStream: stream });

beforeEach(async () => {
  chunks.length = 0;
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// pino-http writes on the response 'finish' event; wait for the line so the
// absence assertions below can never pass vacuously on an empty capture.
async function waitForLog() {
  for (let i = 0; i < 200 && chunks.length === 0; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  expect(chunks.length).toBeGreaterThan(0);
  return chunks.join('');
}

describe('req.headers redaction in the app log (HTTP)', () => {
  it('never writes the bearer token or cookie of an authenticated request', async () => {
    const user = await createUser({ role: 'student' });
    const token = tokenFor(user);

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', 'vishva_session=topsecret-cookie-value');
    expect(res.status).toBe(200);

    const log = await waitForLog();

    // The request line WAS logged — assertions below are not vacuous.
    expect(log).toContain('"req"');
    expect(log).toContain('"method":"GET"');
    expect(log).toContain('"host"'); // diagnostics survive redaction

    // ...but the secrets are censored, not merely absent.
    expect(log).toContain('"authorization":"[Redacted]"');
    expect(log).toContain('"cookie":"[Redacted]"');
    expect(log).not.toContain(token);
    expect(log).not.toContain('Bearer ');
    expect(log).not.toContain('topsecret-cookie-value');
  });

  it('redacts the Authorization header even when authentication FAILS', async () => {
    // The 401 path logs the same full-headers line — a rejected token must
    // not land in the drain either.
    const junk = 'junk-token-value-that-must-not-be-logged';
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${junk}`);
    expect(res.status).toBe(401);

    const log = await waitForLog();
    expect(log).toContain('"req"');
    expect(log).not.toContain(junk);
    expect(log).toContain('"authorization":"[Redacted]"');
  });
});

describe('REDACT_OPTIONS (unit — every configured path)', () => {
  it('censors each secret header and strips the OAuth redirect query, keeping diagnostics', () => {
    const out = [];
    const logger = pino(
      { level: 'info', redact: REDACT_OPTIONS },
      { write: (chunk) => { out.push(String(chunk)); } },
    );

    logger.info({
      req: {
        method: 'POST',
        url: '/api/webhooks/razorpay',
        headers: {
          authorization: 'Bearer unit-test-jwt',
          cookie: 'unit-cookie-value',
          'x-razorpay-signature': 'unit-signature-value',
          host: 'example.test', // must survive
          'content-type': 'application/json', // must survive
        },
      },
      res: {
        statusCode: 302,
        headers: {
          location: 'https://app.test/callback?token=unit-redirect-jwt&ok=1',
          'set-cookie': 'unit-response-cookie=1',
          'content-type': 'text/html', // must survive
        },
      },
    }, 'unit');

    const log = out.join('');

    // every configured secret is gone
    expect(log).not.toContain('unit-test-jwt');
    expect(log).not.toContain('unit-cookie-value');
    expect(log).not.toContain('unit-signature-value');
    expect(log).not.toContain('unit-redirect-jwt');
    expect(log).not.toContain('unit-response-cookie');

    // censor form is visible for the headers...
    expect(log).toContain('"authorization":"[Redacted]"');
    expect(log).toContain('"x-razorpay-signature":"[Redacted]"');
    expect(log).toContain('"set-cookie":"[Redacted]"');
    // ...while the redirect target keeps its (token-free) path for debugging
    expect(log).toContain('"location":"https://app.test/callback"');

    // non-secret diagnostics intact
    expect(log).toContain('"host":"example.test"');
    expect(log).toContain('"content-type":"text/html"');
    expect(log).toContain('"statusCode":302');
  });

  it('censorValue only special-cases res.headers.location, and strips query + fragment', () => {
    expect(censorValue('https://x.test/cb?token=jwt#frag', ['res', 'headers', 'location'])).toBe('https://x.test/cb');
    expect(censorValue('https://x.test/cb', ['res', 'headers', 'location'])).toBe('https://x.test/cb');
    expect(censorValue('secret', ['req', 'headers', 'authorization'])).toBe('[Redacted]');
    expect(censorValue({ any: 1 }, ['res', 'headers', 'set-cookie'])).toBe('[Redacted]');
    expect(censorValue('secret', undefined)).toBe('[Redacted]'); // defensive: never leak on odd input
  });
});

describe('redaction wiring (static)', () => {
  it('applies the roadmap-required paths and wires both logger creation sites', () => {
    // roadmap 7.7 verification target
    expect(REDACT_PATHS).toContain('req.headers.authorization');

    const read = (rel) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf8');
    expect(read('app.js')).toMatch(/redact:\s*REDACT_OPTIONS/);
    expect(read('server.js')).toMatch(/redact:\s*REDACT_OPTIONS/);
  });
});
