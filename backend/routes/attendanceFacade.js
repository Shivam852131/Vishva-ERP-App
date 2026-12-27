const crypto = require('crypto');
const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { protect } = require('../middleware/auth');
const { authorize, requireCollegeAccess, collegeFilter, canonicalRole, isSuperAdmin } = require('../middleware/rbac');
const Attendance = require('../models/Attendance');
const College = require('../models/College');
const Course = require('../models/Course');
const User = require('../models/User');
const { Notification } = require('../models/Communication');
const { Classroom } = require('../models/Classroom');
const { CourseEnrollment, FacultyAssignment } = require('../models/AcademicStructure');
const {
  AttendanceSession,
  AttendanceRollEntry,
  AttendanceRecord,
  AttendanceAuditLog,
  FaceProfile,
  AttendanceLeaveRequest,
} = require('../models/AttendanceFacade');
const { validateSelfieBase64, verifyFace } = require('../services/faceService');
const { oid, bothForms, nowIso, paginationParams, sendErr, sendList } = require('../utils/androidHelpers');

const CORRECTION_STATUSES = ['present', 'late', 'absent', 'excused'];
const SHORTAGE_THRESHOLD = 75;
const isoDate = (d = new Date()) => new Date(d).toISOString().split('T')[0];
const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function makeCode(len = 6) {
  return crypto.randomInt(10 ** (len - 1), 10 ** len - 1).toString();
}

function classesToRecover(present, total, threshold = SHORTAGE_THRESHOLD) {
  if (!total) return 0;
  const t = threshold / 100;
  if (present >= t * total) return 0;
  return Math.max(0, Math.ceil((t * total - present) / (1 - t)));
}

function emitAttendance(req, session) {
  if (!req?.io) return;
  const cid = session.collegeId ? String(session.collegeId) : String(req.collegeId || req.user?.collegeId || '');
  if (!cid) return;
  req.io.to(`college:${cid}`).emit('attendance:session:update', {
    sessionId: String(session._id),
    courseId: String(session.courseId),
    active: Boolean(session.isActive),
  });
}

async function getEnrolledCourseIds(cf, studentId) {
  const enrs = await CourseEnrollment.find({ ...cf, studentId: { $in: bothForms([studentId]) } }).select('courseId').lean();
  return enrs.map((e) => e.courseId).filter(Boolean);
}

async function studentsForCourse(cf, courseId) {
  const enrs = await CourseEnrollment.find({ ...cf, courseId: { $in: bothForms([courseId]) } }).select('studentId').lean();
  const sids = Array.from(new Set(enrs.map((e) => String(e.studentId)))).map(oid).filter(Boolean);
  if (!sids.length) return [];
  return User.find({ _id: { $in: sids }, ...cf }).select('name email studentCode rollNo').lean();
}

async function mayManageCourse(req, courseId) {
  const canon = canonicalRole(req.user.role);
  if (canon === 'college_admin' || canon === 'super_admin') return true;
  if (canon !== 'faculty') return false;
  const cf = collegeFilter(req);
  const cOid = oid(courseId);
  if (!cOid) return false;
  const [direct, assign] = await Promise.all([
    Course.findOne({ _id: cOid, facultyId: req.user._id, ...cf }).select('_id').lean(),
    FacultyAssignment.findOne({ courseId: cOid, facultyId: req.user._id, active: { $ne: false }, ...cf }).select('_id').lean(),
  ]);
  return Boolean(direct || assign);
}

async function getCorrectionWindowDays(req) {
  const collegeId = oid(req.collegeId || req.user.collegeId);
  if (!collegeId) return 0;
  const col = await College.findById(collegeId).select('settings').lean();
  return Number(col?.settings?.attendanceCorrectionWindowDays || 0);
}

async function findAttendanceRecord(req, body) {
  const cf = collegeFilter(req);
  if (body.recordId || body.record_id) {
    const rid = oid(body.recordId || body.record_id);
    if (rid) return AttendanceRecord.findOne({ _id: rid, ...cf }).lean();
  }
  const sid = oid(body.studentId || body.student_id);
  const cid = oid(body.courseId || body.course_id);
  const date = String(body.date || '');
  if (!sid || !cid || !isIsoDate(date)) return null;
  return AttendanceRecord.findOne({
    studentId: { $in: bothForms([sid]) },
    courseId: { $in: bothForms([cid]) },
    date,
    ...cf,
  }).lean();
}

// ── Attendance Façade Router (mounted inside /api/attendance & /api/v1/attendance) ──
const attendanceFacadeRouter = express.Router();
attendanceFacadeRouter.use(protect, requireCollegeAccess);

attendanceFacadeRouter.get('/me', asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  let targetId = req.user._id;
  if (canonicalRole(req.user.role) === 'parent') {
    const qSid = req.query.studentId || req.query.wardId;
    if (qSid) {
      const wid = oid(qSid);
      const ward = wid
        ? await User.findOne({
          _id: wid,
          ...cf,
          $or: [{ parentId: req.user._id }, ...(req.user.children?.length ? [{ _id: { $in: req.user.children } }] : [])],
        }).select('_id').lean()
        : null;
      if (!ward) return sendErr(res, req, 'Student not found.', 404);
      targetId = ward._id;
    } else if (req.user.children?.length) {
      targetId = req.user.children[0];
    } else {
      const child = await User.findOne({ parentId: req.user._id, ...cf }).select('_id').lean();
      if (child) targetId = child._id;
    }
  }

  const filter = { studentId: { $in: bothForms([targetId]) }, ...cf };
  if (req.query.courseId) filter.courseId = { $in: bothForms([req.query.courseId]) };
  const { skip, limit } = paginationParams(req.query, { defaultSize: 100, maxSize: 500 });

  const [mobRecords, webRecords] = await Promise.all([
    AttendanceRecord.find(filter).sort({ date: -1 }).skip(skip).limit(limit).lean(),
    Attendance.find({ studentId: targetId, ...cf }).sort({ date: -1 }).limit(200).lean(),
  ]);
  const records = mobRecords.length ? mobRecords : webRecords.map((w) => ({
    _id: w._id,
    courseId: w.courseId || w.subjectId,
    date: isoDate(w.date),
    status: w.status,
  }));

  const cIds = bothForms(records.map((r) => r.courseId).filter(Boolean));
  const courses = cIds.length ? await Course.find({ _id: { $in: cIds }, ...cf }).select('name code').lean() : [];
  const courseMap = new Map(courses.map((c) => [String(c._id), c]));

  const mappedRecords = records.map((r) => {
    const cidStr = String(r.courseId || '');
    const cName = courseMap.get(cidStr)?.name || '';
    return {
      id: String(r._id),
      courseId: cidStr,
      course_id: cidStr,
      date: r.date,
      status: r.status,
      present: r.status === 'present' || r.status === 'late',
      courseName: cName,
      course_name: cName,
    };
  });

  const stats = {};
  for (const r of records) {
    const cid = String(r.courseId || '');
    if (!stats[cid]) stats[cid] = { total: 0, present: 0 };
    stats[cid].total += 1;
    if (r.status === 'present' || r.status === 'late') stats[cid].present += 1;
  }
  const byCourse = Object.entries(stats).map(([cid, st]) => ({
    course_id: cid,
    course_name: courseMap.get(cid)?.name || '',
    total: st.total,
    present: st.present,
    percentage: st.total ? Math.round((st.present / st.total) * 100) : 0,
  }));

  return res.json({ success: true, records: mappedRecords, by_course: byCourse });
}));

