const express = require('express');
const { authorize, toObjectId } = require('../../middleware/rbac');
const { regexFilter } = require('../../utils/parseHelpers');
const {
  CoaAccount,
  JournalEntry,
  CompanyTaxRate,
  CompanyExpense,
  CompanyBankAccount,
  BankTransaction,
} = require('../../models/CompanyErp');
const {
  round2,
  toSafeNum,
  tenantMatch,
  applySearchFilter,
  requireTenantForWrite,
  assertTenantDoc,
  nextDocNumber,
  ensureStandardSetup,
  postJournalEntry,
  recordAutoJournal,
  computeFinancialStatements,
  sendSafeCsv,
  logCompanyAudit,
} = require('../../services/companyErpService');

const router = express.Router();
const FINANCE_ROLES = ['collegeAdmin', 'superadmin', 'accountant'];
const STAFF_ROLES = ['collegeAdmin', 'superadmin', 'accountant', 'faculty', 'warden', 'librarian', 'transport'];

const handleErr = (res, err, fallback) => {
  if (err?.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate code or record already exists.' });
  const status = err?.statusCode || 500;
  return res.status(status).json({ success: false, message: status < 500 ? err.message : fallback });
};

/* ── Standard India GST CoA & Tax Slabs One-Click Seed ──────────────────── */
router.post('/setup-standard', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const result = await ensureStandardSetup(collegeId);
    await logCompanyAudit(req, 'create', 'company_coa_setup', collegeId, 'Seeded standard Chart of Accounts and GST rates', result);
    res.status(201).json({ success: true, ...result, message: 'Standard Chart of Accounts & GST tax slabs ready.' });
  } catch (err) {
    return handleErr(res, err, 'Failed to seed standard accounting setup');
  }
});

/* ── Chart of Accounts ──────────────────────────────────────────────────── */
router.get('/accounts', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.type && ['asset', 'liability', 'equity', 'revenue', 'expense'].includes(req.query.type)) {
      filter.type = req.query.type;
    }
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ code: rx }, { name: rx }, { subType: rx }]);
    }
    const accounts = await CoaAccount.find(filter).sort({ code: 1 }).lean();
    res.json({ success: true, accounts });
  } catch (err) {
    return handleErr(res, err, 'Failed to load Chart of Accounts');
  }
});

router.post('/accounts', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const code = String(req.body.code || '').trim().toUpperCase().slice(0, 24);
    const name = String(req.body.name || '').trim().slice(0, 140);
    const type = String(req.body.type || '').trim();
    if (!code || !name || !['asset', 'liability', 'equity', 'revenue', 'expense'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Valid code, name, and account type are required.' });
    }
    const defaultNormal = ['asset', 'expense'].includes(type) ? 'debit' : 'credit';
    const normalBalance = ['debit', 'credit'].includes(req.body.normalBalance) ? req.body.normalBalance : defaultNormal;
    const account = await CoaAccount.create({
      collegeId,
      code,
      name,
      type,
      subType: String(req.body.subType || '').trim().slice(0, 60),
      normalBalance,
      parentId: toObjectId(req.body.parentId) || undefined,
      description: String(req.body.description || '').trim().slice(0, 300),
      currency: String(req.body.currency || 'INR').trim().slice(0, 8),
      isActive: true,
    });
    await logCompanyAudit(req, 'create', 'company_coa_account', account._id, `Created CoA account ${code} - ${name}`);
    res.status(201).json({ success: true, account });
  } catch (err) {
    return handleErr(res, err, 'Failed to create account');
  }
});

router.put('/accounts/:id', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid account ID.' });
    const update = {};
    if (req.body.name !== undefined) update.name = String(req.body.name).trim().slice(0, 140);
    if (req.body.subType !== undefined) update.subType = String(req.body.subType).trim().slice(0, 60);
    if (req.body.description !== undefined) update.description = String(req.body.description).trim().slice(0, 300);
    if (req.body.isActive !== undefined) update.isActive = Boolean(req.body.isActive);
    const account = await CoaAccount.findOneAndUpdate({ _id: id, ...tenantMatch(req) }, { $set: update }, { new: true });
    if (!account) return res.status(404).json({ success: false, message: 'Account not found.' });
    await logCompanyAudit(req, 'update', 'company_coa_account', account._id, `Updated CoA account ${account.code}`);
    res.json({ success: true, account });
  } catch (err) {
    return handleErr(res, err, 'Failed to update account');
  }
});

/* ── Journal Entries (Strict Double-Entry + Reversal) ───────────────────── */
router.get('/journals', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.status && ['draft', 'posted', 'reversed'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.referenceType) filter.referenceType = String(req.query.referenceType);
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ entryNumber: rx }, { memo: rx }]);
    }
    const entries = await JournalEntry.find(filter).sort({ date: -1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, entries });
  } catch (err) {
    return handleErr(res, err, 'Failed to load journal entries');
  }
});

