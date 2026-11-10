const express = require('express');
const { getDB, oid } = require('../db');
const { hashPassword, requireRole, collegeFilter, requireCollegeAccess, canonicalRole } = require('../auth');
const { sendError, serializeUserWithCollege, parseCsv, paginationParams, sendPaginated } = require('../utils');
const { securityAuditOr500 } = require('../audit');

const router = express.Router();

// Phase 10.1 (security hardening): the privilege checks compared the RAW
// role string against this set while auth.js honoured the legacy alias
// `superadmin` as a super admin — so a college_admin could POST/PUT a user
// with role "superadmin" and mint a platform super admin. Everything below
// compares CANONICAL roles, and only canonical names are ever stored.
const PRIVILEGED_ROLES = new Set(['college_admin', 'super_admin']);
const ALLOWED_ROLES = new Set(['student', 'parent', 'faculty', 'college_admin', 'super_admin']);

function isSuperAdminActor(req) {
  return canonicalRole(req.user.role) === 'super_admin';
}

// SEC-011: accounts created without an explicit password used to fall back to a
// publicly known string ('password123' / 'parent123'), so anyone could sign in to
// them. A per-account random password is generated instead and returned to the
// admin once so they can hand it over.
const crypto = require('crypto');
function generatePassword() {
  return crypto.randomBytes(12).toString('base64url');
}
function resolvePassword(supplied) {
  const value = String(supplied || '').trim();
  if (value) return { password: value, temporary: false };
  return { password: generatePassword(), temporary: true };
}

// Phase 10.1 (security hardening): resolves the college a NEW account
// belongs to.
//
//   - a college_admin always creates accounts in their OWN college;
//   - a super_admin may target any college, by id (collegeId) or by name
//     (college) — the admin UI sends the name, so it has to work;
//   - an unresolvable college is an error, never a silently orphaned
//     account (an account with no college is a cross-tenant hazard).
async function resolveTargetCollegeId(db, req) {
  if (isSuperAdminActor(req)) {
    const requestedId = oid(req.body && req.body.collegeId);
    if (requestedId) return requestedId;
    // The admin UI sends the college NAME, but a code is unique (the
    // colleges collection has a unique index on `code`, not on `name`), so
    // the code is tried FIRST — two colleges may share a display name, and
    // `findOne({name})` would then pick an arbitrary one of them.
    const requestedName = String((req.body && req.body.college) || '').trim();
    if (requestedName) {
      const byCode = await db.collection('colleges').findOne({ code: requestedName });
      if (byCode) return byCode._id;
      const byName = await db.collection('colleges').findOne({ name: requestedName });
      if (byName) return byName._id;
    }
    // No explicit target: fall back to the actor's OWN college (a super
    // admin who does not name a college creates the account in their own,
    // as before). It is still only null when the super admin has no college
    // either — which is the orphan case the 400 below rejects.
    return oid(req.userCollegeId);
  }
  return oid(req.userCollegeId);
}

router.use(requireRole('college_admin', 'super_admin'));

router.get('/', requireCollegeAccess, async (req, res) => {
  const db = getDB();
  const { skip, limit: pgLimit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });
  const filter = { ...collegeFilter(req) };
  if (req.query.role) filter.role = req.query.role;
  // FUNC-003 (Phase 6.1): a super_admin may narrow the platform-wide list to
  // one college (the cross-tenant scope strip on the users screen). Honoured
  // only for super_admin — college admins already see exactly their own
  // college (collegeFilter) and must never widen it.
  if (req.isSuperAdmin && req.query.college_id) {
    const cid = oid(req.query.college_id);
    if (!cid) return sendError(res, 'Invalid college id.', 400);
    filter.$or = [{ collegeId: cid }, { collegeId: String(cid) }];
  }
  const total = await db.collection('users').countDocuments(filter);
  const users = await db.collection('users').find(filter).skip(skip).limit(pgLimit).toArray();
  sendPaginated(res, await Promise.all(users.map(user => serializeUserWithCollege(db, user))), total);
});