attendanceFacadeRouter.get('/sessions/active', asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const canon = canonicalRole(req.user.role);
  const isStaff = ['faculty', 'college_admin', 'super_admin'].includes(canon);
  const sessionFilter = { isActive: true, ...cf };
  if (!isStaff) {
    const enrolledIds = await getEnrolledCourseIds(cf, req.user._id);
    if (!enrolledIds.length) return res.json({ sessions: [], face_enrolled: false });
    sessionFilter.courseId = { $in: bothForms(enrolledIds) };
  }

  const sessions = await AttendanceSession.find(sessionFilter).sort({ createdAt: -1 }).lean();
  const faceProfile = await FaceProfile.findOne({ userId: { $in: bothForms([req.user._id]) }, ...cf }).select('_id').lean();

  const enriched = await Promise.all(sessions.map(async (s) => {
    const [course, faculty, entries] = await Promise.all([
      Course.findOne({ _id: oid(s.courseId), ...cf }).select('name code').lean(),
      s.facultyId ? User.findOne({ _id: oid(s.facultyId), ...cf }).select('name').lean() : null,
      AttendanceRollEntry.find({ sessionId: s._id, ...cf }).lean(),
    ]);
    const checkedIn = entries.some((e) => String(e.studentId) === String(req.user._id) && e.status !== 'absent');
    return {
      id: String(s._id),
      course_id: String(s.courseId),
      course_name: course?.name || '',
      course_code: course?.code || '',
      faculty_name: faculty?.name || '',
      starts_at: s.startTime instanceof Date ? s.startTime.toISOString() : s.startTime,
      expires_at: s.endTime instanceof Date ? s.endTime.toISOString() : s.endTime,
      method: s.type,
      checked_in: checkedIn,
      code: isStaff ? s.qrCode : undefined, // SEC: hide active QR proof token from students
      lat: s.location?.lat ?? null,
      lng: s.location?.lng ?? null,
      radius_m: s.radius || 150,
      location: s.location || null,
    };
  }));

  return res.json({ sessions: enriched, face_enrolled: Boolean(faceProfile) });
}));

attendanceFacadeRouter.get('/sessions/mine', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
  const filter = { facultyId: { $in: bothForms([req.user._id]) }, ...cf };
  const [sessions, total] = await Promise.all([
    AttendanceSession.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AttendanceSession.countDocuments(filter),
  ]);
  const items = await Promise.all(sessions.map(async (s) => {
    const [course, checkins] = await Promise.all([
      Course.findOne({ _id: oid(s.courseId), ...cf }).select('name code').lean(),
      AttendanceRollEntry.countDocuments({ sessionId: s._id, status: { $ne: 'absent' }, ...cf }),
    ]);
    return {
      id: String(s._id),
      course_id: String(s.courseId),
      course_name: course?.name || '',
      course_code: course?.code || '',
      method: s.type,
      code: s.qrCode,
      starts_at: s.startTime instanceof Date ? s.startTime.toISOString() : s.startTime,
      expires_at: s.endTime instanceof Date ? s.endTime.toISOString() : s.endTime,
      active: s.isActive,
      checkins,
      lat: s.location?.lat ?? null,
      lng: s.location?.lng ?? null,
      radius_m: s.radius || 150,
    };
  }));
  return sendList(res, req, items, total, 'sessions');
}));

attendanceFacadeRouter.post('/sessions', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const courseId = oid(req.body.courseId || req.body.course_id);
  if (!courseId) return sendErr(res, req, 'Course is required.', 400);
  const course = await Course.findOne({ _id: courseId, ...cf }).lean();
  if (!course) return sendErr(res, req, 'Course not found.', 404);

  const type = req.body.type || req.body.method || 'qr';
  const startTime = new Date(req.body.startTime || req.body.starts_at || nowIso());
  let endTime = req.body.endTime || req.body.expires_at ? new Date(req.body.endTime || req.body.expires_at) : null;
  const durationMin = Number(req.body.duration_min || req.body.durationMin || req.body.duration);
  if (!endTime && durationMin > 0) endTime = new Date(startTime.getTime() + durationMin * 60 * 1000);

  let location = req.body.location || null;
  if (!location && req.body.lat !== undefined && req.body.lng !== undefined) {
    location = { lat: Number(req.body.lat), lng: Number(req.body.lng) };
  }
  const radius = Number(req.body.radius || req.body.radius_m) || 150;

  const doc = await AttendanceSession.create({
    collegeId: oid(req.collegeId || req.user.collegeId),
    courseId: course._id,
    facultyId: req.user._id,
    date: req.body.date || isoDate(),
    type,
    qrCode: req.body.qrCode || req.body.code || makeCode(),
    startTime,
    endTime,
    graceMinutes: Number(req.body.graceMinutes || 15),
    isActive: true,
    location,
    radius,
  });

  emitAttendance(req, doc);
  const payload = {
    id: String(doc._id),
    course_id: String(course._id),
    course_name: course.name,
    method: doc.type,
    code: doc.qrCode,
    starts_at: doc.startTime.toISOString(),
    expires_at: doc.endTime ? doc.endTime.toISOString() : null,
    active: true,
    checkins: 0,
    lat: location?.lat ?? null,
    lng: location?.lng ?? null,
    radius_m: radius,
  };
  return res.status(201).json(req.clientDialect === 'android' ? payload : { success: true, session: payload, ...payload });
}));

