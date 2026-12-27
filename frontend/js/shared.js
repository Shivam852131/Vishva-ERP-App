/**
 * VishvaERP — Shared JS Utilities (v2.0 Enterprise)
 * Handles: Advanced Navbar, Command Palette, Sidebar, Modals, Counters, Charts, Toast
 */



/* ─── ANTI-CLICKJACKING (FRAME-BUSTING) ─── */
try {
  if (window.top !== window.self) {
    if (window.top.location.origin !== window.location.origin) {
      window.top.location.href = window.self.location.href;
    }
  }
} catch {
  try { window.top.location = window.self.location.href; } catch {}
}

function resolveBackendOrigin() {
  if (typeof window !== 'undefined' && window.__VISHVA_BACKEND_ORIGIN__) {
    return String(window.__VISHVA_BACKEND_ORIGIN__).replace(/\/$/, '');
  }
  const metaOrigin = typeof document !== 'undefined'
    ? document.querySelector('meta[name="vishva-backend-origin"]')?.getAttribute('content')
    : '';
  if (metaOrigin) return String(metaOrigin).replace(/\/$/, '');
  if (typeof window !== 'undefined' && window.location?.hostname?.endsWith('vercel.app')) {
    return 'https://vishvaerp.onrender.com';
  }
  return '';
}

const BACKEND_ORIGIN = resolveBackendOrigin();
const API_URL = BACKEND_ORIGIN ? `${BACKEND_ORIGIN}/api` : '/api';
if (typeof window !== 'undefined') {
  window.resolveBackendOrigin = resolveBackendOrigin;
  window.BACKEND_ORIGIN = BACKEND_ORIGIN;
  window.API_URL = API_URL;
}

/* ─── API ─── */
let _sharedRefreshPromise = null;

const api = {
  getToken() { return localStorage.getItem('erp_token') || localStorage.getItem('token'); },
  getRefreshToken() { return localStorage.getItem('erp_refresh_token') || localStorage.getItem('refreshToken'); },
  setToken(token, user, refreshToken) {
    if (!token) return;
    localStorage.setItem('erp_token', token);
    localStorage.setItem('token', token);
    if (user) {
      localStorage.setItem('erp_user', JSON.stringify(user));
      localStorage.setItem('user', JSON.stringify(user));
    }
    if (refreshToken) {
      localStorage.setItem('erp_refresh_token', refreshToken);
      localStorage.setItem('refreshToken', refreshToken);
    }
  },
  clearToken() {
    ['erp_token','erp_user','erp_refresh_token','token','user','refreshToken'].forEach(k => localStorage.removeItem(k));
  },
  getUser() {
    const u = localStorage.getItem('erp_user') || localStorage.getItem('user');
    return u ? JSON.parse(u) : null;
  },
  isTokenExpired(token, bufferSeconds = 30) {
    if (!token || typeof token !== 'string') return true;
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return true;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(decodeURIComponent(atob(b64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')));
      if (!payload.exp) return false;
      return (payload.exp * 1000) <= (Date.now() + (bufferSeconds * 1000));
    } catch {
      return false;
    }
  },
  async refreshToken() {
    if (_sharedRefreshPromise) return _sharedRefreshPromise;
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return null;

    _sharedRefreshPromise = (async () => {
      try {
        const res = await fetch(`${API_URL}/auth/refresh-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        const data = await res.json();
        if (res.ok && data.token) {
          this.setToken(data.token, data.user || this.getUser(), data.refreshToken || refreshToken);
          return data.token;
        }
      } catch (err) {
        console.warn('[Session] Automatic token refresh failed:', err.message);
      } finally {
        _sharedRefreshPromise = null;
      }
      return null;
    })();
    return _sharedRefreshPromise;
  },
  async logout() {
    const token = this.getToken();
    try {
      if (token) {
        await fetch(`${API_URL}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
        });
      }
    } catch {}
    this.clearToken();
    window.location.href = '/pages/login.html';
  },
  async request(endpoint, options = {}, isRetry = false) {
    try {
      const headers = { 'Content-Type': 'application/json', 'X-Client-Dialect': 'website', ...options.headers };
      let token = this.getToken();
      if (token && this.isTokenExpired(token) && !endpoint.includes('/auth/')) {
        const refreshed = await this.refreshToken();
        if (refreshed) token = refreshed;
      }
      if (token) headers['Authorization'] = `Bearer ${token}`;

      let body = options.body;
      const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
      if (isForm) {
        if (!options.headers || (!options.headers['Content-Type'] && !options.headers['content-type'])) {
          delete headers['Content-Type'];
        }
      } else if (body !== null && body !== undefined && typeof body === 'object'
          && !(typeof Blob !== 'undefined' && body instanceof Blob)
          && !(typeof ArrayBuffer !== 'undefined' && body instanceof ArrayBuffer)
          && !(typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams)
          && !(typeof ReadableStream !== 'undefined' && body instanceof ReadableStream)) {
        body = JSON.stringify(body);
      }

      const res = await fetch(`${API_URL}${endpoint}`, { ...options, body, headers });
      
      let data;
      try { data = await res.json(); } catch(e) { data = { message: 'Invalid response from server' }; }
      
      if (!res.ok) {
        // Transparent token refresh on 401
        if (res.status === 401 && !isRetry && !endpoint.includes('/auth/login') && !endpoint.includes('/auth/register') && !endpoint.includes('/auth/refresh-token')) {
          const newToken = await this.refreshToken();
          if (newToken) {
            return this.request(endpoint, { ...options, _isRetry: true }, true);
          }
          this.clearToken();
          const target = window.getSafeRedirectUrl ? window.getSafeRedirectUrl('/pages/login.html') : '/pages/login.html';
          window.location.href = target;
          return;
        }
        if (res.status === 403 && data.code === 'SUBSCRIPTION_REQUIRED') {
          if (window.location.pathname !== '/pages/college-admin/subscription.html') {
            window.location.href = '/pages/college-admin/subscription.html';
          }
          throw new Error(data.message);
        }
        const errorMsg = data.message || data.errors?.[0]?.msg || `HTTP Error ${res.status}`;
        if (!options.silent) showToast(errorMsg, 'error');
        const httpError = new Error(errorMsg);
        httpError.toastShown = true;
        throw httpError;
      }
      return data;
    } catch (error) {
      if (!options.silent && !error.toastShown) {
        const errorMsg = error.name === 'TypeError' && error.message.includes('fetch') 
          ? 'Network Error: Cannot connect to server.' 
          : error.message;
        showToast(errorMsg, 'error');
      }
      throw error;
    }
  },
  /* Convenience verbs */
  async get(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'GET' });
  },
  async post(endpoint, body, options = {}) {
    return this.request(endpoint, { ...options, method: 'POST', body: body !== undefined ? body : undefined });
  },
  async put(endpoint, body, options = {}) {
    return this.request(endpoint, { ...options, method: 'PUT', body: body !== undefined ? body : undefined });
  },
  async delete(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'DELETE' });
  },
  async openProtectedDownload(endpoint, options = {}) {
    const raw = String(endpoint || '');
    const apiPath = raw.startsWith('/api/') || raw === '/api' ? raw : `/api${raw.startsWith('/') ? '' : '/'}${raw}`;
    const basePathOnly = apiPath.split('?')[0];
    const ticketRes = await this.post('/v1/auth/download-ticket', { path: basePathOnly }, { silent: true });
    const ticket = ticketRes && ticketRes.ticket;
    if (!ticket) throw new Error('Unable to issue protected download ticket');
    const sep = apiPath.includes('?') ? '&' : '?';
    const url = `${BACKEND_ORIGIN}${apiPath}${sep}ticket=${encodeURIComponent(ticket)}`;
    window.open(url, options.target || '_blank', 'noopener,noreferrer');
    return url;
  }
};
if (typeof window !== 'undefined') window.api = api;

/* ─── MULTI-TAB SESSION SYNC ─── */
window.addEventListener('storage', (event) => {
  if ((event.key === 'erp_token' || event.key === 'token') && !event.newValue) {
    if (!window.location.pathname.includes('/pages/login.html') && !window.location.pathname.includes('/pages/register.html')) {
      window.location.href = '/pages/login.html';
    }
  }
});

/* ─── TOAST ALIAS ─── Legacy pages call toast(msg, type); delegate to showToast ─── */
function toast(message, type = 'info', duration = 3500) {
  showToast(message, type, duration);
}

/* ─── HTML ESCAPE ─── */
window.escapeHTML = window.escapeHTML || function escapeHTML(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
};

/* ─── SAFE REDIRECT HELPER ─── */
window.getSafeRedirectUrl = window.getSafeRedirectUrl || function getSafeRedirectUrl(target, fallback = '/pages/login.html') {
  if (!target || typeof target !== 'string') return fallback;
  const trimmed = target.trim();
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.origin === window.location.origin) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch {}
  return fallback;
};

/* ─── ROUTE GUARD ─── */
const ROLE_ALIAS_MAP = {
  super_admin: 'superadmin',
  college_admin: 'collegeAdmin',
};

function normalizeWebsiteRole(role) {
  const value = String(role || '').trim();
  return ROLE_ALIAS_MAP[value] || value;
}

const ROLE_DASHBOARDS = {
  superadmin: '/pages/super-admin/dashboard.html',
  collegeAdmin: '/pages/college-admin/dashboard.html',
  faculty: '/pages/faculty/dashboard.html',
  student: '/pages/student/dashboard.html',
  parent: '/pages/parent/dashboard.html',
  accountant: '/pages/college-admin/fees.html',
  librarian: '/pages/college-admin/library.html',
  warden: '/pages/college-admin/hostel.html',
  transport: '/pages/college-admin/transport.html'
};

