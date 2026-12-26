/* ==========================================================================
 * VishvaERP — Advanced Specialist Role Consoles
 * Enhances Fees (Accountant), Library (Librarian), Hostel (Warden),
 * and Transport (Transport Manager) portals with full operational tooling.
 * ========================================================================== */
(function initSpecialistConsoles() {
  if (typeof window === 'undefined' || !window.api) return;

  const esc = (v) => (window.escapeHTML ? window.escapeHTML(String(v ?? '')) : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');
  const fmtMoney = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
  const req = (url, opts) => window.api.request(url, opts);
  const toast = (msg, type = 'info') => (window.showToast ? window.showToast(msg, type) : null);
  const getRole = () => (window.normalizeWebsiteRole ? window.normalizeWebsiteRole(window.api.getUser()?.role) : String(window.api.getUser()?.role || ''));

  function openModalSafe(id) {
    const m = document.getElementById(id);
    if (!m) return;
    if (m.style.display === 'none') m.style.display = '';
    m.classList.add('open', 'show');
    document.body.style.overflow = 'hidden';
  }
  function closeModalSafe(id) {
    const m = document.getElementById(id);
    if (m) m.classList.remove('open', 'show');
    document.body.style.overflow = '';
  }

  function ensureModal(id, title, bodyHtml, footerHtml, size = 'md') {
    let el = document.getElementById(id);
    if (el) el.remove();
    const widths = { sm: '420px', md: '560px', lg: '740px' };
    el = document.createElement('div');
    el.id = id;
    el.className = 'modal-backdrop';
    el.innerHTML = `
      <div class="modal" style="max-width:${widths[size] || '560px'}">
        <div class="modal-header">
          <div class="modal-title">${title}</div>
          <button class="modal-close" type="button" onclick="window.__closeSpecModal('${id}')"><i class="fas fa-times"></i></button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>`;
    document.body.appendChild(el);
    return el;
  }
  window.__openSpecModal = openModalSafe;
  window.__closeSpecModal = closeModalSafe;

  function injectBadgeHeader(label, pillText, pillColor = '#4F46E5') {
    const header = document.querySelector('.page-header');
    if (!header || header.querySelector('.specialist-badge')) return;
    const badge = document.createElement('span');
    badge.className = 'specialist-badge';
    badge.style.cssText = `display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;font-size:11.5px;font-weight:700;background:${pillColor}18;color:${pillColor};border:1px solid ${pillColor}33;margin-top:6px`;
    badge.innerHTML = `<i class="fas fa-shield-alt"></i> ${esc(label)}${pillText ? ` • ${esc(pillText)}` : ''}`;
    const target = header.querySelector('.page-subtitle') || header.firstElementChild;
    if (target) target.insertAdjacentElement('afterend', badge);
  }

  // ========================================================================
  // 1. ACCOUNTANT ADVANCED CONSOLE (pages/college-admin/fees.html)
  // ========================================================================
  async function enhanceAccountantPortal() {
    const tabHost = document.getElementById('viewFeesTab')?.parentElement;
    if (!tabHost || document.getElementById('viewReceiptsTab')) return;

    const role = getRole();
    try {
      const overview = await req('/dashboard/specialist?role=accountant', { silent: true });
      const k = overview.kpis || {};
      const label = role === 'accountant' ? 'Accountant Finance Desk' : 'Finance Controller';
      injectBadgeHeader(label, `${k.collectionRate || 0}% collected • ${k.openFeeTickets || 0} open fee tickets`, '#059669');
    } catch {}

    const addTab = (id, label, icon) => {
      const btn = document.createElement('button');
      btn.id = id;
      btn.className = 'btn btn-sm btn-secondary';
      btn.innerHTML = `<i class="fas ${icon}" style="margin-right:5px"></i>${label}`;
      tabHost.appendChild(btn);
      return btn;
    };

    const receiptsTab = addTab('viewReceiptsTab', 'Receipts & Settlement', 'fa-file-invoice');
    const refundsTab = addTab('viewRefundsTab', 'Payments & Refunds', 'fa-rotate-left');
    const ledgerTab = addTab('viewLedgerTab', 'Student Ledger', 'fa-book-open');

    const contentRoot = document.getElementById('overdueCard')?.parentElement;
    const makeCard = (id, title, bodyHtml) => {
      const card = document.createElement('div');
      card.id = id;
      card.className = 'card';
      card.style.display = 'none';
      card.innerHTML = `<div class="card-header"><div class="card-title">${title}</div></div><div class="card-body">${bodyHtml}</div>`;
      contentRoot.appendChild(card);
      return card;
    };

    const receiptsCard = makeCard('receiptsDeskCard', '<i class="fas fa-file-invoice text-emerald-600 mr-2"></i>Receipts & Settlement Summary', '<div id="settlementSummaryBox" style="margin-bottom:16px"></div><div class="table-wrap"><table class="erp-table"><thead><tr><th>Receipt No</th><th>User ID</th><th>Amount</th><th>Payment Ref</th><th>Date</th><th>Actions</th></tr></thead><tbody id="receiptsDeskBody"></tbody></table></div>');
    const refundsCard = makeCard('refundsDeskCard', '<i class="fas fa-rotate-left text-rose-600 mr-2"></i>Gateway Payments & Refund Operations', '<div class="table-wrap"><table class="erp-table"><thead><tr><th>Receipt</th><th>Student / User</th><th>Amount</th><th>Status</th><th>Refund Status</th><th>Date</th><th>Actions</th></tr></thead><tbody id="refundsDeskBody"></tbody></table></div>');
    const ledgerCard = makeCard('ledgerDeskCard', '<i class="fas fa-book-open text-indigo-600 mr-2"></i>Individual Student Financial Ledger', `
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
        <select class="form-control" id="ledgerStudentSelect" style="flex:1;min-width:240px"><option value="">Loading students...</option></select>
        <button class="btn btn-primary btn-sm" id="loadLedgerBtn"><i class="fas fa-magnifying-glass"></i> Load Ledger</button>
      </div>
      <div id="ledgerResultBox" style="color:#64748B;font-size:13px">Select a student to inspect full invoices, waivers, scholarships, and pending balance.</div>
    `);

    const hideExtraCards = () => {
      [receiptsCard, refundsCard, ledgerCard].forEach((c) => { c.style.display = 'none'; });
      [receiptsTab, refundsTab, ledgerTab].forEach((b) => { b.className = 'btn btn-sm btn-secondary'; b.style.background = ''; });
    };

    const origSwitch = window.switchFeeView;
    window.switchFeeView = function wrappedSwitchFeeView(view) {
      hideExtraCards();
      if (typeof origSwitch === 'function') origSwitch(view);
    };

    const activateExtraTab = (btn, card) => {
      ['feesCard', 'installmentsCard', 'overdueCard'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
      ['viewFeesTab', 'viewInstallmentsTab', 'viewOverdueTab'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) { el.className = 'btn btn-sm btn-secondary'; el.style.background = ''; }
      });
      hideExtraCards();
      btn.className = 'btn btn-sm btn-primary';
      btn.style.background = 'linear-gradient(135deg,#4F46E5,#7C3AED)';
      card.style.display = '';
    };

    receiptsTab.onclick = async () => {
      activateExtraTab(receiptsTab, receiptsCard);
      const sumBox = document.getElementById('settlementSummaryBox');
      const tbody = document.getElementById('receiptsDeskBody');
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:#94A3B8">Loading receipts & settlement...</td></tr>';
      try {
        const [recRes, setRes] = await Promise.all([
          req('/fees/receipts?limit=100', { silent: true }),
          req('/fees/reports/settlement', { silent: true }).catch(() => ({})),
        ]);
        const s = setRes.report || setRes.settlement || setRes || {};
        // /fees/reports/settlement returns { gross, refunded, net, payments } in paise
        const grossPaise = Number(s.gross ?? s.grossAmount ?? s.totalCollected ?? 0);
        const refundedPaise = Number(s.refunded ?? s.refundedAmount ?? s.totalRefunded ?? 0);
        const netPaise = Number(s.net ?? s.netAmount ?? s.netSettlement ?? (grossPaise - refundedPaise));
        const txCount = s.payments ?? s.transactionCount ?? s.totalPayments ?? (recRes.receipts || []).length;
        sumBox.innerHTML = `
          <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">
            <div class="stat-card" style="padding:14px"><div class="stat-label">Gateway Gross</div><div class="stat-value" style="font-size:18px">${fmtMoney(grossPaise / 100)}</div></div>
            <div class="stat-card" style="padding:14px"><div class="stat-label">Transactions</div><div class="stat-value" style="font-size:18px">${txCount}</div></div>
            <div class="stat-card" style="padding:14px"><div class="stat-label">Refunded</div><div class="stat-value" style="font-size:18px;color:#DC2626">${fmtMoney(refundedPaise / 100)}</div></div>
            <div class="stat-card" style="padding:14px"><div class="stat-label">Net Settlement</div><div class="stat-value" style="font-size:18px;color:#059669">${fmtMoney(netPaise / 100)}</div></div>
          </div>`;
        const rows = recRes.receipts || recRes.items || [];
        tbody.innerHTML = rows.map((r) => `
          <tr>
            <td><code>${esc(r.receiptNo || r.id || r._id)}</code></td>
            <td style="font-size:12px;color:#475569">${esc(r.userId || '—')}</td>
            <td style="font-weight:700">${fmtMoney(Number(r.amount || 0) / 100)}</td>
            <td style="font-size:12px">${esc(r.razorpayPaymentId || 'Manual')}</td>
            <td style="font-size:12px">${fmtDate(r.createdAt || r.date)}</td>
            <td style="white-space:nowrap">
              <button class="btn btn-xs btn-secondary" onclick="window.downloadReceiptPdf('${esc(r.id || r._id)}')"><i class="fas fa-file-pdf text-rose-600"></i> PDF</button>
              ${r.feeId ? `<button class="btn btn-xs btn-primary" onclick="window.emailFeeReceipt('${esc(r.feeId)}')"><i class="fas fa-envelope"></i> Email</button>` : ''}
            </td>
          </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;padding:24px;color:#94A3B8">No receipts found yet</td></tr>';
      } catch (err) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#DC2626">${esc(err.message || 'Failed to load')}</td></tr>`;
      }
    };

    window.downloadReceiptPdf = (receiptId) => {
      window.api.openProtectedDownload(`/api/fees/receipts/${receiptId}/pdf`).catch((e) => toast(e.message || 'PDF download failed', 'error'));
    };

    window.emailFeeReceipt = async (feeId) => {
      try {
        const res = await req(`/reports/fee-receipt/${feeId}/email`, { method: 'POST' });
        toast(res.message || 'Receipt emailed to student/parent', 'success');
      } catch (e) {
        toast(e.message || 'Could not email receipt', 'error');
      }
    };

    refundsTab.onclick = async () => {
      activateExtraTab(refundsTab, refundsCard);
      const tbody = document.getElementById('refundsDeskBody');
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:#94A3B8">Loading payment transactions...</td></tr>';
      try {
        const res = await req('/fees/payments/all?limit=100', { silent: true });
        const payments = res.payments || res.items || [];
        tbody.innerHTML = payments.map((p) => {
          const refunded = p.refundStatus === 'processed' || p.refundStatus === 'created';
          return `
            <tr>
              <td><code>${esc(p.receipt || p.id || p._id)}</code></td>
              <td style="font-size:12px">${esc(p.userId || p.studentId || '—')}</td>
              <td style="font-weight:700">${fmtMoney(Number(p.amount || 0) / 100)}</td>
              <td><span class="badge badge-info">${esc(p.status)}</span></td>
              <td>${refunded ? `<span class="badge badge-warning">${esc(p.refundStatus)}</span>` : '<span style="color:#94A3B8">—</span>'}</td>
              <td style="font-size:12px">${fmtDate(p.paidAt || p.createdAt)}</td>
              <td>${!refunded && (p.status === 'captured' || p.status === 'completed')
                ? `<button class="btn btn-xs btn-danger" onclick="window.openRefundModal('${esc(p.id || p._id)}', ${Number(p.amount || 0)})"><i class="fas fa-rotate-left"></i> Refund</button>`
                : '—'}</td>
            </tr>`;
        }).join('') || '<tr><td colspan="7" style="text-align:center;padding:24px;color:#94A3B8">No gateway payments recorded yet</td></tr>';
      } catch (err) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#DC2626">${esc(err.message || 'Failed to load')}</td></tr>`;
      }
    };

    window.openRefundModal = (paymentId, maxPaise) => {
      ensureModal('refundFeeModal', 'Issue Payment Refund', `
        <input type="hidden" id="refundPayId" value="${esc(paymentId)}">
        <div class="form-group mb-3"><label class="form-label">Refund Amount (INR)</label><input class="form-control" type="number" id="refundInrAmt" value="${(maxPaise / 100).toFixed(0)}" min="1" max="${maxPaise / 100}"></div>
        <div class="form-group"><label class="form-label">Reason *</label><input class="form-control" id="refundReasonInput" placeholder="e.g. Duplicate transaction / fee revision"></div>
      `, `
        <button class="btn btn-secondary" onclick="window.__closeSpecModal('refundFeeModal')">Cancel</button>
        <button class="btn btn-danger" onclick="window.executeRefundPayment()"><i class="fas fa-check"></i> Process Refund</button>
      `);
      window.__openSpecModal('refundFeeModal');
    };

    window.executeRefundPayment = async () => {
      const id = document.getElementById('refundPayId')?.value;
      const inr = Number(document.getElementById('refundInrAmt')?.value || 0);
      const reason = document.getElementById('refundReasonInput')?.value.trim();
      if (!id || inr <= 0 || !reason) return toast('Valid amount and reason required', 'warning');
      try {
        const res = await req(`/fees/${id}/refund`, { method: 'POST', body: JSON.stringify({ amount: Math.round(inr * 100), reason }) });
        window.__closeSpecModal('refundFeeModal');
        toast(`Refund ${res.refundStatus || 'processed'} (${res.refundId || ''})`, 'success');
        refundsTab.click();
      } catch (e) {
        toast(e.message || 'Refund failed', 'error');
      }
    };

    ledgerTab.onclick = async () => {
      activateExtraTab(ledgerTab, ledgerCard);
      const sel = document.getElementById('ledgerStudentSelect');
      if (sel && sel.options.length <= 1) {
        try {
          const res = await req('/fees/assignable-students', { silent: true });
          const list = res.students || [];
          sel.innerHTML = '<option value="">Choose student...</option>' + list.map((s) => `<option value="${esc(s._id)}">${esc(s.name)} (${esc(s.rollNo || s.email)})</option>`).join('');
        } catch {}
      }
    };

    document.getElementById('loadLedgerBtn').onclick = async () => {
      const sid = document.getElementById('ledgerStudentSelect')?.value;
      const box = document.getElementById('ledgerResultBox');
      if (!sid) return toast('Please choose a student first', 'warning');
      box.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading student financial ledger...';
      try {
        const res = await req(`/fees/ledger/${sid}`, { silent: true });
        const s = res.summary || {};
        const fees = res.fees || [];
        box.innerHTML = `
          <div class="stats-grid" style="grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px">
            <div class="stat-card" style="padding:12px"><div class="stat-label">Total Invoiced</div><div class="stat-value" style="font-size:18px">${fmtMoney(s.totalInvoiced)}</div></div>
            <div class="stat-card" style="padding:12px"><div class="stat-label">Collected</div><div class="stat-value" style="font-size:18px;color:#059669">${fmtMoney(s.totalPaid)}</div></div>
            <div class="stat-card" style="padding:12px"><div class="stat-label">Discounts / Waived</div><div class="stat-value" style="font-size:18px;color:#6366F1">${fmtMoney((s.totalDiscount || 0) + (s.totalWaived || 0))}</div></div>
            <div class="stat-card" style="padding:12px"><div class="stat-label">Outstanding Balance</div><div class="stat-value" style="font-size:18px;color:#DC2626">${fmtMoney(s.totalPending)}</div></div>
          </div>
          <div class="table-wrap"><table class="erp-table"><thead><tr><th>Fee Type</th><th>Semester</th><th>Amount</th><th>Paid</th><th>Due Date</th><th>Status</th><th>Receipt</th></tr></thead><tbody>
            ${fees.map((f) => `<tr><td>${esc(f.feeType)}</td><td>${esc(f.semester || '—')}</td><td>${fmtMoney(f.amount)}</td><td>${fmtMoney(f.paidAmount)}</td><td>${fmtDate(f.dueDate)}</td><td><span class="badge badge-info">${esc(f.status)}</span></td><td>${f.receiptNo ? `<button class="btn btn-xs btn-secondary" onclick="window.emailFeeReceipt('${esc(f._id)}')"><i class="fas fa-envelope"></i></button>` : '—'}</td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#94A3B8">No fee records for this student</td></tr>'}
          </tbody></table></div>`;
      } catch (e) {
        box.innerHTML = `<div style="color:#DC2626">${esc(e.message || 'Failed to load ledger')}</div>`;
      }
    };
  }

  // ========================================================================
  // 2. LIBRARIAN ADVANCED CONSOLE (pages/college-admin/library.html)
  // ========================================================================
  async function enhanceLibrarianPortal() {
    const tabsNav = document.querySelector('.tabs-nav');
    const statRow = document.querySelector('.stat-row');
    if (!tabsNav || !statRow || document.getElementById('tabReservesBtn')) return;

    const heroSub = document.querySelector('.lib-hero p');
    if (heroSub && getRole() === 'librarian') {
      heroSub.insertAdjacentHTML('afterend', '<span style="display:inline-block;margin-top:6px;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,0.2);font-size:11px;font-weight:700"><i class="fas fa-book-medical mr-1"></i>Librarian Operations Desk</span>');
    }

    // Add Fines Collected + Pending Fines stat cards cleanly (3x2 balanced grid on desktop)
    statRow.style.gridTemplateColumns = 'repeat(auto-fit, minmax(300px, 1fr))';
    statRow.insertAdjacentHTML('beforeend', `
      <div class="stat-card"><div class="stat-icon bg-emerald-50 text-emerald-700"><i class="fas fa-indian-rupee-sign"></i></div><div><div class="stat-number" id="statFineCollected">-</div><div class="stat-label">Fines Collected</div></div></div>
      <div class="stat-card"><div class="stat-icon bg-amber-50 text-amber-700"><i class="fas fa-hand-holding-dollar"></i></div><div><div class="stat-number" id="statFinePending">-</div><div class="stat-label">Pending Fines</div></div></div>
    `);

    const syncFineStats = async () => {
      try {
        const res = await req('/library/stats', { silent: true });
        const s = res.stats || res.data || res;
        const elCol = document.getElementById('statFineCollected');
        const elPen = document.getElementById('statFinePending');
        if (elCol) elCol.textContent = fmtMoney(s.totalFineCollected || 0);
        if (elPen) elPen.textContent = fmtMoney(s.pendingFines || 0);
        const catDiv = document.getElementById('libCategoryStats');
        if (catDiv) {
          const cats = Object.entries(s.categoryBreakdown || {});
          const tops = s.topBorrowed || [];
          catDiv.innerHTML = `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
              <div class="data-card" style="margin:0"><h4 style="font-weight:800;margin-bottom:10px">Category Stock</h4>${cats.map(([c, n]) => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #F1F5F9;font-size:13px"><span>${esc(c)}</span><strong>${n} titles</strong></div>`).join('') || 'No category data'}</div>
              <div class="data-card" style="margin:0"><h4 style="font-weight:800;margin-bottom:10px">Most Borrowed Titles</h4>${tops.map((t) => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #F1F5F9;font-size:13px"><span>${esc(t.title)}</span><strong>${t.count} loans</strong></div>`).join('') || 'No loan analytics yet'}</div>
            </div>`;
        }
      } catch {}
    };
    syncFineStats();

    // Add Scan Overdue, Remind Borrowers, Import CSV, Circulation Export controls to hero
    const heroActions = document.querySelector('.lib-hero div[style*="gap:8px"]');
    if (heroActions) {
      heroActions.insertAdjacentHTML('afterbegin', `
        <button class="btn" style="background:rgba(255,255,255,0.18);color:white;border:1px solid rgba(255,255,255,0.25)" onclick="window.libScanOverdue()"><i class="fas fa-rotate"></i> Scan Overdues</button>
        <button class="btn" style="background:rgba(255,255,255,0.18);color:white;border:1px solid rgba(255,255,255,0.25)" onclick="window.libSendReminders()"><i class="fas fa-bell"></i> Remind Overdue</button>
        <button class="btn" style="background:rgba(255,255,255,0.18);color:white;border:1px solid rgba(255,255,255,0.25)" onclick="window.openBulkBookModal()"><i class="fas fa-file-import"></i> Bulk Import</button>
        <button class="btn" style="background:rgba(255,255,255,0.18);color:white;border:1px solid rgba(255,255,255,0.25)" onclick="window.api.openProtectedDownload('/api/library/export?type=circulation')"><i class="fas fa-file-csv"></i> Circulation CSV</button>
      `);
    }

    // Add ISBN Quick Lookup right next to catalogSearch
    const catalogSearch = document.getElementById('catalogSearch');
    if (catalogSearch && catalogSearch.parentElement) {
      catalogSearch.parentElement.insertAdjacentHTML('afterbegin', `
        <div style="display:flex;gap:4px">
          <input type="text" id="isbnQuickInput" placeholder="Lookup ISBN/Barcode..." class="form-control" style="width:165px;font-size:12.5px">
          <button class="btn btn-secondary btn-sm" onclick="window.lookupIsbn()"><i class="fas fa-barcode"></i></button>
        </div>
      `);
    }

    // Tabs for Reservations & Fine Desk
    const resBtn = document.createElement('button');
    resBtn.id = 'tabReservesBtn';
    resBtn.className = 'tab-item';
    resBtn.innerHTML = '<i class="fas fa-bookmark"></i> Reservations &amp; Fines Desk';
    tabsNav.appendChild(resBtn);

    const erpContent = tabsNav.parentElement;
    const resPane = document.createElement('div');
    resPane.id = 'tabContentReserves';
    resPane.className = 'tab-content';
    resPane.style.display = 'none';
    resPane.innerHTML = `
      <div class="data-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px">
          <h3 style="font-size:15px;font-weight:800;margin:0"><i class="fas fa-bookmark text-indigo-600 mr-2"></i>Reservation Holds &amp; Fine Ledger</h3>
          <div style="display:flex;gap:8px">
            <button class="btn btn-secondary btn-sm" onclick="window.libScanOverdue()"><i class="fas fa-sync"></i> Recalculate Fines</button>
            <button class="btn btn-primary btn-sm" onclick="window.libSendReminders()"><i class="fas fa-paper-plane"></i> Send Due Reminders</button>
          </div>
        </div>
        <div class="table-wrap"><table class="table-modern"><thead><tr><th>Borrower</th><th>Book</th><th>Status</th><th>Due Date</th><th>Fine</th><th style="text-align:right">Operations</th></tr></thead><tbody id="libOpsBody"></tbody></table></div>
      </div>
      <div id="libCategoryStats"></div>
    `;
    erpContent.appendChild(resPane);

    const origSwitch = window.switchTab;
    window.switchTab = function wrappedSwitchTab(tab) {
      resPane.style.display = 'none';
      if (typeof origSwitch === 'function') origSwitch(tab);
      if (tab === 'reserves') {
        document.querySelectorAll('.tab-item').forEach((el) => el.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach((el) => { el.style.display = 'none'; });
        resBtn.classList.add('active');
        resPane.style.display = 'block';
        window.loadReservesAndFines();
        syncFineStats();
      }
    };
    resBtn.onclick = () => window.switchTab('reserves');

    window.loadReservesAndFines = async () => {
      const tbody = document.getElementById('libOpsBody');
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:#94A3B8">Loading holds & fines...</td></tr>';
      try {
        const res = await req('/library/issues?limit=200', { silent: true });
        const rows = (res.records || res.data || []).filter((r) => r.status === 'reserved' || r.status === 'overdue' || r.status === 'lost' || (r.fine || 0) > 0 || r.status === 'issued');
        tbody.innerHTML = rows.map((r) => `
          <tr>
            <td><strong>${esc(r.userId?.name || 'Borrower')}</strong><br><span style="font-size:11px;color:#64748B">${esc(r.userId?.rollNo || r.userId?.email || '')}</span></td>
            <td>${esc(r.bookId?.title || 'Book')}</td>
            <td><span class="badge-status badge-${esc(r.status)}">${esc(r.status)}</span></td>
            <td>${fmtDate(r.dueDate)}</td>
            <td style="font-weight:700;color:${r.fine > 0 && !r.finePaid ? '#DC2626' : '#059669'}">${fmtMoney(r.fine || 0)} ${r.finePaid ? '(Paid)' : ''}</td>
            <td style="text-align:right;white-space:nowrap">
              ${r.status === 'reserved' ? `<button class="btn btn-primary btn-sm" onclick="window.fulfillHold('${esc(r._id)}')"><i class="fas fa-check"></i> Fulfill</button> <button class="btn btn-secondary btn-sm" onclick="window.cancelHold('${esc(r._id)}')"><i class="fas fa-times"></i></button>` : ''}
              ${(r.status === 'issued' || r.status === 'overdue') ? `<button class="btn btn-secondary btn-sm" onclick="window.markLostBook('${esc(r._id)}')" style="color:#B91C1C"><i class="fas fa-book-skull"></i> Lost</button>` : ''}
              ${Number(r.fine || 0) > 0 && !r.finePaid ? `<button class="btn btn-primary btn-sm" onclick="window.collectOrWaiveFine('${esc(r._id)}', false)">Collect</button> <button class="btn btn-secondary btn-sm" onclick="window.collectOrWaiveFine('${esc(r._id)}', true)">Waive</button>` : ''}
            </td>
          </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;padding:24px;color:#94A3B8">No reservations or fines queued</td></tr>';
      } catch (e) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#DC2626">${esc(e.message)}</td></tr>`;
      }
    };

    window.lookupIsbn = async () => {
      const code = document.getElementById('isbnQuickInput')?.value.trim();
      if (!code) return toast('Enter an ISBN or barcode', 'warning');
      try {
        const res = await req(`/library/isbn/${encodeURIComponent(code)}`);
        const b = res.book || res.data;
        toast(`Found: ${b.title} (${b.availableCopies}/${b.totalCopies} on stacks)`, 'success');
      } catch (e) {
        toast(e.message || 'ISBN/Barcode not found in catalog', 'error');
      }
    };

    window.libScanOverdue = async () => {
      try {
        const res = await req('/library/scan-overdue', { method: 'POST', body: JSON.stringify({}) });
        toast(res.message || `Updated ${res.updatedCount || 0} overdue loans`, 'success');
        if (window.loadStats) window.loadStats();
        syncFineStats();
        window.loadReservesAndFines();
      } catch (e) {
        toast(e.message || 'Overdue scan failed', 'error');
      }
    };

    window.libSendReminders = async () => {
      try {
        const res = await req('/library/remind-overdue', { method: 'POST', body: JSON.stringify({}) });
        toast(res.message || `Sent ${res.sent || 0} reminders`, 'success');
      } catch (e) {
        toast(e.message || 'Failed to dispatch reminders', 'error');
      }
    };

    window.fulfillHold = async (id) => {
      try {
        await req(`/library/fulfill-reservation/${id}`, { method: 'POST', body: JSON.stringify({}) });
        toast('Reservation fulfilled and issued', 'success');
        syncFineStats();
        window.loadReservesAndFines();
      } catch (e) { toast(e.message || 'Failed to fulfill reservation', 'error'); }
    };

    window.cancelHold = async (id) => {
      try {
        await req(`/library/cancel-reservation/${id}`, { method: 'POST', body: JSON.stringify({}) });
        toast('Reservation cancelled', 'info');
        syncFineStats();
        window.loadReservesAndFines();
      } catch (e) { toast(e.message || 'Failed to cancel reservation', 'error'); }
    };

    window.collectOrWaiveFine = async (id, waive) => {
      try {
        await req(`/library/pay-fine/${id}`, { method: 'POST', body: JSON.stringify({ waive }) });
        toast(waive ? 'Fine waived' : 'Fine collected', 'success');
        syncFineStats();
        window.loadReservesAndFines();
      } catch (e) { toast(e.message || 'Failed to update fine', 'error'); }
    };

    window.markLostBook = async (id) => {
      const cost = window.prompt('Replacement charge (INR):', '500');
      if (cost === null) return;
      try {
        await req(`/library/lost/${id}`, { method: 'POST', body: JSON.stringify({ replacementCost: Number(cost) || 500 }) });
        toast('Loan marked as lost and inventory adjusted', 'warning');
        syncFineStats();
        window.loadReservesAndFines();
      } catch (e) { toast(e.message || 'Failed to mark book as lost', 'error'); }
    };

    window.openBulkBookModal = () => {
      ensureModal('bulkBookImportModal', 'Bulk Catalog Import (JSON / CSV Lines)', `
        <p style="font-size:12px;color:#64748B;margin-bottom:8px">Paste lines formatted as <code>Title, Author, ISBN, Category, Copies, Shelf</code></p>
        <textarea class="form-control" id="bulkBookCsvInput" rows="7" placeholder="Clean Code, Robert C. Martin, 9780132350884, Computer Science, 4, CS-12"></textarea>
      `, `
        <button class="btn btn-secondary" onclick="window.__closeSpecModal('bulkBookImportModal')">Cancel</button>
        <button class="btn btn-primary" onclick="window.submitBulkBooks()"><i class="fas fa-upload"></i> Import Books</button>
      `);
      window.__openSpecModal('bulkBookImportModal');
    };

    window.submitBulkBooks = async () => {
      const raw = document.getElementById('bulkBookCsvInput')?.value || '';
      const books = raw.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
        const [title, author, isbn, category, totalCopies, location] = line.split(',').map((s) => (s || '').trim());
        return { title, author, isbn, category: category || 'General', totalCopies: Number(totalCopies) || 1, location };
      }).filter((b) => b.title && b.author);
      if (!books.length) return toast('Enter at least one valid "Title, Author" line', 'warning');
      try {
        const res = await req('/library/books/bulk', { method: 'POST', body: JSON.stringify({ books }) });
        window.__closeSpecModal('bulkBookImportModal');
        toast(`Imported ${res.count || books.length} books`, 'success');
        if (window.loadBooks) window.loadBooks();
        if (window.loadStats) window.loadStats();
      } catch (e) {
        toast(e.message || 'Bulk import failed', 'error');
      }
    };
  }

  // ========================================================================
  // 3. WARDEN ADVANCED COMMAND CENTER (pages/college-admin/hostel.html)
  // ========================================================================
  async function enhanceWardenPortal() {
    const blocksContainer = document.getElementById('hostelBlocksContainer');
    if (!blocksContainer || document.getElementById('wardenTabBar')) return;

    injectBadgeHeader(getRole() === 'warden' ? 'Warden Command Center' : 'Hostel Operations Desk', 'Applications, Outpasses, Mess & Night Roll Call', '#7C3AED');

    const tabBar = document.createElement('div');
    tabBar.id = 'wardenTabBar';
    tabBar.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px';
    tabBar.innerHTML = `
      <button class="btn btn-sm btn-primary" data-wtab="blocks"><i class="fas fa-building"></i> Blocks &amp; Rooms</button>
      <button class="btn btn-sm btn-secondary" data-wtab="apps"><i class="fas fa-file-signature"></i> Applications</button>
      <button class="btn btn-sm btn-secondary" data-wtab="passes"><i class="fas fa-id-card"></i> Outpasses &amp; Gate QR</button>
      <button class="btn btn-sm btn-secondary" data-wtab="mess"><i class="fas fa-utensils"></i> Mess Menu</button>
      <button class="btn btn-sm btn-secondary" data-wtab="rollcall"><i class="fas fa-clipboard-user"></i> Night Roll Call</button>
    `;
    blocksContainer.parentNode.insertBefore(tabBar, blocksContainer);

    // Extra action buttons on page-header
    const hdrBtns = document.querySelector('.page-header div[style*="flex-wrap"]');
    if (hdrBtns) {
      hdrBtns.insertAdjacentHTML('beforeend', `
        <button class="btn btn-secondary" onclick="window.openDeallocateModal()"><i class="fas fa-user-minus" style="margin-right:6px"></i> Deallocate Bed</button>
        <button class="btn btn-secondary" onclick="window.openMaintenanceModal()"><i class="fas fa-wrench" style="margin-right:6px"></i> Room Maintenance</button>
      `);
    }

    const hostParent = blocksContainer.parentNode;
    const makePane = (id) => {
      const d = document.createElement('div');
      d.id = id;
      d.style.display = 'none';
      hostParent.appendChild(d);
      return d;
    };
    const appsPane = makePane('wardenAppsPane');
    const passesPane = makePane('wardenPassesPane');
    const messPane = makePane('wardenMessPane');
    const rollPane = makePane('wardenRollPane');

    const switchWardenTab = (key) => {
      tabBar.querySelectorAll('button').forEach((b) => { b.className = b.dataset.wtab === key ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary'; });
      blocksContainer.style.display = key === 'blocks' ? 'grid' : 'none';
      appsPane.style.display = key === 'apps' ? '' : 'none';
      passesPane.style.display = key === 'passes' ? '' : 'none';
      messPane.style.display = key === 'mess' ? '' : 'none';
      rollPane.style.display = key === 'rollcall' ? '' : 'none';
      if (key === 'apps') loadHostelApps();
      if (key === 'passes') loadOutpasses();
      if (key === 'mess') loadMessEditor();
      if (key === 'rollcall') loadRollCallUI();
    };
    tabBar.querySelectorAll('button').forEach((b) => { b.onclick = () => switchWardenTab(b.dataset.wtab); });

    async function loadHostelApps() {
      appsPane.innerHTML = '<div class="card"><div class="card-body">Loading hostel admission applications...</div></div>';
      try {
        const res = await req('/hostel/applications', { silent: true });
        const list = res.applications || [];
        appsPane.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">Hostel Admission Applications</div></div><div class="table-wrap"><table class="erp-table"><thead><tr><th>Student</th><th>Hostel Block</th><th>Room Type</th><th>Emergency Contact</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          ${list.map((a) => `<tr><td><strong>${esc(a.studentId?.name || 'Student')}</strong><br><span style="font-size:11px;color:#64748B">${esc(a.studentId?.rollNo || '')}</span></td><td>${esc(a.hostelId?.name || '—')}</td><td>${esc(a.requestedRoomType || 'double')}</td><td>${esc(a.emergencyContact?.phone || a.emergencyContact || '—')}</td><td><span class="badge badge-info">${esc(a.status)}</span></td><td style="white-space:nowrap">${a.status === 'pending' || a.status === 'waitlisted' ? `<button class="btn btn-xs btn-primary" onclick="window.reviewHostelApp('${esc(a._id)}','approved')">Approve</button> <button class="btn btn-xs btn-secondary" onclick="window.reviewHostelApp('${esc(a._id)}','waitlisted')">Waitlist</button> <button class="btn btn-xs btn-danger" onclick="window.reviewHostelApp('${esc(a._id)}','rejected')">Reject</button>` : 'Reviewed'}</td></tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:#94A3B8;padding:24px">No applications submitted</td></tr>'}
        </tbody></table></div></div>`;
      } catch (e) { appsPane.innerHTML = `<div class="card"><div class="card-body text-rose-600">${esc(e.message)}</div></div>`; }
    }

    window.reviewHostelApp = async (id, status) => {
      try {
        await req(`/hostel/applications/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        toast(`Application marked ${status}`, 'success');
        loadHostelApps();
      } catch (e) { toast(e.message || 'Failed to update application', 'error'); }
    };

    async function loadOutpasses() {
      passesPane.innerHTML = '<div class="card"><div class="card-body">Loading outpasses & gate passes...</div></div>';
      try {
        const [outRes, gpRes] = await Promise.all([
          req('/hostel/outpass', { silent: true }),
          req('/gatepass/all', { silent: true }).catch(() => ({ passes: [] })),
        ]);
        const outpasses = outRes.outpasses || [];
        const gatepasses = gpRes.passes || [];
        passesPane.innerHTML = `
          <div class="card mb-4"><div class="card-body" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <input class="form-control" id="qrVerifyInput" placeholder="Enter / Scan Gate Pass QR Code (e.g. GP-XXXXXXXX)" style="flex:1;min-width:220px">
            <button class="btn btn-primary btn-sm" onclick="window.verifyGateQr()"><i class="fas fa-qrcode"></i> Verify Pass QR</button>
          </div></div>
          <div class="card mb-4"><div class="card-header"><div class="card-title">Hostel Outpass Requests</div></div><div class="table-wrap"><table class="erp-table"><thead><tr><th>Resident</th><th>Reason</th><th>Out / Expected Return</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            ${outpasses.map((o) => `<tr><td><strong>${esc(o.studentId?.name || 'Resident')}</strong></td><td>${esc(o.reason)}</td><td style="font-size:12px">${fmtDate(o.outTime)} → ${fmtDate(o.expectedReturnTime)}</td><td><span class="badge badge-info">${esc(o.status)}</span></td><td>${o.status === 'pending' ? `<button class="btn btn-xs btn-primary" onclick="window.reviewOutpass('${esc(o._id)}','approved')">Approve</button> <button class="btn btn-xs btn-danger" onclick="window.reviewOutpass('${esc(o._id)}','rejected')">Reject</button>` : o.status === 'approved' ? `<button class="btn btn-xs btn-secondary" onclick="window.reviewOutpass('${esc(o._id)}','completed')">Mark Returned</button>` : '—'}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:#94A3B8">No hostel outpasses</td></tr>'}
          </tbody></table></div></div>
          <div class="card"><div class="card-header"><div class="card-title">Mobile Digital Gate Passes</div></div><div class="table-wrap"><table class="erp-table"><thead><tr><th>Student</th><th>Reason</th><th>QR Code</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            ${gatepasses.map((g) => `<tr><td>${esc(g.studentName || 'Student')}</td><td>${esc(g.reason)}</td><td><code>${esc(g.qrCode)}</code></td><td><span class="badge badge-info">${esc(g.status)}</span></td><td>${g.status === 'pending' ? `<button class="btn btn-xs btn-primary" onclick="window.approveMobileGate('${esc(g._id)}','approved')">Approve</button> <button class="btn btn-xs btn-danger" onclick="window.approveMobileGate('${esc(g._id)}','rejected')">Reject</button>` : '—'}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:#94A3B8">No digital gate passes</td></tr>'}
          </tbody></table></div></div>`;
      } catch (e) { passesPane.innerHTML = `<div class="card"><div class="card-body text-rose-600">${esc(e.message)}</div></div>`; }
    }

    window.verifyGateQr = async () => {
      const qrCode = document.getElementById('qrVerifyInput')?.value.trim();
      if (!qrCode) return toast('Enter a QR code', 'warning');
      try {
        const res = await req('/gatepass/verify', { method: 'POST', body: JSON.stringify({ qrCode }) });
        toast(res.valid ? `VALID PASS for ${res.gatePass?.studentName || 'Resident'}` : `Pass status: ${res.gatePass?.status}`, res.valid ? 'success' : 'warning');
      } catch (e) { toast(e.message || 'Pass not found', 'error'); }
    };

    window.reviewOutpass = async (id, status) => {
      try {
        await req(`/hostel/outpass/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        toast(`Outpass ${status}`, 'success');
        loadOutpasses();
      } catch (e) { toast(e.message || 'Failed to update outpass', 'error'); }
    };

    window.approveMobileGate = async (passId, status) => {
      try {
        await req('/gatepass/approve', { method: 'POST', body: JSON.stringify({ passId, status }) });
        toast(`Gate pass ${status}`, 'success');
        loadOutpasses();
      } catch (e) { toast(e.message || 'Failed to update gate pass', 'error'); }
    };

    async function loadMessEditor() {
      messPane.innerHTML = '<div class="card"><div class="card-body">Loading mess menu...</div></div>';
      try {
        const res = await req('/hostel/mess-menu', { silent: true });
        const menu = res.menu || {};
        const mealKeys = ['breakfast', 'lunch', 'snacks', 'dinner'];
        messPane.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">Daily Hostel Mess Menu Editor</div><button class="btn btn-primary btn-sm" onclick="window.saveMessMenu()"><i class="fas fa-save"></i> Save Schedule</button></div><div class="card-body"><div class="form-grid-2">
          ${mealKeys.map((k) => {
            const m = menu[k] || {};
            return `<div class="form-group mb-3"><label class="form-label">${esc(m.label || k)} (${esc(m.time || 'Standard')}) — comma-separated items</label><input class="form-control mb-1" id="messTime_${k}" value="${esc(m.time || '')}" placeholder="Timing"><textarea class="form-control" id="messItems_${k}" rows="3">${esc((m.items || []).join(', '))}</textarea></div>`;
          }).join('')}
        </div></div></div>`;
      } catch (e) { messPane.innerHTML = `<div class="card"><div class="card-body text-rose-600">${esc(e.message)}</div></div>`; }
    }

    window.saveMessMenu = async () => {
      const schedule = {};
      [['breakfast', 'Breakfast', '🌅'], ['lunch', 'Lunch', '☀️'], ['snacks', 'Snacks', '🍵'], ['dinner', 'Dinner', '🌙']].forEach(([k, label, icon]) => {
        const items = (document.getElementById(`messItems_${k}`)?.value || '').split(',').map((s) => s.trim()).filter(Boolean);
        const time = document.getElementById(`messTime_${k}`)?.value.trim() || '';
        schedule[k] = { label, time, items, icon };
      });
      try {
        await req('/hostel/mess-menu', { method: 'PUT', body: JSON.stringify({ schedule }) });
        toast('Mess menu saved live for residents!', 'success');
      } catch (e) { toast(e.message || 'Failed to save mess menu', 'error'); }
    };

    async function loadRollCallUI() {
      const today = new Date().toISOString().slice(0, 10);
      const blocks = window.hostelData || [];
      const firstId = blocks[0]?._id || '';
      rollPane.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">Night Roll Call &amp; Resident Attendance</div><div style="display:flex;gap:8px;align-items:center"><select class="form-control" id="rcHostelSel" style="width:200px">${blocks.map((h) => `<option value="${esc(h._id)}">${esc(h.name)}</option>`).join('')}</select><input type="date" class="form-control" id="rcDateInput" value="${today}" style="width:150px"><button class="btn btn-primary btn-sm" onclick="window.saveRollCall()"><i class="fas fa-check"></i> Save Roll Call</button></div></div><div class="card-body" id="rcSheetBody"></div></div>`;
      if (firstId) window.renderRollCallSheet();
      document.getElementById('rcHostelSel').onchange = window.renderRollCallSheet;
      document.getElementById('rcDateInput').onchange = window.renderRollCallSheet;
    }

    window.renderRollCallSheet = async () => {
      const hostelId = document.getElementById('rcHostelSel')?.value;
      const date = document.getElementById('rcDateInput')?.value;
      const body = document.getElementById('rcSheetBody');
      if (!hostelId) return;
      const rooms = (window.roomsData || []).filter((r) => String(r.hostelId?._id || r.hostelId) === String(hostelId));
      const residents = [];
      rooms.forEach((rm) => (rm.occupants || []).forEach((st) => residents.push({ id: st._id || st, name: st.name || 'Resident', rollNo: st.rollNo || '', roomNumber: rm.roomNumber })));
      let existingMap = new Map();
      try {
        const res = await req(`/hostel/roll-call?hostelId=${hostelId}&date=${date}`, { silent: true });
        (res.rollCall?.records || []).forEach((rec) => existingMap.set(String(rec.studentId?._id || rec.studentId), rec.status));
      } catch {}
      body.innerHTML = residents.length ? `<div class="table-wrap"><table class="erp-table"><thead><tr><th>Resident</th><th>Roll No</th><th>Room</th><th>Night Status</th></tr></thead><tbody>
        ${residents.map((r) => {
          const cur = existingMap.get(String(r.id)) || 'present';
          return `<tr data-rc-student="${esc(r.id)}" data-rc-room="${esc(r.roomNumber)}"><td><strong>${esc(r.name)}</strong></td><td>${esc(r.rollNo)}</td><td>${esc(r.roomNumber)}</td><td><select class="form-control rc-status-select" style="width:140px">${['present', 'absent', 'outpass', 'leave'].map((st) => `<option value="${st}" ${cur === st ? 'selected' : ''}>${st}</option>`).join('')}</select></td></tr>`;
        }).join('')}
      </tbody></table></div>` : '<div style="color:#94A3B8">No residents currently allocated to this block.</div>';
    };

    window.saveRollCall = async () => {
      const hostelId = document.getElementById('rcHostelSel')?.value;
      const date = document.getElementById('rcDateInput')?.value;
      const records = Array.from(document.querySelectorAll('#rcSheetBody tr[data-rc-student]')).map((tr) => ({
        studentId: tr.getAttribute('data-rc-student'),
        roomNumber: tr.getAttribute('data-rc-room'),
        status: tr.querySelector('.rc-status-select')?.value || 'present',
      }));
      if (!records.length) return toast('No residents to mark', 'warning');
      try {
        const res = await req('/hostel/roll-call', { method: 'POST', body: JSON.stringify({ hostelId, date, records }) });
        toast(res.message || 'Roll call saved', 'success');
      } catch (e) { toast(e.message || 'Failed to save roll call', 'error'); }
    };

    window.openDeallocateModal = () => {
      ensureModal('deallocateHostelModal', 'Deallocate Student from Hostel Room', `
        <div class="form-group mb-3"><label class="form-label">Student Roll Number *</label><input class="form-control" id="deallocRollInput" placeholder="e.g. VIT-001"></div>
        <div class="form-group"><label class="form-label">Room ID (optional fallback)</label><input class="form-control" id="deallocRoomInput" placeholder="Leave blank to match by roll number"></div>
      `, `
        <button class="btn btn-secondary" onclick="window.closeModal('deallocateHostelModal')">Cancel</button>
        <button class="btn btn-danger" onclick="window.submitDeallocation()"><i class="fas fa-user-minus"></i> Deallocate</button>
      `);
      window.openModal('deallocateHostelModal');
    };

    window.submitDeallocation = async () => {
      const rollNo = document.getElementById('deallocRollInput')?.value.trim();
      const roomId = document.getElementById('deallocRoomInput')?.value.trim();
      if (!rollNo && !roomId) return toast('Enter student roll number or room ID', 'warning');
      try {
        await req('/hostel/deallocate', { method: 'POST', body: JSON.stringify({ rollNo: rollNo || undefined, roomId: roomId || undefined }) });
        window.closeModal('deallocateHostelModal');
        toast('Student deallocated from hostel bed', 'success');
        if (window.loadHostels) window.loadHostels();
      } catch (e) { toast(e.message || 'Failed to deallocate student', 'error'); }
    };

    window.openMaintenanceModal = () => {
      const rooms = window.roomsData || [];
      ensureModal('roomMaintModal', 'Log / Update Room Maintenance', `
        <div class="form-group mb-3"><label class="form-label">Room *</label><select class="form-control" id="maintRoomSelect">${rooms.map((rm) => `<option value="${esc(rm._id)}">${esc(rm.hostelId?.name || 'Block')} — Room ${esc(rm.roomNumber)} (${esc(rm.status)})</option>`).join('')}</select></div>
        <div class="form-group mb-3"><label class="form-label">Issue Description *</label><input class="form-control" id="maintIssueInput" placeholder="e.g. AC servicing / plumbing repair"></div>
        <div class="form-group"><label class="form-label">Status</label><select class="form-control" id="maintStatusSelect"><option value="reported">Reported</option><option value="in-progress">In Progress</option><option value="resolved">Resolved</option></select></div>
      `, `
        <button class="btn btn-secondary" onclick="window.closeModal('roomMaintModal')">Cancel</button>
        <button class="btn btn-primary" onclick="window.submitRoomMaint()"><i class="fas fa-wrench"></i> Save Log</button>
      `);
      window.openModal('roomMaintModal');
    };

    window.submitRoomMaint = async () => {
      const roomId = document.getElementById('maintRoomSelect')?.value;
      const issue = document.getElementById('maintIssueInput')?.value.trim();
      const status = document.getElementById('maintStatusSelect')?.value;
      if (!roomId || !issue) return toast('Room and issue description required', 'warning');
      try {
        await req(`/hostel/rooms/${roomId}/maintenance`, { method: 'POST', body: JSON.stringify({ issue, status }) });
        window.closeModal('roomMaintModal');
        toast('Room maintenance status updated', 'success');
        if (window.loadHostels) window.loadHostels();
      } catch (e) { toast(e.message || 'Failed to save maintenance log', 'error'); }
    };
  }

  // ========================================================================
  // 4. TRANSPORT COMMAND CENTER (pages/college-admin/transport.html)
  // ========================================================================
  async function enhanceTransportPortal() {
    const kpiGrid = document.querySelector('.stats-grid');
    const routesCard = document.getElementById('routesBody')?.closest('.card');
    if (!kpiGrid || !routesCard || document.getElementById('transportTabBar')) return;

    injectBadgeHeader(getRole() === 'transport' ? 'Transport Manager Desk' : 'Fleet Operations Desk', 'Routes, Live Telemetry, Digital Passes & Maintenance Logs', '#0284C7');

    const tabBar = document.createElement('div');
    tabBar.id = 'transportTabBar';
    tabBar.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px';
    tabBar.innerHTML = `
      <button class="btn btn-sm btn-primary" data-ttab="routes"><i class="fas fa-route"></i> Routes &amp; Stops</button>
      <button class="btn btn-sm btn-secondary" data-ttab="fleet"><i class="fas fa-satellite-dish"></i> Live Telemetry</button>
      <button class="btn btn-sm btn-secondary" data-ttab="passes"><i class="fas fa-ticket"></i> Commuters &amp; Passes</button>
      <button class="btn btn-sm btn-secondary" data-ttab="logs"><i class="fas fa-screwdriver-wrench"></i> Trip &amp; Maintenance Logs</button>
    `;
    routesCard.parentNode.insertBefore(tabBar, routesCard);

    const parent = routesCard.parentNode;
    const makePane = (id) => {
      const d = document.createElement('div');
      d.id = id;
      d.style.display = 'none';
      parent.appendChild(d);
      return d;
    };
    const fleetPane = makePane('transportFleetPane');
    const passesPane = makePane('transportPassesPane');
    const logsPane = makePane('transportLogsPane');

    const switchTransportTab = (key) => {
      tabBar.querySelectorAll('button').forEach((b) => { b.className = b.dataset.ttab === key ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary'; });
      routesCard.style.display = key === 'routes' ? '' : 'none';
      fleetPane.style.display = key === 'fleet' ? '' : 'none';
      passesPane.style.display = key === 'passes' ? '' : 'none';
      logsPane.style.display = key === 'logs' ? '' : 'none';
      if (key === 'fleet') loadLiveFleetUI();
      if (key === 'passes') loadPassesAndEnrollUI();
      if (key === 'logs') loadTransportLogsUI();
    };
    tabBar.querySelectorAll('button').forEach((b) => { b.onclick = () => switchTransportTab(b.dataset.ttab); });

    // Header Quick Actions: Enroll Student + Delay Broadcast
    const hdrActions = document.querySelector('.page-header div[style*="display:flex"]');
    if (hdrActions) {
      hdrActions.insertAdjacentHTML('afterbegin', `
        <button class="btn btn-secondary" onclick="window.openTransportBroadcastModal()"><i class="fas fa-bullhorn" style="margin-right:6px"></i> Broadcast Delay</button>
        <button class="btn btn-secondary" onclick="window.openAssignCommuterModal()"><i class="fas fa-user-plus" style="margin-right:6px"></i> Assign Commuter</button>
      `);
    }

    async function loadLiveFleetUI() {
      fleetPane.innerHTML = '<div class="card"><div class="card-body">Loading live fleet telemetry...</div></div>';
      try {
        const res = await req('/transport/live-fleet', { silent: true });
        const fleet = res.fleet || [];
        fleetPane.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px">
          ${fleet.map((f) => {
            const loc = f.location || {};
            return `<div class="card"><div class="card-body">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>${esc(f.routeName)}</strong><span class="badge ${loc.isLive ? 'badge-success' : 'badge-warning'}">${loc.isLive ? 'LIVE GPS' : 'Standby'}</span></div>
              <div style="font-size:12px;color:#475569">Bus: <strong>${esc(f.busNumber)}</strong> • Driver: ${esc(f.driverName || '—')}</div>
              <div style="font-size:12px;color:#64748B;margin:8px 0">Coords: ${Number(loc.lat || 0).toFixed(4)}, ${Number(loc.lng || 0).toFixed(4)} • Speed: <strong>${Number(loc.speed || 0)} km/h</strong></div>
              <div style="font-size:11px;color:#94A3B8;margin-bottom:10px">Commuters: ${f.enrolledCount || 0}/${f.capacity || 40} • Updated: ${loc.lastUpdated ? new Date(loc.lastUpdated).toLocaleTimeString() : 'Never'}</div>
              <button class="btn btn-primary btn-xs" onclick="window.openGPSModal('${esc(f.routeId)}')"><i class="fas fa-satellite-dish"></i> Update GPS Ping</button>
            </div></div>`;
          }).join('') || '<div class="card"><div class="card-body">No active routes found</div></div>'}
        </div>`;
      } catch (e) { fleetPane.innerHTML = `<div class="card"><div class="card-body text-rose-600">${esc(e.message)}</div></div>`; }
    }

    async function loadPassesAndEnrollUI() {
      const routes = window.routesList || [];
      const passes = [];
      routes.forEach((r) => (r.passes || []).forEach((p) => passes.push({ routeId: r._id, routeName: r.routeName, busNumber: r.busNumber, ...p })));
      passesPane.innerHTML = `
        <div class="card mb-4"><div class="card-body" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <input class="form-control" id="busPassVerifyInput" placeholder="Verify Bus Pass # or VISHVA-BUS-PASS QR..." style="flex:1;min-width:220px">
          <button class="btn btn-primary btn-sm" onclick="window.verifyBusPassUI()"><i class="fas fa-qrcode"></i> Verify Pass</button>
          <button class="btn btn-secondary btn-sm" onclick="window.openAssignCommuterModal()"><i class="fas fa-user-plus"></i> Enroll Commuter</button>
        </div></div>
        <div class="card"><div class="card-header"><div class="card-title">Digital Transport Passes</div></div><div class="table-wrap"><table class="erp-table"><thead><tr><th>Pass #</th><th>Student</th><th>Route / Bus</th><th>Stop</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          ${passes.map((p) => `<tr><td><code>${esc(p.passNumber)}</code></td><td><strong>${esc(p.studentId?.name || 'Student')}</strong><br><span style="font-size:11px;color:#64748B">${esc(p.studentId?.rollNo || '')}</span></td><td>${esc(p.routeName)} (${esc(p.busNumber)})</td><td>${esc(p.stopName || 'Main Gate')}</td><td>${fmtDate(p.expiryDate)}</td><td><span class="badge ${p.status === 'active' ? 'badge-success' : 'badge-warning'}">${esc(p.status)}</span></td><td style="white-space:nowrap">
            <button class="btn btn-xs btn-secondary" onclick="window.toggleBusPass('${esc(p.routeId)}','${esc(p._id || p.passNumber)}','${p.status === 'active' ? 'suspended' : 'active'}')">${p.status === 'active' ? 'Suspend' : 'Activate'}</button>
            <button class="btn btn-xs btn-primary" onclick="window.renewBusPass('${esc(p.routeId)}','${esc(p._id || p.passNumber)}')">+180d</button>
          </td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#94A3B8;padding:24px">No commuter passes issued yet</td></tr>'}
        </tbody></table></div></div>`;
    }

    window.verifyBusPassUI = async () => {
      const code = document.getElementById('busPassVerifyInput')?.value.trim();
      if (!code) return toast('Enter pass code', 'warning');
      try {
        const res = await req('/transport/verify-pass', { method: 'POST', body: JSON.stringify({ code }) });
        toast(res.valid ? `VALID PASS: ${res.pass?.studentId?.name || res.pass?.passNumber} (${res.route?.routeName})` : `INVALID/EXPIRED (${res.pass?.status})`, res.valid ? 'success' : 'error');
      } catch (e) { toast(e.message || 'Pass verification failed', 'error'); }
    };

    window.toggleBusPass = async (routeId, passId, status) => {
      try {
        await req(`/transport/${routeId}/passes/${passId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
        toast(`Pass updated to ${status}`, 'success');
        if (window.loadRoutes) await window.loadRoutes();
        loadPassesAndEnrollUI();
      } catch (e) { toast(e.message || 'Failed to update bus pass', 'error'); }
    };

    window.renewBusPass = async (routeId, passId) => {
      try {
        await req(`/transport/${routeId}/passes/${passId}`, { method: 'PATCH', body: JSON.stringify({ extendDays: 180 }) });
        toast('Pass extended by 180 days', 'success');
        if (window.loadRoutes) await window.loadRoutes();
        loadPassesAndEnrollUI();
      } catch (e) { toast(e.message || 'Failed to renew bus pass', 'error'); }
    };

    window.openAssignCommuterModal = async () => {
      const routes = window.routesList || [];
      let students = [];
      try { const sRes = await req('/transport/passengers-directory', { silent: true }); students = sRes.students || []; } catch {}
      ensureModal('assignCommuterModal', 'Enroll Commuter & Issue Digital Pass', `
        <div class="form-group mb-3"><label class="form-label">Route *</label><select class="form-control" id="enrRouteSelect">${routes.map((r) => `<option value="${esc(r._id)}">${esc(r.routeName)} (${esc(r.busNumber)})</option>`).join('')}</select></div>
        <div class="form-group mb-3"><label class="form-label">Student *</label><select class="form-control" id="enrStudentSelect">${students.map((s) => `<option value="${esc(s._id)}">${esc(s.name)} (${esc(s.rollNo || s.email)})</option>`).join('')}</select></div>
        <div class="form-group mb-3"><label class="form-label">Boarding Stop Name</label><input class="form-control" id="enrStopInput" placeholder="e.g. Campus Main Gate"></div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px"><input type="checkbox" id="enrGenFee"> Generate stop transport fee invoice automatically (when stop fee > 0)</label>
      `, `
        <button class="btn btn-secondary" onclick="window.closeModal('assignCommuterModal')">Cancel</button>
        <button class="btn btn-primary" onclick="window.submitAssignCommuter()"><i class="fas fa-check"></i> Issue Pass</button>
      `);
      window.openModal('assignCommuterModal');
    };

    window.submitAssignCommuter = async () => {
      const routeId = document.getElementById('enrRouteSelect')?.value;
      const studentId = document.getElementById('enrStudentSelect')?.value;
      const stopName = document.getElementById('enrStopInput')?.value.trim();
      const generateFee = Boolean(document.getElementById('enrGenFee')?.checked);
      if (!routeId || !studentId) return toast('Route and student required', 'warning');
      try {
        const res = await req(`/transport/${routeId}/enroll`, { method: 'POST', body: JSON.stringify({ studentId, stopName, generateFee }) });
        window.closeModal('assignCommuterModal');
        toast(res.message || 'Commuter enrolled & pass issued', 'success');
        if (window.loadRoutes) await window.loadRoutes();
        if (passesPane.style.display !== 'none') loadPassesAndEnrollUI();
      } catch (e) { toast(e.message || 'Failed to enroll commuter', 'error'); }
    };

    window.openTransportBroadcastModal = () => {
      const routes = window.routesList || [];
      ensureModal('transportBroadcastModal', 'Broadcast Route Delay / Dispatch Alert', `
        <div class="form-group mb-3"><label class="form-label">Route *</label><select class="form-control" id="bcRouteSelect">${routes.map((r) => `<option value="${esc(r._id)}">${esc(r.routeName)} (${esc(r.busNumber)})</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Alert Message *</label><textarea class="form-control" id="bcMsgInput" rows="3" placeholder="e.g. Route 7 delayed by 15 mins due to traffic near junction"></textarea></div>
      `, `
        <button class="btn btn-secondary" onclick="window.closeModal('transportBroadcastModal')">Cancel</button>
        <button class="btn btn-primary" onclick="window.submitTransportBroadcast()"><i class="fas fa-paper-plane"></i> Send Alert</button>
      `);
      window.openModal('transportBroadcastModal');
    };

    window.submitTransportBroadcast = async () => {
      const routeId = document.getElementById('bcRouteSelect')?.value;
      const message = document.getElementById('bcMsgInput')?.value.trim();
      if (!routeId || !message) return toast('Select route and enter message', 'warning');
      try {
        const res = await req(`/transport/routes/${routeId}/broadcast`, { method: 'POST', body: JSON.stringify({ message }) });
        window.closeModal('transportBroadcastModal');
        toast(res.message || 'Delay alert sent', 'success');
      } catch (e) { toast(e.message || 'Failed to broadcast alert', 'error'); }
    };

    async function loadTransportLogsUI() {
      logsPane.innerHTML = '<div class="card"><div class="card-body">Loading trip & maintenance logs...</div></div>';
      try {
        const res = await req('/transport/logs', { silent: true });
        const logs = res.logs || [];
        logsPane.innerHTML = `
          <div class="card"><div class="card-header"><div class="card-title">Fleet Trip, Fuel &amp; Maintenance Logs</div><button class="btn btn-primary btn-sm" onclick="window.openAddTransportLogModal()"><i class="fas fa-plus"></i> Add Log</button></div><div class="table-wrap"><table class="erp-table"><thead><tr><th>Date</th><th>Bus / Route</th><th>Type</th><th>Summary</th><th>Odometer / Fuel</th><th>Cost</th></tr></thead><tbody>
            ${logs.map((l) => `<tr><td>${fmtDate(l.date)}</td><td><strong>${esc(l.routeId?.busNumber || '—')}</strong><br><span style="font-size:11px;color:#64748B">${esc(l.routeId?.routeName || '')}</span></td><td><span class="badge badge-info">${esc(l.type)}</span></td><td><strong>${esc(l.title)}</strong><br><span style="font-size:11px;color:#64748B">${esc(l.details)}</span></td><td>${l.odometerKm || 0} km / ${l.fuelLiters || 0} L</td><td>${fmtMoney(l.cost || 0)}</td></tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:#94A3B8;padding:24px">No fleet logs recorded yet</td></tr>'}
          </tbody></table></div></div>`;
      } catch (e) { logsPane.innerHTML = `<div class="card"><div class="card-body text-rose-600">${esc(e.message)}</div></div>`; }
    }

    window.openAddTransportLogModal = () => {
      const routes = window.routesList || [];
      ensureModal('addTLogModal', 'Log Trip / Maintenance / Fuel', `
        <div class="form-grid-2 mb-3">
          <div class="form-group"><label class="form-label">Route *</label><select class="form-control" id="tLogRouteSelect">${routes.map((r) => `<option value="${esc(r._id)}">${esc(r.busNumber)} — ${esc(r.routeName)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Log Type</label><select class="form-control" id="tLogTypeSelect"><option value="trip">Trip Completed</option><option value="fuel">Fuel Refill</option><option value="maintenance">Maintenance / Service</option><option value="inspection">Safety Inspection</option><option value="delay">Delay Report</option></select></div>
        </div>
        <div class="form-group mb-3"><label class="form-label">Title / Summary *</label><input class="form-control" id="tLogTitleInput" placeholder="e.g. Morning Campus Loop / Diesel Fill"></div>
        <div class="form-group mb-3"><label class="form-label">Details</label><input class="form-control" id="tLogDetailsInput" placeholder="Optional service notes"></div>
        <div class="form-grid-3"><div class="form-group"><label class="form-label">Odometer (km)</label><input type="number" class="form-control" id="tLogOdoInput" value="0"></div><div class="form-group"><label class="form-label">Fuel (Liters)</label><input type="number" class="form-control" id="tLogFuelInput" value="0"></div><div class="form-group"><label class="form-label">Cost (₹)</label><input type="number" class="form-control" id="tLogCostInput" value="0"></div></div>
      `, `
        <button class="btn btn-secondary" onclick="window.closeModal('addTLogModal')">Cancel</button>
        <button class="btn btn-primary" onclick="window.submitTransportLog()"><i class="fas fa-check"></i> Save Log</button>
      `);
      window.openModal('addTLogModal');
    };

    window.submitTransportLog = async () => {
      const routeId = document.getElementById('tLogRouteSelect')?.value;
      const payload = {
        type: document.getElementById('tLogTypeSelect')?.value,
        title: document.getElementById('tLogTitleInput')?.value.trim(),
        details: document.getElementById('tLogDetailsInput')?.value.trim(),
        odometerKm: Number(document.getElementById('tLogOdoInput')?.value || 0),
        fuelLiters: Number(document.getElementById('tLogFuelInput')?.value || 0),
        cost: Number(document.getElementById('tLogCostInput')?.value || 0),
      };
      if (!routeId || !payload.title) return toast('Route and title required', 'warning');
      try {
        await req(`/transport/${routeId}/logs`, { method: 'POST', body: JSON.stringify(payload) });
        window.closeModal('addTLogModal');
        toast('Fleet log recorded', 'success');
        loadTransportLogsUI();
      } catch (e) { toast(e.message || 'Failed to record fleet log', 'error'); }
    };
  }

  document.addEventListener('DOMContentLoaded', () => {
    const path = window.location.pathname.toLowerCase();
    if (path.endsWith('/pages/college-admin/fees.html')) setTimeout(enhanceAccountantPortal, 120);
    if (path.endsWith('/pages/college-admin/library.html')) setTimeout(enhanceLibrarianPortal, 120);
    if (path.endsWith('/pages/college-admin/hostel.html')) setTimeout(enhanceWardenPortal, 120);
    if (path.endsWith('/pages/college-admin/transport.html')) setTimeout(enhanceTransportPortal, 120);
  });
})();
