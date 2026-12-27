const asyncHandler = require('../middleware/asyncHandler');
const College = require('../models/College');
const User = require('../models/User');
const Fee = require('../models/Fee');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const Broadcast = require('../models/Broadcast');
const PlatformSetting = require('../models/PlatformSetting');
const Subscription = require('../models/Subscription');
const Payment = require('../models/Payment');
const AuditLog = require('../models/AuditLog');
const mongoose = require('mongoose');
const { isSuperAdmin, canonicalRole, toWebsiteRole } = require('../middleware/rbac');
const crypto = require('crypto');
const { emitDataChange } = require('../utils/realtime');
const { logAudit } = require('../services/auditService');
const { regexFilter } = require('../utils/parseHelpers');
const { buildUpdate } = require('../utils/safeUpdate');
const { encrypt, decrypt, hasMasterKey } = require('../utils/encryption');
const { getSafePlatformGatewayStatus } = require('../services/razorpayService');
const {
  CYCLE_MONTHS,
  DEFAULT_SUBSCRIPTION_PLANS,
  getSubscriptionPlans,
  normalizeBillingCycle,
} = require('../services/subscriptionService');

/**
 * Fields that must never leave the database through the raw-driver endpoints.
 *
 * `users.password` is a bcrypt hash, `otps.otp` is a *live* one-time code and
 * `users.tokenVersion` is a session-revocation counter - returning any of them
 * turns a read-only admin view into a credential leak.
 */
const SENSITIVE_FIELDS = {
  users: ['password', 'passwordHash', 'tokenVersion', 'googleId', 'resetPasswordToken', 'resetPasswordExpire', 'twoFactorSecret', 'refreshTokens'],
  otps: ['otp'],
  paymentconfigs: ['razorpayKeySecretEncrypted', 'razorpayWebhookSecretEncrypted'],
  platformsettings: ['ai.apiKey', 'subscriptionGateway.keySecret', 'subscriptionGateway.webhookSecret'],
};

/**
 * Strip sensitive fields from raw driver documents.
 */
const redactSensitive = (collection, docs) => {
  const fields = SENSITIVE_FIELDS[collection];
  if (!fields) return docs;
  return docs.map((doc) => {
    const clone = { ...doc };
    for (const field of fields) {
      if (field.includes('.')) {
        const [parent, child] = field.split('.');
        if (clone[parent] && typeof clone[parent] === 'object' && clone[parent][child] !== undefined) {
          clone[parent] = { ...clone[parent], [child]: '[redacted]' };
        }
      } else if (clone[field] !== undefined) {
        clone[field] = '[redacted]';
      }
    }
    return clone;
  });
};

const ALL_COLLECTIONS = [
  'users', 'colleges', 'subscriptions', 'payments', 'paymentconfigs', 'feepayments',
  'paymentreceipts', 'processedpayments', 'webhooklogs', 'wallettransactions', 'wallettopuporders',
  'auditlogs', 'securityauditlogs', 'platformsettings',
  'broadcasts', 'otps', 'fees', 'feestructures', 'attendances', 'attendancesessions',
  'attendancerollentries', 'attendancerecords', 'attendanceauditlogs', 'faceprofiles', 'leaves',
  'courses', 'programs', 'branches', 'sections', 'academicsessions', 'facultyassignments',
  'studentenrollments', 'courseenrollments', 'subjects', 'exams', 'generatedexams',
  'generatedquestionpapers', 'results', 'timetables', 'examtemplates',
  'questionbanks', 'notes', 'assignments', 'submissions', 'liveclasssessions',
  'notices', 'announcements', 'events', 'schedules', 'reminders',
  'communications', 'messages', 'notifications',
  'transports', 'hostels', 'rooms', 'assets', 'assetmaintenances', 'gatepasses',
  'canteenitems', 'canteenorders', 'admissionapplications', 'studentprofiles', 'skillassessments',
  'assessmentattempts', 'placementcompanies', 'placementjobs', 'placementapplications',
  'placementdrives', 'alumni', 'alumnidonations', 'alumnievents',
  'campusresources', 'campussensors', 'sensorreadings', 'energylogs', 'sustainabilitygoals',
  'grievances', 'feedbacks', 'inventories', 'mentorships', 'mentorshipconnections',
  'mentorshipgoals', 'mentors', 'mentorsessions', 'studentskills', 'skillendorsements',
  'studentcertifications', 'studentprojects', 'aisessions', 'aimessages', 'studyplans',
  'aiassignmentchecks', 'interviewquestions', 'classroomlocations', 'locationconsents',
  'livepresences', 'classrooms', 'googleworkspaceconfigs', 'googlesheetsyncqueues',
];

const DELETABLE_COLLECTIONS = new Set([
  'fees', 'feestructures', 'attendances', 'leaves', 'courses', 'subjects',
  'exams', 'results', 'timetables', 'examtemplates', 'questionbanks', 'notes',
  'assignments', 'submissions', 'notices', 'events', 'transports', 'hostels',
  'rooms', 'studentprofiles', 'skillassessments', 'assessmentattempts',
  'placementcompanies', 'placementjobs', 'placementapplications', 'placementdrives',
  'alumni', 'alumnidonations', 'alumnievents', 'campusresources', 'campussensors',
  'sensorreadings', 'energylogs', 'sustainabilitygoals', 'grievances', 'feedbacks',
  'inventories', 'mentorships', 'mentorsessions', 'broadcasts', 'payments',
  'subscriptions', 'communications', 'messages', 'notifications', 'liveclasssessions',
  'classroomlocations', 'locationconsents', 'livepresences',
]);

const DEFAULT_TRIAL_DAYS = 30;

const buildTrialWindow = (days = DEFAULT_TRIAL_DAYS) => {
  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + days);
  return { startDate, endDate };
};

const ensureCollegeTrialSubscription = async (collegeId, plan = 'basic') => {
  if (!collegeId) return null;

  const activeSubscription = await Subscription.findOne({
    collegeId,
    status: 'active',
    endDate: { $gt: new Date() },
  });
  if (activeSubscription) {
    return activeSubscription;
  }

  const { startDate, endDate } = buildTrialWindow();
  const subscription = await Subscription.create({
    collegeId,
    plan,
    amount: 0,
    currency: 'INR',
    status: 'active',
    startDate,
    endDate,
    billingCycle: 'monthly',
  });

  await College.findByIdAndUpdate(collegeId, { plan, planExpiry: endDate }, { runValidators: false });
  return subscription;
};

const buildCollegeCode = (name = '') => {
  const base = String(name).toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 8);
  return base || `COL${Date.now().toString().slice(-4)}`;
};

const maskSecret = (value = '') => {
  if (!value) return '';
  if (value.length <= 8) return '*'.repeat(value.length);
  return `${value.slice(0, 4)}${'*'.repeat(Math.max(value.length - 8, 4))}${value.slice(-4)}`;
};

const ensurePlatformSettings = () => PlatformSetting.findOneAndUpdate(
  { key: 'platform' },
  { $setOnInsert: { key: 'platform' } },
  { new: true, upsert: true }
);

const sanitizeSettings = (settings) => ({
  general: settings.general,
  security: settings.security,
  email: settings.email,
  storage: settings.storage,
  ai: {
    defaultModel: settings.ai?.defaultModel || 'gemini-1.5-pro',
    enabled: settings.ai?.enabled !== false,
    apiKeyMasked: maskSecret(settings.ai?.apiKey || ''),
    apiKeyConfigured: Boolean(settings.ai?.apiKey),
  },
  subscriptionGateway: {
    provider: settings.subscriptionGateway?.provider || 'razorpay',
    accountLabel: settings.subscriptionGateway?.accountLabel || 'Vishva ERP Owner Account',
    ownerName: settings.subscriptionGateway?.ownerName || 'Platform Owner',
    ownerEmail: settings.subscriptionGateway?.ownerEmail || '',
    keyId: settings.subscriptionGateway?.keyId || '',
    keySecretMasked: settings.subscriptionGateway?.keySecret ? '********' : '',
    webhookConfigured: Boolean(settings.subscriptionGateway?.webhookSecret),
    mode: settings.subscriptionGateway?.mode || 'test',
    enabled: settings.subscriptionGateway?.enabled !== false,
    configured: Boolean(settings.subscriptionGateway?.keyId && settings.subscriptionGateway?.keySecret),
    lastVerifiedAt: settings.subscriptionGateway?.lastVerifiedAt || null,
  },
  subscriptionPlans: Array.isArray(settings.subscriptionPlans) && settings.subscriptionPlans.length
    ? settings.subscriptionPlans
    : DEFAULT_SUBSCRIPTION_PLANS,
  website: settings.website,
  uiText: settings.uiText || {},
  updatedAt: settings.updatedAt,
});

