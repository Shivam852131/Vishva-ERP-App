const asyncHandler = require('../middleware/asyncHandler');
const User = require('../models/User');
const College = require('../models/College');
const OTP = require('../models/OTP');
const Subscription = require('../models/Subscription');
const { generateToken, generateRefreshToken, verifyRefreshToken, generateResetToken, hashResetToken, generateDownloadTicket, normalizeTicketPath, getJwtSecret } = require('../config/jwt');
const { canonicalRole, toWebsiteRole, isCollegeAdmin, isSuperAdmin } = require('../middleware/rbac');
const { getConfiguredOrigins, getLocalAllowedOrigins } = require('../config/cors');
const { serializeUserForDialect } = require('../middleware/dialect');
const { buildTrialWindow, ensureCollegeTrialSubscription, hasActiveCollegeAccess } = require('../services/subscriptionService');
const { validationResult } = require('express-validator');
const {
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendOTP: sendOTPEmail,
  sendVerificationOTP: sendVerificationOTPEmail,
  isRapidApiEmailOtpConfigured,
  sendRapidApiOtp,
  verifyRapidApiOtp,
} = require('../services/emailService');
const RAPIDAPI_OTP_MARKER = '__RAPIDAPI__';
const { sendWhatsApp } = require('../services/whatsappService');
const { logAudit } = require('../services/auditService');
const { emitDataChange } = require('../utils/realtime');
const { OAuth2Client } = require('google-auth-library');

const crypto = require('crypto');
const googleClient = new OAuth2Client();

// Accepted Google OAuth client IDs. Configure GOOGLE_CLIENT_ID (single) or
// GOOGLE_CLIENT_IDS (comma-separated) on the server. Falls back to the client ID
// shipped with the frontend so Google sign-in works even before the env var is set.
const FALLBACK_GOOGLE_CLIENT_ID = '429796170500-daln01cn92kqh72vq46uumd8p7cgfg7l.apps.googleusercontent.com';
const GOOGLE_CLIENT_IDS = Array.from(new Set(
  `${process.env.GOOGLE_CLIENT_IDS || process.env.GOOGLE_CLIENT_ID || FALLBACK_GOOGLE_CLIENT_ID}`
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
));
if (!process.env.GOOGLE_CLIENT_ID && !process.env.GOOGLE_CLIENT_IDS) {
  console.warn('[Google Auth] GOOGLE_CLIENT_ID is not set - using the default client ID from the frontend. Set GOOGLE_CLIENT_ID in .env for production.');
}

// Roles that may be provisioned through Google sign-in (superadmin is excluded
// on purpose). `faculty` is excluded as well: staff accounts must be created
// by a college administrator, exactly like with `POST /api/auth/register`.
const GOOGLE_PROVISION_ROLES = new Set(['student', 'parent', 'collegeAdmin', 'college_admin']);

const failedLoginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME = 15 * 60 * 1000; // 15 minutes

/**
 * Password policy - applied consistently to registration, password change
 * and password reset (a weak "reset" would otherwise let an attacker set a
 * trivially guessable password on an account they hijacked).
 */
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
const PASSWORD_POLICY_MESSAGE = 'Password must be at least 8 characters and contain one uppercase letter, one lowercase letter, one number and one special character (@$!%*?&)';

const isStrongPassword = (password) => typeof password === 'string' && PASSWORD_REGEX.test(password);

// @desc    Register user
// @route   POST /api/auth/register
// @access  Public
const register = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  const { name, email, password, role, collegeId, phone, collegeName } = req.body;
  const requestedCanonical = canonicalRole(role);

  // Strictly block any unauthenticated creation of superadmin or unapproved faculty accounts
  if (role === 'superadmin' || role === 'faculty' || requestedCanonical === 'super_admin' || requestedCanonical === 'faculty') {
    return res.status(403).json({ success: false, message: 'Registration for this role is not permitted via public registration' });
  }

  const effectiveRole = requestedCanonical === 'college_admin' ? 'collegeAdmin' : 'student';

  // Enforce the stronger policy for new accounts.
  if (!isStrongPassword(password)) {
    return res.status(400).json({ success: false, message: PASSWORD_POLICY_MESSAGE });
  }

  // Check if user already exists
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    return res.status(400).json({ success: false, message: 'Email already registered' });
  }

  let assignedCollegeId = collegeId;

  // Validate college for student
  if (!isSuperAdmin({ role: effectiveRole }) && assignedCollegeId) {
    const college = await College.findById(assignedCollegeId);
    if (!college || !college.isActive) {
      return res.status(400).json({ success: false, message: 'Invalid or inactive college' });
    }
  }

  // Auto-create a college if a collegeAdmin registers externally without an ID
  if (isCollegeAdmin({ role: effectiveRole }) && !assignedCollegeId) {
    const { endDate } = buildTrialWindow();
    const newCollege = await College.create({
      name: collegeName || `${name}'s College`,
      code: `COL-${Math.floor(1000 + Math.random() * 9000)}`,
      address: 'To be updated',
      email: normalizedEmail,
      phone,
      plan: 'basic',
      planExpiry: endDate,
      isActive: true
    });
    assignedCollegeId = newCollege._id;
  }

  const user = await User.create({ name, email: normalizedEmail, password, role: effectiveRole, collegeId: assignedCollegeId || null, phone, tokenVersion: 0 });

  if (isCollegeAdmin(user) && assignedCollegeId) {
    await College.findByIdAndUpdate(assignedCollegeId, { adminId: user._id, email: normalizedEmail, phone }, { runValidators: false });
    await ensureCollegeTrialSubscription(assignedCollegeId, 'basic');
  }

  const token = generateToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });
  const refreshToken = generateRefreshToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });

  // Send welcome email in background (don't block registration)
  sendWelcomeEmail(normalizedEmail, name, 'Set via registration', effectiveRole).catch(() => {});

  const subscriptionActive = isCollegeAdmin(user) ? await hasActiveCollegeAccess(assignedCollegeId) : null;
  const dialect = req.clientDialect || 'website';

  res.status(201).json({
    success: true,
    message: 'Registration successful',
    token,
    refreshToken,
    user: serializeUserForDialect(user, dialect),
    subscriptionActive,
  });
});

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
const login = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  const { email, password } = req.body;

  const normalizedEmail = String(email || '').trim().toLowerCase();
  const attemptKey = normalizedEmail;
  const attempts = failedLoginAttempts.get(attemptKey) || { count: 0, lockedUntil: null };

  if (attempts.lockedUntil && attempts.lockedUntil > Date.now()) {
    const remainingMinutes = Math.ceil((attempts.lockedUntil - Date.now()) / 60000);
    return res.status(429).json({ success: false, message: `Account locked due to too many failed attempts. Try again in ${remainingMinutes} minutes.` });
  }

  const user = await User.findOne({ email: normalizedEmail }).select('+password +passwordHash');
  if (!user) {
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }

  if (user.isActive === false || user.status === 'suspended') {
    return res.status(401).json({ success: false, message: 'Account has been deactivated or suspended' });
  }

  if ((!user.password && !user.passwordHash) || typeof password !== 'string' || !password.trim()) {
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }

  let isMatch = false;
  try {
    isMatch = await user.matchPassword(password);
  } catch (matchErr) {
    isMatch = false;
  }
  if (!isMatch) {
    attempts.count += 1;
    if (attempts.count >= MAX_LOGIN_ATTEMPTS) {
      attempts.lockedUntil = Date.now() + LOCK_TIME;
    }
    failedLoginAttempts.set(attemptKey, attempts);
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }

  // Update last login
  user.lastLogin = new Date();
  failedLoginAttempts.delete(attemptKey);
  await user.save({ validateBeforeSave: false });

  logAudit(req, 'login', 'user', { resourceId: user._id, description: `User login: ${user.email}`, metadata: { role: user.role, collegeId: user.collegeId } });

  const token = generateToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });
  const refreshToken = generateRefreshToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });

  // For college admins, check subscription status
  let subscriptionActive = null;
  if (isCollegeAdmin(user) && user.collegeId) {
    subscriptionActive = await hasActiveCollegeAccess(user.collegeId);
  }

  let children = user.children || [];
  if (user.role === 'parent' && (!children || !children.length)) {
    const linked = await User.find({ collegeId: user.collegeId, role: 'student', parentId: user._id })
      .select('name email phone rollNo semester department collegeId dateOfBirth gender bloodGroup admissionDate enrollmentNo section address createdAt')
      .populate('collegeId', 'name code');
    if (linked.length > 0) children = linked;
  }

  const dialect = req.clientDialect || 'website';
  const baseUser = serializeUserForDialect(user, dialect);
  res.json({
    success: true,
    message: 'Login successful',
    token,
    refreshToken,
    user: {
      ...baseUser,
      ...(user.role === 'parent' ? { children } : {}),
    },
    subscriptionActive,
  });
});

