const nodemailer = require('nodemailer');

let transporter = null;
const DEFAULT_RAPIDAPI_OTP_HOST = 'email-otp-provider.p.rapidapi.com';
const DEFAULT_RAPIDAPI_SEND_PATH = '/send_otp';
const DEFAULT_RAPIDAPI_VERIFY_PATH = '/verify_otp';

function getRapidApiEmailOtpConfig() {
  const apiKey = String(process.env.RAPIDAPI_EMAIL_OTP_KEY || process.env.RAPIDAPI_KEY || '').trim();
  const rawHost = String(process.env.RAPIDAPI_EMAIL_OTP_HOST || DEFAULT_RAPIDAPI_OTP_HOST).trim().toLowerCase();
  const host = /^[a-z0-9.-]+$/.test(rawHost) ? rawHost : DEFAULT_RAPIDAPI_OTP_HOST;
  const rawSend = String(process.env.RAPIDAPI_EMAIL_OTP_SEND_PATH || DEFAULT_RAPIDAPI_SEND_PATH).trim();
  const rawVerify = String(process.env.RAPIDAPI_EMAIL_OTP_VERIFY_PATH || DEFAULT_RAPIDAPI_VERIFY_PATH).trim();
  const sendPath = rawSend.startsWith('/') ? rawSend : `/${rawSend}`;
  const verifyPath = rawVerify.startsWith('/') ? rawVerify : `/${rawVerify}`;
  return { apiKey, host, sendPath, verifyPath };
}

function isRapidApiEmailOtpConfigured() {
  return Boolean(getRapidApiEmailOtpConfig().apiKey);
}