const ROLE_DISPLAY_LABELS = {
  superadmin: 'Super Admin',
  collegeAdmin: 'College Admin',
  faculty: 'Faculty',
  student: 'Student',
  parent: 'Parent',
  accountant: 'Accountant',
  librarian: 'Librarian',
  warden: 'Warden',
  transport: 'Transport Manager'
};

function requireAuth(allowedRoles) {
  const user = api.getUser();
  const token = api.getToken();
  if (!user || !token) {
    const currentTarget = window.location.pathname + window.location.search;
    const safeTarget = window.getSafeRedirectUrl ? window.getSafeRedirectUrl(currentTarget, '/pages/student/dashboard.html') : currentTarget;
    window.location.href = '/pages/login.html?redirect=' + encodeURIComponent(safeTarget);
    return null;
  }

  // Pre-flight JWT expiration check
  if (api.isTokenExpired && api.isTokenExpired(token, 0)) {
    const refreshToken = api.getRefreshToken();
    if (refreshToken) {
      api.refreshToken().then(newToken => {
        if (!newToken) {
          api.clearToken();
          window.location.href = '/pages/login.html';
        }
      });
    } else {
      api.clearToken();
      window.location.href = '/pages/login.html';
      return null;
    }
  }

  const normalizedRole = normalizeWebsiteRole(user.role);
  const roleList = Array.isArray(allowedRoles) ? allowedRoles : (allowedRoles ? [allowedRoles] : []);
  if (roleList.length > 0 && !roleList.includes(normalizedRole)) {
    const targetDashboard = ROLE_DASHBOARDS[normalizedRole] || '/pages/login.html';
    if (window.showToast) {
      window.showToast('Access restricted: unauthorized role.', 'error');
    }
    window.location.href = targetDashboard;
    return null;
  }
  return user;
}

function getPageGuardRoles(path = window.location.pathname) {
  const normalizedPath = String(path || '').replace(/\\/g, '/').toLowerCase();
  if (normalizedPath.includes('/pages/super-admin/')) return ['superadmin'];
  if (normalizedPath.includes('/pages/college-admin/')) {
    if (/\/pages\/college-admin\/(fees|fee-structures|fee-analytics)\.html$/.test(normalizedPath)) {
      return ['collegeAdmin', 'accountant'];
    }
    if (/\/pages\/college-admin\/(company-erp|crm-sales)\.html$/.test(normalizedPath)) {
      return ['superadmin', 'collegeAdmin', 'accountant'];
    }
    if (/\/pages\/college-admin\/(finance-erp|procurement|payroll-hr|projects)\.html$/.test(normalizedPath)) {
      return ['superadmin', 'collegeAdmin', 'accountant', 'faculty', 'warden', 'librarian', 'transport'];
    }
    if (/\/pages\/college-admin\/warehouse\.html$/.test(normalizedPath)) {
      return ['superadmin', 'collegeAdmin', 'accountant', 'warden', 'librarian', 'transport'];
    }
    if (/\/pages\/college-admin\/library\.html$/.test(normalizedPath)) {
      return ['collegeAdmin', 'librarian'];
    }
    if (/\/pages\/college-admin\/(hostel|visitors)\.html$/.test(normalizedPath)) {
      return ['collegeAdmin', 'warden'];
    }
    if (/\/pages\/college-admin\/(grievances|complaints)\.html$/.test(normalizedPath)) {
      return ['collegeAdmin', 'accountant', 'librarian', 'warden', 'transport'];
    }
    if (/\/pages\/college-admin\/(transport|logistics)\.html$/.test(normalizedPath)) {
      return ['collegeAdmin', 'transport'];
    }
    if (/\/pages\/college-admin\/subscription\.html$/.test(normalizedPath)) {
      return ['superadmin', 'collegeAdmin', 'faculty', 'student', 'parent', 'accountant', 'librarian', 'warden', 'transport'];
    }
    if (/\/pages\/college-admin\/profile\.html$/.test(normalizedPath)) {
      return ['collegeAdmin', 'accountant', 'librarian', 'warden', 'transport'];
    }
    return ['collegeAdmin'];
  }
  if (normalizedPath.includes('/pages/faculty/')) return ['faculty'];
  if (normalizedPath.includes('/pages/student/')) return ['student'];
  if (normalizedPath.includes('/pages/parent/')) return ['parent'];
  if (normalizedPath.includes('/pages/messages.html') || normalizedPath.includes('/pages/ai-tools.html')) {
    return ['superadmin', 'collegeAdmin', 'faculty', 'student', 'parent', 'accountant', 'librarian', 'warden', 'transport'];
  }
  return null;
}

function guardCurrentPage() {
  const roles = getPageGuardRoles();
  if (roles === null) return api.getUser();
  return requireAuth(roles);
}

// Early route guard execution to prevent UI flash or DOM data leakage before redirect
(function runEarlyRouteGuard() {
  try {
    const roles = getPageGuardRoles();
    if (roles !== null) {
      const u = requireAuth(roles);
      if (!u && document.documentElement) {
        document.documentElement.style.display = 'none';
      }
    }
  } catch {}
})();

/* ─── TOAST NOTIFICATIONS (XSS-Safe DOM construction) ─── */
function showToast(message, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }
  
  const icons = { 
    success: 'fa-check-circle', 
    error: 'fa-times-circle', 
    info: 'fa-info-circle', 
    warning: 'fa-exclamation-triangle',
    loading: 'fa-spinner fa-spin'
  };
  
  const toast = document.createElement('div');
  toast.className = `toast ${type} toast-animate`;

  const content = document.createElement('div');
  content.className = 'toast-content';

  const icon = document.createElement('i');
  icon.className = `fas ${icons[type] || icons.info}`;
  content.appendChild(icon);

  const span = document.createElement('span');
  span.textContent = String(message ?? ''); // Safe DOM textContent prevents script execution
  content.appendChild(span);
  toast.appendChild(content);

  const closeBtn = document.createElement('button');
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Close toast');
  closeBtn.innerHTML = '<i class="fas fa-times"></i>';
  closeBtn.onclick = () => toast.remove();
  toast.appendChild(closeBtn);

  const progress = document.createElement('div');
  progress.className = 'toast-progress';
  progress.style.animationDuration = `${duration}ms`;
  toast.appendChild(progress);
  
  container.appendChild(toast);
  
  setTimeout(() => { 
    toast.style.animation = 'slideInRight 0.3s ease reverse'; 
    setTimeout(() => toast.remove(), 300); 
  }, duration);
  
  return toast;
}

/* ─── CONFIRM DIALOG (SweetAlert-style) ─── */
function showConfirm(options) {
  return new Promise((resolve) => {
    const { title = 'Confirm', message, confirmText = 'Confirm', cancelText = 'Cancel', type = 'danger', html = '' } = options;
    
    let container = document.getElementById('confirm-dialog-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'confirm-dialog-container';
      document.body.appendChild(container);
    }
    
    const colors = { 
      danger: { bg: '#FEE2E2', icon: '#DC2626', btn: 'btn-danger' },
      warning: { bg: '#FEF3C7', icon: '#D97706', btn: 'btn-warning' },
      success: { bg: '#D1FAE5', icon: '#059669', btn: 'btn-success' },
      info: { bg: '#DBEAFE', icon: '#2563EB', btn: 'btn-primary' }
    };
    const c = colors[type] || colors.info;
    
    container.innerHTML = `
      <div class="modal-backdrop open" style="z-index: 1000;">
        <div class="modal modal-sm" style="position: relative; animation: scaleIn 0.2s ease;">
          <div class="modal-body" style="text-align: center; padding: 32px 24px;">
            <div style="width: 60px; height: 60px; margin: 0 auto 20px; background: ${c.bg}; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
              <i class="fas ${type === 'danger' ? 'fa-exclamation-triangle' : type === 'warning' ? 'fa-exclamation-triangle' : type === 'success' ? 'fa-check-circle' : 'fa-info-circle'}" style="font-size: 24px; color: ${c.icon};"></i>
            </div>
            <h3 style="font-size: 18px; font-weight: 700; margin-bottom: 8px; color: var(--text-primary);">${window.escapeHTML(title)}</h3>
            <p style="color: var(--text-secondary); font-size: 14px; margin-bottom: 24px;">${window.escapeHTML(message)}</p>
            ${html}
            <div style="display: flex; gap: 12px; justify-content: center;">
              <button class="btn btn-secondary" id="confirm-cancel">${window.escapeHTML(cancelText)}</button>
              <button class="btn ${c.btn}" id="confirm-ok">${window.escapeHTML(confirmText)}</button>
            </div>
          </div>
        </div>
      </div>
    `;
    
    document.getElementById('confirm-cancel').onclick = () => {
      container.innerHTML = '';
      document.body.style.overflow = '';
      resolve(false);
    };
    document.getElementById('confirm-ok').onclick = () => {
      container.innerHTML = '';
      document.body.style.overflow = '';
      resolve(true);
    };
  });
}

/* ─── LOADING STATES ─── */
function setLoading(button, loading = true) {
  if (!button) return;
  if (loading) {
    button.classList.add('btn-loading');
    button.disabled = true;
  } else {
    button.classList.remove('btn-loading');
    button.disabled = false;
  }
}

