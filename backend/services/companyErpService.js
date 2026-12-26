const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const { neutralizeCsvFormulas } = require('../middleware/upload');
const { collegeFilter, isSuperAdmin, toObjectId } = require('../middleware/rbac');
const {
  DocSequence,
  CoaAccount,
  JournalEntry,
  CompanyTaxRate,
  StockBalance,
  StockMovement,
} = require('../models/CompanyErp');

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const toSafeNum = (value, { min = 0, max = 1e12, fallback = 0 } = {}) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

/**
 * Resolve tenant scope for read queries (fail-closed for non-superadmins).
 */
const tenantMatch = (req) => collegeFilter(req);

/**
 * Compose regex/search `$or` clauses WITHOUT ever overwriting `collegeFilter`'s `$or` tenant guard.
 */
const applySearchFilter = (filter, searchClauses) => {
  if (!Array.isArray(searchClauses) || searchClauses.length === 0) return filter;
  if (filter.$or) {
    const existingOr = filter.$or;
    delete filter.$or;
    filter.$and = [...(filter.$and || []), { $or: existingOr }, { $or: searchClauses }];
    return filter;
  }
  filter.$or = searchClauses;
  return filter;
};

/**
 * Resolve required collegeId ObjectId for write operations.
 */
const requireTenantForWrite = (req) => {
  const raw = isSuperAdmin(req.user)
    ? (req.body?.collegeId || req.query?.collegeId || req.collegeId || req.user?.collegeId)
    : (req.collegeId || req.user?.collegeId || req.userCollegeId);
  const oid = toObjectId(raw);
  if (!oid) {
    const err = new Error('A valid collegeId / tenant workspace is required for this operation.');
    err.statusCode = 400;
    throw err;
  }
  return oid;
};

/**
 * Verify a referenced document ID belongs strictly to the target tenant workspace.
 */
const assertTenantDoc = async (Model, rawId, collegeId, label, extraFilter = {}) => {
  if (rawId === undefined || rawId === null || rawId === '') return null;
  const oid = toObjectId(rawId);
  if (!oid) {
    const err = new Error(`Invalid ${label} ID.`);
    err.statusCode = 400;
    throw err;
  }
  const doc = await Model.findOne({ _id: oid, collegeId, ...extraFilter }).lean();
  if (!doc) {
    const err = new Error(`${label} not found in this workspace.`);
    err.statusCode = 404;
    throw err;
  }
  return doc;
};

/**
 * Atomic per-tenant monthly document sequence number generator.
 * Example: JE-202612-0001
 */
const nextDocNumber = async (collegeId, prefix) => {
  const now = new Date();
  const period = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const doc = await DocSequence.findOneAndUpdate(
    { collegeId, prefix, period },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return `${prefix}-${period}-${String(doc.seq).padStart(4, '0')}`;
};

/**
 * Server-authoritative line-item pricing and India GST calculation.
 */
const computeLineTotals = (rawLines = [], taxMode = 'intrastate') => {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    const err = new Error('At least one line item is required.');
    err.statusCode = 400;
    throw err;
  }

  let subtotal = 0;
  let discountTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  const lines = rawLines.map((line) => {
    const description = String(line.description || '').trim().slice(0, 300);
    if (!description) {
      const err = new Error('Each line item requires a description.');
      err.statusCode = 400;
      throw err;
    }
    const quantity = toSafeNum(line.quantity, { min: 0.001, max: 1e7, fallback: 0 });
    const unitPrice = toSafeNum(line.unitPrice, { min: 0, max: 1e10, fallback: 0 });
    const discountPct = toSafeNum(line.discountPct, { min: 0, max: 100, fallback: 0 });
    const taxRatePct = toSafeNum(line.taxRatePct, { min: 0, max: 100, fallback: 0 });
    if (quantity <= 0) {
      const err = new Error('Line quantity must be greater than zero.');
      err.statusCode = 400;
      throw err;
    }

    const gross = round2(quantity * unitPrice);
    const disc = round2(gross * (discountPct / 100));
    const taxable = round2(Math.max(0, gross - disc));
    const taxAmount = round2(taxable * (taxRatePct / 100));
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    if (taxMode === 'interstate') {
      igst = taxAmount;
    } else {
      cgst = round2(taxAmount / 2);
      sgst = round2(taxAmount - cgst);
    }

    subtotal = round2(subtotal + gross);
    discountTotal = round2(discountTotal + disc);
    cgstTotal = round2(cgstTotal + cgst);
    sgstTotal = round2(sgstTotal + sgst);
    igstTotal = round2(igstTotal + igst);

    return {
      skuId: toObjectId(line.skuId) || undefined,
      description,
      hsnCode: String(line.hsnCode || '').trim().slice(0, 24),
      quantity: round2(quantity),
      receivedQuantity: toSafeNum(line.receivedQuantity, { min: 0, max: 1e7, fallback: 0 }),
      unit: String(line.unit || 'pcs').trim().slice(0, 24),
      unitPrice: round2(unitPrice),
      discountPct: round2(discountPct),
      taxRatePct: round2(taxRatePct),
      taxableAmount: taxable,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      taxAmount,
      lineTotal: round2(taxable + taxAmount),
    };
  });

  const taxTotal = round2(cgstTotal + sgstTotal + igstTotal);
  const rawGrand = round2(subtotal - discountTotal + taxTotal);
  const grandTotal = Math.round(rawGrand);
  const roundOff = round2(grandTotal - rawGrand);

  return {
    lines,
    subtotal,
    discountTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    roundOff,
    grandTotal,
  };
};