// @desc    Refresh token
// @route   POST /api/auth/refresh-token
// @access  Public (with refresh token)
const refreshToken = asyncHandler(async (req, res) => {
  const token = req.body?.refreshToken || req.body?.refresh_token;
  if (!token) {
    return res.status(400).json({ success: false, message: 'Refresh token is required' });
  }

  try {
    const decoded = verifyRefreshToken(token);
    const user = await User.findById(decoded.id || decoded.sub).select('-password');
    if (!user || !user.isActive || (user.status && user.status !== 'active')) {
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }

    // Check token revocation
    if (decoded.tokenVersion !== undefined && user.tokenVersion !== undefined && decoded.tokenVersion !== user.tokenVersion) {
      return res.status(401).json({ success: false, message: 'Refresh token has been revoked' });
    }

    const newToken = generateToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });
    const newRefreshToken = generateRefreshToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });

    res.json({
      success: true,
      token: newToken,
      refreshToken: newRefreshToken,
    });
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
  }
});

// @desc    Forgot password
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = asyncHandler(async (req, res) => {
  const email = req.body?.email;
  const phone = req.body?.phone;
  if (!email && phone) {
    return sendPhoneOTP(req, res);
  }
  if (!email) {
    return res.status(400).json({ success: false, message: 'Email or phone is required' });
  }

  const user = await User.findOne({ email: email.toLowerCase() });
  // Prevent user enumeration: Return same generic response even if email is not found
  if (!user) {
    return res.json({ success: true, message: 'If an account with that email exists, a password reset link has been sent.' });
  }

  const resetToken = generateResetToken();
  const rawFrontendUrl = String(process.env.FRONTEND_URL || 'http://localhost:3000').split(',')[0].trim().replace(/\/+$/, '');
  const resetUrl = `${rawFrontendUrl}/pages/reset-password.html?token=${encodeURIComponent(resetToken)}`;

  // Store SHA-256 hashed token to prevent database leak of active reset tokens
  user.resetPasswordToken = hashResetToken(resetToken);
  user.resetPasswordExpire = new Date(Date.now() + 3600000); // 1 hour
  await user.save({ validateBeforeSave: false });

  const result = await sendPasswordResetEmail(email, resetUrl, user.name);
  if (result.skipped) {
    return res.status(200).json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent.',
      resetUrl: process.env.NODE_ENV === 'development' ? resetUrl : undefined,
    });
  }

  res.json({ success: true, message: 'If an account with that email exists, a password reset link has been sent.' });
});

// @desc    Reset password
// @route   POST /api/auth/reset-password/:token
// @access  Public
const resetPassword = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  if (!password || !isStrongPassword(password)) {
    return res.status(400).json({ success: false, message: PASSWORD_POLICY_MESSAGE });
  }

  const hashedToken = hashResetToken(token);
  // Match hashed token, with legacy unhashed fallback for transition period
  let user = await User.findOne({
    resetPasswordToken: hashedToken,
    resetPasswordExpire: { $gt: new Date() },
  }).select('+password');

  if (!user) {
    user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpire: { $gt: new Date() },
    }).select('+password');
  }

  if (!user) {
    return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
  }

  user.password = password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  // Increment tokenVersion to revoke all previously active sessions across all devices
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  logAudit(req, 'password_reset', 'user', { resourceId: user._id, description: `Password reset completed: ${user.email}` });

  res.json({ success: true, message: 'Password reset successfully. You can now log in.' });
});

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
const getMe = asyncHandler(async (req, res) => {
  let user = await User.findById(req.user._id)
    .populate('collegeId', 'name code logo')
    .populate({
      path: 'children',
      select: 'name email phone rollNo semester department collegeId dateOfBirth gender bloodGroup admissionDate enrollmentNo section address createdAt',
      populate: { path: 'collegeId', select: 'name code' },
    })
    .populate('parentId', 'name email phone');

  if (user && user.role === 'parent' && (!user.children || !user.children.length)) {
    const linkedChildren = await User.find({ collegeId: user.collegeId, role: 'student', parentId: user._id })
      .select('name email phone rollNo semester department collegeId dateOfBirth gender bloodGroup admissionDate enrollmentNo section address createdAt')
      .populate('collegeId', 'name code');
    if (linkedChildren.length > 0) {
      user = user.toObject();
      user.children = linkedChildren;
    }
  }

  const dialect = req.clientDialect || 'website';
  const serializedUser = user ? serializeUserForDialect(user, dialect) : null;
  res.json({ success: true, user: serializedUser, data: serializedUser });
});

