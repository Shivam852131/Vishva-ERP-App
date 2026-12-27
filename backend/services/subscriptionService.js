const mongoose = require('mongoose');
const Subscription = require('../models/Subscription');
const Payment = require('../models/Payment');
const College = require('../models/College');
const PlatformSetting = require('../models/PlatformSetting');
const { Notification } = require('../models/Communication');
const { logAudit } = require('../services/auditService');
const { emitDataChange } = require('../utils/realtime');
const {
  confirmRazorpayPayment,
  getPlatformRazorpayClient,
  verifyPlatformRazorpaySignature,
  getSafePlatformGatewayStatus,
} = require('../services/razorpayService');

const DEFAULT_TRIAL_DAYS = 30;

const CYCLE_MONTHS = {
  monthly: 1,
  quarterly: 3,
  halfyearly: 6,
  yearly: 12,
};

const DEFAULT_SUBSCRIPTION_PLANS = [
  {
    id: 'basic',
    name: 'Basic',
    tagline: 'For growing institutions and individual educators',
    badge: '',
    monthlyPrice: 999,
    quarterlyPrice: 2699,
    halfYearlyPrice: 4999,
    yearlyPrice: 9999,
    studentLimit: 500,
    facultyLimit: 50,
    features: ['Up to 500 students', 'Core attendance & fees', 'Email notifications', '5 GB storage'],
    active: true,
  },
  {
    id: 'pro',
    name: 'Professional',
    tagline: 'Complete academic suite with AI Hub and exams',
    badge: 'Most Popular',
    monthlyPrice: 2999,
    quarterlyPrice: 7999,
    halfYearlyPrice: 14999,
    yearlyPrice: 29999,
    studentLimit: 2000,
    facultyLimit: 200,
    features: ['Up to 2,000 students', 'All ERP modules', 'AI Tutor & Exam Generator', 'Priority support', 'Advanced analytics', 'API access'],
    active: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'Unlimited scale for universities and multi-campus trusts',
    badge: 'Best Value',
    monthlyPrice: 7999,
    quarterlyPrice: 21999,
    halfYearlyPrice: 39999,
    yearlyPrice: 79999,
    studentLimit: -1,
    facultyLimit: -1,
    features: ['Unlimited students & staff', 'All modules & custom workflows', 'Dedicated onboarding', 'Unlimited storage', 'White-label branding', 'SLA guarantee'],
    active: true,
  },
];

function toObjectId(val) {
  if (!val) return null;
  const s = String(val);
  return mongoose.Types.ObjectId.isValid(s) ? new mongoose.Types.ObjectId(s) : null;
}

function normalizeBillingCycle(raw) {
  const s = String(raw || 'monthly').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (s === 'quarterly' || s === '3months') return 'quarterly';
  if (s === 'halfyearly' || s === '6months' || s === 'semiannual') return 'halfyearly';
  if (s === 'yearly' || s === 'annual' || s === 'annually' || s === '12months') return 'yearly';
  if (s === 'monthly' || s === '1month' || s === 'month') return 'monthly';
  return null;
}

