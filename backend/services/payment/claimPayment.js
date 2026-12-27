const { ProcessedPayment } = require('../../models/PaymentUnified');
const { oid } = require('../../utils/androidHelpers');

/**
 * Atomically claim a Razorpay paymentId before mutating ledger rows.
 * Concurrent client verify and webhook calls race safely against the unique index.
 * @returns {Promise<boolean>} true if newly claimed, false if already processed
 */
async function claimPayment(paymentId, { collegeId = null, source = 'verify' } = {}) {
  if (!paymentId) return false;
  try {
    await ProcessedPayment.create({
      paymentId: String(paymentId),
      collegeId: oid(collegeId) || collegeId || null,
      source: String(source || 'verify'),
    });
    return true;
  } catch (err) {
    if (err && err.code === 11000) {
      return false;
    }
    throw err;
  }
}

async function releasePaymentClaim(paymentId) {
  if (!paymentId) return false;
  try {
    await ProcessedPayment.deleteOne({ paymentId: String(paymentId) });
    return true;
  } catch (err) {
    return false;
  }
}

module.exports = { claimPayment, releasePaymentClaim };
