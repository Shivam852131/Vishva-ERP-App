/**
 * VishvaERP — Shared Company ERP Console Shell & Utilities
 * Unified navigation, XSS-safe rendering, INR formatting, GST line-item editor,
 * authenticated CSV downloads, and Super Admin tenant context switcher.
 */
(function () {
  const esc = (v) => {
    if (window.escapeHTML) return window.escapeHTML(v);
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;');
  };

  const fmtINR = (n) => {
    const val = Number(n) || 0;
    const sign = val < 0 ? '-' : '';
    return `${sign}₹${Math.abs(val).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  };

  const fmtDate = (d) => {
    if (!d) return '—';
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const STATUS_MAP = {
    draft: 'badge-secondary',
    submitted: 'badge-warning',
    pending: 'badge-warning',
    approved: 'badge-info',
    sent: 'badge-info',
    accepted: 'badge-success',
    confirmed: 'badge-info',
    posted: 'badge-primary',
    partial: 'badge-warning',
    partially_received: 'badge-warning',
    paid: 'badge-success',
    received: 'badge-success',
    converted: 'badge-success',
    active: 'badge-success',
    completed: 'badge-success',
    done: 'badge-success',
    won: 'badge-success',
    hired: 'badge-success',
    offered: 'badge-primary',
    interview: 'badge-info',
    screening: 'badge-warning',
    applied: 'badge-secondary',
    new: 'badge-info',
    contacted: 'badge-primary',
    qualified: 'badge-success',
    proposal: 'badge-warning',
    negotiation: 'badge-warning',
    planning: 'badge-secondary',
    todo: 'badge-secondary',
    in_progress: 'badge-info',
    review: 'badge-warning',
    on_hold: 'badge-warning',
    overdue: 'badge-danger',
    rejected: 'badge-danger',
    cancelled: 'badge-danger',
    lost: 'badge-danger',
    reversed: 'badge-danger',
    blocked: 'badge-danger',
    inactive: 'badge-secondary',
  };

  const badge = (status) => {
    const s = String(status || '').toLowerCase();
    const cls = STATUS_MAP[s] || 'badge-secondary';
    const label = s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return `<span class="badge ${cls}" style="text-transform:none;white-space:nowrap">${esc(label)}</span>`;
  };

  const NAV_ITEMS = [
    { key: 'overview', label: 'Command Center', icon: 'fa-chart-pie', href: 'company-erp.html', section: 'Enterprise Suite' },
    { key: 'finance', label: 'Finance & GL', icon: 'fa-scale-balanced', href: 'finance-erp.html', section: 'Enterprise Suite' },
    { key: 'crm', label: 'CRM & Sales', icon: 'fa-handshake', href: 'crm-sales.html', section: 'Enterprise Suite' },
    { key: 'procurement', label: 'Procurement & AP', icon: 'fa-cart-shopping', href: 'procurement.html', section: 'Enterprise Suite' },
    { key: 'hrms', label: 'HRMS & Payroll', icon: 'fa-money-check-dollar', href: 'payroll-hr.html', section: 'Enterprise Suite' },
    { key: 'warehouse', label: 'Multi-Warehouse', icon: 'fa-warehouse', href: 'warehouse.html', section: 'Enterprise Suite' },
    { key: 'projects', label: 'Projects & Time', icon: 'fa-diagram-project', href: 'projects.html', section: 'Enterprise Suite' },
  ];

  const getSelectedTenant = () => sessionStorage.getItem('company_erp_tenant_id') || '';
  const setSelectedTenant = (id) => {
    if (id) sessionStorage.setItem('company_erp_tenant_id', id);
    else sessionStorage.removeItem('company_erp_tenant_id');
  };

  const withTenant = (path) => {
    const tid = getSelectedTenant();
    const u = window.api?.getUser?.();
    const isSuper = u && ['superadmin', 'super_admin'].includes(u.role);
    if (!isSuper || !tid || path.includes('collegeId=')) return path;
    return `${path}${path.includes('?') ? '&' : '?'}collegeId=${encodeURIComponent(tid)}`;
  };

  const apiCall = async (path, options = {}) => {
    const fullPath = withTenant(`/v1/company${path}`);
    const body = options.body && typeof options.body === 'object' ? JSON.stringify(options.body) : options.body;
    const isSuper = window.api?.getUser?.() && ['superadmin', 'super_admin'].includes(window.api.getUser().role);
    let finalBody = body;
    if (isSuper && options.method && ['POST', 'PUT', 'PATCH'].includes(options.method.toUpperCase()) && getSelectedTenant()) {
      try {
        const parsed = body ? JSON.parse(body) : {};
        if (!parsed.collegeId) parsed.collegeId = getSelectedTenant();
        finalBody = JSON.stringify(parsed);
      } catch {
        // leave body as-is
      }
    }
    return window.api.request(fullPath, { ...options, body: finalBody });
  };

  const downloadCsv = async (path, filename) => {
    try {
      const token = window.api.getToken();
      const base = window.API_URL || '/api';
      const url = `${base}${withTenant(`/v1/company${path}`)}`;
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      window.showToast?.(`Downloaded ${filename}`, 'success');
    } catch (err) {
      window.showToast?.(err.message || 'CSV export failed', 'error');
    }
  };

  const initShell = (activeKey, pageTitle) => {
    const user = window.api?.getUser?.() || {};
    const role = user.role === 'super_admin' ? 'superadmin' : (user.role === 'college_admin' ? 'collegeAdmin' : (user.role || 'collegeAdmin'));
    document.body.setAttribute('data-role-theme', role);
    if (localStorage.getItem('theme') === 'dark') {
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark-mode');
    }

    const isSuper = role === 'superadmin';
    const backHref = isSuper ? '../super-admin/dashboard.html' : (role === 'accountant' ? 'fees.html' : 'dashboard.html');
    const backLabel = isSuper ? 'Super Admin Home' : (role === 'accountant' ? 'Accountant Console' : 'Campus Admin Home');

    const sidebar = document.getElementById('sidebar');
    if (sidebar) {
      const navHtml = NAV_ITEMS.map((item) => `
        <a href="${esc(item.href)}" class="nav-link ${item.key === activeKey ? 'active' : ''}">
          <i class="nav-link-icon fas ${esc(item.icon)}"></i> ${esc(item.label)}
        </a>`).join('');
      const initial = esc((user.name || 'A').charAt(0).toUpperCase());
      const roleLabel = isSuper ? 'Super Admin' : (role === 'collegeAdmin' ? 'College Admin' : role.charAt(0).toUpperCase() + role.slice(1));
      sidebar.innerHTML = `
        <div class="sidebar-header"><a class="sidebar-logo" href="../../index.html"><div class="sidebar-logo-icon"><img src="../../icons/logo.png" alt="Vi"></div><div class="sidebar-logo-text">Vishva <span>ERP</span></div></a></div>
        <div class="sidebar-user"><div class="sidebar-avatar" id="sidebar-avatar">${initial}</div><div class="sidebar-user-info"><div class="sidebar-user-name" id="sidebar-user-name">${esc(user.name || 'Executive')}</div><div class="sidebar-user-role">${esc(roleLabel)}</div></div></div>
        <nav class="sidebar-nav">
          <div class="nav-section-label">Company ERP Suite</div>
          ${navHtml}
          <div class="nav-section-label">Campus & Core</div>
          <a href="${esc(backHref)}" class="nav-link"><i class="nav-link-icon fas fa-arrow-left"></i> ${esc(backLabel)}</a>
          <a href="hr.html" class="nav-link"><i class="nav-link-icon fas fa-calendar-check"></i> Leave & Workload</a>
          <a href="inventory.html" class="nav-link"><i class="nav-link-icon fas fa-boxes"></i> Asset Register</a>
          <a href="fees.html" class="nav-link"><i class="nav-link-icon fas fa-file-invoice-dollar"></i> Fee Management</a>
        </nav>
        <div class="sidebar-footer"><button class="sidebar-logout logout-btn" id="companyLogoutBtn"><i class="fas fa-sign-out-alt"></i> Logout</button></div>`;
      document.getElementById('companyLogoutBtn')?.addEventListener('click', () => window.api.logout());
    }

    const bc = document.getElementById('companyBreadcrumb');
    if (bc) bc.innerHTML = `Company ERP / <span>${esc(pageTitle)}</span>`;
    const rolePill = document.getElementById('companyRolePill');
    if (rolePill) rolePill.innerHTML = `<i class="fas fa-building"></i> ${esc(isSuper ? 'Super Admin' : (role === 'collegeAdmin' ? 'Enterprise Admin' : role.toUpperCase()))}`;
    const av = document.getElementById('topbar-avatar');
    if (av) av.textContent = (user.name || 'A').charAt(0).toUpperCase();

    // Theme toggle is managed centrally by shared.js initTheme() using localStorage('theme')

    const ham = document.getElementById('hamburger');
    const ov = document.getElementById('sidebarOverlay');
    if (ham && sidebar && !ham.dataset.bound) {
      ham.dataset.bound = '1';
      ham.addEventListener('click', () => { sidebar.classList.toggle('open'); ov?.classList.toggle('active'); });
      ov?.addEventListener('click', () => { sidebar.classList.remove('open'); ov.classList.remove('active'); });
    }

    if (isSuper) mountTenantPicker();
    injectCompanyStyles();
  };

  const mountTenantPicker = async () => {
    const right = document.querySelector('.topbar-right');
    if (!right || document.getElementById('companyTenantSelect')) return;
    const sel = document.createElement('select');
    sel.id = 'companyTenantSelect';
    sel.className = 'form-control';
    sel.style.cssText = 'width:auto;max-width:190px;padding:6px 10px;font-size:12px';
    sel.innerHTML = '<option value="">All Tenants (Global)</option>';
    right.insertBefore(sel, right.firstChild);
    try {
      const res = await window.api.request('/v1/colleges');
      const list = res?.colleges || res?.data || [];
      list.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c._id;
        opt.textContent = c.name || c.code || c._id;
        sel.appendChild(opt);
      });
      sel.value = getSelectedTenant();
      renderGlobalTenantNotice();
    } catch {
      // silent fallback
    }
    sel.addEventListener('change', () => {
      setSelectedTenant(sel.value);
      window.location.reload();
    });
  };

  const renderGlobalTenantNotice = () => {
    if (getSelectedTenant() || document.getElementById('companyGlobalTenantNotice')) return;
    const host = document.querySelector('.page-content') || document.querySelector('main');
    if (!host) return;
    const note = document.createElement('div');
    note.id = 'companyGlobalTenantNotice';
    note.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 14px;margin-bottom:16px;border-radius:10px;background:rgba(217,119,6,0.12);border:1px solid rgba(217,119,6,0.35);color:var(--erp-ink);font-size:12.5px;font-weight:600';
    note.innerHTML = '<i class="fas fa-layer-group" style="color:#D97706"></i><span>Viewing aggregated metrics across <strong>all company workspaces</strong>. Select a specific company in the top-right dropdown before posting entries or reviewing statutory statements.</span>';
    host.insertBefore(note, host.firstChild);
  };

  const initTabs = (barSelector = '.erp-tabs') => {
    document.querySelectorAll(`${barSelector} button[data-tab]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        btn.closest(barSelector).querySelectorAll('button[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('[data-tab-panel]').forEach((p) => {
          p.style.display = p.dataset.tabPanel === target ? '' : 'none';
        });
      });
    });
  };

  const injectCompanyStyles = () => {
    if (document.getElementById('company-erp-inline-css')) return;
    const st = document.createElement('style');
    st.id = 'company-erp-inline-css';
    st.textContent = `
      .erp-tabs { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:20px; border-bottom:1px solid var(--erp-border); padding-bottom:10px; }
      .erp-tabs button { padding:8px 14px; border-radius:8px; border:1px solid transparent; background:transparent; color:var(--erp-muted); font-size:13px; font-weight:600; cursor:pointer; transition:all .15s; }
      .erp-tabs button:hover { background:var(--erp-role-accent-soft); color:var(--erp-ink); }
      .erp-tabs button.active { background:var(--erp-role-accent); color:#fff; }
      .company-kpi-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:16px; margin-bottom:20px; }
      .page-title i { margin-right:10px; color:var(--erp-role-accent); }
      body.dark-mode .topbar-breadcrumb span { color:#F8FAFC !important; }
      body.dark-mode .topbar-live-clock { background:rgba(15,23,42,0.9) !important; border-color:var(--erp-border) !important; color:#E2E8F0 !important; }
      body.dark-mode .topbar-live-clock strong { color:#F8FAFC !important; }
      body.dark-mode .topbar-live-clock em { color:#94A3B8 !important; }
      body.dark-mode .page-command-strip > div { background:var(--erp-surface) !important; border-color:var(--erp-border) !important; color:#E2E8F0 !important; }
      body.dark-mode .page-command-strip strong { color:#F8FAFC !important; }
      body.dark-mode .page-command-strip span { color:#94A3B8 !important; }
      body.dark-mode .card { background:var(--erp-surface) !important; border-color:var(--erp-border) !important; color:var(--erp-ink) !important; }
      body.dark-mode .card-header { border-bottom-color:var(--erp-border) !important; }
      body.dark-mode .card-title { color:#F8FAFC !important; }
      body.dark-mode .btn-secondary { background:rgba(148,163,184,0.14) !important; border-color:var(--erp-border) !important; color:#F8FAFC !important; }
      .company-kpi { background:var(--erp-surface); border:1px solid var(--erp-border); border-radius:14px; padding:18px; display:flex; flex-direction:column; gap:6px; }
      .company-kpi-label { font-size:12px; font-weight:600; color:var(--erp-muted); display:flex; align-items:center; justify-content:space-between; }
      .company-kpi-value { font-size:22px; font-weight:800; color:var(--erp-ink); font-variant-numeric:tabular-nums; letter-spacing:-.02em; }
      .company-kpi-sub { font-size:11.5px; color:var(--erp-muted); }
      .company-grid-2 { display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:20px; margin-bottom:20px; }
      .company-table-wrap { overflow-x:auto; }
      .company-table { width:100%; border-collapse:collapse; font-size:13px; min-width:640px; }
      .company-table th { text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:.04em; color:var(--erp-muted); padding:10px 12px; border-bottom:1px solid var(--erp-border); white-space:nowrap; }
      .company-table td { padding:11px 12px; border-bottom:1px solid var(--erp-border); color:var(--erp-ink); vertical-align:middle; }
      .company-table tbody tr:hover { background:rgba(148,163,184,0.06); }
      .company-num { text-align:right !important; font-variant-numeric:tabular-nums; white-space:nowrap; }
      .company-toolbar { display:flex; gap:10px; flex-wrap:wrap; align-items:center; justify-content:space-between; margin-bottom:14px; }
      .company-line-row { display:grid; grid-template-columns:2fr 70px 95px 70px 70px 36px; gap:6px; align-items:center; margin-bottom:8px; }
      .company-action-item { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 14px; border-radius:10px; border:1px solid var(--erp-border); background:var(--erp-surface); margin-bottom:8px; text-decoration:none; color:var(--erp-ink); }
      .company-action-item.high { border-left:4px solid #E11D48; }
      .company-action-item.medium { border-left:4px solid #D97706; }
      .company-kanban { display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:14px; }
      .company-kanban-col { background:var(--erp-surface); border:1px solid var(--erp-border); border-radius:12px; padding:12px; }
      .company-kanban-card { border:1px solid var(--erp-border); border-radius:10px; padding:10px 12px; margin-bottom:10px; background:var(--erp-bg); }
      .company-module-card { display:flex; flex-direction:column; gap:8px; padding:18px; border-radius:14px; background:var(--erp-surface); border:1px solid var(--erp-border); text-decoration:none; color:var(--erp-ink); transition:transform .15s, border-color .15s; }
      .company-module-card:hover { transform:translateY(-2px); border-color:var(--erp-role-accent); }
      .print-sheet { background:#fff; color:#0f172a; padding:24px; border-radius:10px; border:1px solid #cbd5e1; }
      @media print { .erp-sidebar, .erp-topbar, .erp-tabs, .page-header, .modal-footer, .no-print { display:none !important; } .erp-main { margin:0 !important; } }
      @media (max-width:640px) { .company-line-row { grid-template-columns:1fr 1fr; } }
    `;
    document.head.appendChild(st);
  };

  /**
   * Reusable dynamic GST line-item editor.
   */
  const createLineEditor = (containerId, totalPreviewId, taxModeSelectId) => {
    const container = document.getElementById(containerId);
    const preview = document.getElementById(totalPreviewId);
    if (!container) return { getLines: () => [], reset: () => {} };

    const calcPreview = () => {
      if (!preview) return;
      const taxMode = document.getElementById(taxModeSelectId)?.value || 'intrastate';
      let sub = 0; let disc = 0; let tax = 0;
      container.querySelectorAll('.company-line-row').forEach((row) => {
        const q = Number(row.querySelector('[data-f="qty"]').value) || 0;
        const p = Number(row.querySelector('[data-f="price"]').value) || 0;
        const d = Number(row.querySelector('[data-f="disc"]').value) || 0;
        const t = Number(row.querySelector('[data-f="tax"]').value) || 0;
        const g = q * p; const da = g * (d / 100); const tx = Math.max(0, g - da) * (t / 100);
        sub += g; disc += da; tax += tx;
      });
      const grand = Math.round(sub - disc + tax);
      const taxLabel = taxMode === 'interstate' ? `IGST ${fmtINR(tax)}` : `CGST ${fmtINR(tax / 2)} + SGST ${fmtINR(tax / 2)}`;
      preview.innerHTML = `Subtotal: <strong>${fmtINR(sub)}</strong> · Discount: <strong>${fmtINR(disc)}</strong> · ${taxLabel} · Grand Total: <strong style="color:var(--erp-role-accent)">${fmtINR(grand)}</strong>`;
    };

    const addRow = (defaults = {}) => {
      const row = document.createElement('div');
      row.className = 'company-line-row';
      row.innerHTML = `
        <input class="form-control" data-f="desc" placeholder="Item / service description" value="${esc(defaults.description || '')}">
        <input class="form-control" type="number" step="0.01" min="0.01" data-f="qty" placeholder="Qty" value="${defaults.quantity || 1}">
        <input class="form-control" type="number" step="0.01" min="0" data-f="price" placeholder="Rate ₹" value="${defaults.unitPrice || 0}">
        <input class="form-control" type="number" step="0.1" min="0" max="100" data-f="disc" placeholder="Disc%" value="${defaults.discountPct || 0}">
        <input class="form-control" type="number" step="0.1" min="0" max="100" data-f="tax" placeholder="GST%" value="${defaults.taxRatePct ?? 18}">
        <button type="button" class="btn btn-sm btn-secondary" title="Remove row"><i class="fas fa-trash"></i></button>`;
      row.querySelector('button').addEventListener('click', () => { if (container.children.length > 1) { row.remove(); calcPreview(); } });
      row.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', calcPreview));
      container.appendChild(row);
      calcPreview();
    };

    document.getElementById(taxModeSelectId)?.addEventListener('change', calcPreview);
    const reset = () => { container.innerHTML = ''; addRow(); };
    reset();

    const getLines = () => Array.from(container.querySelectorAll('.company-line-row')).map((row) => ({
      description: row.querySelector('[data-f="desc"]').value.trim(),
      quantity: Number(row.querySelector('[data-f="qty"]').value) || 0,
      unitPrice: Number(row.querySelector('[data-f="price"]').value) || 0,
      discountPct: Number(row.querySelector('[data-f="disc"]').value) || 0,
      taxRatePct: Number(row.querySelector('[data-f="tax"]').value) || 0,
    })).filter((l) => l.description && l.quantity > 0);

    return { addRow, reset, getLines };
  };

  window.CompanyERP = { esc, fmtINR, fmtDate, badge, api: apiCall, downloadCsv, initShell, initTabs, createLineEditor };
})();
