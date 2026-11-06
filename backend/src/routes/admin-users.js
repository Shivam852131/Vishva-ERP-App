const express = require('express');
const { getDB, oid } = require('../db');
const { hashPassword, requireRole, collegeFilter, requireCollegeAccess } = require('../auth');
const { sendError, serializeUserWithCollege, parseCsv, paginationParams, sendPaginated } = require('../utils');
const { securityAuditOr500 } = require('../audit');

const router = express.Router();

const PRIVILEGED_ROLES = new Set(['college_admin', 'super_admin']);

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
  const role = req.body.role || 'student';
  if (PRIVILEGED_ROLES.has(role) && req.user.role !== 'super_admin') {
    return sendError(res, 'Only a super admin can create admin accounts.', 403);
  }
  const existing = await db.collection('users').findOne({ email: String(req.body.email).toLowerCase() });
  if (existing) return sendError(res, 'Email already exists.');
  const now = new Date().toISOString();

  const assignedCollegeId = req.isSuperAdmin && req.body.collegeId
    ? oid(req.body.collegeId)
    : oid(req.userCollegeId);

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
  if (req.body.role) update.role = req.body.role;
  if (req.body.phone !== undefined) update.phone = req.body.phone || null;
  if (req.body.status) update.status = req.body.status;
  if (req.body.department !== undefined) update.department = req.body.department || null;
  if (req.body.student_id !== undefined) update.studentCode = req.body.student_id || null;
  if (req.body.year !== undefined) update.year = req.body.year;
  if (req.body.cgpa !== undefined) update.cgpa = req.body.cgpa;
  update.updatedAt = new Date().toISOString();

  if (update.role && PRIVILEGED_ROLES.has(update.role) && req.user.role !== 'super_admin') {
    return sendError(res, 'Only a super admin can modify admin accounts.', 403);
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
      roleChanged ? { $set: update, $inc: { tokenVersion: 1 } } : { $set: update },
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

  if (PRIVILEGED_ROLES.has(user.role) && req.user.role !== 'super_admin') {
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

  if (PRIVILEGED_ROLES.has(user.role) && req.user.role !== 'super_admin') {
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
  const rows = parseCsv(req.body.csv_text);
  if (rows.length < 2) return sendError(res, 'CSV must contain a header and at least one row.');
  const headers = rows[0].split(',').map(item => item.trim());
  let created = 0;
  let parentsCreated = 0;
  const skipped = [];
  const temporaryPasswords = [];
  const existingEmailFilter = { ...collegeFilter(req) };
  const existingEmails = new Set(
    (await db.collection('users').find(existingEmailFilter, { projection: { email: 1 } }).toArray()).map(u => u.email.toLowerCase())
  );

  const assignedCollegeId = req.isSuperAdmin && req.body.collegeId
    ? oid(req.body.collegeId)
    : oid(req.userCollegeId);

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
    if (PRIVILEGED_ROLES.has(row.role) && req.user.role !== 'super_admin') {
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
      role: row.role,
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