attendanceFacadeRouter.get('/sessions/:id', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const sid = oid(req.params.id);
  const session = sid ? await AttendanceSession.findOne({ _id: sid, ...cf }).lean() : null;
  if (!session) return sendErr(res, req, 'Session not found.', 404);

  const [course, entries, enrolledStudents] = await Promise.all([
    Course.findOne({ _id: oid(session.courseId), ...cf }).select('name code').lean(),
    AttendanceRollEntry.find({ sessionId: session._id, ...cf }).lean(),
    studentsForCourse(cf, session.courseId),
  ]);
  const sMap = new Map(enrolledStudents.map((s) => [String(s._id), s]));
  const roll = entries.filter((e) => e.status !== 'absent').map((e) => {
    const stu = sMap.get(String(e.studentId));
    return {
      name: stu?.name || '',
      student_id: stu?.studentCode || String(e.studentId),
      student_code: stu?.studentCode || '',
      check_in: e.checkInTime instanceof Date ? e.checkInTime.toISOString() : e.checkInTime,
      method: e.method,
      status: e.status,
    };
  });

  return res.json({
    session: {
      id: String(session._id),
      course_name: course?.name || '',
      course_code: course?.code || '',
      method: session.type,
      code: session.qrCode,
      starts_at: session.startTime instanceof Date ? session.startTime.toISOString() : session.startTime,
      expires_at: session.endTime instanceof Date ? session.endTime.toISOString() : session.endTime,
      active: session.isActive,
      lat: session.location?.lat ?? null,
      lng: session.location?.lng ?? null,
      radius_m: session.radius || 150,
    },
    roll,
    enrolled: enrolledStudents.length,
  });
}));

attendanceFacadeRouter.post('/checkin', authorize('student'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const sid = oid(req.body.sessionId || req.body.session_id);
  const session = sid ? await AttendanceSession.findOne({ _id: sid, ...cf }).lean() : null;
  if (!session) return sendErr(res, req, 'Session not found.', 404);
  if (!session.isActive) return sendErr(res, req, 'This session has ended.', 400);

  const enrolled = await CourseEnrollment.findOne({
    studentId: { $in: bothForms([req.user._id]) },
    courseId: { $in: bothForms([session.courseId]) },
    ...cf,
  }).lean();
  if (!enrolled) return sendErr(res, req, 'You are not enrolled in this class.', 400);

  const existing = await AttendanceRollEntry.findOne({
    sessionId: session._id,
    studentId: { $in: bothForms([req.user._id]) },
    status: { $ne: 'absent' },
    ...cf,
  }).lean();
  if (existing) return sendErr(res, req, 'You are already checked in.', 400);

  let studentLoc = req.body.location || null;
  if (!studentLoc && req.body.lat !== undefined && req.body.lng !== undefined) {
    studentLoc = { lat: Number(req.body.lat), lng: Number(req.body.lng) };
  }
  const method = req.body.method || session.type || (studentLoc ? 'gps' : 'qr');

  if (['gps', 'auto', 'location'].includes(method) || ['gps', 'location'].includes(session.type)) {
    if (session.location?.lat != null && session.location?.lng != null) {
      if (!studentLoc || studentLoc.lat == null || studentLoc.lng == null) {
        return sendErr(res, req, 'Location coordinates are required for GPS check-in.', 400);
      }
      const dist = haversineDistanceMeters(studentLoc.lat, studentLoc.lng, session.location.lat, session.location.lng);
      const allowedRadius = Number(session.radius) || 150;
      if (dist > allowedRadius) {
        return sendErr(res, req, `Outside classroom geofence (${Math.round(dist)}m away, limit is ${allowedRadius}m).`, 400);
      }
    }
  }

  if (method === 'face' || req.body.selfie_base64) {
    const guard = validateSelfieBase64(req.body.selfie_base64);
    if (!guard.ok) return sendErr(res, req, guard.reason, guard.status);
    const faceProfile = await FaceProfile.findOne({ userId: { $in: bothForms([req.user._id]) }, ...cf }).lean();
    const faceRes = await verifyFace(guard.base64, faceProfile);
    if (!faceRes.ok) return sendErr(res, req, faceRes.message, 400);
    if (faceRes.isNewEnrollment || !faceProfile) {
      await FaceProfile.findOneAndUpdate(
        { userId: req.user._id, ...cf },
        { $set: { collegeId: req.collegeId || req.user.collegeId, encoding: faceRes.encoding, enrolledAt: new Date(), lastVerified: new Date() }, $inc: { verificationCount: 1 } },
        { upsert: true }
      );
    } else {
      await FaceProfile.updateOne({ _id: faceProfile._id }, { $set: { lastVerified: new Date() }, $inc: { verificationCount: 1 } });
    }
  }

  const submittedCode = req.body.qrCode || req.body.code;
  if ((method === 'qr' || session.type === 'qr') && session.qrCode) {
    if (!submittedCode) return sendErr(res, req, 'Attendance code is required.', 400);
    if (String(submittedCode).trim() !== String(session.qrCode).trim()) {
      return sendErr(res, req, 'Attendance code does not match.', 400);
    }
  }

  const now = new Date();
  const graceMs = (session.graceMinutes ? Number(session.graceMinutes) : 15) * 60 * 1000;
  const start = session.startTime ? new Date(session.startTime) : null;
  const status = start && !Number.isNaN(start.getTime()) && (now.getTime() - start.getTime() > graceMs) ? 'late' : 'present';

  const rollEntry = await AttendanceRollEntry.create({
    collegeId: req.collegeId || req.user.collegeId,
    sessionId: session._id,
    courseId: session.courseId,
    studentId: req.user._id,
    status,
    method,
    checkInTime: now,
    location: studentLoc,
  });

  await AttendanceRecord.findOneAndUpdate(
    { studentId: req.user._id, courseId: session.courseId, sessionId: session._id },
    {
      $set: { status, method, date: session.date || isoDate(now) },
      $setOnInsert: { collegeId: oid(req.collegeId || req.user.collegeId) },
    },
    { upsert: true }
  );

  emitAttendance(req, session);
  return res.json({
    ok: true,
    id: String(rollEntry._id),
    status,
    method,
    check_in: now.toISOString(),
  });
}));