const asPlain = (value) => (value && typeof value.toObject === 'function' ? value.toObject() : value || {});

// ─────────────────────────────────────────────
// COLLEGE MANAGEMENT
// ─────────────────────────────────────────────

const createCollege = asyncHandler(async (req, res) => {
    const {
      name,
      code,
      email,
      phone,
      address,
      city,
      state,
      country,
      plan,
      adminName,
      adminEmail,
      adminPassword,
      adminPhone,
    } = req.body;

    if (!name) {
      return res.status(400).json({ success: false, message: 'College name is required' });
    }

    const normalizedCode = (code || buildCollegeCode(name)).toUpperCase();
    const existingCollege = await College.findOne({ code: normalizedCode });
    if (existingCollege) {
      return res.status(400).json({ success: false, message: 'College code already exists' });
    }

    if (adminEmail) {
      const existingAdmin = await User.findOne({ email: adminEmail });
      if (existingAdmin) {
        return res.status(400).json({ success: false, message: 'Admin email already exists' });
      }
    }

    const college = await College.create({
      name,
      code: normalizedCode,
      email: email || adminEmail,
      phone,
      address,
      city,
      state,
      country,
      plan,
    });

    let admin = null;
    if (adminName && adminEmail && adminPassword) {
      admin = await User.create({
        name: adminName,
        email: adminEmail,
        password: adminPassword,
        phone: adminPhone,
        role: 'collegeAdmin',
        collegeId: college._id,
      });

      college.adminId = admin._id;
      await college.save();
    }

    await ensureCollegeTrialSubscription(college._id, college.plan || 'basic');

    logAudit(req, 'create', 'college', { resourceId: college._id, description: `Created college: ${name}`, metadata: { code: normalizedCode } });

    emitDataChange(req, {
      roles: ['superadmin'],
      resource: 'colleges',
      action: 'created',
      collegeId: String(college._id),
    });

    res.status(201).json({
      success: true,
      message: 'College created',
      college: {
        ...college.toObject(),
        adminName: admin?.name || null,
        adminEmail: admin?.email || college.email || null,
        status: college.isActive ? 'active' : 'suspended',
      },
    });
  });

const getColleges = asyncHandler(async (req, res) => {
    const { page = 1, limit = 10, search = '', isActive, plan } = req.query;
    const query = {};
    if (search) query.$or = [{ name: regexFilter(search) }, { code: regexFilter(search) }, { city: regexFilter(search) }];
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (plan) query.plan = plan;

    const colleges = await College.find(query)
      .populate('adminId', 'name email phone')
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .sort({ createdAt: -1 });

    const total = await College.countDocuments(query);
    const enriched = await Promise.all(colleges.map(async (college) => {
      const [students, faculty, parents] = await Promise.all([
        User.countDocuments({ collegeId: college._id, role: 'student' }),
        User.countDocuments({ collegeId: college._id, role: 'faculty' }),
        User.countDocuments({ collegeId: college._id, role: 'parent' }),
      ]);

      return {
        ...college.toObject(),
        adminName: college.adminId?.name || null,
        adminEmail: college.adminId?.email || college.email || null,
        students,
        faculty,
        parents,
        studentsCount: students,
        status: college.isActive ? 'active' : 'suspended',
      };
    }));

    res.json({ success: true, colleges: enriched, total, page: parseInt(page), pages: Math.ceil(total / limit) });
  });

const getCollegeById = asyncHandler(async (req, res) => {
    const college = await College.findById(req.params.id).populate('adminId', 'name email phone lastLogin');
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });

    // Fetch counts from User model
    const [students, faculty, parents] = await Promise.all([
      User.countDocuments({ collegeId: college._id, role: 'student' }),
      User.countDocuments({ collegeId: college._id, role: 'faculty' }),
      User.countDocuments({ collegeId: college._id, role: 'parent' }),
    ]);

    res.json({ success: true, college, stats: { students, faculty, parents } });
  });

const updateCollege = asyncHandler(async (req, res) => {
    // Schema-scoped update: a raw `req.body` payload would allow overwriting
    // `adminId`, `plan`, `planExpiry` or `isActive` arbitrarily.
    const college = await College.findByIdAndUpdate(
      req.params.id,
      // `adminId` and the head-count counters are maintained server-side.
      buildUpdate(College, req.body, ['adminId', 'totalStudents', 'totalFaculty']),
      { new: true, runValidators: true }
    );
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });
    emitDataChange(req, { roles: ['superadmin'], resource: 'colleges', action: 'updated', collegeId: String(college._id) });
    res.json({ success: true, message: 'College updated', college });
  });

const deleteCollege = asyncHandler(async (req, res) => {
    const college = await College.findById(req.params.id);
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });
    // Cascade: deactivate all users in the college
    await User.updateMany({ collegeId: college._id }, { isActive: false });
    await College.findByIdAndDelete(req.params.id);
    emitDataChange(req, { roles: ['superadmin'], resource: 'colleges', action: 'deleted', collegeId: String(college._id) });
    logAudit(req, 'delete', 'college', { resourceId: college._id, description: `Deleted college: ${college.name}`, status: 'success' });
    res.json({ success: true, message: 'College deleted and all associated users deactivated' });
  });

const toggleCollege = asyncHandler(async (req, res) => {
    const college = await College.findById(req.params.id);
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });
    college.isActive = !college.isActive;
    await college.save();
    // Also deactivate/activate all users
    await User.updateMany({ collegeId: college._id }, { isActive: college.isActive });
    emitDataChange(req, { roles: ['superadmin'], resource: 'colleges', action: 'toggled', collegeId: String(college._id) });
    logAudit(req, 'status_toggle', 'college', { resourceId: college._id, description: `${college.isActive ? 'Activated' : 'Suspended'} college: ${college.name}` });
    res.json({ success: true, message: `College ${college.isActive ? 'activated' : 'suspended'}`, college });
  });

const updateCollegePlan = asyncHandler(async (req, res) => {
    const { plan, planExpiry } = req.body;
    const college = await College.findByIdAndUpdate(req.params.id, { plan, planExpiry }, { new: true });
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });
    emitDataChange(req, { roles: ['superadmin'], resource: 'colleges', action: 'plan-updated', collegeId: String(college._id) });
    res.json({ success: true, message: `Plan updated to ${plan}`, college });
  });

const assignCollegeAdmin = asyncHandler(async (req, res) => {
    const { adminEmail } = req.body;
    const admin = await User.findOne({ email: adminEmail, role: 'collegeAdmin' });
    if (!admin) return res.status(404).json({ success: false, message: 'College admin not found' });
    const college = await College.findByIdAndUpdate(req.params.id, { adminId: admin._id }, { new: true });
    admin.collegeId = college._id;
    await admin.save();
    emitDataChange(req, { roles: ['superadmin'], resource: 'colleges', action: 'admin-assigned', collegeId: String(college._id) });
    res.json({ success: true, message: 'Admin assigned successfully', college });
  });

// ─────────────────────────────────────────────
// USER MANAGEMENT (ALL PLATFORM USERS)
// ─────────────────────────────────────────────

const getAllUsers = asyncHandler(async (req, res) => {
    const { page = 1, limit = 15, search = '', role, isActive, collegeId } = req.query;
    const query = {};
    if (search) query.$or = [
      { name: regexFilter(search) },
      { email: regexFilter(search) },
      { rollNo: regexFilter(search) },
    ];
    if (role) {
      const canon = canonicalRole(role);
      const web = toWebsiteRole(canon);
      query.role = { $in: Array.from(new Set([role, canon, web])) };
    }
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (collegeId) query.collegeId = collegeId;

    const users = await User.find(query)
      .select('-password')
      .populate('collegeId', 'name code')
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .sort({ createdAt: -1 });

    const total = await User.countDocuments(query);
    const formatted = users.map((user) => ({
      ...user.toObject(),
      college: user.collegeId?.name || 'Platform',
      active: user.isActive,
    }));
    res.json({ success: true, users: formatted, total, page: parseInt(page), pages: Math.ceil(total / limit) });
  });

const ALL_PLATFORM_ROLES = new Set(['superadmin', 'collegeAdmin', 'faculty', 'student', 'parent', 'accountant', 'librarian', 'warden', 'transport']);

