const express = require('express');
const { authorize, toObjectId } = require('../../middleware/rbac');
const { regexFilter } = require('../../utils/parseHelpers');
const {
  CompanyProject,
  ProjectTask,
  ProjectTimesheet,
  Customer,
} = require('../../models/CompanyErp');
const {
  round2,
  toSafeNum,
  tenantMatch,
  applySearchFilter,
  requireTenantForWrite,
  assertTenantDoc,
  nextDocNumber,
  logCompanyAudit,
} = require('../../services/companyErpService');

const router = express.Router();
const EXEC_ROLES = ['collegeAdmin', 'superadmin', 'accountant'];
const STAFF_ROLES = ['collegeAdmin', 'superadmin', 'accountant', 'faculty', 'warden', 'librarian', 'transport'];

const handleErr = (res, err, fallback) => {
  if (err?.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate project code.' });
  const status = err?.statusCode || 500;
  return res.status(status).json({ success: false, message: status < 500 ? err.message : fallback });
};

const recomputeProjectProgress = async (collegeId, projectId) => {
  const tasks = await ProjectTask.find({ collegeId, projectId }).select('status').lean();
  const progressPct = tasks.length === 0 ? 0 : Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100);
  await CompanyProject.updateOne({ _id: projectId, collegeId }, { $set: { progressPct } });
  return progressPct;
};

/* ── Projects ───────────────────────────────────────────────────────────── */
router.get('/projects', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ code: rx }, { name: rx }, { customerName: rx }]);
    }
    const projects = await CompanyProject.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ success: true, projects });
  } catch (err) {
    return handleErr(res, err, 'Failed to load projects');
  }
});

router.post('/projects', authorize(...EXEC_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const name = String(req.body.name || '').trim().slice(0, 160);
    if (!name) return res.status(400).json({ success: false, message: 'Project name is required.' });
    let customerName = '';
    const customerId = toObjectId(req.body.customerId);
    if (customerId) {
      const cust = await Customer.findOne({ _id: customerId, collegeId }).lean();
      if (cust) customerName = cust.company || cust.name;
    }
    const code = await nextDocNumber(collegeId, 'PRJ');
    const project = await CompanyProject.create({
      collegeId,
      code,
      name,
      description: String(req.body.description || '').trim().slice(0, 1000),
      customerId: customerId || undefined,
      customerName,
      managerId: req.user._id,
      managerName: String(req.body.managerName || req.user.name || '').trim().slice(0, 120),
      startDate: req.body.startDate ? new Date(req.body.startDate) : new Date(),
      endDate: req.body.endDate ? new Date(req.body.endDate) : undefined,
      budget: round2(toSafeNum(req.body.budget, { min: 0, max: 1e12, fallback: 0 })),
      status: ['planning', 'active', 'on_hold', 'completed', 'cancelled'].includes(req.body.status) ? req.body.status : 'active',
      priority: ['low', 'medium', 'high', 'critical'].includes(req.body.priority) ? req.body.priority : 'medium',
      createdBy: req.user._id,
    });
    await logCompanyAudit(req, 'create', 'company_project', project._id, `Created project ${code} - ${name}`);
    res.status(201).json({ success: true, project });
  } catch (err) {
    return handleErr(res, err, 'Failed to create project');
  }
});

/* ── Tasks ──────────────────────────────────────────────────────────────── */
router.get('/tasks', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.projectId) {
      const pid = toObjectId(req.query.projectId);
      if (pid) filter.projectId = pid;
    }
    const tasks = await ProjectTask.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    res.json({ success: true, tasks });
  } catch (err) {
    return handleErr(res, err, 'Failed to load tasks');
  }
});

router.post('/tasks', authorize(...EXEC_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const projectId = toObjectId(req.body.projectId);
    const title = String(req.body.title || '').trim().slice(0, 180);
    if (!projectId || !title) return res.status(400).json({ success: false, message: 'Project ID and task title required.' });
    const project = await CompanyProject.findOne({ _id: projectId, collegeId }).lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found.' });
    const task = await ProjectTask.create({
      collegeId,
      projectId,
      title,
      description: String(req.body.description || '').trim().slice(0, 800),
      assigneeName: String(req.body.assigneeName || '').trim().slice(0, 120),
      priority: ['low', 'medium', 'high', 'critical'].includes(req.body.priority) ? req.body.priority : 'medium',
      dueDate: req.body.dueDate ? new Date(req.body.dueDate) : undefined,
      estimatedHours: toSafeNum(req.body.estimatedHours, { min: 0, max: 10000, fallback: 0 }),
      createdBy: req.user._id,
    });
    const progressPct = await recomputeProjectProgress(collegeId, projectId);
    res.status(201).json({ success: true, task, progressPct });
  } catch (err) {
    return handleErr(res, err, 'Failed to create task');
  }
});