attendanceFacadeRouter.post('/sessions/:id/close', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const sid = oid(req.params.id);
  const session = sid ? await AttendanceSession.findOne({ _id: sid, ...cf }).lean() : null;
  if (!session) return sendErr(res, req, 'Session not found.', 404);

  if (!session.isActive) {
    return res.json({
      ok: true,
      message: 'Session is already closed.',
      closed_at: session.endTime instanceof Date ? session.endTime.toISOString() : session.endTime,
    });
  }

  const now = new Date();
  await AttendanceSession.updateOne({ _id: session._id }, { $set: { isActive: false, endTime: now } });

  const [enrolledStudents, entries] = await Promise.all([
    studentsForCourse(cf, session.courseId),
    AttendanceRollEntry.find({ sessionId: session._id, ...cf }).lean(),
  ]);
  const checkedIds = new Set(entries.filter((e) => e.status !== 'absent').map((e) => String(e.studentId)));
  const absentStudents = enrolledStudents.filter((s) => !checkedIds.has(String(s._id)));

  for (const s of absentStudents) {
    await AttendanceRecord.findOneAndUpdate(
      { studentId: s._id, courseId: session.courseId, sessionId: session._id },
      {
        $set: { status: 'absent', date: session.date || isoDate(now), method: 'auto-absent' },
        $setOnInsert: { collegeId: oid(req.collegeId || req.user.collegeId) },
      },
      { upsert: true }
    );
  }

  emitAttendance(req, { ...session, isActive: false });
  return res.json({ ok: true, closed_at: now.toISOString() });
}));

attendanceFacadeRouter.post('/sessions/:id/override', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const sid = oid(req.params.id);
  const session = sid ? await AttendanceSession.findOne({ _id: sid, ...cf }).lean() : null;
  if (!session) return sendErr(res, req, 'Session not found.', 404);

  const studentId = oid(req.body.studentId || req.body.student_id);
  if (!studentId) return sendErr(res, req, 'Student not found.', 404);
  const newStatus = CORRECTION_STATUSES.includes(req.body.status) ? req.body.status : 'present';

  await AttendanceRollEntry.findOneAndUpdate(
    { sessionId: session._id, studentId },
    {
      $set: { status: newStatus, method: 'manual', checkInTime: newStatus === 'absent' ? null : new Date() },
      $setOnInsert: { collegeId: oid(req.collegeId || req.user.collegeId), courseId: session.courseId },
    },
    { upsert: true }
  );

  await AttendanceRecord.findOneAndUpdate(
    { studentId, courseId: session.courseId, sessionId: session._id },
    {
      $set: { status: newStatus, method: 'manual', date: session.date || isoDate() },
      $setOnInsert: { collegeId: oid(req.collegeId || req.user.collegeId) },
    },
    { upsert: true }
  );

  emitAttendance(req, session);
  return res.json({ ok: true, status: newStatus });
}));

attendanceFacadeRouter.get('/live', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const sessions = await AttendanceSession.find({ isActive: true, ...cf }).lean();
  const activeClasses = await Promise.all(sessions.map(async (s) => {
    const [course, enrolledStudents, checkedIn] = await Promise.all([
      Course.findOne({ _id: oid(s.courseId), ...cf }).select('name code').lean(),
      studentsForCourse(cf, s.courseId),
      AttendanceRollEntry.countDocuments({ sessionId: s._id, status: { $ne: 'absent' }, ...cf }),
    ]);
    const totalEnrolled = enrolledStudents.length;
    return {
      schedule: { course_id: String(s.courseId), course_name: course?.name || '', course_code: course?.code || '' },
      session_id: String(s._id),
      enrolled: totalEnrolled,
      checked_in: checkedIn,
      percentage: totalEnrolled ? Math.round((checkedIn / totalEnrolled) * 100) : 0,
    };
  }));

  return res.json({
    total_enrolled: activeClasses.reduce((s, c) => s + c.enrolled, 0),
    total_present: activeClasses.reduce((s, c) => s + c.checked_in, 0),
    active_classes: activeClasses,
  });
}));

attendanceFacadeRouter.get('/daily', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const date = req.query.date || isoDate();
  const sessions = await AttendanceSession.find({ date, isActive: false, ...cf }).lean();
  let totalEnrolled = 0;
  let totalPresent = 0;
  for (const s of sessions) {
    const [enrolled, checkedIn] = await Promise.all([
      studentsForCourse(cf, s.courseId),
      AttendanceRollEntry.countDocuments({ sessionId: s._id, status: { $ne: 'absent' }, ...cf }),
    ]);
    totalEnrolled += enrolled.length;
    totalPresent += checkedIn;
  }
  return res.json({
    date,
    overall_percentage: totalEnrolled ? Math.round((totalPresent / totalEnrolled) * 100) : 0,
    total_present: totalPresent,
    total_absent: Math.max(0, totalEnrolled - totalPresent),
    total_enrolled: totalEnrolled,
  });
}));

