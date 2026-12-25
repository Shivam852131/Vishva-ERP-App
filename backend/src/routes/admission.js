const express = require('express');
const { getDB, oid } = require('../db');
const { requireRole, requireCollegeAccess, collegeFilter, isAdmin } = require('../auth');
const { sendError, nowIso, makeCode, paginationParams, sendPaginated } = require('../utils');

const router = express.Router();

const ADMIN_ROLES = ['college_admin', 'super_admin'];

// SEC-005: `admission_applications` previously carried no `collegeId` at all, so
// every read returned every college's applications and every write was an
// cross-tenant IDOR. Documents are now stamped on write and filtered on read.
// Existing rows need the one-off backfill in backend/scripts/backfill-admissions.js.

// POST /api/admission/apply
router.post('/apply', async (req, res) => {
  try {
    const db = getDB();
    const { applicantName, email, phone, course, previousMarks, address } = req.body;

    if (!applicantName || !email || !phone || !course) {
      return sendError(res, 'Name, email, phone, and course are required', 400);
    }

    const collegeId = req.isSuperAdmin && req.body.collegeId
      ? oid(req.body.collegeId)
      : (req.user.collegeId ? oid(req.user.collegeId) : null);

    const applicationNo = `ADM-${makeCode(6)}`;
    const application = {
      _id: oid(),
      applicationNo,
      applicantName,
      email,
      phone,
      course,
      previousMarks: previousMarks || '85%',
      address: address || '',
      // Tenant + ownership: lets a non-admin find their own application safely.
      collegeId,
      applicantUserId: String(req.user._id),
      status: 'submitted',
      createdAt: nowIso(),
    };

    await db.collection('admission_applications').insertOne(application);
    res.status(201).json({ success: true, applicationNo, application });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/admission/status
router.get('/status', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const { applicationNo, email } = req.query;

    if (!applicationNo && !email) {
      return sendError(res, 'Application number or email required', 400);
    }

    // Tenant scope for everyone (super admins get no filter).
    const query = { ...collegeFilter(req) };
    if (applicationNo) query.applicationNo = String(applicationNo);
    if (email) query.email = String(email);

    // SEC-005: a non-admin may only read their own application. Previously any
    // authenticated user could look up any application — and therefore anyone's
    // name, email, phone and address — by guessing an email address.
    if (!isAdmin(req)) {
      const ownership = [{ applicantUserId: String(req.user._id) }];
      const ownEmail = String(req.user.email || '').toLowerCase();
      if (ownEmail) ownership.push({ email: ownEmail });
      delete query.email; // a caller-supplied email is not proof of ownership
      query.$and = [{ $or: ownership }];
    }

    const application = await db.collection('admission_applications').findOne(query);
    if (!application) {
      return sendError(res, 'Application not found', 404);
    }

    res.json({ success: true, application });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/admission/admin/list (Admin only)
router.get('/admin/list', requireRole(...ADMIN_ROLES), requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [applications, total] = await Promise.all([
      db.collection('admission_applications').find({ ...collegeFilter(req) })
      .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('admission_applications').countDocuments({ ...collegeFilter(req) }),
    ]);

    sendPaginated(res, { success: true, applications }, total);
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/admission/admin/update-status (Admin only)
router.post('/admin/update-status', requireRole(...ADMIN_ROLES), requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const { applicationId, status } = req.body;

    if (!applicationId || !status) {
      return sendError(res, 'applicationId and status are required', 400);
    }

    const result = await db.collection('admission_applications').updateOne(
      { _id: oid(applicationId), ...collegeFilter(req) },
      { $set: { status, updatedAt: nowIso() } }
    );

    if (result.matchedCount === 0) {
      return sendError(res, 'Application not found.', 404);
    }

    res.json({ success: true, updated: result.modifiedCount > 0 });
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
