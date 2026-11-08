// Payment idempotency claim.
//
// A Razorpay payment id must be recorded exactly once, no matter which path
// confirms it first — the client's verify call, or a webhook (Razorpay
// retries webhooks, and a user may also re-submit). The claim is a document
// whose `_id` IS the payment id, so uniqueness comes from the primary-key
// index: no extra unique index (hence no migration risk on prod data that
// may already hold duplicates) and no check-then-insert race.
//
// Returns true when this call won the claim, false when the payment was
// already processed (duplicate key). Callers MUST verify the Razorpay
// signature BEFORE claiming, so a forged request cannot burn a payment id.

const { nowIso } = require('./utils');

/**
 * @param {import('mongodb').Db} db
 * @param {object} opts
 * @param {string} opts.paymentId   Razorpay payment id (`pay_…`)
 * @param {*}      opts.collegeId   college the payment belongs to (audit)
 * @param {string} opts.source      'webhook' | 'fees/verify' | 'college-payments/verify'
 * @returns {Promise<boolean>} true if newly claimed, false if duplicate
 */
async function claimPayment(db, { paymentId, collegeId, source }) {
  if (!paymentId) return false;
  try {
    await db.collection('processed_payments').insertOne({
      _id: String(paymentId),
      collegeId: collegeId || null,
      source,
      createdAt: nowIso(),
    });
    return true;
  } catch (e) {
    if (e && e.code === 11000) return false; // duplicate key => already processed
    throw e;
  }
}

module.exports = { claimPayment };
