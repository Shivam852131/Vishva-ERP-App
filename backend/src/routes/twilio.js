const crypto = require('crypto');
const express = require('express');
const { z } = require('zod');
const { sendError, serializeUserWithCollege, safeCompare } = require('../utils');
const { getDB } = require('../db');
const { issueToken, collegeFilter, requireRole, isAdmin } = require('../auth');

const router = express.Router();

let twilioClient = null;
function getClient() {
  if (twilioClient) return twilioClient;
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) return null;
  try {
    const twilio = require('twilio');
    twilioClient = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
    return twilioClient;
  } catch {
    return null;
  }
}

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_LENGTH = 6;

// CSPRNG OTP (was Math.random — SEC-008).
function generateOTP() {
  return String(crypto.randomInt(10 ** (OTP_LENGTH - 1), 10 ** OTP_LENGTH));
}

// Reduces any phone formatting to the last 10 digits so `+919876543210`,
// `919876543210` and `98765 43210` all compare equal.
function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

const otpStore = new Map();

// ──────────────────────────── SEND OTP ────────────────────────────
const sendSchema = z.object({ phone: z.string().regex(/^\d{10}$/, 'Must be 10 digits') });

router.post('/auth/send-otp', async (req, res) => {
  if (typeof req.body?.phone === 'string') {
    req.body.phone = req.body.phone.replace(/\D/g, '').slice(-10);
  }
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 'A valid 10-digit phone number is required.');

  const { phone } = parsed.data;
  const otp = generateOTP();
  const expiresAt = Date.now() + OTP_TTL_MS;

  otpStore.set(phone, { otp, expiresAt, attempts: 0 });

  const client = getClient();
  if (client) {
    try {
      const fullPhone = `+91${phone}`;
      await client.messages.create({
        body: `Your Vishva ERP verification code is: ${otp}. It expires in 5 minutes. Do not share this code.`,
        from: process.env.TWILIO_WHATSAPP_FROM || `whatsapp:+14155238886`,
        to: `whatsapp:${fullPhone}`,
      });
    } catch (err) {
      try {
        const fullPhone = `+91${phone}`;
        await client.messages.create({
          body: `Your Vishva ERP verification code is: ${otp}. It expires in 5 minutes.`,
          from: process.env.TWILIO_SMS_FROM || '+14155238886',
          to: fullPhone,
        });
      } catch (smsErr) {
        console.error('[Twilio] Failed to send OTP:', err.message, smsErr?.message);
      }
    }
  } else {
    console.warn('[Twilio] No client configured. OTP stored in-memory only.');
  }

  // Phase 10.1 (security hardening): the OTP used to be echoed back
  // whenever NODE_ENV !== 'production'. /auth/send-otp is PUBLIC, so any
  // deployment whose NODE_ENV was not exactly the string 'production' (a
  // preview environment, a self-host, a staging flavour pointing at the
  // same backend) handed the OTP for ANY phone number to whoever asked —
  // a complete account-takeover primitive for every registered phone
  // (including the super admins). The echo is now explicitly opt-in and
  // OFF by default.
  const allowDevOtp = process.env.ALLOW_DEV_OTP === 'true';
  if (allowDevOtp) {
    console.warn('[Twilio] ALLOW_DEV_OTP=true — the OTP is being returned in the API response.');
  }
  res.json({
    ok: true,
    message: 'OTP sent successfully.',
    ...(allowDevOtp && { otp, expiresIn: OTP_TTL_MS / 1000 }),
  });
});

// ──────────────────────────── VERIFY OTP ────────────────────────────
const verifySchema = z.object({
  phone: z.string().regex(/^\d{10}$/),
  otp: z.string().length(OTP_LENGTH),
});

