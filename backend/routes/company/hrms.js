const express = require('express');
const { authorize, toObjectId } = require('../../middleware/rbac');
const { regexFilter } = require('../../utils/parseHelpers');
const {
  CompanyDepartment,
  SalaryStructure,
  EmployeeRecord,
  PayrollRun,
  Payslip,
  JobOpening,
  JobApplicant,
} = require('../../models/CompanyErp');
const User = require('../../models/User');
const {
  round2,
  toSafeNum,
  tenantMatch,
  applySearchFilter,
  requireTenantForWrite,
  assertTenantDoc,
  nextDocNumber,
  computePayrollLine,
  recordAutoJournal,
  sendSafeCsv,
  logCompanyAudit,
} = require('../../services/companyErpService');

const router = express.Router();
const HR_ROLES = ['collegeAdmin', 'superadmin', 'accountant'];
const STAFF_ROLES = ['collegeAdmin', 'superadmin', 'accountant', 'faculty', 'warden', 'librarian', 'transport'];

const handleErr = (res, err, fallback) => {
  if (err?.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate record (e.g., payroll run already exists for this month).' });
  const status = err?.statusCode || 500;
  return res.status(status).json({ success: false, message: status < 500 ? err.message : fallback });
};

/* ── Departments ────────────────────────────────────────────────────────── */
router.get('/departments', authorize(...HR_ROLES), async (req, res) => {
  try {
    const departments = await CompanyDepartment.find(tenantMatch(req)).sort({ name: 1 }).lean();
    res.json({ success: true, departments });
  } catch (err) {
    return handleErr(res, err, 'Failed to load departments');
  }
});

router.post('/departments', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const code = String(req.body.code || '').trim().toUpperCase().slice(0, 24);
    const name = String(req.body.name || '').trim().slice(0, 120);
    if (!code || !name) return res.status(400).json({ success: false, message: 'Department code and name required.' });
    const department = await CompanyDepartment.create({
      collegeId,
      code,
      name,
      costCenter: String(req.body.costCenter || '').trim().slice(0, 40),
      headName: String(req.body.headName || '').trim().slice(0, 120),
      annualBudget: round2(toSafeNum(req.body.annualBudget, { min: 0, max: 1e12, fallback: 0 })),
    });
    res.status(201).json({ success: true, department });
  } catch (err) {
    return handleErr(res, err, 'Failed to create department');
  }
});

/* ── Salary Structures ──────────────────────────────────────────────────── */
router.get('/salary-structures', authorize(...HR_ROLES), async (req, res) => {
  try {
    const structures = await SalaryStructure.find(tenantMatch(req)).sort({ isDefault: -1, name: 1 }).lean();
    res.json({ success: true, structures });
  } catch (err) {
    return handleErr(res, err, 'Failed to load salary structures');
  }
});

router.post('/salary-structures', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const name = String(req.body.name || '').trim().slice(0, 100);
    if (!name) return res.status(400).json({ success: false, message: 'Structure name is required.' });
    const structure = await SalaryStructure.create({
      collegeId,
      name,
      basicPct: toSafeNum(req.body.basicPct, { min: 0, max: 100, fallback: 50 }),
      hraPct: toSafeNum(req.body.hraPct, { min: 0, max: 100, fallback: 25 }),
      allowancePct: toSafeNum(req.body.allowancePct, { min: 0, max: 100, fallback: 25 }),
      pfEmployeePct: toSafeNum(req.body.pfEmployeePct, { min: 0, max: 50, fallback: 12 }),
      esiPct: toSafeNum(req.body.esiPct, { min: 0, max: 15, fallback: 0.75 }),
      professionalTax: toSafeNum(req.body.professionalTax, { min: 0, max: 10000, fallback: 200 }),
      tdsPct: toSafeNum(req.body.tdsPct, { min: 0, max: 50, fallback: 0 }),
      isDefault: Boolean(req.body.isDefault),
    });
    res.status(201).json({ success: true, structure });
  } catch (err) {
    return handleErr(res, err, 'Failed to create salary structure');
  }
});

/* ── Employees ──────────────────────────────────────────────────────────── */
router.get('/employees', authorize(...HR_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ employeeCode: rx }, { name: rx }, { email: rx }, { departmentName: rx }, { designation: rx }]);
    }
    const employees = await EmployeeRecord.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    res.json({ success: true, employees });
  } catch (err) {
    return handleErr(res, err, 'Failed to load employees');
  }
});