// @desc    Update profile
// @route   PUT /api/auth/profile
// @access  Private
const updateProfile = asyncHandler(async (req, res) => {
  const GENDERS = ['male', 'female', 'other'];
  const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  const updates = {};
  const body = req.body || {};

  if (body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ success: false, message: 'Name must be between 2 and 80 characters' });
    }
    updates.name = name;
  }
  if (body.phone !== undefined) {
    const phone = String(body.phone || '').trim();
    if (phone && !/^[+\d][\d\s()-]{5,19}$/.test(phone)) {
      return res.status(400).json({ success: false, message: 'Enter a valid phone number' });
    }
    updates.phone = phone;
  }
  if (body.avatar !== undefined) {
    const avatar = String(body.avatar || '').trim();
    if (avatar && !/^(\/uploads\/|https?:\/\/)/.test(avatar)) {
      return res.status(400).json({ success: false, message: 'Avatar must be an uploaded file URL' });
    }
    updates.avatar = avatar || null;
  }
  if (body.gender !== undefined) {
    const gender = String(body.gender || '').trim();
    if (gender && !GENDERS.includes(gender)) {
      return res.status(400).json({ success: false, message: 'Invalid gender value' });
    }
    updates.gender = gender || null;
  }
  if (body.dateOfBirth !== undefined) {
    const raw = String(body.dateOfBirth || '').trim();
    if (raw) {
      const dob = new Date(raw);
      if (Number.isNaN(dob.getTime()) || dob > new Date() || dob.getFullYear() < 1900) {
        return res.status(400).json({ success: false, message: 'Enter a valid date of birth' });
      }
      updates.dateOfBirth = dob;
    } else {
      updates.dateOfBirth = null;
    }
  }
  if (body.address !== undefined) {
    const address = String(body.address || '').trim();
    if (address.length > 300) {
      return res.status(400).json({ success: false, message: 'Address must be under 300 characters' });
    }
    updates.address = address;
  }
  if (body.bloodGroup !== undefined) {
    const bloodGroup = String(body.bloodGroup || '').trim().toUpperCase();
    if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) {
      return res.status(400).json({ success: false, message: 'Invalid blood group' });
    }
    updates.bloodGroup = bloodGroup || null;
  }

  if (!Object.keys(updates).length) {
    return res.status(400).json({ success: false, message: 'No valid fields to update' });
  }

  const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true })
    .populate('collegeId', 'name code logo')
    .populate('parentId', 'name email phone');

  logAudit(req, 'update_profile', 'user', { resourceId: user._id, description: `Profile updated: ${user.email}`, metadata: updates });

  emitDataChange(req, {
    userIds: [String(user._id)],
    resource: 'profile',
    action: 'updated',
    user: serializeUserForDialect(user, 'website'),
  });

  const dialect = req.clientDialect || 'website';
  const serializedUser = serializeUserForDialect(user, dialect);
  res.json({ success: true, message: 'Profile updated', user: serializedUser });
});

// @desc    Change password
// @route   PUT /api/auth/change-password
// @access  Private
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ success: false, message: 'Current password and new password are required' });
  }

  if (!isStrongPassword(newPassword)) {
    return res.status(400).json({ success: false, message: PASSWORD_POLICY_MESSAGE });
  }

  if (currentPassword === newPassword) {
    return res.status(400).json({ success: false, message: 'New password must be different from the current one' });
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!user || !user.password) {
    return res.status(400).json({ success: false, message: 'Current password is not set or account not found' });
  }

  let isMatch = false;
  try {
    isMatch = await user.matchPassword(currentPassword);
  } catch (err) {
    isMatch = false;
  }
  if (!isMatch) {
    return res.status(400).json({ success: false, message: 'Current password is incorrect' });
  }

  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  logAudit(req, 'password_change', 'user', { resourceId: user._id, description: `Password changed for: ${user.email}` });

  res.json({ success: true, message: 'Password changed successfully' });
});