router.post('/journals', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const entry = await postJournalEntry({
      collegeId,
      date: req.body.date || new Date(),
      memo: req.body.memo || 'Manual Journal Entry',
      referenceType: 'manual',
      lines: req.body.lines || [],
      userId: req.user._id,
      autoPost: Boolean(req.body.postImmediately),
    });
    await logCompanyAudit(req, 'create', 'company_journal', entry._id, `Created journal ${entry.entryNumber} (${entry.status})`);
    res.status(201).json({ success: true, entry });
  } catch (err) {
    return handleErr(res, err, 'Failed to create journal entry');
  }
});

router.post('/journals/:id/post', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid journal ID.' });
    const entry = await JournalEntry.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), status: 'draft' },
      { $set: { status: 'posted', postedAt: new Date(), postedBy: req.user._id } },
      { new: true }
    );
    if (!entry) {
      const existing = await JournalEntry.findOne({ _id: id, ...tenantMatch(req) }).select('status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Journal entry not found.' });
      return res.status(400).json({ success: false, message: `Only draft journals can be posted (current: ${existing.status}).` });
    }
    await logCompanyAudit(req, 'update', 'company_journal', entry._id, `Posted journal ${entry.entryNumber}`);
    res.json({ success: true, entry });
  } catch (err) {
    return handleErr(res, err, 'Failed to post journal entry');
  }
});

router.post('/journals/:id/reverse', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid journal ID.' });
    const orig = await JournalEntry.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), status: 'posted' },
      { $set: { status: 'reversed' } },
      { new: true }
    );
    if (!orig) {
      const existing = await JournalEntry.findOne({ _id: id, ...tenantMatch(req) }).select('status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Journal entry not found.' });
      return res.status(400).json({ success: false, message: 'Only posted journals can be reversed.' });
    }
    const reversalLines = orig.lines.map((l) => ({
      accountId: l.accountId,
      description: `Reversal of ${orig.entryNumber}: ${l.description || ''}`.trim(),
      debit: l.credit,
      credit: l.debit,
    }));
    let rev;
    try {
      rev = await postJournalEntry({
        collegeId: orig.collegeId,
        date: req.body.date || new Date(),
        memo: `Reversal of ${orig.entryNumber} — ${String(req.body.reason || orig.memo).slice(0, 200)}`,
        referenceType: 'reversal',
        referenceId: orig._id,
        lines: reversalLines,
        userId: req.user._id,
        autoPost: true,
        reversalOfId: orig._id,
      });
    } catch (postErr) {
      await JournalEntry.updateOne({ _id: orig._id }, { $set: { status: 'posted' } });
      throw postErr;
    }
    orig.reversedById = rev._id;
    await orig.save();
    await logCompanyAudit(req, 'update', 'company_journal', orig._id, `Reversed ${orig.entryNumber} via ${rev.entryNumber}`);
    res.json({ success: true, original: orig, reversal: rev });
  } catch (err) {
    return handleErr(res, err, 'Failed to reverse journal entry');
  }
});

/* ── Financial Statements (Trial Balance, P&L, Balance Sheet) ───────────── */
router.get('/statements', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const statements = await computeFinancialStatements(tenantMatch(req), {
      from: req.query.from,
      to: req.query.to,
    });
    res.json({ success: true, ...statements });
  } catch (err) {
    return handleErr(res, err, 'Failed to generate financial statements');
  }
});

router.get('/statements/export', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const statements = await computeFinancialStatements(tenantMatch(req), { from: req.query.from, to: req.query.to });
    const rows = statements.trialBalance.rows.map((r) => [
      r.code, r.name, r.type, r.normalBalance, r.debit.toFixed(2), r.credit.toFixed(2), r.balance.toFixed(2),
    ]);
    rows.push(['TOTAL', '', '', '', statements.trialBalance.totalDebit.toFixed(2), statements.trialBalance.totalCredit.toFixed(2), '']);
    return sendSafeCsv(res, 'trial-balance.csv', ['Code', 'Account', 'Type', 'Normal', 'Debit', 'Credit', 'Net Balance'], rows);
  } catch (err) {
    return handleErr(res, err, 'Failed to export financial statement');
  }
});

/* ── Tax Rates (GST Slabs) ──────────────────────────────────────────────── */
router.get('/tax-rates', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const taxRates = await CompanyTaxRate.find(tenantMatch(req)).sort({ ratePct: 1 }).lean();
    res.json({ success: true, taxRates });
  } catch (err) {
    return handleErr(res, err, 'Failed to load tax rates');
  }
});

