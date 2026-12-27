const express = require('express');
const PDFDocument = require('pdfkit');
const asyncHandler = require('../middleware/asyncHandler');
const { protect } = require('../middleware/auth');
const { authorize, requireCollegeAccess, collegeFilter, canonicalRole, isSuperAdmin } = require('../middleware/rbac');
const Fee = require('../models/Fee');
const College = require('../models/College');
const User = require('../models/User');
const PaymentConfig = require('../models/PaymentConfig');
const Subscription = require('../models/Subscription');
const { Notification } = require('../models/Communication');
const { FeePayment, PaymentReceipt, WebhookLog } = require('../models/PaymentUnified');
const { SecurityAuditLog, recordSecurityAudit } = require('../models/SecurityAuditLog');
const {
  confirmRazorpayPayment,
  getPlatformRazorpayConfig,
  getCollegeRazorpayConfig,
  getCollegeRazorpay,
  verifyRazorpaySignature,
} = require('../services/razorpayService');
const { claimPayment, releasePaymentClaim } = require('../services/payment/claimPayment');
const { oid, bothForms, nowIso, paginationParams, sendErr, sendList } = require('../utils/androidHelpers');

const FEE_TYPES_ALLOWED = new Set([
  'tuition', 'hostel', 'transport', 'library', 'lab', 'exam', 'development', 'exam-retake', 'sports', 'other',
]);

function normalizeFeeType(raw) {
  const val = String(raw || 'tuition').trim().toLowerCase();
  return FEE_TYPES_ALLOWED.has(val) ? val : 'other';
}

function feeAmountInPaise(fee) {
  const amt = Number(fee?.amount || 0);
  if (!Number.isFinite(amt) || amt <= 0) return 0;
  return fee.amountUnit === 'paise' ? Math.round(amt) : Math.round(amt * 100);
}

function serializeFee(doc) {
  return {
    ...doc,
    id: String(doc._id),
    userId: doc.userId ? String(doc.userId) : doc.studentId ? String(doc.studentId) : null,
    studentId: doc.studentId ? String(doc.studentId) : doc.userId ? String(doc.userId) : null,
    collegeId: doc.collegeId ? String(doc.collegeId) : null,
    type: doc.type || doc.feeType || 'tuition',
    feeType: doc.feeType || 'tuition',
    receiptId: doc.receiptId ? String(doc.receiptId) : null,
  };
}

function configSummary(config) {
  if (!config) {
    return { configured: false, status: 'not_configured', mode: null, keyId: null, hasWebhookSecret: false };
  }
  const key = String(config.keyId || '');
  const masked = key.length >= 8 ? `${key.slice(0, 8)}****` : '****';
  return {
    configured: true,
    status: config.status || 'active',
    mode: config.mode || 'test',
    keyId: masked,
    hasWebhookSecret: Boolean(config.webhookSecret),
  };
}

const FINANCE_ADMIN_ROLES = ['college_admin', 'super_admin', 'accountant'];

// ── 1. Fees Android Router (mounted inside routes/fee.js BEFORE /:id) ──────
const feesAndroidRouter = express.Router();

feesAndroidRouter.get('/me', asyncHandler(async (req, res) => {
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
  const cf = collegeFilter(req);
  const uids = bothForms([req.user._id]);
  const filter = { ...cf, $or: [{ userId: { $in: uids } }, { studentId: { $in: uids } }] };
  const [rows, total] = await Promise.all([
    Fee.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Fee.countDocuments(filter),
  ]);
  return sendList(res, req, rows.map(serializeFee), total, 'fees');
}));

feesAndroidRouter.get('/my', asyncHandler(async (req, res) => {
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
  const cf = collegeFilter(req);
  const uids = bothForms([req.user._id]);
  const filter = { ...cf, $or: [{ userId: { $in: uids } }, { studentId: { $in: uids } }] };
  const [rows, total] = await Promise.all([
    Fee.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Fee.countDocuments(filter),
  ]);
  return sendList(res, req, rows.map(serializeFee), total, 'fees');
}));

feesAndroidRouter.get('/all', authorize(...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
  const filter = { ...collegeFilter(req) };
  if (req.query.status) filter.status = String(req.query.status);
  const [rows, total] = await Promise.all([
    Fee.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Fee.countDocuments(filter),
  ]);
  return sendList(res, req, rows.map(serializeFee), total, 'fees');
}));

feesAndroidRouter.post('/create', authorize(...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const studentId = oid(body.userId || body.studentId || body.student_id);
  const collegeId = oid(req.collegeId || req.user.collegeId || body.collegeId);
  if (!studentId || !collegeId) return sendErr(res, req, 'userId and collegeId are required.', 400);
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return sendErr(res, req, 'Valid amount is required.', 400);

  const rawType = body.type || body.feeType || 'tuition';
  const fee = await Fee.create({
    collegeId,
    studentId,
    userId: studentId,
    feeType: normalizeFeeType(rawType),
    type: String(rawType),
    amount,
    amountUnit: body.amountUnit || (req.clientDialect === 'android' ? 'paise' : 'INR'),
    dueDate: body.dueDate ? new Date(body.dueDate) : new Date(Date.now() + 30 * 86400000),
    semester: body.semester || '1',
    academicYear: body.academicYear || undefined,
    status: 'pending',
  });
  return res.status(201).json({ ok: true, fee: serializeFee(fee.toObject()) });
}));

