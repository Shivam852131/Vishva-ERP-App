const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: function() { return !this.passwordHash; } },
  passwordHash: { type: String, select: false },
  role: {
    type: String,
    enum: ['superadmin', 'super_admin', 'collegeAdmin', 'college_admin', 'faculty', 'student', 'parent', 'accountant', 'librarian', 'warden', 'transport'],
    required: true,
  },
  status: { type: String, enum: ['active', 'suspended', 'inactive'], default: 'active' },
  collegeId: { type: mongoose.Schema.Types.ObjectId, ref: 'College', default: null },
  phone: { type: String, trim: true },
  address: { type: String, trim: true },
  dateOfBirth: { type: Date, default: null },
  gender: { type: String, enum: ['male', 'female', 'other'], default: null },
  bloodGroup: { type: String, trim: true },
  admissionDate: { type: Date, default: null },
  enrollmentNo: { type: String, trim: true },
  section: { type: String, trim: true },
  avatar: { type: String, default: null },
  isActive: { type: Boolean, default: true },
  lastLogin: { type: Date },
  // Student specific
  rollNo: { type: String },
  semester: { type: Number },
  department: { type: String },
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // Faculty specific
  designation: { type: String },
  subjects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subject' }],
  // Parent specific
  children: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  deviceTokens: [{
    token: { type: String, required: true },
    platform: { type: String, enum: ['web', 'android', 'ios'], default: 'web' },
    updatedAt: { type: Date, default: Date.now },
  }],
  trustedDevices: [{
    fingerprint: { type: String, required: true },
    name: { type: String },
    lastUsed: { type: Date, default: Date.now },
    expiresAt: { type: Date },
  }],
  isEmailVerified: { type: Boolean, default: false },
  twoFactorEnabled: { type: Boolean, default: false },
  twoFactorSecret: { type: String, select: false },
  googleId: { type: String, sparse: true },
  resetPasswordToken: { type: String, select: false },
  resetPasswordExpire: { type: Date },
  tokenVersion: { type: Number, default: 0 },
}, { timestamps: true });

// Hash password before save
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password || typeof this.password !== 'string') {
    if (this.password && !this.passwordHash) this.passwordHash = this.password;
    return next();
  }
  // Prevent re-hashing if already a bcrypt hash
  if (this.password.startsWith('$2a$') || this.password.startsWith('$2b$')) {
    this.passwordHash = this.password;
    return next();
  }
  this.password = await bcrypt.hash(this.password, 12);
  this.passwordHash = this.password;
  next();
});

// Compare password method with auto-migration fallback & cross-platform passwordHash support
userSchema.methods.matchPassword = async function (enteredPassword) {
  if (!enteredPassword || typeof enteredPassword !== 'string') {
    return false;
  }
  const hash = this.password || this.passwordHash;
  if (!hash || typeof hash !== 'string') {
    return false;
  }

  // Legacy plaintext fallback & auto-migration
  if (!hash.startsWith('$2a$') && !hash.startsWith('$2b$')) {
    if (hash === enteredPassword) {
      this.password = enteredPassword;
      await this.save();
      return true;
    }
    return false;
  }

  try {
    return await bcrypt.compare(enteredPassword, hash);
  } catch (err) {
    return false;
  }
};

// Don't return password or passwordHash in JSON
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.passwordHash;
    delete ret.twoFactorSecret;
    delete ret.resetPasswordToken;
    delete ret.resetPasswordExpire;
    return ret;
  },
});

// Indexes for performance
userSchema.index({ collegeId: 1, role: 1 });
userSchema.index({ collegeId: 1, email: 1 });

userSchema.add({
  walletBalance: { type: Number, default: 0, min: 0 },
});

module.exports = mongoose.model('User', userSchema);