attendanceFacadeRouter.get('/reports', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const days = parseInt(req.query.days, 10) || 30;
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceStr = isoDate(since);

  const [sessions, records] = await Promise.all([
    AttendanceSession.find({ date: { $gte: sinceStr }, ...cf }).limit(500).lean(),
    AttendanceRecord.find({ date: { $gte: sinceStr }, ...cf }).limit(5000).lean(),
  ]);
  const sids = sessions.map((s) => s._id);
  const entries = sids.length ? await AttendanceRollEntry.find({ sessionId: { $in: sids }, ...cf }).limit(5000).lean() : [];

  const totalPresent = entries.filter((e) => e.status !== 'absent').length;
  const totalAbsent = entries.filter((e) => e.status === 'absent').length;
  const totalStudentPresent = records.filter((r) => r.status === 'present' || r.status === 'late').length;

  const byCourseMap = {};
  for (const s of sessions) {
    const cid = String(s.courseId);
    if (!byCourseMap[cid]) byCourseMap[cid] = { course_id: cid, sessions: 0, present: 0, absent: 0 };
    byCourseMap[cid].sessions += 1;
    const se = entries.filter((e) => String(e.sessionId) === String(s._id));
    byCourseMap[cid].present += se.filter((e) => e.status !== 'absent').length;
    byCourseMap[cid].absent += se.filter((e) => e.status === 'absent').length;
  }

  return res.json({
    period_days: days,
    total_sessions: sessions.length,
    overall: {
      present: totalPresent,
      absent: totalAbsent,
      percentage: (totalPresent + totalAbsent) > 0 ? Math.round((totalPresent / (totalPresent + totalAbsent)) * 100) : 0,
    },
    student_records: {
      total: records.length,
      present: totalStudentPresent,
      percentage: records.length ? Math.round((totalStudentPresent / records.length) * 100) : 0,
    },
    by_course: Object.values(byCourseMap),
  });
}));

attendanceFacadeRouter.get('/course-report', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const courseId = oid(req.query.courseId);
  if (!courseId) return sendErr(res, req, 'courseId is required.', 400);
  const startDate = req.query.startDate || '2000-01-01';
  const endDate = req.query.endDate || isoDate();

  const [records, course, enrollments] = await Promise.all([
    AttendanceRecord.find({ courseId: { $in: bothForms([courseId]) }, date: { $gte: startDate, $lte: endDate }, ...cf }).lean(),
    Course.findOne({ _id: courseId, ...cf }).select('name code').lean(),
    CourseEnrollment.countDocuments({ courseId: { $in: bothForms([courseId]) }, ...cf }),
  ]);
  const present = records.filter((r) => r.status === 'present').length;
  const late = records.filter((r) => r.status === 'late').length;
  const absent = records.filter((r) => r.status === 'absent').length;
  return res.json({
    course_id: String(courseId),
    course_name: course?.name || '',
    course_code: course?.code || '',
    total_students: enrollments,
    present,
    late,
    absent,
    percentage: records.length ? Math.round(((present + late) / records.length) * 100) : 0,
    period: { startDate, endDate },
  });
}));

attendanceFacadeRouter.get('/faculty/overview', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const canon = canonicalRole(req.user.role);
  const courseFilter = { ...cf };
  if (canon === 'faculty') {
    const assigns = await FacultyAssignment.find({ ...cf, facultyId: req.user._id, active: { $ne: false } }).select('courseId').lean();
    const direct = await Course.find({ ...cf, facultyId: req.user._id }).select('_id').lean();
    courseFilter._id = { $in: bothForms([...assigns.map((a) => a.courseId), ...direct.map((c) => c._id)]) };
  }
  const courses = await Course.find(courseFilter).select('name code semester').lean();
  const cIds = courses.map((c) => c._id);
  const [totalSessions, records] = await Promise.all([
    cIds.length ? AttendanceSession.countDocuments({ ...cf, courseId: { $in: bothForms(cIds) } }) : 0,
    cIds.length ? AttendanceRecord.find({ ...cf, courseId: { $in: bothForms(cIds) } }).limit(10000).lean() : [],
  ]);

  const presentTotal = records.filter((r) => r.status === 'present' || r.status === 'late').length;
  const perCourse = courses.map((c) => {
    const cr = records.filter((r) => String(r.courseId) === String(c._id));
    const cp = cr.filter((r) => r.status === 'present' || r.status === 'late').length;
    return {
      course_id: String(c._id),
      course_name: c.name,
      course_code: c.code,
      total: cr.length,
      present: cp,
      percentage: cr.length ? Math.round((cp / cr.length) * 100) : 0,
    };
  });

  return res.json({
    total_sessions: totalSessions,
    overall_percentage: records.length ? Math.round((presentTotal / records.length) * 100) : 0,
    courses: perCourse,
    shortage_threshold: SHORTAGE_THRESHOLD,
  });
}));

attendanceFacadeRouter.get('/faculty/course/:courseId', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const courseId = oid(req.params.courseId);
  if (!courseId) return sendErr(res, req, 'Course not found.', 404);
  if (!(await mayManageCourse(req, courseId))) return sendErr(res, req, 'You do not teach this course.', 403);

  const cf = collegeFilter(req);
  const [course, students, records] = await Promise.all([
    Course.findOne({ _id: courseId, ...cf }).select('name code').lean(),
    studentsForCourse(cf, courseId),
    AttendanceRecord.find({ courseId: { $in: bothForms([courseId]) }, ...cf }).lean(),
  ]);

  const byStudent = students.map((s) => {
    const sr = records.filter((r) => String(r.studentId) === String(s._id));
    const present = sr.filter((r) => r.status === 'present' || r.status === 'late').length;
    const total = sr.length;
    const percentage = total ? Math.round((present / total) * 100) : 0;
    return {
      student_id: String(s._id),
      student_code: s.studentCode || s.rollNo || '',
      name: s.name,
      present,
      total,
      percentage,
      classes_to_recover: classesToRecover(present, total),
    };
  });

  return res.json({
    course_id: String(courseId),
    course_name: course?.name || '',
    course_code: course?.code || '',
    students: byStudent,
  });
}));

