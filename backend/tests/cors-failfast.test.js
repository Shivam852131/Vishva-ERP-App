// SEC-014 (Phase 7.2) — production fail-fast for an empty CORS allow-list.
//
// In production an empty `CORS_ORIGINS` used to fall through to
// `origin: true`, reflecting ANY origin with credentials. The guard must:
//   1. throw from `createApp` when NODE_ENV=production and CORS_ORIGINS is
//      empty (or whitespace-only) — "the process refuses to start";
//   2. be checked before server.js forks cluster workers (no crash-restart
//      loop), i.e. `assertProductionCorsConfigured` is exported and cheap;
//   3. keep dev/test behaviour unchanged (warn + permissive fallback);
//   4. reflect only the allow-listed origins once configured.

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const {
  createApp,
  parseCorsOrigins,
  assertProductionCorsConfigured,
} = require('../src/app');

const savedEnv = {
  NODE_ENV: process.env.NODE_ENV,
  CORS_ORIGINS: process.env.CORS_ORIGINS,
  hasCors: Object.prototype.hasOwnProperty.call(process.env, 'CORS_ORIGINS'),
};

function setEnv(nodeEnv, cors) {
  if (nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = nodeEnv;
  if (cors === undefined) delete process.env.CORS_ORIGINS;
  else process.env.CORS_ORIGINS = cors;
}

afterAll(() => {
  setEnv(savedEnv.NODE_ENV, savedEnv.hasCors ? savedEnv.CORS_ORIGINS : undefined);
});

describe('SEC-014 fail-fast: empty CORS_ORIGINS in production', () => {
  afterEach(() => {
    setEnv(savedEnv.NODE_ENV, savedEnv.hasCors ? savedEnv.CORS_ORIGINS : undefined);
  });

  it('createApp refuses to start when NODE_ENV=production and CORS_ORIGINS is empty', () => {
    setEnv('production', '');
    expect(() => buildTestApp()).toThrow(/CORS_ORIGINS is empty in production.*SEC-014/);
  });

  it('treats whitespace- and comma-only values as empty (still refuses)', () => {
    setEnv('production', '  ,  ,, ');
    expect(() => buildTestApp()).toThrow(/SEC-014/);
    setEnv('production', undefined);
    expect(() => buildTestApp()).toThrow(/SEC-014/);
  });

  it('the exported guard throws on its own (server.js runs it before forking)', () => {
    setEnv('production', '');
    expect(() => assertProductionCorsConfigured()).toThrow(/SEC-014/);
    setEnv('production', 'https://app.example.com');
    expect(() => assertProductionCorsConfigured()).not.toThrow();
  });

  it('starts in production once CORS_ORIGINS lists exact origins', () => {
    setEnv('production', 'https://app.example.com, https://staging.example.com');
    const app = buildTestApp();
    expect(app).toBeDefined();
    expect(parseCorsOrigins()).toEqual([
      'https://app.example.com',
      'https://staging.example.com',
    ]);
  });

  it('reflects only allow-listed origins and never a foreign one (credentials on)', async () => {
    setEnv('production', 'https://app.example.com');
    const app = buildTestApp();

    const allowed = await request(app)
      .get('/health')
      .set('Origin', 'https://app.example.com');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const foreign = await request(app)
      .get('/health')
      .set('Origin', 'https://evil.example.com');
    expect(foreign.status).toBe(200);
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('keeps dev/test behaviour: warns and stays permissive when the value is empty', async () => {
    setEnv('test', '');
    const app = buildTestApp(); // must not throw outside production
    const res = await request(app)
      .get('/health')
      .set('Origin', 'http://localhost:19006');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:19006');
  });

  it('parseCorsOrigins trims, drops empties, and never returns whitespace entries', () => {
    expect(parseCorsOrigins(' a ,, b ')).toEqual(['a', 'b']);
    expect(parseCorsOrigins('')).toEqual([]);
    expect(parseCorsOrigins(undefined)).toEqual([]);
  });
});

// Keep a direct createApp import used so the module contract stays honest if
// testApp's helper ever changes shape.
describe('module contract', () => {
  it('exports createApp alongside the guard', () => {
    expect(typeof createApp).toBe('function');
    expect(typeof assertProductionCorsConfigured).toBe('function');
    expect(typeof parseCorsOrigins).toBe('function');
  });
});