feesAndroidRouter.post('/pay', asyncHandler(async (req, res) => {
  const feeId = oid(req.body?.feeId || req.body?.fee_id);
  if (!feeId) return sendErr(res, req, 'Fee ID is required.', 400);

  const cf = collegeFilter(req);
  const fee = await Fee.findOne({ _id: feeId, ...cf });
  if (!fee) return sendErr(res, req, 'Fee not found', 404);

  const ownerId = fee.userId || fee.studentId;
  if (canonicalRole(req.user.role) === 'student' && ownerId && String(ownerId) !== String(req.user._id)) {
    return sendErr(res, req, 'You are not authorized to pay another student fee.', 403);
  }
  if (fee.status === 'paid') {
    return sendErr(res, req, 'Fee is already paid.', 400);
  }

  const targetCollegeId = oid(fee.collegeId || req.collegeId || req.user.collegeId);
  let config;
  try {
    config = await getCollegeRazorpayConfig(targetCollegeId, { allowPlatformFallback: false });
  } catch (err) {
    return sendErr(res, req, err.message, err.statusCode || 400);
  }

  const amountPaise = feeAmountInPaise(fee);
  if (amountPaise <= 0) return sendErr(res, req, 'Invalid fee amount.', 400);

  let order;
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true') {
    order = { id: `order_test_${Date.now()}_${String(fee._id).slice(-6)}`, amount: amountPaise, currency: 'INR' };
  } else {
    const client = await getCollegeRazorpay(targetCollegeId);
    order = await client.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `fee_${String(fee._id).slice(-8)}_${Date.now()}`,
      notes: { feeId: String(fee._id), collegeId: String(targetCollegeId), feeType: fee.type || fee.feeType || 'fee' },
    });
  }

  fee.razorpayOrderId = order.id;
  await fee.save();

  return res.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency || 'INR',
    keyId: config.keyId,
  });
}));

feesAndroidRouter.post('/verify', asyncHandler(async (req, res) => {
  const { feeId, razorpayPaymentId, razorpayOrderId, razorpaySignature } = req.body || {};
  const feeOid = oid(feeId);
  if (!feeOid || !razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
    return sendErr(res, req, 'Missing required payment verification fields.', 400);
  }

  const cf = collegeFilter(req);
  const fee = await Fee.findOne({ _id: feeOid, ...cf });
  if (!fee) return sendErr(res, req, 'Fee not found', 404);

  const ownerId = fee.userId || fee.studentId;
  if (canonicalRole(req.user.role) === 'student' && ownerId && String(ownerId) !== String(req.user._id)) {
    return sendErr(res, req, 'You are not authorized to verify another student fee.', 403);
  }

  if (!fee.razorpayOrderId || String(fee.razorpayOrderId) !== String(razorpayOrderId)) {
    return sendErr(res, req, 'Payment order does not match this fee.', 400);
  }

  const targetCollegeId = oid(fee.collegeId || req.collegeId || req.user.collegeId);
  let config;
  try {
    config = await getCollegeRazorpayConfig(targetCollegeId, { allowPlatformFallback: false });
  } catch (err) {
    return sendErr(res, req, err.message, err.statusCode || 400);
  }

  const isValid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, config.keySecret);
  if (!isValid) {
    return sendErr(res, req, 'Payment signature verification failed. Payment may be tampered with.', 403);
  }

  const amountPaise = feeAmountInPaise(fee);
  if (!(process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true')) {
    const confirmation = await confirmRazorpayPayment({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      expectedAmount: amountPaise / 100,
      currency: 'INR',
      collegeId: targetCollegeId,
    });
    if (confirmation.localStatus !== 'captured') {
      return sendErr(res, req, 'Payment has not been captured by Razorpay.', 400);
    }
    if (confirmation.payment?.currency && confirmation.payment.currency.toUpperCase() !== 'INR') {
      return sendErr(res, req, 'Payment currency mismatch.', 400);
    }
  }

  const claimed = await claimPayment(razorpayPaymentId, { collegeId: targetCollegeId, source: 'fees/verify' });
  if (!claimed) {
    const existingReceipt = await PaymentReceipt.findOne({ razorpayPaymentId }).lean();
    if (existingReceipt) return res.json({ ...existingReceipt, ok: true, alreadyProcessed: true });
    return res.json({ ok: true, alreadyProcessed: true });
  }

  const receiptCode = `fee_${String(fee._id).slice(-8)}_${Date.now()}`;
  let fp;
  let receipt;
  try {
    fp = await FeePayment.create({
      feePaymentId: razorpayPaymentId,
      collegeId: targetCollegeId,
      studentId: ownerId,
      feeId: fee._id,
      amount: amountPaise,
      currency: 'INR',
      feeType: fee.type || fee.feeType || 'tuition',
      academicYear: fee.semester || '',
      razorpayOrderId,
      razorpayPaymentId,
      status: 'captured',
      receipt: receiptCode,
      paidAt: nowIso(),
    });

    receipt = await PaymentReceipt.create({
      collegeId: targetCollegeId,
      feeId: fee._id,
      userId: ownerId,
      amount: amountPaise,
      razorpayPaymentId,
      receiptNo: receiptCode,
    });

    await Fee.updateOne(
      { _id: fee._id, ...cf },
      {
        $set: {
          status: 'paid',
          paidAmount: fee.amount,
          paidDate: new Date(),
          paymentMethod: 'online',
          receiptNo: receiptCode,
          receiptId: receipt._id,
        },
      }
    );
  } catch (err) {
    await releasePaymentClaim(razorpayPaymentId);
    throw err;
  }

  if (req.io && ownerId) {
    req.io.to(`user:${ownerId}`).emit('fees:update', { feeId: String(fee._id), status: 'paid' });
    req.io.to(`user:${ownerId}`).emit('payments:update', { receiptId: String(receipt._id), feePaymentId: String(fp._id) });
  }

  return res.json({
    ok: true,
    receipt,
    feePayment: fp,
    id: String(receipt._id),
  });
}));