router.post('/tax-rates', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const code = String(req.body.code || '').trim().toUpperCase().slice(0, 24);
    const name = String(req.body.name || '').trim().slice(0, 80);
    const ratePct = toSafeNum(req.body.ratePct, { min: 0, max: 100, fallback: -1 });
    if (!code || !name || ratePct < 0) {
      return res.status(400).json({ success: false, message: 'Valid code, name, and rate percentage are required.' });
    }
    const half = round2(ratePct / 2);
    const taxRate = await CompanyTaxRate.create({
      collegeId,
      code,
      name,
      ratePct,
      cgstPct: half,
      sgstPct: round2(ratePct - half),
      igstPct: ratePct,
      hsnHint: String(req.body.hsnHint || '').trim().slice(0, 120),
      isDefault: Boolean(req.body.isDefault),
      isActive: true,
    });
    res.status(201).json({ success: true, taxRate });
  } catch (err) {
    return handleErr(res, err, 'Failed to create tax rate');
  }
});

/* ── Expense Claims & Auto-Posting ──────────────────────────────────────── */
router.get('/expenses', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (!FINANCE_ROLES.includes(req.user.role) && req.canonicalRole !== 'college_admin' && req.canonicalRole !== 'super_admin') {
      filter.submittedBy = req.user._id;
    }
    if (req.query.status && ['draft', 'submitted', 'approved', 'rejected', 'paid'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    const expenses = await CompanyExpense.find(filter).sort({ date: -1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, expenses });
  } catch (err) {
    return handleErr(res, err, 'Failed to load expenses');
  }
});

router.post('/expenses', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const amount = round2(toSafeNum(req.body.amount, { min: 0.01, max: 1e9, fallback: 0 }));
    const taxAmount = round2(toSafeNum(req.body.taxAmount, { min: 0, max: 1e8, fallback: 0 }));
    if (amount <= 0) return res.status(400).json({ success: false, message: 'Expense amount must be positive.' });
    const expenseNumber = await nextDocNumber(collegeId, 'EXP');
    const expense = await CompanyExpense.create({
      collegeId,
      expenseNumber,
      date: req.body.date ? new Date(req.body.date) : new Date(),
      category: String(req.body.category || 'General').trim().slice(0, 80),
      department: String(req.body.department || '').trim().slice(0, 80),
      description: String(req.body.description || 'Expense claim').trim().slice(0, 400),
      vendorName: String(req.body.vendorName || '').trim().slice(0, 140),
      amount,
      taxAmount,
      totalAmount: round2(amount + taxAmount),
      paymentMode: ['bank', 'cash', 'upi', 'card', 'other'].includes(req.body.paymentMode) ? req.body.paymentMode : 'bank',
      receiptRef: String(req.body.receiptRef || '').trim().slice(0, 200),
      status: 'submitted',
      submittedBy: req.user._id,
    });
    await logCompanyAudit(req, 'create', 'company_expense', expense._id, `Submitted expense ${expenseNumber}`);
    res.status(201).json({ success: true, expense });
  } catch (err) {
    return handleErr(res, err, 'Failed to submit expense');
  }
});

router.patch('/expenses/:id/status', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const target = String(req.body.status || '');
    if (!id || !['approved', 'rejected', 'paid'].includes(target)) {
      return res.status(400).json({ success: false, message: 'Valid expense ID and target status (approved/rejected/paid) required.' });
    }
    const allowedFrom = target === 'approved'
      ? ['submitted']
      : (target === 'rejected' ? ['submitted', 'approved'] : ['submitted', 'approved']);
    const now = new Date();
    const setFields = {
      status: target,
      ...(req.body.remarks !== undefined ? { remarks: String(req.body.remarks).trim().slice(0, 300) } : {}),
      ...(target === 'approved' ? { approvedBy: req.user._id, approvedAt: now } : {}),
      ...(target === 'paid' ? { paidAt: now } : {}),
    };
    const expense = await CompanyExpense.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), status: { $in: allowedFrom } },
      { $set: setFields },
      { new: true }
    );
    if (!expense) {
      const existing = await CompanyExpense.findOne({ _id: id, ...tenantMatch(req) }).select('status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Expense not found.' });
      return res.status(400).json({ success: false, message: `Cannot transition expense from ${existing.status} to ${target}.` });
    }

    let journalInfo = null;
    if (target === 'paid') {
      if (!expense.approvedAt) {
        expense.approvedBy = req.user._id;
        expense.approvedAt = now;
      }
      const catCodeMap = {
        Rent: '5200',
        Utilities: '5300',
        'IT & Software': '5400',
        Travel: '5500',
        Marketing: '5600',
      };
      const expCode = catCodeMap[expense.category] || '5900';
      const creditCode = expense.paymentMode === 'cash' ? '1000' : '1010';
      journalInfo = await recordAutoJournal({
        collegeId: expense.collegeId,
        date: expense.paidAt,
        referenceType: 'expense',
        referenceId: expense._id,
        memo: `Expense ${expense.expenseNumber}: ${expense.description}`,
        codeLines: [
          { code: expCode, debit: expense.amount, description: expense.category },
          { code: '1300', debit: expense.taxAmount, description: 'Input GST' },
          { code: creditCode, credit: expense.totalAmount, description: `Paid via ${expense.paymentMode}` },
        ],
        userId: req.user._id,
      });
      if (journalInfo?.posted) expense.journalEntryId = journalInfo.entry._id;
      await expense.save();
    }
    await logCompanyAudit(req, 'update', 'company_expense', expense._id, `Marked expense ${expense.expenseNumber} as ${target}`);
    res.json({ success: true, expense, journal: journalInfo });
  } catch (err) {
    return handleErr(res, err, 'Failed to update expense status');
  }
});

