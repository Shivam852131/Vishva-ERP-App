const mongoose = require('mongoose');

const { Schema } = mongoose;
const oid = (ref) => ({ type: Schema.Types.ObjectId, ref });
const money = (def = 0) => ({ type: Number, default: def, min: 0 });

/* ── Shared Line-Item Sub-Schema (Sales / Procurement) ────────────────────── */
const lineItemSchema = new Schema({
  skuId: oid('InventorySku'),
  description: { type: String, required: true, trim: true, maxlength: 300 },
  hsnCode: { type: String, trim: true, maxlength: 24, default: '' },
  quantity: { type: Number, required: true, min: 0.001 },
  receivedQuantity: { type: Number, default: 0, min: 0 },
  unit: { type: String, trim: true, default: 'pcs', maxlength: 24 },
  unitPrice: { type: Number, required: true, min: 0 },
  discountPct: { type: Number, default: 0, min: 0, max: 100 },
  taxRatePct: { type: Number, default: 0, min: 0, max: 100 },
  taxableAmount: money(0),
  cgstAmount: money(0),
  sgstAmount: money(0),
  igstAmount: money(0),
  taxAmount: money(0),
  lineTotal: money(0),
}, { _id: true });

/* ── Atomic Document Sequence Counter ─────────────────────────────────────── */
const docSequenceSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  prefix: { type: String, required: true, trim: true },
  period: { type: String, required: true, trim: true },
  seq: { type: Number, default: 0 },
}, { timestamps: true });
docSequenceSchema.index({ collegeId: 1, prefix: 1, period: 1 }, { unique: true });

/* ══════════════════════════════════════════════════════════════════════════
   1. FINANCE & DOUBLE-ENTRY ACCOUNTING
   ══════════════════════════════════════════════════════════════════════════ */
const coaAccountSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  code: { type: String, required: true, trim: true, maxlength: 24 },
  name: { type: String, required: true, trim: true, maxlength: 140 },
  type: { type: String, required: true, enum: ['asset', 'liability', 'equity', 'revenue', 'expense'] },
  subType: { type: String, trim: true, maxlength: 60, default: '' },
  normalBalance: { type: String, required: true, enum: ['debit', 'credit'] },
  parentId: oid('CoaAccount'),
  description: { type: String, trim: true, maxlength: 300, default: '' },
  currency: { type: String, trim: true, default: 'INR', maxlength: 8 },
  isSystem: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
coaAccountSchema.index({ collegeId: 1, code: 1 }, { unique: true });
coaAccountSchema.index({ collegeId: 1, type: 1, isActive: 1 });

const journalLineSchema = new Schema({
  accountId: { ...oid('CoaAccount'), required: true },
  accountCode: { type: String, required: true, trim: true },
  accountName: { type: String, required: true, trim: true },
  description: { type: String, trim: true, maxlength: 240, default: '' },
  debit: { type: Number, default: 0, min: 0 },
  credit: { type: Number, default: 0, min: 0 },
}, { _id: false });

const journalEntrySchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  entryNumber: { type: String, required: true, trim: true },
  date: { type: Date, required: true, default: Date.now },
  memo: { type: String, required: true, trim: true, maxlength: 400 },
  referenceType: {
    type: String,
    enum: ['manual', 'sales_invoice', 'sales_payment', 'vendor_bill', 'vendor_payment', 'expense', 'payroll', 'reversal', 'opening'],
    default: 'manual',
  },
  referenceId: { type: Schema.Types.ObjectId, default: null },
  lines: { type: [journalLineSchema], default: [] },
  totalDebit: money(0),
  totalCredit: money(0),
  status: { type: String, enum: ['draft', 'posted', 'reversed'], default: 'draft' },
  reversedById: { ...oid('JournalEntry'), default: null },
  reversalOfId: { ...oid('JournalEntry'), default: null },
  postedAt: { type: Date, default: null },
  postedBy: oid('User'),
  createdBy: oid('User'),
}, { timestamps: true });
journalEntrySchema.index({ collegeId: 1, entryNumber: 1 }, { unique: true });
journalEntrySchema.index({ collegeId: 1, status: 1, date: -1 });
journalEntrySchema.index({ collegeId: 1, referenceType: 1, referenceId: 1 });

const companyTaxRateSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  code: { type: String, required: true, trim: true, maxlength: 24 },
  ratePct: { type: Number, required: true, min: 0, max: 100 },
  cgstPct: { type: Number, default: 0, min: 0, max: 100 },
  sgstPct: { type: Number, default: 0, min: 0, max: 100 },
  igstPct: { type: Number, default: 0, min: 0, max: 100 },
  hsnHint: { type: String, trim: true, maxlength: 120, default: '' },
  isDefault: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
companyTaxRateSchema.index({ collegeId: 1, code: 1 }, { unique: true });

const companyExpenseSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  expenseNumber: { type: String, required: true, trim: true },
  date: { type: Date, required: true, default: Date.now },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  department: { type: String, trim: true, maxlength: 80, default: '' },
  description: { type: String, required: true, trim: true, maxlength: 400 },
  vendorName: { type: String, trim: true, maxlength: 140, default: '' },
  amount: money(0),
  taxAmount: money(0),
  totalAmount: money(0),
  paymentMode: { type: String, enum: ['bank', 'cash', 'upi', 'card', 'other'], default: 'bank' },
  receiptRef: { type: String, trim: true, maxlength: 200, default: '' },
  status: { type: String, enum: ['draft', 'submitted', 'approved', 'rejected', 'paid'], default: 'submitted' },
  submittedBy: oid('User'),
  approvedBy: oid('User'),
  approvedAt: Date,
  paidAt: Date,
  remarks: { type: String, trim: true, maxlength: 300, default: '' },
  journalEntryId: oid('JournalEntry'),
}, { timestamps: true });
companyExpenseSchema.index({ collegeId: 1, expenseNumber: 1 }, { unique: true });
companyExpenseSchema.index({ collegeId: 1, status: 1, date: -1 });

const companyBankAccountSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  bankName: { type: String, required: true, trim: true, maxlength: 120 },
  accountLast4: { type: String, trim: true, maxlength: 8, default: '' },
  ifsc: { type: String, trim: true, maxlength: 24, default: '' },
  accountType: { type: String, enum: ['current', 'savings', 'cash', 'overdraft'], default: 'current' },
  currency: { type: String, default: 'INR', maxlength: 8 },
  openingBalance: { type: Number, default: 0 },
  currentBalance: { type: Number, default: 0 },
  coaAccountId: oid('CoaAccount'),
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
companyBankAccountSchema.index({ collegeId: 1, isActive: 1 });

const bankTransactionSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  bankAccountId: { ...oid('CompanyBankAccount'), required: true },
  date: { type: Date, required: true, default: Date.now },
  type: { type: String, enum: ['deposit', 'withdrawal'], required: true },
  amount: money(0),
  description: { type: String, required: true, trim: true, maxlength: 240 },
  reference: { type: String, trim: true, maxlength: 120, default: '' },
  reconciled: { type: Boolean, default: false },
  reconciledAt: Date,
  reconciledBy: oid('User'),
  createdBy: oid('User'),
}, { timestamps: true });
bankTransactionSchema.index({ collegeId: 1, bankAccountId: 1, date: -1 });

/* ══════════════════════════════════════════════════════════════════════════
   2. CRM, SALES & INVOICING
   ══════════════════════════════════════════════════════════════════════════ */
const crmLeadSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  company: { type: String, trim: true, maxlength: 160, default: '' },
  contactName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 32, default: '' },
  source: { type: String, enum: ['website', 'referral', 'campaign', 'cold_call', 'event', 'partner', 'other'], default: 'website' },
  stage: { type: String, enum: ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost'], default: 'new' },
  expectedValue: money(0),
  probabilityPct: { type: Number, default: 20, min: 0, max: 100 },
  expectedCloseDate: Date,
  ownerId: oid('User'),
  customerId: oid('Customer'),
  notes: [{
    text: { type: String, required: true, trim: true, maxlength: 600 },
    authorName: { type: String, trim: true, default: '' },
    createdAt: { type: Date, default: Date.now },
  }],
  lostReason: { type: String, trim: true, maxlength: 240, default: '' },
}, { timestamps: true });
crmLeadSchema.index({ collegeId: 1, stage: 1, updatedAt: -1 });

const customerSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  code: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  company: { type: String, trim: true, maxlength: 160, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 32, default: '' },
  gstin: { type: String, trim: true, uppercase: true, maxlength: 24, default: '' },
  billingAddress: { type: String, trim: true, maxlength: 400, default: '' },
  shippingAddress: { type: String, trim: true, maxlength: 400, default: '' },
  stateCode: { type: String, trim: true, maxlength: 8, default: '' },
  paymentTermsDays: { type: Number, default: 30, min: 0, max: 365 },
  creditLimit: money(0),
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  createdBy: oid('User'),
}, { timestamps: true });
customerSchema.index({ collegeId: 1, code: 1 }, { unique: true });
customerSchema.index({ collegeId: 1, status: 1 });

const salesDocumentSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  docType: { type: String, enum: ['quotation', 'sales_order', 'invoice'], required: true },
  docNumber: { type: String, required: true, trim: true },
  customerId: { ...oid('Customer'), required: true },
  customerName: { type: String, trim: true, default: '' },
  issueDate: { type: Date, default: Date.now },
  dueDate: Date,
  taxMode: { type: String, enum: ['intrastate', 'interstate'], default: 'intrastate' },
  lines: { type: [lineItemSchema], default: [] },
  subtotal: money(0),
  discountTotal: money(0),
  cgstTotal: money(0),
  sgstTotal: money(0),
  igstTotal: money(0),
  taxTotal: money(0),
  roundOff: { type: Number, default: 0 },
  grandTotal: money(0),
  paidAmount: money(0),
  balanceDue: money(0),
  status: {
    type: String,
    enum: ['draft', 'sent', 'accepted', 'confirmed', 'posted', 'partial', 'paid', 'overdue', 'cancelled'],
    default: 'draft',
  },
  sourceDocId: oid('SalesDocument'),
  projectId: oid('CompanyProject'),
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  payments: [{
    amount: money(0),
    date: { type: Date, default: Date.now },
    mode: { type: String, enum: ['bank', 'upi', 'cash', 'card', 'cheque', 'online'], default: 'bank' },
    reference: { type: String, trim: true, maxlength: 120, default: '' },
    recordedBy: oid('User'),
    journalEntryId: oid('JournalEntry'),
  }],
  journalEntryId: oid('JournalEntry'),
  createdBy: oid('User'),
}, { timestamps: true });
salesDocumentSchema.index({ collegeId: 1, docNumber: 1 }, { unique: true });
salesDocumentSchema.index({ collegeId: 1, docType: 1, status: 1, dueDate: 1 });
salesDocumentSchema.index({ collegeId: 1, customerId: 1 });

/* ══════════════════════════════════════════════════════════════════════════
   3. PROCUREMENT & SUPPLY CHAIN
   ══════════════════════════════════════════════════════════════════════════ */
const vendorSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  code: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  category: { type: String, trim: true, maxlength: 80, default: 'General' },
  contactPerson: { type: String, trim: true, maxlength: 120, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 32, default: '' },
  gstin: { type: String, trim: true, uppercase: true, maxlength: 24, default: '' },
  pan: { type: String, trim: true, uppercase: true, maxlength: 16, default: '' },
  address: { type: String, trim: true, maxlength: 400, default: '' },
  bankName: { type: String, trim: true, maxlength: 120, default: '' },
  bankLast4: { type: String, trim: true, maxlength: 8, default: '' },
  ifsc: { type: String, trim: true, maxlength: 24, default: '' },
  paymentTermsDays: { type: Number, default: 30, min: 0, max: 365 },
  rating: { type: Number, default: 4, min: 1, max: 5 },
  status: { type: String, enum: ['active', 'blocked', 'inactive'], default: 'active' },
  createdBy: oid('User'),
}, { timestamps: true });
vendorSchema.index({ collegeId: 1, code: 1 }, { unique: true });
vendorSchema.index({ collegeId: 1, status: 1 });

const purchaseRequisitionSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  prNumber: { type: String, required: true, trim: true },
  department: { type: String, trim: true, maxlength: 80, default: 'Operations' },
  urgency: { type: String, enum: ['low', 'normal', 'high', 'critical'], default: 'normal' },
  neededBy: Date,
  reason: { type: String, trim: true, maxlength: 400, default: '' },
  lines: { type: [lineItemSchema], default: [] },
  estimatedTotal: money(0),
  status: { type: String, enum: ['draft', 'submitted', 'approved', 'rejected', 'converted'], default: 'submitted' },
  requestedBy: oid('User'),
  approvedBy: oid('User'),
  approvedAt: Date,
  remarks: { type: String, trim: true, maxlength: 300, default: '' },
  poId: oid('PurchaseOrder'),
}, { timestamps: true });
purchaseRequisitionSchema.index({ collegeId: 1, prNumber: 1 }, { unique: true });
purchaseRequisitionSchema.index({ collegeId: 1, status: 1, createdAt: -1 });

const purchaseOrderSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  poNumber: { type: String, required: true, trim: true },
  vendorId: { ...oid('Vendor'), required: true },
  vendorName: { type: String, trim: true, default: '' },
  warehouseId: oid('Warehouse'),
  prId: oid('PurchaseRequisition'),
  orderDate: { type: Date, default: Date.now },
  expectedDate: Date,
  taxMode: { type: String, enum: ['intrastate', 'interstate'], default: 'intrastate' },
  lines: { type: [lineItemSchema], default: [] },
  subtotal: money(0),
  discountTotal: money(0),
  cgstTotal: money(0),
  sgstTotal: money(0),
  igstTotal: money(0),
  taxTotal: money(0),
  roundOff: { type: Number, default: 0 },
  grandTotal: money(0),
  status: { type: String, enum: ['draft', 'approved', 'sent', 'partially_received', 'received', 'cancelled'], default: 'draft' },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  approvedBy: oid('User'),
  approvedAt: Date,
  createdBy: oid('User'),
}, { timestamps: true });
purchaseOrderSchema.index({ collegeId: 1, poNumber: 1 }, { unique: true });
purchaseOrderSchema.index({ collegeId: 1, status: 1, orderDate: -1 });

const goodsReceiptSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  grnNumber: { type: String, required: true, trim: true },
  poId: { ...oid('PurchaseOrder'), required: true },
  poNumber: { type: String, trim: true, default: '' },
  vendorId: oid('Vendor'),
  warehouseId: oid('Warehouse'),
  receivedDate: { type: Date, default: Date.now },
  challanNo: { type: String, trim: true, maxlength: 80, default: '' },
  items: [{
    poLineId: Schema.Types.ObjectId,
    skuId: oid('InventorySku'),
    description: { type: String, trim: true, default: '' },
    receivedQty: { type: Number, required: true, min: 0.001 },
    unitCost: money(0),
  }],
  notes: { type: String, trim: true, maxlength: 400, default: '' },
  receivedBy: oid('User'),
}, { timestamps: true });
goodsReceiptSchema.index({ collegeId: 1, grnNumber: 1 }, { unique: true });
goodsReceiptSchema.index({ collegeId: 1, poId: 1 });

const vendorBillSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  billNumber: { type: String, required: true, trim: true },
  vendorInvoiceNo: { type: String, trim: true, maxlength: 80, default: '' },
  vendorId: { ...oid('Vendor'), required: true },
  vendorName: { type: String, trim: true, default: '' },
  poId: oid('PurchaseOrder'),
  billDate: { type: Date, default: Date.now },
  dueDate: Date,
  taxMode: { type: String, enum: ['intrastate', 'interstate'], default: 'intrastate' },
  lines: { type: [lineItemSchema], default: [] },
  subtotal: money(0),
  discountTotal: money(0),
  cgstTotal: money(0),
  sgstTotal: money(0),
  igstTotal: money(0),
  taxTotal: money(0),
  roundOff: { type: Number, default: 0 },
  grandTotal: money(0),
  paidAmount: money(0),
  balanceDue: money(0),
  status: { type: String, enum: ['draft', 'approved', 'partial', 'paid', 'cancelled'], default: 'draft' },
  payments: [{
    amount: money(0),
    date: { type: Date, default: Date.now },
    mode: { type: String, enum: ['bank', 'upi', 'cash', 'card', 'cheque'], default: 'bank' },
    reference: { type: String, trim: true, maxlength: 120, default: '' },
    recordedBy: oid('User'),
    journalEntryId: oid('JournalEntry'),
  }],
  journalEntryId: oid('JournalEntry'),
  createdBy: oid('User'),
}, { timestamps: true });
vendorBillSchema.index({ collegeId: 1, billNumber: 1 }, { unique: true });
vendorBillSchema.index({ collegeId: 1, status: 1, dueDate: 1 });

/* ══════════════════════════════════════════════════════════════════════════
   4. ENTERPRISE HRMS, PAYROLL & RECRUITMENT
   ══════════════════════════════════════════════════════════════════════════ */
const companyDepartmentSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  code: { type: String, required: true, trim: true, maxlength: 24 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  costCenter: { type: String, trim: true, maxlength: 40, default: '' },
  headName: { type: String, trim: true, maxlength: 120, default: '' },
  annualBudget: money(0),
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
companyDepartmentSchema.index({ collegeId: 1, code: 1 }, { unique: true });

const salaryStructureSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  basicPct: { type: Number, default: 50, min: 0, max: 100 },
  hraPct: { type: Number, default: 25, min: 0, max: 100 },
  allowancePct: { type: Number, default: 25, min: 0, max: 100 },
  pfEmployeePct: { type: Number, default: 12, min: 0, max: 50 },
  esiPct: { type: Number, default: 0.75, min: 0, max: 15 },
  professionalTax: money(200),
  tdsPct: { type: Number, default: 0, min: 0, max: 50 },
  isDefault: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
salaryStructureSchema.index({ collegeId: 1, name: 1 }, { unique: true });

const employeeRecordSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  employeeCode: { type: String, required: true, trim: true },
  userId: oid('User'),
  name: { type: String, required: true, trim: true, maxlength: 140 },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 32, default: '' },
  departmentId: oid('CompanyDepartment'),
  departmentName: { type: String, trim: true, maxlength: 120, default: 'General' },
  designation: { type: String, trim: true, maxlength: 120, default: 'Staff' },
  employmentType: { type: String, enum: ['full_time', 'part_time', 'contract', 'intern'], default: 'full_time' },
  joiningDate: { type: Date, default: Date.now },
  monthlyGross: money(0),
  salaryStructureId: oid('SalaryStructure'),
  bankName: { type: String, trim: true, maxlength: 120, default: '' },
  bankLast4: { type: String, trim: true, maxlength: 8, default: '' },
  panMasked: { type: String, trim: true, maxlength: 16, default: '' },
  uan: { type: String, trim: true, maxlength: 24, default: '' },
  status: { type: String, enum: ['active', 'on_leave', 'resigned', 'terminated'], default: 'active' },
  createdBy: oid('User'),
}, { timestamps: true });
employeeRecordSchema.index({ collegeId: 1, employeeCode: 1 }, { unique: true });
employeeRecordSchema.index({ collegeId: 1, status: 1 });
employeeRecordSchema.index({ collegeId: 1, userId: 1 });

const payrollRunSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  runNumber: { type: String, required: true, trim: true },
  month: { type: Number, required: true, min: 1, max: 12 },
  year: { type: Number, required: true, min: 2020, max: 2100 },
  employeeCount: { type: Number, default: 0 },
  totalGross: money(0),
  totalDeductions: money(0),
  totalNet: money(0),
  status: { type: String, enum: ['draft', 'approved', 'paid'], default: 'draft' },
  approvedBy: oid('User'),
  approvedAt: Date,
  paidAt: Date,
  journalEntryId: oid('JournalEntry'),
  createdBy: oid('User'),
}, { timestamps: true });
payrollRunSchema.index({ collegeId: 1, month: 1, year: 1 }, { unique: true });

const payslipSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  payrollRunId: { ...oid('PayrollRun'), required: true },
  employeeId: { ...oid('EmployeeRecord'), required: true },
  userId: oid('User'),
  employeeCode: { type: String, default: '' },
  employeeName: { type: String, required: true },
  departmentName: { type: String, default: '' },
  designation: { type: String, default: '' },
  month: { type: Number, required: true },
  year: { type: Number, required: true },
  workingDays: { type: Number, default: 30 },
  lopDays: { type: Number, default: 0, min: 0 },
  basic: money(0),
  hra: money(0),
  allowances: money(0),
  bonus: money(0),
  grossEarnings: money(0),
  pf: money(0),
  esi: money(0),
  professionalTax: money(0),
  tds: money(0),
  lopDeduction: money(0),
  otherDeduction: money(0),
  totalDeductions: money(0),
  netPay: money(0),
  status: { type: String, enum: ['draft', 'approved', 'paid'], default: 'draft' },
}, { timestamps: true });
payslipSchema.index({ collegeId: 1, payrollRunId: 1, employeeId: 1 }, { unique: true });
payslipSchema.index({ collegeId: 1, userId: 1, year: -1, month: -1 });

const jobOpeningSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  departmentName: { type: String, trim: true, maxlength: 120, default: '' },
  location: { type: String, trim: true, maxlength: 120, default: 'On-site' },
  employmentType: { type: String, enum: ['full_time', 'part_time', 'contract', 'intern'], default: 'full_time' },
  openings: { type: Number, default: 1, min: 1 },
  ctcRange: { type: String, trim: true, maxlength: 80, default: '' },
  description: { type: String, trim: true, maxlength: 1500, default: '' },
  status: { type: String, enum: ['open', 'on_hold', 'closed'], default: 'open' },
  createdBy: oid('User'),
}, { timestamps: true });
jobOpeningSchema.index({ collegeId: 1, status: 1 });

const jobApplicantSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  jobOpeningId: { ...oid('JobOpening'), required: true },
  name: { type: String, required: true, trim: true, maxlength: 140 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, trim: true, maxlength: 32, default: '' },
  experienceYears: { type: Number, default: 0, min: 0 },
  expectedCtc: { type: String, trim: true, maxlength: 60, default: '' },
  resumeUrl: { type: String, trim: true, maxlength: 500, default: '' },
  stage: { type: String, enum: ['applied', 'screening', 'interview', 'offered', 'hired', 'rejected'], default: 'applied' },
  rating: { type: Number, default: 3, min: 1, max: 5 },
  notes: { type: String, trim: true, maxlength: 600, default: '' },
}, { timestamps: true });
jobApplicantSchema.index({ collegeId: 1, jobOpeningId: 1, stage: 1 });