function showPageLoader(message = 'Loading...') {
  let loader = document.getElementById('page-loader');
  if (!loader) {
    loader = document.createElement('div');
    loader.id = 'page-loader';
    loader.innerHTML = `
      <div style="position: fixed; inset: 0; background: rgba(255,255,255,0.95); display: flex; align-items: center; justify-content: center; z-index: 9999; backdrop-filter: blur(4px);">
        <div style="text-align: center;">
          <div style="width: 48px; height: 48px; border: 4px solid #E2E8F0; border-top-color: #4F46E5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 16px;"></div>
          <p style="color: var(--text-secondary); font-size: 14px;">${escapeHTML(message)}</p>
        </div>
      </div>
    `;
    document.body.appendChild(loader);
  }
  loader.style.display = 'flex';
  return loader;
}

function hidePageLoader() {
  const loader = document.getElementById('page-loader');
  if (loader) {
    loader.style.display = 'none';
    setTimeout(() => loader.remove(), 300);
  }
}

/* ─── SIDEBAR ─── */
const SIDEBAR_COMPACT_KEY = 'erp_sidebar_compact';

function isMobileViewport() {
  return window.matchMedia('(max-width: 768px)').matches;
}

function wrapSidebarLabels(sidebar) {
  if (!sidebar) return;

  sidebar.querySelectorAll('.nav-link').forEach((link) => {
    if (link.querySelector('.nav-link-label')) return;
    const textNodes = Array.from(link.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (!textNodes.length) return;
    const label = document.createElement('span');
    label.className = 'nav-link-label';
    label.textContent = textNodes.map((node) => node.textContent.trim()).join(' ');
    textNodes.forEach((node) => node.remove());
    const badge = link.querySelector('.nav-link-badge');
    if (badge) link.insertBefore(label, badge);
    else link.appendChild(label);
  });

  const logoutButton = sidebar.querySelector('.sidebar-logout');
  if (logoutButton && !logoutButton.querySelector('.sidebar-logout-label')) {
    const textNodes = Array.from(logoutButton.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (textNodes.length) {
      const label = document.createElement('span');
      label.className = 'sidebar-logout-label';
      label.textContent = textNodes.map((node) => node.textContent.trim()).join(' ');
      textNodes.forEach((node) => node.remove());
      logoutButton.appendChild(label);
    }
  }
}

function getDefaultRouteForRole(role) {
  return ROLE_DASHBOARDS[normalizeWebsiteRole(role)] || '/pages/login.html';
}

function normalizeLocalPath(href) {
  if (!href || href.startsWith('javascript:') || href.startsWith('#')) return '';
  try {
    return new URL(href, window.location.href).pathname.replace(/\/+/g, '/');
  } catch {
    return '';
  }
}

function initSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const hamburger = document.getElementById('hamburger');
  const main = document.querySelector('.erp-main');
  if (!sidebar) return;

  wrapSidebarLabels(sidebar);

  const currentPath = window.location.pathname.replace(/\/+/g, '/');
  let compactButton = document.getElementById('sidebarCompactBtn');

  const closeSidebar = () => {
    sidebar.classList.remove('open');
    overlay?.classList.remove('open');
    document.body.classList.remove('sidebar-open');
    document.body.style.overflow = '';
    if (hamburger) hamburger.setAttribute('aria-expanded', 'false');
  };

  const openSidebar = () => {
    sidebar.classList.add('open');
    overlay?.classList.add('open');
    document.body.classList.add('sidebar-open');
    document.body.style.overflow = 'hidden';
    if (hamburger) hamburger.setAttribute('aria-expanded', 'true');
  };

  const setCompact = (compact) => {
    const shouldCompact = !isMobileViewport() && compact;
    sidebar.classList.toggle('compact', shouldCompact);
    main?.classList.toggle('sidebar-compact', shouldCompact);
    localStorage.setItem(SIDEBAR_COMPACT_KEY, shouldCompact ? '1' : '0');
    if (compactButton) {
      compactButton.setAttribute('aria-pressed', shouldCompact ? 'true' : 'false');
      compactButton.innerHTML = `<i class="fas ${shouldCompact ? 'fa-angles-right' : 'fa-angles-left'}"></i>`;
      compactButton.title = shouldCompact ? 'Expand navigation' : 'Collapse navigation';
    }
  };

  const navigateTo = (href) => {
    if (!href) return;
    if (href.startsWith('javascript:history.back()')) {
      fadeOutPage(() => {
        if (window.history.length > 1) window.history.back();
        else window.location.href = getDefaultRouteForRole(api.getUser()?.role);
      });
      return;
    }
    if (href.startsWith('#')) return;
    const target = new URL(href, window.location.href);
    if (target.origin !== window.location.origin) {
      window.location.href = target.href;
      return;
    }
    if (target.pathname === window.location.pathname && target.search === window.location.search && target.hash === window.location.hash) {
      closeSidebar();
      return;
    }
    showPageLoader('Opening page...');
    fadeOutPage(() => { window.location.href = target.href; });
  };

  const activeUserRole = normalizeWebsiteRole(api.getUser()?.role);
  if (activeUserRole) {
    document.body.setAttribute('data-role-theme', activeUserRole);
    const roleLabelEl = sidebar.querySelector('.sidebar-user-role');
    if (roleLabelEl && ROLE_DISPLAY_LABELS[activeUserRole] && ['accountant', 'librarian', 'warden', 'transport', 'collegeAdmin', 'superadmin', 'faculty', 'parent'].includes(activeUserRole)) {
      roleLabelEl.textContent = ROLE_DISPLAY_LABELS[activeUserRole];
    }
    const breadcrumbEl = document.querySelector('.topbar-breadcrumb');
    if (breadcrumbEl && ['accountant', 'librarian', 'warden', 'transport'].includes(activeUserRole)) {
      const span = breadcrumbEl.querySelector('span');
      const section = span ? span.textContent.trim() : 'Workspace';
      breadcrumbEl.innerHTML = `${ROLE_DISPLAY_LABELS[activeUserRole]} / <span>${escapeHTML(section)}</span>`;
    }
  }
  const isSpecialistStaff = ['accountant', 'librarian', 'warden', 'transport'].includes(activeUserRole);
  if (isSpecialistStaff && currentPath.toLowerCase().includes('/pages/college-admin/')) {
    const nav = sidebar.querySelector('.sidebar-nav');
    if (nav) {
      const specialistExtraLinks = {
        accountant: [
          ['fee-structures.html', 'fas fa-layer-group', 'Fee Structures'],
          ['fee-analytics.html', 'fas fa-chart-bar', 'Fee Analytics'],
          ['grievances.html', 'fas fa-exclamation-circle', 'Fee Tickets'],
          ['../messages.html', 'fas fa-comments', 'Messages'],
          ['../ai-tools.html', 'fas fa-robot', 'AI Hub'],
        ],
        librarian: [
          ['library.html', 'fas fa-book', 'Library Desk'],
          ['grievances.html', 'fas fa-exclamation-circle', 'Library Tickets'],
          ['../messages.html', 'fas fa-comments', 'Messages'],
          ['../ai-tools.html', 'fas fa-robot', 'AI Hub'],
        ],
        warden: [
          ['hostel.html', 'fas fa-building', 'Hostel Command'],
          ['visitors.html', 'fas fa-id-badge', 'Visitors & Passes'],
          ['grievances.html', 'fas fa-exclamation-circle', 'Hostel Tickets'],
          ['../messages.html', 'fas fa-comments', 'Messages'],
          ['../ai-tools.html', 'fas fa-robot', 'AI Hub'],
        ],
        transport: [
          ['transport.html', 'fas fa-bus', 'Transport Fleet'],
          ['logistics.html', 'fas fa-truck', 'Fleet Logistics'],
          ['grievances.html', 'fas fa-exclamation-circle', 'Transit Tickets'],
          ['../messages.html', 'fas fa-comments', 'Messages'],
          ['../ai-tools.html', 'fas fa-robot', 'AI Hub'],
        ],
      };
      const existingPaths = new Set(Array.from(nav.querySelectorAll('.nav-link')).map((l) => normalizeLocalPath(l.getAttribute('href'))));
      const anchor = nav.querySelector('a[href="profile.html"], a[href$="/profile.html"]');
      (specialistExtraLinks[activeUserRole] || []).forEach(([href, icon, label]) => {
        const norm = normalizeLocalPath(href);
        if (!norm || existingPaths.has(norm)) return;
        existingPaths.add(norm);
        const a = document.createElement('a');
        a.className = 'nav-link';
        a.href = href;
        a.innerHTML = `<i class="nav-link-icon ${icon}"></i> <span>${label}</span>`;
        if (anchor && anchor.parentNode === nav) nav.insertBefore(a, anchor);
        else nav.appendChild(a);
      });
    }
  }
  const navContainer = sidebar.querySelector('.sidebar-nav');
  if (navContainer && activeUserRole && !currentPath.toLowerCase().includes('/pages/super-admin/')) {
    const hasSubLink = Array.from(navContainer.querySelectorAll('.nav-link'))
      .some((l) => normalizeLocalPath(l.getAttribute('href')) === '/pages/college-admin/subscription.html');
    if (!hasSubLink) {
      const anchor = navContainer.querySelector('a[href="profile.html"], a[href$="/profile.html"]');
      const subLink = document.createElement('a');
      subLink.className = 'nav-link';
      subLink.href = '/pages/college-admin/subscription.html';
      subLink.innerHTML = '<i class="nav-link-icon fas fa-crown"></i> <span class="nav-link-label">Subscription</span>';
      if (anchor && anchor.parentNode === navContainer) navContainer.insertBefore(subLink, anchor);
      else navContainer.appendChild(subLink);
    }
  }
  document.querySelectorAll('.nav-link').forEach(link => {
    const href = link.getAttribute('href');
    const targetPath = normalizeLocalPath(href);
    if (isSpecialistStaff && targetPath) {
      const allowed = getPageGuardRoles(targetPath);
      if (allowed && !allowed.includes(activeUserRole)) {
        link.style.display = 'none';
        return;
      }
    }
    const isActive = targetPath && targetPath === currentPath;
    link.classList.toggle('active', Boolean(isActive));
    if (isActive) link.setAttribute('aria-current', 'page');
    if (sidebar.classList.contains('compact')) link.title = link.textContent.trim();
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      closeSidebar();
      navigateTo(href);
    });
  });

  if (isSpecialistStaff) {
    sidebar.querySelectorAll('.nav-section-label').forEach((label) => {
      let next = label.nextElementSibling;
      let hasVisible = false;
      while (next && !next.classList.contains('nav-section-label')) {
        if (next.classList.contains('nav-link') && next.style.display !== 'none') {
          hasVisible = true;
          break;
        }
        next = next.nextElementSibling;
      }
      if (!hasVisible) label.style.display = 'none';
    });
  }

  hamburger?.setAttribute('aria-expanded', 'false');
  hamburger?.addEventListener('click', () => {
    if (sidebar.classList.contains('open')) closeSidebar();
    else openSidebar();
  });

  overlay?.addEventListener('click', closeSidebar);

  if (!compactButton && main && !isMobileViewport()) {
    const topbarLeft = document.querySelector('.topbar-left');
    if (topbarLeft) {
      compactButton = document.createElement('button');
      compactButton.id = 'sidebarCompactBtn';
      compactButton.className = 'topbar-btn topbar-nav-toggle';
      compactButton.type = 'button';
      topbarLeft.insertBefore(compactButton, topbarLeft.querySelector('.topbar-breadcrumb') || null);
      compactButton.addEventListener('click', () => setCompact(!sidebar.classList.contains('compact')));
    }
  }

  setCompact(localStorage.getItem(SIDEBAR_COMPACT_KEY) === '1');

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSidebar();
    if (!isMobileViewport() && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      setCompact(!sidebar.classList.contains('compact'));
    }
  });

  window.addEventListener('resize', debounce(() => {
    if (isMobileViewport()) {
      closeSidebar();
      sidebar.classList.remove('compact');
      main?.classList.remove('sidebar-compact');
    } else {
      setCompact(localStorage.getItem(SIDEBAR_COMPACT_KEY) === '1');
    }
  }, 120));
}

