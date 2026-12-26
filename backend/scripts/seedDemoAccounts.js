#!/usr/bin/env node
/**
 * Safe, idempotent demo account helper for live/staging 9-role QA.
 *
 * - Never drops collections or modifies existing real users.
 * - Uses dedicated demo emails (`qa.<role>@<domain>`) so real accounts stay untouched.
 * - Reads MONGO_URI (or MONGODB_URI) and DEMO_ACCOUNT_PASSWORD strictly from env.
 * - Defaults to dry-run; pass `--apply` to write, or `--cleanup --apply` to remove
 *   only the exact demo accounts created by this script.
 */
const dns = require('dns');
const mongoose = require('mongoose');
const User = require('../models/User');
const College = require('../models/College');
const Subscription = require('../models/Subscription');

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
const getArgValue = (flag, fallback) => {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return fallback;
};

const apply = hasFlag('--apply');
const cleanup = hasFlag('--cleanup');
const resetPasswords = hasFlag('--reset-passwords');
const domain = String(getArgValue('--domain', 'vishvaerp.demo')).trim().toLowerCase();
const requestedCollegeCode = getArgValue('--college-code', '').trim().toUpperCase();

if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
  console.error('Invalid --domain value.');
  process.exit(1);
}

const DEMO_ACCOUNTS = [
  { role: 'superadmin', email: `qa.superadmin@${domain}`, name: 'QA Super Admin', needsCollege: false },
  { role: 'collegeAdmin', email: `qa.collegeadmin@${domain}`, name: 'QA College Admin', needsCollege: true },
  { role: 'accountant', email: `qa.accountant@${domain}`, name: 'QA Accountant', needsCollege: true },
  { role: 'librarian', email: `qa.librarian@${domain}`, name: 'QA Librarian', needsCollege: true },
  { role: 'warden', email: `qa.warden@${domain}`, name: 'QA Warden', needsCollege: true },
  { role: 'transport', email: `qa.transport@${domain}`, name: 'QA Transport', needsCollege: true },
  { role: 'faculty', email: `qa.faculty@${domain}`, name: 'QA Faculty', needsCollege: true, department: 'Computer Science', designation: 'Assistant Professor' },
  { role: 'student', email: `qa.student@${domain}`, name: 'QA Student', needsCollege: true, department: 'Computer Science', semester: 3, rollNo: 'QA-001', enrollmentNo: 'ENRQA00001' },
  { role: 'parent', email: `qa.parent@${domain}`, name: 'QA Parent', needsCollege: true },
];

const DEMO_EMAILS = DEMO_ACCOUNTS.map((a) => a.email);

async function run() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || '';
  const password = process.env.DEMO_ACCOUNT_PASSWORD || '';

  if (!apply) {
    console.log('[DRY-RUN] Safe QA demo account script (no database changes made).');
    console.log(`[DRY-RUN] Mode: ${cleanup ? 'cleanup' : 'upsert'} | Domain: ${domain}`);
    for (const acc of DEMO_ACCOUNTS) {
      console.log(`  - ${acc.role.padEnd(13)} -> ${acc.email}`);
    }
    console.log('[DRY-RUN] Re-run with MONGO_URI, DEMO_ACCOUNT_PASSWORD, and --apply.');
    return;
  }

  if (!uri) {
    console.error('Set MONGO_URI (or MONGODB_URI) in your shell environment first.');
    process.exit(1);
  }

  if (uri.includes('+srv')) {
    try {
      dns.setServers(['8.8.8.8', '8.8.4.4']);
    } catch {
      // Ignore DNS override failures on restricted environments.
    }
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  try {
    if (cleanup) {
      const result = await User.deleteMany({ email: { $in: DEMO_EMAILS } });
      console.log(`Removed ${result.deletedCount} QA demo account(s) for domain ${domain}.`);
      return;
    }

    if (!PASSWORD_REGEX.test(password)) {
      console.error(
        'Set DEMO_ACCOUNT_PASSWORD (8+ chars, with uppercase, lowercase, digit, and one of @$!%*?&) before running --apply.'
      );
      process.exitCode = 1;
      return;
    }

    // Reuse an existing active college (or create QA-DEMO only if none exists).
    let college = null;
    if (requestedCollegeCode) {
      college = await College.findOne({ code: requestedCollegeCode });
      if (!college) {
        console.error(`College with code ${requestedCollegeCode} was not found.`);
        process.exitCode = 1;
        return;
      }
    } else {
      college = await College.findOne({ isActive: true }).sort({ createdAt: 1 });
    }

    const expiry = new Date(Date.now() + 365 * 86400000);
    if (!college) {
      college = await College.create({
        name: 'QA Demo Institute',
        code: 'QA-DEMO',
        email: `qa.collegeadmin@${domain}`,
        address: 'QA Sandbox Campus',
        city: 'Bangalore',
        state: 'Karnataka',
        country: 'India',
        isActive: true,
        plan: 'enterprise',
        planExpiry: expiry,
        departments: ['Computer Science', 'Electronics'],
      });
      console.log(`Created college: ${college.name} (${college.code})`);
    } else {
      console.log(`Using existing college: ${college.name} (${college.code})`);
    }

    const activeSub = await Subscription.findOne({
      collegeId: college._id,
      status: 'active',
      endDate: { $gt: new Date() },
    });
    if (!activeSub) {
      await Subscription.create({
        collegeId: college._id,
        plan: 'enterprise',
        amount: 0,
        status: 'active',
        billingCycle: 'yearly',
        startDate: new Date(),
        endDate: expiry,
        notes: 'QA demo verification window',
      });
      console.log(`Created active enterprise Subscription for ${college.code}`);
    }

    const createdUsers = {};
    for (const spec of DEMO_ACCOUNTS) {
      let user = await User.findOne({ email: spec.email });
      if (user) {
        user.role = spec.role;
        user.status = 'active';
        user.isActive = true;
        user.isEmailVerified = true;
        if (spec.needsCollege) user.collegeId = college._id;
        if (resetPasswords) user.password = password;
        await user.save();
        console.log(`  [UPDATED] ${spec.role.padEnd(13)} ${spec.email}${resetPasswords ? ' (password reset)' : ''}`);
      } else {
        user = await User.create({
          name: spec.name,
          email: spec.email,
          password,
          role: spec.role,
          collegeId: spec.needsCollege ? college._id : null,
          department: spec.department,
          designation: spec.designation,
          semester: spec.semester,
          rollNo: spec.rollNo,
          enrollmentNo: spec.enrollmentNo,
          status: 'active',
          isActive: true,
          isEmailVerified: true,
          tokenVersion: 0,
        });
        console.log(`  [CREATED] ${spec.role.padEnd(13)} ${spec.email}`);
      }
      createdUsers[spec.role] = user;
    }

    // Link QA parent <-> QA student so parent portal pages render real child data.
    const student = createdUsers.student;
    const parent = createdUsers.parent;
    if (student && parent) {
      if (!Array.isArray(parent.children) || !parent.children.some((id) => String(id) === String(student._id))) {
        parent.children = [...(parent.children || []), student._id];
        await parent.save();
      }
      if (String(student.parentId || '') !== String(parent._id)) {
        student.parentId = parent._id;
        await student.save();
      }
      console.log('Linked qa.parent <-> qa.student.');
    }

    console.log('\nDone. Remove temporary env vars and run with --cleanup --apply after QA.');
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('seedDemoAccounts failed:', err.message);
  process.exit(1);
});