/**
 * Pure server-side double-entry journal validation.
 */
const validateJournalLines = (lines = []) => {
  if (!Array.isArray(lines) || lines.length < 2) {
    return { valid: false, totalDebit: 0, totalCredit: 0, error: 'A journal entry requires at least two lines.' };
  }

  let totalDebit = 0;
  let totalCredit = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const debit = round2(toSafeNum(lines[i].debit, { min: 0, max: 1e12, fallback: 0 }));
    const credit = round2(toSafeNum(lines[i].credit, { min: 0, max: 1e12, fallback: 0 }));
    if (debit > 0 && credit > 0) {
      return { valid: false, totalDebit, totalCredit, error: `Line ${i + 1} cannot have both debit and credit values.` };
    }
    if (debit === 0 && credit === 0) {
      return { valid: false, totalDebit, totalCredit, error: `Line ${i + 1} must have a positive debit or credit amount.` };
    }
    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);
  }

  if (Math.abs(totalDebit - totalCredit) >= 0.005) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      error: `Journal is unbalanced: debits (${totalDebit.toFixed(2)}) != credits (${totalCredit.toFixed(2)}).`,
    };
  }
  return { valid: true, totalDebit, totalCredit, error: null };
};

/**
 * Pure server-side payroll calculation per employee.
 */
const computePayrollLine = ({
  monthlyGross = 0,
  structure = {},
  lopDays = 0,
  workingDays = 30,
  bonus = 0,
  otherDeduction = 0,
}) => {
  const safeGrossBase = toSafeNum(monthlyGross, { min: 0, max: 1e9, fallback: 0 });
  const days = Math.max(1, toSafeNum(workingDays, { min: 1, max: 31, fallback: 30 }));
  const lop = toSafeNum(lopDays, { min: 0, max: days, fallback: 0 });
  const basicPct = toSafeNum(structure?.basicPct, { min: 0, max: 100, fallback: 50 });
  const hraPct = toSafeNum(structure?.hraPct, { min: 0, max: 100, fallback: 25 });
  const pfPct = toSafeNum(structure?.pfEmployeePct, { min: 0, max: 50, fallback: 12 });
  const esiPct = toSafeNum(structure?.esiPct, { min: 0, max: 15, fallback: 0.75 });
  const ptFlat = toSafeNum(structure?.professionalTax, { min: 0, max: 10000, fallback: 200 });
  const tdsPct = toSafeNum(structure?.tdsPct, { min: 0, max: 50, fallback: 0 });
  const bonusAmt = round2(toSafeNum(bonus, { min: 0, max: 1e8, fallback: 0 }));
  const otherDed = round2(toSafeNum(otherDeduction, { min: 0, max: 1e8, fallback: 0 }));

  const basic = round2(safeGrossBase * (basicPct / 100));
  const hra = round2(safeGrossBase * (hraPct / 100));
  const allowances = round2(Math.max(0, safeGrossBase - basic - hra));
  const grossEarnings = round2(basic + hra + allowances + bonusAmt);

  const lopDeduction = round2((safeGrossBase / days) * lop);
  const pf = round2(Math.min(basic, 15000) * (pfPct / 100));
  const esi = safeGrossBase <= 21000 ? round2(safeGrossBase * (esiPct / 100)) : 0;
  const professionalTax = safeGrossBase >= 15000 ? round2(ptFlat) : 0;
  const tds = round2(grossEarnings * (tdsPct / 100));
  const totalDeductions = round2(pf + esi + professionalTax + tds + lopDeduction + otherDed);
  const netPay = round2(Math.max(0, grossEarnings - totalDeductions));

  return {
    workingDays: days,
    lopDays: lop,
    basic,
    hra,
    allowances,
    bonus: bonusAmt,
    grossEarnings,
    pf,
    esi,
    professionalTax,
    tds,
    lopDeduction,
    otherDeduction: otherDed,
    totalDeductions,
    netPay,
  };
};

