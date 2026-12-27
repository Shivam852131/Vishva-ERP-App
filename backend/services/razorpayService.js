const crypto = require('crypto');
const PaymentConfig = require('../models/PaymentConfig');
const PlatformSetting = require('../models/PlatformSetting');
const { decrypt } = require('../utils/encryption');

let platformRazorpay;
const platformDbClients = new Map();
const collegeRazorpayClients = new Map();

function getPlatformRazorpayConfig() {
  const keyId = process.env.PLATFORM_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    const error = new Error('Platform Razorpay payment gateway is not configured');
    error.statusCode = 503;
    throw error;
  }

  return { keyId, keySecret };
}

function maskSecretValue(value = '') {
  const s = String(value || '');
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 6)}${'*'.repeat(Math.min(Math.max(s.length - 10, 4), 12))}${s.slice(-4)}`;
}

async function resolvePlatformRazorpayConfig(options = {}) {
  const allowEnvFallback = options.allowEnvFallback !== undefined ? Boolean(options.allowEnvFallback) : true;
  const setting = await PlatformSetting.findOne({ key: 'platform' })
    .select('subscriptionGateway general')
    .lean()
    .catch(() => null);

  const gw = setting?.subscriptionGateway;
  if (gw && gw.keyId && gw.keySecret) {
    if (gw.enabled === false) {
      const error = new Error('Subscription payment gateway is currently paused by Super Admin.');
      error.statusCode = 503;
      error.code = 'OWNER_GATEWAY_PAUSED';
      throw error;
    }
    const keySecret = decrypt(gw.keySecret);
    const webhookSecret = gw.webhookSecret ? decrypt(gw.webhookSecret) : '';
    return {
      keyId: String(gw.keyId).trim(),
      keySecret,
      webhookSecret,
      mode: gw.mode || (String(gw.keyId).startsWith('rzp_live_') ? 'live' : 'test'),
      enabled: true,
      accountLabel: gw.accountLabel || setting?.general?.platformName || 'Vishva ERP Owner Account',
      ownerName: gw.ownerName || 'Platform Owner',
      ownerEmail: gw.ownerEmail || setting?.general?.supportEmail || '',
      lastVerifiedAt: gw.lastVerifiedAt || null,
      updatedAt: gw.updatedAt || null,
      updatedByEmail: gw.updatedByEmail || '',
      source: 'superadmin_db',
    };
  }

  if (allowEnvFallback) {
    const envKeyId = process.env.PLATFORM_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID;
    const envKeySecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET;
    if (envKeyId && envKeySecret) {
      return {
        keyId: String(envKeyId).trim(),
        keySecret: String(envKeySecret).trim(),
        webhookSecret: process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || '',
        mode: String(envKeyId).startsWith('rzp_live_') ? 'live' : 'test',
        enabled: true,
        accountLabel: setting?.subscriptionGateway?.accountLabel || 'Vishva ERP Owner Account',
        ownerName: setting?.subscriptionGateway?.ownerName || 'Platform Owner',
        ownerEmail: setting?.general?.supportEmail || '',
        lastVerifiedAt: null,
        updatedAt: null,
        updatedByEmail: '',
        source: 'env',
      };
    }
  }

  const error = new Error('Owner Razorpay account is not configured for subscriptions. Super Admin must add Razorpay keys first.');
  error.statusCode = 503;
  error.code = 'OWNER_GATEWAY_NOT_CONFIGURED';
  throw error;
}

async function getSafePlatformGatewayStatus() {
  const setting = await PlatformSetting.findOne({ key: 'platform' })
    .select('subscriptionGateway general')
    .lean()
    .catch(() => null);
  const gw = setting?.subscriptionGateway;

  if (gw && gw.keyId && gw.keySecret) {
    let keySecretMasked = '****';
    try {
      keySecretMasked = maskSecretValue(decrypt(gw.keySecret));
    } catch {
      keySecretMasked = '********';
    }
    return {
      configured: true,
      enabled: gw.enabled !== false,
      status: gw.enabled === false ? 'paused' : 'active',
      mode: gw.mode || (String(gw.keyId).startsWith('rzp_live_') ? 'live' : 'test'),
      keyId: gw.keyId,
      keySecretMasked,
      webhookConfigured: Boolean(gw.webhookSecret),
      accountLabel: gw.accountLabel || 'Vishva ERP Owner Account',
      ownerName: gw.ownerName || 'Platform Owner',
      ownerEmail: gw.ownerEmail || setting?.general?.supportEmail || '',
      lastVerifiedAt: gw.lastVerifiedAt || null,
      updatedAt: gw.updatedAt || null,
      updatedByEmail: gw.updatedByEmail || '',
      source: 'superadmin_db',
    };
  }

  const envKeyId = process.env.PLATFORM_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID;
  const envKeySecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET;
  if (envKeyId && envKeySecret) {
    return {
      configured: true,
      enabled: true,
      status: 'active',
      mode: String(envKeyId).startsWith('rzp_live_') ? 'live' : 'test',
      keyId: envKeyId,
      keySecretMasked: maskSecretValue(envKeySecret),
      webhookConfigured: Boolean(process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET),
      accountLabel: gw?.accountLabel || 'Platform Owner (Environment)',
      ownerName: gw?.ownerName || 'Platform Owner',
      ownerEmail: gw?.ownerEmail || setting?.general?.supportEmail || '',
      lastVerifiedAt: null,
      updatedAt: null,
      updatedByEmail: '',
      source: 'env',
    };
  }

  return {
    configured: false,
    enabled: false,
    status: 'not_configured',
    mode: 'test',
    keyId: '',
    keySecretMasked: '',
    webhookConfigured: false,
    accountLabel: gw?.accountLabel || 'Vishva ERP Owner Account',
    ownerName: gw?.ownerName || 'Platform Owner',
    ownerEmail: gw?.ownerEmail || setting?.general?.supportEmail || '',
    lastVerifiedAt: null,
    updatedAt: null,
    updatedByEmail: '',
    source: 'none',
  };
}

const MAX_RZP_CACHE = 200;

function hashedCacheKey(keyId, keySecret) {
  return crypto.createHash('sha256').update(`${keyId}:${keySecret}`).digest('hex');
}

function setBoundedCache(map, key, value) {
  if (map.size >= MAX_RZP_CACHE) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

async function getPlatformRazorpayClient() {
  const config = await resolvePlatformRazorpayConfig();
  const cacheKey = hashedCacheKey(config.keyId, config.keySecret);
  if (platformDbClients.has(cacheKey)) {
    return { client: platformDbClients.get(cacheKey), config };
  }
  const Razorpay = require('razorpay');
  const client = new Razorpay({ key_id: config.keyId, key_secret: config.keySecret });
  setBoundedCache(platformDbClients, cacheKey, client);
  return { client, config };
}

async function verifyPlatformRazorpaySignature(orderId, paymentId, signature) {
  const config = await resolvePlatformRazorpayConfig();
  return verifyRazorpaySignature(orderId, paymentId, signature, config.keySecret);
}

async function verifyPlatformWebhookSignature(rawBody, signature) {
  let secret = '';
  try {
    const setting = await PlatformSetting.findOne({ key: 'platform' })
      .select('subscriptionGateway.webhookSecret')
      .lean();
    if (setting?.subscriptionGateway?.webhookSecret) {
      secret = decrypt(setting.subscriptionGateway.webhookSecret);
    }
  } catch {
    // Fallback cleanly to env secret if DB lookup fails
  }
  if (!secret) {
    secret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || '';
  }
  if (!secret) return false;
  return verifyRazorpayWebhookSignature(rawBody, signature, secret);
}

function getRazorpayConfig() {
  return getPlatformRazorpayConfig();
}

function getRazorpayKeyId() {
  return getPlatformRazorpayConfig().keyId;
}

function getRazorpay() {
  if (!platformRazorpay) {
    const Razorpay = require('razorpay');
    const { keyId, keySecret } = getPlatformRazorpayConfig();
    platformRazorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  }
  return platformRazorpay;
}

async function hasActiveCollegePaymentConfig(collegeId) {
  if (!collegeId) return false;
  const config = await PaymentConfig.findOne({ collegeId, status: 'active' }).select('keyId').lean();
  return Boolean(config && config.keyId);
}

async function getCollegeRazorpayConfig(collegeId, options = {}) {
  const allowPlatformFallback = options.allowPlatformFallback !== undefined
    ? Boolean(options.allowPlatformFallback)
    : process.env.ALLOW_PLATFORM_FEE_FALLBACK === 'true';

  if (!collegeId) {
    if (!allowPlatformFallback) {
      const err = new Error('College payment gateway not configured. Contact your administrator.');
      err.statusCode = 400;
      throw err;
    }
    return { ...getPlatformRazorpayConfig(), isCollegeSpecific: false };
  }

  const config = await PaymentConfig.findOne({ collegeId, status: 'active' });
  if (config) {
    const secrets = config.getDecryptedSecrets();
    if (secrets.keyId && secrets.keySecret) {
      return {
        keyId: secrets.keyId,
        keySecret: secrets.keySecret,
        webhookSecret: secrets.webhookSecret,
        mode: config.mode || 'test',
        status: config.status || 'active',
        isCollegeSpecific: true,
      };
    }
  }

  if (!allowPlatformFallback) {
    const err = new Error('Payment gateway not configured for your college. Contact your administrator.');
    err.statusCode = 400;
    throw err;
  }

  console.warn(`[Razorpay] WARNING: Falling back to platform Razorpay credentials for college ${collegeId} (ALLOW_PLATFORM_FEE_FALLBACK=true).`);
  return { ...getPlatformRazorpayConfig(), isCollegeSpecific: false };
}

async function getCollegeRazorpayKeyId(collegeId) {
  const config = await getCollegeRazorpayConfig(collegeId);
  return config.keyId;
}

async function getCollegeRazorpay(collegeId) {
  const config = await getCollegeRazorpayConfig(collegeId);
  const cacheKey = hashedCacheKey(config.keyId, config.keySecret);

  if (collegeRazorpayClients.has(cacheKey)) {
    return collegeRazorpayClients.get(cacheKey);
  }

  const Razorpay = require('razorpay');
  const client = new Razorpay({ key_id: config.keyId, key_secret: config.keySecret });
  setBoundedCache(collegeRazorpayClients, cacheKey, client);
  return client;
}

function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
  const keySecret = secret || getPlatformRazorpayConfig().keySecret;
  if (!orderId || !paymentId || !signature || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expected = Buffer.from(expectedSignature, 'hex');
  const actual = Buffer.from(signature, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function verifyCollegeRazorpaySignature(orderId, paymentId, signature, collegeId) {
  const config = await getCollegeRazorpayConfig(collegeId);
  return verifyRazorpaySignature(orderId, paymentId, signature, config.keySecret);
}

function getRazorpayWebhookSecret() {
  const secret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    const error = new Error('Razorpay webhook secret is not configured');
    error.statusCode = 503;
    throw error;
  }
  return secret;
}

function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
  const webhookSecret = secret || getRazorpayWebhookSecret();
  if (!rawBody || !signature || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const expected = Buffer.from(expectedSignature, 'hex');
  const actual = Buffer.from(signature, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function verifyCollegeWebhookSignature(rawBody, signature, collegeId) {
  if (!collegeId) return false;
  const config = await PaymentConfig.findOne({ collegeId });
  if (!config) return false;
  const secrets = config.getDecryptedSecrets();
  const secret = secrets.webhookSecret || '';
  if (!secret) return false;
  return verifyRazorpayWebhookSignature(rawBody, signature, secret);
}

async function fetchRazorpayOrder(orderId, collegeId = null, usePlatformGateway = false) {
  if (!orderId) return null;
  if (usePlatformGateway || !collegeId) {
    const { client } = await getPlatformRazorpayClient();
    return client.orders.fetch(orderId);
  }
  const client = await getCollegeRazorpay(collegeId);
  return client.orders.fetch(orderId);
}

async function fetchRazorpayPayment(paymentId, collegeId = null, usePlatformGateway = false) {
  if (!paymentId) return null;
  if (usePlatformGateway || !collegeId) {
    const { client } = await getPlatformRazorpayClient();
    return client.payments.fetch(paymentId);
  }
  const client = await getCollegeRazorpay(collegeId);
  return client.payments.fetch(paymentId);
}

async function captureRazorpayPayment(paymentId, amountInPaise, currency = 'INR', collegeId = null, usePlatformGateway = false) {
  if (!paymentId) return null;
  if (usePlatformGateway || !collegeId) {
    const { client } = await getPlatformRazorpayClient();
    return client.payments.capture(paymentId, amountInPaise, currency);
  }
  const client = await getCollegeRazorpay(collegeId);
  return client.payments.capture(paymentId, amountInPaise, currency);
}

function toLocalPaymentStatus(status) {
  if (status === 'captured') return 'captured';
  if (status === 'failed') return 'failed';
  if (status === 'refunded') return 'refunded';
  return 'created';
}

async function confirmRazorpayPayment(options) {
  const {
    orderId,
    paymentId,
    expectedAmount,
    currency = 'INR',
    collegeId = null,
    usePlatformGateway = false,
  } = options || {};

  const [order, fetchedPayment] = await Promise.all([
    fetchRazorpayOrder(orderId, collegeId, usePlatformGateway),
    fetchRazorpayPayment(paymentId, collegeId, usePlatformGateway),
  ]);

  if (!fetchedPayment) {
    const error = new Error('Unable to fetch Razorpay payment');
    error.statusCode = 502;
    throw error;
  }

  if (orderId && fetchedPayment.order_id && fetchedPayment.order_id !== orderId) {
    const error = new Error('Razorpay payment does not match the order');
    error.statusCode = 400;
    throw error;
  }

  const expectedAmountInPaise = Math.round(Number(expectedAmount || 0) * 100);
  if (expectedAmountInPaise > 0) {
    if (order && Number(order.amount || 0) !== expectedAmountInPaise) {
      const error = new Error('Razorpay order amount does not match the expected amount');
      error.statusCode = 400;
      throw error;
    }

    if (Number(fetchedPayment.amount || 0) !== expectedAmountInPaise) {
      const error = new Error('Razorpay payment amount does not match the expected amount');
      error.statusCode = 400;
      throw error;
    }
  }

  let payment = fetchedPayment;
  if (payment.status === 'authorized') {
    payment = await captureRazorpayPayment(
      paymentId,
      expectedAmountInPaise || Number(payment.amount || 0),
      currency,
      collegeId,
      usePlatformGateway,
    );
  }

  return {
    order,
    payment,
    localStatus: toLocalPaymentStatus(payment.status),
  };
}

module.exports = {
  captureRazorpayPayment,
  confirmRazorpayPayment,
  fetchRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpay,
  getPlatformRazorpayConfig,
  resolvePlatformRazorpayConfig,
  getSafePlatformGatewayStatus,
  getPlatformRazorpayClient,
  verifyPlatformRazorpaySignature,
  verifyPlatformWebhookSignature,
  getRazorpayKeyId,
  getCollegeRazorpay,
  getCollegeRazorpayKeyId,
  getCollegeRazorpayConfig,
  hasActiveCollegePaymentConfig,
  toLocalPaymentStatus,
  verifyRazorpaySignature,
  verifyCollegeRazorpaySignature,
  verifyRazorpayWebhookSignature,
  verifyCollegeWebhookSignature,
};