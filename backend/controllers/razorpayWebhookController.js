const Fee = require('../models/Fee');
const Payment = require('../models/Payment');
const Subscription = require('../models/Subscription');
const College = require('../models/College');
const User = require('../models/User');
const { Notification } = require('../models/Communication');
const {
  FeePayment,
  PaymentReceipt,
  WebhookLog,
  WalletTransaction,
  WalletTopupOrder,
} = require('../models/PaymentUnified');
const { emitDataChange } = require('../utils/realtime');
const {
  verifyPlatformWebhookSignature,
  verifyCollegeWebhookSignature,
} = require('../services/razorpayService');
const { claimPayment, releasePaymentClaim } = require('../services/payment/claimPayment');
const { oid, bothForms, nowIso } = require('../utils/androidHelpers');
const { getSubscriptionPlans } = require('../services/subscriptionService');

const CYCLE_MONTHS = { monthly: 1, quarterly: 3, yearly: 12 };

function parseWebhookBody(req) {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
  if (rawBody.length === 0) return { rawBody, payload: null };
  try {
    const payload = JSON.parse(rawBody.toString('utf8'));
    return { rawBody, payload };
  } catch (err) {
    const parseErr = new Error('Malformed JSON webhook payload');
    parseErr.statusCode = 400;
    throw parseErr;
  }
}

function getPaymentEntity(payload) {
  return payload?.payload?.payment?.entity || null;
}

function getRefundEntity(payload) {
  return payload?.payload?.refund?.entity || null;
}

async function findPaymentRecord(entity) {
  if (!entity) return null;

  return Payment.findOne({
    $or: [
      { razorpayPaymentId: entity.id },
      { razorpayOrderId: entity.order_id },
    ].filter((item) => Object.values(item)[0]),
  });
}

async function findOrCreatePaymentRecord(entity) {
  let payment = await findPaymentRecord(entity);
  if (payment) return payment;

  const feeId = entity?.notes?.feeId;
  const subscriptionId = entity?.notes?.subscriptionId;
  const amount = Number(entity?.amount || 0) / 100;

  if (feeId) {
    const fee = await Fee.findById(feeId);
    if (!fee) return null;
    payment = await Payment.create({
      collegeId: fee.collegeId,
      type: 'fee',
      referenceId: fee._id,
      razorpayOrderId: entity.order_id,
      razorpayPaymentId: entity.id,
      amount,
      currency: entity.currency || 'INR',
      status: 'created',
      description: `Fee payment - ${fee.feeType}`,
      metadata: { feeType: fee.feeType, webhookCreated: true },
    });
    return payment;
  }

  if (subscriptionId) {
    const subscription = await Subscription.findById(subscriptionId);
    if (!subscription) return null;
    payment = await Payment.create({
      collegeId: subscription.collegeId,
      type: 'subscription',
      referenceId: subscription._id,
      razorpayOrderId: entity.order_id,
      razorpayPaymentId: entity.id,
      amount,
      currency: entity.currency || 'INR',
      status: 'created',
      description: `${subscription.plan} subscription (${subscription.billingCycle})`,
      metadata: { plan: subscription.plan, billingCycle: subscription.billingCycle, webhookCreated: true },
    });
  }

  return payment;
}

async function reconcileCapturedFee(req, payment, entity, webhookEvent) {
  const fee = await Fee.findById(payment.referenceId);
  if (!fee) return;

  const entityCurrency = String(entity.currency || 'INR').toUpperCase();
  const paymentCurrency = String(payment.currency || 'INR').toUpperCase();
  if (entityCurrency !== paymentCurrency) {
    throw new Error(`Currency mismatch on captured fee payment ${entity.id}`);
  }

  const capturedInr = Number(entity.amount || 0) / 100;
  const amount = capturedInr > 0 ? Math.min(capturedInr, Number(payment.amount || capturedInr)) : Number(payment.amount || 0);
  if (payment.status !== 'captured') {
    const pendingAmount = Math.max(Number(fee.amount || 0) - Number(fee.paidAmount || 0), 0);
    if (pendingAmount > 0 && amount > 0) {
      fee.paidAmount = Number(fee.paidAmount || 0) + Math.min(amount, pendingAmount);
      fee.paymentMethod = 'online';
      fee.paidDate = new Date();
      fee.receiptNo = fee.receiptNo || `FEE-${Date.now()}-${String(fee._id).slice(-6)}`;
      fee.status = fee.paidAmount >= fee.amount ? 'paid' : 'partial';
      await fee.save();
    }
  }

  payment.razorpayPaymentId = entity.id;
  payment.status = 'captured';
  payment.receiptNo = fee.receiptNo || payment.receiptNo;
  payment.metadata = {
    ...(payment.metadata || {}),
    webhookEvent,
    gatewayStatus: entity.status,
    paymentMethod: entity.method,
    email: entity.email,
    contact: entity.contact,
  };
  await payment.save();

  emitDataChange(req, {
    collegeId: String(payment.collegeId),
    roles: ['collegeAdmin', 'superadmin'],
    resource: 'fees',
    action: 'paid',
  });
}

