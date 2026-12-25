const express = require('express');
const { getDB, oid } = require('../db');
const { requireRole } = require('../auth');
const { sendError, paginationParams, sendPaginated } = require('../utils');
const { securityAuditOr500 } = require('../audit');

const router = express.Router();

// Master college registry - super_admin only for mutations
// No collegeId filtering needed here: this IS the college list

function serializeCollege(college) {
  return {
    id: String(college._id),
    name: college.name,
    code: college.code,
    address: college.address || '',
    phone: college.phone || '',
    email: college.email || '',
    logo: college.logo || '',
    created_at: college.createdAt,
  };
}

router.get('/colleges', async (_req, res) => {
  const db = getDB();
  const { skip, limit } = paginationParams(_req.query, { defaultSize: 500, maxSize: 500 });
  const [colleges, total] = await Promise.all([
    db.collection('colleges').find().skip(skip).limit(limit).toArray(),
    db.collection('colleges').countDocuments({}),
  ]);
  sendPaginated(res, colleges.map(serializeCollege), total);
});

router.post('/colleges', requireRole('super_admin'), async (req, res) => {
  const db = getDB();
  const now = new Date().toISOString();
  const doc = {
    name: req.body.name,
    code: req.body.code,
    address: req.body.address || '',
    phone: req.body.phone || '',
    email: req.body.email || '',
    logo: req.body.logo || '',
    createdAt: now,
  };
  const result = await db.collection('colleges').insertOne(doc);
  doc._id = result.insertedId;

  // SEC-020: a new tenant is a platform-level event; attribute it to the
  // acting super_admin with the college's own id as the scope.
  if (!(await securityAuditOr500(db, req, {
    action: 'college.create',
    targetType: 'college',
    targetId: doc._id,
    collegeId: doc._id,
    details: { name: doc.name, code: doc.code },
  }, res))) return;

  res.json(serializeCollege(doc));
});

router.put('/colleges/:id', requireRole('super_admin'), async (req, res) => {
  const db = getDB();
  const college = await db.collection('colleges').findOne({ _id: oid(req.params.id) });
  if (!college) return sendError(res, 'College not found.', 404);
  const update = {};
  if (req.body.name) update.name = req.body.name;
  if (req.body.code) update.code = req.body.code;
  if (req.body.address !== undefined) update.address = req.body.address;
  if (req.body.phone !== undefined) update.phone = req.body.phone;
  if (req.body.email !== undefined) update.email = req.body.email;
  if (req.body.logo !== undefined) update.logo = req.body.logo;
  await db.collection('colleges').updateOne({ _id: college._id }, { $set: update });

  // SEC-020: from→to diff of the changed fields.
  const changes = {};
  for (const key of ['name', 'code', 'address', 'phone', 'email', 'logo']) {
    if (key in update && String(college[key] ?? '') !== String(update[key] ?? '')) {
      changes[key] = { from: college[key] ?? null, to: update[key] };
    }
  }
  if (!(await securityAuditOr500(db, req, {
    action: 'college.update',
    targetType: 'college',
    targetId: college._id,
    collegeId: college._id,
    details: { changes },
  }, res))) return;

  const updated = await db.collection('colleges').findOne({ _id: college._id });
  res.json(serializeCollege(updated));
});

router.delete('/colleges/:id', requireRole('super_admin'), async (req, res) => {
  const db = getDB();
  const college = await db.collection('colleges').findOne({ _id: oid(req.params.id) });
  if (!college) return sendError(res, 'College not found.', 404);
  await db.collection('colleges').deleteOne({ _id: college._id });

  // SEC-020: a deleted tenant — the trail keeps the name/code.
  if (!(await securityAuditOr500(db, req, {
    action: 'college.delete',
    targetType: 'college',
    targetId: college._id,
    collegeId: college._id,
    details: { name: college.name, code: college.code },
  }, res))) return;

  res.json({ ok: true });
});

module.exports = router;