router.post('/auth/verify-otp', async (req, res) => {
  if (typeof req.body?.phone === 'string') {
    req.body.phone = req.body.phone.replace(/\D/g, '').slice(-10);
  }
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 'Phone and a 6-digit OTP are required.');

  const { phone, otp } = parsed.data;
  const record = otpStore.get(phone);

  if (!record) return sendError(res, 'No OTP found for this number. Please request a new code.', 404);
  if (Date.now() > record.expiresAt) { otpStore.delete(phone); return sendError(res, 'OTP has expired. Please request a new code.', 410); }
  if (record.attempts >= 5) { otpStore.delete(phone); return sendError(res, 'Too many failed attempts. Please request a new code.', 429); }

  record.attempts += 1;

  // SEC-019: constant-time OTP comparison (and the attempt counter above
  // still bounds guessing regardless of timing).
  if (!safeCompare(record.otp, otp)) {
    return sendError(res, `Invalid OTP. ${5 - record.attempts} attempts remaining.`, 401);
  }

  otpStore.delete(phone);

  const db = getDB();
  const phoneFilter = {
    $or: [
      { phone: `+91${phone}` },
      { phone },
      { phone: `+91 ${phone}` },
    ],
  };
  // Phase 10.1 (security hardening): the phone number is an identity key
  // here too, and the lookup was not tenant-scoped — the same number can
  // exist in two colleges, and `findOne` then signs the holder into an
  // ARBITRARY tenant (with that account's role). So: if the number is
  // ambiguous, refuse rather than pick one.
  const matches = await db.collection('users').find(phoneFilter).limit(3).toArray();
  if (matches.length > 1) {
    console.warn(`[Twilio] Phone ${phone} matches ${matches.length} accounts — refusing an ambiguous sign-in.`);
    return sendError(res, 'This phone number is linked to more than one account. Please sign in with your email or contact your administrator.', 409);
  }
  const user = matches[0];
  if (!user) {
    // SEC-009: OTP sign-in must not mint accounts. This previously created a
    // student assigned to `colleges.findOne({})` — an arbitrary, non-deterministic
    // tenant — which let anyone on the internet provision users by guessing a phone
    // number. Unknown numbers must be registered by an administrator first.
    return sendError(
      res,
      'No account is registered for this phone number. Please sign in with your email, or ask your administrator to add you.',
      404,
    );
  }

  const token = issueToken(user);
  res.json({
    ok: true,
    token,
    user: await serializeUserWithCollege(db, user),
  });
});

// ──────────────────────────── WHATSAPP SEND ────────────────────────────
const whatsappSchema = z.object({
  to: z.string().regex(/^\+?\d{10,15}$/),
  message: z.string().min(1).max(1600),
});

router.post('/twilio/whatsapp/send', async (req, res) => {
  const parsed = whatsappSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 'Valid recipient phone and message body are required.');

  const { to, message } = parsed.data;

  // SEC-001: only admins may message arbitrary numbers. Every other role may only
  // message their own registered number (the self-notification flow the WhatsApp
  // Integration screen uses). Without this check any account could spend the
  // platform's Twilio balance messaging anyone on earth.
  if (!isAdmin(req) && normalizePhone(to) !== normalizePhone(req.user?.phone)) {
    return sendError(res, 'You can only send WhatsApp messages to your own registered number.', 403);
  }

  const client = getClient();
  if (!client) return sendError(res, 'WhatsApp service not configured.', 503);

  try {
    const recipient = to.startsWith('whatsapp:') ? to : `whatsapp:${to.startsWith('+') ? to : '+91' + to}`;
    const msg = await client.messages.create({
      body: message,
      from: process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886',
      to: recipient,
    });
    res.json({ ok: true, sid: msg.sid, status: msg.status });
  } catch (err) {
    console.error('[Twilio WhatsApp] Send failed:', err.message);
    sendError(res, `Failed to send WhatsApp message: ${err.message}`, 502);
  }
});

// ──────────────────────────── WHATSAPP BROADCAST ────────────────────────────
const broadcastSchema = z.object({
  audience: z.enum(['students', 'faculty', 'parents', 'all']),
  message: z.string().min(1).max(1600),
  title: z.string().optional(),
});

// SEC-002: a college-wide WhatsApp blast is admin-only. This previously had no
// role check, so any authenticated student could message everyone in their college.
router.post('/twilio/whatsapp/broadcast', requireRole('college_admin', 'super_admin'), async (req, res) => {
  const parsed = broadcastSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 'Audience and message are required.');

  const { audience, message, title } = parsed.data;
  const client = getClient();
  if (!client) return sendError(res, 'WhatsApp service not configured.', 503);

  const roleMap = {
    students: ['student'],
    faculty: ['faculty'],
    parents: ['parent'],
    all: ['student', 'faculty', 'parent'],
  };
  const roles = roleMap[audience] || ['student'];
  const db = getDB();
  const users = await db.collection('users').find({
    ...collegeFilter(req),
    role: { $in: roles }, phone: { $ne: null }
  }).project({ phone: 1, name: 1 }).toArray();

  if (users.length === 0) return sendError(res, 'No users with phone numbers found for this audience.', 404);

  const fullMessage = title ? `*${title}*\n\n${message}` : message;
  const CONCURRENCY = 10;
  let sent = 0, failed = 0;

  for (let i = 0; i < users.length; i += CONCURRENCY) {
    const batch = users.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(user =>
        client.messages.create({
          body: fullMessage,
          from: process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886',
          to: `whatsapp:${user.phone}`,
        })
      )
    );
    for (const r of results) {
      r.status === 'fulfilled' ? sent++ : failed++;
    }
  }

  res.json({ ok: true, sent, failed, total: users.length });
});

module.exports = router;
