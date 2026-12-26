const express = require('express');
const { authorize, toObjectId } = require('../../middleware/rbac');
const { regexFilter } = require('../../utils/parseHelpers');
const { CrmLead, Customer, SalesDocument, CompanyProject } = require('../../models/CompanyErp');
const {
  round2,
  toSafeNum,
  tenantMatch,
  applySearchFilter,
  requireTenantForWrite,
  assertTenantDoc,
  nextDocNumber,
  computeLineTotals,
  recordAutoJournal,
  sendSafeCsv,
  logCompanyAudit,
} = require('../../services/companyErpService');

const router = express.Router();
const CRM_ROLES = ['collegeAdmin', 'superadmin', 'accountant'];

const handleErr = (res, err, fallback) => {
  if (err?.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate document or code already exists.' });
  const status = err?.statusCode || 500;
  return res.status(status).json({ success: false, message: status < 500 ? err.message : fallback });
};

/* ── Leads & Sales Pipeline ─────────────────────────────────────────────── */
router.get('/leads', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.stage && ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost'].includes(req.query.stage)) {
      filter.stage = req.query.stage;
    }
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ title: rx }, { company: rx }, { contactName: rx }, { email: rx }]);
    }
    const leads = await CrmLead.find(filter).sort({ updatedAt: -1 }).limit(200).lean();
    res.json({ success: true, leads });
  } catch (err) {
    return handleErr(res, err, 'Failed to load leads');
  }
});

router.post('/leads', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const title = String(req.body.title || '').trim().slice(0, 160);
    const contactName = String(req.body.contactName || '').trim().slice(0, 120);
    if (!title || !contactName) return res.status(400).json({ success: false, message: 'Lead title and contact name are required.' });
    const lead = await CrmLead.create({
      collegeId,
      title,
      company: String(req.body.company || '').trim().slice(0, 160),
      contactName,
      email: String(req.body.email || '').trim().toLowerCase().slice(0, 160),
      phone: String(req.body.phone || '').trim().slice(0, 32),
      source: ['website', 'referral', 'campaign', 'cold_call', 'event', 'partner', 'other'].includes(req.body.source) ? req.body.source : 'website',
      stage: ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost'].includes(req.body.stage) ? req.body.stage : 'new',
      expectedValue: round2(toSafeNum(req.body.expectedValue, { min: 0, max: 1e11, fallback: 0 })),
      probabilityPct: toSafeNum(req.body.probabilityPct, { min: 0, max: 100, fallback: 20 }),
      expectedCloseDate: req.body.expectedCloseDate ? new Date(req.body.expectedCloseDate) : undefined,
      ownerId: req.user._id,
    });
    await logCompanyAudit(req, 'create', 'company_crm_lead', lead._id, `Created CRM lead: ${title}`);
    res.status(201).json({ success: true, lead });
  } catch (err) {
    return handleErr(res, err, 'Failed to create lead');
  }
});

router.patch('/leads/:id/stage', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const stage = String(req.body.stage || '');
    const stageProb = { new: 10, contacted: 25, qualified: 45, proposal: 65, negotiation: 80, won: 100, lost: 0 };
    if (!id || !(stage in stageProb)) return res.status(400).json({ success: false, message: 'Valid lead ID and stage required.' });
    const update = { stage, probabilityPct: stageProb[stage] };
    if (req.body.lostReason !== undefined) update.lostReason = String(req.body.lostReason).trim().slice(0, 240);
    const lead = await CrmLead.findOneAndUpdate({ _id: id, ...tenantMatch(req) }, { $set: update }, { new: true });
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found.' });
    res.json({ success: true, lead });
  } catch (err) {
    return handleErr(res, err, 'Failed to update lead stage');
  }
});

router.post('/leads/:id/notes', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const text = String(req.body.text || '').trim().slice(0, 600);
    if (!id || !text) return res.status(400).json({ success: false, message: 'Lead ID and note text required.' });
    const lead = await CrmLead.findOneAndUpdate(
      { _id: id, ...tenantMatch(req) },
      { $push: { notes: { text, authorName: req.user.name || 'User', createdAt: new Date() } } },
      { new: true }
    );
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found.' });
    res.json({ success: true, lead });
  } catch (err) {
    return handleErr(res, err, 'Failed to add note');
  }
});

