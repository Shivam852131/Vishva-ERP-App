const express = require('express');
const { getDB, oid } = require('../db');
const { requireRole } = require('../auth');
const { decrypt } = require('../encryption');
const { sendError, nowIso, makeCode, paginationParams, sendPaginated } = require('../utils');
const { verifyRazorpaySignature } = require('../razorpay');
const { claimPayment } = require('../paymentIdempotency');

const router = express.Router();

async function getCollegeConfig(collegeId) {
  const db = getDB();
  const oidCollegeId = oid(collegeId) || collegeId;
  const config = await db.collection('payment_configs').findOne({
    collegeId: oidCollegeId,
    status: 'active',
    provider: 'razorpay',
  });
  if (!config) return null;
  try {
    return {
      keyId: config.keyId,
      keySecret: decrypt(config.keySecret),
      mode: config.mode,
    };
  } catch {
    return null;
  }
}

// Phase 9.2 — the super admin can inspect any college's payment history
// and stats. `req.isSuperAdmin` targets the college via ?college_id= /
// ?collegeId= (falling back to their own attached college); everyone else
// keeps the resolve-from-account behaviour. create-order/verify stay
// student/college_admin (the platform owner never transacts on behalf).
async function resolveAndValidateCollegeId(user, req) {
  const db = getDB();
  if (req && req.isSuperAdmin) {
    const requested = req.query.college_id || req.query.collegeId;
    if (requested) return oid(requested);
    return user.collegeId ? oid(user.collegeId) : null;
  }
  if (user.collegeId) return oid(user.collegeId);
  if (user.college) {
    const college = await db.collection('colleges').findOne({ name: user.college });
    if (college) return college._id;
  }
  return null;
}

router.post('/college-payments/create-order', requireRole('student', 'college_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await resolveAndValidateCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'No college associated with your account.', 400);

    const config = await getCollegeConfig(collegeId);
    if (!config) return sendError(res, 'Payment gateway not configured for your college. Contact your administrator.', 400);

    const { feeId, amount, currency, feeType, academicYear, semester } = req.body;
    if (!amount || amount <= 0) return sendError(res, 'Valid amount is required.', 400);

    let resolvedAmount = amount;
    let receiptFeeId = feeId;

    if (feeId) {
      const feeFilter = { _id: oid(feeId), collegeId };
      if (req.user.role === 'student') feeFilter.userId = oid(req.user._id);
      const fee = await db.collection('fees').findOne(feeFilter);
      if (!fee) return sendError(res, 'Fee record not found.', 404);
      resolvedAmount = fee.amount;
      receiptFeeId = String(fee._id);
    }

    const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');
    const receipt = `rcpt_${String(collegeId)}_${Date.now()}`;

    const response = await fetch('https://api.razorpay.com/v1/orders', {

      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: resolvedAmount,
        currency: currency || 'INR',
        receipt,
        notes: {
          collegeId: String(collegeId),
          feeId: receiptFeeId || '',
          feeType: feeType || '',
          academicYear: academicYear || '',
          semester: semester || '',
          studentId: String(req.user._id),
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const err = await response.json();
      return sendError(res, `Payment gateway error: ${err.error?.description || 'Failed to create order'}`);
    }

    const order = await response.json();

    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: config.keyId,
      receipt: order.receipt,
    });
  } catch (e) {
    sendError(res, e);
  }
});