feesAndroidRouter.post('/:id/remind', authorize(...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const feeId = oid(req.params.id);
  const fee = feeId ? await Fee.findOne({ _id: feeId, ...collegeFilter(req) }).lean() : null;
  if (!fee) return sendErr(res, req, 'Fee not found.', 404);
  const targetUser = fee.userId || fee.studentId;
  if (targetUser) {
    await Notification.create({
      userId: targetUser,
      collegeId: fee.collegeId,
      title: 'Fee Payment Reminder',
      body: `Reminder: your ${fee.type || fee.feeType || 'tuition'} fee is due.`,
      type: 'fee',
      metadata: { feeId: String(fee._id) },
    }).catch(() => {});
  }
  return res.json({ ok: true, message: 'Reminder sent.' });
}));

feesAndroidRouter.get('/receipts', asyncHandler(async (req, res) => {
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
  const cf = collegeFilter(req);
  const canon = canonicalRole(req.user.role);
  const filter = { ...cf };
  if (!FINANCE_ADMIN_ROLES.includes(canon)) {
    filter.userId = { $in: bothForms([req.user._id]) };
  }
  const [rows, total] = await Promise.all([
    PaymentReceipt.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    PaymentReceipt.countDocuments(filter),
  ]);
  return sendList(res, req, rows.map((r) => ({ ...r, id: String(r._id) })), total, 'receipts');
}));

feesAndroidRouter.get('/receipts/:id/pdf', asyncHandler(async (req, res) => {
  const rid = oid(req.params.id);
  const receipt = rid ? await PaymentReceipt.findById(rid).lean() : null;
  if (!receipt) return sendErr(res, req, 'Receipt not found.', 404);

  const canon = canonicalRole(req.user.role);
  const isOwner = receipt.userId != null && String(receipt.userId) === String(req.user._id);
  const sameCol = isSuperAdmin(req.user) || (receipt.collegeId && String(receipt.collegeId) === String(req.collegeId || req.user.collegeId));
  const isFinanceManager = FINANCE_ADMIN_ROLES.includes(canon);
  if (!isOwner && !(isFinanceManager && sameCol)) {
    return sendErr(res, req, 'Receipt not found.', 404);
  }

  const [student, fee, college] = await Promise.all([
    receipt.userId ? User.findById(oid(receipt.userId)).select('name').lean() : null,
    receipt.feeId ? Fee.findById(oid(receipt.feeId)).lean() : null,
    receipt.collegeId ? College.findById(oid(receipt.collegeId)).select('name').lean() : null,
  ]);

  const refNo = receipt.receiptNo || String(receipt._id);
  const pdf = new PDFDocument({ size: 'A4', margin: 50 });
  res.type('application/pdf');
  res.set('Content-Disposition', `attachment; filename="receipt-${String(refNo).replace(/[^\w.-]+/g, '_')}.pdf"`);
  pdf.pipe(res);
  pdf.fontSize(20).text('Vishva ERP - Payment Receipt', { align: 'center' });
  pdf.moveDown(1);
  pdf.fontSize(12);
  [
    ['Receipt No.', refNo],
    ['Date', receipt.date || receipt.createdAt || ''],
    ['College', college?.name || '-'],
    ['Student', student?.name || String(receipt.userId || '-')],
    ['Fee type', fee?.type || fee?.feeType || 'fee'],
    ['Amount', `Rs ${(Number(receipt.amount || 0) / 100).toFixed(2)} INR`],
    ['Razorpay payment', receipt.razorpayPaymentId || '-'],
  ].forEach(([k, v]) => {
    pdf.text(`${k}: ${v}`);
    pdf.moveDown(0.3);
  });
  pdf.end();
}));

feesAndroidRouter.get('/reminders', asyncHandler(async (req, res) => {
  const uids = bothForms([req.user._id]);
  const cf = collegeFilter(req);
  const pendingFees = await Fee.find({
    ...cf,
    $or: [{ userId: { $in: uids } }, { studentId: { $in: uids } }],
    status: { $in: ['pending', 'partial', 'overdue'] },
  }).sort({ dueDate: 1 }).lean();
  const items = pendingFees.map(serializeFee);
  return sendList(res, req, items, items.length, 'reminders');
}));