router.post('/leads/:id/convert', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid lead ID.' });
    const lead = await CrmLead.findOne({ _id: id, ...tenantMatch(req) });
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found.' });
    if (lead.customerId) return res.status(409).json({ success: false, message: 'Lead is already converted to a customer.' });
    const code = await nextDocNumber(lead.collegeId, 'CUST');
    const customer = await Customer.create({
      collegeId: lead.collegeId,
      code,
      name: lead.contactName,
      company: lead.company || lead.title,
      email: lead.email,
      phone: lead.phone,
      status: 'active',
      createdBy: req.user._id,
    });
    lead.stage = 'won';
    lead.probabilityPct = 100;
    lead.customerId = customer._id;
    await lead.save();
    await logCompanyAudit(req, 'update', 'company_crm_lead', lead._id, `Converted lead ${lead.title} to customer ${code}`);
    res.status(201).json({ success: true, lead, customer });
  } catch (err) {
    return handleErr(res, err, 'Failed to convert lead to customer');
  }
});

/* ── Customers ──────────────────────────────────────────────────────────── */
router.get('/customers', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ code: rx }, { name: rx }, { company: rx }, { email: rx }, { gstin: rx }]);
    }
    const customers = await Customer.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ success: true, customers });
  } catch (err) {
    return handleErr(res, err, 'Failed to load customers');
  }
});

router.post('/customers', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const name = String(req.body.name || '').trim().slice(0, 160);
    if (!name) return res.status(400).json({ success: false, message: 'Customer name is required.' });
    const code = await nextDocNumber(collegeId, 'CUST');
    const customer = await Customer.create({
      collegeId,
      code,
      name,
      company: String(req.body.company || '').trim().slice(0, 160),
      email: String(req.body.email || '').trim().toLowerCase().slice(0, 160),
      phone: String(req.body.phone || '').trim().slice(0, 32),
      gstin: String(req.body.gstin || '').trim().toUpperCase().slice(0, 24),
      billingAddress: String(req.body.billingAddress || '').trim().slice(0, 400),
      shippingAddress: String(req.body.shippingAddress || '').trim().slice(0, 400),
      stateCode: String(req.body.stateCode || '').trim().slice(0, 8),
      paymentTermsDays: toSafeNum(req.body.paymentTermsDays, { min: 0, max: 365, fallback: 30 }),
      creditLimit: round2(toSafeNum(req.body.creditLimit, { min: 0, max: 1e11, fallback: 0 })),
      createdBy: req.user._id,
    });
    res.status(201).json({ success: true, customer });
  } catch (err) {
    return handleErr(res, err, 'Failed to create customer');
  }
});

/* ── Quotations / Sales Orders / Tax Invoices ───────────────────────────── */
router.get('/documents', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.docType && ['quotation', 'sales_order', 'invoice'].includes(req.query.docType)) {
      filter.docType = req.query.docType;
    }
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ docNumber: rx }, { customerName: rx }]);
    }
    const documents = await SalesDocument.find(filter).sort({ issueDate: -1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, documents });
  } catch (err) {
    return handleErr(res, err, 'Failed to load sales documents');
  }
});

router.get('/documents/export', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.docType && ['quotation', 'sales_order', 'invoice'].includes(req.query.docType)) {
      filter.docType = req.query.docType;
    }
    const docs = await SalesDocument.find(filter).sort({ issueDate: -1 }).limit(500).lean();
    const rows = docs.map((d) => [
      d.docNumber,
      d.docType,
      d.customerName,
      d.issueDate ? new Date(d.issueDate).toISOString().slice(0, 10) : '',
      d.dueDate ? new Date(d.dueDate).toISOString().slice(0, 10) : '',
      d.subtotal.toFixed(2),
      d.taxTotal.toFixed(2),
      d.grandTotal.toFixed(2),
      d.paidAmount.toFixed(2),
      d.balanceDue.toFixed(2),
      d.status,
    ]);
    return sendSafeCsv(res, 'sales-documents.csv', ['Doc #', 'Type', 'Customer', 'Issue Date', 'Due Date', 'Subtotal', 'Tax', 'Grand Total', 'Paid', 'Balance Due', 'Status'], rows);
  } catch (err) {
    return handleErr(res, err, 'Failed to export sales documents');
  }
});