router.get('/emails', requireCollegeAccess, async (req, res) => {
  const db = getDB();
  const filter = { ...collegeFilter(req), email: { $exists: true } };
  if (req.query.role) filter.role = req.query.role;
  const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
  const [users, total] = await Promise.all([
    db.collection('users').find(filter, { projection: { email: 1, name: 1, role: 1 } }).skip(skip).limit(limit).toArray(),
    db.collection('users').countDocuments(filter),
  ]);
  sendPaginated(res, users.map(u => ({ email: u.email, name: u.name, role: u.role })), total);
});

router.post('/', requireCollegeAccess, async (req, res) => {
  if (!req.body.name || !req.body.email) return sendError(res, 'Name and email are required.');
  const db = getDB();
  const role = canonicalRole(req.body.role || 'student');
  if (!ALLOWED_ROLES.has(role)) return sendError(res, 'Invalid role.', 400);
  if (PRIVILEGED_ROLES.has(role) && !isSuperAdminActor(req)) {
    return sendError(res, 'Only a super admin can create admin accounts.', 403);
  }
  const existing = await db.collection('users').findOne({ email: String(req.body.email).toLowerCase() });
  if (existing) return sendError(res, 'Email already exists.');
  const now = new Date().toISOString();

  // Phase 10.1: the college of a NEW account must be resolvable. It used to
  // fall back to the actor's own college (null for a college-less super
  // admin), which created accounts with collegeId: null — and a
  // college-less account used to see EVERY tenant's rows (collegeFilter
  // failed open). The admin UI sends the college NAME, so resolve that too.
  const assignedCollegeId = await resolveTargetCollegeId(db, req);
  if (!assignedCollegeId) {
    return sendError(res, 'A college must be selected for the new account.', 400);
  }

  const adminPassword = resolvePassword(req.body.password);

  const doc = {
    name: req.body.name,
    email: String(req.body.email).toLowerCase(),
    passwordHash: await hashPassword(adminPassword.password),
    mustChangePassword: adminPassword.temporary,
    role,
    phone: req.body.phone || null,
    department: req.body.department || null,
    collegeId: assignedCollegeId,
    studentCode: req.body.student_id || null,
    year: req.body.year || null,
    cgpa: null,
    status: 'active',
    parentId: null,
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection('users').insertOne(doc);
  doc._id = result.insertedId;

  let parentCredentials = null;
  if (doc.role === 'student' && req.body.parent_email) {
    const parentPassword = resolvePassword(req.body.parent_password);
    const parentDoc = {
      name: req.body.parent_name || `${doc.name} Parent`,
      email: String(req.body.parent_email).toLowerCase(),
      passwordHash: await hashPassword(parentPassword.password),
      mustChangePassword: parentPassword.temporary,
      role: 'parent',
      phone: req.body.parent_phone || null,
      collegeId: assignedCollegeId,
      department: null,
      studentCode: null,
      year: null,
      cgpa: null,
      status: 'active',
      parentId: doc._id,
      createdAt: now,
      updatedAt: now,
    };
    const parentResult = await db.collection('users').insertOne(parentDoc);
    parentDoc._id = parentResult.insertedId;
    parentCredentials = {
      email: parentDoc.email,
      ...(parentPassword.temporary && { temporaryPassword: parentPassword.password }),
    };
  }

  const created = await serializeUserWithCollege(db, doc);

  // SEC-020: log the account creation. Passwords are never logged — only
  // that a temporary one was generated.
  if (!(await securityAuditOr500(db, req, {
    action: 'user.create',
    targetType: 'user',
    targetId: doc._id,
    collegeId: doc.collegeId,
    details: {
      email: doc.email,
      role: doc.role,
      temporary_password: adminPassword.temporary,
      parent_account_created: !!parentCredentials,
    },
  }, res))) return;

  res.json({
    ...created,
    ...(adminPassword.temporary && { temporaryPassword: adminPassword.password }),
    ...(parentCredentials && { parent: parentCredentials }),
  });
});

router.put('/:id', requireCollegeAccess, async (req, res) => {
  const db = getDB();
  const user = await db.collection('users').findOne({ _id: oid(req.params.id) });
  if (!user) return sendError(res, 'User not found.', 404);

  if (!req.isSuperAdmin) {
    // req.userCollegeId is the raw DB value (ObjectId for newer docs), so
    // both sides are normalised to strings before comparing — the old
    // `String(x) !== ObjectId` comparison made every college_admin edit 403.
    const userCollegeId = user.collegeId ? String(user.collegeId) : null;
    if (!userCollegeId || userCollegeId !== String(req.userCollegeId || '')) {
      return sendError(res, 'You can only edit users in your own college.', 403);
    }
  }

  const update = {};
  if (req.body.name) update.name = req.body.name;
  if (req.body.email) update.email = String(req.body.email).toLowerCase();
  if (req.body.role) {
    const role = canonicalRole(req.body.role);
    if (!ALLOWED_ROLES.has(role)) return sendError(res, 'Invalid role.', 400);
    update.role = role;
  }
  if (req.body.phone !== undefined) update.phone = req.body.phone || null;
  if (req.body.status) update.status = req.body.status;
  if (req.body.department !== undefined) update.department = req.body.department || null;
  if (req.body.student_id !== undefined) update.studentCode = req.body.student_id || null;
  if (req.body.year !== undefined) update.year = req.body.year;
  if (req.body.cgpa !== undefined) update.cgpa = req.body.cgpa;
  update.updatedAt = new Date().toISOString();

  if (update.role && PRIVILEGED_ROLES.has(update.role) && !isSuperAdminActor(req)) {
    return sendError(res, 'Only a super admin can modify admin accounts.', 403);
  }

  // Phase 10.1 (security hardening): the email is an IDENTITY key — it is
  // what the login lookup and the Google sign-in both match on. Changing it
  // without a uniqueness check let a college_admin point a victim account
  // at an address they controlled, and then claim that address (or bind
  // their Google identity to it) to take the account over. So: the address
  // must be free, the account must change its password, and every session
  // it holds is invalidated.
  let emailChanged = false;
  if (update.email && update.email !== String(user.email || '').toLowerCase()) {
    const clash = await db.collection('users').findOne({ email: update.email, _id: { $ne: user._id } });
    if (clash) return sendError(res, 'Email already exists.', 409);
    emailChanged = true;
    update.mustChangePassword = true;
  }

  // SEC-017 (Phase 7.4): a role change invalidates every token the target
  // already holds — `$inc tokenVersion` makes userFromToken reject the old
  // tokens immediately (401) instead of honouring them until they expire.
  // Non-role edits must NOT bump: a cosmetic rename keeps sessions alive.
  const roleChanged = Boolean(update.role) && String(update.role) !== String(user.role);
  await db
    .collection('users')
    .updateOne(
      { _id: user._id },
      (roleChanged || emailChanged)
        ? { $set: update, $inc: { tokenVersion: 1 } }
        : { $set: update },
    );

  // SEC-020: log the edit with a from→to diff of the changed fields, so a
  // privilege change (role/status) is always attributable.
  const changes = {};
  for (const key of ['name', 'email', 'role', 'status', 'phone', 'department', 'studentCode', 'year', 'cgpa']) {
    if (key in update && String(user[key] ?? '') !== String(update[key] ?? '')) {
      changes[key] = { from: user[key] ?? null, to: update[key] };
    }
  }
  if (!(await securityAuditOr500(db, req, {
    action: 'user.update',
    targetType: 'user',
    targetId: user._id,
    collegeId: user.collegeId,
    details: { email: user.email, changes },
  }, res))) return;

  const updated = await db.collection('users').findOne({ _id: user._id });
  res.json(await serializeUserWithCollege(db, updated));
});

router.post('/:id/toggle-status', requireCollegeAccess, async (req, res) => {
  const db = getDB();
  const user = await db.collection('users').findOne({ _id: oid(req.params.id) });
  if (!user) return sendError(res, 'User not found.', 404);

  if (!req.isSuperAdmin) {
    // req.userCollegeId is the raw DB value (ObjectId for newer docs), so
    // both sides are normalised to strings before comparing — the old
    // `String(x) !== ObjectId` comparison made every college_admin edit 403.
    const userCollegeId = user.collegeId ? String(user.collegeId) : null;
    if (!userCollegeId || userCollegeId !== String(req.userCollegeId || '')) {
      return sendError(res, 'You can only modify users in your own college.', 403);
    }
  }

  if (PRIVILEGED_ROLES.has(canonicalRole(user.role)) && !isSuperAdminActor(req)) {
    return sendError(res, 'Only a super admin can modify admin accounts.', 403);
  }
  const newStatus = user.status === 'suspended' ? 'active' : 'suspended';
  await db.collection('users').updateOne({ _id: user._id }, { $set: { status: newStatus, updatedAt: new Date().toISOString() } });

  // SEC-020: suspending/activating an account is a privilege event.
  if (!(await securityAuditOr500(db, req, {
    action: 'user.toggle_status',
    targetType: 'user',
    targetId: user._id,
    collegeId: user.collegeId,
    details: { email: user.email, role: user.role, from: user.status || 'active', to: newStatus },
  }, res))) return;

  res.json({ ok: true, status: newStatus });
});

router.delete('/:id', requireCollegeAccess, async (req, res) => {
  const db = getDB();
  const user = await db.collection('users').findOne({ _id: oid(req.params.id) });
  if (!user) return sendError(res, 'User not found.', 404);

  if (!req.isSuperAdmin) {
    // req.userCollegeId is the raw DB value (ObjectId for newer docs), so
    // both sides are normalised to strings before comparing — the old
    // `String(x) !== ObjectId` comparison made every college_admin edit 403.
    const userCollegeId = user.collegeId ? String(user.collegeId) : null;
    if (!userCollegeId || userCollegeId !== String(req.userCollegeId || '')) {
      return sendError(res, 'You can only delete users in your own college.', 403);
    }
  }

  if (PRIVILEGED_ROLES.has(canonicalRole(user.role)) && !isSuperAdminActor(req)) {
    return sendError(res, 'Only a super admin can delete admin accounts.', 403);
  }
  await db.collection('users').deleteOne({ _id: user._id });

  // SEC-020: account deletion is irreversible — the trail keeps the email and
  // role (captured above) even though the user document is gone.
  if (!(await securityAuditOr500(db, req, {
    action: 'user.delete',
    targetType: 'user',
    targetId: user._id,
    collegeId: user.collegeId,
    details: { email: user.email, role: user.role, name: user.name },
  }, res))) return;

  res.json({ ok: true });
});

router.post('/bulk-import', requireCollegeAccess, async (req, res) => {
  const db = getDB();
  const csvText = String(req.body.csv_text || '');
  // Phase 10.1 (security hardening): the import was unbounded — a 10 MB body
  // is ~100k rows, each costing a bcrypt hash (cost 10) plus inserts, so ONE
  // request from a college-level admin could saturate the libuv thread pool
  // and the Mongo connection pool for minutes. Cap both the payload and the
  // row count.
  const MAX_CSV_BYTES = 2 * 1024 * 1024;
  const MAX_ROWS = 2000;
  if (Buffer.byteLength(csvText, 'utf8') > MAX_CSV_BYTES) {
    return sendError(res, 'CSV is too large. Upload at most 2 MB.', 413);
  }
  const rows = parseCsv(csvText);
  if (rows.length < 2) return sendError(res, 'CSV must contain a header and at least one row.');
  if (rows.length - 1 > MAX_ROWS) {
    return sendError(res, `Too many rows. Import at most ${MAX_ROWS} accounts at a time.`, 413);
  }
  const headers = rows[0].split(',').map(item => item.trim());
  let created = 0;
  let parentsCreated = 0;
  const skipped = [];
  const temporaryPasswords = [];
  const existingEmailFilter = { ...collegeFilter(req) };
  const existingEmails = new Set(
    (await db.collection('users').find(existingEmailFilter, { projection: { email: 1 } }).toArray()).map(u => u.email.toLowerCase())
  );

  const assignedCollegeId = await resolveTargetCollegeId(db, req);
  if (!assignedCollegeId) {
    return sendError(res, 'A college must be selected for the imported accounts.', 400);
  }

  for (let index = 0; index < rows.length - 1; index += 1) {
    const line = rows[index + 1];
    const values = line.split(',').map(item => item.trim());
    const row = headers.reduce((acc, header, headerIndex) => ({ ...acc, [header]: values[headerIndex] || '' }), {});
    if (!row.name || !row.email || !row.role) {
      skipped.push({ line: index + 2, email: row.email || 'unknown', reason: 'Missing required columns' });
      continue;
    }
    if (existingEmails.has(row.email.toLowerCase())) {
      skipped.push({ line: index + 2, email: row.email, reason: 'Email already exists' });
      continue;
    }
    if (!ALLOWED_ROLES.has(canonicalRole(row.role))) {
      skipped.push({ line: index + 2, email: row.email || 'unknown', reason: 'Invalid role' });
      continue;
    }
    if (PRIVILEGED_ROLES.has(canonicalRole(row.role)) && !isSuperAdminActor(req)) {
      skipped.push({ line: index + 2, email: row.email, reason: 'Only a super admin can bulk-create admin accounts' });
      continue;
    }
    const now = new Date().toISOString();
    const rowPassword = resolvePassword(row.password);
    const doc = {
      name: row.name,
      email: row.email.toLowerCase(),
      passwordHash: await hashPassword(rowPassword.password),
      mustChangePassword: rowPassword.temporary,
      role: canonicalRole(row.role),
      phone: row.phone || null,
      department: row.department || null,
      studentCode: row.student_id || null,
      year: row.year ? Number(row.year) : null,
      cgpa: null,
      collegeId: assignedCollegeId,
      status: 'active',
      parentId: null,
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection('users').insertOne(doc);
    doc._id = result.insertedId;
    existingEmails.add(doc.email);
    created += 1;
    if (rowPassword.temporary) temporaryPasswords.push({ email: doc.email, password: rowPassword.password });

    if (row.parent_email) {
      const parentPassword = resolvePassword(row.parent_password);
      const parentDoc = {
        name: row.parent_name || `${row.name} Parent`,
        email: row.parent_email.toLowerCase(),
        passwordHash: await hashPassword(parentPassword.password),
        mustChangePassword: parentPassword.temporary,
        role: 'parent',
        phone: row.parent_phone || null,
        collegeId: assignedCollegeId,
        department: null,
        studentCode: null,
        year: null,
        cgpa: null,
        status: 'active',
        parentId: doc._id,
        createdAt: now,
        updatedAt: now,
      };
      const parentResult = await db.collection('users').insertOne(parentDoc);
      parentDoc._id = parentResult.insertedId;
      existingEmails.add(parentDoc.email);
      parentsCreated += 1;
      if (parentPassword.temporary) {
        temporaryPasswords.push({ email: parentDoc.email, password: parentPassword.password });
      }
    }
  }

  // SEC-020: one summary row for the whole import (counts only — the temp
  // passwords are returned to the admin in the response, never logged).
  if (!(await securityAuditOr500(db, req, {
    action: 'user.bulk_import',
    targetType: 'user',
    collegeId: assignedCollegeId,
    details: { created, parents_created: parentsCreated, skipped: skipped.length },
  }, res))) return;

  res.json({ created, parents_created: parentsCreated, skipped, temporary_passwords: temporaryPasswords });
});

module.exports = router;
