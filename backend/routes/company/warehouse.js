const express = require('express');
const { authorize, toObjectId } = require('../../middleware/rbac');
const { regexFilter } = require('../../utils/parseHelpers');
const {
  Warehouse,
  InventorySku,
  StockBalance,
  StockMovement,
} = require('../../models/CompanyErp');
const {
  round2,
  toSafeNum,
  tenantMatch,
  applySearchFilter,
  requireTenantForWrite,
  assertTenantDoc,
  applyStockMovement,
  sendSafeCsv,
  logCompanyAudit,
} = require('../../services/companyErpService');

const router = express.Router();
const WH_ROLES = ['collegeAdmin', 'superadmin', 'accountant', 'warden', 'librarian', 'transport'];

const handleErr = (res, err, fallback) => {
  if (err?.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate warehouse or SKU code.' });
  const status = err?.statusCode || 500;
  return res.status(status).json({ success: false, message: status < 500 ? err.message : fallback });
};

/* ── Warehouses ─────────────────────────────────────────────────────────── */
router.get('/warehouses', authorize(...WH_ROLES), async (req, res) => {
  try {
    const warehouses = await Warehouse.find(tenantMatch(req)).sort({ name: 1 }).lean();
    res.json({ success: true, warehouses });
  } catch (err) {
    return handleErr(res, err, 'Failed to load warehouses');
  }
});

router.post('/warehouses', authorize('collegeAdmin', 'superadmin', 'accountant'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const code = String(req.body.code || '').trim().toUpperCase().slice(0, 24);
    const name = String(req.body.name || '').trim().slice(0, 120);
    if (!code || !name) return res.status(400).json({ success: false, message: 'Warehouse code and name required.' });
    const warehouse = await Warehouse.create({
      collegeId,
      code,
      name,
      type: ['central', 'branch', 'lab', 'store', 'transit'].includes(req.body.type) ? req.body.type : 'central',
      location: String(req.body.location || '').trim().slice(0, 240),
      managerName: String(req.body.managerName || '').trim().slice(0, 120),
    });
    res.status(201).json({ success: true, warehouse });
  } catch (err) {
    return handleErr(res, err, 'Failed to create warehouse');
  }
});

/* ── SKU Catalog & Live Valuation ───────────────────────────────────────── */
router.get('/skus', authorize(...WH_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.search) {
      const rx = regexFilter(req.query.search);
      if (rx) applySearchFilter(filter, [{ skuCode: rx }, { name: rx }, { barcode: rx }, { category: rx }]);
    }
    const [skus, balances] = await Promise.all([
      InventorySku.find(filter).sort({ skuCode: 1 }).limit(300).lean(),
      StockBalance.find(tenantMatch(req)).lean(),
    ]);
    const qtyBySku = new Map();
    const valBySku = new Map();
    for (const b of balances) {
      const k = String(b.skuId);
      qtyBySku.set(k, round2((qtyBySku.get(k) || 0) + b.quantity));
      valBySku.set(k, round2((valBySku.get(k) || 0) + (b.quantity * b.avgCost)));
    }
    const enriched = skus.map((s) => {
      const totalQty = qtyBySku.get(String(s._id)) || 0;
      const stockValue = valBySku.get(String(s._id)) || 0;
      return { ...s, totalQty, stockValue, lowStock: totalQty <= s.reorderLevel };
    });
    res.json({ success: true, skus: enriched, balances });
  } catch (err) {
    return handleErr(res, err, 'Failed to load SKUs');
  }
});

router.get('/skus/export', authorize(...WH_ROLES), async (req, res) => {
  try {
    const [skus, balances] = await Promise.all([
      InventorySku.find(tenantMatch(req)).sort({ skuCode: 1 }).lean(),
      StockBalance.find(tenantMatch(req)).lean(),
    ]);
    const qtyBySku = new Map();
    for (const b of balances) qtyBySku.set(String(b.skuId), round2((qtyBySku.get(String(b.skuId)) || 0) + b.quantity));
    const rows = skus.map((s) => {
      const qty = qtyBySku.get(String(s._id)) || 0;
      return [s.skuCode, s.name, s.category, s.unit, qty, s.reorderLevel, s.costPrice.toFixed(2), s.sellingPrice.toFixed(2), qty <= s.reorderLevel ? 'LOW STOCK' : 'OK'];
    });
    return sendSafeCsv(res, 'warehouse-stock.csv', ['SKU', 'Name', 'Category', 'Unit', 'On Hand', 'Reorder Level', 'Cost', 'Price', 'Alert'], rows);
  } catch (err) {
    return handleErr(res, err, 'Failed to export stock CSV');
  }
});

router.post('/skus', authorize('collegeAdmin', 'superadmin', 'accountant'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const skuCode = String(req.body.skuCode || '').trim().toUpperCase().slice(0, 40);
    const name = String(req.body.name || '').trim().slice(0, 160);
    if (!skuCode || !name) return res.status(400).json({ success: false, message: 'SKU code and item name required.' });
    const defaultWh = await assertTenantDoc(Warehouse, req.body.defaultWarehouseId, collegeId, 'Default warehouse');
    const sku = await InventorySku.create({
      collegeId,
      skuCode,
      barcode: String(req.body.barcode || '').trim().slice(0, 64),
      name,
      category: String(req.body.category || 'General').trim().slice(0, 80),
      unit: String(req.body.unit || 'pcs').trim().slice(0, 24),
      hsnCode: String(req.body.hsnCode || '').trim().slice(0, 24),
      costPrice: round2(toSafeNum(req.body.costPrice, { min: 0, max: 1e10, fallback: 0 })),
      sellingPrice: round2(toSafeNum(req.body.sellingPrice, { min: 0, max: 1e10, fallback: 0 })),
      reorderLevel: toSafeNum(req.body.reorderLevel, { min: 0, max: 1e7, fallback: 5 }),
      taxRatePct: toSafeNum(req.body.taxRatePct, { min: 0, max: 100, fallback: 18 }),
      defaultWarehouseId: defaultWh ? defaultWh._id : undefined,
    });
    res.status(201).json({ success: true, sku });
  } catch (err) {
    return handleErr(res, err, 'Failed to create SKU');
  }
});