router.post('/documents', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const docType = ['quotation', 'sales_order', 'invoice'].includes(req.body.docType) ? req.body.docType : 'invoice';
    const customerId = toObjectId(req.body.customerId);
    if (!customerId) return res.status(400).json({ success: false, message: 'Valid customerId is required.' });
    const customer = await Customer.findOne({ _id: customerId, collegeId }).lean();
    if (!customer) return res.status(404).json({ success: false, message: 'Customer not found.' });

    const taxMode = req.body.taxMode === 'interstate' ? 'interstate' : 'intrastate';
    const totals = computeLineTotals(req.body.lines || [], taxMode);
    const prefix = docType === 'quotation' ? 'QTN' : (docType === 'sales_order' ? 'SO' : 'INV');
    const docNumber = await nextDocNumber(collegeId, prefix);
    const issueDate = req.body.issueDate ? new Date(req.body.issueDate) : new Date();
    const dueDate = req.body.dueDate
      ? new Date(req.body.dueDate)
      : new Date(issueDate.getTime() + ((customer.paymentTermsDays || 30) * 86400000));

    const project = await assertTenantDoc(CompanyProject, req.body.projectId, collegeId, 'Project');
    const doc = await SalesDocument.create({
      collegeId,
      docType,
      docNumber,
      customerId: customer._id,
      customerName: customer.company ? `${customer.company} (${customer.name})` : customer.name,
      issueDate,
      dueDate,
      taxMode,
      ...totals,
      paidAmount: 0,
      balanceDue: totals.grandTotal,
      status: 'draft',
      projectId: project ? project._id : undefined,
      notes: String(req.body.notes || '').trim().slice(0, 500),
      createdBy: req.user._id,
    });
    await logCompanyAudit(req, 'create', `company_${docType}`, doc._id, `Created ${docNumber} for ${doc.customerName}`);
    res.status(201).json({ success: true, document: doc });
  } catch (err) {
    return handleErr(res, err, 'Failed to create sales document');
  }
});

router.post('/documents/:id/convert', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const targetType = String(req.body.targetType || '');
    if (!id || !['sales_order', 'invoice'].includes(targetType)) {
      return res.status(400).json({ success: false, message: 'Valid document ID and targetType (sales_order/invoice) required.' });
    }
    const src = await SalesDocument.findOne({ _id: id, ...tenantMatch(req) });
    if (!src) return res.status(404).json({ success: false, message: 'Source document not found.' });
    if (src.status === 'cancelled') return res.status(400).json({ success: false, message: 'Cancelled documents cannot be converted.' });
    if (src.docType === 'invoice') return res.status(400).json({ success: false, message: 'Invoices cannot be converted.' });
    if (src.docType === 'sales_order' && targetType !== 'invoice') {
      return res.status(400).json({ success: false, message: 'Sales orders can only be converted to invoices.' });
    }
    if (['accepted', 'confirmed'].includes(src.status)) {
      return res.status(409).json({ success: false, message: `Document ${src.docNumber} has already been converted.` });
    }
    const prefix = targetType === 'sales_order' ? 'SO' : 'INV';
    const docNumber = await nextDocNumber(src.collegeId, prefix);
    const converted = await SalesDocument.create({
      collegeId: src.collegeId,
      docType: targetType,
      docNumber,
      customerId: src.customerId,
      customerName: src.customerName,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 30 * 86400000),
      taxMode: src.taxMode,
      lines: src.lines,
      subtotal: src.subtotal,
      discountTotal: src.discountTotal,
      cgstTotal: src.cgstTotal,
      sgstTotal: src.sgstTotal,
      igstTotal: src.igstTotal,
      taxTotal: src.taxTotal,
      roundOff: src.roundOff,
      grandTotal: src.grandTotal,
      paidAmount: 0,
      balanceDue: src.grandTotal,
      status: 'draft',
      sourceDocId: src._id,
      projectId: src.projectId,
      notes: src.notes,
      createdBy: req.user._id,
    });
    src.status = src.docType === 'quotation' ? 'accepted' : 'confirmed';
    await src.save();
    await logCompanyAudit(req, 'create', `company_${targetType}`, converted._id, `Converted ${src.docNumber} -> ${docNumber}`);
    res.status(201).json({ success: true, source: src, document: converted });
  } catch (err) {
    return handleErr(res, err, 'Failed to convert sales document');
  }
});