/* ── Standard India GST-Ready Chart of Accounts ───────────────────────────── */
const STANDARD_COA = [
  { code: '1000', name: 'Cash in Hand', type: 'asset', subType: 'Current Asset', normalBalance: 'debit' },
  { code: '1010', name: 'Bank Operating Account', type: 'asset', subType: 'Current Asset', normalBalance: 'debit' },
  { code: '1100', name: 'Accounts Receivable', type: 'asset', subType: 'Current Asset', normalBalance: 'debit' },
  { code: '1200', name: 'Inventory Asset', type: 'asset', subType: 'Current Asset', normalBalance: 'debit' },
  { code: '1300', name: 'Input GST Receivable', type: 'asset', subType: 'Tax Asset', normalBalance: 'debit' },
  { code: '1500', name: 'Fixed Assets & Equipment', type: 'asset', subType: 'Non-Current Asset', normalBalance: 'debit' },
  { code: '2000', name: 'Accounts Payable', type: 'liability', subType: 'Current Liability', normalBalance: 'credit' },
  { code: '2100', name: 'Output GST Payable', type: 'liability', subType: 'Tax Liability', normalBalance: 'credit' },
  { code: '2200', name: 'Salaries & Statutory Payable', type: 'liability', subType: 'Current Liability', normalBalance: 'credit' },
  { code: '3000', name: 'Owner / Institutional Capital', type: 'equity', subType: 'Equity', normalBalance: 'credit' },
  { code: '3100', name: 'Retained Earnings', type: 'equity', subType: 'Equity', normalBalance: 'credit' },
  { code: '4000', name: 'Sales & Service Revenue', type: 'revenue', subType: 'Operating Revenue', normalBalance: 'credit' },
  { code: '4100', name: 'Other Income', type: 'revenue', subType: 'Other Revenue', normalBalance: 'credit' },
  { code: '5000', name: 'Cost of Goods & Procurement', type: 'expense', subType: 'Direct Cost', normalBalance: 'debit' },
  { code: '5100', name: 'Salaries & Payroll Expense', type: 'expense', subType: 'Operating Expense', normalBalance: 'debit' },
  { code: '5200', name: 'Rent & Facilities', type: 'expense', subType: 'Operating Expense', normalBalance: 'debit' },
  { code: '5300', name: 'Utilities & Internet', type: 'expense', subType: 'Operating Expense', normalBalance: 'debit' },
  { code: '5400', name: 'IT, Cloud & Software', type: 'expense', subType: 'Operating Expense', normalBalance: 'debit' },
  { code: '5500', name: 'Travel & Reimbursement', type: 'expense', subType: 'Operating Expense', normalBalance: 'debit' },
  { code: '5600', name: 'Marketing & Outreach', type: 'expense', subType: 'Operating Expense', normalBalance: 'debit' },
  { code: '5900', name: 'General & Admin Expense', type: 'expense', subType: 'Operating Expense', normalBalance: 'debit' },
];

const STANDARD_TAX_RATES = [
  { code: 'GST0', name: 'GST Exempt (0%)', ratePct: 0, cgstPct: 0, sgstPct: 0, igstPct: 0, hsnHint: 'Education / Exempt Services', isDefault: false },
  { code: 'GST5', name: 'GST 5%', ratePct: 5, cgstPct: 2.5, sgstPct: 2.5, igstPct: 5, hsnHint: 'Books / Essentials', isDefault: false },
  { code: 'GST12', name: 'GST 12%', ratePct: 12, cgstPct: 6, sgstPct: 6, igstPct: 12, hsnHint: 'Standard Supplies', isDefault: false },
  { code: 'GST18', name: 'GST 18%', ratePct: 18, cgstPct: 9, sgstPct: 9, igstPct: 18, hsnHint: 'IT / SaaS / Professional Services', isDefault: true },
  { code: 'GST28', name: 'GST 28%', ratePct: 28, cgstPct: 14, sgstPct: 14, igstPct: 28, hsnHint: 'Luxury / Heavy Equipment', isDefault: false },
];