async function reconcileCapturedSubscription(req, payment, entity, webhookEvent) {
  const subscription = await Subscription.findById(payment.referenceId);
  if (!subscription) return;

  const now = new Date();
  if (subscription.status !== 'active') {
    const months = CYCLE_MONTHS[subscription.billingCycle] || 1;
    const endDate = new Date(now);
    endDate.setMonth(endDate.getMonth() + months);

    subscription.razorpayPaymentId = entity.id;
    subscription.status = 'active';
    subscription.startDate = subscription.startDate || now;
    subscription.endDate = endDate;
    if (!subscription.paymentHistory.some((entry) => entry.razorpayPaymentId === entity.id)) {
      subscription.paymentHistory.push({
        razorpayOrderId: entity.order_id,
        razorpayPaymentId: entity.id,
        amount: payment.amount,
        status: 'captured',
        date: now,
      });
    }
    await subscription.save();

    if (subscription.collegeId) {
      await College.findByIdAndUpdate(subscription.collegeId, {
        plan: subscription.plan,
        planExpiry: endDate,
      }, { runValidators: false });
    }
  }

  payment.razorpayPaymentId = entity.id;
  payment.status = 'captured';
  payment.receiptNo = payment.receiptNo || `PAY-SUB-${Date.now()}`;
  payment.metadata = {
    ...(payment.metadata || {}),
    webhookEvent,
    gatewayStatus: entity.status,
    paymentMethod: entity.method,
    email: entity.email,
    contact: entity.contact,
  };
  await payment.save();

  emitDataChange(req, {
    collegeId: payment.collegeId ? String(payment.collegeId) : undefined,
    userIds: payment.userId ? [String(payment.userId)] : [],
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'subscriptions',
    action: 'activated',
  });
}

async function reconcileFailedPayment(req, payment, entity, webhookEvent) {
  payment.razorpayPaymentId = entity.id || payment.razorpayPaymentId;
  payment.status = 'failed';
  payment.metadata = {
    ...(payment.metadata || {}),
    webhookEvent,
    gatewayStatus: entity.status,
    failureReason: entity.error_description || entity.error_reason || 'Payment failed',
    failureCode: entity.error_code,
  };
  await payment.save();

  if (payment.type === 'subscription' && payment.referenceId) {
    await Subscription.findOneAndUpdate(
      { _id: payment.referenceId, status: 'created' },
      { status: 'failed', razorpayPaymentId: entity.id }
    );
    emitDataChange(req, {
      collegeId: String(payment.collegeId),
      roles: ['superadmin', 'collegeAdmin'],
      resource: 'subscriptions',
      action: 'failed',
    });
  }

  if (payment.type === 'fee') {
    emitDataChange(req, {
      collegeId: String(payment.collegeId),
      roles: ['collegeAdmin', 'superadmin'],
      resource: 'fees',
      action: 'payment_failed',
    });
  }
}