router.patch('/tasks/:id/status', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const status = String(req.body.status || '');
    if (!id || !['todo', 'in_progress', 'review', 'done'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Valid task ID and status required.' });
    }
    const task = await ProjectTask.findOneAndUpdate({ _id: id, ...tenantMatch(req) }, { $set: { status } }, { new: true });
    if (!task) return res.status(404).json({ success: false, message: 'Task not found.' });
    const progressPct = await recomputeProjectProgress(task.collegeId, task.projectId);
    res.json({ success: true, task, progressPct });
  } catch (err) {
    return handleErr(res, err, 'Failed to update task status');
  }
});

/* ── Timesheets ─────────────────────────────────────────────────────────── */
router.get('/timesheets', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    const isExec = EXEC_ROLES.includes(req.user.role) || req.canonicalRole === 'college_admin' || req.canonicalRole === 'super_admin';
    if (!isExec) filter.userId = req.user._id;
    const timesheets = await ProjectTimesheet.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .limit(200)
      .populate('projectId', 'code name')
      .populate('taskId', 'title')
      .lean();
    res.json({ success: true, timesheets });
  } catch (err) {
    return handleErr(res, err, 'Failed to load timesheets');
  }
});

router.post('/timesheets', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const projectId = toObjectId(req.body.projectId);
    const hours = round2(toSafeNum(req.body.hours, { min: 0.25, max: 24, fallback: 0 }));
    if (!projectId || hours <= 0) return res.status(400).json({ success: false, message: 'Project ID and valid hours (0.25–24) required.' });
    const project = await CompanyProject.findOne({ _id: projectId, collegeId }).lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found.' });
    const taskDoc = await assertTenantDoc(ProjectTask, req.body.taskId, collegeId, 'Project task', { projectId });
    const hourlyRate = round2(toSafeNum(req.body.hourlyRate, { min: 0, max: 1e6, fallback: 0 }));
    const ts = await ProjectTimesheet.create({
      collegeId,
      projectId,
      taskId: taskDoc ? taskDoc._id : undefined,
      userId: req.user._id,
      userName: req.user.name || 'User',
      date: req.body.date ? new Date(req.body.date) : new Date(),
      hours,
      billable: req.body.billable !== false,
      hourlyRate,
      costAmount: round2(hours * hourlyRate),
      description: String(req.body.description || '').trim().slice(0, 300),
      status: 'submitted',
    });
    res.status(201).json({ success: true, timesheet: ts });
  } catch (err) {
    return handleErr(res, err, 'Failed to log timesheet');
  }
});

router.patch('/timesheets/:id/status', authorize(...EXEC_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const status = String(req.body.status || '');
    if (!id || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Valid timesheet ID and status (approved/rejected) required.' });
    }
    const ts = await ProjectTimesheet.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), status: 'submitted' },
      { $set: { status, approvedBy: req.user._id, approvedAt: new Date() } },
      { new: true }
    );
    if (!ts) {
      const existing = await ProjectTimesheet.findOne({ _id: id, ...tenantMatch(req) }).select('status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Timesheet not found.' });
      return res.status(400).json({ success: false, message: `Timesheet is already ${existing.status}.` });
    }
    if (status === 'approved') {
      await CompanyProject.updateOne(
        { _id: ts.projectId, collegeId: ts.collegeId },
        { $inc: { loggedHours: ts.hours, actualCost: ts.costAmount } }
      );
      if (ts.taskId) {
        await ProjectTask.updateOne({ _id: ts.taskId, collegeId: ts.collegeId }, { $inc: { loggedHours: ts.hours } });
      }
    }
    res.json({ success: true, timesheet: ts });
  } catch (err) {
    return handleErr(res, err, 'Failed to update timesheet status');
  }
});

module.exports = router;
