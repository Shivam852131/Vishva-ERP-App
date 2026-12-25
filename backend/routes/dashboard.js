const express = require('express');
const mongoose = require('mongoose');
const asyncHandler = require('../middleware/asyncHandler');
const { protect } = require('../middleware/auth');
const { authorize, requireCollegeAccess, collegeFilter, isSuperAdmin, canonicalRole } = require('../middleware/rbac');
const { wrap } = require('../services/cacheService');
const Attendance = require('../models/Attendance');
const Course = require('../models/Course');
const College = require('../models/College');
const Fee = require('../models/Fee');
const FeeStructure = require('../models/FeeStructure');
const { Hostel, Room, HostelApplication, HostelOutpass } = require('../models/Hostel');
const TransportRoute = require('../models/Transport');
const TransportLog = require('../models/TransportLog');
const Visitor = require('../models/Visitor');
const Grievance = require('../models/Grievance');
const { FeePayment } = require('../models/PaymentUnified');
const { GatePass } = require('../models/CampusExtension');
const Result = require('../models/Result');
const Timetable = require('../models/Timetable');
const { Assignment, Submission } = require('../models/Assignment');
const { Book, LibraryRecord } = require('../models/Library');
const FaceData = require('../models/FaceData');
const User = require('../models/User');
const { CourseEnrollment, FacultyAssignment } = require('../models/AcademicStructure');
const { Reminder } = require('../models/Announcement');
const {
  oid, bothForms, paginationParams, sendList, sendErr, normalizeDayShort, serializeAndroidUser,
} = require('../utils/androidHelpers');

async function computeStudentAttendanceStats(studentId, cf = {}) {
  const sidForms = bothForms([studentId]);
  const [webRows, mobileRows] = await Promise.all([
    Attendance.find({ ...cf, studentId: { $in: sidForms } }).select('status courseId subjectId').limit(500).lean(),
    mongoose.connection.db
      ? mongoose.connection.db.collection('attendance_records').find({ ...cf, studentId: { $in: sidForms } }).limit(500).toArray().catch(() => [])
      : [],
  ]);
  const combined = [...webRows, ...mobileRows];
  const total = combined.length;
  const present = combined.filter((r) => r.status === 'present' || r.status === 'late').length;
  const rate = total ? Math.round((present / total) * 100) : 0;
  return { rate, total, present, records: combined };
}

async function getStudentCourseIds(cf, studentId) {
  const sidForms = bothForms([studentId]);
  const enrs = await CourseEnrollment.find({ ...cf, studentId: { $in: sidForms } }).select('courseId').lean();
  return enrs.map((e) => e.courseId).filter(Boolean);
}

async function getStudentExamResults(cf, studentId) {
  const sidForms = bothForms([studentId]);
  const [webResults, mobResults] = await Promise.all([
    Result.find({ ...cf, studentId: { $in: sidForms } }).limit(200).lean(),
    mongoose.connection.db
      ? mongoose.connection.db.collection('exam_results').find({ ...cf, studentId: { $in: sidForms } }).limit(200).toArray().catch(() => [])
      : [],
  ]);
  const mappedWeb = webResults.map((r) => ({
    id: String(r._id),
    course_id: r.courseId ? String(r.courseId) : (r.subjectId ? String(r.subjectId) : null),
    marks: r.marksObtained ?? r.percentage ?? 0,
    grade: r.grade || null,
    semester: r.semester || null,
  }));
  const mappedMob = mobResults.map((r) => ({
    id: String(r._id),
    course_id: r.courseId ? String(r.courseId) : null,
    marks: r.marks ?? 0,
    grade: r.grade || null,
    semester: r.semester || null,
  }));
  return [...mappedWeb, ...mappedMob];
}

