const express = require('express');
const { getDB, oid } = require('../db');
const { requireRole, collegeFilter } = require('../auth');
const { sendError, paginationParams, sendPaginated } = require('../utils');

const router = express.Router();

// SEC-020 (Phase 5.5) — read-only view of the security audit trail
// (`security_audit_log`, written by src/audit.js).
//
// GET only, on purpose: the collection is insert-only (a gate test asserts
// no mutating call on it exists anywhere in src/), so there is deliberately
// no PUT/PATCH/DELETE route — history cannot be rewritten through the API.
// college_admins see their own college's rows (collegeFilter), super_admins
// see everything and can narrow with ?college_id=. Paginated like every
// other list (PERF-002): the body is the plain array, X-Total-Count the
// unpaged total.

function serializeAuditEntry(a) {
  return {
    id: String(a._id),
    action: a.action,
    target_type: a.targetType || null,
    target_id: a.targetId || null,
    actor_id: a.actorId ? String(a.actorId) : null,
    actor_name: a.actorName || '',
    actor_role: a.actorRole || '',
    ip: a.ip || '',
    details: a.details || {},
    created_at: a.createdAt,
  };
}

router.get('/', requireRole('college_admin', 'super_admin'), async (req, res) => {
  const db = getDB();
  const filter = { ...collegeFilter(req) };
  // super_admins may narrow the platform-wide view to one college
  if (req.isSuperAdmin && req.query.college_id) {
    const cid = oid(req.query.college_id);
    if (!cid) return sendError(res, 'Invalid college id.', 400);
    filter.collegeId = cid;
  }
  if (req.query.action) filter.action = String(req.query.action);
  if (req.query.target_type) filter.targetType = String(req.query.target_type);
  if (req.query.actor_id) {
    const actorId = oid(req.query.actor_id);
    if (!actorId) return sendError(res, 'Invalid actor id.', 400);
    filter.actorId = actorId;
  }
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
  const [items, total] = await Promise.all([
    db.collection('security_audit_log').find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    db.collection('security_audit_log').countDocuments(filter),
  ]);
  sendPaginated(res, items.map(serializeAuditEntry), total);
});

module.exports = router;