async function reconcileRefund(req, payment, refund, webhookEvent) {
  const refundInr = Number(refund.amount || 0) / 100;
  if (webhookEvent === 'refund.processed') {
    payment.status = 'refunded';
    if (payment.type === 'fee' && payment.referenceId) {
      const fee = await Fee.findById(payment.referenceId);
      if (fee) {
        const refundInFeeUnit = fee.amountUnit === 'paise' ? Number(refund.amount || 0) : refundInr;
        fee.paidAmount = Math.max(0, Number(fee.paidAmount || 0) - refundInFeeUnit);
        fee.status = fee.paidAmount <= 0 ? 'pending' : (fee.paidAmount >= fee.amount ? 'paid' : 'partial');
        await fee.save();
      }
    } else if (payment.type === 'subscription' && payment.referenceId && refundInr >= Number(payment.amount || 0)) {
      const sub = await Subscription.findById(payment.referenceId);
      if (sub && sub.status === 'active') {
        sub.status = 'cancelled';
        await sub.save();
      }
    }
  }
  payment.metadata = {
    ...(payment.metadata || {}),
    webhookEvent,
    refundId: refund.id,
    refundAmount: refundInr,
    refundStatus: refund.status,
  };
  await payment.save();

  emitDataChange(req, {
    collegeId: String(payment.collegeId),
    roles: ['collegeAdmin', 'superadmin'],
    resource: payment.type === 'subscription' ? 'subscriptions' : 'fees',
    action: 'refunded',
  });
}

async function reconcileAndroidCaptured(req, paymentEntity, resolvedCollegeId) {
  const notes = paymentEntity?.notes || {};
  const capturedPaise = Number(paymentEntity?.amount || 0);
  const currency = String(paymentEntity?.currency || 'INR').toUpperCase();

  if (notes.purpose === 'canteen_wallet_topup' && notes.userId) {
    if (currency !== 'INR' || capturedPaise <= 0) return false;
    const order = await WalletTopupOrder.findOne({ razorpayOrderId: paymentEntity.order_id, status: 'created' });
    if (!order) return false;
    const expectedPaise = Math.round(Number(order.amount || 0) * 100);
    if (expectedPaise !== capturedPaise) {
      order.status = 'failed';
      await order.save();
      return false;
    }
    const locked = await WalletTopupOrder.findOneAndUpdate(
      { _id: order._id, status: 'created' },
      { $set: { status: 'paid', razorpayPaymentId: paymentEntity.id } },
      { new: true }
    );
    if (locked) {
      const creditAmt = capturedPaise / 100;
      const user = await User.findByIdAndUpdate(
        locked.userId,
        { $inc: { walletBalance: creditAmt } },
        { new: true }
      );
      await WalletTransaction.create({
        collegeId: locked.collegeId,
        userId: locked.userId,
        type: 'credit',
        amount: creditAmt,
        balanceAfter: Number(user?.walletBalance || creditAmt),
        referenceId: paymentEntity.id,
        description: `Wallet Top-up (${paymentEntity.id})`,
      });
    }
    return true;
  }

  if (notes.purpose === 'erp_subscription' && notes.userId) {
    if (currency !== 'INR' || capturedPaise <= 0) return false;
    const userId = oid(notes.userId);
    const user = userId ? await User.findById(userId).lean() : null;
    if (user) {
      const planId = ['basic', 'pro', 'enterprise'].includes(notes.plan) ? notes.plan : 'basic';
      const existingSub = paymentEntity.order_id
        ? await Subscription.findOne({ razorpayOrderId: paymentEntity.order_id })
        : null;
      if (existingSub) {
        const expectedPaise = Math.round(Number(existingSub.amount || 0) * 100);
        if (expectedPaise > 0 && capturedPaise < expectedPaise) return false;
      } else {
        const plans = await getSubscriptionPlans({ includeInactive: false }).catch(() => []);
        const plan = plans.find((p) => p.id === planId);
        const minExpectedPaise = plan ? Math.round(Number(plan.monthlyPrice || 0) * 100) : 0;
        if (minExpectedPaise > 0 && capturedPaise < minExpectedPaise) return false;
      }
      const targetCollegeId = oid(user.collegeId || resolvedCollegeId);
      const now = new Date();
      const end = new Date(now);
      end.setMonth(end.getMonth() + 1);
      if (targetCollegeId) {
        await Subscription.updateMany({ collegeId: targetCollegeId, status: 'active' }, { $set: { status: 'expired' } });
        if (existingSub) {
          existingSub.status = 'active';
          existingSub.razorpayPaymentId = paymentEntity.id;
          existingSub.startDate = existingSub.startDate || now;
          existingSub.endDate = end;
          await existingSub.save();
        } else {
          await Subscription.create({
            collegeId: targetCollegeId,
            plan: planId,
            amount: capturedPaise / 100,
            status: 'active',
            startDate: now,
            endDate: end,
            billingCycle: 'monthly',
            razorpayOrderId: paymentEntity.order_id,
            razorpayPaymentId: paymentEntity.id,
          });
        }
        await College.findByIdAndUpdate(targetCollegeId, { plan: planId, planExpiry: end });
      }
      await Notification.create({
        userId: user._id,
        collegeId: targetCollegeId || undefined,
        title: 'Subscription Activated',
        body: `Your ${planId} plan is now active.`,
        type: 'subscription',
      }).catch(() => {});
    }
    return true;
  }

  if (notes.feeId) {
    if (currency !== 'INR' || capturedPaise <= 0) return false;
    const feeOid = oid(notes.feeId);
    const feeQuery = feeOid ? { _id: feeOid } : null;
    if (resolvedCollegeId && feeQuery) feeQuery.collegeId = { $in: bothForms([resolvedCollegeId]) };
    const fee = feeQuery ? await Fee.findOne(feeQuery) : null;
    if (fee) {
      const collegeId = resolvedCollegeId || fee.collegeId;
      const studentId = fee.userId || fee.studentId;
      const receiptCode = `fee_${String(fee._id).slice(-8)}_${Date.now()}`;
      const capturedFeeUnits = fee.amountUnit === 'paise' ? capturedPaise : capturedPaise / 100;
      if (fee.status !== 'paid') {
        const pendingUnits = Math.max(0, Number(fee.amount || 0) - Number(fee.paidAmount || 0));
        if (pendingUnits > 0) {
          fee.paidAmount = Number(fee.paidAmount || 0) + Math.min(capturedFeeUnits, pendingUnits);
          fee.status = fee.paidAmount >= fee.amount ? 'paid' : 'partial';
          fee.paymentMethod = 'online';
          fee.paidDate = new Date();
          fee.receiptNo = fee.receiptNo || receiptCode;
          await fee.save();
        }
      }
      const existingFp = await FeePayment.findOne({ razorpayPaymentId: paymentEntity.id }).lean();
      if (!existingFp) {
        await FeePayment.create({
          feePaymentId: paymentEntity.id,
          collegeId,
          studentId,
          feeId: fee._id,
          amount: capturedPaise,
          currency: 'INR',
          feeType: fee.type || fee.feeType || 'general',
          razorpayOrderId: paymentEntity.order_id,
          razorpayPaymentId: paymentEntity.id,
          status: 'captured',
          receipt: receiptCode,
          paidAt: nowIso(),
        });
      }
      let rcpt = await PaymentReceipt.findOne({ razorpayPaymentId: paymentEntity.id });
      if (!rcpt) {
        rcpt = await PaymentReceipt.create({
          collegeId,
          feeId: fee._id,
          userId: studentId,
          amount: capturedPaise,
          razorpayPaymentId: paymentEntity.id,
          receiptNo: receiptCode,
        });
        await Fee.updateOne({ _id: fee._id }, { $set: { receiptId: rcpt._id } });
      }
      if (studentId) {
        await Notification.create({
          userId: studentId,
          collegeId,
          title: 'Payment Confirmed',
          body: `Your payment of Rs ${(capturedPaise / 100).toFixed(2)} has been confirmed.`,
          type: 'fee',
        }).catch(() => {});
      }
      return true;
    }
  }
  return false;
}