feesAndroidRouter.get('/payments/all', authorize(...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
  const filter = { ...collegeFilter(req) };
  const [rows, total] = await Promise.all([
    FeePayment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    FeePayment.countDocuments(filter),
  ]);
  return sendList(res, req, rows.map((p) => ({ ...p, id: String(p._id) })), total, 'payments');
}));

feesAndroidRouter.post('/:id/refund', authorize(...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const pid = oid(req.params.id);
  const cf = collegeFilter(req);
  const existing = pid ? await FeePayment.findOne({ _id: pid, ...cf }) : null;
  if (!existing) return sendErr(res, req, 'Payment not found.', 404);

  if (existing.refundStatus === 'processed' || existing.refundStatus === 'created') {
    return res.json({
      ok: true,
      alreadyRefunded: true,
      refundId: existing.refundId || null,
      refundStatus: existing.refundStatus,
    });
  }
  if (existing.refundStatus === 'pending') {
    return sendErr(res, req, 'Refund is already in progress for this payment.', 409);
  }
  if (existing.status !== 'captured' && existing.status !== 'completed') {
    return sendErr(res, req, `Payments with status "${existing.status}" cannot be refunded.`, 400);
  }

  const refundAmount = req.body?.amount != null ? Number(req.body.amount) : Number(existing.amount);
  if (!Number.isInteger(refundAmount) || refundAmount <= 0) {
    return sendErr(res, req, 'Refund amount must be a positive integer (paise).', 400);
  }
  if (refundAmount > Number(existing.amount)) {
    return sendErr(res, req, 'Refund amount exceeds the payment amount.', 400);
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : '';

  const targetCollegeId = oid(existing.collegeId);
  try {
    await getCollegeRazorpayConfig(targetCollegeId, { allowPlatformFallback: false });
  } catch (err) {
    return sendErr(res, req, err.message, err.statusCode || 400);
  }

  // Atomically claim the refund lock to prevent concurrent double-refunds.
  const payment = await FeePayment.findOneAndUpdate(
    {
      _id: pid,
      ...cf,
      status: { $in: ['captured', 'completed'] },
      refundStatus: { $nin: ['pending', 'created', 'processed'] },
    },
    { $set: { refundStatus: 'pending' } },
    { new: true }
  );
  if (!payment) {
    return sendErr(res, req, 'Refund already initiated or processed.', 409);
  }

  let refundId;
  let refundStatus;
  try {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true') {
      refundId = `rfnd_test_${Date.now()}`;
      refundStatus = 'processed';
    } else {
      const client = await getCollegeRazorpay(targetCollegeId);
      const refund = await client.payments.refund(payment.razorpayPaymentId, {
        amount: refundAmount,
        notes: { reason, collegeId: String(targetCollegeId), feePaymentId: String(payment._id) },
      });
      refundId = refund.id;
      refundStatus = refund.status === 'processed' ? 'processed' : 'created';
    }
  } catch (err) {
    await FeePayment.updateOne({ _id: payment._id, refundStatus: 'pending' }, { $set: { refundStatus: null } });
    throw err;
  }

  payment.refundId = refundId;
  payment.refundAmount = refundAmount;
  payment.refundStatus = refundStatus;
  payment.refundReason = reason || null;
  payment.refundedAt = refundStatus === 'processed' ? nowIso() : null;
  await payment.save();

  if (refundStatus === 'processed' && payment.feeId) {
    const feeOid = oid(payment.feeId);
    const fee = feeOid ? await Fee.findOne({ _id: feeOid, ...cf }) : null;
    if (fee) {
      const refundInFeeUnit = fee.amountUnit === 'paise' ? refundAmount : refundAmount / 100;
      fee.paidAmount = Math.max(0, Number(fee.paidAmount || 0) - refundInFeeUnit);
      fee.status = fee.paidAmount <= 0 ? 'pending' : (fee.paidAmount >= fee.amount ? 'paid' : 'partial');
      await fee.save();
    }
  }

  await recordSecurityAudit(req, {
    action: 'payment_refund.initiate',
    collegeId: targetCollegeId,
    targetType: 'payment',
    targetId: String(payment._id),
    details: { refundId, refundAmount, fullRefund: refundAmount === Number(payment.amount), reason: reason || null },
  });

  return res.json({ ok: true, refundId, refundStatus, refundAmount });
}));

feesAndroidRouter.get('/reports/settlement', authorize(...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const collegeId = isSuperAdmin(req.user)
    ? oid(req.query.college_id || req.query.collegeId || req.collegeId || req.user.collegeId)
    : oid(req.collegeId || req.user.collegeId);
  if (!collegeId) return sendErr(res, req, 'College not found.', 404);

  const match = { collegeId: { $in: bothForms([collegeId]) } };
  const from = req.query.from ? new Date(req.query.from) : null;
  const to = req.query.to ? new Date(req.query.to) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    return sendErr(res, req, 'Invalid from/to date.', 400);
  }
  if (from || to) {
    match.createdAt = {};
    if (from) match.createdAt.$gte = from.toISOString();
    if (to) match.createdAt.$lte = to.toISOString();
  }

  const [agg] = await FeePayment.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        gross: { $sum: { $cond: [{ $in: ['$status', ['captured', 'completed']] }, '$amount', 0] } },
        count: { $sum: 1 },
        refunded: { $sum: { $cond: [{ $eq: ['$refundStatus', 'processed'] }, { $ifNull: ['$refundAmount', 0] }, 0] } },
        refunds: { $sum: { $cond: [{ $eq: ['$refundStatus', 'processed'] }, 1, 0] } },
      },
    },
  ]);

  const summary = agg || { gross: 0, count: 0, refunded: 0, refunds: 0 };
  return res.json({
    collegeId: String(collegeId),
    from: from ? from.toISOString() : null,
    to: to ? to.toISOString() : null,
    gross: summary.gross,
    refunded: summary.refunded,
    net: summary.gross - summary.refunded,
    payments: summary.count,
    refundCount: summary.refunds,
    currency: 'INR',
  });
}));