/* ─── TOPBAR USER ─── */
function initTopbar() {
  const user = api.getUser();
  if (!user) return;
  
  const el = document.getElementById('topbar-user-name');
  if (el) el.textContent = user.name || 'User';
  
  const av = document.getElementById('topbar-avatar');
  if (av) av.textContent = (user.name || 'U')[0].toUpperCase();
  
  const sid = document.getElementById('sidebar-user-name');
  if (sid) sid.textContent = user.name || 'User';
  
  const srl = document.getElementById('sidebar-user-role');
  if (srl) srl.textContent = ROLE_DISPLAY_LABELS[normalizeWebsiteRole(user.role)] || user.role;
}

/* ─── ANIMATED COUNTER ─── */
function animateCounter(el, target, suffix = '') {
  const duration = 1200;
  const start = performance.now();
  const startVal = 0;
  el.textContent = '0' + suffix;
  function step(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const val = Math.round(startVal + (target - startVal) * eased);
    el.textContent = val.toLocaleString() + suffix;
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function animateAllCounters() {
  document.querySelectorAll('[data-counter]').forEach(el => {
    const target = parseFloat(el.dataset.counter);
    const suffix = el.dataset.suffix || '';
    if (!isNaN(target)) animateCounter(el, target, suffix);
  });
}

/* ─── MODAL SYSTEM ─── */
function openModal(id) {
  const m = document.getElementById(id);
  if (m) {
    if (m.style.display === 'none') m.style.display = '';
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => m.querySelector('input')?.focus(), 100);
  }
}
function closeModal(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.remove('open'); document.body.style.overflow = ''; }
}
function createModal(options) {
  const { id, title, body, footer, size = 'md', onClose } = options;
  const sizes = { sm: '400px', md: '560px', lg: '720px', xl: '900px' };
  const modal = document.createElement('div');
  modal.id = id;
  // Re-creating a modal with an id that already exists would leave duplicate
  // ids behind (getElementById would keep returning the stale copy).
  const existing = id && document.getElementById(id);
  if (existing) existing.remove();
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal" style="max-width: ${sizes[size]};">
      <div class="modal-header">
        <h3 class="modal-title">${escapeHTML(title)}</h3>
        <button class="modal-close" onclick="closeModal('${escapeHTML(id)}')"><i class="fas fa-times"></i></button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
    </div>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      closeModal(id);
      if (onClose) onClose();
    }
  });
  return modal;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-backdrop.open').forEach(m => {
      m.classList.remove('open');
      document.body.style.overflow = '';
    });
  }
});

/* ─── SKELETON LOADERS ─── */
function showSkeleton(containerId, rows = 3) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = Array(rows).fill(`
    <div style="display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #F1F5F9">
      <div class="skeleton" style="width:36px;height:36px;border-radius:50%;flex-shrink:0"></div>
      <div style="flex:1">
        <div class="skeleton skeleton-text" style="width:40%"></div>
        <div class="skeleton skeleton-text" style="width:65%;margin-bottom:0"></div>
      </div>
      <div class="skeleton" style="width:70px;height:24px;border-radius:20px"></div>
    </div>
  `).join('');
}

function showTableSkeleton(tableId, columns = 4, rows = 5) {
  const el = document.getElementById(tableId);
  if (!el) return;
  el.innerHTML = Array(rows).fill(`
    <tr>
      ${Array(columns).fill('<td><div class="skeleton" style="height:16px;width:80%"></div></td>').join('')}
    </tr>
  `).join('');
}

/* ─── CHART DEFAULTS ─── */
function getChartDefaults() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'bottom', labels: { font: { family: 'Inter', size: 12 }, padding: 16, boxWidth: 12 } },
      tooltip: {
        backgroundColor: '#0F172A', titleColor: '#F1F5F9', bodyColor: '#CBD5E1',
        padding: 12, borderColor: '#1E293B', borderWidth: 1, cornerRadius: 8,
        callbacks: { label: ctx => ` ${ctx.label}: ${ctx.formattedValue}` }
      }
    }
  };
}

const CHART_COLORS = ['#4F46E5','#10B981','#F59E0B','#EF4444','#8B5CF6','#0EA5E9','#EC4899','#14B8A6','#84CC16','#F97316'];
const CHART_COLORS_ALPHA = CHART_COLORS.map(c => c + '22');

/* ─── SCROLL ANIMATIONS (Intersection Observer) ─── */
function initScrollAnimations() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('animate-fade-in-up');
        entry.target.style.opacity = '1';
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
  
  document.querySelectorAll('.animate-on-scroll').forEach(el => {
    el.style.opacity = '0';
    observer.observe(el);
  });
}

/* ─── PAGE TRANSITIONS ─── */
function fadeOutPage(callback) {
  document.body.style.transition = 'opacity 0.2s ease';
  document.body.style.opacity = '0';
  setTimeout(() => {
    callback();
    document.body.style.opacity = '1';
  }, 200);
}

/* ─── STORAGE HELPERS ─── */
const storage = {
  get(key, defaultValue = null) {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : defaultValue;
    } catch { return defaultValue; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  },
  remove(key) { localStorage.removeItem(key); },
  clear() { localStorage.clear(); }
};

/* ─── DEBOUNCE & THROTTLE ─── */
function debounce(fn, delay = 300) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
}
function throttle(fn, limit = 300) {
  let inThrottle;
  return (...args) => {
    if (!inThrottle) { fn(...args); inThrottle = true; setTimeout(() => inThrottle = false, limit); }
  };
}

function syncResponsiveViewportState() {
  document.body.classList.toggle('viewport-mobile', isMobileViewport());
  document.body.classList.toggle('viewport-desktop', !isMobileViewport());
}

function applyResponsiveTableLabels(table) {
  if (!table) return;

  table.dataset.enhanced = 'true';
  table.closest('.table-wrap')?.classList.add('mobile-card-table');

  const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
  table.querySelectorAll('tbody tr').forEach((row) => {
    Array.from(row.children).forEach((cell, index) => {
      if (headers[index]) cell.setAttribute('data-label', headers[index]);
    });
  });
}

function initResponsiveTables() {
  document.querySelectorAll('.erp-table').forEach((table) => {
    applyResponsiveTableLabels(table);

    if (table.dataset.responsiveObserverBound === 'true') return;
    table.dataset.responsiveObserverBound = 'true';

    const tbody = table.tBodies?.[0];
    if (!tbody) return;

    const observer = new MutationObserver(() => applyResponsiveTableLabels(table));
    observer.observe(tbody, { childList: true, subtree: true });
  });
}

/* ─── FORM VALIDATION ─── */
const validators = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  phone: (v) => /^\d{10}$/.test(v.replace(/\D/g, '')),
  required: (v) => v && v.trim().length > 0,
  minLength: (v, len) => v && v.length >= len,
};

function validateField(field, rules) {
  const value = field.value;
  const errors = [];
  rules.forEach(rule => {
    if (typeof rule === 'function') {
      if (!rule(value)) errors.push('Invalid input');
    } else if (rule === 'required' && !value.trim()) errors.push('This field is required');
    else if (rule === 'email' && !validators.email(value)) errors.push('Invalid email');
    else if (rule === 'phone' && !validators.phone(value)) errors.push('Invalid phone');
  });
  return errors;
}

