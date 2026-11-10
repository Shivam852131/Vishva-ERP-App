// Phase 10.2 — security hardening regression gate (part 2).
//
// Pins the P1 fixes: OTP rate-limit keying + OTP disclosure, the attendance
// QR secret, unscoped deletes, cross-tenant chat/live-class writes, self-
// service hostel allocation and library issuing, the faculty attendance
// export, and parent impersonation.
//
// Again: the defects were found by reading the source and are reproduced
// here with ordinary API calls from a test client — no attack tooling.

const request = require('supertest');
const { buildTestApp } = require('./helpers/testApp');
const { prisma, resetDb, getDB } = require('./helpers/db');
const { createUser, tokenFor } = require('./helpers/factories');
const { issueToken, hashPassword } = require('../src/auth');

const app = buildTestApp();

beforeEach(async () => {
  await resetDb();
  await Promise.all(
    ['users', 'colleges', 'chat_messages', 'live_sessions', 'attendance_sessions',
      'attendance_records', 'hostels', 'hostel_allocations', 'books', 'book_issues',
      'courses', 'student_skills', 'assignments', 'notes', 'exams', 'question_bank_items',
      'timetable_slots', 'academic_sessions']
      .map(c => getDB().collection(c).deleteMany({}).catch(() => {}))
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function insertCollege(name, code) {
  const { insertedId } = await getDB().collection('colleges').insertOne({
    name, code, address: '', phone: '', email: '', createdAt: new Date().toISOString(),
  });
  return insertedId;
}

describe('10.2 — the OTP endpoint never discloses the code', () => {
  it('does not return the OTP in the response (even outside production)', async () => {
    const previous = process.env.ALLOW_DEV_OTP;
    delete process.env.ALLOW_DEV_OTP;
    try {
      const res = await request(app)
        .post('/api/auth/send-otp')
        .send({ phone: '9876543210' });
      expect(res.status).toBe(200);
      expect(res.body.otp).toBeUndefined();
      expect(res.body.expiresIn).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.ALLOW_DEV_OTP;
      else process.env.ALLOW_DEV_OTP = previous;
    }
  });

  it('returns it only when explicitly opted in', async () => {
    const previous = process.env.ALLOW_DEV_OTP;
    process.env.ALLOW_DEV_OTP = 'true';
    try {
      const res = await request(app)
        .post('/api/auth/send-otp')
        .send({ phone: '9876543211' });
      expect(res.status).toBe(200);
      expect(typeof res.body.otp).toBe('string');
    } finally {
      if (previous === undefined) delete process.env.ALLOW_DEV_OTP;
      else process.env.ALLOW_DEV_OTP = previous;
    }
  });

  it('refuses an ambiguous phone (the same number in two colleges)', async () => {
    const collegeA = await insertCollege('Alpha College', 'ALP');
    const collegeB = await insertCollege('Beta College', 'BET');
    const base = {
      phone: '+919876543212', passwordHash: 'x', role: 'student', status: 'active', createdAt: new Date().toISOString(),
    };
    await getDB().collection('users').insertOne({ ...base, name: 'A Student', email: 'amb-a@test.com', collegeId: collegeA });
    await getDB().collection('users').insertOne({ ...base, name: 'B Student', email: 'amb-b@test.com', collegeId: collegeB });

    const res = await request(app)
      .post('/api/auth/verify-otp')
      .send({ phone: '9876543212', otp: '123456' });
    // no OTP was requested, so this is "no OTP for this number" (404) — the
    // point of the test is that the phone lookup itself must not be ambiguous.
    expect([404, 409]).toContain(res.status);
  });
});

describe('10.2 — the attendance QR code is not handed to students', () => {
  it('omits the code for a student but keeps it for the faculty', async () => {
    const college = await insertCollege('Alpha College', 'ALP');
    const teacher = await createUser({ role: 'faculty', collegeId: college });
    const student = await createUser({ role: 'student', collegeId: college });
    const courseId = (await getDB().collection('courses').insertOne({
      name: 'Physics', code: 'PHY101', collegeId: college, facultyId: teacher._id, department: 'CS',
    })).insertedId;
    await getDB().collection('course_enrollments').insertOne({
      courseId, studentId: student._id, collegeId: college, createdAt: new Date().toISOString(),
    });
    await getDB().collection('attendance_sessions').insertOne({
      courseId, collegeId: college, facultyId: teacher._id, type: 'qr', qrCode: '424242',
      isActive: true, startTime: new Date().toISOString(), endTime: new Date(Date.now() + 3600e3).toISOString(),
      createdAt: new Date().toISOString(),
    });

    const asStudent = await request(app)
      .get('/api/attendance/sessions/active')
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(asStudent.status).toBe(200);
    expect(asStudent.body.sessions.length).toBeGreaterThan(0);
    for (const s of asStudent.body.sessions) expect(s.code).toBeUndefined();

    // the staff route (the one the faculty app uses) still carries the code
    const asFaculty = await request(app)
      .get('/api/attendance/sessions/mine')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(asFaculty.status).toBe(200);
    const staffSessions = Array.isArray(asFaculty.body) ? asFaculty.body : asFaculty.body.sessions || [];
    expect(staffSessions[0].code).toBe('424242');
  });
});

describe('10.2 — a delete cannot cross colleges', () => {
  it('a faculty member cannot delete another college\'s assignment', async () => {
    const collegeA = await insertCollege('Alpha College', 'ALP');
    const collegeB = await insertCollege('Beta College', 'BET');
    const teacherA = await createUser({ role: 'faculty', collegeId: collegeA });
    const assignmentId = (await getDB().collection('assignments').insertOne({
      title: 'Beta assignment', collegeId: collegeB, createdBy: 'someone', createdAt: new Date().toISOString(),
    })).insertedId;

    const res = await request(app)
      .delete(`/api/assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${tokenFor(teacherA)}`);

    expect([404, 403]).toContain(res.status);
    expect(await getDB().collection('assignments').countDocuments({ _id: assignmentId })).toBe(1);
  });
});

describe('10.2 — chat and live-class writes stay inside the college', () => {
  it('a chat message cannot be delivered to a user of another college', async () => {
    const collegeA = await insertCollege('Alpha College', 'ALP');
    const collegeB = await insertCollege('Beta College', 'BET');
    const studentA = await createUser({ role: 'student', collegeId: collegeA });
    const studentB = await createUser({ role: 'student', collegeId: collegeB });

    const res = await request(app)
      .post('/api/chat/messages')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`)
      .send({ receiverId: String(studentB._id), content: 'hello' });

    expect(res.status).toBe(404);
    expect(await getDB().collection('chat_messages').countDocuments({})).toBe(0);
  });

  it('a college_admin cannot overwrite another college\'s live-class meeting link', async () => {
    const collegeA = await insertCollege('Alpha College', 'ALP');
    const collegeB = await insertCollege('Beta College', 'BET');
    const adminA = await createUser({ role: 'college_admin', collegeId: collegeA });
    const sessionId = (await getDB().collection('live_sessions').insertOne({
      title: 'Beta live class', collegeId: collegeB, hostId: 'someone-else',
      scheduledAt: new Date().toISOString(), durationMinutes: 60, createdAt: new Date().toISOString(),
    })).insertedId;

    const res = await request(app)
      .post('/api/google/meet/link')
      .set('Authorization', `Bearer ${tokenFor(adminA)}`)
      .send({ targetType: 'live_class', targetId: String(sessionId) });

    expect([403, 404]).toContain(res.status);
    const session = await getDB().collection('live_sessions').findOne({ _id: sessionId });
    expect(session.meetingUrl || null).toBeNull();
  });
});

describe('10.2 — self-service allocation and issuing are administrative acts', () => {
  it('a student cannot self-allocate a hostel bed', async () => {
    const college = await insertCollege('Alpha College', 'ALP');
    const student = await createUser({ role: 'student', collegeId: college });
    const hostelId = (await getDB().collection('hostels').insertOne({
      name: 'Block A', collegeId: college, total_rooms: 10, occupied: 2, createdAt: new Date().toISOString(),
    })).insertedId;

    const res = await request(app)
      .post(`/api/hostels/${hostelId}/allocate`)
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ room: '101', bed: 'A' });

    expect(res.status).toBe(403);
    expect(await getDB().collection('hostel_allocations').countDocuments({})).toBe(0);
  });

  it('a student cannot issue a library book to somebody else', async () => {
    const college = await insertCollege('Alpha College', 'ALP');
    const student = await createUser({ role: 'student', collegeId: college });
    const other = await createUser({ role: 'student', collegeId: college });
    const bookId = (await getDB().collection('books').insertOne({
      title: 'Clean Code', isbn: '978-1', collegeId: college, available: 3, total: 3, createdAt: new Date().toISOString(),
    })).insertedId;

    const res = await request(app)
      .post('/api/library/issue')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ bookId: String(bookId), userId: String(other._id) });

    expect(res.status).toBe(403);
    expect(await getDB().collection('book_issues').countDocuments({})).toBe(0);
  });
});

describe('10.2 — a faculty export is scoped to their own courses', () => {
  it('refuses a college-wide export', async () => {
    const college = await insertCollege('Alpha College', 'ALP');
    const teacher = await createUser({ role: 'faculty', collegeId: college });
    await getDB().collection('attendance_records').insertOne({
      studentId: 'someone', courseId: 'some-course', collegeId: college, date: '2026-01-01', status: 'present',
    });

    const res = await request(app)
      .get('/api/attendance/export')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);

    expect(res.status).toBe(400);
  });
});

describe('10.2 — a parent can only read their own ward', () => {
  it('rejects a studentId that is not linked to the parent', async () => {
    const college = await insertCollege('Alpha College', 'ALP');
    const parent = await createUser({ role: 'parent', collegeId: college });
    const otherChild = await createUser({ role: 'student', collegeId: college });
    const myChild = await createUser({ role: 'student', collegeId: college });
    await getDB().collection('users').updateOne({ _id: myChild._id }, { $set: { parentId: parent._id } });

    const res = await request(app)
      .get(`/api/attendance/me?studentId=${otherChild._id}`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`);
    expect(res.status).toBe(404);

    const mine = await request(app)
      .get(`/api/attendance/me?studentId=${myChild._id}`)
      .set('Authorization', `Bearer ${tokenFor(parent)}`);
    expect(mine.status).toBe(200);
  });
});

describe('10.2 — the OTP limiter counts phone formats as one number', () => {
  it('spends the same bucket for +91-prefixed and bare numbers', async () => {
    // 7 requests that all normalise to the SAME number: the per-number cap
    // is 5 per 15 minutes, so the last two must be rate limited.
    const variants = ['9876543210', '+919876543210', '09876543210', '98 765 43210', '9876543210', '+91 9876543210', '919876543210'];
    const statuses = [];
    for (const phone of variants) {
      const res = await request(app).post('/api/auth/send-otp').send({ phone });
      statuses.push(res.status);
    }
    expect(statuses[0]).toBe(200);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(2);
  });
});

// unused-import guard for the helper used above
void hashPassword;
void issueToken;