async function buildStudentDashboard(studentId, req) {
  const cf = collegeFilter(req);
  const sidForms = bothForms([studentId]);
  const enrolledIds = await getStudentCourseIds(cf, studentId);
  const courses = enrolledIds.length
    ? await Course.find({ ...cf, _id: { $in: bothForms(enrolledIds) } }).lean()
    : await Course.find(cf).limit(100).lean();

  const attendance = await computeStudentAttendanceStats(studentId, cf);
  const submitted = await Submission.find({ ...cf, studentId: { $in: sidForms } }).select('assignmentId').limit(500).lean();
  const submittedIds = submitted.map((s) => s.assignmentId);

  const assignmentFilter = { ...cf, _id: { $nin: submittedIds } };
  if (enrolledIds.length) assignmentFilter.courseId = { $in: bothForms(enrolledIds) };
  const pendingAssignments = await Assignment.find(assignmentFilter).select('_id').lean();

  const pendingFees = await Fee.find({
    ...cf,
    $or: [{ studentId: { $in: sidForms } }, { userId: { $in: sidForms } }],
    status: { $ne: 'paid' },
  }).limit(100).lean();

  const ttFilter = enrolledIds.length ? { ...cf, courseId: { $in: bothForms(enrolledIds) } } : cf;
  const upcomingClasses = await Timetable.find(ttFilter).limit(50).lean();
  const examResults = await getStudentExamResults(cf, studentId);
  const cgpa = examResults.length
    ? Number((examResults.reduce((sum, r) => sum + (Number(r.marks) || 0), 0) / examResults.length).toFixed(2))
    : null;

  const faceDoc = await FaceData.findOne({ ...cf, userId: { $in: sidForms } }).select('_id').lean()
    || (mongoose.connection.db
      ? await mongoose.connection.db.collection('face_profiles').findOne({ ...cf, userId: { $in: sidForms } }).catch(() => null)
      : null);

  return {
    attendance: attendance.rate,
    cgpa,
    face_enrolled: Boolean(faceDoc),
    pending_assignments: pendingAssignments.length,
    pending_fees: pendingFees.length,
    upcoming_classes: upcomingClasses.map((s) => ({
      id: String(s._id),
      day: normalizeDayShort(s.dayOfWeek),
      start: s.startTime,
      end: s.endTime,
      course_id: s.courseId ? String(s.courseId) : '',
      room: s.room || '',
    })),
    courses: courses.map((c) => ({
      id: String(c._id),
      code: c.code,
      name: c.name,
      credits: c.credits,
    })),
  };
}

async function buildFacultyDashboard(facultyId, req) {
  const cf = collegeFilter(req);
  const fidForms = bothForms([facultyId]);
  const assigns = await FacultyAssignment.find({ ...cf, facultyId: { $in: fidForms }, active: { $ne: false } }).select('courseId').lean();
  const directCourses = await Course.find({ ...cf, facultyId: { $in: fidForms } }).lean();
  const allCourseIds = bothForms([...assigns.map((a) => a.courseId), ...directCourses.map((c) => c._id)]);
  const courses = allCourseIds.length ? await Course.find({ ...cf, _id: { $in: allCourseIds } }).lean() : [];
  const courseIds = courses.map((c) => c._id);

  const [totalStudents, assignmentsCount] = await Promise.all([
    courseIds.length ? CourseEnrollment.countDocuments({ ...cf, courseId: { $in: bothForms(courseIds) } }) : 0,
    courseIds.length ? Assignment.countDocuments({ ...cf, courseId: { $in: bothForms(courseIds) } }) : 0,
  ]);

  return {
    courses: courses.map((c) => ({ id: String(c._id), code: c.code, name: c.name, credits: c.credits })),
    total_students: totalStudents,
    assignments: assignmentsCount,
  };
}