router.post('/college-payments/verify', requireRole('student', 'college_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await resolveAndValidateCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'No college associated with your account.', 400);

    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, feeId } = req.body;
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return sendError(res, 'Missing payment verification parameters.', 400);
    }

    const config = await getCollegeConfig(collegeId);
    if (!config) return sendError(res, 'Payment gateway not configured.', 400);

    // SEC-019: the shared constant-time verifier (razorpay.js) — this used
    // to duplicate the HMAC inline and compare with `!==`.
    const validSignature = verifyRazorpaySignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      config.keySecret,
    );

    if (!validSignature) {
      return sendError(res, 'Payment verification failed. Invalid signature.', 400);
    }

    // Phase 9.1 — validate the fee BEFORE any write. The old order
    // (insert fee_payments, then check the fee) left an orphan ledger row
    // behind even on the 404 path.
    let fee = null;
    if (feeId) {
      const feeFilter = { _id: oid(feeId), collegeId };
      if (req.user.role === 'student') feeFilter.userId = oid(req.user._id);
      fee = await db.collection('fees').findOne(feeFilter);
      if (!fee) return sendError(res, 'Fee record not found.', 404);
    }

    // Phase 9.1 — the recorded amount is server-authoritative, never
    // client-asserted: the fee record when one is tied to this payment,
    // otherwise the Razorpay order itself (provisioned under this college's
    // keys). Only the test environment — where order creation is stubbed —
    // accepts the client's amount, and it is flagged as such.
    let resolvedAmount;
    let amountSource;
    if (fee) {
      resolvedAmount = fee.amount;
      amountSource = 'fee_record';
    } else if (process.env.NODE_ENV === 'test') {
      resolvedAmount = req.body.amount || 0;
      amountSource = 'client_test_env';
    } else {
      const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${razorpayOrderId}`, {

        headers: { Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!orderRes.ok) {
        return sendError(res, 'Could not confirm the payment amount with the gateway.', 500);
      }
      const gatewayOrder = await orderRes.json();
      resolvedAmount = gatewayOrder.amount;
      amountSource = 'razorpay_order';
    }

    // Phase 9.1 — exactly-once recording: a retried verify (or one racing
    // the webhook) returns the original record instead of a duplicate.
    const claimed = await claimPayment(db, { paymentId: razorpayPaymentId, collegeId, source: 'college-payments/verify' });
    if (!claimed) {
      const existing = await db.collection('fee_payments').findOne({ razorpayPaymentId });
      if (existing) {
        return res.json({
          verified: true,
          alreadyProcessed: true,
          feePaymentId: existing.feePaymentId,
          razorpayPaymentId,
          amount: existing.amount,
          status: existing.status,
        });
      }
      return res.json({ verified: true, alreadyProcessed: true });
    }

    const now = nowIso();
    const paymentId = `fp_${Date.now()}_${makeCode()}`;

    const feePayment = {
      feePaymentId: paymentId,
      collegeId,
      studentId: String(req.user._id),
      amount: resolvedAmount,
      amountSource,
      currency: fee ? 'INR' : (req.body.currency || 'INR'),
      feeType: fee ? (fee.type || 'general') : (req.body.feeType || 'general'),
      academicYear: req.body.academicYear || '',
      semester: req.body.semester || '',
      orderId: razorpayOrderId,
      razorpayPaymentId,
      // Phase 9.1 — raw signatures are replayable material and are no
      // longer persisted.
      status: 'completed',
      receipt: `rcpt_${String(collegeId)}_${Date.now()}`,
      paidAt: now,
      createdAt: now,
    };

    await db.collection('fee_payments').insertOne(feePayment);

    if (fee) {
      const feeFilter = { _id: oid(feeId), collegeId };
      if (req.user.role === 'student') feeFilter.userId = oid(req.user._id);
      const feeUpdate = await db.collection('fees').updateOne(
        feeFilter,
        { $set: { status: 'paid', paidAt: now, receiptId: paymentId } }
      );
      if (!feeUpdate.matchedCount) return sendError(res, 'Fee record not found.', 404);
    }

    const existingReceipt = await db.collection('payment_receipts').findOne({
      razorpayPaymentId,
    });
    if (!existingReceipt) {
      const receipt = {
        feeId: feeId ? oid(feeId) : null,
        userId: oid(req.user._id),
        collegeId,
        amount: feePayment.amount,
        razorpayPaymentId,
        razorpayOrderId,
        type: 'fee',
        date: now,
        createdAt: now,
      };
      await db.collection('payment_receipts').insertOne(receipt);
    }

    const notification = {
      audience: 'individual',
      title: 'Fee Payment Received',
      body: `Payment of ₹${(feePayment.amount / 100).toFixed(2)} received for ${feePayment.feeType}.`,
      recipientIds: [oid(req.user._id)],
      readBy: [],
      collegeId,
      createdAt: now,
    };
    await db.collection('notifications').insertOne(notification);

    res.json({
      verified: true,
      feePaymentId: paymentId,
      razorpayPaymentId,
      amount: feePayment.amount,
      status: 'completed',
    });
  } catch (e) {
    sendError(res, e);
  }
});

router.get('/college-payments/history', requireRole('student', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await resolveAndValidateCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'No college associated with your account.', 400);

    const filter = { collegeId };
    if (req.user.role === 'student') {
      filter.studentId = String(req.user._id);
    }

    const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 100 });
    const [payments, total] = await Promise.all([
      db.collection('fee_payments').find(filter)
      .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('fee_payments').countDocuments(filter),
    ]);

    sendPaginated(res, payments.map(p => ({
      id: p.feePaymentId,
      collegeId: p.collegeId,
      studentId: p.studentId,
      amount: p.amount,
      currency: p.currency,
      feeType: p.feeType,
      academicYear: p.academicYear,
      semester: p.semester,
      orderId: p.orderId,
      razorpayPaymentId: p.razorpayPaymentId,
      status: p.status,
      receipt: p.receipt,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
    })), total);
  } catch (e) {
    sendError(res, e);
  }
});

router.get('/college-payments/stats', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const collegeId = await resolveAndValidateCollegeId(req.user, req);
    if (!collegeId) return sendError(res, 'No college associated with your account.', 400);

    const totalPayments = await db.collection('fee_payments').countDocuments({ collegeId });
    const totalAmount = await db.collection('fee_payments')
      .aggregate([
        { $match: { collegeId, status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ])
      .toArray();

    const pendingFees = await db.collection('fees')
      .countDocuments({ collegeId, status: 'pending' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayPayments = await db.collection('fee_payments')
      .countDocuments({
        collegeId,
        createdAt: { $gte: today.toISOString() },
      });

    res.json({
      totalPayments,
      totalAmount: totalAmount[0]?.total || 0,
      pendingFees,
      todayPayments,
    });
  } catch (e) {
    sendError(res, e);
  }
});

module.exports = router;
