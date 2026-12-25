const crypto = require('crypto');
const express = require('express');
const { getDB, oid } = require('../db');
const { decrypt } = require('../encryption');
const { nowIso, roomForUser, safeCompare } = require('../utils');
const { creditWallet } = require('../wallet');
const { claimPayment } = require('../paymentIdempotency');
const { queueSheetSync } = require('../services/googleSheets');

const router = express.Router();

function verifyWebhookSignature(body, signature, secret) {
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
  // SEC-019: constant-time — a byte-by-byte `===` on an HMAC leaks its
  // prefix through timing.
  return safeCompare(expected, signature);
}

function createWebhookRouter(io) {
  router.post('/webhooks/razorpay', express.raw({ type: 'application/json' }), async (req, res) => {
    try {
      const signature = req.headers['x-razorpay-signature'];
      if (!signature) {
        console.warn('[Webhook] Missing Razorpay signature header');
        return res.status(400).json({ error: 'Missing signature' });
      }

      // Phase 9.1 — production bug fix. `express.raw` delivers the body as a
      // Buffer; the old code only JSON-parsed when `typeof rawBody === 'string'`
      // and otherwise assigned the Buffer itself to `payload`, so
      // `payload.event` was always undefined and every production webhook
      // silently no-op'd (collegeId resolution and event dispatch never ran).
      // Always parse from the string form.
      const rawBody = req.body;
      const bodyStr = Buffer.isBuffer(rawBody)
        ? rawBody.toString('utf8')
        : typeof rawBody === 'string'
          ? rawBody
          : JSON.stringify(rawBody);

      let payload;
      try {
        payload = JSON.parse(bodyStr);
      } catch {
        return res.status(400).json({ error: 'Invalid JSON' });
      }

      const db = getDB();
      // Phase 9.3 — refund events carry no payment entity; the college note
      // lives on the refund entity (stamped at refund initiation).
      const collegeIdNote = payload.payload?.payment?.entity?.notes?.collegeId
        || payload.payload?.refund?.entity?.notes?.collegeId;

      // Phase 9.1 — fail closed for college webhooks. The college is taken
      // from the (unsigned) notes field, so an event WITH a collegeId must be
      // validated against THAT college's webhook secret. Falling back to the
      // platform secret when the college config is missing or undecryptable
      // was a confused-deputy: whoever holds the platform secret could forge
      // any college's events. The platform secret remains the verifier only
      // for events with no collegeId note (platform subscriptions).
      let webhookSecret;

      if (collegeIdNote) {
        const collegeIdOid = oid(collegeIdNote);
        const query = collegeIdOid ? { $or: [{ collegeId: collegeIdOid }, { collegeId: collegeIdNote }] } : { collegeId: collegeIdNote };
        const config = await db.collection('payment_configs').findOne(query);
        if (!config || !config.webhookSecret) {
          console.warn(`[Webhook] No webhook secret configured for college ${collegeIdNote}`);
          return res.status(400).json({ error: 'No webhook secret' });
        }
        try {
          webhookSecret = decrypt(config.webhookSecret);
        } catch {
          console.warn('[Webhook] Failed to decrypt webhook secret for college:', collegeIdNote);
          return res.status(400).json({ error: 'No webhook secret' });
        }
      } else {
        webhookSecret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
      }

      if (!webhookSecret) {
        console.warn('[Webhook] No webhook secret configured');
        return res.status(400).json({ error: 'No webhook secret' });
      }

      const isValid = verifyWebhookSignature(bodyStr, signature, webhookSecret);
      if (!isValid) {
        console.error('[Webhook] Invalid signature');
        return res.status(403).json({ error: 'Invalid signature' });
      }

      const event = payload.event;
      const payment = payload.payload?.payment?.entity;

      console.log(`[Webhook] Received event: ${event}, payment: ${payment?.id}`);

      const resolvedCollegeId = collegeIdNote
        ? (oid(collegeIdNote) || collegeIdNote)
        : null;

      // Replay/dispute audit trail (collection indexed since Phase 1 but
      // never written). Phase 10.3: the write is AWAITED so the row is
      // guaranteed to exist once the request returns (a fire-and-forget
      // insert could still be in flight when the client gets its 200,
      // which is exactly what a replay investigation needs to rely on) —
      // it is still non-fatal, so a log failure can never fail the webhook
      // (a failed log must not make Razorpay retry a payment we already
      // processed).
      await db.collection('webhook_logs').insertOne({
        collegeId: resolvedCollegeId,
        event,
        paymentId: payment?.id || null,
        orderId: payment?.order_id || null,
        createdAt: nowIso(),
      }).catch(() => {});

      if (event === 'payment.captured') {
        await handlePaymentCaptured(db, payment, io, resolvedCollegeId);
      } else if (event === 'payment.failed') {
        await handlePaymentFailed(db, payment, io, resolvedCollegeId);
      } else if (event === 'payment.authorized') {
        console.log(`[Webhook] Payment authorized: ${payment?.id}`);
      } else if (event === 'refund.processed' || event === 'refund.created' || event === 'refund.failed') {
        // Phase 9.3 — refund completion (and out-of-band refunds). The state
        // transition is idempotent by construction (same values re-applied).
        await handleRefund(db, payload.payload?.refund?.entity, event, io);
      }

      res.json({ ok: true });
    } catch (e) {
      console.error('[Webhook] Error processing webhook:', e);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

async function handlePaymentCaptured(db, payment, io, collegeId) {
  if (!payment || !payment.id) return;

  // Phase 9.1 — exactly-once processing. The old check-then-insert
  // (`findOne({razorpayPaymentId})`) has a race window and no unique index
  // behind it, so a retried webhook racing a client verify could record one
  // payment as two ledger rows. The claim (paymentId as _id) closes it.
  const claimed = await claimPayment(db, { paymentId: payment.id, collegeId, source: 'webhook' });
  if (!claimed) {
    console.log(`[Webhook] Payment ${payment.id} already processed`);
    return;
  }

  const notes = payment.notes || {};

  // Canteen wallet top-ups are confirmed here as well, so a payment completed in
  // Razorpay credits the wallet even if the client never called /wallet/topup/verify
  // (the mobile flow returns `openedExternal` and cannot supply a signature).
  // creditWallet claims the order atomically, so the two paths never both credit.
  if (notes.purpose === 'canteen_wallet_topup' && notes.userId) {
    const credited = await creditWallet({
      userId: String(notes.userId),
      collegeId: collegeId || null,
      amountRupees: Number(payment.amount) / 100,
      description: `Wallet Top-up (${payment.id})`,
      orderId: payment.order_id,
      paymentId: payment.id,
    });

    if (credited.credited && io) {
      io.to(roomForUser(String(notes.userId))).emit('wallet:update', { source: 'razorpay-webhook' });
      console.log(`[Webhook] Credited ₹${credited.transaction.amount} to wallet of ${notes.userId}`);
    } else if (!credited.credited) {
      console.log(`[Webhook] Wallet top-up ${payment.order_id} skipped: ${credited.reason}`);
    }
    return;
  }

  // Phase 9.5 — platform subscriptions confirmed here as well, so a payment
  // completed in Razorpay activates the plan even when the client never
  // reaches /subscription/verify (mobile flow, browser closed mid-checkout).
  // The claim above already deduped replays; expire-then-insert mirrors the
  // verify route so both paths leave the same record.
  if (notes.purpose === 'erp_subscription' && notes.userId) {
    const userId = oid(notes.userId);
    const user = await db.collection('users').findOne({ _id: userId });
    if (user) {
      await db.collection('subscriptions').updateMany(
        { userId, status: 'active' },
        { $set: { status: 'expired' } }
      );
      const now = new Date();
      const end = new Date(now);
      end.setMonth(end.getMonth() + 1);
      await db.collection('subscriptions').insertOne({
        userId,
        collegeId: user.collegeId ? oid(user.collegeId) : null,
        plan: notes.plan || 'basic',
        status: 'active',
        startDate: now.toISOString(),
        endDate: end.toISOString(),
        amount: payment.amount,
        razorpayOrderId: payment.order_id,
        razorpayPaymentId: payment.id,
        createdAt: nowIso(),
      });

      const notification = {
        audience: 'individual',
        title: 'Subscription Activated',
        body: `Your ${notes.plan || 'basic'} plan is now active.`,
        recipientIds: [userId],
        readBy: [],
        createdAt: nowIso(),
      };
      await db.collection('notifications').insertOne(notification);
      if (io) io.to(roomForUser(userId)).emit('notifications:update', notification);
      console.log(`[Webhook] Subscription activated for ${notes.userId}`);
    }
    return;
  }

  const feeId = notes.feeId;

  if (feeId) {
    const feeFilter = { _id: oid(feeId) };
    if (collegeId) feeFilter.collegeId = collegeId;
    const fee = await db.collection('fees').findOne(feeFilter);
    if (fee && fee.status !== 'paid') {
      await db.collection('fees').updateOne(
        feeFilter,
        { $set: { status: 'paid', updatedAt: nowIso() } }
      );

      const paymentRecord = {
        collegeId: collegeId || fee.collegeId || null,
        studentId: fee.userId,
        feeId: fee._id,
        amount: payment.amount,
        currency: payment.currency || 'INR',
        feeType: fee.type,
        razorpayOrderId: payment.order_id,
        razorpayPaymentId: payment.id,
        razorpaySignature: null,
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
          collegeId: collegeId || fee.collegeId || null,
          type: 'fee_payment',
          row: {
            timestamp: paymentRecord.paidAt,
            studentName: student?.name || null,
            studentCode: student?.studentCode || null,
            receiptNo: paymentRecord.receipt,
            amount: Number(payment.amount || 0) / 100,
            mode: 'razorpay',
            status: paymentRecord.status,
            term: fee.semester || null,
          },
        });
      })().catch(() => {});

      const receipt = {
        feeId: fee._id,
        userId: fee.userId,
        collegeId: collegeId || fee.collegeId || null,
        amount: payment.amount,
        razorpayPaymentId: payment.id,
        date: nowIso(),
        createdAt: nowIso(),
      };
      const receiptResult = await db.collection('payment_receipts').insertOne(receipt);

      const notification = {
        audience: 'individual',
        title: 'Payment Confirmed',
        body: `Your payment of ₹${payment.amount / 100} for ${fee.type} has been confirmed.`,
        recipientIds: [fee.userId],
        readBy: [],
        collegeId: collegeId || fee.collegeId || null,
        createdAt: nowIso(),
      };
      const notifResult = await db.collection('notifications').insertOne(notification);

      if (io) {
        io.to(roomForUser(fee.userId)).emit('notifications:update', notification);
        io.to(roomForUser(fee.userId)).emit('fees:update', { feeId: String(fee._id), status: 'paid' });
        io.to(roomForUser(fee.userId)).emit('payments:update', { receiptId: String(receiptResult.insertedId) });
      }

      console.log(`[Webhook] Fee ${feeId} marked as paid via webhook`);
    }
  }
}

async function handleRefund(db, refund, event, io) {
  if (!refund || !refund.payment_id) return;

  console.log(`[Webhook] ${event}: ${refund.id} for payment ${refund.payment_id}`);

  const payment = await db.collection('fee_payments').findOne({ razorpayPaymentId: refund.payment_id });
  if (!payment) {
    console.warn(`[Webhook] Refund for an unknown payment ${refund.payment_id} — ignored`);
    return;
  }

  const now = nowIso();
  let refundStatus;
  if (event === 'refund.processed') {
    refundStatus = 'processed';
    await db.collection('fee_payments').updateOne(
      { _id: payment._id },
      { $set: { refundId: refund.id || payment.refundId || null, refundStatus, refundedAt: now, updatedAt: now } }
    );
  } else if (event === 'refund.failed') {
    refundStatus = 'failed';
    await db.collection('fee_payments').updateOne(
      { _id: payment._id },
      { $set: { refundId: refund.id || payment.refundId || null, refundStatus, updatedAt: now } }
    );
  } else {
    // refund.created — never clobber a terminal state with a late replay.
    if (payment.refundStatus === 'processed' || payment.refundStatus === 'failed') return;
    refundStatus = 'created';
    await db.collection('fee_payments').updateOne(
      { _id: payment._id },
      { $set: { refundId: refund.id || payment.refundId || null, refundStatus, updatedAt: now } }
    );
  }

  if (payment.studentId) {
    io && io.to(roomForUser(payment.studentId)).emit('payments:update', {
      feePaymentId: String(payment._id),
      refundStatus,
    });
  }
}

async function handlePaymentFailed(db, payment, io, collegeId) {
  if (!payment || !payment.id) return;

  console.log(`[Webhook] Payment failed: ${payment.id}, error: ${payment.error_description}`);

  const notes = payment.notes || {};
  const feeId = notes.feeId;

  if (feeId) {
    const notification = {
      audience: 'individual',
      title: 'Payment Failed',
      body: `Your payment for fee failed: ${payment.error_description || 'Unknown error'}. Please try again.`,
      recipientIds: [notes.userId ? oid(notes.userId) : null].filter(Boolean),
      readBy: [],
      createdAt: nowIso(),
    };
    const notifResult = await db.collection('notifications').insertOne(notification);

    if (io && notes.userId) {
      io.to(roomForUser(notes.userId)).emit('notifications:update', notification);
    }
  }
}

module.exports = { createWebhookRouter };