// ── 2. College Payments Router (/api/college-payments) ──────────────────────
const collegePaymentsRouter = express.Router();
collegePaymentsRouter.use(protect, requireCollegeAccess);

collegePaymentsRouter.post('/create-order', authorize('student', ...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const collegeId = oid(req.collegeId || req.user.collegeId);
  if (!collegeId) return sendErr(res, req, 'No college associated with your account.', 400);

  let config;
  try {
    config = await getCollegeRazorpayConfig(collegeId, { allowPlatformFallback: false });
  } catch (err) {
    return sendErr(res, req, err.message, err.statusCode || 400);
  }

  const { feeId, amount, currency = 'INR', feeType, academicYear, semester } = req.body || {};
  const isStudent = canonicalRole(req.user.role) === 'student';
  if (isStudent && !feeId) {
    return sendErr(res, req, 'Fee ID is required for student payments.', 400);
  }
  let resolvedAmount = Number(amount);
  let receiptFeeId = feeId || '';

  if (feeId) {
    const fOid = oid(feeId);
    const fee = fOid ? await Fee.findOne({ _id: fOid, ...collegeFilter(req) }) : null;
    if (!fee) return sendErr(res, req, 'Fee record not found.', 404);
    const owner = fee.userId || fee.studentId;
    if (isStudent && owner && String(owner) !== String(req.user._id)) {
      return sendErr(res, req, 'Forbidden.', 403);
    }
    if (fee.status === 'paid') {
      return sendErr(res, req, 'Fee is already paid.', 400);
    }
    resolvedAmount = feeAmountInPaise(fee);
    receiptFeeId = String(fee._id);
  }

  if (!Number.isFinite(resolvedAmount) || resolvedAmount <= 0) {
    return sendErr(res, req, 'Valid amount is required.', 400);
  }

  const receipt = `rcpt_${String(collegeId).slice(-8)}_${Date.now()}`;
  let order;
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true') {
    order = { id: `order_cp_test_${Date.now()}`, amount: Math.round(resolvedAmount), currency, receipt };
  } else {
    const client = await getCollegeRazorpay(collegeId);
    order = await client.orders.create({
      amount: Math.round(resolvedAmount),
      currency,
      receipt,
      notes: {
        collegeId: String(collegeId),
        feeId: receiptFeeId,
        feeType: feeType || '',
        academicYear: academicYear || '',
        semester: semester || '',
        studentId: String(req.user._id),
      },
    });
  }

  if (feeId && oid(feeId)) {
    await Fee.updateOne({ _id: oid(feeId), ...collegeFilter(req) }, { $set: { razorpayOrderId: order.id } });
  }

  return res.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency || currency,
    keyId: config.keyId,
    receipt: order.receipt || receipt,
  });
}));