const ensureStandardSetup = async (collegeId) => {
  let createdAccounts = 0;
  let createdTaxes = 0;
  for (const acc of STANDARD_COA) {
    const res = await CoaAccount.updateOne(
      { collegeId, code: acc.code },
      { $setOnInsert: { ...acc, collegeId, isSystem: true, isActive: true } },
      { upsert: true }
    );
    if (res.upsertedCount) createdAccounts += 1;
  }
  for (const tax of STANDARD_TAX_RATES) {
    const res = await CompanyTaxRate.updateOne(
      { collegeId, code: tax.code },
      { $setOnInsert: { ...tax, collegeId, isActive: true } },
      { upsert: true }
    );
    if (res.upsertedCount) createdTaxes += 1;
  }
  return { createdAccounts, createdTaxes };
};

/**
 * Post a manual or programmatic balanced journal entry with strict account ownership checks.
 */
const postJournalEntry = async ({
  collegeId,
  date = new Date(),
  memo,
  referenceType = 'manual',
  referenceId = null,
  lines = [],
  userId = null,
  autoPost = false,
  reversalOfId = null,
}) => {
  const normalizedLines = [];
  const accountIds = lines.map((l) => toObjectId(l.accountId)).filter(Boolean);
  const accounts = await CoaAccount.find({ _id: { $in: accountIds }, collegeId, isActive: true }).lean();
  const byId = new Map(accounts.map((a) => [String(a._id), a]));

  for (const line of lines) {
    const acc = byId.get(String(line.accountId));
    if (!acc) {
      const err = new Error(`Invalid or inactive account referenced in journal line: ${line.accountId}`);
      err.statusCode = 400;
      throw err;
    }
    normalizedLines.push({
      accountId: acc._id,
      accountCode: acc.code,
      accountName: acc.name,
      description: String(line.description || '').trim().slice(0, 240),
      debit: round2(toSafeNum(line.debit, { min: 0, max: 1e12, fallback: 0 })),
      credit: round2(toSafeNum(line.credit, { min: 0, max: 1e12, fallback: 0 })),
    });
  }

  const check = validateJournalLines(normalizedLines);
  if (!check.valid) {
    const err = new Error(check.error);
    err.statusCode = 400;
    throw err;
  }

  const entryNumber = await nextDocNumber(collegeId, 'JE');
  const entry = await JournalEntry.create({
    collegeId,
    entryNumber,
    date: date ? new Date(date) : new Date(),
    memo: String(memo || 'Journal Entry').trim().slice(0, 400),
    referenceType,
    referenceId: toObjectId(referenceId) || null,
    lines: normalizedLines,
    totalDebit: check.totalDebit,
    totalCredit: check.totalCredit,
    status: autoPost ? 'posted' : 'draft',
    postedAt: autoPost ? new Date() : null,
    postedBy: autoPost ? userId : null,
    reversalOfId: toObjectId(reversalOfId) || null,
    createdBy: userId,
  });
  return entry;
};

/**
 * Helper to auto-post balanced double-entry journals by standard CoA account codes.
 * Silently skips with `{ posted: false, reason }` if standard CoA is not seeded yet.
 */
const recordAutoJournal = async ({ collegeId, date, referenceType, referenceId, memo, codeLines, userId }) => {
  try {
    const neededCodes = [...new Set(codeLines.map((l) => l.code))];
    const accounts = await CoaAccount.find({ collegeId, code: { $in: neededCodes }, isActive: true }).lean();
    const byCode = new Map(accounts.map((a) => [a.code, a]));
    const missing = neededCodes.filter((c) => !byCode.has(c));
    if (missing.length > 0) {
      return { posted: false, reason: `CoA accounts not seeded (${missing.join(', ')})` };
    }
    const lines = codeLines
      .filter((l) => round2(l.debit || 0) > 0 || round2(l.credit || 0) > 0)
      .map((l) => ({
        accountId: byCode.get(l.code)._id,
        description: l.description || memo,
        debit: round2(l.debit || 0),
        credit: round2(l.credit || 0),
      }));
    if (lines.length < 2) return { posted: false, reason: 'Insufficient non-zero lines' };
    const entry = await postJournalEntry({ collegeId, date, memo, referenceType, referenceId, lines, userId, autoPost: true });
    return { posted: true, entry };
  } catch (err) {
    return { posted: false, reason: err.message };
  }
};