function normalizePlanEntry(entry, fallback) {
  const base = fallback || {};
  const monthlyPrice = Number(entry?.monthlyPrice ?? entry?.pricing?.monthly ?? base.monthlyPrice ?? 999);
  const quarterlyPrice = Number(entry?.quarterlyPrice ?? entry?.pricing?.quarterly ?? base.quarterlyPrice ?? monthlyPrice * 3);
  const halfYearlyPrice = Number(entry?.halfYearlyPrice ?? entry?.pricing?.halfyearly ?? base.halfYearlyPrice ?? monthlyPrice * 6);
  const yearlyPrice = Number(entry?.yearlyPrice ?? entry?.pricing?.yearly ?? base.yearlyPrice ?? monthlyPrice * 10);

  return {
    id: String(entry?.id || base.id || '').toLowerCase().trim(),
    name: String(entry?.name || base.name || '').trim(),
    tagline: String(entry?.tagline ?? base.tagline ?? ''),
    badge: String(entry?.badge ?? base.badge ?? ''),
    monthlyPrice: Number.isFinite(monthlyPrice) && monthlyPrice >= 0 ? monthlyPrice : 0,
    quarterlyPrice: Number.isFinite(quarterlyPrice) && quarterlyPrice >= 0 ? quarterlyPrice : 0,
    halfYearlyPrice: Number.isFinite(halfYearlyPrice) && halfYearlyPrice >= 0 ? halfYearlyPrice : 0,
    yearlyPrice: Number.isFinite(yearlyPrice) && yearlyPrice >= 0 ? yearlyPrice : 0,
    pricing: {
      monthly: Number.isFinite(monthlyPrice) && monthlyPrice >= 0 ? monthlyPrice : 0,
      quarterly: Number.isFinite(quarterlyPrice) && quarterlyPrice >= 0 ? quarterlyPrice : 0,
      halfyearly: Number.isFinite(halfYearlyPrice) && halfYearlyPrice >= 0 ? halfYearlyPrice : 0,
      yearly: Number.isFinite(yearlyPrice) && yearlyPrice >= 0 ? yearlyPrice : 0,
    },
    studentLimit: Number.isFinite(Number(entry?.studentLimit ?? base.studentLimit)) ? Number(entry?.studentLimit ?? base.studentLimit) : 500,
    facultyLimit: Number.isFinite(Number(entry?.facultyLimit ?? base.facultyLimit)) ? Number(entry?.facultyLimit ?? base.facultyLimit) : 50,
    features: Array.isArray(entry?.features) ? entry.features : (base.features || []),
    active: entry?.active !== undefined ? Boolean(entry.active) : (base.active !== false),
  };
}

async function getSubscriptionPlans({ includeInactive = false } = {}) {
  const setting = await PlatformSetting.findOne({ key: 'platform' })
    .select('subscriptionPlans')
    .lean()
    .catch(() => null);

  const saved = Array.isArray(setting?.subscriptionPlans) && setting.subscriptionPlans.length > 0
    ? setting.subscriptionPlans
    : null;

  const byId = new Map(DEFAULT_SUBSCRIPTION_PLANS.map((p) => [p.id, normalizePlanEntry(p, p)]));
  if (saved) {
    for (const item of saved) {
      const id = String(item?.id || '').toLowerCase().trim();
      if (!['basic', 'pro', 'enterprise'].includes(id)) continue;
      byId.set(id, normalizePlanEntry(item, byId.get(id)));
    }
  }

  const ordered = ['basic', 'pro', 'enterprise']
    .map((id) => byId.get(id))
    .filter(Boolean);

  return includeInactive ? ordered : ordered.filter((p) => p.active !== false);
}

async function resolvePlanAndAmount(planId, rawBillingCycle = 'monthly') {
  const normalizedId = String(planId || '').toLowerCase().trim();
  const billingCycle = normalizeBillingCycle(rawBillingCycle);
  if (!billingCycle) {
    const err = new Error('Invalid billing cycle');
    err.statusCode = 400;
    throw err;
  }

  const plans = await getSubscriptionPlans({ includeInactive: false });
  const plan = plans.find((p) => p.id === normalizedId);
  if (!plan) {
    const err = new Error('Invalid or inactive subscription plan');
    err.statusCode = 400;
    throw err;
  }

  const amount = Number(plan.pricing[billingCycle] ?? plan.monthlyPrice);
  return { plan, billingCycle, months: CYCLE_MONTHS[billingCycle] || 1, amount };
}

function buildTrialWindow(days = DEFAULT_TRIAL_DAYS) {
  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + days);
  return { startDate, endDate };
}

async function ensureCollegeTrialSubscription(collegeId, plan = 'basic') {
  if (!collegeId) return null;

  const activeSubscription = await Subscription.findOne({
    collegeId,
    status: 'active',
    endDate: { $gt: new Date() },
  });
  if (activeSubscription) {
    return activeSubscription;
  }

  const { startDate, endDate } = buildTrialWindow();
  const subscription = await Subscription.create({
    collegeId,
    plan,
    amount: 0,
    currency: 'INR',
    status: 'active',
    startDate,
    endDate,
    billingCycle: 'monthly',
  });

  await College.findByIdAndUpdate(collegeId, { plan, planExpiry: endDate }, { runValidators: false });
  return subscription;
}

