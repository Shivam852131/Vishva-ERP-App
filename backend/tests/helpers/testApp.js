const { createApp } = require('../../src/app');
const { createSocketServer } = require('../../src/socket');

function createMockIo() {
  const handler = { emit: () => {} };
  return {
    to: () => handler,
    in: () => handler,
    emit: () => {},
    on: () => {},
    attach: () => {},
    close: (cb) => { if (cb) cb(); },
  };
}

function buildTestApp(io = createMockIo(), opts = {}) {
  // `opts` forwards to createApp — e.g. { logStream } lets a test capture
  // log output (Phase 7.7 log-redaction.test.js).
  return createApp(io, opts);
}

module.exports = { buildTestApp, createMockIo };