/**
 * Compute Trial Balance, Profit & Loss, and Balance Sheet from posted journals.
 */
const computeFinancialStatements = async (collegeQuery, { from, to } = {}) => {
  const accList = await CoaAccount.find({ ...collegeQuery, isActive: true }).sort({ code: 1 }).lean();
  const journalFilter = { ...collegeQuery, status: 'posted' };
  if (from || to) {
    journalFilter.date = {};
    if (from) journalFilter.date.$gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setUTCHours(23, 59, 59, 999);
      journalFilter.date.$lte = end;
    }
  }
  const entries = await JournalEntry.find(journalFilter).lean();

  const sums = new Map();
  for (const acc of accList) {
    sums.set(String(acc._id), { ...acc, debit: 0, credit: 0, balance: 0 });
  }
  for (const je of entries) {
    for (const line of (je.lines || [])) {
      const key = String(line.accountId);
      if (!sums.has(key)) {
        sums.set(key, {
          _id: line.accountId,
          code: line.accountCode,
          name: line.accountName,
          type: 'expense',
          normalBalance: 'debit',
          debit: 0,
          credit: 0,
          balance: 0,
        });
      }
      const row = sums.get(key);
      row.debit = round2(row.debit + (Number(line.debit) || 0));
      row.credit = round2(row.credit + (Number(line.credit) || 0));
    }
  }

  let tbDebitTotal = 0;
  let tbCreditTotal = 0;
  const trialBalance = [];
  const pnlRevenue = [];
  const pnlExpenses = [];
  const bsAssets = [];
  const bsLiabilities = [];
  const bsEquity = [];
  let totalRevenue = 0;
  let totalExpenses = 0;
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquity = 0;

  for (const row of sums.values()) {
    const net = row.normalBalance === 'debit'
      ? round2(row.debit - row.credit)
      : round2(row.credit - row.debit);
    row.balance = net;
    tbDebitTotal = round2(tbDebitTotal + row.debit);
    tbCreditTotal = round2(tbCreditTotal + row.credit);

    if (row.debit > 0 || row.credit > 0) {
      trialBalance.push(row);
    }
    if (row.type === 'revenue' && net !== 0) {
      pnlRevenue.push(row);
      totalRevenue = round2(totalRevenue + net);
    } else if (row.type === 'expense' && net !== 0) {
      pnlExpenses.push(row);
      totalExpenses = round2(totalExpenses + net);
    } else if (row.type === 'asset' && net !== 0) {
      bsAssets.push(row);
      totalAssets = round2(totalAssets + net);
    } else if (row.type === 'liability' && net !== 0) {
      bsLiabilities.push(row);
      totalLiabilities = round2(totalLiabilities + net);
    } else if (row.type === 'equity' && net !== 0) {
      bsEquity.push(row);
      totalEquity = round2(totalEquity + net);
    }
  }

  const netProfit = round2(totalRevenue - totalExpenses);
  const totalLiabilitiesAndEquity = round2(totalLiabilities + totalEquity + netProfit);

  return {
    postedEntries: entries.length,
    trialBalance: {
      rows: trialBalance,
      totalDebit: tbDebitTotal,
      totalCredit: tbCreditTotal,
      balanced: Math.abs(tbDebitTotal - tbCreditTotal) < 0.01,
    },
    profitAndLoss: {
      revenue: pnlRevenue,
      expenses: pnlExpenses,
      totalRevenue,
      totalExpenses,
      netProfit,
    },
    balanceSheet: {
      assets: bsAssets,
      liabilities: bsLiabilities,
      equity: bsEquity,
      currentPeriodNetProfit: netProfit,
      totalAssets,
      totalLiabilities,
      totalEquity,
      totalLiabilitiesAndEquity,
      balanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.01,
    },
  };
};

/**
 * Atomic stock balance adjustment + immutable ledger record with weighted average cost.
 */