attendanceFacadeRouter.patch('/records/correct', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const status = String(body.status || '').trim();
  const reason = String(body.reason || '').trim();
  const hasRecordId = Boolean(body.recordId || body.record_id);
  const dateInput = String(body.date || '');

  if (!hasRecordId && !isIsoDate(dateInput)) {
    return sendErr(res, req, 'A valid date (YYYY-MM-DD) is required.', 400);
  }
  if (!CORRECTION_STATUSES.includes(status)) {
    return sendErr(res, req, `Status must be one of: ${CORRECTION_STATUSES.join(', ')}.`, 400);
  }
  if (reason.length < 5) {
    return sendErr(res, req, 'A reason of at least 5 characters is required to correct attendance.', 400);
  }

  const record = await findAttendanceRecord(req, body);
  if (!record) return sendErr(res, req, 'No attendance record exists for that student on that date.', 404);
  if (!(await mayManageCourse(req, record.courseId))) return sendErr(res, req, 'You do not teach this course.', 403);

  const windowDays = await getCorrectionWindowDays(req);
  if (windowDays > 0) {
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - windowDays);
    if (String(record.date) < cutoff.toISOString().slice(0, 10)) {
      return sendErr(res, req, `Attendance for ${record.date} is locked. Corrections allowed only for last ${windowDays} days.`, 403);
    }
  }

  const previous = record.status;
  if (previous === status) return sendErr(res, req, `Attendance for ${record.date} is already marked ${status}.`, 400);
  if (body.expected_status && previous !== String(body.expected_status)) {
    return sendErr(res, req, 'This mark changed since you loaded it. Reload and try again.', 409);
  }

  const now = nowIso();
  const $set = {
    status,
    correctedAt: now,
    correctedBy: req.user._id,
    correctedByName: req.user.name || '',
    correctionReason: reason,
    revision: Number(record.revision || 0) + 1,
  };
  if (record.originalStatus === undefined) $set.originalStatus = previous;

  const guard = record.correctedAt ? { correctedAt: record.correctedAt } : { correctedAt: { $exists: false } };
  const upd = await AttendanceRecord.updateOne({ _id: record._id, ...guard }, { $set });
  if (!upd.modifiedCount) return sendErr(res, req, 'This mark was changed by someone else. Reload and try again.', 409);

  const audit = await AttendanceAuditLog.create({
    recordId: record._id,
    studentId: record.studentId,
    courseId: record.courseId,
    date: record.date,
    previous_status: previous,
    new_status: status,
    reason,
    actorId: req.user._id,
    actorName: req.user.name || '',
    actorRole: canonicalRole(req.user.role),
    window_days: windowDays,
    collegeId: req.collegeId || req.user.collegeId,
    createdAt: now,
  });
  await AttendanceRecord.updateOne({ _id: record._id }, { $set: { lastAuditId: audit._id } });

  return res.json({
    ok: true,
    audit_id: String(audit._id),
    record: {
      id: String(record._id),
      student_id: String(record.studentId),
      course_id: String(record.courseId),
      date: record.date,
      previous_status: previous,
      status,
      reason,
      corrected_at: now,
      corrected_by: req.user.name || '',
      original_status: $set.originalStatus ?? previous,
      revision: $set.revision,
    },
  });
}));

attendanceFacadeRouter.get('/records/audit', asyncHandler(async (req, res) => {
  const date = String((req.query && req.query.date) || '');
  if (!isIsoDate(date)) return sendErr(res, req, 'A valid date (YYYY-MM-DD) is required.', 400);

  const record = await findAttendanceRecord(req, req.query || {});
  if (!record) return sendErr(res, req, 'No attendance record exists for that student on that date.', 404);

  const canon = canonicalRole(req.user.role);
  if (['faculty', 'college_admin', 'super_admin'].includes(canon)) {
    if (!(await mayManageCourse(req, record.courseId))) return sendErr(res, req, 'You do not teach this course.', 403);
  } else if (String(record.studentId) !== String(req.user._id)) {
    return sendErr(res, req, 'You may only view your own attendance trail.', 403);
  }

  const items = await AttendanceAuditLog.find({ recordId: record._id }).sort({ createdAt: 1 }).limit(200).lean();
  return res.json({
    items: items.map((a) => ({
      id: String(a._id),
      previous_status: a.previous_status,
      new_status: a.new_status,
      reason: a.reason,
      actor_name: a.actorName || '',
      actor_role: a.actorRole || '',
      created_at: a.createdAt,
    })),
    total: items.length,
    current_status: record.status,
    original_status: record.originalStatus !== undefined ? record.originalStatus : record.status,
    corrected_at: record.correctedAt || null,
    corrected_by: record.correctedAt ? record.correctedByName || '' : null,
    correction_reason: record.correctionReason || null,
  });
}));

attendanceFacadeRouter.get('/history', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const filter = { ...cf };
  if (req.query.courseId) filter.courseId = { $in: bothForms([req.query.courseId]) };
  if (req.query.status && CORRECTION_STATUSES.includes(req.query.status)) filter.status = req.query.status;
  if (req.query.date && isIsoDate(req.query.date)) filter.date = req.query.date;
  if (req.query.studentId) filter.studentId = { $in: bothForms([req.query.studentId]) };

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize, 10) || 20));
  const [total, records] = await Promise.all([
    AttendanceRecord.countDocuments(filter),
    AttendanceRecord.find(filter).sort({ date: -1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
  ]);

  const sIds = bothForms(records.map((r) => r.studentId));
  const cIds = bothForms(records.map((r) => r.courseId));
  const [students, courses] = await Promise.all([
    sIds.length ? User.find({ _id: { $in: sIds } }).select('name studentCode rollNo').lean() : [],
    cIds.length ? Course.find({ _id: { $in: cIds } }).select('name code').lean() : [],
  ]);
  const sMap = new Map(students.map((s) => [String(s._id), s]));
  const cMap = new Map(courses.map((c) => [String(c._id), c]));

  const items = records.map((r) => {
    const stu = sMap.get(String(r.studentId));
    const crs = cMap.get(String(r.courseId));
    return {
      id: String(r._id),
      date: r.date,
      student_id: String(r.studentId),
      student_name: stu?.name || '',
      student_code: stu?.studentCode || stu?.rollNo || '',
      course_id: String(r.courseId),
      course_name: crs?.name || '',
      course_code: crs?.code || '',
      status: r.status,
      original_status: r.originalStatus ?? null,
      method: r.method || 'manual',
      corrected_by: r.correctedByName || null,
      correction_reason: r.correctionReason || null,
    };
  });
  return res.json({ items, total, page, pageSize });
}));