// @desc    Send OTP to email
// @route   POST /api/auth/send-otp
// @access  Public
const sendOTPHandler = asyncHandler(async (req, res) => {
  const email = req.body?.email;
  const phone = req.body?.phone;
  if (!email && phone) {
    return sendPhoneOTP(req, res);
  }
  if (!email) {
    return res.status(400).json({ success: false, message: 'Email or phone is required' });
  }

  // Generate 6-digit OTP
  const otpCode = crypto.randomInt(100000, 999999).toString();

  // Delete any existing OTPs for this email
  await OTP.deleteMany({ email: email.toLowerCase(), verified: false });

  // Store OTP in database (expires in 10 minutes)
  await OTP.create({
    email: email.toLowerCase(),
    otp: otpCode,
    type: 'login',
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  // Prefer RapidAPI when EMAIL_OTP_PROVIDER=rapidapi, otherwise try SMTP first
  // and fall back to RapidAPI when SMTP is unconfigured or fails (e.g. Render SMTP timeout).
  const normalizedEmail = email.toLowerCase();
  const preferRapidApi = String(process.env.EMAIL_OTP_PROVIDER || '').trim().toLowerCase() === 'rapidapi';
  const result = (preferRapidApi && isRapidApiEmailOtpConfigured())
    ? { success: false, skipped: true }
    : await sendOTPEmail(email, otpCode);
  if (!result.success && isRapidApiEmailOtpConfigured()) {
    const rapidRes = await sendRapidApiOtp(normalizedEmail, otpCode);
    if (!rapidRes.success) {
      await OTP.deleteMany({ email: normalizedEmail, type: 'login', verified: false });
      return res.status(502).json({ success: false, message: 'Could not send OTP email. Please try again shortly.' });
    }
    await OTP.updateOne(
      { email: normalizedEmail, type: 'login', verified: false },
      { $set: { otp: RAPIDAPI_OTP_MARKER } }
    );
    return res.json({ success: true, message: 'OTP sent to your email', provider: 'rapidapi' });
  }
  if (result.skipped) {
    return res.status(200).json({
      success: true,
      message: 'OTP generated (email not sent: email service not configured).',
      otp: process.env.NODE_ENV === 'development' ? otpCode : undefined,
    });
  }
  if (!result.success) {
    return res.status(502).json({ success: false, message: 'Failed to send OTP email. Please try again.' });
  }

  res.json({ success: true, message: 'OTP sent to your email' });
});

// @desc    Verify OTP and login
// @route   POST /api/auth/verify-otp-login
// @access  Public
const verifyOTPLogin = asyncHandler(async (req, res) => {
  const { email, phone, otp, role } = req.body;

  if (!email && phone) {
    return verifyPhoneOTP(req, res);
  }

  if (!email || !otp) {
    return res.status(400).json({ success: false, message: 'Email and OTP are required' });
  }

  // Find OTP record
  const otpRecord = await OTP.findOne({
    email: email.toLowerCase(),
    type: 'login',
    verified: false,
    expiresAt: { $gt: new Date() },
  });

  if (!otpRecord) {
    return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
  }

  // Check attempts
  if (otpRecord.attempts >= 5) {
    return res.status(429).json({ success: false, message: 'Too many OTP attempts. Please request a new code.' });
  }

  // Verify OTP (RapidAPI server-side check or constant-time local check)
  if (otpRecord.otp === RAPIDAPI_OTP_MARKER) {
    const rapidCheck = await verifyRapidApiOtp(email.toLowerCase(), otp);
    if (rapidCheck.providerError) {
      return res.status(502).json({ success: false, message: 'Email OTP verification service is temporarily unavailable.' });
    }
    if (!rapidCheck.success) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      return res.status(400).json({ success: false, message: 'Invalid OTP' });
    }
  } else {
    const providedLoginOtp = Buffer.from(String(otp), 'utf8');
    const storedLoginOtp = Buffer.from(String(otpRecord.otp || ''), 'utf8');
    if (providedLoginOtp.length !== storedLoginOtp.length || !crypto.timingSafeEqual(providedLoginOtp, storedLoginOtp)) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      return res.status(400).json({ success: false, message: 'Invalid OTP' });
    }
  }

  // Mark OTP as verified
  otpRecord.verified = true;
  await otpRecord.save();

  // Find or create user
  let user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    // Auto-create user with OTP login (disallow superadmin/faculty/collegeAdmin privilege escalation)
    const userRole = (role === 'student' || role === 'parent') ? role : 'student';
    user = await User.create({
      name: email.split('@')[0],
      email: email.toLowerCase(),
      password: crypto.randomBytes(16).toString('hex'),
      role: userRole,
      tokenVersion: 0,
    });
  }

  // Block deactivated/suspended accounts even on OTP login
  if (!user.isActive || (user.status && user.status !== 'active')) {
    return res.status(401).json({ success: false, message: 'Account has been deactivated' });
  }

  // Update last login
  user.lastLogin = new Date();
  await user.save({ validateBeforeSave: false });

  logAudit(req, 'otp-login', 'user', { resourceId: user._id, description: `OTP login: ${user.email}`, metadata: { role: user.role } });

  const token = generateToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });
  const refreshToken = generateRefreshToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });

  let subscriptionActive = null;
  if (isCollegeAdmin(user) && user.collegeId) {
    subscriptionActive = await hasActiveCollegeAccess(user.collegeId);
  }

  const dialect = req.clientDialect || 'website';
  res.json({
    success: true,
    message: 'Login successful',
    token,
    refreshToken,
    user: serializeUserForDialect(user, dialect),
    subscriptionActive,
  });
});

// @desc    Send verification OTP for registration
// @route   POST /api/auth/send-verification-otp
// @access  Public
const sendVerificationOTP = asyncHandler(async (req, res) => {
  const email = req.body?.email;
  const phone = req.body?.phone;
  if (!email && phone) {
    return sendPhoneOTP(req, res);
  }
  if (!email) {
    return res.status(400).json({ success: false, message: 'Email or phone is required' });
  }

  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    return res.status(404).json({ success: false, message: 'No account found with that email' });
  }

  // Generate 6-digit OTP
  const otpCode = crypto.randomInt(100000, 999999).toString();

  // Store OTP
  await OTP.deleteMany({ email: email.toLowerCase(), type: 'registration', verified: false });
  await OTP.create({
    email: email.toLowerCase(),
    otp: otpCode,
    type: 'registration',
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  const normalizedEmail = email.toLowerCase();
  const preferRapidApi = String(process.env.EMAIL_OTP_PROVIDER || '').trim().toLowerCase() === 'rapidapi';
  const result = (preferRapidApi && isRapidApiEmailOtpConfigured())
    ? { success: false, skipped: true }
    : await sendVerificationOTPEmail(email, otpCode, user.name);
  if (!result.success && isRapidApiEmailOtpConfigured()) {
    const rapidRes = await sendRapidApiOtp(normalizedEmail, otpCode);
    if (!rapidRes.success) {
      await OTP.deleteMany({ email: normalizedEmail, type: 'registration', verified: false });
      return res.status(502).json({ success: false, message: 'Could not send verification email. Please try again shortly.' });
    }
    await OTP.updateOne(
      { email: normalizedEmail, type: 'registration', verified: false },
      { $set: { otp: RAPIDAPI_OTP_MARKER } }
    );
    return res.json({ success: true, message: 'Verification code sent to your email', provider: 'rapidapi' });
  }
  if (result.skipped) {
    return res.status(200).json({
      success: true,
      message: 'Verification OTP generated (email not sent: email service not configured).',
      otp: process.env.NODE_ENV === 'development' ? otpCode : undefined,
    });
  }
  if (!result.success) {
    return res.status(502).json({ success: false, message: 'Failed to send verification email. Please try again.' });
  }

  res.json({ success: true, message: 'Verification code sent to your email' });
});

// @desc    Verify email with OTP
// @route   POST /api/auth/verify-email
// @access  Public
const verifyEmail = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ success: false, message: 'Email and OTP are required' });
  }

  const otpRecord = await OTP.findOne({
    email: email.toLowerCase(),
    type: 'registration',
    verified: false,
    expiresAt: { $gt: new Date() },
  });

  if (!otpRecord) {
    return res.status(400).json({ success: false, message: 'Invalid or expired verification code' });
  }

  if (otpRecord.attempts >= 5) {
    return res.status(429).json({ success: false, message: 'Too many verification attempts. Please request a new code.' });
  }

  if (otpRecord.otp === RAPIDAPI_OTP_MARKER) {
    const rapidCheck = await verifyRapidApiOtp(email.toLowerCase(), otp);
    if (rapidCheck.providerError) {
      return res.status(502).json({ success: false, message: 'Email OTP verification service is temporarily unavailable.' });
    }
    if (!rapidCheck.success) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      return res.status(400).json({ success: false, message: 'Invalid verification code' });
    }
  } else {
    const providedOtp = Buffer.from(String(otp), 'utf8');
    const storedOtp = Buffer.from(String(otpRecord.otp || ''), 'utf8');
    if (providedOtp.length !== storedOtp.length || !crypto.timingSafeEqual(providedOtp, storedOtp)) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      return res.status(400).json({ success: false, message: 'Invalid verification code' });
    }
  }

  otpRecord.verified = true;
  await otpRecord.save();

  // Mark user as verified (add field to User model if needed)
  await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    { isEmailVerified: true }
  );

  res.json({ success: true, message: 'Email verified successfully' });
});