const applyStockMovement = async ({
  collegeId,
  skuId,
  warehouseId,
  type,
  qtyDelta,
  unitCost = 0,
  referenceType = 'manual',
  referenceId = null,
  note = '',
  userId = null,
  allowNegative = false,
}) => {
  const delta = round2(Number(qtyDelta));
  if (!Number.isFinite(delta) || delta === 0) {
    const err = new Error('Stock quantity delta must be a non-zero number.');
    err.statusCode = 400;
    throw err;
  }

  let balance;
  let nextQty;
  let nextAvgCost;

  if (delta < 0) {
    const absDelta = Math.abs(delta);
    const guard = allowNegative
      ? { collegeId, skuId, warehouseId }
      : { collegeId, skuId, warehouseId, quantity: { $gte: absDelta } };
    balance = await StockBalance.findOneAndUpdate(
      guard,
      { $inc: { quantity: delta } },
      { new: true }
    );
    if (!balance) {
      const existing = await StockBalance.findOne({ collegeId, skuId, warehouseId }).lean();
      if (!existing && allowNegative) {
        balance = await StockBalance.create({ collegeId, skuId, warehouseId, quantity: delta, avgCost: round2(unitCost || 0) });
      } else {
        const avail = existing ? existing.quantity : 0;
        const err = new Error(`Insufficient stock in warehouse (available: ${avail}, requested deduction: ${absDelta}).`);
        err.statusCode = 400;
        throw err;
      }
    }
    nextQty = round2(balance.quantity);
    nextAvgCost = round2(balance.avgCost || unitCost || 0);
  } else {
    const existing = await StockBalance.findOne({ collegeId, skuId, warehouseId });
    const prevQty = existing ? existing.quantity : 0;
    const prevCost = existing ? existing.avgCost : 0;
    nextQty = round2(prevQty + delta);
    nextAvgCost = prevCost;
    if (unitCost > 0) {
      const safePrevQty = Math.max(0, prevQty);
      nextAvgCost = round2(((safePrevQty * prevCost) + (delta * unitCost)) / Math.max(0.001, safePrevQty + delta));
    }
    balance = await StockBalance.findOneAndUpdate(
      { collegeId, skuId, warehouseId },
      { $inc: { quantity: delta }, $set: { avgCost: nextAvgCost } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    nextQty = round2(balance.quantity);
  }

  const movement = await StockMovement.create({
    collegeId,
    skuId,
    warehouseId,
    type,
    quantityDelta: delta,
    balanceAfter: nextQty,
    unitCost: round2(unitCost || nextAvgCost),
    referenceType,
    referenceId: toObjectId(referenceId) || null,
    note: String(note || '').trim().slice(0, 300),
    createdBy: userId,
  });

  return { balance, movement };
};

/**
 * Formula-injection-safe CSV download helper.
 */
const sendSafeCsv = (res, filename, headers, rows) => {
  const safeCell = (val) => {
    const neutralized = neutralizeCsvFormulas(val == null ? '' : String(val));
    return `"${String(neutralized).replace(/"/g, '""')}"`;
  };
  const lines = [
    headers.map(safeCell).join(','),
    ...rows.map((r) => r.map(safeCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${String(filename).replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
  return res.status(200).send(lines.join('\r\n'));
};

/**
 * Non-blocking audit trail helper using AuditLog's allowed action enum.
 */
const logCompanyAudit = async (req, action, resource, resourceId, description, metadata = {}) => {
  try {
    if (!req?.user?._id) return;
    const validRoles = ['superadmin', 'collegeAdmin', 'faculty', 'student', 'parent'];
    const rawRole = req.user.role === 'super_admin' ? 'superadmin' : (req.user.role === 'college_admin' ? 'collegeAdmin' : req.user.role);
    const userRole = validRoles.includes(rawRole) ? rawRole : 'collegeAdmin';
    await AuditLog.create({
      userId: req.user._id,
      userEmail: req.user.email,
      userRole,
      collegeId: req.collegeId || req.user.collegeId || null,
      action,
      resource,
      resourceId: mongoose.Types.ObjectId.isValid(String(resourceId || '')) ? resourceId : undefined,
      description: String(description || '').slice(0, 300),
      metadata,
      ip: req.ip,
      userAgent: req.get ? req.get('User-Agent') : '',
      status: 'success',
    });
  } catch {
    // Audit write must never break primary business transaction
  }
};

module.exports = {
  round2,
  toSafeNum,
  tenantMatch,
  applySearchFilter,
  requireTenantForWrite,
  assertTenantDoc,
  nextDocNumber,
  computeLineTotals,
  validateJournalLines,
  computePayrollLine,
  STANDARD_COA,
  STANDARD_TAX_RATES,
  ensureStandardSetup,
  postJournalEntry,
  recordAutoJournal,
  computeFinancialStatements,
  applyStockMovement,
  sendSafeCsv,
  logCompanyAudit,
};