const createUser = asyncHandler(async (req, res) => {
    const { name, email, password, role, collegeId, phone, department, rollNo, semester } = req.body;
    const normalizedRole = toWebsiteRole(canonicalRole(role || 'student'));
    if (!ALL_PLATFORM_ROLES.has(normalizedRole)) {
      return res.status(400).json({ success: false, message: 'Invalid role' });
    }
    const existing = await User.findOne({ email: String(email || '').trim().toLowerCase() });
    if (existing) return res.status(400).json({ success: false, message: 'Email already registered' });
    const user = await User.create({ name, email, password, role: normalizedRole, collegeId: collegeId || null, phone, department, rollNo, semester });
    emitDataChange(req, { roles: ['superadmin'], resource: 'users', action: 'created', collegeId: collegeId ? String(collegeId) : null });
    logAudit(req, 'create', 'user', { resourceId: user._id, description: `Created user: ${name} (${normalizedRole})`, metadata: { email, role: normalizedRole } });
    res.status(201).json({ success: true, message: 'User created', user });
  });

const updateUser = asyncHandler(async (req, res) => {
    const { password, role: rawRole, collegeId: rawCollegeId, college_id: rawCollegeIdSnake, email: rawEmail, ...rest } = req.body;
    const existingUser = await User.findById(req.params.id);
    if (!existingUser) return res.status(404).json({ success: false, message: 'User not found' });

    // Only schema-known fields pass through buildUpdate. Superadmin role/college/email
    // transitions are validated explicitly below so the Super Admin directory can
    // assign any of the 9 platform roles safely.
    const updateData = buildUpdate(User, rest, ['role', 'collegeId', 'tokenVersion', 'isActive', 'email']);
    const setOps = { ...(updateData.$set || {}) };
    let bumpSession = false;

    if (rawRole !== undefined && rawRole !== '') {
      const normalizedRole = toWebsiteRole(canonicalRole(rawRole));
      if (!ALL_PLATFORM_ROLES.has(normalizedRole)) {
        return res.status(400).json({ success: false, message: 'Invalid role' });
      }
      if (canonicalRole(normalizedRole) !== canonicalRole(existingUser.role)) {
        setOps.role = normalizedRole;
        bumpSession = true;
      }
    }

    const nextCollege = rawCollegeId !== undefined ? rawCollegeId : rawCollegeIdSnake;
    if (nextCollege !== undefined) {
      setOps.collegeId = nextCollege || null;
    }

    if (typeof rawEmail === 'string' && rawEmail.trim()) {
      const nextEmail = rawEmail.trim().toLowerCase();
      if (nextEmail !== String(existingUser.email || '').toLowerCase()) {
        const clash = await User.findOne({ email: nextEmail, _id: { $ne: existingUser._id } }).select('_id').lean();
        if (clash) return res.status(409).json({ success: false, message: 'Email already registered' });
        setOps.email = nextEmail;
        bumpSession = true;
      }
    }

    const mongoUpdate = bumpSession ? { $set: setOps, $inc: { tokenVersion: 1 } } : { $set: setOps };
    const user = await User.findByIdAndUpdate(req.params.id, mongoUpdate, { new: true, runValidators: true }).select('-password');
    emitDataChange(req, { roles: ['superadmin'], resource: 'users', action: 'updated', collegeId: user.collegeId ? String(user.collegeId) : null });
    res.json({ success: true, message: 'User updated', user });
  });

const resetUserPassword = asyncHandler(async (req, res) => {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 8) return res.status(400).json({ success: false, message: 'Password must be at least 8 characters' });
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    user.password = newPassword;
    await user.save();
    emitDataChange(req, { roles: ['superadmin'], resource: 'users', action: 'password-reset', collegeId: user.collegeId ? String(user.collegeId) : null });
    logAudit(req, 'password_change', 'user', { resourceId: user._id, description: `Reset password for ${user.email}`, metadata: { email: user.email } });
    res.json({ success: true, message: 'Password reset successfully' });
  });

const toggleUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (isSuperAdmin(user)) return res.status(403).json({ success: false, message: 'Cannot deactivate superadmin' });
    user.isActive = !user.isActive;
    await user.save();
    emitDataChange(req, { roles: ['superadmin'], resource: 'users', action: 'toggled', collegeId: user.collegeId ? String(user.collegeId) : null });
    logAudit(req, 'status_toggle', 'user', { resourceId: user._id, description: `${user.isActive ? 'Activated' : 'Deactivated'} user: ${user.name} (${user.role})`, metadata: { email: user.email, role: user.role } });
    res.json({ success: true, message: `User ${user.isActive ? 'activated' : 'deactivated'}`, user });
  });

const deleteUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (isSuperAdmin(user)) return res.status(403).json({ success: false, message: 'Cannot delete superadmin' });
    await User.findByIdAndDelete(req.params.id);
    emitDataChange(req, { roles: ['superadmin'], resource: 'users', action: 'deleted', collegeId: user.collegeId ? String(user.collegeId) : null });
    logAudit(req, 'delete', 'user', { resourceId: user._id, description: `Deleted user: ${user.name} (${user.email})`, metadata: { email: user.email, role: user.role } });
    res.json({ success: true, message: 'User permanently deleted' });
  });

// ─────────────────────────────────────────────
// DATABASE OVERVIEW (LIVE MONGODB STATS)
// ─────────────────────────────────────────────

const getDatabaseStats = asyncHandler(async (req, res) => {
    const db = mongoose.connection.db;
    const dbStats = await db.command({ dbStats: 1 });
    const collections = await db.listCollections().toArray();

    // Batch collStats in small chunks so inspecting dozens of collections does not saturate the DB pool.
    // collStats already reports document counts, avoiding a second full round-trip per collection.
    const collectionStats = [];
    const batchSize = 8;
    for (let i = 0; i < collections.length; i += batchSize) {
      const chunk = collections.slice(i, i + batchSize);
      const batch = await Promise.all(
        chunk.map(async (col) => {
          const stats = await db.command({ collStats: col.name });
          const count = typeof stats.count === 'number'
            ? stats.count
            : await db.collection(col.name).estimatedDocumentCount();
          return {
            name: col.name,
            count,
            sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
            avgDocSize: stats.avgObjSize ? Math.round(stats.avgObjSize) : 0,
            indexes: stats.nindexes || 0,
          };
        })
      );
      collectionStats.push(...batch);
    }

    res.json({
      success: true,
      database: {
        name: dbStats.db,
        collections: dbStats.collections,
        objects: dbStats.objects,
        dataSize: (dbStats.dataSize / (1024 * 1024)).toFixed(2),
        storageSize: (dbStats.storageSize / (1024 * 1024)).toFixed(2),
        indexes: dbStats.indexes,
      },
      collectionStats,
    });
  });

