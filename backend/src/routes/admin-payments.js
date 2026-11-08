// Phase 9.2 — Super Admin payment gateway management.
//
// The college-admin surface (`payment-config.js`) only ever resolved the
// CALLER's college, so the platform owner had no way to see which colleges
// have payment collection enabled, to toggle a college's gateway, or to
// inspect a college's payment audit trail. This router closes that gap.
//
// RBAC: every route is `requireRole('super_admin')` — explicitly. There is
// no implicit super-admin bypass in requireRole, and college_admins are
// 403 here (they manage their own config via /payment-config).
//
// Secrets: responses carry the kind-prefix mask only. The raw keySecret is
// decrypted nowhere in this file.

const express = require('express');
const { getDB, oid } = require('../db');
const { requireRole } = require('../auth');
const { decrypt } = require('../encryption');
const { sendError, nowIso, paginationParams, sendPaginated } = require('../utils');
const { securityAuditOr500 } = require('../audit');
const { maskKey, testCollegePaymentConfig } = require('./payment-config');

const router = express.Router();

function configSummary(config) {
  if (!config) {
    return {
      configured: false,
      status: 'not_configured',
      mode: null,
      keyId: null,
      keySecretMasked: null,
      webhookConfigured: false,
      lastVerifiedAt: null,
    };
  }
  return {
    configured: true,
    status: config.status || 'inactive',
    mode: config.mode || 'test',
    keyId: config.keyId,
    keySecretMasked: config.keySecret ? maskKey(decryptSafe(config.keySecret)) : null,
    webhookConfigured: !!config.webhookSecret,
    lastVerifiedAt: config.lastVerifiedAt || null,
  };
}

// maskKey needs plaintext; configs arrive encrypted. Fail soft to null
// rather than crashing the whole list on one undecryptable row.
function decryptSafe(ciphertext) {
  try {
    return decrypt(ciphertext);
  } catch {
    return '';
  }
}

async function capturedTotalsByCollege(db) {
  const rows = await db.collection('fee_payments').aggregate([
    { $match: { status: { $in: ['captured', 'completed'] } } },
    {
      $group: {
        _id: { $toString: '$collegeId' },
        total: { $sum: '$amount' },
        count: { $sum: 1 },
      },
    },
  ]).toArray();
  const map = new Map();
  for (const r of rows) map.set(r._id, { total: r.total, count: r.count });
  return map;
}

router.get('/colleges', requireRole('super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const colleges = await db.collection('colleges').find({}).toArray();
    const configs = await db.collection('payment_configs').find({}).toArray();
    const totals = await capturedTotalsByCollege(db);

    const byCollege = new Map(configs.map((c) => [String(c.collegeId), c]));

    let rows = colleges.map((college) => {
      const config = byCollege.get(String(college._id)) || null;
      const summary = configSummary(config);
      const t = totals.get(String(college._id)) || { total: 0, count: 0 };
      return {
        id: String(college._id),
        name: college.name,
        code: college.code || null,
        ...summary,
        capturedTotal: t.total,
        capturedCount: t.count,
      };
    });

    const search = String(req.query.search || '').trim().toLowerCase();
    if (search) {
      rows = rows.filter((r) =>
        String(r.name || '').toLowerCase().includes(search) ||
        String(r.code || '').toLowerCase().includes(search)
      );
    }

    const status = String(req.query.status || 'all');
    if (status === 'configured') rows = rows.filter((r) => r.configured);
    else if (status === 'not_configured') rows = rows.filter((r) => !r.configured);
    else if (status === 'active' || status === 'inactive' || status === 'error') {
      rows = rows.filter((r) => r.status === status);
    }

    const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 200 });
    const total = rows.length;
    sendPaginated(res, rows.slice(skip, skip + limit), total);
  } catch (e) {
    sendError(res, e);
  }
});