/* ══════════════════════════════════════════════════════════════════════════
   5. MULTI-WAREHOUSE INVENTORY & STOCK LEDGER
   ══════════════════════════════════════════════════════════════════════════ */
const warehouseSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  code: { type: String, required: true, trim: true, maxlength: 24 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, enum: ['central', 'branch', 'lab', 'store', 'transit'], default: 'central' },
  location: { type: String, trim: true, maxlength: 240, default: '' },
  managerName: { type: String, trim: true, maxlength: 120, default: '' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
warehouseSchema.index({ collegeId: 1, code: 1 }, { unique: true });

const inventorySkuSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  skuCode: { type: String, required: true, trim: true, maxlength: 40 },
  barcode: { type: String, trim: true, maxlength: 64, default: '' },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  category: { type: String, trim: true, maxlength: 80, default: 'General' },
  unit: { type: String, trim: true, maxlength: 24, default: 'pcs' },
  hsnCode: { type: String, trim: true, maxlength: 24, default: '' },
  costPrice: money(0),
  sellingPrice: money(0),
  reorderLevel: { type: Number, default: 5, min: 0 },
  taxRatePct: { type: Number, default: 18, min: 0, max: 100 },
  defaultWarehouseId: oid('Warehouse'),
  isActive: { type: Boolean, default: true },
}, { timestamps: true });
inventorySkuSchema.index({ collegeId: 1, skuCode: 1 }, { unique: true });
inventorySkuSchema.index({ collegeId: 1, category: 1, isActive: 1 });

const stockBalanceSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  skuId: { ...oid('InventorySku'), required: true },
  warehouseId: { ...oid('Warehouse'), required: true },
  quantity: { type: Number, default: 0 },
  avgCost: money(0),
}, { timestamps: true });
stockBalanceSchema.index({ collegeId: 1, skuId: 1, warehouseId: 1 }, { unique: true });

const stockMovementSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  skuId: { ...oid('InventorySku'), required: true },
  warehouseId: { ...oid('Warehouse'), required: true },
  type: { type: String, enum: ['in', 'out', 'adjustment', 'transfer_in', 'transfer_out', 'grn'], required: true },
  quantityDelta: { type: Number, required: true },
  balanceAfter: { type: Number, required: true },
  unitCost: money(0),
  referenceType: { type: String, trim: true, default: 'manual' },
  referenceId: { type: Schema.Types.ObjectId, default: null },
  note: { type: String, trim: true, maxlength: 300, default: '' },
  createdBy: oid('User'),
}, { timestamps: true });
stockMovementSchema.index({ collegeId: 1, skuId: 1, createdAt: -1 });
stockMovementSchema.index({ collegeId: 1, warehouseId: 1, createdAt: -1 });

/* ══════════════════════════════════════════════════════════════════════════
   6. PROJECTS, TASKS & TIMESHEETS
   ══════════════════════════════════════════════════════════════════════════ */
const companyProjectSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  code: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  customerId: oid('Customer'),
  customerName: { type: String, trim: true, default: '' },
  managerId: oid('User'),
  managerName: { type: String, trim: true, default: '' },
  startDate: { type: Date, default: Date.now },
  endDate: Date,
  budget: money(0),
  billedAmount: money(0),
  actualCost: money(0),
  loggedHours: { type: Number, default: 0, min: 0 },
  progressPct: { type: Number, default: 0, min: 0, max: 100 },
  status: { type: String, enum: ['planning', 'active', 'on_hold', 'completed', 'cancelled'], default: 'active' },
  priority: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
  createdBy: oid('User'),
}, { timestamps: true });
companyProjectSchema.index({ collegeId: 1, code: 1 }, { unique: true });
companyProjectSchema.index({ collegeId: 1, status: 1 });

const projectTaskSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  projectId: { ...oid('CompanyProject'), required: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, trim: true, maxlength: 800, default: '' },
  assigneeId: oid('User'),
  assigneeName: { type: String, trim: true, default: '' },
  status: { type: String, enum: ['todo', 'in_progress', 'review', 'done'], default: 'todo' },
  priority: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
  dueDate: Date,
  estimatedHours: { type: Number, default: 0, min: 0 },
  loggedHours: { type: Number, default: 0, min: 0 },
  createdBy: oid('User'),
}, { timestamps: true });
projectTaskSchema.index({ collegeId: 1, projectId: 1, status: 1 });

const projectTimesheetSchema = new Schema({
  collegeId: { ...oid('College'), required: true },
  projectId: { ...oid('CompanyProject'), required: true },
  taskId: oid('ProjectTask'),
  userId: { ...oid('User'), required: true },
  userName: { type: String, trim: true, default: '' },
  date: { type: Date, required: true, default: Date.now },
  hours: { type: Number, required: true, min: 0.25, max: 24 },
  billable: { type: Boolean, default: true },
  hourlyRate: money(0),
  costAmount: money(0),
  description: { type: String, trim: true, maxlength: 300, default: '' },
  status: { type: String, enum: ['submitted', 'approved', 'rejected'], default: 'submitted' },
  approvedBy: oid('User'),
  approvedAt: Date,
}, { timestamps: true });
projectTimesheetSchema.index({ collegeId: 1, projectId: 1, date: -1 });
projectTimesheetSchema.index({ collegeId: 1, userId: 1, date: -1 });

module.exports = {
  DocSequence: mongoose.model('DocSequence', docSequenceSchema),
  CoaAccount: mongoose.model('CoaAccount', coaAccountSchema),
  JournalEntry: mongoose.model('JournalEntry', journalEntrySchema),
  CompanyTaxRate: mongoose.model('CompanyTaxRate', companyTaxRateSchema),
  CompanyExpense: mongoose.model('CompanyExpense', companyExpenseSchema),
  CompanyBankAccount: mongoose.model('CompanyBankAccount', companyBankAccountSchema),
  BankTransaction: mongoose.model('BankTransaction', bankTransactionSchema),
  CrmLead: mongoose.model('CrmLead', crmLeadSchema),
  Customer: mongoose.model('Customer', customerSchema),
  SalesDocument: mongoose.model('SalesDocument', salesDocumentSchema),
  Vendor: mongoose.model('Vendor', vendorSchema),
  PurchaseRequisition: mongoose.model('PurchaseRequisition', purchaseRequisitionSchema),
  PurchaseOrder: mongoose.model('PurchaseOrder', purchaseOrderSchema),
  GoodsReceipt: mongoose.model('GoodsReceipt', goodsReceiptSchema),
  VendorBill: mongoose.model('VendorBill', vendorBillSchema),
  CompanyDepartment: mongoose.model('CompanyDepartment', companyDepartmentSchema),
  SalaryStructure: mongoose.model('SalaryStructure', salaryStructureSchema),
  EmployeeRecord: mongoose.model('EmployeeRecord', employeeRecordSchema),
  PayrollRun: mongoose.model('PayrollRun', payrollRunSchema),
  Payslip: mongoose.model('Payslip', payslipSchema),
  JobOpening: mongoose.model('JobOpening', jobOpeningSchema),
  JobApplicant: mongoose.model('JobApplicant', jobApplicantSchema),
  Warehouse: mongoose.model('Warehouse', warehouseSchema),
  InventorySku: mongoose.model('InventorySku', inventorySkuSchema),
  StockBalance: mongoose.model('StockBalance', stockBalanceSchema),
  StockMovement: mongoose.model('StockMovement', stockMovementSchema),
  CompanyProject: mongoose.model('CompanyProject', companyProjectSchema),
  ProjectTask: mongoose.model('ProjectTask', projectTaskSchema),
  ProjectTimesheet: mongoose.model('ProjectTimesheet', projectTimesheetSchema),
};