/* ─── DATE & TIME HELPERS ─── */
const dateHelpers = {
  format: (date, format = 'short') => {
    const d = new Date(date);
    const formats = {
      short: { month: 'short', day: 'numeric' },
      medium: { month: 'short', day: 'numeric', year: 'numeric' },
      long: { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' },
      time: { hour: '2-digit', minute: '2-digit' }
    };
    return d.toLocaleDateString('en-US', formats[format] || formats.short);
  },
  timeAgo: (date) => {
    const seconds = Math.floor((new Date() - new Date(date)) / 1000);
    const intervals = { year: 31536000, month: 2592000, week: 604800, day: 86400, hour: 3600, minute: 60 };
    for (const [unit, secondsInUnit] of Object.entries(intervals)) {
      const interval = Math.floor(seconds / secondsInUnit);
      if (interval >= 1) return `${interval} ${unit}${interval > 1 ? 's' : ''} ago`;
    }
    return 'Just now';
  },
  isToday: (date) => new Date(date).toDateString() === new Date().toDateString(),
};

/* ─── REAL-TIME ENTERPRISE NOTIFICATION SUBSYSTEM ─── */
const NOTIF_CONFIG = {
  fee: { icon: 'fa-money-bill-wave', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.14)' },
  attendance: { icon: 'fa-calendar-check', color: '#0284C7', bg: 'rgba(2, 132, 199, 0.14)' },
  exam: { icon: 'fa-clipboard-list', color: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.14)' },
  assignment: { icon: 'fa-tasks', color: '#10B981', bg: 'rgba(16, 185, 129, 0.14)' },
  urgent: { icon: 'fa-exclamation-triangle', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.14)' },
  warning: { icon: 'fa-exclamation-circle', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.14)' },
  success: { icon: 'fa-check-circle', color: '#10B981', bg: 'rgba(16, 185, 129, 0.14)' },
  info: { icon: 'fa-bell', color: '#4F46E5', bg: 'rgba(79, 70, 229, 0.14)' },
};

function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const erpNotificationState = {
  items: [],
  unreadCount: 0,
  loading: false,
  initialized: false,
  socket: null,
};

function getRoleFolder(role) {
  const norm = normalizeWebsiteRole(role);
  if (!norm) return 'student';
  if (norm === 'superadmin') return 'super-admin';
  if (norm === 'collegeAdmin' || ['accountant', 'librarian', 'warden', 'transport'].includes(norm)) return 'college-admin';
  if (norm === 'faculty') return 'faculty';
  if (norm === 'parent') return 'parent';
  return 'student';
}

function updateNotificationBadges(count) {
  const badgeEls = document.querySelectorAll('#notif-btn .topbar-badge, .topbar-btn .topbar-badge, #alertCount');
  badgeEls.forEach((el) => {
    if (count > 0) {
      el.textContent = count > 99 ? '99+' : String(count);
      el.style.display = 'inline-flex';
      el.classList.add('has-unread');
    } else {
      el.textContent = '0';
      el.classList.remove('has-unread');
    }
  });
}

function renderNotificationPanel() {
  const panel = document.getElementById('notif-panel');
  if (!panel) return;

  const user = api.getUser();
  const roleFolder = getRoleFolder(user?.role);
  const unread = erpNotificationState.unreadCount;

  const headerHTML = `
    <div class="notif-panel-header">
      <div class="notif-panel-title">
        <i class="fas fa-bell" style="color:#4F46E5"></i>
        <span>Notifications</span>
        <span class="notif-unread-count-pill">${unread ? `${unread} unread` : 'All caught up'}</span>
      </div>
      ${unread > 0 ? `
        <button type="button" class="notif-mark-all-btn" onclick="window.erpNotifications.markAllAsRead()">
          <i class="fas fa-check-double"></i> Mark read
        </button>
      ` : ''}
    </div>
  `;

  let contentHTML = '';
  if (erpNotificationState.loading && erpNotificationState.items.length === 0) {
    contentHTML = `
      <div class="notif-scroll-area">
        <div class="notif-empty-state">
          <i class="fas fa-spinner fa-spin" style="font-size:20px;color:#4F46E5;margin-bottom:8px"></i>
          <div>Syncing notifications...</div>
        </div>
      </div>
    `;
  } else if (erpNotificationState.items.length === 0) {
    contentHTML = `
      <div class="notif-scroll-area">
        <div class="notif-empty-state">
          <div class="notif-empty-icon"><i class="fas fa-bell-slash"></i></div>
          <div style="font-weight:700;font-size:13px;color:var(--text-main,#0F172A)">No notifications yet</div>
          <div style="font-size:12px;color:#94A3B8;margin-top:2px">All academic, fee, and system alerts will appear here in real time.</div>
        </div>
      </div>
    `;
  } else {
    const listItems = erpNotificationState.items.map((item) => {
      const cfg = NOTIF_CONFIG[item.type] || NOTIF_CONFIG.info;
      const timeStr = dateHelpers.timeAgo(item.createdAt || new Date());
      const isUnread = !item.isRead;
      return `
        <div class="notif-item ${isUnread ? 'unread' : 'read'}" data-id="${item._id}" onclick="window.erpNotifications.handleItemClick('${item._id}')">
          <div class="notif-icon-circle" style="background:${cfg.bg};color:${cfg.color}">
            <i class="fas ${cfg.icon}"></i>
          </div>
          <div class="notif-info-wrap">
            <div class="notif-item-top">
              <span class="notif-item-title">${escapeHTML(item.title || 'Notification')}</span>
              ${isUnread ? '<span class="notif-unread-dot" title="Unread"></span>' : ''}
            </div>
            <div class="notif-item-desc">${escapeHTML(item.body || '')}</div>
            <div class="notif-item-bottom">
              <span>${escapeHTML(timeStr)}</span>
              ${isUnread ? `
                <button type="button" class="notif-single-read-btn" title="Mark as read" onclick="event.stopPropagation();window.erpNotifications.markAsRead('${item._id}')">
                  <i class="fas fa-check"></i>
                </button>
              ` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');

    contentHTML = `<div class="notif-scroll-area">${listItems}</div>`;
  }

  const footerHTML = `
    <div class="notif-panel-footer">
      <a href="/pages/${roleFolder}/profile.html#notifications" class="notif-footer-link">
        <span>View all notifications</span>
        <i class="fas fa-arrow-right"></i>
      </a>
    </div>
  `;

  panel.innerHTML = headerHTML + contentHTML + footerHTML;
}

async function fetchNotifications(silent = false) {
  const user = api.getUser();
  if (!user) return;

  if (!silent) erpNotificationState.loading = true;
  try {
    const res = await api.request('/notifications?limit=25', { silent: true });
    erpNotificationState.items = (res && (res.notifications || res.data)) || [];
    erpNotificationState.unreadCount = Number(res && res.unreadCount) || erpNotificationState.items.filter(i => !i.isRead).length;
    updateNotificationBadges(erpNotificationState.unreadCount);
    renderNotificationPanel();
  } catch (err) {
    // Graceful fallback
  } finally {
    erpNotificationState.loading = false;
  }
}

async function markNotificationAsRead(id) {
  if (!id) return;
  const item = erpNotificationState.items.find(i => String(i._id) === String(id));
  if (item) {
    item.isRead = true;
    erpNotificationState.unreadCount = Math.max(0, erpNotificationState.unreadCount - 1);
    updateNotificationBadges(erpNotificationState.unreadCount);
    renderNotificationPanel();
  }
  try {
    await api.request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PUT', silent: true });
  } catch (err) {
    console.error('Failed to mark notification as read:', err);
  }
}

async function markAllNotificationsAsRead() {
  if (!erpNotificationState.unreadCount) return;
  erpNotificationState.items.forEach(i => { i.isRead = true; });
  erpNotificationState.unreadCount = 0;
  updateNotificationBadges(0);
  renderNotificationPanel();
  try {
    await api.request('/notifications/read-all', { method: 'POST', silent: true });
    window.showToast?.('All notifications marked as read', 'success');
  } catch (err) {
    window.showToast?.('Could not update notifications', 'error');
  }
}

function handleNotificationClick(id) {
  const item = erpNotificationState.items.find(i => String(i._id) === String(id));
  if (!item) return;

  if (!item.isRead) {
    markNotificationAsRead(id);
  }

  const panel = document.getElementById('notif-panel');
  if (panel) panel.classList.remove('open');

  if (item.link && typeof item.link === 'string' && item.link.trim() !== '' && item.link !== '/') {
    const safeUrl = getSafeRedirectUrl(item.link, '');
    if (safeUrl) window.location.href = safeUrl;
  }
}

async function connectRealtimeNotifications() {
  const user = api.getUser();
  if (!user) return;

  const token = api.getToken();
  const realtimeOrigin = (window.BACKEND_ORIGIN && window.BACKEND_ORIGIN.length)
    ? window.BACKEND_ORIGIN
    : (window.location.hostname.endsWith('vercel.app') ? 'https://vishvaerp.onrender.com' : window.location.origin);

  try {
    if (!window.io) {
      await new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = `${realtimeOrigin}/socket.io/socket.io.js`;
        s.onload = () => resolve();
        s.onerror = () => {
          const cdn = document.createElement('script');
          cdn.src = 'https://cdn.socket.io/4.8.1/socket.io.min.js';
          cdn.onload = () => resolve();
          cdn.onerror = () => resolve();
          document.head.appendChild(cdn);
        };
        document.head.appendChild(s);
      });
    }

    if (window.io && !erpNotificationState.socket) {
      const socket = window.io(realtimeOrigin, {
        auth: { token },
        query: { token },
        transports: ['websocket', 'polling'],
      });

      erpNotificationState.socket = socket;

      socket.on('connect', () => {
        const userId = user._id || user.id;
        socket.emit('join_room', `user:${userId}`);
        socket.emit('join_user', userId);
        if (user.role) socket.emit('join_room', `role:${user.role}`);
        if (user.collegeId) socket.emit('join_room', `college:${user.collegeId}`);
      });

      const handleLiveNotification = (notif) => {
        if (!notif) return;
        const exists = erpNotificationState.items.some(i => String(i._id) === String(notif._id));
        if (!exists) {
          erpNotificationState.items.unshift(notif);
          if (!notif.isRead) {
            erpNotificationState.unreadCount += 1;
          }
          updateNotificationBadges(erpNotificationState.unreadCount);
          renderNotificationPanel();

          // Show real-time toast alert
          const type = notif.type === 'error' || notif.type === 'urgent' ? 'error' : notif.type === 'success' ? 'success' : 'info';
          window.showToast?.(`${notif.title}: ${notif.body || ''}`.trim(), type);

          // Dispatch DOM event for page listeners (e.g. profile page, parent notifications page)
          window.dispatchEvent(new CustomEvent('erp:notification-received', { detail: notif }));
        }
      };

      socket.on('notification', handleLiveNotification);
      socket.on('erp:notification', handleLiveNotification);
      socket.on('platform_notice', (payload) => {
        window.showToast?.(payload?.title || payload?.message || 'Platform update', 'info');
        fetchNotifications(true);
      });
      socket.on('erp:data-change', () => fetchNotifications(true));
    }
  } catch (e) {
    // Fallback gracefully to polling
  }
}

function initNotifications() {
  const notifBtn = document.getElementById('notif-btn');
  let notifPanel = document.getElementById('notif-panel');

  if (notifBtn && !notifPanel && notifBtn.parentElement) {
    notifPanel = document.createElement('div');
    notifPanel.className = 'notif-panel';
    notifPanel.id = 'notif-panel';
    notifBtn.parentElement.appendChild(notifPanel);
  }

  if (notifBtn && notifPanel) {
    notifBtn.onclick = (e) => {
      e.stopPropagation();
      const isOpen = notifPanel.classList.toggle('open');
      if (isOpen) {
        fetchNotifications(true);
      }
    };

    document.addEventListener('click', (e) => {
      if (!notifPanel.contains(e.target) && !notifBtn.contains(e.target)) {
        notifPanel.classList.remove('open');
      }
    });

    notifPanel.onclick = (e) => e.stopPropagation();
  }

  // Expose global controller
  window.erpNotifications = {
    fetch: fetchNotifications,
    markAsRead: markNotificationAsRead,
    markAllAsRead: markAllNotificationsAsRead,
    handleItemClick: handleNotificationClick,
    sendTestNotification: async () => {
      try {
        const res = await api.request('/notifications/test-self', { method: 'POST', body: JSON.stringify({ title: 'Test Alert', body: 'Real-time notification engine working properly!' }) });
        window.showToast?.('Test notification sent!', 'success');
        return res;
      } catch (err) {
        window.showToast?.('Could not send test notification: ' + err.message, 'error');
      }
    },
  };

  // Initial fetch and real-time subscription
  fetchNotifications(false);
  connectRealtimeNotifications();

  // Background fallback polling every 25 seconds
  if (!window.__erpNotifPollTimer) {
    window.__erpNotifPollTimer = setInterval(() => {
      if (!document.hidden) {
        fetchNotifications(true);
      }
    }, 25000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        fetchNotifications(true);
      }
    });
  }
}

/* ─── THEME TOGGLE ─── */
function initTheme() {
  const themeToggle = document.getElementById('theme-toggle');
  const themeIcon = themeToggle?.querySelector('i');
  
  const isDark = localStorage.getItem('theme') === 'dark' || 
    (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  
  const applyTheme = (dark) => {
    document.body.classList.toggle('dark-mode', dark);
    document.documentElement.classList.toggle('dark', dark);
    if (themeIcon) themeIcon.className = `fas ${dark ? 'fa-sun' : 'fa-moon'}`;
  };

  applyTheme(isDark);
  if (!themeToggle) return;
  
  themeToggle.addEventListener('click', () => {
    const nextDark = !document.body.classList.contains('dark-mode');
    applyTheme(nextDark);
    localStorage.setItem('theme', nextDark ? 'dark' : 'light');
    updateScrollProgress();
  });
}

/* ─── ADVANCED NAVBAR & SCROLL ─── */
function updateScrollProgress() {
  const bar = document.getElementById('scrollProgress');
  if (!bar) return;
  const winScroll = document.body.scrollTop || document.documentElement.scrollTop;
  const height = document.documentElement.scrollHeight - document.documentElement.clientHeight;
  const scrolled = (winScroll / height) * 100;
  bar.style.width = scrolled + "%";
  
  const nav = document.getElementById('mainNav');
  if (nav) {
    if (winScroll > 20) {
      nav.classList.add('shadow-xl', 'py-1');
      nav.style.background = document.body.classList.contains('dark-mode') ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.85)';
    } else {
      nav.classList.remove('shadow-xl', 'py-1');
      nav.style.background = '';
    }
  }
}

function initAdvancedNavbar() {
  window.addEventListener('scroll', throttle(updateScrollProgress, 10));
  
  // Mobile Bottom Navigation Injection
  const user = api.getUser();
  if (isMobileViewport() && !document.querySelector('.mobile-bottom-nav') && user) {
    const bottomNav = document.createElement('nav');
    bottomNav.className = 'mobile-bottom-nav';
    const roleFolder = getRoleFolder(user.role);
    const homeHref = getDefaultRouteForRole(user.role);

    bottomNav.innerHTML = `
      <a href="${homeHref}" class="bottom-nav-link ${window.location.pathname === homeHref || window.location.pathname.includes('dashboard') ? 'active' : ''}">
        <i class="fas fa-home"></i>
        <span>Home</span>
      </a>
      <a href="/pages/messages.html" class="bottom-nav-link ${window.location.pathname.includes('messages') ? 'active' : ''}">
        <i class="fas fa-comment-dots"></i>
        <span>Chat</span>
      </a>
      <a href="/pages/ai-tools.html" class="bottom-nav-link ${window.location.pathname.includes('ai-tools') ? 'active' : ''}">
        <i class="fas fa-brain"></i>
        <span>AI Tutor</span>
      </a>
      <a href="/pages/${roleFolder}/profile.html" class="bottom-nav-link ${window.location.pathname.includes('profile') ? 'active' : ''}">
        <i class="fas fa-user-circle"></i>
        <span>Profile</span>
      </a>
    `;
    document.body.appendChild(bottomNav);
  }

  // Mobile Drawer
  const btn = document.getElementById('mobileDrawerBtn');
  const drawer = document.getElementById('mobileDrawer');
  const overlay = document.getElementById('drawerOverlay');
  const content = document.getElementById('drawerContent');
  const close = document.getElementById('closeDrawer');
  
  if (btn && drawer) {
    const openDrawer = () => {
      drawer.classList.remove('invisible');
      overlay.classList.add('opacity-100');
      content.classList.remove('translate-x-full');
      document.body.style.overflow = 'hidden';
    };
    const closeDrawerFunc = () => {
      overlay.classList.remove('opacity-100');
      content.classList.add('translate-x-full');
      setTimeout(() => drawer.classList.add('invisible'), 300);
      document.body.style.overflow = '';
    };
    
    btn.onclick = openDrawer;
    overlay.onclick = closeDrawerFunc;
    close.onclick = closeDrawerFunc;
  }
}

/* ─── COMMAND PALETTE (Ctrl+K) ─── */
function openCommandPalette() {
  const cp = document.getElementById('commandPalette');
  if (cp) {
    cp.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => document.getElementById('cpInput')?.focus(), 100);
  }
}

function closeCommandPalette() {
  const cp = document.getElementById('commandPalette');
  if (cp) {
    cp.classList.remove('open');
    document.body.style.overflow = '';
  }
}

function initCommandPalette() {
  const input = document.getElementById('cpInput');
  if (input) {
    input.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      document.querySelectorAll('.cp-item').forEach(item => {
        item.style.display = item.textContent.toLowerCase().includes(q) ? 'flex' : 'none';
      });
    });
  }
  
  // Shortcut
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      openCommandPalette();
    }
  });
}

/* ─── PWA INSTALL + SERVICE WORKER ─── */
let deferredInstallPrompt = null;
let installClickHandlerBound = false;

function isStandaloneApp() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
}

function ensurePwaMetadata() {
  if (!document.querySelector('link[rel="manifest"]')) {
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = '/manifest.webmanifest';
    document.head.appendChild(manifest);
  }

  if (!document.querySelector('link[rel="apple-touch-icon"]')) {
    const appleIcon = document.createElement('link');
    appleIcon.rel = 'apple-touch-icon';
    appleIcon.href = '/icons/apple-touch-icon.png';
    document.head.appendChild(appleIcon);
  }

  if (!document.querySelector('link[rel="icon"]')) {
    const icon = document.createElement('link');
    icon.rel = 'icon';
    icon.href = '/icons/icon.svg';
    icon.type = 'image/svg+xml';
    document.head.appendChild(icon);
  }

  const metas = [
    ['theme-color', '#4F46E5'],
    ['mobile-web-app-capable', 'yes'],
    ['apple-mobile-web-app-capable', 'yes'],
    ['apple-mobile-web-app-title', 'VishvaERP'],
    ['apple-mobile-web-app-status-bar-style', 'black-translucent'],
  ];

  metas.forEach(([name, content]) => {
    if (document.querySelector(`meta[name="${name}"]`)) return;
    const meta = document.createElement('meta');
    meta.name = name;
    meta.content = content;
    document.head.appendChild(meta);
  });
}

function updateInstallButtons() {
  const installed = isStandaloneApp();
  document.querySelectorAll('[data-install-app]').forEach((button) => {
    if (installed) {
      button.innerHTML = '<i class="fas fa-circle-check"></i> App Installed';
      button.classList.add('is-installed');
      button.disabled = true;
    } else {
      button.classList.remove('is-installed');
      button.disabled = false;
    }
  });
}

function showInstallInstructions() {
  if (isIosDevice()) {
    showToast('On iPhone or iPad: tap Share, then Add to Home Screen.', 'info', 7000);
    return;
  }
  showToast('If the install prompt is not shown, use your browser menu and choose Install app or Add to Home screen.', 'info', 7000);
}

async function installVishvaApp() {
  if (isStandaloneApp()) {
    showToast('Vishva ERP is already installed on this device.', 'success');
    updateInstallButtons();
    return;
  }

  if (!deferredInstallPrompt) {
    showInstallInstructions();
    return;
  }

  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  updateInstallButtons();
  if (choice?.outcome === 'accepted') {
    showToast('Vishva ERP app installation started.', 'success');
  } else {
    showInstallInstructions();
  }
}

function initPwaInstall() {
  ensurePwaMetadata();
  if (isIosDevice()) {
    document.documentElement.classList.add('platform-ios');
  } else if (/android/i.test(navigator.userAgent)) {
    document.documentElement.classList.add('platform-android');
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateInstallButtons();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    updateInstallButtons();
    showToast('Vishva ERP installed successfully.', 'success');
  });

  if (!installClickHandlerBound) {
    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('[data-install-app]');
      if (!button) return;
      event.preventDefault();
      installVishvaApp();
    });
    installClickHandlerBound = true;
  }
  updateInstallButtons();
}

function initServiceWorker() {
  const isLocalhost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  if (!('serviceWorker' in navigator) || (window.location.protocol !== 'https:' && !isLocalhost)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js')
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              showToast('Vishva ERP app update is ready. Refresh to use the latest version.', 'info', 7000);
            }
          });
        });
        initWebPush(registration);
      })
      .catch(() => {
        // PWA support should never block normal website usage.
      });
  });
}

async function initWebPush(registration) {
  if (!registration?.pushManager || !api.getToken()) return;
  try {
    let publicKey = window.VISHVA_VAPID_PUBLIC_KEY;
    if (!publicKey) {
      const config = await api.request('/config/public', { silent: true }).catch(() => null);
      publicKey = config?.vapidPublicKey;
    }
    if (!publicKey) return;

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    await api.request('/notifications/register-device', {
      method: 'POST',
      body: JSON.stringify({
        token: JSON.stringify(subscription),
        platform: 'web',
      }),
      silent: true,
    });
  } catch (_) {}
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

/* ─── GLOBAL ADVANCED PAGE EXPERIENCE ─── */
function initGlobalExperience(user) {
  if (!document.querySelector('.erp-layout')) return;
  document.body.classList.add('erp-advanced-mode');

  const roleLabel = user?.role
    ? user.role.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
    : 'Guest';

  const topbarRight = document.querySelector('.erp-topbar .topbar-right');
  if (topbarRight && !document.getElementById('topbarLiveClock')) {
    const clock = document.createElement('div');
    clock.id = 'topbarLiveClock';
    clock.className = 'topbar-live-clock';
    clock.innerHTML = '<span class="status-dot online"></span><strong>Live ERP</strong><em>--:--</em>';
    topbarRight.insertBefore(clock, topbarRight.firstChild);
    const renderClock = () => {
      const date = new Date();
      const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const day = date.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short' });
      clock.querySelector('em').textContent = `${day} • ${time}`;
    };
    renderClock();
    setInterval(renderClock, 30000);
  }

  if (topbarRight && !document.getElementById('topbarInstallApp') && !isStandaloneApp()) {
    const installButton = document.createElement('button');
    installButton.id = 'topbarInstallApp';
    installButton.className = 'topbar-install-app';
    installButton.setAttribute('data-install-app', '');
    installButton.innerHTML = '<i class="fas fa-download"></i><span>Install App</span>';
    topbarRight.insertBefore(installButton, topbarRight.firstChild);
  }

  const content = document.querySelector('.erp-content');
  const header = content?.querySelector('.page-header');
  if (content && header && !content.querySelector('.page-command-strip')) {
    const strip = document.createElement('div');
    strip.className = 'page-command-strip';
    strip.innerHTML = `
      <div><i class="fas fa-shield-halved"></i><span>Role Scope</span><strong>${roleLabel}</strong></div>
      <div><i class="fas fa-bolt"></i><span>Quick Search</span><strong>Ctrl + K</strong></div>
      <div><i class="fas fa-robot"></i><span>AI Support</span><strong>Ready</strong></div>
      <div><i class="fas fa-clock"></i><span>Last Sync</span><strong>${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong></div>
    `;
    header.insertAdjacentElement('afterend', strip);
  }

  if (!document.getElementById('globalAiLauncher') && !window.location.pathname.endsWith('/pages/ai-tools.html')) {
    const launcher = document.createElement('a');
    launcher.id = 'globalAiLauncher';
    launcher.className = 'global-ai-launcher';
    launcher.href = '/pages/ai-tools.html?mode=tutor';
    launcher.innerHTML = '<i class="fas fa-brain"></i><span>AI Tutor</span>';
    document.body.appendChild(launcher);
  }

  updateInstallButtons();

  initResponsiveTables();

  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      const search = document.querySelector('.search-bar input, .topbar-search input');
      if (search) {
        event.preventDefault();
        search.focus();
      }
    }
    if (event.key === '?' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      showToast('Shortcuts: Ctrl+K command search, / focus search, AI Tutor button for help.', 'info', 5000);
    }
  });
}

/* ─── LANDING PAGE CANVAS PARTICLES ─── */
function initLandingCanvas() {
  const canvas = document.getElementById('heroCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let w, h, particles = [];
  const COUNT = 80;

  function resize() {
    w = canvas.width = canvas.offsetWidth;
    h = canvas.height = canvas.offsetHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  class Particle {
    constructor() { this.reset(); }
    reset() {
      this.x = Math.random() * w;
      this.y = Math.random() * h;
      this.vx = (Math.random() - 0.5) * 0.6;
      this.vy = (Math.random() - 0.5) * 0.6;
      this.r = Math.random() * 2 + 0.5;
      this.a = Math.random() * 0.5 + 0.15;
    }
    update() {
      this.x += this.vx;
      this.y += this.vy;
      if (this.x < 0 || this.x > w) this.vx *= -1;
      if (this.y < 0 || this.y > h) this.vy *= -1;
    }
    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(165, 180, 252, ${this.a})`;
      ctx.fill();
    }
  }

  function initParticles() {
    particles = [];
    for (let i = 0; i < COUNT; i++) particles.push(new Particle());
  }
  initParticles();

  function drawLines() {
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 180) {
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.strokeStyle = `rgba(165, 180, 252, ${0.08 * (1 - dist / 180)})`;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    }
  }

  function animate() {
    ctx.clearRect(0, 0, w, h);
    particles.forEach(p => { p.update(); p.draw(); });
    drawLines();
    requestAnimationFrame(animate);
  }
  animate();
}

/* ─── SCROLL REVEAL ANIMATIONS ─── */
function initScrollReveal() {
  const els = document.querySelectorAll('[data-reveal]');
  if (!els.length) return;
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const staggerGroups = (container) => {
    if (reduceMotion) return;
    container.querySelectorAll('.stagger').forEach((group) => {
      const kids = group.children;
      if (!kids.length) return;
      for (let i = 0; i < kids.length; i++) {
        const child = kids[i];
        child.style.opacity = '0';
        child.style.transform = 'translateY(18px)';
        child.style.transition = 'opacity 0.55s ease, transform 0.55s ease';
        child.style.transitionDelay = (i * 80) + 'ms';
      }
      requestAnimationFrame(() => requestAnimationFrame(() => {
        for (const child of kids) {
          child.style.opacity = '1';
          child.style.transform = 'translateY(0)';
        }
        setTimeout(() => {
          for (const child of kids) {
            child.style.opacity = '';
            child.style.transform = '';
            child.style.transition = '';
            child.style.transitionDelay = '';
          }
        }, kids.length * 80 + 700);
      }));
    });
  };
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        staggerGroups(entry.target);
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
  els.forEach(el => obs.observe(el));
}

/* ─── CURSOR SPOTLIGHT GLOW ON TILT CARDS ─── */
function initCardSpotlight() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('mousemove', (e) => {
    const card = e.target.closest && e.target.closest('[data-tilt]');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', (e.clientX - rect.left) + 'px');
    card.style.setProperty('--my', (e.clientY - rect.top) + 'px');
  }, { passive: true });
}

/* ─── ANIMATED COUNTERS LANDING ─── */
function initLandingCounters() {
  const els = document.querySelectorAll('[data-count]');
  if (!els.length) return;
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const el = entry.target;
        const raw = el.dataset.count;
        const target = parseInt(raw, 10);
        if (raw === undefined || isNaN(target)) { obs.unobserve(el); return; }
        const suffix = el.dataset.suffix || '';
        const duration = 1500;
        const start = performance.now();
        function step(now) {
          if (el.dataset.count === undefined) { obs.unobserve(el); return; }
          const p = Math.min((now - start) / duration, 1);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(target * eased).toLocaleString() + suffix;
          if (p < 1) requestAnimationFrame(step);
          else el.textContent = target.toLocaleString() + suffix;
        }
        requestAnimationFrame(step);
        obs.unobserve(el);
      }
    });
  }, { threshold: 0.3 });
  els.forEach(el => obs.observe(el));
}