async function buildParentDashboard(parentUser, req) {
  const cf = collegeFilter(req);
  const childIdsFromUser = Array.isArray(parentUser.children) ? parentUser.children : [];
  const children = await User.find({
    ...cf,
    $or: [
      { parentId: { $in: bothForms([parentUser._id]) } },
      ...(childIdsFromUser.length ? [{ _id: { $in: childIdsFromUser } }] : []),
    ],
  }).populate('collegeId', 'name code').lean();

  const results = [];
  for (const child of children) {
    const cid = child._id;
    const cidForms = bothForms([cid]);
    const attendance = await computeStudentAttendanceStats(cid, cf);
    const examResults = await getStudentExamResults(cf, cid);
    const fees = await Fee.find({ ...cf, $or: [{ studentId: { $in: cidForms } }, { userId: { $in: cidForms } }] }).limit(100).lean();
    const cgpa = examResults.length
      ? Number((examResults.reduce((s, r) => s + (Number(r.marks) || 0), 0) / examResults.length).toFixed(2))
      : null;

    results.push({
      user: serializeAndroidUser(child),
      attendance: attendance.rate,
      cgpa,
      results: examResults,
      fees: fees.map((f) => ({
        id: String(f._id),
        type: f.feeType || f.type || 'Tuition',
        amount: f.amount,
        due_date: f.dueDate,
        status: f.status,
        semester: f.semester,
      })),
    });
  }
  return { children: results };
}

async function buildAdminDashboard(req) {
  const cf = collegeFilter(req);
  const [students, faculty, parents, courses, pendingFees, colleges] = await Promise.all([
    User.countDocuments({ ...cf, role: 'student' }),
    User.countDocuments({ ...cf, role: 'faculty' }),
    User.countDocuments({ ...cf, role: 'parent' }),
    Course.countDocuments(cf),
    Fee.countDocuments({ ...cf, status: { $ne: 'paid' } }),
    isSuperAdmin(req.user) ? College.countDocuments() : Promise.resolve(1),
  ]);
  return { students, faculty, parents, courses, colleges, pending_fees: pendingFees };
}

// ── Dashboard Router (/api/dashboard/*) ─────────────────────────────────────
const dashboardRouter = express.Router();
dashboardRouter.use(protect, requireCollegeAccess);

// Short TTL for dashboard data — it changes frequently but is read on every
// page load and on every socket refresh, so caching reduces DB pressure.
const DASHBOARD_TTL_SECONDS = 20;

dashboardRouter.get('/student', authorize('student'), asyncHandler(async (req, res) => {
  const key = `dashboard:student:${req.user.collegeId}:${req.user._id}`;
  const data = await wrap(key, DASHBOARD_TTL_SECONDS, () => buildStudentDashboard(req.user._id, req));
  res.json(data);
}));

dashboardRouter.get('/faculty', authorize('faculty'), asyncHandler(async (req, res) => {
  const key = `dashboard:faculty:${req.user.collegeId}:${req.user._id}`;
  const data = await wrap(key, DASHBOARD_TTL_SECONDS, () => buildFacultyDashboard(req.user._id, req));
  res.json(data);
}));

dashboardRouter.get('/parent', authorize('parent'), asyncHandler(async (req, res) => {
  const key = `dashboard:parent:${req.user.collegeId}:${req.user._id}`;
  const data = await wrap(key, DASHBOARD_TTL_SECONDS, () => buildParentDashboard(req.user, req));
  res.json(data);
}));

dashboardRouter.get('/admin', authorize('college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const key = `dashboard:admin:${req.user.collegeId || 'global'}:${req.user._id}`;
  const data = await wrap(key, DASHBOARD_TTL_SECONDS, () => buildAdminDashboard(req));
  res.json(data);
}));