// @desc    Get device trust status
// @route   POST /api/auth/check-device
// @access  Public
const checkDevice = asyncHandler(async (req, res) => {
  const { email, deviceFingerprint } = req.body;

  if (!email || !deviceFingerprint) {
    return res.status(400).json({ success: false, trusted: false });
  }

  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    return res.status(404).json({ success: false, trusted: false });
  }

  const trustedDevice = user.trustedDevices?.find(d => d.fingerprint === deviceFingerprint);
  const isTrusted = trustedDevice && trustedDevice.expiresAt > new Date();

  res.json({ success: true, trusted: isTrusted });
});

// @desc    Login/Register with Google OAuth
// @route   POST /api/auth/google-login
// @access  Public
// Known-good origin used as a control when probing Google, so we never warn the
// user just because Google refused our own server-side request. It must be an
// origin that is already listed in "Authorized JavaScript origins".
function controlGoogleOrigin() {
  const override = `${process.env.GOOGLE_ALLOWED_ORIGIN_PROBE || ''}`.trim().replace(/\/+$/, '');
  return override || 'https://vishvaerp.vercel.app';
}

async function probeGoogleOrigin(origin) {
  const url = `https://accounts.google.com/gsi/button?client_id=${encodeURIComponent(GOOGLE_CLIENT_IDS[0])}&theme=outline&size=large`;
  try {
    const response = await fetch(url, {
      headers: {
        Origin: origin,
        // Google rejects the default Node/undici user agent outright (403 for every
        // origin), which would make every origin look "blocked". Send a browser one.
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: '*/*',
      },
      redirect: 'manual',
    });
    return response.status;
  } catch (err) {
    console.warn('[Google Auth] Origin probe failed:', err.message);
    return null;
  }
}

// Cache of origin probe results. Without a cache every call would trigger two
// outbound requests to Google, which turns this public endpoint into a
// request amplifier against a third party and an origin-enumeration oracle.
const GOOGLE_ORIGIN_CACHE = new Map();
const GOOGLE_ORIGIN_CACHE_TTL = 10 * 60 * 1000;
const GOOGLE_ORIGIN_CACHE_MAX = 100;

function cacheGet(key) {
  const entry = GOOGLE_ORIGIN_CACHE.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    GOOGLE_ORIGIN_CACHE.delete(key);
    return undefined;
  }
  return entry.value;
}

function cacheSet(key, value) {
  if (GOOGLE_ORIGIN_CACHE.size >= GOOGLE_ORIGIN_CACHE_MAX) {
    const oldest = GOOGLE_ORIGIN_CACHE.keys().next().value;
    if (oldest !== undefined) GOOGLE_ORIGIN_CACHE.delete(oldest);
  }
  GOOGLE_ORIGIN_CACHE.set(key, { value, expiresAt: Date.now() + GOOGLE_ORIGIN_CACHE_TTL });
}

// @desc    Tell the frontend whether this origin is allowed to use Google Sign-In
// @route   POST /api/auth/google-origin-check
// @access  Public
const googleOriginCheck = asyncHandler(async (req, res) => {
  const origin = typeof req.body.origin === 'string' ? req.body.origin.trim().replace(/\/+$/, '') : '';
  if (!/^https?:\/\/[^/\s]+$/.test(origin)) {
    return res.status(400).json({ success: false, message: 'Invalid origin' });
  }

  const cached = cacheGet(origin);
  if (cached !== undefined) {
    return res.json({ success: true, allowed: cached });
  }

  const [status, controlStatus] = await Promise.all([
    probeGoogleOrigin(origin),
    probeGoogleOrigin(controlGoogleOrigin()),
  ]);

  if (status === null || controlStatus === null) {
    // Google unreachable (or blocking our probe): report "unknown", never a false alarm.
    return res.json({ success: true, allowed: null });
  }

  const controlAllowed = controlStatus !== 403;
  const allowed = controlAllowed ? status !== 403 : null;
  cacheSet(origin, allowed);
  res.json({ success: true, allowed });
});

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_WEB_CODE_TTL_MS = 2 * 60 * 1000;
const consumedOAuthTokens = new Map();
const APP_OAUTH_REDIRECT = (process.env.GOOGLE_APP_REDIRECT_URI || 'vishvaerp://auth').trim();
const DEFAULT_WEB_OAUTH_ORIGIN = 'https://vishvaerp.onrender.com';
const DEFAULT_GOOGLE_REDIRECT_URI = `${DEFAULT_WEB_OAUTH_ORIGIN}/api/auth/google/callback`;
const ALLOWED_WEB_OAUTH_PATHS = new Set(['/pages/login.html', '/pages/register.html']);

function resolveGoogleOAuthConfig() {
  const clientId = (GOOGLE_CLIENT_IDS[0] || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const redirectUri = (process.env.GOOGLE_REDIRECT_URI || DEFAULT_GOOGLE_REDIRECT_URI).trim().replace(/\/+$/, '');
  return { clientId, clientSecret, redirectUri };
}

function pruneConsumedOAuthTokens() {
  const now = Date.now();
  for (const [k, expiresAt] of consumedOAuthTokens) {
    if (expiresAt < now) consumedOAuthTokens.delete(k);
  }
}

function signOAuthPayload(purpose, payload, ttlMs) {
  const jti = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + ttlMs;
  const payloadB64 = Buffer.from(JSON.stringify({ jti, exp, ...payload }), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${purpose}:${payloadB64}`)
    .digest('hex');
  return `${payloadB64}.${sig}`;
}

function verifyAndConsumeOAuthPayload(purpose, token) {
  if (!token || typeof token !== 'string') return null;
  pruneConsumedOAuthTokens();

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${purpose}:${payloadB64}`)
    .digest('hex');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed.jti !== 'string' || !Number.isFinite(parsed.exp) || parsed.exp < Date.now()) {
    return null;
  }

  const tokenKey = `${purpose}:${parsed.jti}`;
  if (consumedOAuthTokens.has(tokenKey)) return null;
  consumedOAuthTokens.set(tokenKey, parsed.exp);
  return parsed;
}

