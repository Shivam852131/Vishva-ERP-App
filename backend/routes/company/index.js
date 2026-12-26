const express = require('express');
const { protect } = require('../../middleware/auth');
const { authorize, sameCollege, isSuperAdmin } = require('../../middleware/rbac');
const Subscription = require('../../models/Subscription');
const College = require('../../models/College');
const {
  CoaAccount,
  CompanyExpense,
  CompanyBankAccount,
  CrmLead,
  SalesDocument,
  PurchaseRequisition,
  PurchaseOrder,
  VendorBill,
  EmployeeRecord,
  PayrollRun,
  InventorySku,
  StockBalance,
  CompanyProject,
} = require('../../models/CompanyErp');
const { round2, tenantMatch, computeFinancialStatements } = require('../../services/companyErpService');

const router = express.Router();

// Multi-company SaaS subscription gate: applies to ALL non-superadmin roles
// in Company ERP (admin, accountant, and staff) so expired tenants cannot keep
// transacting through non-admin accounts.
const requireCompanySubscription = async (req, res, next) => {
  if (!req.user || isSuperAdmin(req.user)) return next();
  const tenantId = req.collegeId || req.user.collegeId;
  if (!tenantId) {
    return res.status(403).json({
      success: false,
      message: 'Active company workspace required',
      code: 'SUBSCRIPTION_REQUIRED',
      subscriptionRequired: true,
    });
  }
  try {
    const subscription = await Subscription.findOne({
      collegeId: tenantId,
      status: 'active',
      endDate: { $gt: new Date() },
    });
    if (subscription) {
      req.subscription = subscription;
      return next();
    }
    const college = await College.findById(tenantId).select('planExpiry').lean();
    if (college?.planExpiry && college.planExpiry > new Date()) {
      req.subscription = {
        status: 'active',
        collegeId: tenantId,
        endDate: college.planExpiry,
        source: 'college-plan-expiry',
      };
      return next();
    }
    return res.status(403).json({
      success: false,
      message: 'Active subscription required',
      code: 'SUBSCRIPTION_REQUIRED',
      subscriptionRequired: true,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Subscription check failed' });
  }
};

router.use(protect, sameCollege, requireCompanySubscription);

const EXEC_ROLES = ['collegeAdmin', 'superadmin', 'accountant'];

/* ── Company ERP Executive Command Center Overview ──────────────────────── */
router.get('/overview', authorize(...EXEC_ROLES), async (req, res) => {
  try {
    const q = tenantMatch(req);
    const [
      coaCount,
      statements,
      invoices,
      bills,
      expenses,
      bankAccounts,
      leads,
      prs,
      pos,
      employeesCount,
      payrollRuns,
      skus,
      balances,
      projects,
    ] = await Promise.all([
      CoaAccount.countDocuments({ ...q, isActive: true }),
      computeFinancialStatements(q),
      SalesDocument.find({ ...q, docType: 'invoice', status: { $ne: 'cancelled' } }).select('grandTotal paidAmount balanceDue status issueDate dueDate docNumber customerName').lean(),
      VendorBill.find({ ...q, status: { $ne: 'cancelled' } }).select('grandTotal paidAmount balanceDue status billDate dueDate billNumber vendorName').lean(),
      CompanyExpense.find(q).select('category totalAmount status date').lean(),
      CompanyBankAccount.find({ ...q, isActive: true }).select('name currentBalance').lean(),
      CrmLead.find(q).select('stage expectedValue probabilityPct').lean(),
      PurchaseRequisition.countDocuments({ ...q, status: 'submitted' }),
      PurchaseOrder.find({ ...q, status: { $in: ['draft', 'approved', 'sent', 'partially_received'] } }).select('grandTotal status poNumber').lean(),
      EmployeeRecord.countDocuments({ ...q, status: { $in: ['active', 'on_leave'] } }),
      PayrollRun.find(q).sort({ year: -1, month: -1 }).limit(3).lean(),
      InventorySku.find({ ...q, isActive: true }).select('_id skuCode name reorderLevel').lean(),
      StockBalance.find(q).select('skuId quantity avgCost').lean(),
      CompanyProject.find({ ...q, status: { $in: ['planning', 'active', 'on_hold'] } }).select('name budget actualCost progressPct status').lean(),
    ]);

    const invoicedRevenue = round2(invoices.reduce((s, d) => s + (d.grandTotal || 0), 0));
    const collectedRevenue = round2(invoices.reduce((s, d) => s + (d.paidAmount || 0), 0));
    const accountsReceivable = round2(invoices.reduce((s, d) => s + (d.balanceDue || 0), 0));
    const accountsPayable = round2(bills.reduce((s, b) => s + (b.balanceDue || 0), 0));
    const billsTotal = round2(bills.reduce((s, b) => s + (b.grandTotal || 0), 0));
    const expensesTotal = round2(expenses.filter((e) => e.status !== 'rejected').reduce((s, e) => s + (e.totalAmount || 0), 0));
    const cashAndBank = round2(bankAccounts.reduce((s, a) => s + (a.currentBalance || 0), 0));
    const pipelineValue = round2(leads.filter((l) => !['won', 'lost'].includes(l.stage)).reduce((s, l) => s + (l.expectedValue || 0), 0));
    const weightedPipeline = round2(leads.filter((l) => !['won', 'lost'].includes(l.stage)).reduce((s, l) => s + ((l.expectedValue || 0) * ((l.probabilityPct || 0) / 100)), 0));

    // Stock valuation & low-stock alerts
    const qtyMap = new Map();
    let inventoryValue = 0;
    for (const b of balances) {
      const k = String(b.skuId);
      qtyMap.set(k, round2((qtyMap.get(k) || 0) + (b.quantity || 0)));
      inventoryValue = round2(inventoryValue + ((b.quantity || 0) * (b.avgCost || 0)));
    }
    const lowStockItems = skus.filter((s) => (qtyMap.get(String(s._id)) || 0) <= (s.reorderLevel || 0));

    // Monthly cashflow (last 6 months)
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      months.push({ key, label: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), revenue: 0, expense: 0 });
    }
    const byKey = new Map(months.map((m) => [m.key, m]));
    for (const inv of invoices) {
      if (!inv.issueDate) continue;
      const d = new Date(inv.issueDate);
      const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      if (byKey.has(k)) byKey.get(k).revenue = round2(byKey.get(k).revenue + (inv.grandTotal || 0));
    }
    for (const b of bills) {
      if (!b.billDate) continue;
      const d = new Date(b.billDate);
      const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      if (byKey.has(k)) byKey.get(k).expense = round2(byKey.get(k).expense + (b.grandTotal || 0));
    }
    for (const e of expenses) {
      if (!e.date || e.status === 'rejected') continue;
      const d = new Date(e.date);
      const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      if (byKey.has(k)) byKey.get(k).expense = round2(byKey.get(k).expense + (e.totalAmount || 0));
    }

    // Pipeline stage counts
    const stageCounts = { new: 0, contacted: 0, qualified: 0, proposal: 0, negotiation: 0, won: 0, lost: 0 };
    for (const l of leads) if (l.stage in stageCounts) stageCounts[l.stage] += 1;

    // Expense breakdown by category
    const catTotals = {};
    for (const e of expenses) {
      if (e.status === 'rejected') continue;
      const c = e.category || 'General';
      catTotals[c] = round2((catTotals[c] || 0) + (e.totalAmount || 0));
    }

    // Action Queue
    const today = new Date();
    const overdueInvoices = invoices.filter((i) => i.balanceDue > 0.01 && i.dueDate && new Date(i.dueDate) < today);
    const overdueBills = bills.filter((b) => b.balanceDue > 0.01 && b.dueDate && new Date(b.dueDate) < today);
    const pendingExpenses = expenses.filter((e) => e.status === 'submitted').length;
    const draftPayrolls = payrollRuns.filter((p) => p.status === 'draft').length;
    const actions = [];
    if (coaCount === 0) actions.push({ severity: 'high', title: 'Initialize Chart of Accounts', detail: 'Seed India GST-ready ledger accounts to enable auto-posting.', href: 'finance-erp.html' });
    if (overdueInvoices.length) actions.push({ severity: 'high', title: `${overdueInvoices.length} overdue invoice(s)`, detail: `₹${round2(overdueInvoices.reduce((s, i) => s + i.balanceDue, 0)).toLocaleString('en-IN')} waiting for collection.`, href: 'crm-sales.html' });
    if (overdueBills.length) actions.push({ severity: 'high', title: `${overdueBills.length} overdue vendor bill(s)`, detail: `₹${round2(overdueBills.reduce((s, b) => s + b.balanceDue, 0)).toLocaleString('en-IN')} payable.`, href: 'procurement.html' });
    if (prs > 0) actions.push({ severity: 'medium', title: `${prs} purchase requisition(s) awaiting approval`, detail: 'Convert approved requests to POs.', href: 'procurement.html' });
    if (pendingExpenses > 0) actions.push({ severity: 'medium', title: `${pendingExpenses} expense claim(s) submitted`, detail: 'Review and reimburse claims.', href: 'finance-erp.html' });
    if (draftPayrolls > 0) actions.push({ severity: 'medium', title: `${draftPayrolls} draft payroll run(s)`, detail: 'Approve and disburse monthly salaries.', href: 'payroll-hr.html' });
    if (lowStockItems.length > 0) actions.push({ severity: 'medium', title: `${lowStockItems.length} low-stock SKU(s)`, detail: lowStockItems.slice(0, 3).map((x) => x.name).join(', '), href: 'warehouse.html' });

    res.json({
      success: true,
      kpis: {
        coaConfigured: coaCount > 0,
        coaCount,
        invoicedRevenue,
        collectedRevenue,
        accountsReceivable,
        accountsPayable,
        billsTotal,
        expensesTotal,
        netProfit: statements.postedEntries > 0 ? statements.profitAndLoss.netProfit : round2(invoicedRevenue - billsTotal - expensesTotal),
        cashAndBank,
        pipelineValue,
        weightedPipeline,
        openPoCount: pos.length,
        openPoValue: round2(pos.reduce((s, p) => s + (p.grandTotal || 0), 0)),
        pendingRequisitions: prs,
        employeesCount,
        latestPayrollNet: payrollRuns[0]?.totalNet || 0,
        inventoryValue,
        lowStockCount: lowStockItems.length,
        activeProjects: projects.length,
      },
      charts: {
        monthlyCashflow: months,
        pipelineByStage: stageCounts,
        expenseByCategory: catTotals,
      },
      actions,
      recentPayroll: payrollRuns[0] || null,
      trialBalanceBalanced: statements.trialBalance.balanced,
      postedJournals: statements.postedEntries,
    });
  } catch (err) {
    console.error('GET /company/overview failed:', err);
    res.status(500).json({ success: false, message: 'Failed to load Company ERP overview' });
  }
});

router.use('/finance', require('./finance'));
router.use('/crm', require('./crm'));
router.use('/procurement', require('./procurement'));
router.use('/hrms', require('./hrms'));
router.use('/warehouse', require('./warehouse'));
router.use('/projects', require('./projects'));

module.exports = router;