dashboardRouter.get('/specialist', authorize('accountant', 'librarian', 'warden', 'transport', 'college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const callerCanon = canonicalRole(req.user.role);
  const requested = canonicalRole(req.query.role || '');
  const role = (['college_admin', 'super_admin'].includes(callerCanon) && ['accountant', 'librarian', 'warden', 'transport'].includes(requested))
    ? requested
    : callerCanon;

  if (role === 'accountant') {
    const [fees, structures, recentPayments, openFeeTickets] = await Promise.all([
      Fee.find(cf).select('amount paidAmount status feeType dueDate discountAmount').lean(),
      FeeStructure.countDocuments({ ...cf, status: 'active' }),
      FeePayment.find(cf).sort({ createdAt: -1 }).limit(8).lean(),
      Grievance.countDocuments({ ...cf, category: 'fee', status: { $in: ['open', 'in-progress', 'under-review'] } }),
    ]);
    const now = new Date();
    let invoiced = 0; let collected = 0; let pending = 0; let overdue = 0; let overdueCount = 0;
    const byType = {};
    for (const f of fees) {
      const amt = Number(f.amount || 0);
      const paid = Number(f.paidAmount || 0);
      const rem = f.status === 'waived' ? 0 : Math.max(amt - paid, 0);
      invoiced += amt;
      collected += paid;
      pending += rem;
      if (f.status === 'overdue' || (rem > 0 && f.dueDate && new Date(f.dueDate) < now)) {
        overdue += rem;
        overdueCount++;
      }
      const key = f.feeType || 'other';
      byType[key] = (byType[key] || 0) + amt;
    }
    return res.json({
      success: true,
      role,
      kpis: { invoiced, collected, pending, overdue, overdueCount, activeStructures: structures, openFeeTickets, collectionRate: invoiced ? Math.round((collected / invoiced) * 100) : 0 },
      byType,
      recentPayments,
    });
  }

  if (role === 'librarian') {
    const [books, issues, openLibTickets] = await Promise.all([
      Book.find({ ...cf, isActive: true }).select('title category totalCopies availableCopies').lean(),
      LibraryRecord.find(cf).populate('bookId', 'title').populate('userId', 'name rollNo').sort({ issuedDate: -1 }).limit(200).lean(),
      Grievance.countDocuments({ ...cf, category: 'library', status: { $in: ['open', 'in-progress', 'under-review'] } }),
    ]);
    const now = new Date();
    const totalCopies = books.reduce((s, b) => s + Number(b.totalCopies || 1), 0);
    const availableCopies = books.reduce((s, b) => s + Number(b.availableCopies || 0), 0);
    const activeLoans = issues.filter((r) => r.status === 'issued' || r.status === 'overdue').length;
    const overdueCount = issues.filter((r) => r.status === 'overdue' || (r.status === 'issued' && r.dueDate && new Date(r.dueDate) < now)).length;
    const reservations = issues.filter((r) => r.status === 'reserved').length;
    const fineCollected = issues.filter((r) => r.finePaid).reduce((s, r) => s + Number(r.fine || 0), 0);
    const finePending = issues.filter((r) => !r.finePaid && Number(r.fine || 0) > 0).reduce((s, r) => s + Number(r.fine || 0), 0);
    return res.json({
      success: true,
      role,
      kpis: { totalTitles: books.length, totalCopies, availableCopies, activeLoans, overdueCount, reservations, fineCollected, finePending, openLibTickets },
      recentIssues: issues.slice(0, 8),
    });
  }

  if (role === 'warden') {
    const [hostels, rooms, pendingApps, pendingOutpasses, pendingMobPasses, visitorsInside, openHostelTickets] = await Promise.all([
      Hostel.countDocuments({ ...cf, isActive: true }),
      Room.find(cf).select('capacity occupants status').lean(),
      HostelApplication.countDocuments({ ...cf, status: 'pending' }),
      HostelOutpass.countDocuments({ ...cf, status: 'pending' }),
      GatePass.countDocuments({ ...cf, status: 'pending' }),
      Visitor.countDocuments({ ...cf, status: 'checked-in' }),
      Grievance.countDocuments({ ...cf, category: 'hostel', status: { $in: ['open', 'in-progress', 'under-review'] } }),
    ]);
    const totalBeds = rooms.reduce((s, r) => s + Number(r.capacity || 0), 0);
    const occupiedBeds = rooms.reduce((s, r) => s + (r.occupants ? r.occupants.length : 0), 0);
    const maintenanceRooms = rooms.filter((r) => r.status === 'maintenance').length;
    return res.json({
      success: true,
      role,
      kpis: { hostels, totalRooms: rooms.length, totalBeds, occupiedBeds, vacantBeds: Math.max(0, totalBeds - occupiedBeds), maintenanceRooms, pendingApps, pendingOutpasses: pendingOutpasses + pendingMobPasses, visitorsInside, openHostelTickets },
    });
  }

  const [routes, recentLogs, openTransportTickets] = await Promise.all([
    TransportRoute.find(cf).select('routeName busNumber capacity enrolledStudents passes currentLocation isActive').lean(),
    TransportLog.find(cf).populate('routeId', 'routeName busNumber').sort({ date: -1 }).limit(8).lean(),
    Grievance.countDocuments({ ...cf, category: 'transport', status: { $in: ['open', 'in-progress', 'under-review'] } }),
  ]);
  const totalCapacity = routes.reduce((s, r) => s + Number(r.capacity || 0), 0);
  const totalCommuters = routes.reduce((s, r) => s + (r.enrolledStudents ? r.enrolledStudents.length : 0), 0);
  const activePasses = routes.reduce((s, r) => s + (r.passes || []).filter((p) => p.status === 'active').length, 0);
  const liveFleet = routes.filter((r) => r.currentLocation?.isLive).length;
  return res.json({
    success: true,
    role: 'transport',
    kpis: { totalRoutes: routes.length, activeRoutes: routes.filter((r) => r.isActive).length, totalCapacity, totalCommuters, activePasses, liveFleet, openTransportTickets },
    recentLogs,
  });
}));