/** Sign a short-lived HMAC OAuth state token so callbacks survive server restarts. */
function signGoogleOAuthState(meta = {}) {
  const payload = {};
  if (meta && typeof meta.redirectTarget === 'string' && meta.redirectTarget) {
    payload.r = meta.redirectTarget;
  }
  if (meta && typeof meta.role === 'string' && meta.role) {
    payload.rl = meta.role;
  }
  return signOAuthPayload('oauth-state', payload, OAUTH_STATE_TTL_MS);
}

function verifyAndConsumeGoogleOAuthState(state) {
  const decoded = verifyAndConsumeOAuthPayload('oauth-state', state);
  if (!decoded) return { valid: false, redirectTarget: APP_OAUTH_REDIRECT };
  return {
    valid: true,
    redirectTarget: typeof decoded.r === 'string' && decoded.r ? decoded.r : APP_OAUTH_REDIRECT,
    role: typeof decoded.rl === 'string' && decoded.rl ? decoded.rl : undefined,
  };
}

function consumeGoogleOAuthState(state) {
  return verifyAndConsumeGoogleOAuthState(state).valid;
}

function signGoogleWebExchangeCode(user) {
  return signOAuthPayload(
    'web-oauth-code',
    { uid: String(user._id), tv: Number(user.tokenVersion || 0) },
    OAUTH_WEB_CODE_TTL_MS
  );
}

function getAllowedWebOAuthOrigins() {
  return new Set([
    DEFAULT_WEB_OAUTH_ORIGIN,
    'https://vishvaerp.vercel.app',
    ...getConfiguredOrigins(),
    ...(process.env.NODE_ENV !== 'production' ? getLocalAllowedOrigins() : []),
  ]);
}

function isWebOAuthTarget(target) {
  return /^https?:\/\//i.test(String(target || ''));
}

function resolveSafeOAuthReturnTarget(rawRedirect, req) {
  const raw = typeof rawRedirect === 'string' ? rawRedirect.trim() : '';
  if (!raw || raw === APP_OAUTH_REDIRECT) {
    return { target: APP_OAUTH_REDIRECT, isWeb: false };
  }

  const allowedOrigins = getAllowedWebOAuthOrigins();
  if (raw.startsWith('/pages/')) {
    try {
      const reqHost = req?.get?.('host');
      const localOrigin = (process.env.NODE_ENV !== 'production' && reqHost && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqHost))
        ? `${req.protocol || 'http'}://${reqHost}`
        : DEFAULT_WEB_OAUTH_ORIGIN;
      const parsed = new URL(raw, localOrigin);
      if (ALLOWED_WEB_OAUTH_PATHS.has(parsed.pathname)) {
        return { target: `${parsed.origin}${parsed.pathname}`, isWeb: true };
      }
    } catch {}
    return null;
  }

  try {
    const parsed = new URL(raw);
    const allowedProtocol = parsed.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:');
    if (!allowedProtocol) return null;
    if (!allowedOrigins.has(parsed.origin) || !ALLOWED_WEB_OAUTH_PATHS.has(parsed.pathname)) {
      return null;
    }
    return { target: `${parsed.origin}${parsed.pathname}`, isWeb: true };
  } catch {
    return null;
  }
}

/** Find, link, or provision an ERP user from a verified Google ID payload. */
async function resolveOrProvisionGoogleUser({ googleId, email, name, picture, role }) {
  let user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    const requestedCanonical = canonicalRole(role);
    if (role && !GOOGLE_PROVISION_ROLES.has(role) && !GOOGLE_PROVISION_ROLES.has(requestedCanonical)) {
      return {
        error: {
          statusCode: 403,
          message: `${role} accounts cannot be created with Google sign-in. Pick another role or sign in with your password.`,
        },
      };
    }
    const userRole = GOOGLE_PROVISION_ROLES.has(role)
      ? role
      : (GOOGLE_PROVISION_ROLES.has(requestedCanonical) ? toWebsiteRole(requestedCanonical) : 'student');

    let assignedCollegeId = null;
    if (isCollegeAdmin({ role: userRole })) {
      const { endDate } = buildTrialWindow();
      const newCollege = await College.create({
        name: `${name || email.split('@')[0]}'s College`,
        code: `COL-${Math.floor(1000 + Math.random() * 9000)}`,
        address: 'To be updated',
        email: email.toLowerCase(),
        plan: 'basic',
        planExpiry: endDate,
        isActive: true,
      });
      assignedCollegeId = newCollege._id;
    }

    user = await User.create({
      name: name || email.split('@')[0],
      email: email.toLowerCase(),
      password: crypto.randomBytes(32).toString('hex'),
      role: userRole,
      collegeId: assignedCollegeId,
      avatar: picture || null,
      isEmailVerified: true,
      googleId,
    });

    if (isCollegeAdmin({ role: userRole }) && assignedCollegeId) {
      await College.findByIdAndUpdate(assignedCollegeId, { adminId: user._id }, { runValidators: false });
      await ensureCollegeTrialSubscription(assignedCollegeId, 'basic');
    }
  } else {
    let dirty = false;
    if (!user.googleId) {
      user.googleId = googleId;
      dirty = true;
    }
    if (picture && !user.avatar) {
      user.avatar = picture;
      dirty = true;
    }
    if (!user.isEmailVerified) {
      user.isEmailVerified = true;
      dirty = true;
    }
    if (dirty) {
      await user.save({ validateBeforeSave: false });
    }
  }

  if (!user.isActive || (user.status && user.status !== 'active')) {
    return { error: { statusCode: 401, message: 'Account has been deactivated' } };
  }

  user.lastLogin = new Date();
  await user.save({ validateBeforeSave: false });
  return { user };
}

