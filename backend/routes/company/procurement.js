const express = require('express');
const { authorize, toObjectId } = require('../../middleware/rbac');
const { regexFilter } = require('../../utils/parseHelpers');
const {
  Vendor,
  PurchaseRequisition,
  PurchaseOrder,
  GoodsReceipt,
  VendorBill,
  Warehouse,
  InventorySku,
} = require('../../models/CompanyErp');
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
  applyStockMovement,
  sendSafeCsv,
  logCompanyAudit,
} = require('../../services/companyErpService');

const router = express.Router();
const PROC_ROLES = ['collegeAdmin', 'superadmin', 'accountant'];
const STAFF_ROLES = ['collegeAdmin', 'superadmin', 'accountant', 'faculty', 'warden', 'librarian', 'transport'];

const handleErr = (res, err, fallback) => {
  if (err?.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate vendor or document number.' });
  const status = err?.statusCode || 500;
  return res.status(status).json({ success: false, message: status < 500 ? err.message : fallback });
};

/* ── Vendors ────────────────────────────────────────────────────────────── */
router.get('/vendors', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ code: rx }, { name: rx }, { category: rx }, { gstin: rx }]);
    }
    const vendors = await Vendor.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ success: true, vendors });
  } catch (err) {
    return handleErr(res, err, 'Failed to load vendors');
  }
});

router.post('/vendors', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const name = String(req.body.name || '').trim().slice(0, 160);
    if (!name) return res.status(400).json({ success: false, message: 'Vendor name is required.' });
    const code = await nextDocNumber(collegeId, 'VND');
    const rawBank = String(req.body.bankAccount || req.body.bankLast4 || '').replace(/\D/g, '');
    const vendor = await Vendor.create({
      collegeId,
      code,
      name,
      category: String(req.body.category || 'General').trim().slice(0, 80),
      contactPerson: String(req.body.contactPerson || '').trim().slice(0, 120),
      email: String(req.body.email || '').trim().toLowerCase().slice(0, 160),
      phone: String(req.body.phone || '').trim().slice(0, 32),
      gstin: String(req.body.gstin || '').trim().toUpperCase().slice(0, 24),
      pan: String(req.body.pan || '').trim().toUpperCase().slice(0, 16),
      address: String(req.body.address || '').trim().slice(0, 400),
      bankName: String(req.body.bankName || '').trim().slice(0, 120),
      bankLast4: rawBank.slice(-4),
      ifsc: String(req.body.ifsc || '').trim().toUpperCase().slice(0, 24),
      paymentTermsDays: toSafeNum(req.body.paymentTermsDays, { min: 0, max: 365, fallback: 30 }),
      rating: toSafeNum(req.body.rating, { min: 1, max: 5, fallback: 4 }),
      createdBy: req.user._id,
    });
    res.status(201).json({ success: true, vendor });
  } catch (err) {
    return handleErr(res, err, 'Failed to create vendor');
  }
});

/* ── Purchase Requisitions (Any Staff Can Raise) ────────────────────────── */
router.get('/requisitions', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (!PROC_ROLES.includes(req.user.role) && req.canonicalRole !== 'college_admin' && req.canonicalRole !== 'super_admin') {
      filter.requestedBy = req.user._id;
    }
    if (req.query.status) filter.status = String(req.query.status);
    const requisitions = await PurchaseRequisition.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ success: true, requisitions });
  } catch (err) {
    return handleErr(res, err, 'Failed to load requisitions');
  }
});

