const express = require('express');
const { getDB, oid } = require('../db');
const { authUser, requireRole, collegeFilter, requireCollegeAccess } = require('../auth');
const { sendError, paginationParams, sendPaginated, nowIso, cacheInvalidate } = require('../utils');

const router = express.Router();

// PERF-004 (Phase 5.4): subjects live in the `courses` collection, so every
// /courses write here must also drop the cached GET /academic/subjects
// lists (key prefix emitted by academic-structure.js: `academic-ref:subjects:`).
function invalidateSubjectsRefCache() {
  cacheInvalidate('academic-ref:subjects:');
}

function serializeCourse(course, facultyMap) {
  const faculty = facultyMap && course.facultyId ? facultyMap.get(String(course.facultyId)) : null;
  return {
    id: String(course._id),
    code: course.code,
    name: course.name,
    department: course.department || undefined,
    credits: course.credits,
    faculty_id: course.facultyId ? String(course.facultyId) : undefined,
    faculty_name: faculty ? faculty.name : undefined,
    semester: course.semester || undefined,
    college: course.college || undefined,
  };
}

function normalizeDay(d) {
  if (!d) return 'Mon';
  const str = String(d).trim().toLowerCase();
  if (str.startsWith('mon')) return 'Mon';
  if (str.startsWith('tue')) return 'Tue';
  if (str.startsWith('wed')) return 'Wed';
  if (str.startsWith('thu')) return 'Thu';
  if (str.startsWith('fri')) return 'Fri';
  if (str.startsWith('sat')) return 'Sat';
  if (str.startsWith('sun')) return 'Sun';
  return String(d).substring(0, 3);
}

function serializeTimetableSlot(slot, courseMap, facultyMap) {
  const course = courseMap ? courseMap.get(String(slot.courseId)) : null;
  const faculty = facultyMap && slot.facultyId ? facultyMap.get(String(slot.facultyId)) : null;
  return {
    id: String(slot._id),
    day: normalizeDay(slot.dayOfWeek),
    start: slot.startTime,
    end: slot.endTime,
    course_id: String(slot.courseId),
    course_name: course ? course.name : (slot.courseName || 'Class Session'),
    course_code: course ? course.code : (slot.courseCode || 'GEN101'),
    faculty_name: faculty ? faculty.name : (slot.facultyName || 'Faculty Member'),
    room: slot.room || 'Classroom',
  };
}

function serializeAssignment(assignment, courseMap, submission) {
  const course = courseMap ? courseMap.get(String(assignment.courseId)) : null;
  return {
    id: String(assignment._id),
    course_id: String(assignment.courseId),
    course_name: course ? course.name : undefined,
    title: assignment.title,
    description: assignment.description,
    due_date: assignment.dueDate,
    max_marks: assignment.maxMarks,
    created_at: assignment.createdAt,
    submitted: !!submission,
    submission: submission
      ? {
          id: String(submission._id),
          assignment_id: String(submission.assignmentId),
          student_id: String(submission.studentId),
          content: submission.content,
          submitted_at: submission.submittedAt,
        }
      : null,
  };
}

function serializeNote(note, courseMap) {
  const course = courseMap ? courseMap.get(String(note.courseId)) : null;
  return {
    id: String(note._id),
    course_id: note.courseId ? String(note.courseId) : undefined,
    course_name: course ? course.name : undefined,
    title: note.title,
    content: note.content,
    created_by: note.createdById ? String(note.createdById) : undefined,
    created_at: note.createdAt,
  };
}

async function getCourseMap(db, courseIds, req) {
  if (!courseIds.length) return new Map();
  const oids = courseIds.map(id => oid(id)).filter(Boolean);
  const rawIds = courseIds.filter(id => typeof id === 'string');
  const conditions = [];
  if (oids.length) conditions.push({ _id: { $in: oids } });
  if (rawIds.length) conditions.push({ _id: { $in: rawIds } });
  const query = conditions.length === 1 ? conditions[0] : { $or: conditions };
  const collegeQ = req ? collegeFilter(req) : {};
  const courses = await db.collection('courses').find({ ...query, ...collegeQ }).toArray();
  const map = new Map();
  for (const c of courses) map.set(String(c._id), c);
  return map;
}

