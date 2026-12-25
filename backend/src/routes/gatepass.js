const express = require('express');
const { getDB, oid } = require('../db');
const { requireRole, requireCollegeAccess, collegeFilter } = require('../auth');
const { sendError, nowIso, makeCode, paginationParams, sendPaginated } = require('../utils');

const router = express.Router();

const APPROVER_ROLES = ['college_admin', 'super_admin'];

// POST /api/gatepass/request
router.post('/request', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const { reason, outTime, inTime } = req.body;

    if (!reason || !outTime || !inTime) {
      return sendError(res, 'Reason, outTime, and inTime are required', 400);
    }

    const gatePass = {
      _id: oid(),
      studentId: String(req.user.id || req.user._id),
      studentName: req.user.name || 'Student',
      collegeId: req.user.collegeId || '',
      reason,
      outTime: new Date(outTime).toISOString(),
      inTime: new Date(inTime).toISOString(),
      status: 'pending',
      approvedBy: null,
      qrCode: `GP-${makeCode(8)}`,
      createdAt: nowIso(),
    };

    await db.collection('gate_passes').insertOne(gatePass);
    res.status(201).json({ success: true, gatePass });
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/gatepass/my-passes
router.get('/my-passes', requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const studentId = String(req.user.id || req.user._id);
    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [passes, total] = await Promise.all([
      db.collection('gate_passes').find({ studentId })
      .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('gate_passes').countDocuments({ studentId }),
    ]);

    sendPaginated(res, { success: true, passes }, total);
  } catch (err) {
    sendError(res, err);
  }
});

// GET /api/gatepass/all (Admin only)
// SEC-004: was reachable by any user with a collegeId — including students, who
// could read the last 100 passes across every college (`find({})`, no tenant filter).
router.get('/all', requireRole(...APPROVER_ROLES), requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 100 });
    const [passes, total] = await Promise.all([
      db.collection('gate_passes').find({ ...collegeFilter(req) })
      .sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('gate_passes').countDocuments({ ...collegeFilter(req) }),
    ]);

    sendPaginated(res, { success: true, passes }, total);
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/gatepass/approve (Admin only)
// SEC-004: previously any student could approve/reject any pass by id — including
// their own — because there was no role check and the update ignored collegeId.
router.post('/approve', requireRole(...APPROVER_ROLES), requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const { passId, status } = req.body;

    if (!passId || !['approved', 'rejected'].includes(status)) {
      return sendError(res, 'passId and valid status (approved/rejected) are required', 400);
    }

    const result = await db.collection('gate_passes').updateOne(
      { _id: oid(passId), ...collegeFilter(req) },
      {
        $set: {
          status,
          approvedBy: req.user.name || req.user.email,
          updatedAt: nowIso(),
        },
      }
    );

    if (result.matchedCount === 0) {
      return sendError(res, 'Gate pass not found.', 404);
    }

    res.json({ success: true, updated: result.modifiedCount > 0 });
  } catch (err) {
    sendError(res, err);
  }
});

// POST /api/gatepass/verify (Admin only — the scanning side of the gate-pass flow)
// SEC-004: previously any student could read and flip the status of any pass by QR.
router.post('/verify', requireRole(...APPROVER_ROLES), requireCollegeAccess, async (req, res) => {
  try {
    const db = getDB();
    const { qrCode } = req.body;

    const pass = await db.collection('gate_passes').findOne({ qrCode, ...collegeFilter(req) });
    if (!pass) {
      return sendError(res, 'Invalid Gate Pass QR Code', 404);
    }

    if (pass.status !== 'approved' && pass.status !== 'active') {
      return res.json({ success: false, valid: false, message: `Gate Pass is ${pass.status}` });
    }

    const newStatus = pass.status === 'approved' ? 'active' : 'completed';
    await db.collection('gate_passes').updateOne(
      { _id: pass._id },
      { $set: { status: newStatus, scannedAt: nowIso() } }
    );

    res.json({ success: true, valid: true, pass, newStatus });
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