router.get('/colleges/:id', requireRole('super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeFilterId = oid(req.params.id);
    const college = await db.collection('colleges').findOne({ _id: collegeFilterId });
    if (!college) return sendError(res, 'College not found.', 404);

    const config = await db.collection('payment_configs').findOne({ collegeId: collegeFilterId });
    const totals = await capturedTotalsByCollege(db);
    const t = totals.get(String(collegeFilterId)) || { total: 0, count: 0 };

    const collegeKey = { $or: [{ collegeId: collegeFilterId }, { collegeId: String(collegeFilterId) }] };
    const [webhookLogs, auditRows, pendingFees] = await Promise.all([
      db.collection('webhook_logs').find(collegeKey).sort({ createdAt: -1 }).limit(10).toArray(),
      db.collection('security_audit_log')
        .find({ ...collegeKey, action: /^payment_config\./ })
        .sort({ createdAt: -1 })
        .limit(10)
        .toArray(),
      db.collection('fees').countDocuments({ collegeId: collegeFilterId, status: 'pending' }),
    ]);

    res.json({
      college: { id: String(college._id), name: college.name, code: college.code || null },
      payment: configSummary(config),
      metrics: {
        capturedTotal: t.total,
        capturedCount: t.count,
        pendingFees,
      },
      recentWebhooks: webhookLogs.map((w) => ({
        event: w.event,
        paymentId: w.paymentId,
        orderId: w.orderId,
        createdAt: w.createdAt,
      })),
      recentConfigAudit: auditRows.map((a) => ({
        action: a.action,
        actorName: a.actorName,
        actorRole: a.actorRole,
        details: a.details,
        createdAt: a.createdAt,
      })),
    });
  } catch (e) {
    sendError(res, e);
  }
});

router.post('/colleges/:id/toggle', requireRole('super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeFilterId = oid(req.params.id);
    const college = await db.collection('colleges').findOne({ _id: collegeFilterId });
    if (!college) return sendError(res, 'College not found.', 404);

    const config = await db.collection('payment_configs').findOne({ collegeId: collegeFilterId });
    if (!config) return sendError(res, 'No payment configuration for this college.', 404);

    const { enabled } = req.body || {};
    if (typeof enabled !== 'boolean') {
      return sendError(res, 'Boolean "enabled" is required.', 400);
    }

    const nextStatus = enabled ? 'active' : 'inactive';
    await db.collection('payment_configs').updateOne(
      { _id: config._id },
      { $set: { status: nextStatus, updatedAt: nowIso() } }
    );

    const logged = await securityAuditOr500(db, req, {
      action: 'payment_config.toggle',
      targetType: 'payment_config',
      targetId: String(config._id),
      collegeId: collegeFilterId,
      details: { from: config.status || 'inactive', to: nextStatus },
    }, res);
    if (!logged) return;

    res.json({ ok: true, status: nextStatus });
  } catch (e) {
    sendError(res, e);
  }
});

router.post('/colleges/:id/verify', requireRole('super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeFilterId = oid(req.params.id);
    const college = await db.collection('colleges').findOne({ _id: collegeFilterId });
    if (!college) return sendError(res, 'College not found.', 404);

    const config = await db.collection('payment_configs').findOne({ collegeId: collegeFilterId });
    if (!config) return sendError(res, 'No payment configuration for this college.', 404);

    const result = await testCollegePaymentConfig(config);
    await db.collection('payment_configs').updateOne(
      { _id: config._id },
      { $set: { status: result.ok ? 'active' : 'error', lastVerifiedAt: nowIso(), updatedAt: nowIso() } }
    );

    const logged = await securityAuditOr500(db, req, {
      action: 'payment_config.verify',
      targetType: 'payment_config',
      targetId: String(config._id),
      collegeId: collegeFilterId,
      details: { result: result.ok ? 'success' : 'failure', gatewayStatus: result.gatewayStatus, mode: config.mode || 'test' },
    }, res);
    if (!logged) return;

    if (result.ok) {
      res.json({ ok: true, message: 'Razorpay connection successful.' });
    } else {
      sendError(res, `Razorpay API error: ${result.body?.error?.description || result.gatewayStatus}`);
    }
  } catch (e) {
    sendError(res, e);
  }
});

router.delete('/colleges/:id/config', requireRole('super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeFilterId = oid(req.params.id);
    const college = await db.collection('colleges').findOne({ _id: collegeFilterId });
    if (!college) return sendError(res, 'College not found.', 404);

    const config = await db.collection('payment_configs').findOne({ collegeId: collegeFilterId });
    await db.collection('payment_configs').deleteOne({ collegeId: collegeFilterId });

    const logged = await securityAuditOr500(db, req, {
      action: 'payment_config.delete',
      targetType: 'payment_config',
      targetId: config ? String(config._id) : null,
      collegeId: collegeFilterId,
      details: { existed: !!config, via: 'super_admin' },
    }, res);
    if (!logged) return;

    res.json({ ok: true, message: 'Payment configuration removed.' });
  } catch (e) {
    sendError(res, e);
  }
});

module.exports = router;