async function buildGoogleAuthSessionPayload(req, user, message = 'Google login successful') {
  const token = generateToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });
  const refreshToken = generateRefreshToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });

  let subscriptionActive = null;
  if (isCollegeAdmin(user) && user.collegeId) {
    subscriptionActive = await hasActiveCollegeAccess(user.collegeId);
  }

  let children = user.children || [];
  if (user.role === 'parent' && (!children || !children.length)) {
    const linked = await User.find({ collegeId: user.collegeId, role: 'student', parentId: user._id })
      .select('name email phone rollNo semester department collegeId dateOfBirth gender bloodGroup admissionDate enrollmentNo section address createdAt')
      .populate('collegeId', 'name code');
    if (linked.length > 0) children = linked;
  }

  const dialect = req.clientDialect || 'website';
  const baseUser = serializeUserForDialect(user, dialect);
  return {
    success: true,
    message,
    token,
    refreshToken,
    user: {
      ...baseUser,
      ...(user.role === 'parent' ? { children } : {}),
    },
    subscriptionActive,
  };
}

const googleStart = asyncHandler(async (req, res) => {
  const { clientId, clientSecret, redirectUri } = resolveGoogleOAuthConfig();
  if (!clientId || !clientSecret || !redirectUri) {
    return res.status(503).json({ success: false, message: 'Google Sign-In OAuth redirect is not configured on this server.' });
  }
  const resolvedRedirect = resolveSafeOAuthReturnTarget(req.query?.redirect, req);
  if (!resolvedRedirect) {
    return res.status(400).json({ success: false, message: 'Invalid OAuth redirect URL.' });
  }
  const requestedRole = typeof req.query?.role === 'string' && req.query.role.trim()
    ? req.query.role.trim().slice(0, 32)
    : undefined;
  const state = signGoogleOAuthState({ redirectTarget: resolvedRedirect.target, role: requestedRole });
  const oauthClient = new OAuth2Client(clientId, clientSecret, redirectUri);
  const authUrl = oauthClient.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state,
    prompt: 'select_account',
  });
  return res.redirect(authUrl);
});

const googleCallback = asyncHandler(async (req, res) => {
  const { code, state, error } = req.query || {};
  const stateResult = verifyAndConsumeGoogleOAuthState(state);
  const target = stateResult.valid ? stateResult.redirectTarget : APP_OAUTH_REDIRECT;
  const isWeb = isWebOAuthTarget(target);
  const fail = (msg) => {
    const param = isWeb ? 'oauth_error' : 'error';
    return res.redirect(`${target}?${param}=${encodeURIComponent(msg)}`);
  };

  if (error) return fail(String(error));
  if (!stateResult.valid) return fail('Sign-in session expired. Please try again.');
  if (!code) return fail('Missing authorization code.');

  const { clientId, clientSecret, redirectUri } = resolveGoogleOAuthConfig();
  if (!clientId || !clientSecret || !redirectUri) {
    return fail('Google Sign-In OAuth redirect is not configured on this server.');
  }
  const oauthClient = new OAuth2Client(clientId, clientSecret, redirectUri);
  try {
    const { tokens } = await oauthClient.getToken(String(code));
    if (!tokens?.id_token) return fail('No identity token returned by Google.');
    const ticket = await oauthClient.verifyIdToken({ idToken: tokens.id_token, audience: GOOGLE_CLIENT_IDS });
    const payload = ticket.getPayload();
    if (!payload?.email || payload.email_verified !== true) return fail('Google account email is not verified.');

    const { user, error: provisionErr } = await resolveOrProvisionGoogleUser({
      googleId: payload.sub,
      email: payload.email,
      name: payload.name,
      picture: payload.picture,
      role: stateResult.role,
    });
    if (provisionErr) return fail(provisionErr.message);

    logAudit(req, 'google-login', 'user', { resourceId: user._id, description: `Google login: ${user.email}`, metadata: { role: user.role, flow: isWeb ? 'web-oauth-callback' : 'oauth-callback' } });
    if (isWeb) {
      const oauthCode = signGoogleWebExchangeCode(user);
      return res.redirect(`${target}?oauth_code=${encodeURIComponent(oauthCode)}`);
    }
    const jwtTok = generateToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });
    return res.redirect(`${target}?token=${encodeURIComponent(jwtTok)}&ok=1`);
  } catch (err) {
    return fail(err.message || 'Google sign-in failed.');
  }
});

const googleExchange = asyncHandler(async (req, res) => {
  const code = req.body?.code;
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ success: false, message: 'Google authorization exchange code is required' });
  }

  const payload = verifyAndConsumeOAuthPayload('web-oauth-code', code.trim());
  if (!payload || !payload.uid) {
    return res.status(401).json({ success: false, message: 'Google sign-in session expired. Please try again.' });
  }

  const user = await User.findById(payload.uid);
  if (!user || !user.isActive || (user.status && user.status !== 'active')) {
    return res.status(401).json({ success: false, message: 'Account not found or has been deactivated' });
  }
  if (Number(user.tokenVersion || 0) !== Number(payload.tv || 0)) {
    return res.status(401).json({ success: false, message: 'Session invalidated. Please sign in again.' });
  }

  res.json(await buildGoogleAuthSessionPayload(req, user, 'Google login successful'));
});

const googleLogin = asyncHandler(async (req, res) => {
  const credential = req.body?.credential || req.body?.idToken;
  const role = req.body?.role;
  if (!credential) {
    return res.status(400).json({ success: false, message: 'Google credential is required' });
  }

  let ticket;
  try {
    ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_IDS,
    });
  } catch (err) {
    console.error('[Google Auth] Token verification failed:', err.message);
    return res.status(401).json({ success: false, message: 'Invalid or expired Google credential' });
  }

  const payload = ticket.getPayload();
  if (!payload) {
    return res.status(401).json({ success: false, message: 'Invalid Google credential' });
  }

  const tokenAudience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!tokenAudience.some((aud) => GOOGLE_CLIENT_IDS.includes(aud))) {
    return res.status(401).json({ success: false, message: 'Google credential was issued for a different application' });
  }

  const { sub: googleId, email, name, picture } = payload;

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email not available from Google account' });
  }

  if (payload.email_verified !== true) {
    return res.status(403).json({ success: false, message: 'Your Google account email address is not verified' });
  }

  const { user, error: provisionErr } = await resolveOrProvisionGoogleUser({ googleId, email, name, picture, role });
  if (provisionErr) {
    return res.status(provisionErr.statusCode).json({ success: false, message: provisionErr.message });
  }

  logAudit(req, 'google-login', 'user', { resourceId: user._id, description: `Google login: ${user.email}`, metadata: { role: user.role } });
  res.json(await buildGoogleAuthSessionPayload(req, user, 'Google login successful'));
});

