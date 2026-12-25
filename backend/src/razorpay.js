const crypto = require('crypto');

// Razorpay signs `order_id|payment_id` with the college's key secret.
// Shared by fees.js and canteen.js so the check lives in one place.
// Comparison is constant-time (SEC-019).
function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', String(secret)).update(`${orderId}|${paymentId}`).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = { verifyRazorpaySignature };