async function sendRapidApiOtp(email) {
  const { apiKey, host, sendPath } = getRapidApiEmailOtpConfig();
  if (!apiKey) {
    return {
      success: false,
      skipped: true,
      provider: 'rapidapi',
      message: 'RapidAPI Email OTP is not configured. Set RAPIDAPI_EMAIL_OTP_KEY (or RAPIDAPI_KEY).',
    };
  }

  try {
    const res = await fetch(`https://${host}${sendPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': host,
      },
      body: JSON.stringify({ email: String(email || '').trim().toLowerCase() }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.status === 'error' || data?.success === false) {
      return {
        success: false,
        skipped: false,
        provider: 'rapidapi',
        message: 'RapidAPI Email OTP delivery failed.',
        error: data?.message || data?.detail || `HTTP ${res.status}`,
      };
    }
    return { success: true, provider: 'rapidapi', message: data?.message || 'OTP sent' };
  } catch (error) {
    return {
      success: false,
      skipped: false,
      provider: 'rapidapi',
      message: 'RapidAPI Email OTP request failed.',
      error: error.message,
    };
  }
}

async function verifyRapidApiOtp(email, otp) {
  const { apiKey, host, verifyPath } = getRapidApiEmailOtpConfig();
  if (!apiKey) {
    return {
      success: false,
      providerError: true,
      provider: 'rapidapi',
      message: 'RapidAPI Email OTP is not configured.',
    };
  }

  try {
    const res = await fetch(`https://${host}${verifyPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': host,
      },
      body: JSON.stringify({
        email: String(email || '').trim().toLowerCase(),
        otp: String(otp || '').trim(),
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status >= 500) {
      return {
        success: false,
        providerError: true,
        provider: 'rapidapi',
        error: data?.message || data?.detail || `HTTP ${res.status}`,
      };
    }
    const verified = res.ok && (data?.verified === true || data?.valid === true || data?.success === true || data?.status === 'success');
    return {
      success: verified,
      providerError: false,
      provider: 'rapidapi',
      message: data?.message || (verified ? 'OTP verified' : 'Invalid OTP'),
    };
  } catch (error) {
    return {
      success: false,
      providerError: true,
      provider: 'rapidapi',
      error: error.message,
    };
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url) {
  const s = String(url ?? '').trim();
  if (/^https?:\/\//i.test(s)) return escapeHtml(s);
  return '#';
}

function initTransporter() {
  if (transporter) return transporter;

  const host = process.env.EMAIL_HOST || process.env.SMTP_HOST;
  const port = parseInt(process.env.EMAIL_PORT || process.env.SMTP_PORT || '587', 10);
  const user = process.env.EMAIL_USER || process.env.SMTP_USER;
  const pass = process.env.EMAIL_PASS || process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  return transporter;
}

function isEmailConfigured() {
  return Boolean(initTransporter());
}

function isEmailOtpConfigured() {
  return isEmailConfigured() || isRapidApiEmailOtpConfigured();
}

async function sendMail({ to, subject, html, text }) {
  const transport = initTransporter();
  if (!transport) {
    return { success: false, skipped: true, message: 'Email is not configured. Set EMAIL_HOST, EMAIL_USER, and EMAIL_PASS.' };
  }

  const from = process.env.EMAIL_FROM || `"VishvaERP" <${process.env.EMAIL_USER}>`;

  try {
    await transport.sendMail({ from, to, subject, html, text });
    return { success: true, messageId: null };
  } catch (error) {
    return {
      success: false,
      skipped: false,
      message: 'Email delivery failed. Check SMTP configuration.',
      error: error.message,
    };
  }
}

async function sendPasswordResetEmail(email, resetUrl, name) {
  return sendMail({
    to: email,
    subject: 'Password Reset - VishvaERP',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Password Reset</h2>
        <p>Hi ${escapeHtml(name || 'User')},</p>
        <p>You requested a password reset for your VishvaERP account.</p>
        <p>
          <a href="${safeHref(resetUrl)}"
             style="display: inline-block; padding: 12px 24px; background: #2563eb; color: #fff; text-decoration: none; border-radius: 6px; font-weight: bold;">
            Reset Password
          </a>
        </p>
        <p>Or copy this link into your browser:</p>
        <p style="word-break: break-all; color: #2563eb;">${escapeHtml(resetUrl)}</p>
        <p>This link expires in 1 hour.</p>
        <p>If you did not request this, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0;" />
        <p style="color: #64748b; font-size: 12px;">VishvaERP - Multi-College ERP Platform</p>
      </div>
    `,
    text: `Password Reset\n\nHi ${name || 'User'},\n\nYou requested a password reset.\n\nVisit: ${resetUrl}\n\nThis link expires in 1 hour.`,
  });
}

async function sendWelcomeEmail(email, name, password, role) {
  return sendMail({
    to: email,
    subject: `Welcome to VishvaERP - Your ${String(role || '').replace(/[\r\n]/g, '')} account has been created`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Welcome to VishvaERP</h2>
        <p>Hi ${escapeHtml(name)},</p>
        <p>Your account has been created as <strong>${escapeHtml(role)}</strong>.</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p><strong>Password:</strong> ${escapeHtml(password)}</p>
        <p>Please log in and change your password.</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0;" />
        <p style="color: #64748b; font-size: 12px;">VishvaERP - Multi-College ERP Platform</p>
      </div>
    `,
    text: `Welcome to VishvaERP\n\nHi ${name},\n\nYour account has been created.\nEmail: ${email}\nPassword: ${password}\n\nPlease log in and change your password.`,
  });
}

async function sendFeeReceiptEmail(email, name, feeDetails, pdfBuffer) {
  const transport = initTransporter();
  if (!transport) {
    return { success: false, skipped: true, message: 'Email is not configured.' };
  }

  const from = process.env.EMAIL_FROM || `"VishvaERP" <${process.env.EMAIL_USER}>`;

  try {
    await transport.sendMail({
      from,
      to: email,
      subject: `Fee Receipt - ${String(feeDetails.receiptNo || 'Payment').replace(/[\r\n]/g, '')}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
          <h2 style="color: #1e293b;">Payment Receipt</h2>
          <p>Hi ${escapeHtml(name)},</p>
          <p>Your payment of <strong>₹${escapeHtml(feeDetails.amount)}</strong> has been received.</p>
          <p><strong>Receipt No:</strong> ${escapeHtml(feeDetails.receiptNo || 'N/A')}</p>
          <p><strong>Date:</strong> ${new Date().toLocaleDateString()}</p>
          <p>Please find the receipt attached.</p>
        </div>
      `,
      text: `Payment Receipt\n\nHi ${name},\n\nYour payment of ₹${feeDetails.amount} has been received.\nReceipt: ${feeDetails.receiptNo || 'N/A'}`,
      attachments: pdfBuffer
        ? [{ filename: `receipt-${feeDetails.receiptNo || 'payment'}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }]
        : [],
    });

    return { success: true, messageId: null };
  } catch (error) {
    return {
      success: false,
      skipped: false,
      message: 'Email delivery failed. Check SMTP configuration.',
      error: error.message,
    };
  }
}

async function sendOTP(email, otpCode) {
  return sendMail({
    to: email,
    subject: 'Your Login OTP - VishvaERP',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Login Verification</h2>
        <p>Use the following OTP to log in to your VishvaERP account:</p>
        <div style="background: #f1f5f9; border-radius: 12px; padding: 24px; text-align: center; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: 900; color: #4F46E5; letter-spacing: 8px;">${escapeHtml(otpCode)}</span>
        </div>
        <p style="color: #64748b; font-size: 13px;">This OTP expires in 10 minutes. Do not share this code with anyone.</p>
        <p style="color: #64748b; font-size: 13px;">If you did not request this OTP, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0;" />
        <p style="color: #64748b; font-size: 12px;">VishvaERP - Multi-College ERP Platform</p>
      </div>
    `,
    text: `Your OTP: ${otpCode}\n\nThis OTP expires in 10 minutes.`,
  });
}

async function sendVerificationOTP(email, otpCode, name) {
  return sendMail({
    to: email,
    subject: 'Verify Your Email - VishvaERP',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Email Verification</h2>
        <p>Hi ${escapeHtml(name || 'User')},</p>
        <p>Thank you for registering with VishvaERP. Please verify your email address with the code below:</p>
        <div style="background: #f1f5f9; border-radius: 12px; padding: 24px; text-align: center; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: 900; color: #10B981; letter-spacing: 8px;">${escapeHtml(otpCode)}</span>
        </div>
        <p style="color: #64748b; font-size: 13px;">This code expires in 10 minutes.</p>
        <p style="color: #64748b; font-size: 13px;">If you did not register for an account, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0;" />
        <p style="color: #64748b; font-size: 12px;">VishvaERP - Multi-College ERP Platform</p>
      </div>
    `,
    text: `Hi ${name || 'User'},\n\nYour verification code: ${otpCode}\n\nThis code expires in 10 minutes.`,
  });
}

module.exports = {
  isEmailConfigured,
  isEmailOtpConfigured,
  isRapidApiEmailOtpConfigured,
  getRapidApiEmailOtpConfig,
  sendRapidApiOtp,
  verifyRapidApiOtp,
  sendMail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendFeeReceiptEmail,
  sendOTP,
  sendVerificationOTP,
};