// @desc    Send OTP to phone via WhatsApp
// @route   POST /api/auth/send-phone-otp
// @access  Public
const sendPhoneOTP = asyncHandler(async (req, res) => {
  const { phone } = req.body;
  if (!phone) {
    return res.status(400).json({ success: false, message: 'Phone number is required' });
  }

  const cleaned = phone.replace(/\s/g, '');
  const phoneRegex = /^\+[1-9]\d{6,14}$/;
  if (!phoneRegex.test(cleaned)) {
    return res.status(400).json({ success: false, message: 'Invalid phone number format. Use +[country][number] (e.g. +919876543210)' });
  }

  const otpCode = crypto.randomInt(100000, 999999).toString();

  await OTP.deleteMany({ phone: cleaned, type: 'phone-login', verified: false });

  await OTP.create({
    phone: cleaned,
    otp: otpCode,
    type: 'phone-login',
    channel: 'whatsapp',
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  const result = await sendWhatsApp(cleaned,
    `🔐 *VishvaERP Login OTP*\n\nYour verification code is:\n\n*${otpCode}*\n\nThis code expires in 10 minutes.\nDo not share this code with anyone.\n\n- VishvaERP Team`
  );

  if (result.success) {
    res.json({ success: true, message: 'OTP sent to your WhatsApp', sid: result.sid });
  } else {
    res.status(200).json({
      success: true,
      message: 'OTP generated (WhatsApp not delivered).',
      otp: process.env.NODE_ENV === 'development' ? otpCode : undefined,
      debug: result.message,
    });
  }
});

// @desc    Verify phone OTP and login
// @route   POST /api/auth/verify-phone-otp
// @access  Public
const verifyPhoneOTP = asyncHandler(async (req, res) => {
  const { phone, otp, role } = req.body;

  if (!phone || !otp) {
    return res.status(400).json({ success: false, message: 'Phone and OTP are required' });
  }

  const cleaned = phone.replace(/\s/g, '');

  const otpRecord = await OTP.findOne({
    phone: cleaned,
    type: 'phone-login',
    verified: false,
    expiresAt: { $gt: new Date() },
  });

  if (!otpRecord) {
    return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
  }

  if (otpRecord.attempts >= 5) {
    return res.status(429).json({ success: false, message: 'Too many OTP attempts. Please request a new code.' });
  }

  const providedPhoneOtp = Buffer.from(String(otp), 'utf8');
  const storedPhoneOtp = Buffer.from(String(otpRecord.otp || ''), 'utf8');
  if (providedPhoneOtp.length !== storedPhoneOtp.length || !crypto.timingSafeEqual(providedPhoneOtp, storedPhoneOtp)) {
    otpRecord.attempts += 1;
    await otpRecord.save();
    return res.status(400).json({ success: false, message: 'Invalid OTP' });
  }

  otpRecord.verified = true;
  await otpRecord.save();

  let user = await User.findOne({ phone: cleaned });

  if (!user) {
    const userRole = (role === 'student' || role === 'parent') ? role : 'student';
    user = await User.create({
      name: `User ${cleaned.slice(-4)}`,
      email: `phone_${cleaned.replace('+', '')}@vishvaerp.local`,
      phone: cleaned,
      password: crypto.randomBytes(16).toString('hex'),
      role: userRole,
      tokenVersion: 0,
    });
  }

  if (!user.isActive || (user.status && user.status !== 'active')) {
    return res.status(401).json({ success: false, message: 'Account has been deactivated' });
  }

  user.lastLogin = new Date();
  await user.save({ validateBeforeSave: false });

  logAudit(req, 'phone-otp-login', 'user', { resourceId: user._id, description: `Phone OTP login: ${cleaned}`, metadata: { role: user.role } });

  const token = generateToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });
  const refreshToken = generateRefreshToken({ id: user._id, sub: user._id, role: user.role, collegeId: user.collegeId, tokenVersion: user.tokenVersion || 0 });

  let subscriptionActive = null;
  if (isCollegeAdmin(user) && user.collegeId) {
    subscriptionActive = await hasActiveCollegeAccess(user.collegeId);
  }

  const dialect = req.clientDialect || 'website';
  res.json({
    success: true,
    message: 'Login successful',
    token,
    refreshToken,
    user: serializeUserForDialect(user, dialect),
    subscriptionActive,
  });
});

// @desc    Mint short-lived, scope-bound download ticket for protected GET exports
// @route   POST /api/auth/download-ticket
// @access  Private
const downloadTicket = asyncHandler(async (req, res) => {
  const pathInput = req.body?.path || req.body?.url || req.query?.path;
  if (!pathInput || typeof pathInput !== 'string') {
    return res.status(400).json({ success: false, message: 'Download path is required' });
  }
  const normalized = normalizeTicketPath(pathInput);
  if (!normalized || !normalized.startsWith('/api')) {
    return res.status(400).json({ success: false, message: 'Download path must be a /api path' });
  }

  const ticket = generateDownloadTicket({
    userId: req.user._id,
    collegeId: req.collegeId || req.user.collegeId || null,
    path: normalized,
    ttlSeconds: 90,
  });

  res.json({
    success: true,
    ticket,
    expiresIn: 90,
    path: normalized,
  });
});

// @desc    Logout user and invalidate active tokens
// @route   POST /api/auth/logout
// @access  Private
const logout = asyncHandler(async (req, res) => {
  if (req.user) {
    req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;
    await req.user.save({ validateBeforeSave: false });
    logAudit(req, 'logout', 'user', { resourceId: req.user._id, description: `User logged out: ${req.user.email}` });
  }
  res.json({ success: true, message: 'Logged out successfully' });
});

module.exports = {
  register,
  login,
  logout,
  refreshToken,
  forgotPassword,
  resetPassword,
  getMe,
  updateProfile,
  changePassword,
  sendOTPHandler,
  verifyOTPLogin,
  sendVerificationOTP,
  verifyEmail,
  checkDevice,
  googleLogin,
  googleStart,
  googleCallback,
  googleExchange,
  googleOriginCheck,
  signGoogleOAuthState,
  verifyAndConsumeGoogleOAuthState,
  consumeGoogleOAuthState,
  resolveGoogleOAuthConfig,
  resolveSafeOAuthReturnTarget,
  signGoogleWebExchangeCode,
  sendPhoneOTP,
  verifyPhoneOTP,
  downloadTicket,
};