/* ─── 3D TILT ON CARDS ─── */
function initTiltCards() {
  document.querySelectorAll('[data-tilt]').forEach(card => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      card.style.transform = `perspective(800px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg) translateY(-4px)`;
    });
    card.addEventListener('mouseleave', () => {
      card.style.transform = '';
    });
  });
}

/* ─── SHIMMER EFFECT FOR MODULE TILES ─── */
function initModuleShimmer() {
  document.querySelectorAll('.lp-module, .lp-role, .lp-feature-card').forEach(el => {
    el.classList.add('hover-shimmer');
  });
}

/* ─── LANDING NAVBAR SCROLL ─── */
function initLandingNavScroll() {
  const nav = document.getElementById('mainNav');
  if (!nav) return;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        nav.classList.toggle('scrolled', window.scrollY > 20);
        ticking = false;
      });
      ticking = true;
    }
  });
}

/* ─── LANDING THEME TOGGLE EXTRA ─── */
function initLandingThemeToggle() {
  const btn = document.querySelector('.landing-page #theme-toggle');
  if (!btn) return;
  const stored = localStorage.getItem('theme');
  if (stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
    document.body.classList.add('dark-mode');
    btn.querySelector('i').className = 'fas fa-sun';
  }
  btn.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    document.body.classList.toggle('dark-mode', isDark);
    const icon = btn.querySelector('i');
    icon.className = `fas ${isDark ? 'fa-sun' : 'fa-moon'}`;
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  });
}