attendanceFacadeRouter.get('/history/export', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const filter = { ...cf };
  if (req.query.courseId) filter.courseId = { $in: bothForms([req.query.courseId]) };
  const records = await AttendanceRecord.find(filter).sort({ date: -1 }).limit(5000).lean();
  const { safeCsvRow } = require('../utils/csvSafe');
  const csv = [safeCsvRow(['Date', 'StudentId', 'CourseId', 'Status', 'Method'])];
  for (const r of records) {
    csv.push(safeCsvRow([r.date, r.studentId, r.courseId, r.status, r.method || 'manual']));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="attendance-history-${isoDate()}.csv"`);
  return res.send(csv.join('\n'));
}));

attendanceFacadeRouter.get('/heatmap', authorize('student', 'faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res, next) => {
  if (canonicalRole(req.user.role) !== 'student') return next();
  const startDate = isIsoDate(req.query.startDate)
    ? req.query.startDate
    : new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0];
  const endDate = isIsoDate(req.query.endDate) ? req.query.endDate : isoDate();
  const records = await AttendanceRecord.find({
    studentId: { $in: bothForms([req.user._id]) },
    date: { $gte: startDate, $lte: endDate },
    ...collegeFilter(req),
  }).lean();

  const grouped = {};
  for (const r of records) {
    if (!grouped[r.date]) grouped[r.date] = { present: 0, total: 0 };
    grouped[r.date].total += 1;
    if (r.status === 'present' || r.status === 'late') grouped[r.date].present += 1;
  }
  const heatmap = Object.entries(grouped).map(([date, data]) => ({
    date,
    percentage: data.total ? Math.round((data.present / data.total) * 100) : 0,
    present: data.present,
    total: data.total,
  }));
  return res.json({ heatmap, start_date: startDate, end_date: endDate });
}));

attendanceFacadeRouter.get('/trends', authorize('student'), asyncHandler(async (req, res) => {
  const records = await AttendanceRecord.find({ studentId: { $in: bothForms([req.user._id]) }, ...collegeFilter(req) }).lean();
  return res.json({ trends: [], total_records: records.length });
}));

attendanceFacadeRouter.get('/certificate', authorize('student'), asyncHandler(async (req, res) => {
  const records = await AttendanceRecord.find({ studentId: { $in: bothForms([req.user._id]) }, ...collegeFilter(req) }).lean();
  const present = records.filter((r) => r.status === 'present' || r.status === 'late').length;
  const pct = records.length ? Math.round((present / records.length) * 100) : 0;
  return res.json({
    student_name: req.user.name,
    overall_percentage: pct,
    eligible: pct >= SHORTAGE_THRESHOLD,
    total_classes: records.length,
    attended_classes: present,
    issued_at: nowIso(),
  });
}));

attendanceFacadeRouter.post('/leave-request', authorize('student', 'parent'), asyncHandler(async (req, res) => {
  const { date, reason, course_id, courseId } = req.body || {};
  if (!date || !reason) return sendErr(res, req, 'Date and reason are required.', 400);
  let studentUser = req.user;
  if (canonicalRole(req.user.role) === 'parent' && (req.body.student_id || req.body.studentId)) {
    const wid = oid(req.body.student_id || req.body.studentId);
    const ward = wid ? await User.findOne({ _id: wid, parentId: req.user._id, ...collegeFilter(req) }).lean() : null;
    if (!ward) return sendErr(res, req, 'Student not found.', 404);
    studentUser = ward;
  }
  const doc = await AttendanceLeaveRequest.create({
    collegeId: req.collegeId || req.user.collegeId,
    studentId: studentUser._id,
    studentName: studentUser.name,
    studentEmail: studentUser.email,
    submittedBy: canonicalRole(req.user.role) === 'parent' ? 'parent' : 'student',
    date: String(date),
    reason: String(reason),
    courseId: oid(course_id || courseId) || null,
    status: 'pending',
  });
  return res.json({ ok: true, id: String(doc._id), message: 'Leave request submitted successfully' });
}));

attendanceFacadeRouter.get('/leave-requests', authorize('student', 'faculty', 'college_admin', 'parent'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const canon = canonicalRole(req.user.role);
  const filter = { ...cf };
  if (canon === 'student') filter.studentId = { $in: bothForms([req.user._id]) };
  else if (canon === 'parent') filter.studentId = { $in: bothForms(req.user.children || []) };

  const { skip, limit } = paginationParams(req.query, { defaultSize: 200, maxSize: 500 });
  const [rows, total] = await Promise.all([
    AttendanceLeaveRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AttendanceLeaveRequest.countDocuments(filter),
  ]);
  const items = rows.map((r) => ({
    id: String(r._id),
    student_name: r.studentName,
    student_email: r.studentEmail,
    date: r.date,
    reason: r.reason,
    course_id: r.courseId ? String(r.courseId) : null,
    status: r.status,
    comment: r.comment,
    created_at: r.createdAt,
  }));
  return sendList(res, req, items, total, 'leaveRequests');
}));

attendanceFacadeRouter.post('/leave-request/:id/action', authorize('faculty', 'college_admin'), asyncHandler(async (req, res) => {
  const rid = oid(req.params.id);
  const { action, comment } = req.body || {};
  if (!rid || !['approved', 'rejected'].includes(action)) return sendErr(res, req, 'Invalid request or action.', 400);

  const reqDoc = await AttendanceLeaveRequest.findOneAndUpdate(
    { _id: rid, ...collegeFilter(req) },
    { $set: { status: action, comment: comment || null } },
    { new: true }
  );
  if (!reqDoc) return sendErr(res, req, 'Request not found.', 404);

  await Notification.create({
    userId: reqDoc.studentId,
    collegeId: reqDoc.collegeId,
    title: `Leave Request ${action}`,
    body: `Your leave request for ${reqDoc.date} has been ${action}.`,
    type: 'leave',
  }).catch(() => {});

  return res.json({ ok: true, message: `Leave request ${action}` });
}));

attendanceFacadeRouter.post('/batch-upload', authorize('faculty', 'college_admin'), asyncHandler(async (req, res) => {
  const { courseId, date, records = [] } = req.body || {};
  const cid = oid(courseId);
  if (!cid || !Array.isArray(records)) return sendErr(res, req, 'courseId and records array required.', 400);
  const dateStr = isIsoDate(date) ? date : isoDate();
  let updated = 0;
  for (const r of records.slice(0, 1000)) {
    const sid = oid(r.studentId || r.student_id);
    if (!sid || !CORRECTION_STATUSES.includes(r.status)) continue;
    await AttendanceRecord.findOneAndUpdate(
      { studentId: sid, courseId: cid, date: dateStr },
      { $set: { status: r.status, method: 'batch' }, $setOnInsert: { collegeId: oid(req.collegeId || req.user.collegeId) } },
      { upsert: true }
    );
    updated += 1;
  }
  return res.json({ ok: true, updated });
}));

// ── Admin Attendance & Absentees (/api/admin/attendance & /api/admin/notifications) ──
const adminAttendanceRouter = express.Router();
adminAttendanceRouter.use(protect, requireCollegeAccess);

adminAttendanceRouter.get('/live/:sid', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const sid = oid(req.params.sid);
  const session = sid ? await AttendanceSession.findOne({ _id: sid, ...cf }).lean() : null;
  if (!session) return sendErr(res, req, 'Session not found.', 404);

  const [course, entries, enrolled] = await Promise.all([
    Course.findOne({ _id: oid(session.courseId), ...cf }).select('name code').lean(),
    AttendanceRollEntry.find({ sessionId: sid, ...cf }).lean(),
    studentsForCourse(cf, session.courseId),
  ]);
  const byStudent = new Map(entries.map((e) => [String(e.studentId), e]));
  const students = enrolled.map((s) => {
    const entry = byStudent.get(String(s._id));
    return {
      student_id: String(s._id),
      student_code: s.studentCode || s.rollNo || '',
      name: s.name || '',
      student_name: s.name || '',
      email: s.email || '',
      status: entry ? entry.status : 'absent',
      method: entry?.method || null,
      check_in: entry?.checkInTime || null,
    };
  });
  const present = students.filter((s) => s.status === 'present').length;
  const late = students.filter((s) => s.status === 'late').length;
  return res.json({
    session_id: String(session._id),
    active: Boolean(session.isActive),
    schedule: { course_id: String(session.courseId), course_name: course?.name || '', course_code: course?.code || '' },
    students,
    present,
    late,
    absent: students.length - present - late,
    total_enrolled: students.length,
    percentage: students.length ? Math.round(((present + late) / students.length) * 100) : 0,
  });
}));

adminAttendanceRouter.post('/override/:sid', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  req.params.id = req.params.sid;
  return attendanceFacadeRouter.handle(Object.assign(req, { url: `/sessions/${req.params.sid}/override`, method: 'POST' }), res);
}));

async function notifyAbsenteesForScope(req) {
  const cf = collegeFilter(req);
  const courseId = oid(req.body?.course_id || req.body?.courseId);
  const baseQuery = courseId ? { courseId, ...cf } : { ...cf };
  let sessions = await AttendanceSession.find({ ...baseQuery, isActive: true }).lean();
  if (!sessions.length) {
    const latest = await AttendanceSession.findOne(baseQuery).sort({ createdAt: -1 }).lean();
    sessions = latest ? [latest] : [];
  }

  let notificationsSent = 0;
  const recipientIds = [];
  const collegeId = oid(req.collegeId || req.user?.collegeId);

  for (const session of sessions) {
    const [course, enrolled, entries] = await Promise.all([
      Course.findOne({ _id: oid(session.courseId), ...cf }).select('name').lean(),
      studentsForCourse(cf, session.courseId),
      AttendanceRollEntry.find({ sessionId: session._id, ...cf }).lean(),
    ]);
    if (!enrolled.length) continue;

    const presentSet = new Set(entries.filter((e) => e.status !== 'absent').map((e) => String(e.studentId)));
    const absentees = enrolled.filter((s) => !presentSet.has(String(s._id)));
    if (!absentees.length) continue;

    const courseName = course?.name || 'your course';
    const docs = absentees.map((s) => ({
      userId: s._id,
      collegeId: session.collegeId || collegeId,
      title: 'Attendance alert',
      body: `You were marked absent for ${courseName}. Contact your faculty if this is incorrect.`,
      type: 'attendance',
      metadata: { sessionId: String(session._id), courseId: String(session.courseId) },
    }));
    await Notification.insertMany(docs, { ordered: false }).catch(() => {});

    for (const s of absentees) {
      const sid = String(s._id);
      recipientIds.push(sid);
      if (req.io) req.io.to(`user:${sid}`).emit('notifications:update', { title: 'Attendance alert', courseName });
    }
    notificationsSent += absentees.length;
  }

  if (recipientIds.length && req.io && collegeId) {
    req.io.to(`college:${collegeId}`).emit('notifications:update', { audience: 'students', recipientIds });
  }
  return { notificationsSent, recipientIds };
}

attendanceFacadeRouter.post('/notify-absentees', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res, next) => {
  if (req.clientDialect === 'website' && canonicalRole(req.user.role) === 'college_admin' && !req.body?.courseId && !req.body?.course_id) {
    return next();
  }
  const { notificationsSent } = await notifyAbsenteesForScope(req);
  return res.json({ ok: true, notifications_sent: notificationsSent, date: isoDate() });
}));

const adminNotificationsRouter = express.Router();
adminNotificationsRouter.use(protect, requireCollegeAccess);
adminNotificationsRouter.post('/absentees', authorize('faculty', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const { notificationsSent } = await notifyAbsenteesForScope(req);
  return res.json({ ok: true, notifications_sent: notificationsSent, date: isoDate() });
}));

module.exports = { attendanceFacadeRouter, adminAttendanceRouter, adminNotificationsRouter };
