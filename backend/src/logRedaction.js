// Phase 7.7 — one redaction config shared by every pino logger in the process.
//
// pino-http serialises the FULL request into each completion log line, and
// pino-std-serializers includes the response HEADERS as well. Before this
// file existed, every authenticated request wrote
// `authorization: "Bearer <JWT>"` to stdout — 397 such lines in a single
// full test run — plus the Razorpay webhook HMAC header
// (`x-razorpay-signature`, replayable material) on every webhook delivery,
// and `GET /api/auth/google/callback`, which redirects to
// `<APP_REDIRECT_URI>?token=<JWT>&ok=1` (routes/auth.js), put a FRESH
// token into the logged `res.headers.location`.
//
// Both logger creation sites (src/app.js's createApp and src/server.js's
// process logger) build their logger with these options. pino-http derives
// its logger as a CHILD of the app logger, and pino children inherit the
// parent's redaction stringifiers — the `req`/`res` bindings pino-http
// attaches go through `asChindings`/`asJson`, which apply them — so
// nothing extra has to be wired into pinoHttp() itself.
//
// `location` keeps its (token-free) redirect target for debugging: the
// censor strips the query/fragment instead of blanking the whole header.
function censorValue(value, path) {
  if (Array.isArray(path) && path.join('.') === 'res.headers.location' && typeof value === 'string') {
    return value.split(/[?#]/)[0]; // `?token=<JWT>` and any other query never reach the drain
  }
  return '[Redacted]';
}

const REDACT_OPTIONS = {
  paths: [
    'req.headers.authorization', // Bearer JWT — the token 7.7 closes
    'req.headers.cookie', // cookie/session material
    'req.headers["x-razorpay-signature"]', // webhook HMAC — replayable material
    'res.headers["set-cookie"]',
    'res.headers.location', // OAuth redirect carries ?token=<JWT> (routes/auth.js)
  ],
  censor: censorValue,
};

// Derived single source, for assertions and docs.
const REDACT_PATHS = REDACT_OPTIONS.paths;

module.exports = { REDACT_OPTIONS, REDACT_PATHS, censorValue };