/* ─── LANDING SCROLL SPY ─── */
function initScrollSpy() {
  const navLinks = document.querySelectorAll('.lp-nav-link');
  if (!navLinks.length) return;
  const sections = [];
  navLinks.forEach(link => {
    const id = link.getAttribute('href');
    if (id && id.startsWith('#')) {
      const el = document.querySelector(id);
      if (el) sections.push({ el, link });
    }
  });
  if (!sections.length) return;
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const id = '#' + entry.target.id;
        navLinks.forEach(l => l.classList.remove('active'));
        const active = document.querySelector(`.lp-nav-link[href="${id}"]`);
        if (active) active.classList.add('active');
      }
    });
  }, { threshold: 0.3, rootMargin: '-80px 0px 0px 0px' });
  sections.forEach(s => obs.observe(s.el));
}

/* ─── LANDING BACK TO TOP ─── */
function initBackToTop() {
  const btn = document.createElement('button');
  btn.id = 'backToTop';
  btn.innerHTML = '<i class="fas fa-arrow-up"></i>';
  btn.setAttribute('aria-label', 'Back to top');
  Object.assign(btn.style, {
    position: 'fixed', bottom: '32px', right: '32px', zIndex: '999',
    width: '48px', height: '48px', borderRadius: '50%',
    background: '#4F46E5', color: 'white', border: 'none',
    cursor: 'pointer', fontSize: '20px', boxShadow: '0 8px 24px rgba(79,70,229,0.35)',
    opacity: '0', transform: 'translateY(20px) scale(0.8)',
    transition: 'opacity 0.3s ease, transform 0.3s ease',
    pointerEvents: 'none'
  });
  document.body.appendChild(btn);
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        const show = window.scrollY > 600;
        btn.style.opacity = show ? '1' : '0';
        btn.style.transform = show ? 'translateY(0) scale(1)' : 'translateY(20px) scale(0.8)';
        btn.style.pointerEvents = show ? 'auto' : 'none';
        ticking = false;
      });
      ticking = true;
    }
  });
  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

