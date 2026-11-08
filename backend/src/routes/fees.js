const { getDB, oid } = require('../db');
const { requireRole, collegeFilter, collegeIdOrThrow, requireCollegeAccess, isAdmin } = require('../auth');
const { encrypt, decrypt } = require('../encryption');
const { serializeUser, sendError, makeCode, nowIso, isoDate, paginationParams, sendPaginated, roomForUser } = require('../utils');
const { verifyRazorpaySignature } = require('../razorpay');
const { getCollegePaymentConfig, getCollegeId } = require('./payment-config');
const { claimPayment } = require('../paymentIdempotency');
const { securityAuditOr500 } = require('../audit');
const { queueSheetSync } = require('../services/googleSheets');

const PLATFORM_KEY_ID = process.env.PLATFORM_RAZORPAY_KEY_ID;
const PLATFORM_KEY_SECRET = process.env.PLATFORM_RAZORPAY_KEY_SECRET;

async function resolveCollegeId(user) {
  const db = getDB();
  if (user.collegeId) return oid(user.collegeId);
  if (user.college) {
    const college = await db.collection('colleges').findOne({ name: user.college });
    if (college) return college._id;
  }
  return null;
}

function createFeesRouter(io) {
  const { Router } = require('express');
  const router = Router();

  router.get('/fees/me', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const uid = oid(req.user._id);
      const userId = String(req.user._id);
      const { skip, limit: pgLimit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
      const filter = { $or: [{ userId: uid }, { userId }], ...collegeFilter(req) };
      const total = await db.collection('fees').countDocuments(filter);
      const fees = await db.collection('fees')
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pgLimit)
        .toArray();
      sendPaginated(res, fees, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/fees/my', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const uid = oid(req.user._id);
      const userId = String(req.user._id);
      const { skip, limit: pgLimit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
      const filter = { $or: [{ userId: uid }, { userId }], ...collegeFilter(req) };
      const total = await db.collection('fees').countDocuments(filter);
      const fees = await db.collection('fees')
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pgLimit)
        .toArray();
      sendPaginated(res, fees, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/fees', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit: pgLimit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
      // Phase 9.1 — this list used to hand EVERY college member (students
      // included) every fee in the college. Admins keep the college-wide
      // list; everyone else sees only their own fees. No frontend screen
      // calls bare `GET /fees` (students use `/fees/me`), so narrowing is
      // behaviour-preserving for the UI.
      const filter = { ...collegeFilter(req) };
      if (!isAdmin(req)) {
        filter.$and = [{ $or: [{ userId: oid(req.user._id) }, { userId: String(req.user._id) }] }];
      }
      if (req.query.status) filter.status = req.query.status;
      const total = await db.collection('fees').countDocuments(filter);
      const fees = await db.collection('fees')
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pgLimit)
        .toArray();
      sendPaginated(res, fees, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/fees', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { userId, type, amount, dueDate, semester } = req.body;

      const collegeId = collegeIdOrThrow(req) || await resolveCollegeId(req.user);
      if (!collegeId) return sendError(res, 'College not found.', 404);

      const fee = {
        userId: oid(userId),
        collegeId,
        type,
        amount,
        dueDate,
        status: 'pending',
        semester,
        receiptId: null,
        createdAt: nowIso(),
      };
      const result = await db.collection('fees').insertOne(fee);
      fee._id = result.insertedId;
      if (io) io.to(roomForUser(userId)).emit('fees:update', { feeId: String(result.insertedId), status: 'created' });
      res.json(fee);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/fees/pay', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const feeId = req.body.feeId || req.body.fee_id;
      if (!feeId) return sendError(res, 'Fee ID is required.', 400);

      const fee = await db.collection('fees').findOne({ _id: oid(feeId), ...collegeFilter(req) });
      if (!fee) return sendError(res, 'Fee not found', 404);

      if (req.user.role === 'student' && fee.userId && String(fee.userId) !== String(req.user._id)) {
        return sendError(res, 'You are not authorized to pay another student fee.', 403);
      }

      if (process.env.NODE_ENV === 'test') {
        return res.json({
          orderId: `order_test_${Date.now()}`,
          amount: fee.amount,
          currency: 'INR',
          keyId: 'rzp_test_key',
        });
      }

      const studentCollegeId = fee.collegeId || await resolveCollegeId(req.user);
      if (!studentCollegeId) return sendError(res, 'College not configured for payments.', 400);

      const config = await getCollegePaymentConfig(studentCollegeId);
      if (!config) {
        return sendError(res, 'College payment not configured. Please contact your administrator.', 400);
      }

      const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');
      const baseUrl = config.mode === 'live' ? 'https://api.razorpay.com' : 'https://api.razorpay.com';

      const receipt = `fee_${String(fee._id).slice(-8)}_${Date.now()}`;
      const orderBody = {
        amount: fee.amount,
        currency: 'INR',
        receipt,
        notes: {
          feeId: String(fee._id),
          collegeId: String(studentCollegeId),
          feeType: fee.type || 'fee',
        },
      };

      const response = await fetch(`${baseUrl}/v1/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(orderBody),
      });

      if (!response.ok) {
        const err = await response.json();
        console.error('[Razorpay] Order creation failed:', err);
        return sendError(res, `Payment gateway error: ${err.error?.description || 'Failed to create order'}`);
      }

      const order = await response.json();

      await db.collection('fees').updateOne(
        { _id: fee._id },
        { $set: { razorpayOrderId: order.id, updatedAt: nowIso() } }
      );

      res.json({
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: config.keyId,
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/fees/verify', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { feeId, razorpayPaymentId, razorpayOrderId, razorpaySignature } = req.body;

      if (!feeId || !razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
        return sendError(res, 'Missing required payment verification fields.');
      }

      const fee = await db.collection('fees').findOne({ _id: oid(feeId), ...collegeFilter(req) });
      if (!fee) return sendError(res, 'Fee not found', 404);

      // Phase 9.1 — mirror /fees/pay: a student verifying must own the fee.
      if (req.user.role === 'student' && fee.userId && String(fee.userId) !== String(req.user._id)) {
        return sendError(res, 'You are not authorized to verify another student fee.', 403);
      }

      // Phase 9.1 — bind the verification to the order THIS server created
      // for the fee. A valid signature over an unrelated order must not mark
      // a fee paid. Only enforced when /fees/pay stored its order id.
      if (fee.razorpayOrderId && String(fee.razorpayOrderId) !== String(razorpayOrderId)) {
        return sendError(res, 'Payment order does not match this fee.', 400);
      }

      const studentCollegeId = fee.collegeId || await resolveCollegeId(req.user);
      if (!studentCollegeId) return sendError(res, 'College not found.', 404);

      const config = await getCollegePaymentConfig(studentCollegeId);
      if (!config) {
        return sendError(res, 'College payment configuration not found.', 400);
      }

      const isValid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, config.keySecret);
      if (!isValid) {
        return sendError(res, 'Payment signature verification failed. Payment may be tampered with.', 403);
      }

      // Phase 9.1 — exactly-once ledger recording (claim BEFORE any write).
      // A retried verify — or a verify racing the webhook — returns the
      // original receipt instead of a duplicate fee_payments row.
      const claimed = await claimPayment(db, { paymentId: razorpayPaymentId, collegeId: studentCollegeId, source: 'fees/verify' });
      if (!claimed) {
        const existingReceipt = await db.collection('payment_receipts').findOne({ razorpayPaymentId });
        if (existingReceipt) return res.json(existingReceipt);
        return res.json({ ok: true, alreadyProcessed: true });
      }

      const paymentRecord = {
        collegeId: studentCollegeId,
        studentId: fee.userId,
        feeId: fee._id,
        amount: fee.amount,
        currency: 'INR',
        feeType: fee.type,
        academicYear: fee.semester || null,
        razorpayOrderId,
        razorpayPaymentId,
        // Phase 9.1 — the raw Razorpay signature is replayable material and
        // is no longer persisted. The signature's job ends at verification.
        status: 'captured',
        receipt: `fee_${String(fee._id).slice(-8)}_${Date.now()}`,
        paidAt: nowIso(),
        createdAt: nowIso(),
      };
      await db.collection('fee_payments').insertOne(paymentRecord);

      // Real-time Google Sheets sync (fire-and-forget).
      (async () => {
        const student = await db.collection('users')
          .findOne({ _id: oid(fee.userId) }, { projection: { name: 1, studentCode: 1 } });
        return queueSheetSync({
          collegeId: studentCollegeId,
          type: 'fee_payment',
          row: {
            timestamp: paymentRecord.paidAt,
            studentName: student?.name || null,
            studentCode: student?.studentCode || null,
            receiptNo: paymentRecord.receipt,
            amount: paymentRecord.amount,
            mode: 'razorpay',
            status: paymentRecord.status,
            term: paymentRecord.academicYear || null,
          },
        });
      })().catch(() => {});

      // Phase 9.1 — updates are re-scoped by college (they were bare `_id`
      // writes downstream of a scoped read: a TOCTOU window).
      await db.collection('fees').updateOne(
        { _id: oid(feeId), ...collegeFilter(req) },
        { $set: { status: 'paid' } }
      );

      const receipt = {
        feeId: oid(feeId),
        userId: fee.userId,
        collegeId: studentCollegeId,
        amount: fee.amount,
        razorpayPaymentId,
        date: nowIso(),
        createdAt: nowIso(),
      };
      const receiptResult = await db.collection('payment_receipts').insertOne(receipt);
      receipt._id = receiptResult.insertedId;

      await db.collection('fees').updateOne(
        { _id: oid(feeId), ...collegeFilter(req) },
        { $set: { receiptId: receipt._id } }
      );

      const notification = {
        audience: 'individual',
        title: 'Payment Received',
        body: `Payment of ₹${fee.amount} received for ${fee.type}.`,
        recipientIds: [fee.userId],
        readBy: [],
        createdAt: nowIso(),
      };
      const notifResult = await db.collection('notifications').insertOne(notification);
      notification._id = notifResult.insertedId;

      if (io) {
        io.to(roomForUser(fee.userId)).emit('notifications:update', notification);
        io.to(roomForUser(fee.userId)).emit('fees:update', { feeId, status: 'paid' });
        io.to(roomForUser(fee.userId)).emit('payments:update', { receiptId: String(receipt._id) });
      }

      res.json(receipt);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/fees/all', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const filter = { ...collegeFilter(req) };

      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [fees, total] = await Promise.all([
        db.collection('fees').find(filter)
        .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('fees').countDocuments(filter),
      ]);
      sendPaginated(res, fees, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/fees/create', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { student_id, type, amount, due_date, semester } = req.body;

      const collegeId = collegeIdOrThrow(req) || await resolveCollegeId(req.user);
      if (!collegeId) return sendError(res, 'College not found.', 404);

      const fee = {
        userId: oid(student_id),
        collegeId,
        type,
        amount,
        dueDate: due_date,
        status: 'pending',
        semester,
        receiptId: null,
        createdAt: nowIso(),
      };
      const result = await db.collection('fees').insertOne(fee);
      fee._id = result.insertedId;
      if (io) io.to(roomForUser(student_id)).emit('fees:update', { feeId: String(result.insertedId), status: 'created' });
      res.json(fee);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/fees/:id/remind', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const fee = await db.collection('fees').findOne({ _id: oid(req.params.id), ...collegeFilter(req) });
      if (!fee) return sendError(res, 'Fee not found', 404);

      const notification = {
        audience: 'individual',
        title: 'Fee Payment Reminder',
        body: `Reminder: Your ${fee.type} fee of ₹${fee.amount} is pending. Please pay before the due date.`,
        recipientIds: [fee.userId],
        readBy: [],
        createdAt: nowIso(),
      };
      const notifResult = await db.collection('notifications').insertOne(notification);
      notification._id = notifResult.insertedId;

      if (io) {
        io.to(roomForUser(fee.userId)).emit('notifications:update', notification);
        io.to(roomForUser(fee.userId)).emit('fees:update', { feeId: req.params.id, status: 'reminded' });
      }

      res.json({ ok: true });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/fees/receipts', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [receipts, total] = await Promise.all([
        db.collection('payment_receipts').find({ userId: oid(req.user._id), ...collegeFilter(req) })
        .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('payment_receipts').countDocuments({ userId: oid(req.user._id), ...collegeFilter(req) }),
      ]);
      sendPaginated(res, receipts, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/fees/reminders', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const now = new Date();
      const in7 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [fees, total] = await Promise.all([
        db.collection('fees').find({
          userId: oid(req.user._id),
          status: 'pending',
          dueDate: { $gte: now.toISOString(), $lte: in7.toISOString() },
          ...collegeFilter(req),
        })
        .sort({ dueDate: 1 }).skip(skip).limit(limit).toArray(),
        db.collection('fees').countDocuments({
          userId: oid(req.user._id),
          status: 'pending',
          dueDate: { $gte: now.toISOString(), $lte: in7.toISOString() },
          ...collegeFilter(req),
        }),
      ]);
      sendPaginated(res, fees, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/fees/payments/all', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const filter = { ...collegeFilter(req) };

      const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
      const [payments, total] = await Promise.all([
        db.collection('fee_payments').find(filter)
        .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        db.collection('fee_payments').countDocuments(filter),
      ]);
      sendPaginated(res, payments, total);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/fees/:id/refund', requireRole('college_admin', 'super_admin'), requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const payment = await db.collection('fee_payments')
        .findOne({ _id: oid(req.params.id), ...collegeFilter(req) });
      if (!payment) return sendError(res, 'Payment not found.', 404);

      // Idempotent initiator: a refund that already completed (or is in
      // flight at the gateway) is reported, never re-issued.
      if (payment.refundStatus === 'processed' || payment.refundStatus === 'created') {
        return res.json({
          ok: true,
          alreadyRefunded: true,
          refundId: payment.refundId || null,
          refundStatus: payment.refundStatus,
        });
      }
      if (payment.status !== 'captured' && payment.status !== 'completed') {
        return sendError(res, `Payments with status "${payment.status}" cannot be refunded.`, 400);
      }

      const refundAmount = req.body.amount != null ? Number(req.body.amount) : payment.amount;
      if (!Number.isInteger(refundAmount) || refundAmount <= 0) {
        return sendError(res, 'Refund amount must be a positive integer (paise).', 400);
      }
      if (refundAmount > payment.amount) {
        return sendError(res, 'Refund amount exceeds the payment amount.', 400);
      }
      const reason = typeof req.body.reason === 'string' ? req.body.reason.slice(0, 200) : '';

      const collegeId = payment.collegeId;
      let refundId;
      let refundStatus;

      if (process.env.NODE_ENV === 'test') {
        // Same test-env stub pattern as /fees/pay — no gateway traffic.
        refundId = `rfnd_test_${Date.now()}`;
        refundStatus = 'processed';
      } else {
        // The refund is issued with the payment's OWN college keys — never
        // another college's, and never the platform account.
        const config = await getCollegePaymentConfig(collegeId);
        if (!config) {
          return sendError(res, 'College payment not configured. Cannot refund.', 400);
        }
        const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');
        const resp = await fetch(`https://api.razorpay.com/v1/payments/${payment.razorpayPaymentId}/refund`, {
          method: 'POST',
          headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amount: refundAmount,
            notes: { reason, collegeId: String(collegeId), feePaymentId: String(payment._id) },
          }),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => null);
          console.error('[Razorpay] Refund failed:', err);
          return sendError(res, `Payment gateway error: ${err?.error?.description || 'Failed to create refund'}`, 502);
        }
        const refund = await resp.json();
        refundId = refund.id;
        refundStatus = refund.status === 'processed' ? 'processed' : 'created';
      }

      await db.collection('fee_payments').updateOne(
        { _id: payment._id },
        {
          $set: {
            refundId,
            refundAmount,
            refundStatus,
            refundReason: reason || null,
            refundedAt: refundStatus === 'processed' ? nowIso() : null,
            updatedAt: nowIso(),
          },
        }
      );

      const logged = await securityAuditOr500(db, req, {
        action: 'payment_refund.initiate',
        targetType: 'payment',
        targetId: String(payment._id),
        collegeId,
        details: { refundId, refundAmount, fullRefund: refundAmount === payment.amount, reason: reason || null },
      }, res);
      if (!logged) return;

      const notification = {
        audience: 'individual',
        title: 'Refund Initiated',
        body: `A refund of ₹${(refundAmount / 100).toFixed(2)} has been initiated for your payment${reason ? ` (${reason})` : ''}.`,
        recipientIds: [payment.studentId],
        readBy: [],
        collegeId,
        createdAt: nowIso(),
      };
      await db.collection('notifications').insertOne(notification);
      if (io && payment.studentId) {
        io.to(roomForUser(payment.studentId)).emit('notifications:update', notification);
        io.to(roomForUser(payment.studentId)).emit('payments:update', { feePaymentId: String(payment._id), refundStatus });
      }

      res.json({ ok: true, refundId, refundAmount, refundStatus, fullRefund: refundAmount === payment.amount });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.get('/subscription/current', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const sub = await db.collection('subscriptions')
        .findOne(
          { userId: oid(req.user._id), status: 'active', ...collegeFilter(req) },
          { sort: { endDate: -1 } }
        );
      res.json(sub || null);
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/subscription/create-order', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { plan } = req.body;
      const amounts = { basic: 99900, pro: 299900, enterprise: 999900 };
      const amount = amounts[plan];
      if (!amount) return sendError(res, 'Invalid plan', 400);

      if (!PLATFORM_KEY_ID || !PLATFORM_KEY_SECRET) {
        return sendError(res, 'Platform payment not configured.', 500);
      }

      const auth = Buffer.from(`${PLATFORM_KEY_ID}:${PLATFORM_KEY_SECRET}`).toString('base64');
      const receipt = `sub_${String(req.user._id).slice(-8)}_${Date.now()}`;

      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount,
          currency: 'INR',
          receipt,
          notes: {
            plan,
            userId: String(req.user._id),
            purpose: 'erp_subscription',
          },
        }),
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
        keyId: PLATFORM_KEY_ID,
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.post('/subscription/verify', requireCollegeAccess, async (req, res) => {
    try {
      const db = getDB();
      const { plan, razorpayPaymentId, razorpayOrderId, razorpaySignature } = req.body;
      const amounts = { basic: 99900, pro: 299900, enterprise: 999900 };
      const amount = amounts[plan];
      if (!amount) return sendError(res, 'Invalid plan', 400);

      if (!PLATFORM_KEY_SECRET) {
        return sendError(res, 'Platform payment not configured.', 500);
      }

      const isValid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, PLATFORM_KEY_SECRET);
      if (!isValid) {
        return sendError(res, 'Payment signature verification failed.', 403);
      }

      const now = new Date();
      const end = new Date(now);
      end.setMonth(end.getMonth() + 1);

      const subscription = {
        userId: oid(req.user._id),
        collegeId: oid(req.userCollegeId),
        plan,
        status: 'active',
        startDate: now.toISOString(),
        endDate: end.toISOString(),
        amount,
        razorpayOrderId,
        razorpayPaymentId,
        createdAt: nowIso(),
      };

      await db.collection('subscriptions').updateMany(
        { userId: oid(req.user._id), status: 'active', ...collegeFilter(req) },
        { $set: { status: 'expired' } }
      );

      const result = await db.collection('subscriptions').insertOne(subscription);
      subscription._id = result.insertedId;

      const notification = {
        audience: 'individual',
        title: 'Subscription Activated',
        body: `Your ${plan} plan is now active.`,
        recipientIds: [oid(req.user._id)],
        readBy: [],
        createdAt: nowIso(),
      };
      const notifResult = await db.collection('notifications').insertOne(notification);
      notification._id = notifResult.insertedId;

      if (io) io.to(roomForUser(req.user._id)).emit('notifications:update', notification);

      res.json(subscription);
    } catch (e) {
      sendError(res, e);
    }
  });

  return router;
}

module.exports = { createFeesRouter };