/* ── Stock Movements & Atomic Inter-Warehouse Transfer ──────────────────── */
router.get('/movements', authorize(...WH_ROLES), async (req, res) => {
  try {
    const filter = { ...tenantMatch(req) };
    if (req.query.skuId) {
      const sid = toObjectId(req.query.skuId);
      if (sid) filter.skuId = sid;
    }
    const movements = await StockMovement.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('skuId', 'skuCode name unit')
      .populate('warehouseId', 'code name')
      .lean();
    res.json({ success: true, movements });
  } catch (err) {
    return handleErr(res, err, 'Failed to load stock movements');
  }
});

router.post('/movements', authorize('collegeAdmin', 'superadmin', 'accountant'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const skuId = toObjectId(req.body.skuId);
    const warehouseId = toObjectId(req.body.warehouseId);
    const type = String(req.body.type || 'in');
    const qty = toSafeNum(req.body.quantity, { min: 0.001, max: 1e7, fallback: 0 });
    if (!skuId || !warehouseId || qty <= 0 || !['in', 'out', 'adjustment'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Valid SKU, warehouse, movement type, and positive quantity required.' });
    }
    const sku = await InventorySku.findOne({ _id: skuId, collegeId }).lean();
    const wh = await Warehouse.findOne({ _id: warehouseId, collegeId }).lean();
    if (!sku || !wh) return res.status(404).json({ success: false, message: 'SKU or warehouse not found.' });

    const delta = type === 'out' ? -qty : (type === 'adjustment' && req.body.direction === 'decrease' ? -qty : qty);
    const result = await applyStockMovement({
      collegeId,
      skuId,
      warehouseId,
      type,
      qtyDelta: delta,
      unitCost: toSafeNum(req.body.unitCost, { min: 0, max: 1e10, fallback: sku.costPrice }),
      note: req.body.note || '',
      userId: req.user._id,
    });
    await logCompanyAudit(req, 'create', 'company_stock_movement', result.movement._id, `${type} ${delta} ${sku.skuCode} @ ${wh.code}`);
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    return handleErr(res, err, 'Failed to record stock movement');
  }
});

router.post('/transfers', authorize('collegeAdmin', 'superadmin', 'accountant'), async (req, res) => {
  try {
    const collegeId = requireTenantForWrite(req);
    const skuId = toObjectId(req.body.skuId);
    const fromWarehouseId = toObjectId(req.body.fromWarehouseId);
    const toWarehouseId = toObjectId(req.body.toWarehouseId);
    const qty = toSafeNum(req.body.quantity, { min: 0.001, max: 1e7, fallback: 0 });
    if (!skuId || !fromWarehouseId || !toWarehouseId || qty <= 0) {
      return res.status(400).json({ success: false, message: 'Valid SKU, source warehouse, destination warehouse, and quantity required.' });
    }
    if (String(fromWarehouseId) === String(toWarehouseId)) {
      return res.status(400).json({ success: false, message: 'Source and destination warehouses must be different.' });
    }
    const [sku, fromWh, toWh] = await Promise.all([
      InventorySku.findOne({ _id: skuId, collegeId }).lean(),
      Warehouse.findOne({ _id: fromWarehouseId, collegeId }).lean(),
      Warehouse.findOne({ _id: toWarehouseId, collegeId }).lean(),
    ]);
    if (!sku || !fromWh || !toWh) return res.status(404).json({ success: false, message: 'SKU or warehouse not found.' });

    const outRes = await applyStockMovement({
      collegeId,
      skuId,
      warehouseId: fromWarehouseId,
      type: 'transfer_out',
      qtyDelta: -qty,
      unitCost: sku.costPrice,
      note: `Transfer to ${toWh.code}${req.body.note ? ` — ${req.body.note}` : ''}`,
      userId: req.user._id,
    });
    let inRes;
    try {
      inRes = await applyStockMovement({
        collegeId,
        skuId,
        warehouseId: toWarehouseId,
        type: 'transfer_in',
        qtyDelta: qty,
        unitCost: outRes.balance.avgCost || sku.costPrice,
        note: `Transfer from ${fromWh.code}${req.body.note ? ` — ${req.body.note}` : ''}`,
        userId: req.user._id,
      });
    } catch (inErr) {
      // Compensating rollback so deducted stock never vanishes on partial failure.
      await applyStockMovement({
        collegeId,
        skuId,
        warehouseId: fromWarehouseId,
        type: 'adjustment',
        qtyDelta: qty,
        unitCost: outRes.balance.avgCost || sku.costPrice,
        note: `Auto-rollback of failed transfer to ${toWh.code}`,
        userId: req.user._id,
        allowNegative: true,
      }).catch(() => {});
      throw inErr;
    }
    await logCompanyAudit(req, 'create', 'company_stock_transfer', inRes.movement._id, `Transferred ${qty} ${sku.skuCode} ${fromWh.code} -> ${toWh.code}`);
    res.status(201).json({ success: true, outMovement: outRes.movement, inMovement: inRes.movement });
  } catch (err) {
    return handleErr(res, err, 'Failed to transfer stock');
  }
});

module.exports = router;