/* ── Bank Accounts & Reconciliation ─────────────────────────────────────── */
router.get('/bank-accounts', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const accounts = await CompanyBankAccount.find(tenantMatch(req)).sort({ createdAt: -1 }).lean();
    res.json({ success: true, accounts });
  } catch (err) {
    return handleErr(res, err, 'Failed to load bank accounts');
  }
});

router.post('/bank-accounts', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const name = String(req.body.name || '').trim().slice(0, 120);
    const bankName = String(req.body.bankName || '').trim().slice(0, 120);
    if (!name || !bankName) return res.status(400).json({ success: false, message: 'Account label and bank name are required.' });
    const opening = round2(Number(req.body.openingBalance) || 0);
    const rawNum = String(req.body.accountNumber || req.body.accountLast4 || '').replace(/\D/g, '');
    const coaAcc = await assertTenantDoc(CoaAccount, req.body.coaAccountId, collegeId, 'CoA account');
    const account = await CompanyBankAccount.create({
      collegeId,
      name,
      bankName,
      accountLast4: rawNum.slice(-4),
      ifsc: String(req.body.ifsc || '').trim().toUpperCase().slice(0, 24),
      accountType: ['current', 'savings', 'cash', 'overdraft'].includes(req.body.accountType) ? req.body.accountType : 'current',
      openingBalance: opening,
      currentBalance: opening,
      coaAccountId: coaAcc ? coaAcc._id : undefined,
    });
    res.status(201).json({ success: true, account });
  } catch (err) {
    return handleErr(res, err, 'Failed to add bank account');
  }
});

router.get('/bank-transactions', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.bankAccountId) {
      const aid = toObjectId(req.query.bankAccountId);
      if (aid) filter.bankAccountId = aid;
    }
    const transactions = await BankTransaction.find(filter).sort({ date: -1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, transactions });
  } catch (err) {
    return handleErr(res, err, 'Failed to load bank transactions');
  }
});

router.post('/bank-transactions', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const bankAccountId = toObjectId(req.body.bankAccountId);
    const type = String(req.body.type || '');
    const amount = round2(toSafeNum(req.body.amount, { min: 0.01, max: 1e11, fallback: 0 }));
    if (!bankAccountId || !['deposit', 'withdrawal'].includes(type) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Valid bank account, type, and positive amount required.' });
    }
    const bankAccount = await CompanyBankAccount.findOne({ _id: bankAccountId, collegeId });
    if (!bankAccount) return res.status(404).json({ success: false, message: 'Bank account not found.' });
    const txn = await BankTransaction.create({
      collegeId,
      bankAccountId,
      date: req.body.date ? new Date(req.body.date) : new Date(),
      type,
      amount,
      description: String(req.body.description || 'Bank entry').trim().slice(0, 240),
      reference: String(req.body.reference || '').trim().slice(0, 120),
      createdBy: req.user._id,
    });
    bankAccount.currentBalance = round2(bankAccount.currentBalance + (type === 'deposit' ? amount : -amount));
    await bankAccount.save();
    res.status(201).json({ success: true, transaction: txn, account: bankAccount });
  } catch (err) {
    return handleErr(res, err, 'Failed to record bank transaction');
  }
});

router.patch('/bank-transactions/:id/reconcile', authorize(...FINANCE_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid transaction ID.' });
    const txn = await BankTransaction.findOneAndUpdate(
      { _id: id, ...tenantMatch(req) },
      { $set: { reconciled: true, reconciledAt: new Date(), reconciledBy: req.user._id } },
      { new: true }
    );
    if (!txn) return res.status(404).json({ success: false, message: 'Transaction not found.' });
    res.json({ success: true, transaction: txn });
  } catch (err) {
    return handleErr(res, err, 'Failed to reconcile transaction');
  }
});

module.exports = router;
