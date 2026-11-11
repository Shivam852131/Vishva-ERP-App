const express = require('express');
const { getDB, oid } = require('../db');
const { requireRole } = require('../auth');
const { encrypt, decrypt } = require('../encryption');
const { sendError, nowIso } = require('../utils');
const { securityAuditOr500 } = require('../audit');

const router = express.Router();

// Phase 9.1 — college resolution. The old version used the caller's college
// NAME for everyone except super_admin, so a college_admin whose `collegeId`
// was set but whose name string had drifted (renamed college, admin created
// with a college id only) got a spurious 404 "College not found" on every
// config route. Now: collegeId first for all roles, name lookup as legacy
// fallback. Super admin may target any college via ?collegeId= /
// body.collegeId (Phase 9.2's management screens depend on this too).
async function getCollegeId(user, req) {
  const db = getDB();
  if (req && req.isSuperAdmin) {
    const requested = req.query.collegeId || (req.body && req.body.collegeId);
    if (requested) return oid(requested);
  }
  if (user.collegeId) return oid(user.collegeId);
  if (user.college) {
    const college = await db.collection('colleges').findOne({ name: user.college });
    if (college) return college._id;
  }
  return null;
}

// Phase 9.1 — the old mask showed the secret's last 4 chars, a brute-force
// fingerprint that gave away 10 of ~16 unknown chars. Keys are public by
// design; show only the rzp_test_/rzp_live_ kind prefix.
function maskKey(key) {
  if (!key || key.length < 8) return '****';
  return key.slice(0, 8) + '****';
}

router.get('/payment-config', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await getCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'College not found.', 404);

    const config = await db.collection('payment_configs').findOne({ collegeId });
    if (!config) {
      return res.json({
        configured: false,
        mode: 'test',
        keyId: '',
        status: 'inactive',
      });
    }

    res.json({
      configured: true,
      configId: String(config._id),
      mode: config.mode || 'test',
      keyId: config.keyId,
      keySecretMasked: maskKey(decrypt(config.keySecret)),
      webhookConfigured: !!config.webhookSecret,
      status: config.status || 'inactive',
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
    });
  } catch (e) {
    sendError(res, e);
  }
});

router.post('/payment-config', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await getCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'College not found.', 404);

    const { keyId, keySecret, mode, webhookSecret } = req.body;
    // Phase 9.1 — the secret is required only when creating a config; the
    // settings UI promises "leave blank to keep the existing secret" (the
    // old handler demanded it, making that promise unreachable).
    const existing = await db.collection('payment_configs').findOne({ collegeId });
    if (!keyId) {
      return sendError(res, 'Razorpay Key ID is required.');
    }
    if (!keySecret && !existing) {
      return sendError(res, 'Razorpay Key Secret is required.');
    }

    if (!keyId.startsWith('rzp_')) {
      return sendError(res, 'Invalid Razorpay Key ID format.');
    }

    const now = nowIso();
    const encryptedSecret = keySecret ? encrypt(keySecret) : existing.keySecret;

    let configId;
    if (existing) {
      configId = existing._id;
      await db.collection('payment_configs').updateOne(
        { _id: existing._id },
        {
          $set: {
            keyId,
            keySecret: encryptedSecret,
            mode: mode || existing.mode || 'test',
            webhookSecret: webhookSecret ? encrypt(webhookSecret) : existing.webhookSecret,
            status: 'active',
            updatedAt: now,
          },
        }
      );
    } else {
      const inserted = await db.collection('payment_configs').insertOne({
        collegeId,
        provider: 'razorpay',
        mode: mode || 'test',
        keyId,
        keySecret: encryptedSecret,
        webhookSecret: webhookSecret ? encrypt(webhookSecret) : null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      configId = inserted.insertedId;
    }

    // Phase 9.1 — credential changes are audit-logged (SEC-020 scope was
    // extended to the payment-config surface). details never carry secret
    // material — the public keyId kind prefix only.
    const logged = await securityAuditOr500(db, req, {
      action: 'payment_config.save',
      targetType: 'payment_config',
      targetId: String(configId),
      collegeId,
      details: { keyIdPrefix: keyId.slice(0, 8), mode: mode || (existing && existing.mode) || 'test', secretRotated: !!keySecret, updated: !!existing },
    }, res);
    if (!logged) return;

    res.json({ ok: true, message: 'Payment configuration saved successfully.' });
  } catch (e) {
    sendError(res, e);
  }
});