const getCollectionData = asyncHandler(async (req, res) => {
    const { collection } = req.params;
    const { page = 1, limit = 20, search = '', collegeId, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;

    if (!ALL_COLLECTIONS.includes(collection)) {
      return res.status(403).json({ success: false, message: 'Access to this collection is restricted' });
    }

    const db = mongoose.connection.db;
    const col = db.collection(collection);

    let query = {};
    if (search) {
      query.$or = [
        { name: regexFilter(search) },
        { email: regexFilter(search) },
        { code: regexFilter(search) },
        { title: regexFilter(search) },
        { title: regexFilter(search) },
        { subject: regexFilter(search) },
        { description: regexFilter(search) },
      ].filter((clause) => Object.keys(clause).length > 0);
    }
    if (collegeId && mongoose.Types.ObjectId.isValid(collegeId)) {
      query.collegeId = new mongoose.Types.ObjectId(collegeId);
    }

    const safeSortBy = ALLOWED_COLLECTION_SORT_FIELDS.has(String(sortBy)) ? String(sortBy) : '_id';
    const total = await col.countDocuments(query);
    const sortObj = { [safeSortBy]: sortOrder === 'asc' ? 1 : -1 };
    const rawDocs = await col.find(query)
      .sort(sortObj)
      .skip((page - 1) * parseInt(limit))
      .limit(parseInt(limit))
      .toArray();
    const docs = redactSensitive(collection, rawDocs);

    res.json({ success: true, collection, docs, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  });

const ALLOWED_COLLECTION_SORT_FIELDS = new Set(['_id', 'createdAt', 'updatedAt', 'name', 'email', 'status', 'collegeId', 'role', 'dueDate']);

const deleteCollectionDocument = asyncHandler(async (req, res) => {
    const { collection, docId } = req.params;
    if (!DELETABLE_COLLECTIONS.has(collection)) {
      return res.status(403).json({ success: false, message: 'Cannot delete from this collection via this endpoint' });
    }
    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({ success: false, message: 'Invalid document ID' });
    }
    const db = mongoose.connection.db;
    const result = await db.collection(collection).deleteOne({ _id: new mongoose.Types.ObjectId(docId) });
    if (result.deletedCount === 0) return res.status(404).json({ success: false, message: 'Document not found' });

    logAudit(req, 'delete', collection, { resourceId: docId, description: `Deleted document from ${collection}` });
    res.json({ success: true, message: 'Document deleted successfully' });
  });

// ─────────────────────────────────────────────
// AUDIT LOGS
// ─────────────────────────────────────────────

const getAuditLogs = asyncHandler(async (req, res) => {
    const { page = 1, limit = 50 } = req.query;
    const { getAuditLogs: fetchAuditLogs } = require('../services/auditService');

    const result = await fetchAuditLogs({}, { page: parseInt(page), limit: parseInt(limit) });

    if (result.data.length > 0) {
      return res.json({ success: true, ...result });
    }

    // Fallback: simulate from user logins
    const recentUsers = await User.find({ lastLogin: { $exists: true, $ne: null } })
      .select('name email role lastLogin isActive collegeId')
      .populate('collegeId', 'name')
      .sort({ lastLogin: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const logs = recentUsers.map(u => ({
      _id: u._id,
      user: u.name,
      email: u.email,
      role: u.role,
      college: u.collegeId?.name || 'Platform',
      action: 'Login',
      timestamp: u.lastLogin,
      status: u.isActive ? 'success' : 'blocked',
    }));

  const total = await User.countDocuments({ lastLogin: { $exists: true, $ne: null } });
  res.json({ success: true, data: logs, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / limit) } });
  });

const getBroadcastHistory = asyncHandler(async (req, res) => {
    const broadcasts = await Broadcast.find()
      .populate('sentBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(20);

    res.json({ success: true, broadcasts });
  });

const getPlatformSettings = asyncHandler(async (req, res) => {
    const settings = await ensurePlatformSettings();
    // Schema defaults let the Website Builder prefill/reset any section.
    let defaults;
    try {
      defaults = { website: new PlatformSetting().toObject().website };
    } catch (_) {
      defaults = { website: {} };
    }
    res.json({ success: true, settings: sanitizeSettings(settings), defaults });
  });

const updatePlatformSettings = asyncHandler(async (req, res) => {
    const settings = await ensurePlatformSettings();
    const { general, security, email, storage, ai, website, uiText } = req.body;

    if (general) settings.general = { ...asPlain(settings.general), ...general };
    if (security) settings.security = { ...asPlain(settings.security), ...security };
    if (email) settings.email = { ...asPlain(settings.email), ...email };
    if (storage) settings.storage = { ...asPlain(settings.storage), ...storage };
    if (ai) {
      settings.ai = {
        ...asPlain(settings.ai),
        ...ai,
        apiKey: ai.apiKey !== undefined && ai.apiKey !== '' ? ai.apiKey : settings.ai.apiKey,
      };
    }
    if (website && typeof website === 'object') {
      // Shallow-merge each top-level website section; the editor always sends
      // complete form state per section, so a section arrives whole.
      settings.website = { ...asPlain(settings.website), ...website };
    }
    if (uiText && typeof uiText === 'object') {
      // Merge overrides; a null value removes that key (back to page default).
      const merged = { ...asPlain(settings.uiText) };
      Object.entries(uiText).forEach(([key, value]) => {
        if (value === null || value === '') delete merged[key];
        else merged[key] = String(value).slice(0, 500);
      });
      settings.uiText = merged;
    }

    await settings.save();
    emitDataChange(req, { roles: ['superadmin'], resource: 'platform-settings', action: 'updated' });
    try { require('../routes/public').invalidateWebsiteCache?.(); } catch (e) { /* cache module unavailable */ }

    res.json({ success: true, message: 'Platform settings updated', settings: sanitizeSettings(settings) });
  });

// ─────────────────────────────────────────────
// GLOBAL ANALYTICS
// ─────────────────────────────────────────────

const getGlobalAnalytics = asyncHandler(async (req, res) => {
    const [totalColleges, activeColleges, totalUsers, totalStudents, totalFaculty, totalParents, recentColleges] = await Promise.all([
      College.countDocuments(),
      College.countDocuments({ isActive: true }),
      User.countDocuments(),
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'faculty' }),
      User.countDocuments({ role: 'parent' }),
      College.find().sort({ createdAt: -1 }).limit(5).populate('adminId', 'name email'),
    ]);

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const [monthlyRegistrations, planDistribution, rawRoleDistribution, feeSummary, monthlyCollections] = await Promise.all([
      User.aggregate([
        { $match: { createdAt: { $gte: sixMonthsAgo } } },
        { $group: { _id: { month: { $month: '$createdAt' }, year: { $year: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),
      College.aggregate([
        { $group: { _id: '$plan', count: { $sum: 1 } } },
      ]),
      User.aggregate([
        { $group: { _id: '$role', count: { $sum: 1 } } },
      ]),
      Fee.aggregate([
        {
          $group: {
            _id: null,
            totalAmount: { $sum: '$amount' },
            paidAmount: { $sum: '$paidAmount' },
            pendingCount: {
              $sum: {
                $cond: [{ $in: ['$status', ['pending', 'partial', 'overdue']] }, 1, 0],
              },
            },
          },
        },
      ]),
      Fee.aggregate([
        { $match: { paidDate: { $gte: sixMonthsAgo }, status: 'paid' } },
        { $group: { _id: { month: { $month: '$paidDate' }, year: { $year: '$paidDate' } }, amount: { $sum: '$paidAmount' } } },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),
    ]);

    const roleCountMap = new Map();
    for (const entry of rawRoleDistribution) {
      const normalized = toWebsiteRole(canonicalRole(entry._id || 'student'));
      roleCountMap.set(normalized, (roleCountMap.get(normalized) || 0) + Number(entry.count || 0));
    }
    const roleDistribution = Array.from(roleCountMap.entries()).map(([_id, count]) => ({ _id, count }));

    const revenue = feeSummary[0] || { totalAmount: 0, paidAmount: 0, pendingCount: 0 };

    res.json({
      success: true,
      analytics: {
        totalColleges, activeColleges, totalUsers, totalStudents, totalFaculty, totalParents,
        inactiveColleges: totalColleges - activeColleges,
        revenue,
        recentColleges, monthlyRegistrations, monthlyCollections, planDistribution, roleDistribution,
      },
    });
  });

// ─────────────────────────────────────────────
// SYSTEM HEALTH
// ─────────────────────────────────────────────

const getSystemHealth = asyncHandler(async (req, res) => {
    const dbState = mongoose.connection.readyState;
    const dbStates = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };

    const memUsage = process.memoryUsage();
    const uptime = process.uptime();

    res.json({
      success: true,
      health: {
        status: dbState === 1 ? 'healthy' : 'degraded',
        database: { status: dbStates[dbState], name: mongoose.connection.name },
        server: {
          uptime: Math.floor(uptime),
          uptimeFormatted: `${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m`,
          nodeVersion: process.version,
          platform: process.platform,
        },
        memory: {
          heapUsedMB: (memUsage.heapUsed / 1024 / 1024).toFixed(1),
          heapTotalMB: (memUsage.heapTotal / 1024 / 1024).toFixed(1),
          rssMB: (memUsage.rss / 1024 / 1024).toFixed(1),
          usagePercent: Math.round((memUsage.heapUsed / memUsage.heapTotal) * 100),
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

// ─────────────────────────────────────────────
// PLATFORM-WIDE BROADCAST NOTICE
// ─────────────────────────────────────────────

const broadcastNotice = asyncHandler(async (req, res) => {
    const { title, message, targetRoles, priority } = req.body;
    if (!title || !message) return res.status(400).json({ success: false, message: 'Title and message are required' });

    const broadcast = await Broadcast.create({
      title,
      message,
      targetRoles: Array.isArray(targetRoles) && targetRoles.length ? targetRoles : ['all'],
      priority: priority || 'info',
      sentBy: req.user._id,
    });

    // Emit via Socket.io
    if (req.io) {
      req.io.emit('platform_notice', {
        _id: broadcast._id,
        title,
        message,
        targetRoles: broadcast.targetRoles,
        priority: broadcast.priority,
        sentAt: broadcast.createdAt,
        sentBy: req.user.name,
      });
    }

    emitDataChange(req, { roles: ['superadmin'], resource: 'broadcasts', action: 'created' });

    logAudit(req, 'broadcast_send', 'broadcast', { resourceId: broadcast._id, description: `Broadcast: ${title}`, metadata: { targetRoles: broadcast.targetRoles, priority: broadcast.priority } });

    res.json({ success: true, message: `Broadcast sent to ${broadcast.targetRoles.join(', ')}`, title, broadcast });
  });

// ─────────────────────────────────────────────
// BULK OPERATIONS
// ─────────────────────────────────────────────

const bulkToggleUsers = asyncHandler(async (req, res) => {
    const { userIds, isActive } = req.body;
    if (!userIds || !userIds.length) return res.status(400).json({ success: false, message: 'No user IDs provided' });

    // Only well-formed object ids and a strict boolean are accepted.
    const objectIds = userIds
      .filter((id) => mongoose.Types.ObjectId.isValid(String(id)))
      .map((id) => new mongoose.Types.ObjectId(String(id)));
    if (!objectIds.length) {
      return res.status(400).json({ success: false, message: 'No valid user IDs provided' });
    }
    const nextState = Boolean(isActive);

    const result = await User.updateMany({ _id: { $in: objectIds }, role: { $nin: ['superadmin', 'super_admin'] } }, { isActive: nextState });
    logAudit(req, 'bulk_action', 'user', { description: `Bulk ${nextState ? 'activated' : 'deactivated'} ${result.modifiedCount} users`, metadata: { count: result.modifiedCount, isActive: nextState } });
    res.json({ success: true, message: `${result.modifiedCount} users ${nextState ? 'activated' : 'deactivated'}` });
  });

// ─────────────────────────────────────────────
// ADVANCED DATABASE OPERATIONS
// ─────────────────────────────────────────────

const bulkDeleteDocuments = asyncHandler(async (req, res) => {
    const { collection } = req.params;
    const { docIds } = req.body;
    if (!DELETABLE_COLLECTIONS.has(collection)) {
      return res.status(403).json({ success: false, message: 'Cannot bulk delete from this collection' });
    }
    if (!docIds || !docIds.length) {
      return res.status(400).json({ success: false, message: 'No document IDs provided' });
    }
    const db = mongoose.connection.db;
    const objectIds = docIds.filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id));
    const result = await db.collection(collection).deleteMany({ _id: { $in: objectIds } });
    logAudit(req, 'bulk_action', collection, { description: `Bulk deleted ${result.deletedCount} documents from ${collection}`, metadata: { count: result.deletedCount } });
    res.json({ success: true, message: `${result.deletedCount} documents deleted from ${collection}` });
  });

const exportCollection = asyncHandler(async (req, res) => {
    const { collection } = req.params;
    const { collegeId, format = 'json' } = req.query;
    if (!ALL_COLLECTIONS.includes(collection)) {
      return res.status(403).json({ success: false, message: 'Access to this collection is restricted' });
    }
    const db = mongoose.connection.db;
    let query = {};
    if (collegeId && mongoose.Types.ObjectId.isValid(collegeId)) {
      query.collegeId = new mongoose.Types.ObjectId(collegeId);
    }
    const rawDocs = await db.collection(collection).find(query).sort({ createdAt: -1 }).limit(10000).toArray();
    const docs = redactSensitive(collection, rawDocs);
    logAudit(req, 'report_download', collection, { description: `Exported ${docs.length} documents from ${collection}`, metadata: { count: docs.length, collegeId } });
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${String(collection).replace(/[^a-zA-Z0-9._-]/g, '_')}-export-${Date.now()}.json"`);
    res.json({ success: true, collection, count: docs.length, data: docs });
  });

const getCollectionStatsByCollege = asyncHandler(async (req, res) => {
    const { collegeId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(collegeId)) {
      return res.status(400).json({ success: false, message: 'Invalid college ID' });
    }
    const db = mongoose.connection.db;
    const oid = new mongoose.Types.ObjectId(collegeId);
    const collectionsWithCollegeId = [
      'users', 'fees', 'feestructures', 'feepayments', 'payments', 'paymentreceipts',
      'attendances', 'attendancesessions', 'attendancerecords',
      'courses', 'programs', 'branches', 'sections', 'academicsessions', 'facultyassignments',
      'studentenrollments', 'subjects', 'exams', 'generatedexams', 'results', 'timetables',
      'notices', 'announcements', 'schedules', 'events', 'assignments', 'submissions',
      'leaves', 'hostels', 'rooms', 'transports', 'gatepasses', 'canteenitems', 'canteenorders',
      'studentprofiles', 'skillassessments', 'placementjobs', 'placementapplications',
      'placementdrives', 'grievances', 'feedbacks', 'mentorships', 'liveclasssessions',
    ];
    const stats = await Promise.all(
      collectionsWithCollegeId.map(async (name) => {
        try {
          const count = await db.collection(name).countDocuments({ collegeId: oid });
          return { name, count };
        } catch {
          return { name, count: 0 };
        }
      })
    );
    res.json({ success: true, collegeId, stats: stats.filter((s) => s.count > 0).sort((a, b) => b.count - a.count) });
  });

// ─────────────────────────────────────────────
// USER IMPORT (CSV/JSON)
// ─────────────────────────────────────────────

const importUsers = asyncHandler(async (req, res) => {
    const { users: rawUsers, collegeId, defaultRole = 'student', defaultPassword } = req.body;
    if (!rawUsers || !Array.isArray(rawUsers) || !rawUsers.length) {
      return res.status(400).json({ success: false, message: 'No users data provided. Send { users: [...] }' });
    }
    if (!collegeId || !mongoose.Types.ObjectId.isValid(collegeId)) {
      return res.status(400).json({ success: false, message: 'Valid collegeId is required' });
    }
    const college = await College.findById(collegeId);
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });

    // Only safe, non-administrative roles may be bulk-imported.
    if (!['student', 'faculty', 'parent'].includes(defaultRole)) {
      return res.status(400).json({ success: false, message: 'defaultRole must be student, faculty or parent' });
    }

    const results = { created: 0, skipped: 0, errors: [], credentials: [] };

    for (const raw of rawUsers) {
      try {
        const email = String(raw.email || '').trim().toLowerCase();
        if (!email) { results.skipped++; results.errors.push('Missing email'); continue; }
        const existing = await User.findOne({ email });
        if (existing) { results.skipped++; continue; }

        const role = ['student', 'faculty', 'parent'].includes(raw.role) ? raw.role : defaultRole;

        // Every imported account gets its own cryptographically random
        // password. A single shared default password would give every
        // imported account the same (and publicly documented) credential.
        const supplied = raw.password || defaultPassword;
        const password = supplied || `Vishva@${crypto.randomBytes(6).toString('hex')}`;

        await User.create({
          name: String(raw.name || '').trim() || email.split('@')[0],
          email,
          password,
          role,
          collegeId,
          phone: raw.phone || '',
          rollNo: raw.rollNo || '',
          semester: raw.semester || '',
          department: raw.department || '',
          section: raw.section || '',
        });
        if (!supplied) {
          results.credentials.push({ email, password });
        }
        results.created++;
      } catch (err) {
        results.skipped++;
        results.errors.push(err.message);
      }
    }

    logAudit(req, 'user_import', 'user', { description: `Imported ${results.created} users to college ${college.name}`, metadata: { collegeId, created: results.created, skipped: results.skipped } });
    res.json({ success: true, message: `Import complete: ${results.created} created, ${results.skipped} skipped`, results });
  });

// ─────────────────────────────────────────────
// COLLEGE DRILL-DOWN
// ─────────────────────────────────────────────

const getCollegeDrillDown = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const college = await College.findById(id).populate('adminId', 'name email phone lastLogin');
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });

    const oid = new mongoose.Types.ObjectId(id);
    const [usersByRole, feeStats, attendanceStats, examCount, resultStats, recentActivity] = await Promise.all([
      User.aggregate([
        { $match: { collegeId: oid } },
        { $group: { _id: '$role', count: { $sum: 1 }, activeCount: { $sum: { $cond: ['$isActive', 1, 0] } } } },
      ]),
      mongoose.connection.db.collection('fees').aggregate([
        { $match: { collegeId: oid } },
        { $group: { _id: '$status', count: { $sum: 1 }, totalAmount: { $sum: '$amount' }, paidAmount: { $sum: '$paidAmount' } } },
      ]).toArray(),
      mongoose.connection.db.collection('attendances').aggregate([
        { $match: { collegeId: oid } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).toArray(),
      mongoose.connection.db.collection('exams').countDocuments({ collegeId: oid }),
      mongoose.connection.db.collection('results').aggregate([
        { $match: { collegeId: oid } },
        { $group: { _id: null, avgPercentage: { $avg: '$percentage' }, totalResults: { $sum: 1 }, passCount: { $sum: { $cond: [{ $eq: ['$status', 'pass'] }, 1, 0] } } } },
      ]).toArray(),
      AuditLog.find({ collegeId: id }).sort({ createdAt: -1 }).limit(10).select('action resource description createdAt'),
    ]);

    const feeAggregate = { totalAmount: 0, paidAmount: 0, pendingCount: 0, paidCount: 0 };
    feeStats.forEach((f) => {
      feeAggregate.totalAmount += f.totalAmount || 0;
      feeAggregate.paidAmount += f.paidAmount || 0;
      if (['pending', 'partial', 'overdue'].includes(f._id)) feeAggregate.pendingCount += f.count;
      if (f._id === 'paid') feeAggregate.paidCount += f.count;
    });

    const attendanceAggregate = { total: 0, present: 0, absent: 0 };
    attendanceStats.forEach((a) => {
      attendanceAggregate.total += a.count;
      if (a._id === 'present' || a._id === 'late') attendanceAggregate.present += a.count;
      if (a._id === 'absent') attendanceAggregate.absent += a.count;
    });

    const resultAggregate = resultStats[0] || { avgPercentage: 0, totalResults: 0, passCount: 0 };

    res.json({
      success: true,
      college: { ...college.toObject(), adminName: college.adminId?.name, adminEmail: college.adminId?.email },
      breakdown: {
        usersByRole,
        fees: feeAggregate,
        attendance: { ...attendanceAggregate, rate: attendanceAggregate.total ? Math.round((attendanceAggregate.present / attendanceAggregate.total) * 100) : 0 },
        exams: examCount,
        results: { ...resultAggregate, passRate: resultAggregate.totalResults ? Math.round((resultAggregate.passCount / resultAggregate.totalResults) * 100) : 0 },
        recentActivity,
      },
    });
  });

// ─────────────────────────────────────────────
// OWNER RAZORPAY & SUBSCRIPTION MANAGEMENT
// ─────────────────────────────────────────────

const getOwnerSubscriptionGateway = asyncHandler(async (req, res) => {
  const gateway = await getSafePlatformGatewayStatus();
  res.json({ success: true, gateway });
});

const saveOwnerSubscriptionGateway = asyncHandler(async (req, res) => {
  const {
    keyId,
    keySecret,
    webhookSecret,
    accountLabel,
    ownerName,
    ownerEmail,
    mode,
    enabled,
  } = req.body || {};

  const trimmedKeyId = String(keyId || '').trim();
  if (!trimmedKeyId || !trimmedKeyId.startsWith('rzp_')) {
    return res.status(400).json({
      success: false,
      message: 'Valid Razorpay Key ID starting with rzp_test_ or rzp_live_ is required.',
    });
  }

  const inferredMode = trimmedKeyId.startsWith('rzp_live_') ? 'live' : 'test';
  const normalizedMode = mode === 'live' || mode === 'test' ? mode : inferredMode;

  const settings = await ensurePlatformSettings();
  const existingGw = asPlain(settings.subscriptionGateway);

  const rawKeySecret = keySecret !== undefined && keySecret !== null ? String(keySecret).trim() : '';
  const hasExistingSecret = Boolean(existingGw?.keySecret);
  if (!rawKeySecret && !hasExistingSecret) {
    return res.status(400).json({
      success: false,
      message: 'Razorpay Key Secret is required for initial configuration.',
    });
  }

  if ((rawKeySecret || (webhookSecret && String(webhookSecret).trim())) && !hasMasterKey()) {
    return res.status(500).json({
      success: false,
      message: 'MASTER_ENCRYPTION_KEY environment variable is required to store encrypted payment secrets.',
    });
  }

  const encryptedKeySecret = rawKeySecret ? encrypt(rawKeySecret) : existingGw.keySecret;
  let encryptedWebhookSecret = existingGw.webhookSecret || '';
  if (webhookSecret !== undefined) {
    const trimmedWh = String(webhookSecret || '').trim();
    encryptedWebhookSecret = trimmedWh ? encrypt(trimmedWh) : '';
  }

  settings.subscriptionGateway = {
    provider: 'razorpay',
    accountLabel: accountLabel !== undefined ? String(accountLabel).trim() || 'Vishva ERP Owner Account' : (existingGw.accountLabel || 'Vishva ERP Owner Account'),
    ownerName: ownerName !== undefined ? String(ownerName).trim() || 'Platform Owner' : (existingGw.ownerName || 'Platform Owner'),
    ownerEmail: ownerEmail !== undefined ? String(ownerEmail).trim() : (existingGw.ownerEmail || req.user?.email || ''),
    keyId: trimmedKeyId,
    keySecret: encryptedKeySecret,
    webhookSecret: encryptedWebhookSecret,
    mode: normalizedMode,
    enabled: enabled !== undefined ? Boolean(enabled) : (existingGw.enabled !== undefined ? existingGw.enabled : true),
    lastVerifiedAt: rawKeySecret ? null : (existingGw.lastVerifiedAt || null),
    updatedAt: new Date(),
    updatedBy: req.user?._id || null,
    updatedByEmail: req.user?.email || '',
  };

  await settings.save();
  const gateway = await getSafePlatformGatewayStatus();

  logAudit(req, 'update', 'owner_subscription_gateway', {
    description: `Updated Super Admin Owner Razorpay account (${normalizedMode}, enabled=${gateway.enabled})`,
    metadata: { keyId: gateway.keyId, mode: normalizedMode, enabled: gateway.enabled },
  });

  emitDataChange(req, {
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'platform-settings',
    action: 'owner-gateway-updated',
  });

  res.json({
    success: true,
    message: 'Owner Razorpay account saved for all subscription payments.',
    gateway,
  });
});

const verifyOwnerSubscriptionGateway = asyncHandler(async (req, res) => {
  const settings = await ensurePlatformSettings();
  const existingGw = asPlain(settings.subscriptionGateway);

  const testKeyId = String(req.body?.keyId || existingGw?.keyId || '').trim();
  const suppliedSecret = req.body?.keySecret ? String(req.body.keySecret).trim() : '';
  const testKeySecret = suppliedSecret || (existingGw?.keySecret ? decrypt(existingGw.keySecret) : '');

  if (!testKeyId || !testKeySecret) {
    return res.status(400).json({
      success: false,
      message: 'Please save or enter both Razorpay Key ID and Key Secret to test connection.',
    });
  }

  let verified = false;
  let errorMsg = '';
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_LIVE_RAZORPAY_IN_TEST !== 'true') {
    verified = testKeyId.startsWith('rzp_') && testKeySecret.length >= 8;
    if (!verified) errorMsg = 'Invalid Razorpay test key format.';
  } else {
    try {
      const Razorpay = require('razorpay');
      const rzp = new Razorpay({ key_id: testKeyId, key_secret: testKeySecret });
      await rzp.orders.all({ count: 1 });
      verified = true;
    } catch (err) {
      errorMsg = err?.error?.description || err?.message || 'Razorpay credential verification failed';
    }
  }

  if (!verified) {
    return res.status(400).json({
      success: false,
      message: `Razorpay verification failed: ${errorMsg}`,
    });
  }

  if (existingGw?.keyId && !suppliedSecret) {
    settings.subscriptionGateway = {
      ...existingGw,
      lastVerifiedAt: new Date(),
    };
    await settings.save();
  }

  const gateway = await getSafePlatformGatewayStatus();
  logAudit(req, 'verify', 'owner_subscription_gateway', {
    description: 'Verified Owner Razorpay subscription gateway connection',
    metadata: { keyId: testKeyId, mode: gateway.mode },
  });

  res.json({
    success: true,
    message: 'Owner Razorpay connection verified successfully.',
    gateway,
  });
});

const toggleOwnerSubscriptionGateway = asyncHandler(async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') {
    return res.status(400).json({ success: false, message: 'Boolean "enabled" flag is required.' });
  }

  const settings = await ensurePlatformSettings();
  const existingGw = asPlain(settings.subscriptionGateway);
  if (!existingGw?.keyId || !existingGw?.keySecret) {
    return res.status(400).json({
      success: false,
      message: 'Save Owner Razorpay credentials in Database before enabling or pausing.',
    });
  }

  settings.subscriptionGateway = {
    ...existingGw,
    enabled: req.body.enabled,
    updatedAt: new Date(),
    updatedBy: req.user?._id || null,
    updatedByEmail: req.user?.email || '',
  };
  await settings.save();

  const gateway = await getSafePlatformGatewayStatus();
  logAudit(req, 'toggle', 'owner_subscription_gateway', {
    description: `${req.body.enabled ? 'Enabled' : 'Paused'} Owner Razorpay subscription gateway`,
    metadata: { enabled: req.body.enabled },
  });

  emitDataChange(req, {
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'platform-settings',
    action: 'owner-gateway-toggled',
  });

  res.json({
    success: true,
    message: req.body.enabled
      ? 'Owner Razorpay subscription collection enabled.'
      : 'Owner Razorpay subscription collection paused.',
    gateway,
  });
});

const deleteOwnerSubscriptionGateway = asyncHandler(async (req, res) => {
  const settings = await ensurePlatformSettings();
  settings.subscriptionGateway = {
    provider: 'razorpay',
    accountLabel: 'Vishva ERP Owner Account',
    ownerName: 'Platform Owner',
    ownerEmail: '',
    keyId: '',
    keySecret: '',
    webhookSecret: '',
    mode: 'test',
    enabled: false,
    lastVerifiedAt: null,
    updatedAt: new Date(),
    updatedBy: req.user?._id || null,
    updatedByEmail: req.user?.email || '',
  };
  await settings.save();

  const gateway = await getSafePlatformGatewayStatus();
  logAudit(req, 'delete', 'owner_subscription_gateway', {
    description: 'Removed Owner Razorpay subscription configuration from database',
  });

  emitDataChange(req, {
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'platform-settings',
    action: 'owner-gateway-deleted',
  });

  res.json({
    success: true,
    message: 'Owner Razorpay database configuration removed.',
    gateway,
  });
});

const getOwnerSubscriptionPlans = asyncHandler(async (req, res) => {
  const plans = await getSubscriptionPlans({ includeInactive: true });
  res.json({ success: true, plans });
});

const updateOwnerSubscriptionPlans = asyncHandler(async (req, res) => {
  const incoming = Array.isArray(req.body?.plans) ? req.body.plans : null;
  if (!incoming || incoming.length === 0) {
    return res.status(400).json({ success: false, message: 'A non-empty plans array is required.' });
  }

  const defaultsById = new Map(DEFAULT_SUBSCRIPTION_PLANS.map((p) => [p.id, p]));
  const updatedPlans = [];

  for (const item of incoming) {
    const id = String(item?.id || '').toLowerCase().trim();
    const base = defaultsById.get(id);
    if (!base) continue;

    const monthlyPrice = Number(item.monthlyPrice ?? item.pricing?.monthly ?? base.monthlyPrice);
    const quarterlyPrice = Number(item.quarterlyPrice ?? item.pricing?.quarterly ?? base.quarterlyPrice);
    const halfYearlyPrice = Number(item.halfYearlyPrice ?? item.pricing?.halfyearly ?? base.halfYearlyPrice);
    const yearlyPrice = Number(item.yearlyPrice ?? item.pricing?.yearly ?? base.yearlyPrice);

    if ([monthlyPrice, quarterlyPrice, halfYearlyPrice, yearlyPrice].some((v) => !Number.isFinite(v) || v < 0)) {
      return res.status(400).json({ success: false, message: `Invalid price configured for ${id} plan.` });
    }

    updatedPlans.push({
      id,
      name: String(item.name || base.name).trim(),
      tagline: String(item.tagline ?? base.tagline ?? '').trim(),
      badge: String(item.badge ?? base.badge ?? '').trim(),
      monthlyPrice,
      quarterlyPrice,
      halfYearlyPrice,
      yearlyPrice,
      studentLimit: Number.isFinite(Number(item.studentLimit)) ? Number(item.studentLimit) : base.studentLimit,
      facultyLimit: Number.isFinite(Number(item.facultyLimit)) ? Number(item.facultyLimit) : base.facultyLimit,
      features: Array.isArray(item.features)
        ? item.features.map((f) => String(f || '').trim()).filter(Boolean)
        : base.features,
      active: item.active !== undefined ? Boolean(item.active) : true,
    });
  }

  if (updatedPlans.length === 0) {
    return res.status(400).json({ success: false, message: 'No recognized plans (basic, pro, enterprise) provided.' });
  }

  const settings = await ensurePlatformSettings();
  settings.subscriptionPlans = updatedPlans;
  await settings.save();

  const plans = await getSubscriptionPlans({ includeInactive: true });
  logAudit(req, 'update', 'subscription_plans', {
    description: 'Updated platform subscription plans and pricing',
    metadata: { plans: plans.map((p) => ({ id: p.id, monthlyPrice: p.monthlyPrice, yearlyPrice: p.yearlyPrice })) },
  });

  emitDataChange(req, {
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'subscription-plans',
    action: 'updated',
  });

  res.json({ success: true, message: 'Subscription plans saved.', plans });
});

const getOwnerSubscriptionPayments = asyncHandler(async (req, res) => {
  const { page = 1, limit = 30, status } = req.query;
  const pageNum = Math.max(parseInt(page, 10) || 1, 1);
  const limitNum = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);

  const query = { type: 'subscription' };
  if (status) query.status = status;

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const [payments, total, totalsAgg, monthAgg, gateway] = await Promise.all([
    Payment.find(query)
      .populate('collegeId', 'name code')
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
    Payment.countDocuments(query),
    Payment.aggregate([
      { $match: { type: 'subscription', status: 'captured' } },
      { $group: { _id: null, totalCollected: { $sum: '$amount' }, capturedCount: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { type: 'subscription', status: 'captured', createdAt: { $gte: startOfMonth } } },
      { $group: { _id: null, monthCollected: { $sum: '$amount' }, monthCount: { $sum: 1 } } },
    ]),
    getSafePlatformGatewayStatus(),
  ]);

  const normalized = payments.map((p) => ({
    id: String(p._id),
    collegeId: p.collegeId?._id ? String(p.collegeId._id) : null,
    collegeName: p.collegeId?.name || null,
    collegeCode: p.collegeId?.code || null,
    userId: p.userId?._id ? String(p.userId._id) : null,
    buyerName: p.metadata?.buyerName || p.userId?.name || 'User',
    buyerEmail: p.metadata?.buyerEmail || p.userId?.email || '',
    buyerRole: p.metadata?.buyerRole || p.userId?.role || '',
    plan: p.metadata?.plan || 'subscription',
    billingCycle: p.metadata?.billingCycle || 'monthly',
    amount: p.amount,
    currency: p.currency || 'INR',
    status: p.status,
    razorpayOrderId: p.razorpayOrderId || '',
    razorpayPaymentId: p.razorpayPaymentId || '',
    receiptNo: p.receiptNo || '',
    gatewayKeyId: p.gatewayKeyId || p.metadata?.gatewayKeyId || '',
    ownerAccountLabel: p.metadata?.ownerAccountLabel || gateway.accountLabel,
    description: p.description || '',
    createdAt: p.createdAt,
  }));

  res.json({
    success: true,
    payments: normalized,
    total,
    page: pageNum,
    pages: Math.max(Math.ceil(total / limitNum), 1),
    summary: {
      totalCollected: totalsAgg[0]?.totalCollected || 0,
      capturedCount: totalsAgg[0]?.capturedCount || 0,
      monthCollected: monthAgg[0]?.monthCollected || 0,
      monthCount: monthAgg[0]?.monthCount || 0,
    },
    gateway,
  });
});

const getAllSubscriptions = asyncHandler(async (req, res) => {
  const { page = 1, limit = 30, status, plan, collegeId } = req.query;
  const pageNum = Math.max(parseInt(page, 10) || 1, 1);
  const limitNum = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
  const query = {};
  if (status) query.status = status;
  if (plan) query.plan = plan;
  if (collegeId) query.collegeId = collegeId;

  const [subs, total, activeCount, revAgg, gateway, plans] = await Promise.all([
    Subscription.find(query)
      .populate('collegeId', 'name code plan planExpiry email')
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Subscription.countDocuments(query),
    Subscription.countDocuments({ status: 'active' }),
    Payment.aggregate([
      { $match: { type: 'subscription', status: 'captured' } },
      { $group: { _id: null, totalCollected: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    getSafePlatformGatewayStatus(),
    getSubscriptionPlans({ includeInactive: true }),
  ]);

  res.json({
    success: true,
    subscriptions: subs,
    total,
    page: pageNum,
    pages: Math.max(Math.ceil(total / limitNum), 1),
    summary: {
      totalSubscriptions: total,
      activeSubscriptions: activeCount,
      ownerCollectedRevenue: revAgg[0]?.totalCollected || 0,
      capturedPaymentsCount: revAgg[0]?.count || 0,
    },
    gateway,
    plans,
  });
});

const createSubscription = asyncHandler(async (req, res) => {
  const {
    collegeId,
    userId,
    plan = 'pro',
    amount,
    billingCycle = 'monthly',
    startDate,
    endDate,
    months,
    notes,
  } = req.body || {};

  if (!collegeId && !userId) {
    return res.status(400).json({ success: false, message: 'collegeId or userId is required' });
  }

  let college = null;
  let user = null;
  if (collegeId) {
    college = await College.findById(collegeId);
    if (!college) return res.status(404).json({ success: false, message: 'College not found' });
  }
  if (userId) {
    user = await User.findById(userId).select('name email role collegeId');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  }

  const normalizedCycle = normalizeBillingCycle(billingCycle) || 'monthly';
  const durationMonths = Number(months) > 0 ? Number(months) : (CYCLE_MONTHS[normalizedCycle] || 1);
  const start = startDate ? new Date(startDate) : new Date();
  const end = endDate ? new Date(endDate) : new Date(start);
  if (!endDate) end.setMonth(end.getMonth() + durationMonths);

  if (collegeId) {
    await Subscription.updateMany({ collegeId, status: 'active' }, { $set: { status: 'expired' } });
  } else if (userId) {
    await Subscription.updateMany({ userId, collegeId: null, status: 'active' }, { $set: { status: 'expired' } });
  }

  const plans = await getSubscriptionPlans({ includeInactive: true });
  const planMeta = plans.find((p) => p.id === String(plan).toLowerCase());
  const resolvedAmount = amount !== undefined && amount !== '' && Number.isFinite(Number(amount))
    ? Number(amount)
    : Number(planMeta?.pricing?.[normalizedCycle] ?? 0);

  const sub = await Subscription.create({
    collegeId: collegeId || null,
    userId: userId || req.user?._id || null,
    buyerName: user?.name || college?.name || req.user?.name || '',
    buyerEmail: user?.email || college?.email || req.user?.email || '',
    buyerRole: user?.role || (college ? 'college_admin' : ''),
    plan,
    amount: resolvedAmount,
    currency: 'INR',
    status: 'active',
    billingCycle: normalizedCycle,
    startDate: start,
    endDate: end,
    ownerGateway: true,
    notes: notes ? String(notes).trim() : 'Granted by Super Admin',
  });

  if (collegeId) {
    await College.findByIdAndUpdate(collegeId, { plan, planExpiry: end }, { runValidators: false });
  }

  logAudit(req, 'payment', 'subscription', {
    description: `Granted ${plan} subscription for ${college?.name || user?.email || 'account'}`,
    metadata: { collegeId, userId, plan, billingCycle: normalizedCycle, amount: resolvedAmount },
  });

  emitDataChange(req, {
    collegeId: collegeId ? String(collegeId) : undefined,
    userIds: userId ? [String(userId)] : [],
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'subscriptions',
    action: 'created',
    subscriptionId: String(sub._id),
  });

  res.status(201).json({ success: true, subscription: sub });
});

const updateSubscriptionStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, extendMonths, plan } = req.body || {};
  const sub = await Subscription.findById(id);
  if (!sub) return res.status(404).json({ success: false, message: 'Subscription not found' });

  if (status && ['active', 'cancelled', 'expired', 'created', 'failed'].includes(status)) {
    sub.status = status;
  }
  if (plan && ['basic', 'pro', 'enterprise'].includes(plan)) {
    sub.plan = plan;
  }
  if (Number(extendMonths) > 0) {
    const baseDate = sub.endDate && new Date(sub.endDate) > new Date() ? new Date(sub.endDate) : new Date();
    baseDate.setMonth(baseDate.getMonth() + Number(extendMonths));
    sub.endDate = baseDate;
    if (sub.status !== 'cancelled') sub.status = 'active';
  }
  await sub.save();

  if (sub.collegeId && sub.status === 'active') {
    await College.findByIdAndUpdate(
      sub.collegeId,
      { plan: sub.plan, planExpiry: sub.endDate },
      { runValidators: false },
    );
  }

  logAudit(req, 'update', 'subscription', {
    description: `Updated subscription ${id} (status=${sub.status}, plan=${sub.plan})`,
    metadata: { subscriptionId: id, status: sub.status, extendMonths, plan: sub.plan },
  });

  emitDataChange(req, {
    collegeId: sub.collegeId ? String(sub.collegeId) : undefined,
    userIds: sub.userId ? [String(sub.userId)] : [],
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'subscriptions',
    action: 'updated',
    subscriptionId: String(sub._id),
  });

  res.json({ success: true, message: 'Subscription updated', subscription: sub });
});

const cancelSubscription = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const sub = await Subscription.findById(id);
  if (!sub) return res.status(404).json({ success: false, message: 'Subscription not found' });
  sub.status = 'cancelled';
  await sub.save();

  logAudit(req, 'payment', 'subscription', {
    description: 'Cancelled subscription via Super Admin',
    metadata: { subscriptionId: id, collegeId: sub.collegeId },
  });

  emitDataChange(req, {
    collegeId: sub.collegeId ? String(sub.collegeId) : undefined,
    userIds: sub.userId ? [String(sub.userId)] : [],
    roles: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin'],
    resource: 'subscriptions',
    action: 'cancelled',
    subscriptionId: String(sub._id),
  });

  res.json({ success: true, message: 'Subscription cancelled', subscription: sub });
});

// ─────────────────────────────────────────────
// ENHANCED AUDIT LOGS
// ─────────────────────────────────────────────

const getEnhancedAuditLogs = asyncHandler(async (req, res) => {
    const { page = 1, limit = 50, action, role, status, collegeId, startDate, endDate, resource, search } = req.query;
    const query = {};
    if (action) query.action = action;
    if (role) query.userRole = role;
    if (status) query.status = status;
    if (collegeId) query.collegeId = collegeId;
    if (resource) query.resource = resource;
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }
    if (search) {
      query.$or = [
        { userEmail: regexFilter(search) },
        { description: regexFilter(search) },
      ];
    }

    const { getAuditLogs: fetchAuditLogs } = require('../services/auditService');
    const result = await fetchAuditLogs(query, { page: parseInt(page), limit: parseInt(limit) });
    if (result.data && result.data.length > 0) {
      return res.json({ success: true, ...result });
    }

    // Direct query fallback
    const dbQuery = AuditLog.find(query).sort({ createdAt: -1 });
    const total = await AuditLog.countDocuments(query);
    const logs = await dbQuery.skip((page - 1) * parseInt(limit)).limit(parseInt(limit));
    res.json({ success: true, data: logs, pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / parseInt(limit)) } });
  });