router.post('/documents/:id/post', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid document ID.' });
    const doc = await SalesDocument.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), docType: 'invoice', status: 'draft' },
      { $set: { status: 'posted' } },
      { new: true }
    );
    if (!doc) {
      const existing = await SalesDocument.findOne({ _id: id, ...tenantMatch(req) }).select('docType status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Document not found.' });
      if (existing.docType !== 'invoice') return res.status(400).json({ success: false, message: 'Only invoices can be posted to the ledger.' });
      return res.status(400).json({ success: false, message: `Invoice is already ${existing.status}.` });
    }
    const revenueAmount = round2(doc.grandTotal - doc.taxTotal);
    const journalInfo = await recordAutoJournal({
      collegeId: doc.collegeId,
      date: doc.issueDate || new Date(),
      referenceType: 'sales_invoice',
      referenceId: doc._id,
      memo: `Tax Invoice ${doc.docNumber} — ${doc.customerName}`,
      codeLines: [
        { code: '1100', debit: doc.grandTotal, description: 'Accounts Receivable' },
        { code: '4000', credit: revenueAmount, description: 'Sales Revenue' },
        { code: '2100', credit: doc.taxTotal, description: 'Output GST Payable' },
      ],
      userId: req.user._id,
    });
    if (journalInfo?.posted) {
      doc.journalEntryId = journalInfo.entry._id;
      await doc.save();
    }
    await logCompanyAudit(req, 'update', 'company_invoice', doc._id, `Posted invoice ${doc.docNumber}`);
    res.json({ success: true, document: doc, journal: journalInfo });
  } catch (err) {
    return handleErr(res, err, 'Failed to post invoice');
  }
});

router.post('/documents/:id/payments', authorize(...CRM_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const amount = round2(toSafeNum(req.body.amount, { min: 0.01, max: 1e11, fallback: 0 }));
    if (!id || amount <= 0) return res.status(400).json({ success: false, message: 'Valid invoice ID and payment amount required.' });
    const mode = ['bank', 'upi', 'cash', 'card', 'cheque', 'online'].includes(req.body.mode) ? req.body.mode : 'bank';
    const paymentEntry = {
      amount,
      date: req.body.date ? new Date(req.body.date) : new Date(),
      mode,
      reference: String(req.body.reference || '').trim().slice(0, 120),
      recordedBy: req.user._id,
    };
    const doc = await SalesDocument.findOneAndUpdate(
      {
        _id: id,
        ...tenantMatch(req),
        docType: 'invoice',
        status: { $nin: ['draft', 'cancelled', 'paid'] },
        $expr: { $gte: [{ $add: ['$balanceDue', 0.01] }, amount] },
      },
      [
        {
          $set: {
            paidAmount: { $round: [{ $add: ['$paidAmount', amount] }, 2] },
            balanceDue: { $round: [{ $max: [0, { $subtract: ['$grandTotal', { $add: ['$paidAmount', amount] }] }] }, 2] },
            status: {
              $cond: [
                { $lte: [{ $subtract: ['$grandTotal', { $add: ['$paidAmount', amount] }] }, 0.01] },
                'paid',
                'partial',
              ],
            },
            payments: { $concatArrays: [{ $ifNull: ['$payments', []] }, [paymentEntry]] },
          },
        },
      ],
      { new: true }
    );
    if (!doc) {
      const existing = await SalesDocument.findOne({ _id: id, ...tenantMatch(req) }).select('docType status balanceDue').lean();
      if (!existing || existing.docType !== 'invoice') return res.status(404).json({ success: false, message: 'Invoice not found.' });
      if (['draft', 'cancelled', 'paid'].includes(existing.status)) {
        return res.status(400).json({ success: false, message: `Cannot record payment on a ${existing.status} invoice.` });
      }
      return res.status(400).json({ success: false, message: `Payment exceeds balance due (₹${Number(existing.balanceDue || 0).toFixed(2)}).` });
    }
    const debitCode = mode === 'cash' ? '1000' : '1010';
    const journalInfo = await recordAutoJournal({
      collegeId: doc.collegeId,
      date: paymentEntry.date,
      referenceType: 'sales_payment',
      referenceId: doc._id,
      memo: `Receipt for ${doc.docNumber} — ${doc.customerName}`,
      codeLines: [
        { code: debitCode, debit: amount, description: `Payment via ${mode}` },
        { code: '1100', credit: amount, description: 'AR Settlement' },
      ],
      userId: req.user._id,
    });
    if (journalInfo?.posted && doc.payments.length > 0) {
      doc.payments[doc.payments.length - 1].journalEntryId = journalInfo.entry._id;
      await doc.save();
    }
    await logCompanyAudit(req, 'payment', 'company_invoice', doc._id, `Recorded ₹${amount} payment on ${doc.docNumber}`);
    res.json({ success: true, document: doc, journal: journalInfo });
  } catch (err) {
    return handleErr(res, err, 'Failed to record payment');
  }
});

module.exports = router;