router.post('/payment-config/verify', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await getCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'College not found.', 404);

    const config = await db.collection('payment_configs').findOne({ collegeId });
    if (!config) return sendError(res, 'No payment configuration found. Please save your Razorpay keys first.');

    const result = await testCollegePaymentConfig(config);

    if (result.ok) {
      await db.collection('payment_configs').updateOne(
        { _id: config._id },
        { $set: { status: 'active', lastVerifiedAt: nowIso(), updatedAt: nowIso() } }
      );
      await securityAuditOr500(db, req, {
        action: 'payment_config.verify',
        targetType: 'payment_config',
        targetId: String(config._id),
        collegeId,
        details: { result: 'success', mode: config.mode || 'test' },
      }, res);
      res.json({ ok: true, message: 'Razorpay connection successful.', mode: config.mode });
    } else {
      await db.collection('payment_configs').updateOne(
        { _id: config._id },
        { $set: { status: 'error', lastVerifiedAt: nowIso(), updatedAt: nowIso() } }
      );
      await securityAuditOr500(db, req, {
        action: 'payment_config.verify',
        targetType: 'payment_config',
        targetId: String(config._id),
        collegeId,
        details: { result: 'failure', mode: config.mode || 'test', gatewayStatus: result.gatewayStatus },
      }, res);
      sendError(res, `Razorpay API error: ${result.body?.error?.description || result.gatewayStatus}`);
    }
  } catch (e) {
    sendError(res, e);
  }
});

router.delete('/payment-config', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await getCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'College not found.', 404);

    const existing = await db.collection('payment_configs').findOne({ collegeId });
    await db.collection('payment_configs').deleteOne({ collegeId });
    const logged = await securityAuditOr500(db, req, {
      action: 'payment_config.delete',
      targetType: 'payment_config',
      targetId: existing ? String(existing._id) : null,
      collegeId,
      details: { existed: !!existing },
    }, res);
    if (!logged) return;
    res.json({ ok: true, message: 'Payment configuration removed.' });
  } catch (e) {
    sendError(res, e);
  }
});

// Phase 9.2 — non-destructive enable/disable. Deleting the config (above)
// is destructive and disables collection as a side effect; an admin who
// only wants to pause collection during a bank/Razorpay incident can now
// flip `status` without re-entering keys. Own college only.
router.post('/payment-config/toggle', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await getCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'College not found.', 404);

    const config = await db.collection('payment_configs').findOne({ collegeId });
    if (!config) return sendError(res, 'No payment configuration found.', 404);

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
      collegeId,
      details: { from: config.status || 'inactive', to: nextStatus },
    }, res);
    if (!logged) return;

    res.json({ ok: true, status: nextStatus });
  } catch (e) {
    sendError(res, e);
  }
});

async function getCollegePaymentConfig(collegeId) {
  const db = getDB();
  const config = await db.collection('payment_configs').findOne({ collegeId });
  if (!config || config.status !== 'active') return null;
  return {
    keyId: config.keyId,
    keySecret: decrypt(config.keySecret),
    webhookSecret: config.webhookSecret ? decrypt(config.webhookSecret) : null,
    mode: config.mode,
  };
}

// Phase 9.2 — the live test connection (GET /v1/payments with the college's
// keys) shared by the college-admin verify route and the super-admin
// verify endpoint, so both report identical results.
async function testCollegePaymentConfig(config) {
  const auth = Buffer.from(`${config.keyId}:${decrypt(config.keySecret)}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/payments', {

    headers: { Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(15000),
  });
  let body = null;
  if (!response.ok) {
    body = await response.json().catch(() => null);
  }
  return { ok: response.ok, gatewayStatus: response.status, body };
}

module.exports = { router, getCollegePaymentConfig, getCollegeId, maskKey, testCollegePaymentConfig };