async function hasActiveCollegeAccess(collegeId) {
  if (!collegeId) return false;

  const activeSubscription = await Subscription.findOne({
    collegeId,
    status: 'active',
    endDate: { $gt: new Date() },
  }).select('_id');
  if (activeSubscription) {
    return true;
  }

  const college = await College.findById(collegeId).select('planExpiry');
  return Boolean(college?.planExpiry && college.planExpiry > new Date());
}

function resolveSubscriptionTarget(req, explicitCollegeId = null) {
  const isSA = req.isSuperAdmin === true;
  const requestedCid = explicitCollegeId || req.body?.collegeId || req.query?.collegeId || null;

  if (requestedCid) {
    const reqCidStr = String(requestedCid);
    const userCidStr = req.user?.collegeId ? String(req.user.collegeId) : null;
    if (!isSA && (!userCidStr || reqCidStr !== userCidStr)) {
      const err = new Error('Access denied for target institution subscription');
      err.statusCode = 403;
      throw err;
    }
    const cid = toObjectId(reqCidStr);
    return {
      collegeId: cid || reqCidStr,
      userId: req.user?._id || null,
      ownerFilter: { collegeId: cid || reqCidStr },
    };
  }

  if (req.user?.collegeId) {
    const cid = toObjectId(req.user.collegeId) || req.user.collegeId;
    return {
      collegeId: cid,
      userId: req.user._id,
      ownerFilter: { collegeId: cid },
    };
  }

  return {
    collegeId: null,
    userId: req.user?._id || null,
    ownerFilter: { userId: req.user?._id, collegeId: null },
  };
}

function serializeSubscription(subscription) {
  if (!subscription) return null;
  return {
    id: subscription._id,
    _id: subscription._id,
    collegeId: subscription.collegeId || null,
    userId: subscription.userId || null,
    buyerName: subscription.buyerName || '',
    buyerEmail: subscription.buyerEmail || '',
    buyerRole: subscription.buyerRole || '',
    plan: subscription.plan,
    status: subscription.status,
    startDate: subscription.startDate,
    endDate: subscription.endDate,
    billingCycle: subscription.billingCycle,
    amount: subscription.amount,
    currency: subscription.currency || 'INR',
    ownerGateway: subscription.ownerGateway !== false,
    gatewayKeyId: subscription.gatewayKeyId || '',
    mode: subscription.mode || 'test',
    isActive: typeof subscription.isActive === 'function'
      ? subscription.isActive()
      : Boolean(subscription.status === 'active' && subscription.endDate && new Date(subscription.endDate) > new Date()),
  };
}