router.post('/employees', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const name = String(req.body.name || '').trim().slice(0, 140);
    if (!name) return res.status(400).json({ success: false, message: 'Employee name is required.' });
    const employeeCode = await nextDocNumber(collegeId, 'EMP');
    const rawBank = String(req.body.bankAccount || req.body.bankLast4 || '').replace(/\D/g, '');
    const rawPan = String(req.body.pan || req.body.panMasked || '').trim().toUpperCase();
    const panMasked = rawPan.length >= 4 ? `XXXXXX${rawPan.slice(-4)}` : '';
    const [linkedUser, deptDoc, structDoc] = await Promise.all([
      assertTenantDoc(User, req.body.userId, collegeId, 'User account'),
      assertTenantDoc(CompanyDepartment, req.body.departmentId, collegeId, 'Department'),
      assertTenantDoc(SalaryStructure, req.body.salaryStructureId, collegeId, 'Salary structure'),
    ]);
    const employee = await EmployeeRecord.create({
      collegeId,
      employeeCode,
      userId: linkedUser ? linkedUser._id : undefined,
      name,
      email: String(req.body.email || '').trim().toLowerCase().slice(0, 160),
      phone: String(req.body.phone || '').trim().slice(0, 32),
      departmentId: deptDoc ? deptDoc._id : undefined,
      departmentName: String(req.body.departmentName || deptDoc?.name || 'General').trim().slice(0, 120),
      designation: String(req.body.designation || 'Staff').trim().slice(0, 120),
      employmentType: ['full_time', 'part_time', 'contract', 'intern'].includes(req.body.employmentType) ? req.body.employmentType : 'full_time',
      joiningDate: req.body.joiningDate ? new Date(req.body.joiningDate) : new Date(),
      monthlyGross: round2(toSafeNum(req.body.monthlyGross, { min: 0, max: 1e8, fallback: 0 })),
      salaryStructureId: structDoc ? structDoc._id : undefined,
      bankName: String(req.body.bankName || '').trim().slice(0, 120),
      bankLast4: rawBank.slice(-4),
      panMasked,
      uan: String(req.body.uan || '').trim().slice(0, 24),
      status: 'active',
      createdBy: req.user._id,
    });
    res.status(201).json({ success: true, employee });
  } catch (err) {
    return handleErr(res, err, 'Failed to create employee');
  }
});

/* ── Payroll Runs & Payslips ────────────────────────────────────────────── */
router.get('/payroll-runs', authorize(...HR_ROLES), async (req, res) => {
  try {
    const runs = await PayrollRun.find(tenantMatch(req)).sort({ year: -1, month: -1 }).limit(100).lean();
    res.json({ success: true, runs });
  } catch (err) {
    return handleErr(res, err, 'Failed to load payroll runs');
  }
});

router.post('/payroll-runs/generate', authorize(...HR_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const month = Math.floor(toSafeNum(req.body.month, { min: 1, max: 12, fallback: new Date().getUTCMonth() + 1 }));
    const year = Math.floor(toSafeNum(req.body.year, { min: 2020, max: 2100, fallback: new Date().getUTCFullYear() }));
    const existing = await PayrollRun.findOne({ collegeId, month, year });
    if (existing) {
      return res.status(409).json({ success: false, message: `Payroll run for ${month}/${year} already exists (${existing.runNumber}).` });
    }
    const employees = await EmployeeRecord.find({ collegeId, status: { $in: ['active', 'on_leave'] } }).lean();
    if (employees.length === 0) {
      return res.status(400).json({ success: false, message: 'No active employees found. Add employees first.' });
    }
    const structures = await SalaryStructure.find({ collegeId }).lean();
    const byId = new Map(structures.map((s) => [String(s._id), s]));
    const defaultStruct = structures.find((s) => s.isDefault) || structures[0] || {};
    const overrides = req.body.overrides && typeof req.body.overrides === 'object' ? req.body.overrides : {};

    const runNumber = await nextDocNumber(collegeId, 'PAY');
    const run = await PayrollRun.create({
      collegeId,
      runNumber,
      month,
      year,
      status: 'draft',
      createdBy: req.user._id,
    });

    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    const slips = [];
    for (const emp of employees) {
      const ov = overrides[String(emp._id)] || {};
      const struct = emp.salaryStructureId ? (byId.get(String(emp.salaryStructureId)) || defaultStruct) : defaultStruct;
      const calc = computePayrollLine({
        monthlyGross: emp.monthlyGross,
        structure: struct,
        lopDays: ov.lopDays || 0,
        workingDays: req.body.workingDays || 30,
        bonus: ov.bonus || 0,
        otherDeduction: ov.otherDeduction || 0,
      });
      totalGross = round2(totalGross + calc.grossEarnings);
      totalDeductions = round2(totalDeductions + calc.totalDeductions);
      totalNet = round2(totalNet + calc.netPay);
      slips.push({
        collegeId,
        payrollRunId: run._id,
        employeeId: emp._id,
        userId: emp.userId || undefined,
        employeeCode: emp.employeeCode,
        employeeName: emp.name,
        departmentName: emp.departmentName,
        designation: emp.designation,
        month,
        year,
        ...calc,
        status: 'draft',
      });
    }

    try {
      await Payslip.insertMany(slips);
      run.employeeCount = slips.length;
      run.totalGross = totalGross;
      run.totalDeductions = totalDeductions;
      run.totalNet = totalNet;
      await run.save();
    } catch (insertErr) {
      await Payslip.deleteMany({ payrollRunId: run._id, collegeId });
      await PayrollRun.deleteOne({ _id: run._id, collegeId });
      throw insertErr;
    }
    await logCompanyAudit(req, 'create', 'company_payroll', run._id, `Generated payroll ${runNumber} for ${slips.length} employees`);
    res.status(201).json({ success: true, run, payslipCount: slips.length });
  } catch (err) {
    return handleErr(res, err, 'Failed to generate payroll run');
  }
});

