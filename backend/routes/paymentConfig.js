const express = require('express');
const PaymentConfig = require('../models/PaymentConfig');
const College = require('../models/College');
const { protect } = require('../middleware/auth');
const { authorize, sameCollege } = require('../middleware/rbac');
const { encrypt, decrypt, isEncrypted } = require('../utils/encryption');
const { logAudit } = require('../services/auditService');

const router = express.Router();

router.use(protect);
router.use(sameCollege);

function maskKey(key) {
  if (!key || key.length < 8) return '****';
  return key.slice(0, 8) + '****';
}

function resolveCollegeId(req) {
  if (req.user.role === 'superadmin' || req.user.role === 'super_admin') {
    return req.query.collegeId || req.body?.collegeId || req.user.collegeId;
  }
  return req.user.collegeId;
}

// @desc    Get College Payment Configuration
// @route   GET /api/payment-config
// @access  Private (CollegeAdmin, SuperAdmin)
router.get('/', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const collegeId = resolveCollegeId(req);
    if (!collegeId) {
      return res.status(400).json({ success: false, message: 'College ID is required' });
    }

    const config = await PaymentConfig.findOne({ collegeId });
    if (!config) {
      return res.json({
        success: true,
        configured: false,
        mode: 'test',
        keyId: '',
        status: 'inactive',
      });
    }

    const secrets = config.getDecryptedSecrets();
    res.json({
      success: true,
      configured: true,
      configId: String(config._id),
      mode: config.mode || 'test',
      keyId: config.keyId,
      keySecretMasked: maskKey(secrets.keySecret),
      webhookConfigured: Boolean(config.webhookSecret),
      status: config.status || 'inactive',
      updatedAt: config.updatedAt,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// @desc    Save or Update College Payment Configuration
// @route   POST /api/payment-config
// @access  Private (CollegeAdmin, SuperAdmin)
router.post('/', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const collegeId = resolveCollegeId(req);
    if (!collegeId) {
      return res.status(400).json({ success: false, message: 'College ID is required' });
    }

    const { keyId, keySecret, webhookSecret, mode = 'test', status = 'active' } = req.body;

    if (!keyId || !String(keyId).startsWith('rzp_')) {
      return res.status(400).json({ success: false, message: 'Valid Razorpay Key ID (rzp_test_... or rzp_live_...) is required' });
    }

    let config = await PaymentConfig.findOne({ collegeId });

    if (!config && !keySecret) {
      return res.status(400).json({ success: false, message: 'Razorpay Key Secret is required for initial configuration' });
    }

    if (config) {
      config.keyId = keyId;
      if (keySecret) config.keySecret = keySecret;
      if (webhookSecret !== undefined) config.webhookSecret = webhookSecret;
      config.mode = mode;
      config.status = status;
    } else {
      config = new PaymentConfig({
        collegeId,
        keyId,
        keySecret,
        webhookSecret: webhookSecret || null,
        mode,
        status,
      });
    }

    await config.save();

    logAudit(req, 'update', 'payment_config', {
      resourceId: config._id,
      description: `Updated Razorpay payment config for college ${collegeId} (mode: ${mode}, status: ${status})`,
      metadata: { keyId: maskKey(keyId), mode, status },
    });

    res.json({
      success: true,
      message: 'Payment configuration saved successfully',
      configId: String(config._id),
      configured: true,
      keyId: config.keyId,
      mode: config.mode,
      status: config.status,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// @desc    Test Razorpay Gateway Credentials
// @route   POST /api/payment-config/test & /api/payment-config/verify
// @access  Private (CollegeAdmin, SuperAdmin)
async function handleVerifyPaymentConfig(req, res) {
  try {
    const collegeId = resolveCollegeId(req);
    const { keyId, keySecret } = req.body || {};

    let testKeyId = keyId;
    let testKeySecret = keySecret;

    if (!testKeyId || !testKeySecret) {
      const config = await PaymentConfig.findOne({ collegeId });
      if (!config) {
        return res.status(400).json({ success: false, message: 'No payment configuration found to test' });
      }
      const secrets = config.getDecryptedSecrets();
      testKeyId = testKeyId || secrets.keyId;
      testKeySecret = testKeySecret || secrets.keySecret;
    }

    const Razorpay = require('razorpay');
    const rzp = new Razorpay({ key_id: testKeyId, key_secret: testKeySecret });
    await rzp.orders.all({ count: 1 });

    res.json({ success: true, ok: true, message: 'Razorpay credentials verified successfully with gateway' });
  } catch (err) {
    res.status(400).json({ success: false, message: `Gateway verification failed: ${err.message || 'Invalid credentials'}` });
  }
}

router.post('/test', authorize('collegeAdmin', 'superadmin'), handleVerifyPaymentConfig);
router.post('/verify', authorize('collegeAdmin', 'superadmin'), handleVerifyPaymentConfig);

router.post('/toggle', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const targetCollegeId = resolveCollegeId(req);
    const config = await PaymentConfig.findOne({ collegeId: targetCollegeId });
    if (!config) return res.status(404).json({ success: false, message: 'No payment configuration found.' });
    const { enabled } = req.body || {};
    if (typeof enabled !== 'boolean') return res.status(400).json({ success: false, message: 'Boolean "enabled" is required.' });
    config.status = enabled ? 'active' : 'inactive';
    await config.save();
    res.json({ success: true, ok: true, status: config.status });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const targetCollegeId = resolveCollegeId(req);
    if (!targetCollegeId) {
      return res.status(400).json({ success: false, message: 'College ID is required' });
    }
    const existing = await PaymentConfig.findOneAndDelete({ collegeId: targetCollegeId });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'No payment configuration found.' });
    }
    logAudit(req, 'delete', 'payment_config', {
      resourceId: existing._id,
      description: `Deleted Razorpay payment config for college ${targetCollegeId}`,
    });
    res.json({ success: true, ok: true, message: 'Payment configuration removed.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;