/* ─── LANDING PARALLAX HERO ─── */
function initHeroParallax() {
  const hero = document.querySelector('.lp-hero');
  if (!hero) return;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        const st = window.scrollY;
        const max = window.innerHeight;
        if (st < max) {
          const orbs = hero.querySelectorAll('.lp-orb');
          orbs.forEach((orb, i) => {
            orb.style.transform = `translateY(${st * (0.05 + i * 0.03)}px)`;
          });
        }
        ticking = false;
      });
      ticking = true;
    }
  });
}

/* ─── LANDING PAGE DRAWER ─── */
function initLandingDrawer() {
  const btn = document.getElementById('mobileDrawerBtn');
  const drawer = document.getElementById('mobileDrawer');
  const overlay = document.getElementById('drawerOverlay');
  const content = document.getElementById('drawerContent');
  const close = document.getElementById('closeDrawer');
  if (!btn || !drawer) return;
  const open = () => {
    drawer.classList.remove('invisible');
    requestAnimationFrame(() => {
      overlay.classList.add('opacity-100');
      content.classList.remove('translate-x-full');
    });
    document.body.style.overflow = 'hidden';
  };
  const closeFunc = () => {
    overlay.classList.remove('opacity-100');
    content.classList.add('translate-x-full');
    setTimeout(() => drawer.classList.add('invisible'), 300);
    document.body.style.overflow = '';
  };
  btn.onclick = open;
  if (overlay) overlay.onclick = closeFunc;
  if (close) close.onclick = closeFunc;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !drawer.classList.contains('invisible')) closeFunc();
  });
}

/* ─── LANDING COMMAND PALETTE ─── */
function initLandingCommandPalette() {
  const input = document.getElementById('cpInput');
  if (input) {
    input.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      document.querySelectorAll('.cp-item').forEach(item => {
        item.style.display = item.textContent.toLowerCase().includes(q) ? 'flex' : 'none';
      });
    });
  }
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      openCommandPalette();
    }
  });
}

/* ─── LANDING PAGE INIT ─── */
document.addEventListener('DOMContentLoaded', () => {
  syncResponsiveViewportState();
  if (!window.__vishvaResponsiveResizeBound) {
    window.__vishvaResponsiveResizeBound = true;
    window.addEventListener('resize', debounce(() => {
      syncResponsiveViewportState();
      initResponsiveTables();
    }, 120));
  }

  const isLanding = document.querySelector('.landing-page');
  if (isLanding) {
    setTimeout(initLandingCanvas, 100);
    initScrollReveal();
    initLandingCounters();
    initTiltCards();
    initCardSpotlight();
    initModuleShimmer();
    initLandingThemeToggle();
    initLandingNavScroll();
    initLandingDrawer();
    initLandingCommandPalette();
    initScrollSpy();
    initBackToTop();
    initHeroParallax();
    if (window.innerWidth < 1100) document.getElementById('heroCanvas')?.remove();
  }

  if (isLanding) return;

  const user = guardCurrentPage();
  if (getPageGuardRoles() !== null && !user) return;

  initSidebar();
  initTopbar();
  initNotifications();
  initTheme();
  initAdvancedNavbar();
  initCommandPalette();
  initPwaInstall();
  initServiceWorker();
  initGlobalExperience(user);
  initResponsiveTables();

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => { 
      if (entry.isIntersecting) { animateAllCounters(); observer.disconnect(); } 
    });
  }, { threshold: 0.1 });
  const statsGrid = document.querySelector('.stats-grid');
  if (statsGrid) observer.observe(statsGrid);

  // Harden all target="_blank" links with noopener noreferrer to prevent reverse tabnabbing
  document.querySelectorAll('a[target="_blank"]').forEach(a => {
    const rel = a.getAttribute('rel') || '';
    const tokens = new Set(rel.split(/\s+/).filter(Boolean));
    tokens.add('noopener');
    tokens.add('noreferrer');
    a.setAttribute('rel', Array.from(tokens).join(' '));
  });

  // Delegated secure logout across all buttons/links on every page
  document.addEventListener('click', (e) => {
    const target = e.target.closest('.logout-btn, [data-action="logout"], a[href$="/logout"], a[href$="#logout"]');
    if (target) {
      e.preventDefault();
      api.logout();
    }
  });
});

/* ─── EXPORT FOR GLOBAL USE ─── */
window.showToast = showToast;
window.showConfirm = showConfirm;
window.setLoading = setLoading;
window.showPageLoader = showPageLoader;
window.hidePageLoader = hidePageLoader;
window.openModal = openModal;
window.closeModal = closeModal;
window.createModal = createModal;
window.requireAuth = requireAuth;
window.getPageGuardRoles = getPageGuardRoles;
window.guardCurrentPage = guardCurrentPage;
window.isTokenExpired = (token, buffer) => api.isTokenExpired(token, buffer);
window.api = api;
window.animateCounter = animateCounter;
window.animateAllCounters = animateAllCounters;
window.showSkeleton = showSkeleton;
window.showTableSkeleton = showTableSkeleton;
window.getChartDefaults = getChartDefaults;
window.CHART_COLORS = CHART_COLORS;
window.CHART_COLORS_ALPHA = CHART_COLORS_ALPHA;
window.storage = storage;
window.debounce = debounce;
window.throttle = throttle;
window.validators = validators;
window.validateField = validateField;
window.dateHelpers = dateHelpers;
window.fadeOutPage = fadeOutPage;
window.installVishvaApp = installVishvaApp;