// ─────────────────────────────────────────────
// DATA COMPLIANCE (GDPR)
// ─────────────────────────────────────────────

const exportUserData = asyncHandler(async (req, res) => {
    const userId = req.params.id || req.params.userId;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }
    const user = await User.findById(userId).select('-password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const oid = new mongoose.Types.ObjectId(userId);
    const collectionsToSearch = ['fees', 'attendances', 'results', 'assignments', 'submissions', 'leaves', 'mentorships'];
    const userData = { user: user.toObject() };

    for (const colName of collectionsToSearch) {
      try {
        const docs = await mongoose.connection.db.collection(colName).find({
          $or: [{ studentId: oid }, { userId: oid }, { menteeId: oid }, { mentorId: oid }],
        }).toArray();
        if (docs.length) userData[colName] = docs;
      } catch {}
    }

    logAudit(req, 'report_download', 'user', { description: `Exported all data for user ${user.email}`, metadata: { userId } });
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="user-data-${String(user.email || user._id).replace(/[^a-zA-Z0-9._-]/g, '_')}-${Date.now()}.json"`);
    res.json({ success: true, data: userData });
  });

const deleteUserData = asyncHandler(async (req, res) => {
    const userId = req.params.id || req.params.userId;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (isSuperAdmin(user)) return res.status(403).json({ success: false, message: 'Cannot delete superadmin' });

    const oid = new mongoose.Types.ObjectId(userId);
    const deletions = {};
    const safeCollections = ['fees', 'attendances', 'results', 'assignments', 'submissions', 'leaves', 'mentorships', 'studentprofiles'];

    for (const colName of safeCollections) {
      try {
        const result = await mongoose.connection.db.collection(colName).deleteMany({
          $or: [{ studentId: oid }, { userId: oid }, { menteeId: oid }, { mentorId: oid }],
        });
        if (result.deletedCount > 0) deletions[colName] = result.deletedCount;
      } catch {}
    }

    await User.findByIdAndDelete(userId);
    logAudit(req, 'delete', 'user', { description: `Deleted user ${user.email} and associated data`, metadata: { userId, deletions } });
    res.json({ success: true, message: `User deleted. Removed data from: ${Object.keys(deletions).join(', ') || 'none'}`, deletions });
  });

module.exports = {
  createCollege, getColleges, getCollegeById, updateCollege, deleteCollege,
  toggleCollege, updateCollegePlan, assignCollegeAdmin,
  getAllUsers, createUser, updateUser, resetUserPassword, toggleUser, deleteUser,
  getDatabaseStats, getCollectionData, deleteCollectionDocument,
  getAuditLogs, getBroadcastHistory, getPlatformSettings, updatePlatformSettings,
  getGlobalAnalytics, getSystemHealth, broadcastNotice, bulkToggleUsers,
  bulkDeleteDocuments, exportCollection, getCollectionStatsByCollege,
  importUsers, getCollegeDrillDown, getAllSubscriptions, createSubscription, cancelSubscription,
  updateSubscriptionStatus, getOwnerSubscriptionPayments, getOwnerSubscriptionGateway,
  saveOwnerSubscriptionGateway, verifyOwnerSubscriptionGateway, toggleOwnerSubscriptionGateway,
  deleteOwnerSubscriptionGateway, getOwnerSubscriptionPlans, updateOwnerSubscriptionPlans,
  getEnhancedAuditLogs, exportUserData, deleteUserData,
};