router.patch('/payroll-runs/:id/status', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const status = String(req.body.status || '');
    if (!id || !['approved', 'paid'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Valid payroll run ID and status (approved/paid) required.' });
    }
    const allowedFrom = status === 'approved' ? ['draft'] : ['draft', 'approved'];
    const now = new Date();
    const setFields = {
      status,
      ...(status === 'approved' ? { approvedBy: req.user._id, approvedAt: now } : { paidAt: now }),
    };
    const run = await PayrollRun.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), status: { $in: allowedFrom } },
      { $set: setFields },
      { new: true }
    );
    if (!run) {
      const existing = await PayrollRun.findOne({ _id: id, ...tenantMatch(req) }).select('status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Payroll run not found.' });
      return res.status(400).json({ success: false, message: `Cannot transition payroll run from ${existing.status} to ${status}.` });
    }

    let journalInfo = null;
    if (status === 'paid') {
      if (!run.approvedAt) {
        run.approvedBy = req.user._id;
        run.approvedAt = now;
      }
      journalInfo = await recordAutoJournal({
        collegeId: run.collegeId,
        date: run.paidAt,
        referenceType: 'payroll',
        referenceId: run._id,
        memo: `Payroll ${run.runNumber} (${run.month}/${run.year}) — ${run.employeeCount} employees`,
        codeLines: [
          { code: '5100', debit: run.totalGross, description: 'Gross Payroll Expense' },
          { code: '1010', credit: run.totalNet, description: 'Net Salary Payout (Bank)' },
          { code: '2200', credit: run.totalDeductions, description: 'PF / ESI / PT / TDS Payable' },
        ],
        userId: req.user._id,
      });
      if (journalInfo?.posted) run.journalEntryId = journalInfo.entry._id;
      await run.save();
    }
    await Payslip.updateMany({ payrollRunId: run._id, collegeId: run.collegeId }, { $set: { status } });
    await logCompanyAudit(req, 'update', 'company_payroll', run._id, `Marked payroll ${run.runNumber} as ${status}`);
    res.json({ success: true, run, journal: journalInfo });
  } catch (err) {
    return handleErr(res, err, 'Failed to update payroll run');
  }
});

router.get('/payslips', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    const isAdminOrFin = HR_ROLES.includes(req.user.role) || req.canonicalRole === 'college_admin' || req.canonicalRole === 'super_admin';
    if (!isAdminOrFin) filter.userId = req.user._id;
    if (req.query.payrollRunId) {
      const rid = toObjectId(req.query.payrollRunId);
      if (rid) filter.payrollRunId = rid;
    }
    const payslips = await Payslip.find(filter).sort({ year: -1, month: -1, employeeName: 1 }).limit(300).lean();
    res.json({ success: true, payslips });
  } catch (err) {
    return handleErr(res, err, 'Failed to load payslips');
  }
});