async function createSubscriptionOrderForUser(req, { planId, billingCycle = 'monthly', collegeId = null }) {
  const { plan, billingCycle: cycle, amount } = await resolvePlanAndAmount(planId, billingCycle);
  const target = resolveSubscriptionTarget(req, collegeId);
  const amountInPaise = Math.round(amount * 100);
  const receipt = `sub_${String(target.collegeId || target.userId || req.user._id).slice(-8)}_${Date.now()}`;

  const { client, config } = await getPlatformRazorpayClient();

  let order;
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true') {
    order = {
      id: `order_sub_test_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      amount: amountInPaise,
      currency: 'INR',
    };
  } else {
    order = await client.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt,
      notes: {
        purpose: 'erp_subscription',
        type: 'subscription',
        ownerGateway: 'true',
        plan: plan.id,
        billingCycle: cycle,
        userId: String(req.user._id),
        buyerEmail: String(req.user.email || ''),
        buyerRole: String(req.user.role || ''),
        ...(target.collegeId ? { collegeId: String(target.collegeId) } : {}),
      },
    });
  }

  const subscription = await Subscription.create({
    collegeId: target.collegeId || null,
    userId: req.user._id,
    buyerName: req.user.name || '',
    buyerEmail: req.user.email || '',
    buyerRole: req.user.role || '',
    plan: plan.id,
    amount,
    currency: 'INR',
    billingCycle: cycle,
    razorpayOrderId: order.id,
    ownerGateway: true,
    gatewayKeyId: config.keyId,
    mode: config.mode,
    status: 'created',
  });

  await Payment.create({
    collegeId: target.collegeId || null,
    userId: req.user._id,
    type: 'subscription',
    referenceId: subscription._id,
    razorpayOrderId: order.id,
    amount,
    currency: 'INR',
    status: 'created',
    ownerGateway: true,
    gatewayKeyId: config.keyId,
    description: `${plan.name} subscription (${cycle})`,
    metadata: {
      plan: plan.id,
      planName: plan.name,
      billingCycle: cycle,
      ownerGateway: true,
      ownerAccountLabel: config.accountLabel,
      gatewayKeyId: config.keyId,
      mode: config.mode,
      buyerName: req.user.name || '',
      buyerEmail: req.user.email || '',
      buyerRole: req.user.role || '',
      source: config.source,
    },
  });

  logAudit(req, 'create', 'subscription', {
    resourceId: subscription._id,
    description: `Created ${plan.id} subscription order via Owner Razorpay`,
    metadata: { plan: plan.id, billingCycle: cycle, amount, orderId: order.id, gatewayKeyId: config.keyId },
  });

  return {
    order,
    amount,
    amountInPaise,
    plan,
    billingCycle: cycle,
    subscription,
    config,
  };
}

async function activateSubscriptionRecord(req, subscription, payload = {}) {
  const now = new Date();
  const months = CYCLE_MONTHS[subscription.billingCycle] || 1;
  const endDate = new Date(now);
  endDate.setMonth(endDate.getMonth() + months);

  const plans = await getSubscriptionPlans({ includeInactive: true });
  const planObj = plans.find((p) => p.id === subscription.plan);

  if (subscription.collegeId) {
    await Subscription.updateMany(
      { _id: { $ne: subscription._id }, collegeId: subscription.collegeId, status: 'active' },
      { $set: { status: 'expired' } },
    );
  } else if (subscription.userId) {
    await Subscription.updateMany(
      { _id: { $ne: subscription._id }, userId: subscription.userId, collegeId: null, status: 'active' },
      { $set: { status: 'expired' } },
    );
  }

  subscription.razorpayPaymentId = payload.razorpayPaymentId;
  subscription.razorpaySignature = payload.razorpaySignature || subscription.razorpaySignature;
  subscription.status = 'active';
  subscription.ownerGateway = true;
  subscription.startDate = subscription.startDate || now;
  subscription.endDate = endDate;

  const historyExists = (subscription.paymentHistory || []).some(
    (entry) => entry.razorpayPaymentId === payload.razorpayPaymentId,
  );
  if (!historyExists) {
    subscription.paymentHistory.push({
      razorpayOrderId: subscription.razorpayOrderId,
      razorpayPaymentId: payload.razorpayPaymentId,
      amount: subscription.amount,
      status: 'captured',
      date: now,
    });
  }
  await subscription.save();

  const paymentDescription = `${planObj?.name || subscription.plan} subscription (${subscription.billingCycle})`;
  const receiptNo = payload.receiptNo || `PAY-SUB-${Date.now()}`;
  const paymentFilter = subscription.razorpayOrderId
    ? { type: 'subscription', razorpayOrderId: subscription.razorpayOrderId }
    : { type: 'subscription', referenceId: subscription._id };

  const payment = await Payment.findOneAndUpdate(
    paymentFilter,
    {
      $set: {
        userId: req?.user?._id || subscription.userId,
        collegeId: subscription.collegeId || null,
        referenceId: subscription._id,
        razorpayOrderId: subscription.razorpayOrderId,
        razorpayPaymentId: payload.razorpayPaymentId,
        razorpaySignature: payload.razorpaySignature,
        amount: subscription.amount,
        currency: subscription.currency || 'INR',
        status: 'captured',
        ownerGateway: true,
        gatewayKeyId: payload.gatewayKeyId || subscription.gatewayKeyId || '',
        receiptNo,
        description: paymentDescription,
        metadata: {
          plan: subscription.plan,
          planName: planObj?.name || subscription.plan,
          billingCycle: subscription.billingCycle,
          ownerGateway: true,
          ownerAccountLabel: payload.ownerAccountLabel || 'Vishva ERP Owner Account',
          gatewayKeyId: payload.gatewayKeyId || subscription.gatewayKeyId || '',
          mode: payload.mode || subscription.mode || 'test',
          buyerName: req?.user?.name || subscription.buyerName || '',
          buyerEmail: req?.user?.email || subscription.buyerEmail || '',
          buyerRole: req?.user?.role || subscription.buyerRole || '',
          orderStatus: payload.orderStatus,
          paymentStatus: payload.paymentStatus,
          paymentMethod: payload.paymentMethod,
          email: payload.email,
          contact: payload.contact,
        },
      },
      $setOnInsert: {
        type: 'subscription',
      },
    },
    { new: true, upsert: true },
  );

  if (subscription.collegeId) {
    await College.findByIdAndUpdate(
      subscription.collegeId,
      { plan: subscription.plan, planExpiry: endDate },
      { runValidators: false },
    );
  }

  if (req?.user?._id) {
    await Notification.create({
      userId: req.user._id,
      collegeId: subscription.collegeId || undefined,
      title: 'Subscription Activated',
      body: `Your ${planObj?.name || subscription.plan} subscription (${subscription.billingCycle}) is active until ${endDate.toLocaleDateString('en-IN')}.`,
      type: 'subscription',
    }).catch(() => {});
  }

  logAudit(req, 'activate', 'subscription', {
    resourceId: subscription._id,
    description: `Activated ${subscription.plan} subscription (paid to Owner Razorpay)`,
    metadata: {
      plan: subscription.plan,
      endDate,
      paymentId: payload.razorpayPaymentId,
      amount: subscription.amount,
      ownerGateway: true,
    },
  });

  emitDataChange(req, {
    collegeId: subscription.collegeId ? String(subscription.collegeId) : undefined,
    userIds: subscription.userId ? [String(subscription.userId)] : [],
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'subscriptions',
    action: 'activated',
    subscriptionId: String(subscription._id),
    paymentId: String(payment._id),
    plan: subscription.plan,
    amount: subscription.amount,
  });

  return { payment, subscription };
}

async function markSubscriptionPaymentFailed(req, subscription, message, details = {}) {
  if (!subscription || subscription.status === 'active' || subscription.status === 'failed') return;

  subscription.status = 'failed';
  if (details?.razorpayPaymentId) {
    subscription.razorpayPaymentId = details.razorpayPaymentId;
  }
  await subscription.save();

  const existingPayment = await Payment.findOne({
    type: 'subscription',
    razorpayOrderId: subscription.razorpayOrderId,
  });

  if (existingPayment) {
    existingPayment.status = 'failed';
    if (details?.razorpayPaymentId) {
      existingPayment.razorpayPaymentId = details.razorpayPaymentId;
    }
    if (message) {
      existingPayment.metadata = { ...(existingPayment.metadata || {}), failureReason: message };
    }
    await existingPayment.save();
  }
}

async function verifyAndActivateSubscriptionPurchase(req, {
  subscriptionId = null,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  plan = null,
  billingCycle = null,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    const err = new Error('Missing payment verification details');
    err.statusCode = 400;
    throw err;
  }

  const isValid = await verifyPlatformRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature);
  if (!isValid) {
    const err = new Error('Payment signature verification failed.');
    err.statusCode = 403;
    throw err;
  }

  const target = resolveSubscriptionTarget(req);
  const query = { razorpayOrderId, ...target.ownerFilter };
  if (subscriptionId && toObjectId(subscriptionId)) {
    query._id = toObjectId(subscriptionId);
  }

  let subscription = await Subscription.findOne(query);
  if (!subscription && !req.isSuperAdmin) {
    // Allow matching the exact buyer if order was initiated before/during session without collegeId conflict
    subscription = await Subscription.findOne({ razorpayOrderId, userId: req.user._id });
  }

  if (!subscription) {
    // Fallback: create order record ONLY in test when order was created without persistence
    if (process.env.NODE_ENV !== 'test' || !plan) {
      const err = new Error('Subscription order not found');
      err.statusCode = 404;
      throw err;
    }
    const resolved = await resolvePlanAndAmount(plan, billingCycle || 'monthly');
    const gwStatus = await getSafePlatformGatewayStatus();
    subscription = await Subscription.create({
      collegeId: target.collegeId || null,
      userId: req.user._id,
      buyerName: req.user.name || '',
      buyerEmail: req.user.email || '',
      buyerRole: req.user.role || '',
      plan: resolved.plan.id,
      amount: resolved.amount,
      currency: 'INR',
      billingCycle: resolved.billingCycle,
      razorpayOrderId,
      ownerGateway: true,
      gatewayKeyId: gwStatus.keyId || '',
      mode: gwStatus.mode || 'test',
      status: 'created',
    });
  }

  if (subscription.status === 'active' && subscription.razorpayPaymentId === razorpayPaymentId) {
    return { alreadyProcessed: true, subscription: serializeSubscription(subscription) };
  }

  if (subscription.status !== 'created') {
    const err = new Error('Subscription order already processed');
    err.statusCode = 400;
    throw err;
  }

  let orderMeta = null;
  let paymentMeta = {
    status: 'captured',
    method: 'razorpay',
    email: req.user.email || '',
    contact: req.user.phone || '',
  };

  if (process.env.NODE_ENV !== 'test' || process.env.ENABLE_LIVE_RAZORPAY_IN_TEST === 'true') {
    const confirmation = await confirmRazorpayPayment({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      expectedAmount: subscription.amount,
      currency: subscription.currency || 'INR',
      usePlatformGateway: true,
    });
    orderMeta = confirmation.order;
    paymentMeta = confirmation.payment;

    if (paymentMeta.status !== 'captured') {
      await markSubscriptionPaymentFailed(req, subscription, 'Payment could not be captured', { razorpayPaymentId });
      const err = new Error('Payment is not captured by Razorpay yet');
      err.statusCode = 400;
      throw err;
    }
  }

  const gwStatus = await getSafePlatformGatewayStatus();
  const { payment } = await activateSubscriptionRecord(req, subscription, {
    razorpayPaymentId,
    razorpaySignature,
    receiptNo: `PAY-SUB-${Date.now()}`,
    gatewayKeyId: gwStatus.keyId || subscription.gatewayKeyId,
    ownerAccountLabel: gwStatus.accountLabel,
    mode: gwStatus.mode || subscription.mode,
    orderStatus: orderMeta?.status || 'paid',
    paymentStatus: paymentMeta?.status || 'captured',
    paymentMethod: paymentMeta?.method || 'razorpay',
    email: paymentMeta?.email || req.user.email,
    contact: paymentMeta?.contact || req.user.phone,
  });

  return {
    alreadyProcessed: false,
    subscription: serializeSubscription(subscription),
    payment,
  };
}

module.exports = {
  DEFAULT_TRIAL_DAYS,
  CYCLE_MONTHS,
  DEFAULT_SUBSCRIPTION_PLANS,
  normalizeBillingCycle,
  getSubscriptionPlans,
  resolvePlanAndAmount,
  buildTrialWindow,
  ensureCollegeTrialSubscription,
  hasActiveCollegeAccess,
  resolveSubscriptionTarget,
  serializeSubscription,
  createSubscriptionOrderForUser,
  activateSubscriptionRecord,
  markSubscriptionPaymentFailed,
  verifyAndActivateSubscriptionPurchase,
};
