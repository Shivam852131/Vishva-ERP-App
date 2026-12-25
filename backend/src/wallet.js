const { getDB, oid } = require('./db');
const { nowIso } = require('./utils');

// Every wallet starts with this credit. Unchanged from the original behaviour so
// existing balances are not affected.
const OPENING_BALANCE = 500;

async function getWalletBalance(db, userId) {
  const txs = await db.collection('wallet_transactions').find({ userId }).toArray();
  return txs.reduce(
    (sum, tx) => (tx.type === 'credit' ? sum + Number(tx.amount) : sum - Number(tx.amount)),
    OPENING_BALANCE,
  );
}

// Credits a canteen wallet for a completed top-up exactly once.
//
// `orderId` ties the credit to a `wallet_topup_orders` record. Claiming that
// record (status 'created' -> 'completed') is an atomic compare-and-set, so the
// client's /wallet/topup/verify call and the Razorpay `payment.captured` webhook
// can both arrive and only one of them will credit. If no orderId is supplied the
// credit is unconditional — callers must then guarantee their own idempotency.
async function creditWallet({ userId, collegeId = null, amountRupees, description, orderId = null, paymentId = null }) {
  const amount = Number(amountRupees);
  if (!userId || !Number.isFinite(amount) || amount <= 0) {
    return { credited: false, reason: 'invalid-amount' };
  }

  const db = getDB();

  if (orderId) {
    const claim = await db.collection('wallet_topup_orders').updateOne(
      { orderId, status: 'created' },
      { $set: { status: 'completed', razorpayPaymentId: paymentId, completedAt: nowIso() } },
    );
    if (claim.modifiedCount === 0) return { credited: false, reason: 'already-processed' };
  }

  const transaction = {
    _id: oid(),
    userId: String(userId),
    collegeId: collegeId || null,
    amount,
    type: 'credit',
    description,
    topupOrderId: orderId,
    razorpayPaymentId: paymentId,
    createdAt: nowIso(),
  };
  await db.collection('wallet_transactions').insertOne(transaction);

  return { credited: true, transaction };
}

module.exports = { OPENING_BALANCE, getWalletBalance, creditWallet };
