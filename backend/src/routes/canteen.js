const express = require('express');
const { getDB, oid } = require('../db');
const { requireCollegeAccess } = require('../auth');
const { sendError, nowIso, paginationParams, sendPaginated } = require('../utils');
const { verifyRazorpaySignature } = require('../razorpay');
const { getCollegePaymentConfig } = require('./payment-config');
const { getWalletBalance, creditWallet } = require('../wallet');

const router = express.Router();

const DEFAULT_MENU = [
  { id: '1', name: 'Veg Sandwich', category: 'Snacks', price: 50, available: true, imageUrl: '' },
  { id: '2', name: 'Masala Dosa', category: 'Breakfast', price: 70, available: true, imageUrl: '' },
  { id: '3', name: 'North Indian Thali', category: 'Meals', price: 120, available: true, imageUrl: '' },
  { id: '4', name: 'Cold Coffee', category: 'Beverages', price: 40, available: true, imageUrl: '' },
  { id: '5', name: 'Samosa (2 pcs)', category: 'Snacks', price: 30, available: true, imageUrl: '' },
  { id: '6', name: 'Fruit Salad', category: 'Healthy', price: 60, available: true, imageUrl: '' },
];

const MAX_TOPUP_RUPEES = 100000;

async function getMenu(db) {
  const items = await db.collection('canteen_items').find({}).toArray();
  return items && items.length ? items : DEFAULT_MENU;
}

