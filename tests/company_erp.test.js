/**
 * Vishva ERP — Enterprise Company ERP Automated Verification Suite
 *
 * Verifies:
 *   1. All 29 Company ERP Mongoose models load with fail-closed collegeId tenancy
 *   2. Double-entry journal validation (balanced, unbalanced, dual-side, <2 lines)
 *   3. Server-authoritative India GST line-item pricing (CGST/SGST vs IGST, discounts, round-off)
 *   4. Server-side payroll computation (Basic/HRA/PF cap/ESI threshold/PT/TDS/LOP/bonus)
 *   5. Tenant write guards (fail-closed)
 *   6. CSV formula-injection neutralization
 *   7. Auth enforcement (401 unauthenticated) on all Company ERP API modules
 *   8. All 7 Company ERP HTML pages exist with expected scripts & stylesheets
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const models = require('../backend/models/CompanyErp');
const service = require('../backend/services/companyErpService');
const companyRouter = require('../backend/routes/company');

let passed = 0;
let total = 0;

function test(name, fn) {
  total += 1;
  try {
    fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

async function asyncTest(name, fn) {
  total += 1;
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

async function run() {
  console.log('\n===============================================================');
  console.log(' VISHVA ERP — COMPANY ERP SUITE VERIFICATION');
  console.log('===============================================================\n');

  console.log('[1/6] Checking Mongoose Models & Tenant Isolation...');
  const expectedModels = [
    'DocSequence', 'CoaAccount', 'JournalEntry', 'CompanyTaxRate', 'CompanyExpense',
    'CompanyBankAccount', 'BankTransaction', 'CrmLead', 'Customer', 'SalesDocument',
    'Vendor', 'PurchaseRequisition', 'PurchaseOrder', 'GoodsReceipt', 'VendorBill',
    'CompanyDepartment', 'SalaryStructure', 'EmployeeRecord', 'PayrollRun', 'Payslip',
    'JobOpening', 'JobApplicant', 'Warehouse', 'InventorySku', 'StockBalance',
    'StockMovement', 'CompanyProject', 'ProjectTask', 'ProjectTimesheet',
  ];
  test(`All ${expectedModels.length} Company ERP models are exported and require collegeId`, () => {
    for (const name of expectedModels) {
      assert.ok(models[name], `Missing model: ${name}`);
      const pathDef = models[name].schema.path('collegeId');
      assert.ok(pathDef, `${name} missing collegeId path`);
      assert.strictEqual(pathDef.options.required, true, `${name}.collegeId must be required`);
    }
  });

  console.log('\n[2/6] Checking Double-Entry Journal Validation...');
  test('Accepts balanced 2-line journal entry', () => {
    const r = service.validateJournalLines([{ debit: 1500.5, credit: 0 }, { debit: 0, credit: 1500.5 }]);
    assert.strictEqual(r.valid, true);
    assert.strictEqual(r.totalDebit, 1500.5);
    assert.strictEqual(r.totalCredit, 1500.5);
  });
  test('Accepts balanced multi-line split journal entry (invoice + GST)', () => {
    const r = service.validateJournalLines([
      { debit: 11800, credit: 0 },
      { debit: 0, credit: 10000 },
      { debit: 0, credit: 900 },
      { debit: 0, credit: 900 },
    ]);
    assert.strictEqual(r.valid, true);
    assert.strictEqual(r.totalDebit, 11800);
  });
  test('Rejects unbalanced journal entry', () => {
    const r = service.validateJournalLines([{ debit: 1000, credit: 0 }, { debit: 0, credit: 999 }]);
    assert.strictEqual(r.valid, false);
    assert.ok(/unbalanced/i.test(r.error));
  });
  test('Rejects line with both debit and credit populated', () => {
    const r = service.validateJournalLines([{ debit: 100, credit: 50 }, { debit: 0, credit: 50 }]);
    assert.strictEqual(r.valid, false);
  });
  test('Rejects single-line journal entry', () => {
    const r = service.validateJournalLines([{ debit: 100, credit: 0 }]);
    assert.strictEqual(r.valid, false);
  });

  console.log('\n[3/6] Checking Server-Side GST Line-Item Calculations...');
  test('Computes intrastate CGST + SGST split with discount accurately', () => {
    const t = service.computeLineTotals([
      { description: 'ERP License', quantity: 2, unitPrice: 10000, discountPct: 10, taxRatePct: 18 },
    ], 'intrastate');
    assert.strictEqual(t.subtotal, 20000);
    assert.strictEqual(t.discountTotal, 2000);
    assert.strictEqual(t.cgstTotal, 1620);
    assert.strictEqual(t.sgstTotal, 1620);
    assert.strictEqual(t.igstTotal, 0);
    assert.strictEqual(t.taxTotal, 3240);
    assert.strictEqual(t.grandTotal, 21240);
  });
  test('Computes interstate IGST accurately', () => {
    const t = service.computeLineTotals([
      { description: 'Cloud Setup', quantity: 1, unitPrice: 5000, discountPct: 0, taxRatePct: 18 },
    ], 'interstate');
    assert.strictEqual(t.cgstTotal, 0);
    assert.strictEqual(t.sgstTotal, 0);
    assert.strictEqual(t.igstTotal, 900);
    assert.strictEqual(t.grandTotal, 5900);
  });
  test('Rejects empty line items or missing description', () => {
    assert.throws(() => service.computeLineTotals([], 'intrastate'));
    assert.throws(() => service.computeLineTotals([{ description: '', quantity: 1, unitPrice: 100 }], 'intrastate'));
  });

  console.log('\n[4/6] Checking Server-Side Payroll Calculations...');
  test('Computes PF cap (₹15k basic), PT, TDS, LOP, and Net Pay for ₹60k salary', () => {
    const p = service.computePayrollLine({
      monthlyGross: 60000,
      structure: { basicPct: 50, hraPct: 25, pfEmployeePct: 12, esiPct: 0.75, professionalTax: 200, tdsPct: 10 },
      lopDays: 2,
      workingDays: 30,
      bonus: 0,
    });
    assert.strictEqual(p.basic, 30000);
    assert.strictEqual(p.hra, 15000);
    assert.strictEqual(p.allowances, 15000);
    assert.strictEqual(p.pf, 1800); // 12% of capped ₹15,000
    assert.strictEqual(p.esi, 0); // > ₹21,000 threshold
    assert.strictEqual(p.professionalTax, 200);
    assert.strictEqual(p.tds, 6000);
    assert.strictEqual(p.lopDeduction, 4000);
    assert.strictEqual(p.totalDeductions, 12000);
    assert.strictEqual(p.netPay, 48000);
  });
  test('Applies ESI when monthly gross <= ₹21,000', () => {
    const p = service.computePayrollLine({
      monthlyGross: 18000,
      structure: { basicPct: 50, hraPct: 25, pfEmployeePct: 12, esiPct: 0.75, professionalTax: 200, tdsPct: 0 },
    });
    assert.strictEqual(p.pf, 1080);
    assert.strictEqual(p.esi, 135);
    assert.strictEqual(p.professionalTax, 200);
    assert.strictEqual(p.netPay, 16585);
  });

  console.log('\n[5/6] Checking Auth Guards & Tenant Write Enforcement...');
  test('requireTenantForWrite fails closed without valid collegeId', () => {
    assert.throws(() => service.requireTenantForWrite({ user: { role: 'superadmin', collegeId: null }, body: {}, query: {} }));
  });
  test('requireTenantForWrite ignores spoofed body collegeId for tenant users', () => {
    const ownId = '507f1f77bcf86cd799439011';
    const otherId = '507f1f77bcf86cd799439022';
    const resolved = service.requireTenantForWrite({
      user: { role: 'collegeAdmin', collegeId: ownId },
      collegeId: ownId,
      body: { collegeId: otherId },
    });
    assert.strictEqual(String(resolved), ownId);
  });
  await asyncTest('assertTenantDoc rejects invalid IDs and enforces collegeId query scoping', async () => {
    const empty = await service.assertTenantDoc({}, '', '507f1f77bcf86cd799439011', 'Project');
    assert.strictEqual(empty, null);
    await assert.rejects(
      () => service.assertTenantDoc({}, 'not-an-object-id', '507f1f77bcf86cd799439011', 'Project'),
      (err) => err.statusCode === 400
    );
    let capturedQuery = null;
    const mockModel = {
      findOne(q) {
        capturedQuery = q;
        return { lean: async () => null };
      },
    };
    await assert.rejects(
      () => service.assertTenantDoc(mockModel, '507f1f77bcf86cd799439022', '507f1f77bcf86cd799439011', 'Warehouse'),
      (err) => err.statusCode === 404
    );
    assert.strictEqual(String(capturedQuery._id), '507f1f77bcf86cd799439022');
    assert.strictEqual(String(capturedQuery.collegeId), '507f1f77bcf86cd799439011');
  });

  const app = express();
  app.use(express.json());
  app.use('/api/v1/company', companyRouter);
  const protectedEndpoints = [
    '/api/v1/company/overview',
    '/api/v1/company/finance/accounts',
    '/api/v1/company/finance/statements',
    '/api/v1/company/crm/leads',
    '/api/v1/company/crm/documents',
    '/api/v1/company/procurement/purchase-orders',
    '/api/v1/company/procurement/bills',
    '/api/v1/company/hrms/employees',
    '/api/v1/company/hrms/payroll-runs',
    '/api/v1/company/warehouse/skus',
    '/api/v1/company/projects/projects',
  ];
  for (const ep of protectedEndpoints) {
    await asyncTest(`GET ${ep} rejects unauthenticated request with 401`, async () => {
      const res = await request(app).get(ep);
      assert.strictEqual(res.status, 401);
    });
  }

  test('sendSafeCsv neutralizes spreadsheet formula injection', () => {
    let body = '';
    const headersMap = {};
    const mockRes = {
      setHeader(k, v) { headersMap[k] = v; },
      status() { return this; },
      send(payload) { body = payload; return this; },
    };
    service.sendSafeCsv(mockRes, 'test.csv', ['Name'], [['=CMD|"/C calc"!A0'], ['+1+1'], ['@SUM(A1)']]);
    assert.ok(body.includes('"\'=CMD'));
    assert.ok(body.includes('"\'+1+1"'));
    assert.ok(body.includes('"\'@SUM'));
  });

  console.log('\n[6/6] Checking Company ERP Frontend Pages & Assets...');
  const pages = [
    'company-erp.html', 'finance-erp.html', 'crm-sales.html', 'procurement.html',
    'payroll-hr.html', 'warehouse.html', 'projects.html',
  ];
  test('All 7 Company ERP HTML pages and shared JS helper exist and are wired', () => {
    const sharedPath = path.join(__dirname, '..', 'frontend', 'live', 'company-erp-shared.js');
    assert.ok(fs.existsSync(sharedPath), 'company-erp-shared.js missing');
    for (const p of pages) {
      const full = path.join(__dirname, '..', 'frontend', 'pages', 'college-admin', p);
      assert.ok(fs.existsSync(full), `Missing page: ${p}`);
      const html = fs.readFileSync(full, 'utf8');
      assert.ok(html.includes('company-erp-shared.js'), `${p} missing company-erp-shared.js`);
      assert.ok(html.includes('role-enterprise.css'), `${p} missing role-enterprise.css`);
      assert.ok(html.includes('requireAuth('), `${p} missing requireAuth guard`);
    }
  });

  console.log('\n[7/7] Checking Multi-Company SaaS Isolation & Subscription Gating...');
  const { sameCollege, collegeFilter } = require('../backend/middleware/rbac');
  const Subscription = require('../backend/models/Subscription');
  const College = require('../backend/models/College');

  test('applySearchFilter preserves collegeId $or scoping via $and', () => {
    const companyA = '507f1f77bcf86cd799439011';
    const baseFilter = service.tenantMatch({ user: { role: 'collegeAdmin', collegeId: companyA }, collegeId: companyA });
    const combined = service.applySearchFilter({ ...baseFilter }, [{ name: /acme/i }, { code: /acme/i }]);
    assert.ok(Array.isArray(combined.$and) && combined.$and.length === 2, 'Expected $and with tenant and search $or clauses');
    const serialized = JSON.stringify(combined.$and[0]);
    assert.ok(serialized.includes(companyA), 'Tenant collegeId clause must be preserved');
  });

  test('Zero filter.$or overwrites exist in backend/routes/company/*.js', () => {
    const routeDir = path.join(__dirname, '..', 'backend', 'routes', 'company');
    for (const file of fs.readdirSync(routeDir).filter((f) => f.endsWith('.js'))) {
      const src = fs.readFileSync(path.join(routeDir, file), 'utf8');
      assert.ok(!/filter\.\$or\s*=/.test(src), `Unsafe filter.$or overwrite found in ${file}`);
    }
  });

  test('sameCollege rejects cross-company query/body collegeId and collegeFilter fails closed', () => {
    const companyA = '507f1f77bcf86cd799439011';
    const companyB = '507f1f77bcf86cd799439022';
    let status = 200;
    let nextCalled = false;
    sameCollege(
      { user: { role: 'accountant', collegeId: companyA }, params: {}, body: {}, query: { collegeId: companyB } },
      { status(code) { status = code; return { json() {} }; } },
      () => { nextCalled = true; }
    );
    assert.strictEqual(status, 403);
    assert.strictEqual(nextCalled, false);

    const failClosed = collegeFilter({ user: { role: 'collegeAdmin', collegeId: null } });
    assert.deepStrictEqual(failClosed, { _id: null });
  });

  test('Every unique index in CompanyErp models is scoped by collegeId first', () => {
    const models = require('../backend/models/CompanyErp');
    let checked = 0;
    for (const [name, Model] of Object.entries(models)) {
      if (!Model || typeof Model.schema?.indexes !== 'function') continue;
      for (const [fields, opts] of Model.schema.indexes()) {
        if (opts && opts.unique) {
          const firstKey = Object.keys(fields)[0];
          assert.strictEqual(firstKey, 'collegeId', `${name} unique index must start with collegeId (got ${firstKey})`);
          checked += 1;
        }
      }
    }
    assert.ok(checked >= 18, `Expected at least 18 tenant-scoped unique indexes, checked ${checked}`);
  });

  await asyncTest('Company ERP blocks expired company for ALL tenant roles while allowing active company and superadmin', async () => {
    const companyA = '507f1f77bcf86cd799439011';
    const companyB = '507f1f77bcf86cd799439022';
    const origSubFindOne = Subscription.findOne;
    const origCollegeFindById = College.findById;
    const jwt = require('jsonwebtoken');
    const origSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret-key-for-multi-company-erp-check-12345';
    const User = require('../backend/models/User');
    const origUserFindById = User.findById;

    const usersById = {
      '607f1f77bcf86cd799439001': { _id: '607f1f77bcf86cd799439001', role: 'collegeAdmin', collegeId: companyA, isActive: true, tokenVersion: 0 },
      '607f1f77bcf86cd799439002': { _id: '607f1f77bcf86cd799439002', role: 'accountant', collegeId: companyB, isActive: true, tokenVersion: 0 },
      '607f1f77bcf86cd799439003': { _id: '607f1f77bcf86cd799439003', role: 'faculty', collegeId: companyB, isActive: true, tokenVersion: 0 },
      '607f1f77bcf86cd799439004': { _id: '607f1f77bcf86cd799439004', role: 'superadmin', collegeId: null, isActive: true, tokenVersion: 0 },
    };

    try {
      User.findById = (id) => ({ select() { return Promise.resolve(usersById[String(id)] || null); } });
      Subscription.findOne = (q) => Promise.resolve(String(q.collegeId) === companyA ? { status: 'active', endDate: new Date(Date.now() + 86400000) } : null);
      College.findById = () => ({ select() { return { lean: async () => ({ planExpiry: new Date(Date.now() - 86400000) }) }; } });

      // Active company A passes subscription gate (hits 403? No, hits downstream CoA stub or 500? Use lightweight route mount -> check NOT 403!)
      const sign = (id, role, cid) => jwt.sign({ id, sub: id, role, collegeId: cid, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '5m' });

      const expAcct = await request(app)
        .get('/api/v1/company/finance/accounts')
        .set('Authorization', `Bearer ${sign('607f1f77bcf86cd799439002', 'accountant', companyB)}`);
      assert.strictEqual(expAcct.status, 403);
      assert.strictEqual(expAcct.body.code, 'SUBSCRIPTION_REQUIRED');

      const expFac = await request(app)
        .get('/api/v1/company/finance/expenses')
        .set('Authorization', `Bearer ${sign('607f1f77bcf86cd799439003', 'faculty', companyB)}`);
      assert.strictEqual(expFac.status, 403);
      assert.strictEqual(expFac.body.code, 'SUBSCRIPTION_REQUIRED');

      // Cross-company spoofing attempt by Company A admin targeting Company B returns 403 college mismatch
      const spoof = await request(app)
        .get(`/api/v1/company/finance/accounts?collegeId=${companyB}`)
        .set('Authorization', `Bearer ${sign('607f1f77bcf86cd799439001', 'collegeAdmin', companyA)}`);
      assert.strictEqual(spoof.status, 403);
      assert.ok(String(spoof.body.message || '').toLowerCase().includes('mismatch'));

      // Active Company A ?search=cash MUST pass subscription gate and keep collegeId inside $and
      const { CoaAccount } = require('../backend/models/CompanyErp');
      const origCoaFind = CoaAccount.find;
      let capturedQuery = null;
      try {
        CoaAccount.find = (q) => {
          capturedQuery = q;
          return { sort() { return { lean: async () => [] }; } };
        };
        const activeSearch = await request(app)
          .get('/api/v1/company/finance/accounts?search=cash')
          .set('Authorization', `Bearer ${sign('607f1f77bcf86cd799439001', 'collegeAdmin', companyA)}`);
        assert.strictEqual(activeSearch.status, 200);
        assert.ok(Array.isArray(capturedQuery?.$and) && capturedQuery.$and.length === 2, 'Search must wrap tenant and regex $or in $and');
        assert.ok(JSON.stringify(capturedQuery.$and[0]).includes(companyA), 'Active search query must remain scoped to Company A');

        // Superadmin can inspect Company B even when Company B subscription is expired
        capturedQuery = null;
        const superView = await request(app)
          .get(`/api/v1/company/finance/accounts?collegeId=${companyB}`)
          .set('Authorization', `Bearer ${sign('607f1f77bcf86cd799439004', 'superadmin', null)}`);
        assert.strictEqual(superView.status, 200);
        assert.ok(JSON.stringify(capturedQuery).includes(companyB), 'Superadmin query must scope to selected Company B');
      } finally {
        CoaAccount.find = origCoaFind;
      }
    } finally {
      Subscription.findOne = origSubFindOne;
      College.findById = origCollegeFindById;
      User.findById = origUserFindById;
      if (origSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = origSecret;
    }
  });

  console.log(`\nSUMMARY: ${passed}/${total} passed.\n`);
  if (passed !== total) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
