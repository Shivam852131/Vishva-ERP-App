const crypto = require('crypto');
const { oid } = require('./db');

function nowIso() {
  return new Date().toISOString();
}

// ── Simple TTL Query Cache ──

const queryCache = new Map();
const QUERY_CACHE_MAX = 200;

function cacheGet(key) {
  const entry = queryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    queryCache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value, ttlMs = 30000) {
  if (queryCache.size >= QUERY_CACHE_MAX) {
    const oldest = queryCache.keys().next().value;
    queryCache.delete(oldest);
  }
  queryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function cacheKey(...parts) {
  return parts.map(String).join(':');
}

function cacheInvalidate(prefix) {
  for (const key of queryCache.keys()) {
    if (key.startsWith(prefix)) queryCache.delete(key);
  }
}

function daysFromNow(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function isoDate(input) {
  return new Date(input || Date.now()).toISOString().slice(0, 10);
}

// Pseudo-random codes used for application numbers, gate-pass QR codes, etc.
// Previously this was `Math.random()` and it ignored its argument, so
// `makeCode(8)` silently produced 6 digits (SEC-008). Uses a CSPRNG now and
// honours the requested length.
function makeCode(length = 6) {
  const digits = Math.max(1, Math.min(14, Math.floor(Number(length)) || 6));
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

function roomForUser(userId) {
  return `user:${String(userId)}`;
}

function paginationParams(query, { defaultSize, maxSize = 200 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, parseInt(query.pageSize, 10) || defaultSize || maxSize));
  return { page, pageSize, skip: (page - 1) * pageSize, limit: pageSize };
}

function sendPaginated(res, items, total) {
  res.set('X-Total-Count', String(total));
  res.json(items);
}

function serializeUser(user, college = null) {
  if (!user) return null;
  const role = user.role === 'collegeAdmin' ? 'college_admin'
    : user.role === 'superadmin' ? 'super_admin'
    : user.role || 'student';
  const collegeName = college?.name || undefined;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role,
    phone: user.phone || undefined,
    college: collegeName,
    collegeName,
    collegeId: user.collegeId ? String(user.collegeId) : undefined,
    collegeCode: college?.code || undefined,
    collegeLogo: college?.logo || undefined,
    department: user.department || undefined,
    student_id: user.studentCode || user.studentId || undefined,
    year: user.year ?? undefined,
    cgpa: user.cgpa ?? undefined,
    avatar: user.avatar || undefined,
    status: user.isActive !== undefined ? (user.isActive ? 'active' : 'suspended') : (user.status || 'active'),
  };
}

async function serializeUserWithCollege(db, user) {
  if (!user) return null;
  const collegeId = oid(user.collegeId);
  const college = collegeId
    ? await db.collection('colleges').findOne(
        { _id: collegeId },
        { projection: { name: 1, code: 1, logo: 1 } },
      )
    : null;
  return serializeUser(user, college);
}

// Default human-readable text for a status when no message was supplied.
const STATUS_TEXT = {
  400: 'Bad request.',
  401: 'Authentication required.',
  403: 'You do not have permission to perform this action.',
  404: 'Not found.',
  409: 'Conflict.',
  410: 'This resource is no longer available.',
  413: 'Payload too large.',
  422: 'Invalid request payload.',
  429: 'Too many requests. Please try again later.',
  500: 'Internal server error.',
  502: 'Upstream service error.',
  503: 'Service unavailable.',
};

function sendError(res, message, status = 400) {
  let fromError = false;
  let explicitPublic = false;

  // 1. A caught Error object as `message` means a server fault, not a client one.
  //    (JSON.stringify(new Error('x')) === '{}', so it must never be serialised.)
  //    This also fixes the 29 `sendError(res, err)` call sites in one place.
  if (message instanceof Error) {
    fromError = true;
    status = 500;
    message = message.message;
  } else if (typeof message === 'number') {
    // 2. Tolerate the reversed `(res, status, message)` call order used by
    //    admission/canteen/gatepass — it previously threw
    //    ERR_HTTP_INVALID_STATUS_CODE and turned every validation error into a 500.
    const swapped = typeof status === 'number' ? undefined : status;
    status = message;
    message = swapped;
  }

  // Phase 10.1 (security hardening) — a caller may mark a 5xx message as
  // deliberately public: `sendError(res, 'Razorpay API error: …', 502)`.
  // Everything else that is a server fault is masked in production, whether
  // the message arrived as an Error or as a STRING. The string form used to
  // skip the mask entirely (`fromError` was false), so 56 call sites of
  // `sendError(res, e.message, 500)` returned raw driver/Node internals —
  // duplicate-key errors with collection and index names, topology
  // hostnames, version strings.
  if (message && typeof message === 'object' && message.publicMessage) {
    explicitPublic = true;
    message = message.publicMessage;
  }

  if (!Number.isInteger(status) || status < 100 || status > 599) status = 500;
  if (typeof message !== 'string' || !message) message = STATUS_TEXT[status] || 'Request failed.';

  // 3. Never leak internals (driver/stack details) to clients in production.
  if (status >= 500 && process.env.NODE_ENV === 'production' && !explicitPublic) {
    message = STATUS_TEXT[status] || STATUS_TEXT[500];
  }

  res.status(status).json({ detail: message });
}

function escapeRegex(value) {
  // Phase 10.1 (security hardening): a user-supplied string used as a
  // MongoDB $regex is a regex INJECTION (and a ReDoS vector): `.*` widens a
  // filtered search to every record, and a catastrophic pattern is evaluated
  // by the Mongo server. Every user-supplied regex goes through this.
  return String(value == null ? '' : value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseCsv(csvText) {
  return String(csvText || '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
}

function emitToCollege(io, collegeId, event, data) {
  const cid = collegeId ? String(collegeId) : null;
  if (cid) {
    io.to(`college:${cid}`).emit(event, data);
  } else {
    io.emit(event, data);
  }
}

// SEC-019 (Phase 7.6): constant-time comparison for secret values — webhook
// HMAC signatures and OTPs. `crypto.timingSafeEqual` throws on a byte-length
// mismatch, so the buffers are compared for length FIRST — that leaks only
// the length, which is public for our fixed formats (64-char hex digest,
// 6-digit OTP) — and only equal-length buffers reach the constant-time path.
// Length is measured in BYTES, not code units: a multi-byte "OTP" of the
// right code-unit length would otherwise throw inside timingSafeEqual and
// turn a 401 into a 500.
function safeCompare(a, b) {
  const bufA = Buffer.from(typeof a === 'string' ? a : String(a ?? ''), 'utf8');
  const bufB = Buffer.from(typeof b === 'string' ? b : String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = {
  nowIso,
  daysFromNow,
  isoDate,
  makeCode,
  roomForUser,
  paginationParams,
  sendPaginated,
  serializeUser,
  serializeUserWithCollege,
  sendError,
  escapeRegex,
  parseCsv,
  emitToCollege,
  safeCompare,
  cacheGet,
  cacheSet,
  cacheKey,
  cacheInvalidate,
};