collegePaymentsRouter.post('/verify', authorize('student', ...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const collegeId = oid(req.collegeId || req.user.collegeId);
  if (!collegeId) return sendErr(res, req, 'No college associated with your account.', 400);

  const { razorpayOrderId, razorpayPaymentId, razorpaySignature, feeId, amount, feeType, academicYear, semester } = req.body || {};
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return sendErr(res, req, 'Missing payment verification parameters.', 400);
  }

  const isStudent = canonicalRole(req.user.role) === 'student';
  const fOid = oid(feeId);
  if (isStudent && !fOid) {
    return sendErr(res, req, 'Fee ID is required for student payment verification.', 400);
  }

  const cf = collegeFilter(req);
  let fee = null;
  if (fOid) {
    fee = await Fee.findOne({ _id: fOid, ...cf });
    if (!fee) return sendErr(res, req, 'Fee record not found.', 404);
    const owner = fee.userId || fee.studentId;
    if (isStudent && (!owner || String(owner) !== String(req.user._id))) {
      return sendErr(res, req, 'You are not authorized to verify another student fee.', 403);
    }
    if (!fee.razorpayOrderId || String(fee.razorpayOrderId) !== String(razorpayOrderId)) {
      return sendErr(res, req, 'Payment order does not match this fee.', 400);
    }
  }

  let config;
  try {
    config = await getCollegeRazorpayConfig(collegeId, { allowPlatformFallback: false });
  } catch (err) {
    return sendErr(res, req, err.message, err.statusCode || 400);
  }

  const valid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, config.keySecret);
  if (!valid) {
    return sendErr(res, req, 'Payment verification failed. Invalid signature.', 403);
  }

  const resolvedAmount = fee ? feeAmountInPaise(fee) : Number(amount || 0);
  if (!Number.isFinite(resolvedAmount) || resolvedAmount <= 0) {
    return sendErr(res, req, 'Valid payment amount could not be determined.', 400);
  }

  if (!(process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true')) {
    const confirmation = await confirmRazorpayPayment({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      expectedAmount: resolvedAmount / 100,
      currency: 'INR',
      collegeId,
    });
    if (confirmation.localStatus !== 'captured') {
      return sendErr(res, req, 'Payment has not been captured by Razorpay.', 400);
    }
    if (confirmation.payment?.currency && confirmation.payment.currency.toUpperCase() !== 'INR') {
      return sendErr(res, req, 'Payment currency mismatch.', 400);
    }
  }

  const claimed = await claimPayment(razorpayPaymentId, { collegeId, source: 'college-payments/verify' });
  if (!claimed) {
    const existing = await FeePayment.findOne({ razorpayPaymentId }).lean();
    return res.json({ ok: true, alreadyProcessed: true, payment: existing || null });
  }

  const receiptCode = `rcpt_${String(collegeId).slice(-6)}_${Date.now()}`;
  let fp;
  try {
    if (fee) {
      fee.status = 'paid';
      fee.paidAmount = fee.amount;
      fee.paidDate = new Date();
      fee.paymentMethod = 'online';
      fee.receiptNo = fee.receiptNo || receiptCode;
      await fee.save();
    }

    fp = await FeePayment.create({
      feePaymentId: razorpayPaymentId,
      collegeId,
      studentId: fee ? (fee.userId || fee.studentId || req.user._id) : req.user._id,
      feeId: fOid || null,
      amount: resolvedAmount,
      currency: 'INR',
      feeType: fee ? (fee.type || fee.feeType || 'general') : (feeType || 'general'),
      academicYear: academicYear || '',
      semester: semester || '',
      orderId: razorpayOrderId,
      razorpayOrderId,
      razorpayPaymentId,
      status: 'captured',
      receipt: receiptCode,
      paidAt: nowIso(),
    });

    if (fOid) {
      await PaymentReceipt.create({
        collegeId,
        feeId: fOid,
        userId: fee ? (fee.userId || fee.studentId || req.user._id) : req.user._id,
        amount: resolvedAmount,
        razorpayPaymentId,
        receiptNo: receiptCode,
      });
    }
  } catch (err) {
    await releasePaymentClaim(razorpayPaymentId);
    throw err;
  }

  return res.json({ ok: true, verified: true, payment: fp, receipt: receiptCode });
}));

collegePaymentsRouter.get('/history', authorize('student', ...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 100 });
  const filter = { ...collegeFilter(req) };
  if (canonicalRole(req.user.role) === 'student') {
    filter.studentId = { $in: bothForms([req.user._id]) };
  }
  const [rows, total] = await Promise.all([
    FeePayment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    FeePayment.countDocuments(filter),
  ]);
  const items = rows.map((p) => ({
    id: p.feePaymentId || String(p._id),
    collegeId: String(p.collegeId),
    studentId: String(p.studentId),
    amount: p.amount,
    currency: p.currency,
    feeType: p.feeType,
    academicYear: p.academicYear,
    semester: p.semester,
    orderId: p.orderId || p.razorpayOrderId,
    razorpayPaymentId: p.razorpayPaymentId,
    status: p.status,
    receipt: p.receipt,
    paidAt: p.paidAt,
    createdAt: p.createdAt,
  }));
  return sendList(res, req, items, total, 'payments');
}));