const handleRazorpayWebhook = async (req, res, next) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const { rawBody, payload } = parseWebhookBody(req);

    if (!payload || !signature) {
      return res.status(400).json({ success: false, message: 'Missing webhook payload or signature' });
    }

    const event = payload.event || 'unknown';
    const paymentEntity = getPaymentEntity(payload);
    const refundEntity = getRefundEntity(payload);
    const eventNotes = paymentEntity?.notes || refundEntity?.notes || {};
    const collegeIdNote = eventNotes?.collegeId || null;
    const resolvedCollegeId = oid(collegeIdNote) || collegeIdNote;
    const isOwnerSubscriptionEvent =
      eventNotes?.ownerGateway === 'true'
      || eventNotes?.purpose === 'erp_subscription'
      || eventNotes?.type === 'subscription';

    let signatureValid = false;
    if (isOwnerSubscriptionEvent) {
      signatureValid = await verifyPlatformWebhookSignature(rawBody, signature);
    } else if (!collegeIdNote) {
      // Fail-closed: non-owner events without collegeId must not fall back to the platform webhook secret
      return res.status(403).json({ success: false, ok: false, message: 'Missing college scope on webhook event' });
    } else {
      // Fail-closed: college fee/exam events MUST verify against that specific college's webhook secret
      signatureValid = await verifyCollegeWebhookSignature(rawBody, signature, resolvedCollegeId);
    }

    if (!signatureValid) {
      await WebhookLog.create({
        event,
        eventId: payload.id || null,
        razorpayPaymentId: paymentEntity?.id || refundEntity?.payment_id || null,
        razorpayOrderId: paymentEntity?.order_id || null,
        collegeId: resolvedCollegeId,
        status: 'invalid_signature',
        signatureVerified: false,
      }).catch(() => {});
      return res.status(403).json({ success: false, ok: false, message: 'Invalid Razorpay webhook signature' });
    }

    await WebhookLog.create({
      event,
      eventId: payload.id || null,
      razorpayPaymentId: paymentEntity?.id || refundEntity?.payment_id || null,
      razorpayOrderId: paymentEntity?.order_id || null,
      collegeId: resolvedCollegeId,
      status: 'received',
      signatureVerified: true,
      payloadSummary: {
        entityId: paymentEntity?.id || refundEntity?.id || null,
        notes: paymentEntity?.notes || refundEntity?.notes || {},
      },
    }).catch(() => {});

    let payment = paymentEntity ? await findOrCreatePaymentRecord(paymentEntity) : null;
    if (!payment && refundEntity?.payment_id) {
      payment = await Payment.findOne({ razorpayPaymentId: refundEntity.payment_id });
    }

    if (event === 'payment.captured' && paymentEntity?.id) {
      const claimed = await claimPayment(paymentEntity.id, { collegeId: resolvedCollegeId, source: 'webhook' });
      if (!claimed) {
        return res.json({ success: true, ok: true, duplicate: true, message: 'Webhook already processed' });
      }
      try {
        if (payment) {
          if (payment.type === 'fee') await reconcileCapturedFee(req, payment, paymentEntity, event);
          if (payment.type === 'subscription') await reconcileCapturedSubscription(req, payment, paymentEntity, event);
        } else {
          await reconcileAndroidCaptured(req, paymentEntity, resolvedCollegeId);
        }
      } catch (reconcileErr) {
        await releasePaymentClaim(paymentEntity.id);
        throw reconcileErr;
      }
      return res.json({ success: true, ok: true, message: 'Webhook processed' });
    }

    if (event === 'payment.failed') {
      if (payment) await reconcileFailedPayment(req, payment, paymentEntity, event);
      return res.json({ success: true, ok: true, message: 'Webhook processed' });
    }

    if (event === 'refund.processed' || event === 'refund.created' || event === 'refund.failed') {
      if (payment) await reconcileRefund(req, payment, refundEntity, event);
      if (refundEntity?.payment_id) {
        const fp = await FeePayment.findOne({ razorpayPaymentId: refundEntity.payment_id });
        if (fp) {
          if (event === 'refund.processed') {
            fp.refundStatus = 'processed';
            fp.refundId = refundEntity.id || fp.refundId;
            fp.refundedAt = nowIso();
            if (!payment && fp.feeId) {
              const feeOid = oid(fp.feeId);
              const fee = feeOid ? await Fee.findById(feeOid) : null;
              if (fee) {
                const refundPaise = Number(refundEntity.amount || fp.amount || 0);
                const refundInFeeUnit = fee.amountUnit === 'paise' ? refundPaise : refundPaise / 100;
                fee.paidAmount = Math.max(0, Number(fee.paidAmount || 0) - refundInFeeUnit);
                fee.status = fee.paidAmount <= 0 ? 'pending' : (fee.paidAmount >= fee.amount ? 'paid' : 'partial');
                await fee.save();
              }
            }
          } else if (event === 'refund.failed') {
            fp.refundStatus = 'failed';
            fp.refundId = refundEntity.id || fp.refundId;
          } else if (fp.refundStatus !== 'processed' && fp.refundStatus !== 'failed') {
            fp.refundStatus = 'created';
            fp.refundId = refundEntity.id || fp.refundId;
          }
          await fp.save();
        }
      }
      return res.json({ success: true, ok: true, message: 'Webhook processed' });
    }

    if (!payment && event === 'payment.authorized') {
      return res.json({ success: true, ok: true, message: 'Payment authorized' });
    }

    return res.status(202).json({ success: true, ok: true, message: 'Webhook accepted' });
  } catch (error) {
    next(error);
  }
};

module.exports = { handleRazorpayWebhook };
