// SEC-020 (Phase 5.5) — the security audit trail.
//
// Reuses the attendance-correction audit pattern (routes/attendance.js): an
// INSERT-ONLY collection appended after each sensitive mutation commits.
// Nothing in the codebase updates or deletes these rows — a gate test
// (backend/tests/security-audit.test.js) scans src/ for any mutating call on
// `security_audit_log` and fails the build if one appears, and the read
// route exposes GET only, so history cannot be rewritten through the API.
//
// What is logged — the privilege & identity surface:
//   user.create / user.update (role & status before→after) / user.toggle_status
//   / user.delete / user.bulk_import, college.create / college.update /
//   college.delete, and (Phase 9.1) payment_config.save / payment_config.verify
//   / payment_config.delete — Razorpay credential changes are identity-class
//   mutations by definition (whoever controls them controls the college's
//   money), so unlike gate passes and fee payments they belong here.
//   payment_config.toggle (Phase 9.2) is the enable/disable half of that
//   surface; payment_refund.initiate (Phase 9.3) covers money leaving the
//   college's Razorpay account.
// Deliberately out of scope: login attempts (a login-attempt log is a
// different concern), profile self-edits and operational approvals (gate
// pass, fees, attendance corrections) — the business flows already carry
// their own records (attendance_audit_log, localshare_audit_logs).
//
// Failure semantics follow the attendance route: an un-loggable mutation is
// surfaced as a 500 ("applied but could not be logged"), never silently
// dropped — use `securityAuditOr500` from the route handlers.

const { oid } = require('./db');
const { nowIso, sendError } = require('./utils');

/**
 * Append one row to `security_audit_log`. Throws on failure — route handlers
 * should call `securityAuditOr500` instead so the failure is answered, not
 * swallowed (Express 4 does not catch rejected async handlers).
 *
 * @param {import('mongodb').Db} db
 * @param {object} req  the express request (actor + ip + user-agent)
 * @param {object} entry
 * @param {string} entry.action       dotted action name, e.g. 'user.update'
 * @param {string} [entry.targetType] 'user' | 'college' | 'user_bulk' | 'payment_config'
 * @param {*}      [entry.targetId]   the mutated document's id (string or ObjectId)
 * @param {*}      [entry.collegeId]  the college the mutated object belongs to
 *                                    (falls back to the caller's college) — the
 *                                    trail is scoped with the usual collegeFilter
 * @param {object} [entry.details]    small JSON: changed fields with from/to,
 *                                    counts, emails. NEVER passwords or tokens.
 */
async function securityAudit(db, req, { action, targetType, targetId, collegeId, details }) {
  await db.collection('security_audit_log').insertOne({
    action,
    targetType: targetType || null,
    targetId: targetId == null ? null : String(targetId),
    collegeId: oid(collegeId || req.userCollegeId),
    actorId: oid(req.user._id),
    actorName: req.user.name || '',
    actorRole: req.user.role || '',
    ip: req.ip || '',
    userAgent: String((req.headers && req.headers['user-agent']) || '').slice(0, 300),
    details: details || {},
    createdAt: nowIso(),
  });
}

/**
 * `securityAudit` for route handlers: on a log failure answers 500 with the
 * attendance route's wording and returns false so the handler can stop
 * (the mutation itself already committed).
 */
async function securityAuditOr500(db, req, entry, res) {
  try {
    await securityAudit(db, req, entry);
    return true;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('[audit] security_audit_log insert failed:', e.message);
    sendError(
      res,
      'The change was applied but could not be added to the security audit log. Please report this to your administrator.',
      500,
    );
    return false;
  }
}

module.exports = { securityAudit, securityAuditOr500 };