async function getUserCourseIds(db, userId, role, req) {
  const uid = oid(userId);
  const collegeQ = req ? collegeFilter(req) : {};

  let collection = null;
  let userClause = null;
  if (role === 'student') {
    collection = 'course_enrollments';
    userClause = uid ? { $or: [{ studentId: uid }, { studentId: userId }] } : { studentId: userId };
  } else if (role === 'faculty') {
    collection = 'courses';
    userClause = uid ? { $or: [{ facultyId: uid }, { facultyId: userId }] } : { facultyId: userId };
  } else {
    return null;
  }

  // The identity clause and the tenant clause both want `$or`; nesting them
  // under `$and` stops one from silently replacing the other (which previously
  // made every student of the college resolve to every enrolled course).
  const andClauses = [userClause];
  if (collegeQ.$or) andClauses.push({ $or: collegeQ.$or });
  else if (Object.keys(collegeQ).length) andClauses.push(collegeQ);

  const docs = await db.collection(collection).find({ $and: andClauses }).toArray();
  return role === 'student' ? docs.map(e => e.courseId) : docs.map(c => c._id);
}

router.get('/courses', async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    let filter = {};

    const deptFilter = req.query.department;
    if (deptFilter) filter.department = deptFilter;

    if (user.role === 'student' || user.role === 'faculty') {
      // Scoped roles only ever see their own subjects: enrolled for students,
      // owned/assigned for faculty. With no linkage the result must be empty
      // rather than falling back to the whole college's catalogue.
      const courseIds = await getUserCourseIds(db, String(user._id), user.role, req);
      const oids = courseIds.map(id => oid(id)).filter(Boolean);
      filter._id = { $in: oids.length ? oids : courseIds.length ? courseIds : [] };
    }

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [courses, total] = await Promise.all([
      db.collection('courses').find({ ...filter, ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
      db.collection('courses').countDocuments({ ...filter, ...collegeFilter(req) }),
    ]);
    const facultyIds = [...new Set(courses.map(c => c.facultyId).filter(Boolean))];
    const facultyMap = new Map();
    if (facultyIds.length) {
      const facultyUsers = await db.collection('users').find({ _id: { $in: facultyIds }, ...collegeFilter(req) }).toArray();
      for (const u of facultyUsers) facultyMap.set(String(u._id), u);
    }
    sendPaginated(res, courses.map(c => serializeCourse(c, facultyMap)), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

// Subjects are managed by college administrators (RBAC 1.3/1.4): faculty are
// assigned to subjects via /academic/assignments, they do not create them.
router.post(['/courses', '/admin/courses'], requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const { code, name, department, credits, semester, college } = req.body;
    if (!code || !name) return sendError(res, 'code and name are required.');

    const doc = {
      code,
      name,
      department: department || '',
      credits: Number(credits || 3),
      semester: semester || null,
      college: college || '',
      facultyId: req.body.faculty_id ? oid(req.body.faculty_id) : null,
      createdAt: nowIso(),
      collegeId: oid(req.userCollegeId),
    };

    const result = await db.collection('courses').insertOne(doc);
    doc._id = result.insertedId;
    invalidateSubjectsRefCache();
    const facultyMap = new Map();
    if (doc.facultyId) {
      const facultyUser = await db.collection('users').findOne({ _id: doc.facultyId, ...collegeFilter(req) });
      if (facultyUser) facultyMap.set(String(doc.facultyId), facultyUser);
    }
    res.json(serializeCourse(doc, facultyMap));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.put(['/courses/:id', '/admin/courses/:id'], requireRole('college_admin', 'super_admin', 'faculty'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid course id.', 404);

    const existing = await db.collection('courses').findOne({ _id, ...collegeFilter(req) });
    if (!existing) return sendError(res, 'Course not found.', 404);

    // Faculty may only edit subjects they own or are assigned to teach, and may
    // never move a subject onto another faculty member — reassignment is an
    // administrative action through /academic/assignments (RBAC 1.4).
    if (req.user.role === 'faculty') {
      const allowed = (await getUserCourseIds(db, String(req.user._id), 'faculty', req)).map(id => String(id));
      if (!allowed.includes(String(existing._id))) {
        return sendError(res, 'You can only edit subjects you are assigned to.', 403);
      }
      if (req.body.faculty_id && req.body.faculty_id !== String(existing.facultyId || '')) {
        return sendError(res, 'Only a college administrator can reassign this subject.', 403);
      }
    }

    const update = {};
    if (req.body.code) update.code = req.body.code;
    if (req.body.name) update.name = req.body.name;
    if (req.body.department) update.department = req.body.department;
    if (req.body.credits) update.credits = Number(req.body.credits);
    if (req.body.semester) update.semester = req.body.semester;
    if (req.body.faculty_id) update.facultyId = oid(req.body.faculty_id);

    await db.collection('courses').updateOne({ _id }, { $set: update });
    invalidateSubjectsRefCache();
    const updated = await db.collection('courses').findOne({ _id, ...collegeFilter(req) });
    const facultyMap = new Map();
    if (updated.facultyId) {
      const facultyUser = await db.collection('users').findOne({ _id: updated.facultyId, ...collegeFilter(req) });
      if (facultyUser) facultyMap.set(String(updated.facultyId), facultyUser);
    }
    res.json(serializeCourse(updated, facultyMap));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.delete(['/courses/:id', '/admin/courses/:id'], requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid course id.', 404);

    const existing = await db.collection('courses').findOne({ _id, ...collegeFilter(req) });
    if (!existing) return sendError(res, 'Course not found.', 404);

    // A subject that has history is never destroyed: when attendance, exams,
    // enrollments, assignments or the timetable reference it, it is deactivated
    // instead so every historical record still resolves its subject (spec 1.3).
    const refs = await Promise.all([
      db.collection('attendance_records').countDocuments({ courseId: { $in: [_id, String(_id)] } }),
      db.collection('attendance_sessions').countDocuments({ courseId: { $in: [_id, String(_id)] } }),
      db.collection('exam_results').countDocuments({ courseId: { $in: [_id, String(_id)] } }),
      db.collection('course_enrollments').countDocuments({ courseId: { $in: [_id, String(_id)] } }),
      db.collection('timetable_slots').countDocuments({ courseId: { $in: [_id, String(_id)] } }),
      db.collection('faculty_assignments').countDocuments({ courseId: { $in: [_id, String(_id)] } }),
    ]);
    if (refs.some(n => n > 0)) {
      await db.collection('courses').updateOne({ _id }, { $set: { active: false } });
      invalidateSubjectsRefCache();
      return res.json({ ok: true, deactivated: true });
    }

    const result = await db.collection('courses').deleteOne({ _id, ...collegeFilter(req) });
    if (!result.deletedCount) return sendError(res, 'Course not found.', 404);
    invalidateSubjectsRefCache();
    res.json({ ok: true });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/timetable', async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    let filter = {};

    if (user.role === 'student' || user.role === 'faculty') {
      const courseIds = await getUserCourseIds(db, String(user._id), user.role, req);
      if (!courseIds || !courseIds.length) {
        // No linked subjects means no visible timetable. Never fall back to the
        // whole college's slots — that would expose other classes' schedules.
        res.set('X-Total-Count', '0');
        return res.json([]);
      }
      filter.courseId = { $in: courseIds };
    }

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const slotFilter = { ...filter, ...collegeFilter(req) };
    const [slots, total] = await Promise.all([
      db.collection('timetable_slots').find(slotFilter).skip(skip).limit(limit).toArray(),
      db.collection('timetable_slots').countDocuments(slotFilter),
    ]);

    const courseIds = [...new Set(slots.map(s => s.courseId))];
    const courseMap = await getCourseMap(db, courseIds, req);
    const facultyIds = [...new Set(slots.map(s => s.facultyId).filter(Boolean))];
    const facultyMap = new Map();
    if (facultyIds.length) {
      const facultyUsers = await db.collection('users').find({ _id: { $in: facultyIds }, ...collegeFilter(req) }).toArray();
      for (const u of facultyUsers) facultyMap.set(String(u._id), u);
    }
    sendPaginated(res, slots.map(s => serializeTimetableSlot(s, courseMap, facultyMap)), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.post('/timetable', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const { courseId, dayOfWeek, startTime, endTime, room, facultyId } = req.body;
    if (!courseId) return sendError(res, 'courseId is required.');

    const course = await db.collection('courses').findOne({ _id: oid(courseId), ...collegeFilter(req) });
    if (!course) return sendError(res, 'Course not found.', 404);

    const doc = {
      courseId: oid(courseId),
      dayOfWeek: dayOfWeek || 'Mon',
      startTime: startTime || '09:00',
      endTime: endTime || '10:00',
      room: room || 'TBD',
      facultyId: facultyId ? oid(facultyId) : course.facultyId || null,
      collegeId: oid(req.userCollegeId),
    };

    const result = await db.collection('timetable_slots').insertOne(doc);
    doc._id = result.insertedId;
    const courseMap = await getCourseMap(db, [doc.courseId], req);
    const facultyMap = new Map();
    if (doc.facultyId) {
      const facultyUser = await db.collection('users').findOne({ _id: doc.facultyId, ...collegeFilter(req) });
      if (facultyUser) facultyMap.set(String(doc.facultyId), facultyUser);
    }
    res.json(serializeTimetableSlot(doc, courseMap, facultyMap));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.put('/timetable/:id', requireRole('college_admin', 'super_admin', 'faculty'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid slot id.', 404);

    const existing = await db.collection('timetable_slots').findOne({ _id, ...collegeFilter(req) });
    if (!existing) return sendError(res, 'Slot not found.', 404);

    const { courseId, dayOfWeek, startTime, endTime, room } = req.body;
    const update = {};
    if (courseId) {
      const course = await db.collection('courses').findOne({ _id: oid(courseId), ...collegeFilter(req) });
      if (!course) return sendError(res, 'Course not found.', 404);
      update.courseId = oid(courseId);
    }
    if (dayOfWeek) update.dayOfWeek = dayOfWeek;
    if (startTime) update.startTime = startTime;
    if (endTime) update.endTime = endTime;
    if (room !== undefined) update.room = room;

    await db.collection('timetable_slots').updateOne({ _id }, { $set: update });
    const updated = await db.collection('timetable_slots').findOne({ _id, ...collegeFilter(req) });
    const courseMap = await getCourseMap(db, [updated.courseId], req);
    const facultyMap = new Map();
    if (updated.facultyId) {
      const facultyUser = await db.collection('users').findOne({ _id: updated.facultyId, ...collegeFilter(req) });
      if (facultyUser) facultyMap.set(String(updated.facultyId), facultyUser);
    }
    res.json(serializeTimetableSlot(updated, courseMap, facultyMap));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.delete('/timetable/:id', requireRole('college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid slot id.', 404);

    const result = await db.collection('timetable_slots').deleteOne({ _id, ...collegeFilter(req) });
    if (!result.deletedCount) return sendError(res, 'Slot not found.', 404);
    res.json({ ok: true });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/assignments', async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    let filter = {};

    if (user.role === 'student') {
      const courseIds = await getUserCourseIds(db, String(user._id), 'student', req);
      if (courseIds.length) {
        filter.courseId = { $in: courseIds };
      }
    } else if (user.role === 'faculty') {
      const courseIds = await getUserCourseIds(db, String(user._id), 'faculty', req);
      if (courseIds.length) {
        filter.courseId = { $in: courseIds };
      }
    }

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [assignments, total] = await Promise.all([
      db.collection('assignments').find({ ...filter, ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
      db.collection('assignments').countDocuments({ ...filter, ...collegeFilter(req) }),
    ]);
    const courseIds = [...new Set(assignments.map(a => a.courseId))];
    const courseMap = await getCourseMap(db, courseIds, req);

    let submissions = [];
    if (user.role === 'student') {
      submissions = await db.collection('submissions')
        .find({ studentId: oid(String(user._id)), ...collegeFilter(req) })
        .toArray();
    }

    const submissionMap = new Map();
    for (const s of submissions) {
      const key = String(s.assignmentId);
      if (!submissionMap.has(key)) submissionMap.set(key, s);
    }

    sendPaginated(res, assignments.map(a =>
        serializeAssignment(a, courseMap, submissionMap.get(String(a._id)) || null)
      ), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.post('/assignments', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    const { courseId, title, description, dueDate, maxMarks } = req.body;
    if (!courseId || !title) return sendError(res, 'courseId and title are required.');

    const course = await db.collection('courses').findOne({ _id: oid(courseId), ...collegeFilter(req) });
    if (!course) return sendError(res, 'Course not found.', 404);

    const doc = {
      courseId: oid(courseId),
      title,
      description: description || '',
      dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString(),
      maxMarks: Number(maxMarks || 20),
      createdById: oid(String(user._id)),
      createdAt: nowIso(),
      collegeId: oid(req.userCollegeId),
    };

    const result = await db.collection('assignments').insertOne(doc);
    doc._id = result.insertedId;
    const courseMap = await getCourseMap(db, [doc.courseId], req);
    res.json(serializeAssignment(doc, courseMap, null));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.put('/assignments/:id', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid assignment id.', 404);

    const existing = await db.collection('assignments').findOne({ _id, ...collegeFilter(req) });
    if (!existing) return sendError(res, 'Assignment not found.', 404);

    const update = {};
    if (req.body.title) update.title = req.body.title;
    if (req.body.description !== undefined) update.description = req.body.description;
    if (req.body.dueDate) update.dueDate = req.body.dueDate;
    if (req.body.maxMarks) update.maxMarks = Number(req.body.maxMarks);
    if (req.body.courseId) update.courseId = oid(req.body.courseId);

    await db.collection('assignments').updateOne({ _id }, { $set: update });
    const updated = await db.collection('assignments').findOne({ _id, ...collegeFilter(req) });
    const courseMap = await getCourseMap(db, [updated.courseId], req);
    res.json(serializeAssignment(updated, courseMap, null));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.delete('/assignments/:id', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid assignment id.', 404);

    const result = await db.collection('assignments').deleteOne({ _id, ...collegeFilter(req) });
    if (!result.deletedCount) return sendError(res, 'Assignment not found.', 404);
    res.json({ ok: true });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.post('/assignments/:id/submit', requireRole('student'), async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    const aid = oid(req.params.id);
    if (!aid) return sendError(res, 'Invalid assignment id.', 404);

    const assignment = await db.collection('assignments').findOne({ _id: aid, ...collegeFilter(req) });
    if (!assignment) return sendError(res, 'Assignment not found.', 404);

    const sid = oid(String(user._id));
    const existing = await db.collection('submissions').findOne({
      assignmentId: aid,
      studentId: sid,
      ...collegeFilter(req),
    });

    const now = nowIso();
    if (existing) {
      await db.collection('submissions').updateOne(
        { _id: existing._id },
        { $set: { content: req.body.content || '', submittedAt: now } }
      );
      const updated = await db.collection('submissions').findOne({ _id: existing._id, ...collegeFilter(req) });
      res.json({ ok: true, submission: updated });
    } else {
      const doc = {
        assignmentId: aid,
        studentId: sid,
        content: req.body.content || '',
        submittedAt: now,
        marks: null,
        feedback: null,
        collegeId: oid(req.userCollegeId),
      };
      const result = await db.collection('submissions').insertOne(doc);
      doc._id = result.insertedId;
      res.json({ ok: true, submission: doc });
    }
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/assignments/:id/submissions', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const aid = oid(req.params.id);
    if (!aid) return sendError(res, 'Invalid assignment id.', 404);

    const assignment = await db.collection('assignments').findOne({ _id: aid, ...collegeFilter(req) });
    if (!assignment) return sendError(res, 'Assignment not found.', 404);

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [submissions, total] = await Promise.all([
      db.collection('submissions').find({ assignmentId: aid, ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
      db.collection('submissions').countDocuments({ assignmentId: aid, ...collegeFilter(req) }),
    ]);

    const studentIds = [...new Set(submissions.map(s => s.studentId))];
    const students = studentIds.length
      ? await db.collection('users').find({ _id: { $in: studentIds }, ...collegeFilter(req) }).toArray()
      : [];
    const studentMap = new Map();
    for (const s of students) studentMap.set(String(s._id), s);

    sendPaginated(res, submissions.map(sub => ({
        id: String(sub._id),
        assignment_id: String(sub.assignmentId),
        student_id: String(sub.studentId),
        student_name: studentMap.get(String(sub.studentId))?.name || '',
        content: sub.content,
        submitted_at: sub.submittedAt,
        marks: sub.marks,
        feedback: sub.feedback,
      })), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.put('/submissions/:id/grade', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid submission id.', 404);

    const existing = await db.collection('submissions').findOne({ _id, ...collegeFilter(req) });
    if (!existing) return sendError(res, 'Submission not found.', 404);

    const update = {};
    if (req.body.marks !== undefined) update.marks = Number(req.body.marks);
    if (req.body.feedback !== undefined) update.feedback = req.body.feedback;

    await db.collection('submissions').updateOne({ _id }, { $set: update });
    const updated = await db.collection('submissions').findOne({ _id, ...collegeFilter(req) });
    res.json({ ok: true, submission: updated });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/notes', async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    let filter = {};

    if (user.role === 'student' || user.role === 'faculty') {
      const courseIds = await getUserCourseIds(db, String(user._id), user.role, req);
      if (courseIds.length) {
        filter.courseId = { $in: courseIds };
      }
    }

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [notes, total] = await Promise.all([
      db.collection('notes').find({ ...filter, ...collegeFilter(req) }).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('notes').countDocuments({ ...filter, ...collegeFilter(req) }),
    ]);
    const courseIds = [...new Set(notes.map(n => n.courseId).filter(Boolean))];
    const courseMap = await getCourseMap(db, courseIds, req);
    sendPaginated(res, notes.map(n => serializeNote(n, courseMap)), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.post('/notes', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    const { courseId, title, content } = req.body;

    const doc = {
      courseId: courseId ? oid(courseId) : null,
      title: title || 'Untitled',
      content: content || '',
      createdById: oid(String(user._id)),
      createdAt: nowIso(),
      collegeId: oid(req.userCollegeId),
    };

    const result = await db.collection('notes').insertOne(doc);
    doc._id = result.insertedId;
    const courseMap = doc.courseId ? await getCourseMap(db, [doc.courseId], req) : new Map();
    res.json(serializeNote(doc, courseMap));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.put('/notes/:id', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid note id.', 404);

    const existing = await db.collection('notes').findOne({ _id, ...collegeFilter(req) });
    if (!existing) return sendError(res, 'Note not found.', 404);

    const update = {};
    if (req.body.title) update.title = req.body.title;
    if (req.body.content !== undefined) update.content = req.body.content;
    if (req.body.courseId) update.courseId = oid(req.body.courseId);

    await db.collection('notes').updateOne({ _id }, { $set: update });
    const updated = await db.collection('notes').findOne({ _id, ...collegeFilter(req) });
    const courseMap = updated.courseId ? await getCourseMap(db, [updated.courseId], req) : new Map();
    res.json(serializeNote(updated, courseMap));
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.delete('/notes/:id', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid note id.', 404);

    const result = await db.collection('notes').deleteOne({ _id, ...collegeFilter(req) });
    if (!result.deletedCount) return sendError(res, 'Note not found.', 404);
    res.json({ ok: true });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/exams', async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    let filter = {};

    if (user.role === 'student' || user.role === 'faculty') {
      const courseIds = await getUserCourseIds(db, String(user._id), user.role, req);
      if (courseIds.length) {
        filter.courseId = { $in: courseIds };
      }
    }

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [exams, total] = await Promise.all([
      db.collection('exams').find({ ...filter, ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
      db.collection('exams').countDocuments({ ...filter, ...collegeFilter(req) }),
    ]);
    const courseIds = [...new Set(exams.map(e => e.courseId))];
    const courseMap = await getCourseMap(db, courseIds, req);

    sendPaginated(res, exams.map(exam => {
        const course = courseMap.get(String(exam.courseId));
        return {
          id: String(exam._id),
          course_id: String(exam.courseId),
          course_name: course ? course.name : undefined,
          course_code: course ? course.code : undefined,
          title: exam.title,
          type: exam.type,
          date: exam.date,
          duration: exam.duration,
          total_marks: exam.totalMarks,
        };
      }), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.put('/exams/:id', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid exam id.', 404);

    const existing = await db.collection('exams').findOne({ _id, ...collegeFilter(req) });
    if (!existing) return sendError(res, 'Exam not found.', 404);

    const update = {};
    if (req.body.title) update.title = req.body.title;
    if (req.body.type) update.type = req.body.type;
    if (req.body.date) update.date = req.body.date;
    if (req.body.duration) update.duration = req.body.duration;
    if (req.body.totalMarks) update.totalMarks = Number(req.body.totalMarks);
    if (req.body.courseId) update.courseId = oid(req.body.courseId);

    await db.collection('exams').updateOne({ _id }, { $set: update });
    const updated = await db.collection('exams').findOne({ _id, ...collegeFilter(req) });
    const courseMap = updated.courseId ? await getCourseMap(db, [updated.courseId], req) : new Map();
    const course = courseMap.get(String(updated.courseId));
    res.json({
      id: String(updated._id),
      course_id: String(updated.courseId),
      course_name: course ? course.name : undefined,
      course_code: course ? course.code : undefined,
      title: updated.title,
      type: updated.type,
      date: updated.date,
      duration: updated.duration,
      total_marks: updated.totalMarks,
    });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.delete('/exams/:id', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid exam id.', 404);

    const result = await db.collection('exams').deleteOne({ _id, ...collegeFilter(req) });
    if (!result.deletedCount) return sendError(res, 'Exam not found.', 404);
    res.json({ ok: true });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/exams/:id/hall-ticket', requireRole('student'), async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    const eid = oid(req.params.id);
    if (!eid) return sendError(res, 'Invalid exam id.', 404);

    const exam = await db.collection('exams').findOne({ _id: eid, ...collegeFilter(req) });
    if (!exam) return sendError(res, 'Exam not found.', 404);

    const course = await db.collection('courses').findOne({ _id: exam.courseId, ...collegeFilter(req) });

    res.json({
      student_name: user.name,
      student_code: user.studentCode,
      exam_id: String(exam._id),
      exam_title: exam.title,
      course_name: course ? course.name : '',
      course_code: course ? course.code : '',
      date: exam.date,
      duration: exam.duration,
      total_marks: exam.totalMarks,
    });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.post('/exams/generate', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    const { courseId, title, type, questionCount, totalMarks } = req.body;

    const examDoc = {
      courseId: courseId ? oid(courseId) : null,
      title: title || 'Generated Exam',
      type: type || 'practice',
      date: nowIso(),
      duration: req.body.duration || '60 minutes',
      totalMarks: Number(totalMarks || 50),
      collegeId: oid(req.userCollegeId),
    };

    const examResult = await db.collection('exams').insertOne(examDoc);
    examDoc._id = examResult.insertedId;

    const generatedDoc = {
      examId: examDoc._id,
      courseId: examDoc.courseId,
      title: examDoc.title,
      type: examDoc.type,
      questionCount: Number(questionCount || 20),
      totalMarks: examDoc.totalMarks,
      createdById: oid(String(user._id)),
      createdAt: nowIso(),
      collegeId: oid(req.userCollegeId),
    };

    const genResult = await db.collection('generated_exams').insertOne(generatedDoc);
    generatedDoc._id = genResult.insertedId;

    res.json({
      id: String(generatedDoc._id),
      exam_id: String(examDoc._id),
      title: generatedDoc.title,
      type: generatedDoc.type,
      question_count: generatedDoc.questionCount,
      total_marks: generatedDoc.totalMarks,
      created_at: generatedDoc.createdAt,
    });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/generated-exams', async (req, res) => {
  try {
    const db = getDB();
    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [generated, total] = await Promise.all([
      db.collection('generated_exams').find({ ...collegeFilter(req) }).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('generated_exams').countDocuments({ ...collegeFilter(req) }),
    ]);

    const creatorIds = [...new Set(generated.map(g => g.createdById).filter(Boolean))];
    const creators = creatorIds.length
      ? await db.collection('users').find({ _id: { $in: creatorIds }, ...collegeFilter(req) }).toArray()
      : [];
    const creatorMap = new Map();
    for (const c of creators) creatorMap.set(String(c._id), c);

    sendPaginated(res, generated.map(g => ({
        id: String(g._id),
        title: g.title,
        type: g.type,
        question_count: g.questionCount,
        total_marks: g.totalMarks,
        created_at: g.createdAt,
        created_by_name: creatorMap.get(String(g.createdById))?.name || '',
      })), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/question-bank/subjects', async (req, res) => {
  try {
    const db = getDB();
    const subjects = await db.collection('question_bank_items').distinct('subject', collegeFilter(req));
    res.json(subjects);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/question-bank/stats', async (req, res) => {
  try {
    const db = getDB();
    const collegeQ = collegeFilter(req);
    const [total, subjects, easy, medium, hard] = await Promise.all([
      db.collection('question_bank_items').countDocuments(collegeQ),
      db.collection('question_bank_items').distinct('subject', collegeQ),
      db.collection('question_bank_items').countDocuments({ difficulty: 'easy', ...collegeQ }),
      db.collection('question_bank_items').countDocuments({ difficulty: 'medium', ...collegeQ }),
      db.collection('question_bank_items').countDocuments({ difficulty: 'hard', ...collegeQ }),
    ]);
    res.json({ total, subjects, easy, medium, hard });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/question-bank', async (req, res) => {
  try {
    const db = getDB();
    const { skip, limit } = paginationParams(req.query);
    const filter = {};
    if (req.query.subject) filter.subject = req.query.subject;

    const [questions, total] = await Promise.all([
      db.collection('question_bank_items').find({ ...filter, ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
      db.collection('question_bank_items').countDocuments({ ...filter, ...collegeFilter(req) }),
    ]);

    sendPaginated(
      res,
      questions.map(q => ({
        id: String(q._id),
        subject: q.subject,
        topic: q.topic,
        question: q.question,
        options: q.options,
        correct_answer: q.correctAnswer,
        difficulty: q.difficulty,
        marks: q.marks,
        type: q.type,
      })),
      total
    );
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.post('/question-bank', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const { subject, topic, question, options, correctAnswer, difficulty, marks, type } = req.body;
    if (!question) return sendError(res, 'question is required.');

    const doc = {
      subject: subject || 'General',
      topic: topic || '',
      question,
      options: Array.isArray(options) ? options : [],
      correctAnswer: correctAnswer || '',
      difficulty: difficulty || 'medium',
      marks: Number(marks || 1),
      type: type || 'mcq',
      collegeId: oid(req.userCollegeId),
    };

    const result = await db.collection('question_bank_items').insertOne(doc);
    doc._id = result.insertedId;
    res.json({
      id: String(doc._id),
      subject: doc.subject,
      topic: doc.topic,
      question: doc.question,
      options: doc.options,
      correct_answer: doc.correctAnswer,
      difficulty: doc.difficulty,
      marks: doc.marks,
      type: doc.type,
    });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.post('/question-bank/generate', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const { subject, difficulty, questionCount, totalMarks, types } = req.body || {};
    if (!subject) return sendError(res, 'subject is required.');

    const filter = { subject, ...collegeFilter(req) };
    const normalizedDifficulty = String(difficulty || '').toLowerCase();
    if (normalizedDifficulty && normalizedDifficulty !== 'mixed') filter.difficulty = normalizedDifficulty;
    if (Array.isArray(types) && types.length) filter.type = { $in: types };

    const limit = Math.min(100, Math.max(1, Number(questionCount || 20)));
    const bank = await db.collection('question_bank_items')
      .find(filter)
      .limit(limit)
      .toArray();

    const marksPerQuestion = Math.max(1, Math.round(Number(totalMarks || 100) / Math.max(bank.length || limit, 1)));
    const questions = bank.map((q, index) => ({
      id: index + 1,
      q: q.question,
      options: q.options || [],
      type: q.type || 'short',
      marks: q.marks || marksPerQuestion,
      difficulty: q.difficulty || 'medium',
    }));

    const paper = {
      collegeId: oid(req.userCollegeId),
      subject,
      difficulty: difficulty || 'Mixed',
      totalMarks: Number(totalMarks || 100),
      questionCount: questions.length,
      types: Array.isArray(types) ? types : [],
      questions,
      createdById: oid(req.user._id),
      createdAt: nowIso(),
    };

    const result = await db.collection('generated_question_papers').insertOne(paper);
    res.json({ id: String(result.insertedId), ...paper, collegeId: String(paper.collegeId), createdById: String(paper.createdById) });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.delete('/question-bank/:id', requireRole('faculty', 'college_admin', 'super_admin'), async (req, res) => {
  try {
    const db = getDB();
    const _id = oid(req.params.id);
    if (!_id) return sendError(res, 'Invalid question id.', 404);

    const result = await db.collection('question_bank_items').deleteOne({ _id, ...collegeFilter(req) });
    if (!result.deletedCount) return sendError(res, 'Question not found.', 404);
    res.json({ ok: true });
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/results/me', requireRole('student'), async (req, res) => {
  try {
    const db = getDB();
    const user = await authUser(req);
    const sid = oid(String(user._id));

    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [results, total] = await Promise.all([
      db.collection('exam_results').find({ studentId: sid, ...collegeFilter(req) }).skip(skip).limit(limit).toArray(),
      db.collection('exam_results').countDocuments({ studentId: sid, ...collegeFilter(req) }),
    ]);
    const courseIds = [...new Set(results.map(r => r.courseId).filter(Boolean))];
    const courseMap = await getCourseMap(db, courseIds, req);

    sendPaginated(res, results.map(r => {
        const course = courseMap.get(String(r.courseId));
        return {
          id: String(r._id),
          course_id: r.courseId ? String(r.courseId) : undefined,
          course_name: course ? course.name : undefined,
          course_code: course ? course.code : undefined,
          marks: r.marks,
          grade: r.grade,
          semester: r.semester,
        };
      }), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

router.get('/events', async (req, res) => {
  try {
    const db = getDB();
    const { skip, limit } = paginationParams(req.query, { defaultSize: 500, maxSize: 500 });
    const [events, total] = await Promise.all([
      db.collection('events').find({ ...collegeFilter(req) }).sort({ date: -1 }).skip(skip).limit(limit).toArray(),
      db.collection('events').countDocuments({ ...collegeFilter(req) }),
    ]);
    sendPaginated(res, events.map(e => ({
        id: String(e._id),
        title: e.title,
        description: e.description,
        date: e.date,
        type: e.type,
        audience: e.audience,
      })), total);
  } catch (e) {
    sendError(res, e.message, 500);
  }
});

module.exports = router;