router.post('/requisitions', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const totals = computeLineTotals(req.body.lines || [], 'intrastate');
    const prNumber = await nextDocNumber(collegeId, 'PR');
    const requisition = await PurchaseRequisition.create({
      collegeId,
      prNumber,
      department: String(req.body.department || req.user.department || 'Operations').trim().slice(0, 80),
      urgency: ['low', 'normal', 'high', 'critical'].includes(req.body.urgency) ? req.body.urgency : 'normal',
      neededBy: req.body.neededBy ? new Date(req.body.neededBy) : undefined,
      reason: String(req.body.reason || '').trim().slice(0, 400),
      lines: totals.lines,
      estimatedTotal: totals.grandTotal,
      status: 'submitted',
      requestedBy: req.user._id,
    });
    res.status(201).json({ success: true, requisition });
  } catch (err) {
    return handleErr(res, err, 'Failed to submit requisition');
  }
});

router.patch('/requisitions/:id/status', authorize('collegeAdmin', 'superadmin'), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const status = String(req.body.status || '');
    if (!id || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Valid requisition ID and status (approved/rejected) required.' });
    }
    const requisition = await PurchaseRequisition.findOneAndUpdate(
      { _id: id, ...tenantMatch(req) },
      { $set: { status, approvedBy: req.user._id, approvedAt: new Date(), remarks: String(req.body.remarks || '').trim().slice(0, 300) } },
      { new: true }
    );
    if (!requisition) return res.status(404).json({ success: false, message: 'Requisition not found.' });
    res.json({ success: true, requisition });
  } catch (err) {
    return handleErr(res, err, 'Failed to update requisition');
  }
});

/* ── Purchase Orders ────────────────────────────────────────────────────── */
router.get('/purchase-orders', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.status) filter.status = String(req.query.status);
    const orders = await PurchaseOrder.find(filter).sort({ orderDate: -1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, orders });
  } catch (err) {
    return handleErr(res, err, 'Failed to load purchase orders');
  }
});

router.post('/purchase-orders', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const vendorId = toObjectId(req.body.vendorId);
    if (!vendorId) return res.status(400).json({ success: false, message: 'Valid vendorId is required.' });
    const vendor = await Vendor.findOne({ _id: vendorId, collegeId }).lean();
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found.' });

    const warehouse = await assertTenantDoc(Warehouse, req.body.warehouseId, collegeId, 'Warehouse');
    const pr = req.body.prId
      ? await assertTenantDoc(PurchaseRequisition, req.body.prId, collegeId, 'Purchase requisition')
      : null;
    if (pr && !['submitted', 'approved'].includes(pr.status)) {
      return res.status(409).json({ success: false, message: `Requisition ${pr.prNumber} cannot be converted (status: ${pr.status}).` });
    }
    const taxMode = req.body.taxMode === 'interstate' ? 'interstate' : 'intrastate';
    const totals = computeLineTotals(req.body.lines || [], taxMode);
    const poNumber = await nextDocNumber(collegeId, 'PO');
    const order = await PurchaseOrder.create({
      collegeId,
      poNumber,
      vendorId: vendor._id,
      vendorName: vendor.name,
      warehouseId: warehouse ? warehouse._id : undefined,
      prId: pr ? pr._id : undefined,
      orderDate: req.body.orderDate ? new Date(req.body.orderDate) : new Date(),
      expectedDate: req.body.expectedDate ? new Date(req.body.expectedDate) : undefined,
      taxMode,
      ...totals,
      status: 'draft',
      notes: String(req.body.notes || '').trim().slice(0, 500),
      createdBy: req.user._id,
    });
    if (pr) {
      await PurchaseRequisition.updateOne(
        { _id: pr._id, collegeId, status: { $in: ['submitted', 'approved'] } },
        { $set: { status: 'converted', poId: order._id } }
      );
    }
    await logCompanyAudit(req, 'create', 'company_po', order._id, `Created PO ${poNumber} for ${vendor.name}`);
    res.status(201).json({ success: true, order });
  } catch (err) {
    return handleErr(res, err, 'Failed to create purchase order');
  }
});