// GET /api/canteen/menu
router.get('/menu', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    res.json({ success: true, items: await getMenu(db) });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/canteen/wallet
router.get('/wallet', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const userId = String(req.user.id || req.user._id);

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [transactions, total] = await Promise.all([
      db.collection('wallet_transactions').find({ userId })
      .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('wallet_transactions').countDocuments({ userId }),
    ]);

    sendPaginated(res, { success: true, balance: await getWalletBalance(db, userId), transactions }, total);
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/canteen/wallet/topup  → creates a Razorpay order (step 1 of 2)
//
// SEC-003: this used to write a `credit` transaction for any amount the client
// asked for, with no order and no signature — money created from nothing. It now
// only opens a payment order; the balance is credited by /wallet/topup/verify
// after the Razorpay signature is checked against the college's key secret.
router.post('/wallet/topup', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const userId = String(req.user.id || req.user._id);
    const amountRupees = Number(req.body?.amount);

    if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
      return sendError(res, 'Valid top-up amount is required', 400);
    }
    if (amountRupees > MAX_TOPUP_RUPEES) {
      return sendError(res, `Top-up amount cannot exceed ₹${MAX_TOPUP_RUPEES}.`, 400);
    }

    const collegeId = req.user.collegeId ? oid(req.user.collegeId) : null;

    // Test environment: no network, no real money, no real signature.
    if (process.env.NODE_ENV === 'test') {
      const testOrderId = `order_test_${Date.now()}`;
      await db.collection('wallet_topup_orders').insertOne({
        _id: oid(),
        orderId: testOrderId,
        userId,
        collegeId,
        amountRupees,
        status: 'created',
        createdAt: nowIso(),
      });
      return res.json({
        orderId: testOrderId,
        amount: Math.round(amountRupees * 100),
        currency: 'INR',
        keyId: 'rzp_test_key',
        demo: true,
      });
    }

    if (!collegeId) return sendError(res, 'College not configured for payments.', 400);

    const config = await getCollegePaymentConfig(collegeId);
    if (!config) {
      return sendError(res, 'College payment not configured. Please contact your administrator.', 400);
    }

    const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');
    const response = await fetch('https://api.razorpay.com/v1/orders', {

      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // Razorpay amounts are in paise; the wallet is denominated in rupees.
        amount: Math.round(amountRupees * 100),
        currency: 'INR',
        receipt: `wallet_${userId.slice(-8)}_${Date.now()}`,
        notes: { userId, collegeId: String(collegeId), purpose: 'canteen_wallet_topup' },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      console.error('[Razorpay] Wallet order creation failed:', err);
      return sendError(res, `Payment gateway error: ${err?.error?.description || 'Failed to create order'}`, 502);
    }

    const order = await response.json();

    await db.collection('wallet_topup_orders').insertOne({
      _id: oid(),
      orderId: order.id,
      userId,
      collegeId,
      amountRupees,
      status: 'created',
      createdAt: nowIso(),
    });

    res.json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: config.keyId });
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/canteen/wallet/topup/verify  → credits the wallet (step 2 of 2)
router.post('/wallet/topup/verify', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const userId = String(req.user.id || req.user._id);
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return sendError(res, 'Missing required payment verification fields.', 400);
    }

    // The amount always comes from our own record — never from the client.
    const record = await db.collection('wallet_topup_orders').findOne({ orderId: razorpayOrderId, userId });
    if (!record) return sendError(res, 'Payment order not found.', 404);
    if (record.status === 'completed') return res.json({ success: true, alreadyProcessed: true });

    const isTest = process.env.NODE_ENV === 'test';
    if (!isTest) {
      if (!record.collegeId) return sendError(res, 'College not configured for payments.', 400);
      const config = await getCollegePaymentConfig(record.collegeId);
      if (!config) return sendError(res, 'College payment configuration not found.', 400);

      const valid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, config.keySecret);
      if (!valid) {
        return sendError(res, 'Payment signature verification failed. Payment may be tampered with.', 403);
      }
    }

    // Atomic claim inside creditWallet: if the Razorpay webhook already credited
    // this order, `credited` is false and we do not double-credit.
    const credited = await creditWallet({
      userId,
      collegeId: record.collegeId,
      amountRupees: record.amountRupees,
      description: `Wallet Top-up (${razorpayPaymentId})`,
      orderId: record.orderId,
      paymentId: razorpayPaymentId,
    });

    res.json({
      success: true,
      alreadyProcessed: !credited.credited,
      transaction: credited.transaction || null,
      balance: await getWalletBalance(db, userId),
    });
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/canteen/order
//
// SEC-006: the total used to be taken from the request body verbatim and no
// balance was checked, so the price was attacker-chosen and the wallet could go
// arbitrarily negative. Prices are now recomputed from the menu server-side.
router.post('/order', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const userId = String(req.user.id || req.user._id);
    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Items are required', 400);
    }

    const menu = await getMenu(db);
    const priceByKey = new Map();
    for (const item of menu) {
      if (item.id !== undefined) priceByKey.set(String(item.id), item);
      if (item._id !== undefined) priceByKey.set(String(item._id), item);
    }

    const orderItems = [];
    let totalAmount = 0;

    for (const raw of items) {
      const quantity = Math.floor(Number(raw?.quantity ?? raw?.qty));
      const key = String(raw?.id ?? raw?._id ?? '');
      const match = priceByKey.get(key);

      if (!match) return sendError(res, `Unknown menu item: ${key || '(missing id)'}`, 400);
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
        return sendError(res, 'Item quantity must be between 1 and 50.', 400);
      }

      const price = Number(match.price);
      if (!Number.isFinite(price) || price < 0) return sendError(res, 'Menu item is not priced.', 400);

      totalAmount += price * quantity;
      orderItems.push({ id: key, name: match.name, price, quantity });
    }

    const balance = await getWalletBalance(db, userId);
    if (totalAmount > balance) {
      return sendError(res, `Insufficient wallet balance (available ₹${balance}, order ₹${totalAmount}). Please top up.`, 400);
    }

    const walletTx = {
      _id: oid(),
      userId,
      amount: totalAmount,
      type: 'debit',
      description: `Canteen Food Order (${orderItems.length} items)`,
      createdAt: nowIso(),
    };
    await db.collection('wallet_transactions').insertOne(walletTx);

    const order = {
      _id: oid(),
      studentId: userId,
      studentName: req.user.name || 'Student',
      items: orderItems,
      totalAmount,
      status: 'placed',
      tokenNumber: Math.floor(100 + Math.random() * 900),
      createdAt: nowIso(),
    };
    await db.collection('canteen_orders').insertOne(order);

    res.status(201).json({ success: true, order, balance: balance - totalAmount });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/canteen/orders
router.get('/orders', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const userId = String(req.user.id || req.user._id);

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [orders, total] = await Promise.all([
      db.collection('canteen_orders').find({ studentId: userId })
      .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('canteen_orders').countDocuments({ studentId: userId }),
    ]);

    sendPaginated(res, { success: true, orders }, total);
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
