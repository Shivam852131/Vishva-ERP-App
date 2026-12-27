const asyncHandler = require('../middleware/asyncHandler');
const Fee = require('../models/Fee');
const User = require('../models/User');
const College = require('../models/College');
const Exam = require('../models/Exam');
const Result = require('../models/Result');
const Subject = require('../models/Subject');
const { generateFeeReceipt, generateResultSheet, generateIdCard } = require('../services/pdfService');
const { sendFeeReceiptEmail } = require('../services/emailService');
const { getChildStudentIds } = require('../utils/accessControl');
const { canonicalRole, isSuperAdmin, isAdminUser } = require('../middleware/rbac');

const downloadFeeReceipt = asyncHandler(async (req, res) => {
  const targetCollegeId = req.collegeId || req.user.collegeId;
  const feeFilter = isSuperAdmin(req.user) && !targetCollegeId
    ? { _id: req.params.id }
    : { _id: req.params.id, collegeId: targetCollegeId };
  const fee = await Fee.findOne(feeFilter).populate('studentId');
  if (!fee) {
    return res.status(404).json({ success: false, message: 'Fee record not found' });
  }

  const role = canonicalRole(req.user.role);
  const feeOwnerId = String(fee.studentId?._id || fee.studentId || fee.userId || '');

  if (role === 'student' && feeOwnerId !== String(req.user._id)) {
    return res.status(403).json({ success: false, message: 'Access denied' });
  }
  if (role === 'parent') {
    const childIds = await getChildStudentIds(req);
    if (!childIds.includes(feeOwnerId)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }
  }
  if (!['student', 'parent', 'college_admin', 'super_admin', 'accountant'].includes(role)) {
    return res.status(403).json({ success: false, message: 'Access denied: fee receipts are restricted to the student, their parent and college administrators' });
  }

  const user = fee.studentId || await User.findById(fee.studentId || fee.userId);
  const college = await College.findById(fee.collegeId || targetCollegeId);

  const pdf = await generateFeeReceipt(fee, user, college);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="receipt-${String(fee.receiptNo || fee._id).replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf"`);
  res.send(pdf);
});

const emailFeeReceipt = asyncHandler(async (req, res) => {
  const targetCollegeId = req.collegeId || req.user.collegeId;
  const feeFilter = isSuperAdmin(req.user) && !targetCollegeId
    ? { _id: req.params.id }
    : { _id: req.params.id, collegeId: targetCollegeId };
  const fee = await Fee.findOne(feeFilter).populate('studentId');
  if (!fee) {
    return res.status(404).json({ success: false, message: 'Fee record not found' });
  }

  const user = fee.studentId || await User.findById(fee.userId);
  const college = await College.findById(fee.collegeId || targetCollegeId);
  const pdf = await generateFeeReceipt(fee, user, college);

  const result = await sendFeeReceiptEmail(user.email, user.name, fee, pdf);
  if (result.skipped) {
    return res.status(200).json({ success: true, message: 'Email service not configured. Receipt generated but not sent.' });
  }

  res.json({ success: true, message: 'Receipt sent to student email' });
});

const downloadResultSheet = asyncHandler(async (req, res) => {
  const { examId } = req.params;
  const targetCollegeId = req.collegeId || req.user.collegeId;

  const examFilter = isSuperAdmin(req.user) && !targetCollegeId
    ? { _id: examId }
    : { _id: examId, collegeId: targetCollegeId };
  const exam = await Exam.findOne(examFilter);
  if (!exam) {
    return res.status(404).json({ success: false, message: 'Exam not found' });
  }

  const scopedCollegeId = exam.collegeId || targetCollegeId;
  const subject = await Subject.findOne({ _id: exam.subjectId, collegeId: scopedCollegeId }).populate('courseId', 'department');
  const students = await User.find({
    collegeId: scopedCollegeId,
    role: 'student',
    ...(subject?.courseId?.department ? { department: subject.courseId.department } : {}),
    ...(exam.semester ? { semester: exam.semester } : {}),
  }).select('name email rollNo department semester').sort({ rollNo: 1 });

  const results = await Result.find({ examId: exam._id, collegeId: scopedCollegeId }).select('studentId marksObtained totalMarks grade status');

  const pdf = await generateResultSheet(exam, subject, students, results);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="results-${String(exam.name || 'exam').replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf"`);
  res.send(pdf);
});

const downloadIdCard = asyncHandler(async (req, res) => {
  const targetUserId = String(req.params.userId || req.user._id);
  const selfId = String(req.user._id);

  if (targetUserId !== selfId && !isAdminUser(req.user)) {
    return res.status(403).json({ success: false, message: 'Not authorized to download ID card for this user' });
  }

  const user = await User.findOne({
    _id: targetUserId,
    ...(isSuperAdmin(req.user) ? {} : { collegeId: req.collegeId || req.user.collegeId }),
  }).select('-password -passwordHash');
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  if (!isSuperAdmin(req.user) && String(user.collegeId || '') !== String(req.collegeId || req.user.collegeId || '')) {
    return res.status(403).json({ success: false, message: 'Not authorized: user belongs to a different college' });
  }

  const college = user.collegeId ? await College.findById(user.collegeId) : null;
  const pdf = await generateIdCard(user, college);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="idcard-${String(user.name || 'user').replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf"`);
  res.send(pdf);
});

module.exports = { downloadFeeReceipt, emailFeeReceipt, downloadResultSheet, downloadIdCard };