router.patch('/purchase-orders/:id/status', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const status = String(req.body.status || '');
    if (!id || !['approved', 'sent', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Valid PO ID and status required.' });
    }
    const allowedFrom = status === 'approved'
      ? ['draft']
      : (status === 'sent' ? ['approved'] : ['draft', 'approved', 'sent']);
    const update = { status };
    if (status === 'approved') {
      update.approvedBy = req.user._id;
      update.approvedAt = new Date();
    }
    const order = await PurchaseOrder.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), status: { $in: allowedFrom } },
      { $set: update },
      { new: true }
    );
    if (!order) {
      const existing = await PurchaseOrder.findOne({ _id: id, ...tenantMatch(req) }).select('status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Purchase order not found.' });
      return res.status(400).json({ success: false, message: `Cannot transition PO from ${existing.status} to ${status}.` });
    }
    res.json({ success: true, order });
  } catch (err) {
    return handleErr(res, err, 'Failed to update PO status');
  }
});

/* ── Goods Receipt Notes (Auto-Increments Warehouse Stock) ──────────────── */
router.get('/grns', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const grns = await GoodsReceipt.find(tenantMatch(req)).sort({ receivedDate: -1 }).limit(200).lean();
    res.json({ success: true, grns });
  } catch (err) {
    return handleErr(res, err, 'Failed to load GRNs');
  }
});

router.post('/grns', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const poId = toObjectId(req.body.poId);
    if (!poId) return res.status(400).json({ success: false, message: 'Valid poId is required.' });
    const po = await PurchaseOrder.findOne({ _id: poId, collegeId });
    if (!po) return res.status(404).json({ success: false, message: 'Purchase order not found.' });
    if (po.status === 'cancelled') return res.status(400).json({ success: false, message: 'Cannot receive against a cancelled PO.' });

    const warehouseRef = req.body.warehouseId || po.warehouseId;
    const warehouseDoc = warehouseRef
      ? await assertTenantDoc(Warehouse, warehouseRef, collegeId, 'Warehouse')
      : null;
    const warehouseId = warehouseDoc ? warehouseDoc._id : null;
    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    if (rawItems.length === 0) return res.status(400).json({ success: false, message: 'At least one received item is required.' });

    const validatedMoves = [];
    const grnItems = [];
    for (const item of rawItems) {
      const receivedQty = toSafeNum(item.receivedQty, { min: 0.001, max: 1e7, fallback: 0 });
      if (receivedQty <= 0) continue;
      const poLine = item.poLineId ? po.lines.id(item.poLineId) : null;
      if (poLine && (poLine.receivedQuantity || 0) + receivedQty > poLine.quantity + 0.001) {
        return res.status(400).json({
          success: false,
          message: `Received quantity exceeds remaining PO quantity for "${poLine.description}".`,
        });
      }
      const rawSkuId = item.skuId || poLine?.skuId;
      const skuDoc = rawSkuId ? await assertTenantDoc(InventorySku, rawSkuId, collegeId, 'SKU') : null;
      const skuId = skuDoc ? skuDoc._id : null;
      const unitCost = round2(toSafeNum(item.unitCost, { min: 0, max: 1e10, fallback: poLine?.unitPrice || 0 }));
      if (poLine) {
        poLine.receivedQuantity = round2((poLine.receivedQuantity || 0) + receivedQty);
      }
      grnItems.push({
        poLineId: poLine?._id,
        skuId: skuId || undefined,
        description: poLine?.description || String(item.description || 'Received item').trim().slice(0, 200),
        receivedQty,
        unitCost,
      });
      if (skuId && warehouseId) validatedMoves.push({ skuId, receivedQty, unitCost });
    }

    if (grnItems.length === 0) return res.status(400).json({ success: false, message: 'No valid positive received quantities provided.' });
    for (const mv of validatedMoves) {
      await applyStockMovement({
        collegeId,
        skuId: mv.skuId,
        warehouseId,
        type: 'grn',
        qtyDelta: mv.receivedQty,
        unitCost: mv.unitCost,
        referenceType: 'grn',
        referenceId: po._id,
        note: `GRN against ${po.poNumber}`,
        userId: req.user._id,
      });
    }
    const allReceived = po.lines.every((l) => (l.receivedQuantity || 0) >= l.quantity - 0.001);
    po.status = allReceived ? 'received' : 'partially_received';
    await po.save();

    const grnNumber = await nextDocNumber(collegeId, 'GRN');
    const grn = await GoodsReceipt.create({
      collegeId,
      grnNumber,
      poId: po._id,
      poNumber: po.poNumber,
      vendorId: po.vendorId,
      warehouseId: warehouseId || undefined,
      receivedDate: req.body.receivedDate ? new Date(req.body.receivedDate) : new Date(),
      challanNo: String(req.body.challanNo || '').trim().slice(0, 80),
      items: grnItems,
      notes: String(req.body.notes || '').trim().slice(0, 400),
      receivedBy: req.user._id,
    });
    await logCompanyAudit(req, 'create', 'company_grn', grn._id, `Created GRN ${grnNumber} for PO ${po.poNumber}`);
    res.status(201).json({ success: true, grn, order: po });
  } catch (err) {
    return handleErr(res, err, 'Failed to create goods receipt');
  }
});