router.get('/payslips/export', authorize(...HR_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.payrollRunId) {
      const rid = toObjectId(req.query.payrollRunId);
      if (rid) filter.payrollRunId = rid;
    }
    const slips = await Payslip.find(filter).sort({ employeeName: 1 }).limit(500).lean();
    const rows = slips.map((s) => [
      s.employeeCode, s.employeeName, s.departmentName, `${s.month}/${s.year}`,
      s.basic.toFixed(2), s.hra.toFixed(2), s.allowances.toFixed(2), s.grossEarnings.toFixed(2),
      s.pf.toFixed(2), s.esi.toFixed(2), s.professionalTax.toFixed(2), s.tds.toFixed(2),
      s.lopDeduction.toFixed(2), s.totalDeductions.toFixed(2), s.netPay.toFixed(2), s.status,
    ]);
    return sendSafeCsv(res, 'payroll-register.csv', ['Emp Code', 'Name', 'Department', 'Period', 'Basic', 'HRA', 'Allowances', 'Gross', 'PF', 'ESI', 'PT', 'TDS', 'LOP', 'Deductions', 'Net Pay', 'Status'], rows);
  } catch (err) {
    return handleErr(res, err, 'Failed to export payroll register');
  }
});

/* ── Recruitment ATS ────────────────────────────────────────────────────── */
router.get('/jobs', authorize(...HR_ROLES), async (req, res) => {
  try {
    const jobs = await JobOpening.find(tenantMatch(req)).sort({ createdAt: -1 }).lean();
    const applicants = await JobApplicant.find(tenantMatch(req)).sort({ updatedAt: -1 }).limit(300).lean();
    res.json({ success: true, jobs, applicants });
  } catch (err) {
    return handleErr(res, err, 'Failed to load recruitment data');
  }
});

router.post('/jobs', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const title = String(req.body.title || '').trim().slice(0, 140);
    if (!title) return res.status(400).json({ success: false, message: 'Job title is required.' });
    const job = await JobOpening.create({
      collegeId,
      title,
      departmentName: String(req.body.departmentName || '').trim().slice(0, 120),
      location: String(req.body.location || 'On-site').trim().slice(0, 120),
      employmentType: ['full_time', 'part_time', 'contract', 'intern'].includes(req.body.employmentType) ? req.body.employmentType : 'full_time',
      openings: toSafeNum(req.body.openings, { min: 1, max: 500, fallback: 1 }),
      ctcRange: String(req.body.ctcRange || '').trim().slice(0, 80),
      description: String(req.body.description || '').trim().slice(0, 1500),
      status: 'open',
      createdBy: req.user._id,
    });
    res.status(201).json({ success: true, job });
  } catch (err) {
    return handleErr(res, err, 'Failed to create job opening');
  }
});

router.post('/applicants', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const jobOpeningId = toObjectId(req.body.jobOpeningId);
    const name = String(req.body.name || '').trim().slice(0, 140);
    const email = String(req.body.email || '').trim().toLowerCase().slice(0, 160);
    if (!jobOpeningId || !name || !email) return res.status(400).json({ success: false, message: 'Job ID, name, and email required.' });
    const job = await JobOpening.findOne({ _id: jobOpeningId, collegeId }).lean();
    if (!job) return res.status(404).json({ success: false, message: 'Job opening not found.' });
    const applicant = await JobApplicant.create({
      collegeId,
      jobOpeningId,
      name,
      email,
      phone: String(req.body.phone || '').trim().slice(0, 32),
      experienceYears: toSafeNum(req.body.experienceYears, { min: 0, max: 60, fallback: 0 }),
      expectedCtc: String(req.body.expectedCtc || '').trim().slice(0, 60),
      resumeUrl: /^https?:\/\//i.test(String(req.body.resumeUrl || '')) ? String(req.body.resumeUrl).slice(0, 500) : '',
      notes: String(req.body.notes || '').trim().slice(0, 600),
    });
    res.status(201).json({ success: true, applicant });
  } catch (err) {
    return handleErr(res, err, 'Failed to add applicant');
  }
});

router.patch('/applicants/:id/stage', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const stage = String(req.body.stage || '');
    if (!id || !['applied', 'screening', 'interview', 'offered', 'hired', 'rejected'].includes(stage)) {
      return res.status(400).json({ success: false, message: 'Valid applicant ID and stage required.' });
    }
    const applicant = await JobApplicant.findOneAndUpdate(
      { _id: id, ...tenantMatch(req) },
      { $set: { stage } },
      { new: true }
    );
    if (!applicant) return res.status(404).json({ success: false, message: 'Applicant not found.' });
    res.json({ success: true, applicant });
  } catch (err) {
    return handleErr(res, err, 'Failed to update applicant stage');
  }
});

module.exports = router;