collegePaymentsRouter.get('/stats', authorize(...FINANCE_ADMIN_ROLES), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const [totalPayments, agg, pendingFees] = await Promise.all([
    FeePayment.countDocuments(cf),
    FeePayment.aggregate([
      { $match: { ...cf, status: { $in: ['captured', 'completed'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Fee.countDocuments({ ...cf, status: 'pending' }),
  ]);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayPayments = await FeePayment.countDocuments({ ...cf, createdAt: { $gte: today.toISOString() } });
  return res.json({
    totalPayments,
    totalAmount: agg[0]?.total || 0,
    pendingFees,
    todayPayments,
  });
}));

// ── 3. Super Admin Payments Oversight (/api/admin/payments) ─────────────────
const adminPaymentsRouter = express.Router();
adminPaymentsRouter.use(protect, authorize('super_admin'));

adminPaymentsRouter.get('/colleges', asyncHandler(async (req, res) => {
  const [colleges, configs, totals] = await Promise.all([
    College.find({}).select('name code').lean(),
    PaymentConfig.find({}).lean(),
    FeePayment.aggregate([
      { $match: { status: { $in: ['captured', 'completed'] } } },
      { $group: { _id: { $toString: '$collegeId' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
  ]);
  const byCollege = new Map(configs.map((c) => [String(c.collegeId), c]));
  const totalMap = new Map(totals.map((t) => [t._id, { total: t.total, count: t.count }]));

  let rows = colleges.map((c) => {
    const cid = String(c._id);
    const t = totalMap.get(cid) || { total: 0, count: 0 };
    return {
      id: cid,
      name: c.name,
      code: c.code || null,
      ...configSummary(byCollege.get(cid) || null),
      capturedTotal: t.total,
      capturedCount: t.count,
    };
  });

  const search = String(req.query.search || '').trim().toLowerCase();
  if (search) {
    rows = rows.filter((r) => String(r.name || '').toLowerCase().includes(search) || String(r.code || '').toLowerCase().includes(search));
  }
  const status = String(req.query.status || 'all');
  if (status === 'configured') rows = rows.filter((r) => r.configured);
  else if (status === 'not_configured') rows = rows.filter((r) => !r.configured);
  else if (['active', 'inactive', 'error'].includes(status)) rows = rows.filter((r) => r.status === status);

  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 200 });
  return sendList(res, req, rows.slice(skip, skip + limit), rows.length, 'colleges');
}));

adminPaymentsRouter.get('/colleges/:id', asyncHandler(async (req, res) => {
  const cid = oid(req.params.id);
  const college = cid ? await College.findById(cid).select('name code').lean() : null;
  if (!college) return sendErr(res, req, 'College not found.', 404);

  const cidForms = bothForms([cid]);
  const [config, agg, webhookLogs, auditRows, pendingFees] = await Promise.all([
    PaymentConfig.findOne({ collegeId: cid }).lean(),
    FeePayment.aggregate([
      { $match: { collegeId: { $in: cidForms }, status: { $in: ['captured', 'completed'] } } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    WebhookLog.find({ collegeId: { $in: cidForms } }).sort({ createdAt: -1 }).limit(10).lean(),
    SecurityAuditLog.find({ collegeId: { $in: cidForms }, action: /^payment_config\./ }).sort({ createdAt: -1 }).limit(10).lean(),
    Fee.countDocuments({ collegeId: { $in: cidForms }, status: 'pending' }),
  ]);

  const t = agg[0] || { total: 0, count: 0 };
  return res.json({
    college: { id: String(college._id), name: college.name, code: college.code || null },
    payment: configSummary(config),
    metrics: { capturedTotal: t.total, capturedCount: t.count, pendingFees },
    recentWebhooks: webhookLogs.map((w) => ({
      event: w.event,
      paymentId: w.razorpayPaymentId || null,
      orderId: w.razorpayOrderId || null,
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
}));

adminPaymentsRouter.post('/colleges/:id/toggle', asyncHandler(async (req, res) => {
  const cid = oid(req.params.id);
  const college = cid ? await College.findById(cid).lean() : null;
  if (!college) return sendErr(res, req, 'College not found.', 404);

  const config = await PaymentConfig.findOne({ collegeId: cid });
  if (!config) return sendErr(res, req, 'No payment configuration for this college.', 404);
  if (typeof req.body?.enabled !== 'boolean') return sendErr(res, req, 'Boolean "enabled" is required.', 400);

  const from = config.status || 'inactive';
  config.status = req.body.enabled ? 'active' : 'inactive';
  await config.save();

  await recordSecurityAudit(req, {
    action: 'payment_config.toggle',
    collegeId: cid,
    targetType: 'payment_config',
    targetId: String(config._id),
    details: { from, to: config.status },
  });

  return res.json({ ok: true, status: config.status });
}));

adminPaymentsRouter.post('/colleges/:id/verify', asyncHandler(async (req, res) => {
  const cid = oid(req.params.id);
  const college = cid ? await College.findById(cid).lean() : null;
  if (!college) return sendErr(res, req, 'College not found.', 404);
  const config = await PaymentConfig.findOne({ collegeId: cid });
  if (!config) return sendErr(res, req, 'No payment configuration for this college.', 404);

  let ok = false;
  let msg = '';
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true') {
    const secrets = config.getDecryptedSecrets();
    ok = Boolean(secrets.keyId && secrets.keySecret);
  } else {
    try {
      const secrets = config.getDecryptedSecrets();
      const Razorpay = require('razorpay');
      const rzp = new Razorpay({ key_id: secrets.keyId, key_secret: secrets.keySecret });
      await rzp.orders.all({ count: 1 });
      ok = true;
    } catch (e) {
      msg = e.message;
    }
  }

  config.status = ok ? 'active' : 'error';
  await config.save();
  await recordSecurityAudit(req, {
    action: 'payment_config.verify',
    collegeId: cid,
    targetType: 'payment_config',
    targetId: String(config._id),
    details: { result: ok ? 'success' : 'failure', mode: config.mode || 'test' },
  });

  if (ok) return res.json({ ok: true, message: 'Razorpay connection successful.' });
  return sendErr(res, req, `Razorpay API error: ${msg || 'Verification failed'}`, 400);
}));

adminPaymentsRouter.delete('/colleges/:id/config', asyncHandler(async (req, res) => {
  const cid = oid(req.params.id);
  const college = cid ? await College.findById(cid).lean() : null;
  if (!college) return sendErr(res, req, 'College not found.', 404);
  const existing = await PaymentConfig.findOne({ collegeId: cid }).lean();
  await PaymentConfig.deleteOne({ collegeId: cid });

  await recordSecurityAudit(req, {
    action: 'payment_config.delete',
    collegeId: cid,
    targetType: 'payment_config',
    targetId: existing ? String(existing._id) : null,
    details: { existed: Boolean(existing), via: 'super_admin' },
  });

  return res.json({ ok: true, message: 'Payment configuration removed.' });
}));

// ── 4. Subscription Singular Alias (/api/subscription) ──────────────────────
// Routes ALL Android subscription purchases directly to the Platform Owner's
// (Super Admin's) Razorpay account via subscriptionService + razorpayService.
const subscriptionAliasRouter = express.Router();
const {
  getSafePlatformGatewayStatus,
} = require('../services/razorpayService');
const {
  getSubscriptionPlans,
  resolveSubscriptionTarget,
  serializeSubscription,
  createSubscriptionOrderForUser,
  verifyAndActivateSubscriptionPurchase,
} = require('../services/subscriptionService');

subscriptionAliasRouter.get('/plans', asyncHandler(async (req, res) => {
  const [plans, gateway] = await Promise.all([
    getSubscriptionPlans({ includeInactive: false }),
    getSafePlatformGatewayStatus(),
  ]);
  return res.json({
    ok: true,
    plans,
    ownerGateway: {
      configured: gateway.configured,
      enabled: gateway.enabled,
      status: gateway.status,
      mode: gateway.mode,
      accountLabel: gateway.accountLabel,
      ownerName: gateway.ownerName,
    },
  });
}));

subscriptionAliasRouter.get('/gateway-status', asyncHandler(async (req, res) => {
  const gateway = await getSafePlatformGatewayStatus();
  return res.json({
    ok: true,
    gateway: {
      configured: gateway.configured,
      enabled: gateway.enabled,
      status: gateway.status,
      mode: gateway.mode,
      accountLabel: gateway.accountLabel,
      ownerName: gateway.ownerName,
    },
  });
}));

subscriptionAliasRouter.use(protect);

subscriptionAliasRouter.get('/current', asyncHandler(async (req, res) => {
  const target = resolveSubscriptionTarget(req);
  let sub = await Subscription.findOne({
    ...target.ownerFilter,
    status: 'active',
  }).sort({ endDate: -1 }).lean();

  if (!sub && target.collegeId) {
    const col = await College.findById(target.collegeId).select('plan planExpiry').lean();
    if (col?.planExpiry && new Date(col.planExpiry) > new Date()) {
      sub = {
        id: null,
        collegeId: target.collegeId,
        plan: col.plan || 'basic',
        status: 'active',
        endDate: col.planExpiry,
        billingCycle: 'monthly',
        amount: 0,
        ownerGateway: true,
      };
    }
  }
  return res.json(sub ? serializeSubscription(sub) : null);
}));

subscriptionAliasRouter.get('/payments', asyncHandler(async (req, res) => {
  const target = resolveSubscriptionTarget(req);
  const Payment = require('../models/Payment');
  const rows = await Payment.find({
    ...target.ownerFilter,
    type: 'subscription',
  }).sort({ createdAt: -1 }).limit(30).lean();

  return res.json({
    ok: true,
    payments: rows.map((p) => ({
      id: String(p._id),
      plan: p.metadata?.plan || 'subscription',
      billingCycle: p.metadata?.billingCycle || 'monthly',
      amount: p.amount,
      currency: p.currency || 'INR',
      status: p.status === 'captured' ? 'success' : p.status,
      paymentId: p.razorpayPaymentId || p.receiptNo || String(p._id),
      receiptNo: p.receiptNo || null,
      ownerAccountLabel: p.metadata?.ownerAccountLabel || 'Vishva ERP Owner Account',
      date: p.createdAt,
    })),
  });
}));

subscriptionAliasRouter.post('/create-order', asyncHandler(async (req, res) => {
  const { plan, billingCycle = 'monthly', collegeId } = req.body || {};
  const result = await createSubscriptionOrderForUser(req, {
    planId: plan,
    billingCycle,
    collegeId,
  });

  return res.json({
    ok: true,
    orderId: result.order.id,
    amount: result.amountInPaise,
    amountInr: result.amount,
    currency: result.order.currency || 'INR',
    keyId: result.config.keyId,
    key: result.config.keyId,
    subscriptionId: String(result.subscription._id),
    plan: result.plan.id,
    billingCycle: result.billingCycle,
    mode: result.config.mode,
    ownerAccount: {
      label: result.config.accountLabel,
      name: result.config.ownerName,
    },
    prefill: {
      name: req.user?.name || '',
      email: req.user?.email || '',
      contact: req.user?.phone || '',
    },
  });
}));

subscriptionAliasRouter.post('/verify', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const razorpayOrderId = body.razorpayOrderId || body.razorpay_order_id;
  const razorpayPaymentId = body.razorpayPaymentId || body.razorpay_payment_id;
  const razorpaySignature = body.razorpaySignature || body.razorpay_signature;

  const result = await verifyAndActivateSubscriptionPurchase(req, {
    subscriptionId: body.subscriptionId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    plan: body.plan,
    billingCycle: body.billingCycle,
  });

  return res.json({
    ok: true,
    alreadyProcessed: Boolean(result.alreadyProcessed),
    subscription: result.subscription,
  });
}));

module.exports = {
  feesAndroidRouter,
  collegePaymentsRouter,
  adminPaymentsRouter,
  subscriptionAliasRouter,
};