/* ── Vendor Bills / Accounts Payable ────────────────────────────────────── */
router.get('/bills', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.status) filter.status = String(req.query.status);
    const bills = await VendorBill.find(filter).sort({ billDate: -1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, bills });
  } catch (err) {
    return handleErr(res, err, 'Failed to load vendor bills');
  }
});

router.get('/bills/export', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const bills = await VendorBill.find(tenantMatch(req)).sort({ billDate: -1 }).limit(500).lean();
    const rows = bills.map((b) => [
      b.billNumber, b.vendorInvoiceNo, b.vendorName,
      b.billDate ? new Date(b.billDate).toISOString().slice(0, 10) : '',
      b.subtotal.toFixed(2), b.taxTotal.toFixed(2), b.grandTotal.toFixed(2), b.paidAmount.toFixed(2), b.balanceDue.toFixed(2), b.status,
    ]);
    return sendSafeCsv(res, 'vendor-bills.csv', ['Bill #', 'Vendor Inv #', 'Vendor', 'Bill Date', 'Subtotal', 'Tax', 'Total', 'Paid', 'Balance Due', 'Status'], rows);
  } catch (err) {
    return handleErr(res, err, 'Failed to export vendor bills');
  }
});

router.post('/bills', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const vendorId = toObjectId(req.body.vendorId);
    if (!vendorId) return res.status(400).json({ success: false, message: 'Valid vendorId is required.' });
    const vendor = await Vendor.findOne({ _id: vendorId, collegeId }).lean();
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found.' });
    const taxMode = req.body.taxMode === 'interstate' ? 'interstate' : 'intrastate';
    const totals = computeLineTotals(req.body.lines || [], taxMode);
    const billNumber = await nextDocNumber(collegeId, 'BILL');
    const billDate = req.body.billDate ? new Date(req.body.billDate) : new Date();
    const dueDate = req.body.dueDate
      ? new Date(req.body.dueDate)
      : new Date(billDate.getTime() + ((vendor.paymentTermsDays || 30) * 86400000));
    const poDoc = await assertTenantDoc(PurchaseOrder, req.body.poId, collegeId, 'Purchase order');
    const bill = await VendorBill.create({
      collegeId,
      billNumber,
      vendorInvoiceNo: String(req.body.vendorInvoiceNo || '').trim().slice(0, 80),
      vendorId: vendor._id,
      vendorName: vendor.name,
      poId: poDoc ? poDoc._id : undefined,
      billDate,
      dueDate,
      taxMode,
      ...totals,
      paidAmount: 0,
      balanceDue: totals.grandTotal,
      status: 'draft',
      createdBy: req.user._id,
    });
    res.status(201).json({ success: true, bill });
  } catch (err) {
    return handleErr(res, err, 'Failed to create vendor bill');
  }
});