// ── Analytics Router (/api/analytics/*) ─────────────────────────────────────
const analyticsRouter = express.Router();
analyticsRouter.use(protect, requireCollegeAccess);

analyticsRouter.get('/student', authorize('student'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const sidForms = bothForms([req.user._id]);
  const attendance = await computeStudentAttendanceStats(req.user._id, cf);
  const enrolledIds = await getStudentCourseIds(cf, req.user._id);
  const courses = enrolledIds.length ? await Course.find({ ...cf, _id: { $in: bothForms(enrolledIds) } }).lean() : [];
  const courseMap = new Map(courses.map((c) => [String(c._id), c]));

  const attendanceByCourse = [];
  for (const cid of enrolledIds) {
    const cidStr = String(cid);
    const matching = attendance.records.filter((r) => String(r.courseId || r.subjectId || '') === cidStr);
    const total = matching.length;
    const present = matching.filter((r) => r.status === 'present' || r.status === 'late').length;
    const c = courseMap.get(cidStr);
    attendanceByCourse.push({
      course_id: cidStr,
      course_name: c?.name || null,
      course_code: c?.code || null,
      percentage: total ? Math.round((present / total) * 100) : 0,
    });
  }

  const results = await getStudentExamResults(cf, req.user._id);
  const avgMarks = results.length
    ? Math.round(results.reduce((s, r) => s + (Number(r.marks) || 0), 0) / results.length)
    : 0;

  const bookIssues = await LibraryRecord.find({ ...cf, userId: { $in: sidForms } }).limit(100).lean();
  const overdueBooks = bookIssues.filter((b) => !b.returnDate && b.dueDate && new Date(b.dueDate) < new Date()).length;

  res.json({
    attendance: attendance.rate,
    avg_marks: avgMarks,
    books_issued: bookIssues.length,
    overdue_books: overdueBooks,
    attendance_by_course: attendanceByCourse,
  });
}));