router.post('/bills/:id/approve', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid bill ID.' });
    const bill = await VendorBill.findOneAndUpdate(
      { _id: id, ...tenantMatch(req), status: 'draft' },
      { $set: { status: 'approved' } },
      { new: true }
    );
    if (!bill) {
      const existing = await VendorBill.findOne({ _id: id, ...tenantMatch(req) }).select('status').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Bill not found.' });
      return res.status(400).json({ success: false, message: `Bill is already ${existing.status}.` });
    }
    const baseCost = round2(bill.grandTotal - bill.taxTotal);
    const journalInfo = await recordAutoJournal({
      collegeId: bill.collegeId,
      date: bill.billDate || new Date(),
      referenceType: 'vendor_bill',
      referenceId: bill._id,
      memo: `Vendor Bill ${bill.billNumber} — ${bill.vendorName}`,
      codeLines: [
        { code: '5000', debit: baseCost, description: 'Procurement Cost' },
        { code: '1300', debit: bill.taxTotal, description: 'Input GST Receivable' },
        { code: '2000', credit: bill.grandTotal, description: 'Accounts Payable' },
      ],
      userId: req.user._id,
    });
    if (journalInfo?.posted) {
      bill.journalEntryId = journalInfo.entry._id;
      await bill.save();
    }
    res.json({ success: true, bill, journal: journalInfo });
  } catch (err) {
    return handleErr(res, err, 'Failed to approve bill');
  }
});

router.post('/bills/:id/payments', authorize(...PROC_ROLES), async (req, res) => {
  try {
    const id = toObjectId(req.params.id);
    const amount = round2(toSafeNum(req.body.amount, { min: 0.01, max: 1e11, fallback: 0 }));
    if (!id || amount <= 0) return res.status(400).json({ success: false, message: 'Valid bill ID and positive amount required.' });
    const mode = ['bank', 'upi', 'cash', 'card', 'cheque'].includes(req.body.mode) ? req.body.mode : 'bank';
    const paymentEntry = {
      amount,
      date: req.body.date ? new Date(req.body.date) : new Date(),
      mode,
      reference: String(req.body.reference || '').trim().slice(0, 120),
      recordedBy: req.user._id,
    };
    const bill = await VendorBill.findOneAndUpdate(
      {
        _id: id,
        ...tenantMatch(req),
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
    if (!bill) {
      const existing = await VendorBill.findOne({ _id: id, ...tenantMatch(req) }).select('status balanceDue').lean();
      if (!existing) return res.status(404).json({ success: false, message: 'Bill not found.' });
      if (['draft', 'cancelled', 'paid'].includes(existing.status)) {
        return res.status(400).json({ success: false, message: `Cannot pay a ${existing.status} bill.` });
      }
      return res.status(400).json({ success: false, message: `Payment exceeds balance due (₹${Number(existing.balanceDue || 0).toFixed(2)}).` });
    }
    const creditCode = mode === 'cash' ? '1000' : '1010';
    const journalInfo = await recordAutoJournal({
      collegeId: bill.collegeId,
      date: paymentEntry.date,
      referenceType: 'vendor_payment',
      referenceId: bill._id,
      memo: `Bill payment ${bill.billNumber} — ${bill.vendorName}`,
      codeLines: [
        { code: '2000', debit: amount, description: 'AP Settlement' },
        { code: creditCode, credit: amount, description: `Paid via ${mode}` },
      ],
      userId: req.user._id,
    });
    if (journalInfo?.posted && bill.payments.length > 0) {
      bill.payments[bill.payments.length - 1].journalEntryId = journalInfo.entry._id;
      await bill.save();
    }
    await logCompanyAudit(req, 'payment', 'company_vendor_bill', bill._id, `Paid ₹${amount} on bill ${bill.billNumber}`);
    res.json({ success: true, bill, journal: journalInfo });
  } catch (err) {
    return handleErr(res, err, 'Failed to record bill payment');
  }
});

module.exports = router;