analyticsRouter.get('/faculty', authorize('faculty'), asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const fidForms = bothForms([req.user._id]);
  const assigns = await FacultyAssignment.find({ ...cf, facultyId: { $in: fidForms }, active: { $ne: false } }).select('courseId').lean();
  const direct = await Course.find({ ...cf, facultyId: { $in: fidForms } }).lean();
  const cIds = bothForms([...assigns.map((a) => a.courseId), ...direct.map((c) => c._id)]);
  const courses = cIds.length ? await Course.find({ ...cf, _id: { $in: cIds } }).lean() : [];
  const objIds = courses.map((c) => c._id);

  const assignmentDocs = objIds.length ? await Assignment.find({ ...cf, courseId: { $in: objIds } }).select('_id').lean() : [];
  const [totalStudents, totalSubmissions] = await Promise.all([
    objIds.length ? CourseEnrollment.countDocuments({ ...cf, courseId: { $in: bothForms(objIds) } }) : 0,
    assignmentDocs.length ? Submission.countDocuments({ ...cf, assignmentId: { $in: assignmentDocs.map((a) => a._id) } }) : 0,
  ]);

  res.json({
    total_courses: courses.length,
    total_students: totalStudents,
    total_assignments: assignmentDocs.length,
    total_submissions: totalSubmissions,
    courses: courses.map((c) => ({ id: String(c._id), code: c.code, name: c.name })),
  });
}));

analyticsRouter.get('/admin', authorize('college_admin', 'super_admin'), asyncHandler(async (req, res) => {
  const base = await buildAdminDashboard(req);
  const cf = collegeFilter(req);
  const [webAll, webPresent, mobAll, mobPresent, totalBooks, totalBookIssues, deptAgg] = await Promise.all([
    Attendance.countDocuments(cf),
    Attendance.countDocuments({ ...cf, status: 'present' }),
    mongoose.connection.db ? mongoose.connection.db.collection('attendance_records').countDocuments(cf).catch(() => 0) : 0,
    mongoose.connection.db ? mongoose.connection.db.collection('attendance_records').countDocuments({ ...cf, status: 'present' }).catch(() => 0) : 0,
    Book.countDocuments(cf),
    LibraryRecord.countDocuments(cf),
    Course.aggregate([{ $match: cf }, { $group: { _id: '$department', count: { $sum: 1 } } }]),
  ]);

  const allRecords = webAll + mobAll;
  const presentRecords = webPresent + mobPresent;
  res.json({
    ...base,
    attendance_rate: allRecords ? Math.round((presentRecords / allRecords) * 100) : 0,
    student_faculty_ratio: base.faculty ? Number((base.students / base.faculty).toFixed(1)) : 0,
    total_books: totalBooks,
    total_book_issues: totalBookIssues,
    department_breakdown: deptAgg.map((d) => ({ department: d._id, count: d.count })),
  });
}));

// ── Reminders Router (/api/reminders) ────────────────────────────────────────
const remindersRouter = express.Router();
remindersRouter.use(protect, requireCollegeAccess);

remindersRouter.get('/', asyncHandler(async (req, res) => {
  const cf = collegeFilter(req);
  const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
  const filter = { ...cf, userId: req.user._id };
  const [reminders, total] = await Promise.all([
    Reminder.find(filter).sort({ priority: 1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    Reminder.countDocuments(filter),
  ]);
  return sendList(res, req, reminders, total, 'reminders');
}));

remindersRouter.post('/', asyncHandler(async (req, res) => {
  const { title, description, dueDate, priority, type } = req.body || {};
  if (!title) return sendErr(res, req, 'Reminder title is required.', 400);
  const doc = await Reminder.create({
    collegeId: req.collegeId || req.user.collegeId,
    userId: req.user._id,
    title: String(title).trim(),
    description: description || '',
    dueDate: dueDate ? new Date(dueDate) : undefined,
    priority: priority !== undefined ? Number(priority) : 2,
    type: type || 'general',
  });
  return res.status(201).json(req.clientDialect === 'android' ? doc : { success: true, reminder: doc });
}));

module.exports = { dashboardRouter, analyticsRouter, remindersRouter };
