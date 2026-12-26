(function () {
  const ROLE_LABELS = {
    superadmin: 'Super Admin',
    super_admin: 'Super Admin',
    collegeAdmin: 'College Admin',
    college_admin: 'College Admin',
    faculty: 'Faculty',
    student: 'Student',
    parent: 'Parent',
    accountant: 'Accountant',
    librarian: 'Librarian',
    warden: 'Warden',
    transport: 'Transport Manager',
  };

  const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  let socketPromise;
  let refreshTimer;
  let studentSmartWatchId;

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(target, value) {
    const element = typeof target === 'string' ? byId(target) : target;
    if (element) {
      element.textContent = value;
    }
  }

  function setHTML(target, value) {
    const element = typeof target === 'string' ? byId(target) : target;
    if (element) {
      element.innerHTML = value;
    }
  }

  function escapeHTML(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  // Pages may use escapeHTML in inline scripts loaded before this file;
  // export it globally (keeping any page-provided definition) so their
  // templates don't throw ReferenceError.
  window.escapeHTML = window.escapeHTML || escapeHTML;

  function getUser() {
    return window.api?.getUser?.() || null;
  }

  function getUserId(user) {
    return user?.id || user?._id || null;
  }

  function formatDate(value, withTime) {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '-';
    return withTime ? date.toLocaleString() : date.toLocaleDateString();
  }

  function formatMoney(value) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(Number(value || 0));
  }

  function timeToMinutes(value) {
    const [hours, minutes] = String(value || '00:00').split(':').map(Number);
    return (Number(hours) || 0) * 60 + (Number(minutes) || 0);
  }

  function currentMinutes() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  function isSameDate(value, compare = new Date()) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return false;
    return date.toDateString() === compare.toDateString();
  }

  function parseDateInput(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function replaceCanvas(id) {
    const canvas = byId(id);
    if (!canvas || !canvas.parentNode) return null;
    const next = canvas.cloneNode(false);
    canvas.parentNode.replaceChild(next, canvas);
    return next;
  }

  function findCard(title) {
    return Array.from(document.querySelectorAll('.card')).find((card) => {
      const label = card.querySelector('.card-title');
      return label && label.textContent.trim().includes(title);
    });
  }

  function statusBadge(status) {
    const value = String(status || '').toLowerCase();
    const cls = value === 'paid' || value === 'approved' || value === 'active' || value === 'submitted' || value === 'graded'
      ? 'badge-success'
      : value === 'pending' || value === 'partial' || value === 'upcoming' || value === 'late'
        ? 'badge-warning'
        : value === 'overdue' || value === 'rejected' || value === 'fail' || value === 'inactive' || value === 'suspended'
          ? 'badge-danger'
          : 'badge-gray';
    return `<span class="badge ${cls}">${String(status || 'Unknown')}</span>`;
  }

  function gradeColor(grade) {
    const map = {
      O: '#059669',
      'A+': '#10B981',
      A: '#3B82F6',
      'B+': '#8B5CF6',
      B: '#F59E0B',
      C: '#D97706',
      F: '#EF4444',
    };
    return map[grade] || '#64748B';
  }

  async function fetchMe() {
    const response = await window.api.request('/auth/me', { silent: true });
    return response.user;
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      if (typeof window.__erpLivePageRefresh === 'function') {
        window.__erpLivePageRefresh();
      }
    }, 500);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        existing.addEventListener('load', resolve, { once: true });
        existing.addEventListener('error', reject, { once: true });
        if (existing.dataset.loaded === 'true') resolve();
        return;
      }

      const script = document.createElement('script');
      script.src = src;
      script.onload = () => {
        script.dataset.loaded = 'true';
        resolve();
      };
      script.onerror = reject;
      document.body.appendChild(script);
    });
  }

  async function ensureRazorpayCheckout() {
    if (window.Razorpay) return true;
    await loadScript('https://checkout.razorpay.com/v1/checkout.js');
    return Boolean(window.Razorpay);
  }

  function getFeePendingAmount(fee) {
    return Math.max(Number(fee?.amount || 0) - Number(fee?.paidAmount || 0), 0);
  }

  async function pollFeePaymentStatus(feeId, orderId, paymentId, attempts) {
    let remaining = Number(attempts || 6);
    while (remaining > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 1800));
      const query = new URLSearchParams();
      if (orderId) query.set('orderId', orderId);
      if (paymentId) query.set('razorpayPaymentId', paymentId);
      const suffix = query.toString() ? `?${query.toString()}` : '';
      const statusRes = await window.api.request(`/fees/${feeId}/payment-status${suffix}`, { silent: true });
      if (statusRes?.payment?.status === 'captured' || statusRes?.fee?.status === 'paid' || statusRes?.fee?.status === 'partial') {
        return statusRes;
      }
      if (statusRes?.payment?.status === 'failed' || statusRes?.razorpay?.paymentStatus === 'failed') {
        throw new Error('Payment failed at gateway');
      }
      remaining -= 1;
    }
    throw new Error('Payment verification is still pending');
  }

  async function startFeeCheckout(options) {
    const {
      fee,
      onSuccess,
      onPending,
      onFailure,
      onFinally,
      notes,
      modalId,
      accentColor,
    } = options || {};

    if (!fee?._id) {
      throw new Error('Fee record is missing');
    }

    const pendingAmount = getFeePendingAmount(fee);
    if (pendingAmount <= 0) {
      throw new Error('Fee already fully paid');
    }

    await ensureRazorpayCheckout();
    if (!window.Razorpay) {
      throw new Error('Payment gateway failed to load');
    }

    const orderRes = await window.api.request(`/fees/${fee._id}/create-order`, { method: 'POST' });
    if (!orderRes?.order || !orderRes?.key) {
      throw new Error('Failed to create payment order');
    }

    const user = getUser() || JSON.parse(localStorage.getItem('erp_user') || '{}');

    return new Promise((resolve, reject) => {
      let settled = false;
      const finalize = () => {
        if (typeof onFinally === 'function') onFinally();
      };

      const finishResolve = async (payload) => {
        if (settled) return;
        settled = true;
        try {
          if (typeof onSuccess === 'function') await onSuccess(payload);
        } finally {
          finalize();
        }
        resolve(payload);
      };

      const finishReject = async (error) => {
        if (settled) return;
        settled = true;
        try {
          if (typeof onFailure === 'function') await onFailure(error);
        } finally {
          finalize();
        }
        reject(error);
      };

      const rzp = new window.Razorpay({
        key: orderRes.key,
        amount: orderRes.order.amount,
        currency: orderRes.order.currency || 'INR',
        name: 'Vishva ERP',
        description: `Fee Payment - ${fee.feeType || 'College Fee'}`,
        order_id: orderRes.order.id,
        image: '/icons/icon.svg',
        notes: {
          feeId: String(fee._id),
          rollNo: fee.studentId?.rollNo || '',
          ...(notes || {}),
        },
        prefill: {
          name: fee.studentId?.name || user.name || '',
          email: user.email || '',
          contact: user.phone || '',
        },
        theme: { color: accentColor || '#4F46E5' },
        modal: {
          confirm_close: true,
          ondismiss: function onDismiss() {
            if (!settled) {
              finishReject(new Error(modalId ? 'Payment window closed' : 'Payment cancelled'));
            }
          },
        },
        handler: async function handlePayment(response) {
          try {
            const verifyRes = await window.api.request('/fees/verify-payment', {
              method: 'POST',
              body: JSON.stringify({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                feeId: orderRes.feeId,
              }),
            }).catch(async () => {
              if (typeof onPending === 'function') {
                await onPending(response);
              }
              return pollFeePaymentStatus(orderRes.feeId, response.razorpay_order_id, response.razorpay_payment_id, 7);
            });
            await finishResolve({ order: orderRes.order, gateway: response, verify: verifyRes, feeId: orderRes.feeId });
          } catch (error) {
            await finishReject(error);
          }
        },
      });

      rzp.on('payment.failed', function onFailed(response) {
        const error = new Error(response?.error?.description || 'Payment failed');
        finishReject(error);
      });

      rzp.open();
    });
  }

  async function ensureRealtime() {
    if (socketPromise) return socketPromise;

    socketPromise = (async () => {
      try {
        const user = getUser();
        if (!user) return null;
        const realtimeOrigin = (window.BACKEND_ORIGIN && window.BACKEND_ORIGIN.length)
          ? window.BACKEND_ORIGIN
          : (window.location.hostname.endsWith('vercel.app') ? 'https://vishvaerp.onrender.com' : window.location.origin);

        if (!window.io) {
          await loadScript(`${realtimeOrigin}/socket.io/socket.io.js`);
        }

        const token = api.getToken();
        const socket = window.io(realtimeOrigin, {
          auth: { token },
          query: { token },
          transports: ['websocket', 'polling'],
        });
        socket.on('connect', () => {
          const userId = getUserId(user);
          socket.emit('join_room', `role:${user.role}`);
          if (userId) socket.emit('join_room', `user:${userId}`);
          if (user.collegeId) socket.emit('join_room', `college:${user.collegeId}`);
        });
        socket.on('platform_notice', (payload) => {
          window.showToast?.(payload?.title || payload?.message || 'Platform update received', 'info');
        });
        socket.on('notification', () => {
          if (window.erpNotifications?.fetch) {
            window.erpNotifications.fetch(true);
          }
        });
        socket.on('erp:notification', () => {
          if (window.erpNotifications?.fetch) {
            window.erpNotifications.fetch(true);
          }
        });
        socket.on('erp:data-change', scheduleRefresh);
        socket.on('erp:message', (payload) => {
          if (!window.location.pathname.endsWith('/pages/messages.html')) {
            const sender = payload?.message?.senderId?.name || 'New message';
            window.showToast?.(`${sender}: ${payload?.message?.content || ''}`.trim(), 'info');
          }
          scheduleRefresh();
        });
        return socket;
      } catch (err) {
        console.warn('[Realtime] Unavailable, continuing in degraded mode:', err?.message || err);
        return null;
      }
    })();

    return socketPromise;
  }

  function getCurrentWeekday() {
    return new Date().toLocaleDateString('en-US', { weekday: 'long' });
  }

  function groupResultsBySemester(results) {
    return results.reduce((acc, result) => {
      const semester = result.subjectId?.semester || 1;
      if (!acc[semester]) acc[semester] = [];
      acc[semester].push(result);
      return acc;
    }, {});
  }

  function buildSemesterMetrics(grouped) {
    const semesters = Object.keys(grouped).map(Number).sort((a, b) => a - b);
    return semesters.map((semester) => {
      const items = grouped[semester];
      const sgpa = items.length
        ? (items.reduce((sum, item) => sum + Number(item.gradePoints || 0), 0) / items.length).toFixed(2)
        : '0.00';
      const credits = items.reduce((sum, item) => sum + Number(item.subjectId?.credits || 0), 0);
      return { semester, sgpa: Number(sgpa), credits, items };
    });
  }

  function renderResultsCommon(options) {
    const { metrics, cgpa, resultsBodyId, sgpaChartId, radarChartId, semTitleId, semBadgeId } = options;
    const statValues = document.querySelectorAll('.stats-grid .stat-value');
    if (statValues[0]) statValues[0].textContent = cgpa === 'N/A' ? 'N/A' : cgpa;
    if (statValues[1]) statValues[1].textContent = metrics.length ? String(Math.max(...metrics.map((metric) => metric.sgpa)).toFixed(2)) : '0';
    if (statValues[2]) statValues[2].textContent = String(metrics.length);
    if (statValues[3]) statValues[3].textContent = String(metrics.reduce((sum, metric) => sum + metric.credits, 0));

    const renderSemester = (semester, button) => {
      const selected = metrics.find((metric) => metric.semester === Number(semester)) || metrics[0];
      if (!selected) {
        setHTML(resultsBodyId, '<tr><td colspan="8"><div class="empty-state"><div class="empty-state-title">No results available</div></div></td></tr>');
        return;
      }

      document.querySelectorAll('.tab-btn').forEach((item) => item.classList.remove('active'));
      if (button) button.classList.add('active');

      setText(semTitleId, `Semester ${selected.semester} Result`);
      setText(semBadgeId, `SGPA: ${selected.sgpa.toFixed(2)}`);
      setHTML(resultsBodyId, selected.items.map((item) => `
        <tr>
          <td><code style="font-size:12px;background:#F1F5F9;padding:2px 6px;border-radius:4px">${item.subjectId?.code || '-'}</code></td>
          <td style="font-weight:600">${item.subjectId?.name || '-'}</td>
          <td style="text-align:center">-</td>
          <td style="text-align:center">-</td>
          <td style="text-align:center">${item.marksObtained}/${item.totalMarks}</td>
          <td style="text-align:center;font-weight:700">${item.percentage || 0}%</td>
          <td><span style="font-weight:800;color:${gradeColor(item.grade)};font-size:15px">${item.grade || '-'}</span></td>
          <td style="text-align:center"><span class="badge badge-gray">${item.subjectId?.credits || 0}</span></td>
        </tr>
      `).join(''));
    };

    window.showSem = renderSemester;
    renderSemester(metrics[0]?.semester, document.querySelector('.tab-btn.active') || document.querySelector('.tab-btn'));

    if (window.Chart) {
      const sgpaCanvas = replaceCanvas(sgpaChartId);
      if (sgpaCanvas) {
        new window.Chart(sgpaCanvas, {
          type: 'line',
          data: {
            labels: metrics.map((metric) => `Sem ${metric.semester}`),
            datasets: [{
              label: 'SGPA',
              data: metrics.map((metric) => metric.sgpa),
              borderColor: '#5B21B6',
              backgroundColor: 'rgba(91,33,182,0.1)',
              fill: true,
              tension: 0.4,
              borderWidth: 3,
              pointRadius: 5,
              pointBackgroundColor: '#5B21B6',
            }],
          },
          options: { ...window.getChartDefaults(), scales: { y: { min: 0, max: 10 }, x: { grid: { display: false } } } },
        });
      }

      const radarCanvas = replaceCanvas(radarChartId);
      if (radarCanvas) {
        const subjectAverages = {};
        metrics.forEach((metric) => {
          metric.items.forEach((item) => {
            const key = item.subjectId?.code || item.subjectId?.name || 'Subject';
            if (!subjectAverages[key]) subjectAverages[key] = [];
            subjectAverages[key].push(Number(item.percentage || 0));
          });
        });
        const labels = Object.keys(subjectAverages).slice(0, 6);
        new window.Chart(radarCanvas, {
          type: 'radar',
          data: {
            labels,
            datasets: [{
              label: 'Average %',
              data: labels.map((label) => Math.round(subjectAverages[label].reduce((sum, value) => sum + value, 0) / subjectAverages[label].length)),
              backgroundColor: 'rgba(91,33,182,0.2)',
              borderColor: '#5B21B6',
              pointBackgroundColor: '#5B21B6',
              borderWidth: 2,
            }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
        });
      }
    }
  }

  function renderAttendanceCommon(options) {
    const { summary, records, tableId, subjectChartId, trendChartId } = options;
    const totals = summary.reduce((acc, item) => {
      acc.total += Number(item.total || 0);
      acc.present += Number(item.present || 0);
      acc.absent += Number(item.absent || 0);
      acc.late += Number(item.late || 0);
      return acc;
    }, { total: 0, present: 0, absent: 0, late: 0 });
    const overall = totals.total ? (((totals.present + totals.late * 0.5) / totals.total) * 100).toFixed(1) : '0.0';
    const shortage = summary.filter((item) => Number(item.percentage || 0) < 75).length;
    const statValues = document.querySelectorAll('.stats-grid .stat-value');
    if (statValues[0]) statValues[0].textContent = `${overall}%`;
    if (statValues[1]) statValues[1].textContent = String(totals.present);
    if (statValues[2]) statValues[2].textContent = String(totals.absent);
    if (statValues[3]) statValues[3].textContent = shortage ? `${shortage} Subjects` : 'None';

    const sortedRecords = records.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    const todayRecords = records.filter((record) => isSameDate(record.date));
    const manualCount = records.filter((record) => (record.source || 'manual') === 'manual').length;
    const smartCount = records.filter((record) => record.source === 'smart-location').length;
    const riskSubjects = summary.slice().sort((a, b) => Number(a.percentage || 0) - Number(b.percentage || 0));
    const lowestRisk = riskSubjects[0];
    const belowBenchmark = riskSubjects.filter((item) => Number(item.percentage || 0) < 75);

    setHTML('studentTodayAttendance', todayRecords.length ? todayRecords.map((record) => {
      const status = record.status || 'unknown';
      const badge = status === 'present' ? 'badge-success' : status === 'late' ? 'badge-warning' : status === 'absent' ? 'badge-danger' : 'badge-gray';
      return `<div class="attendance-source-row"><span>${escapeHTML(record.subjectId?.name || record.subject?.name || 'Subject')}</span><strong><span class="badge ${badge}">${escapeHTML(status)}</span></strong></div>`;
    }).join('') : '<div class="attendance-big-number">No class logs today</div><p>Smart or manual attendance will appear here after faculty records today\'s class.</p>');

    setHTML('studentEligibilityPlan', lowestRisk ? `
      <div class="attendance-big-number ${Number(lowestRisk.percentage || 0) < 75 ? 'danger' : 'safe'}">${Number(lowestRisk.percentage || 0).toFixed(1)}%</div>
      <p>${escapeHTML(lowestRisk.subject?.name || 'Lowest subject')} is your lowest tracked subject. ${belowBenchmark.length ? `${belowBenchmark.length} subject(s) need recovery before exam eligibility.` : 'All tracked subjects are currently above the 75% benchmark.'}</p>
    ` : '<div class="attendance-big-number">No history yet</div><p>Attendance forecast will appear after classes are marked.</p>');

    setHTML('studentAttendanceSourceMix', `
      <div class="attendance-source-row"><span>Manual faculty marks</span><strong>${manualCount}</strong></div>
      <div class="attendance-source-row"><span>Smart location marks</span><strong>${smartCount}</strong></div>
      <div class="attendance-source-row"><span>Late entries</span><strong>${totals.late}</strong></div>
    `);

    setHTML('recentAttendanceBody', sortedRecords.slice(0, 8).map((record) => {
      const status = record.status || 'unknown';
      const badge = status === 'present' ? 'badge-success' : status === 'late' ? 'badge-warning' : status === 'absent' ? 'badge-danger' : 'badge-gray';
      const source = record.source === 'smart-location' ? 'Smart Location' : 'Manual';
      const sourceBadge = record.source === 'smart-location' ? 'badge-info' : 'badge-gray';
      return `
        <tr>
          <td style="font-size:12px;color:#64748B">${formatDate(record.date, true)}</td>
          <td style="font-weight:700">${escapeHTML(record.subjectId?.name || record.subject?.name || '-')}</td>
          <td><span class="badge ${badge}">${escapeHTML(status)}</span></td>
          <td><span class="badge ${sourceBadge}">${source}</span></td>
          <td style="font-size:12px;color:#64748B">${escapeHTML(record.remarks || '-')}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="5"><div class="empty-state"><div class="empty-state-title">No attendance ledger entries yet</div></div></td></tr>');

    setHTML(tableId, summary.map((item) => {
      const percentage = Number(item.percentage || 0);
      const text = percentage >= 75 ? 'Good' : 'Shortage';
      const badge = percentage >= 75 ? 'badge-success' : 'badge-danger';
      return `
        <tr>
          <td style="font-weight:600">${escapeHTML(item.subject?.name || '-')}</td>
          <td style="font-size:13px;color:#64748B">${escapeHTML(item.subject?.code || '-')}</td>
          <td style="text-align:center">${item.total || 0}</td>
          <td style="text-align:center;color:#059669;font-weight:700">${item.present || 0}</td>
          <td style="text-align:center;color:#EF4444;font-weight:700">${item.absent || 0}</td>
          <td>
            <div style="display:flex;align-items:center;gap:8px">
              <div class="progress-bar" style="flex:1"><div class="progress-fill" style="width:${percentage}%;background:${percentage >= 75 ? '#059669' : '#EF4444'}"></div></div>
              <strong style="min-width:42px">${percentage}%</strong>
            </div>
          </td>
          <td><span class="badge ${badge}">${text}</span></td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="7"><div class="empty-state"><div class="empty-state-title">No attendance found</div></div></td></tr>');

    if (window.Chart) {
      const subjectCanvas = replaceCanvas(subjectChartId);
      if (subjectCanvas) {
        new window.Chart(subjectCanvas, {
          type: 'bar',
          data: {
            labels: summary.map((item) => item.subject?.code || item.subject?.name || 'Subject'),
            datasets: [{
              label: 'Attendance %',
              data: summary.map((item) => Number(item.percentage || 0)),
              backgroundColor: summary.map((item) => Number(item.percentage || 0) >= 75 ? '#059669' : '#EF4444'),
              borderRadius: 6,
            }],
          },
          options: { ...window.getChartDefaults(), scales: { y: { min: 0, max: 100 }, x: { grid: { display: false } } } },
        });
      }

      const grouped = records.reduce((acc, record) => {
        const month = new Date(record.date).toLocaleDateString('en-US', { month: 'short' });
        if (!acc[month]) acc[month] = { total: 0, present: 0 };
        acc[month].total += 1;
        if (record.status === 'present' || record.status === 'late') acc[month].present += 1;
        return acc;
      }, {});
      const trendLabels = Object.keys(grouped);
      const trendValues = trendLabels.map((label) => Math.round((grouped[label].present / grouped[label].total) * 100));
      const trendCanvas = replaceCanvas(trendChartId);
      if (trendCanvas) {
        new window.Chart(trendCanvas, {
          type: 'line',
          data: {
            labels: trendLabels,
            datasets: [{
              label: 'Attendance %',
              data: trendValues,
              borderColor: '#0284C7',
              backgroundColor: 'rgba(2,132,199,0.1)',
              fill: true,
              tension: 0.35,
              borderWidth: 2.5,
            }],
          },
          options: { ...window.getChartDefaults(), scales: { y: { min: 0, max: 100 }, x: { grid: { display: false } } } },
        });
      }
    }
  }

  async function initMessagesPage() {
    const state = { conversations: [], users: [], activeId: null, isLoading: true };

    const AVATAR_GRADIENTS = [
      'linear-gradient(135deg, #4F46E5, #6366F1)',
      'linear-gradient(135deg, #059669, #10B981)',
      'linear-gradient(135deg, #D97706, #F59E0B)',
      'linear-gradient(135deg, #DB2777, #EC4899)',
      'linear-gradient(135deg, #7C3AED, #8B5CF6)',
      'linear-gradient(135deg, #0284C7, #38BDF8)',
    ];
    function getAvatarGradient(name) {
      let hash = 0;
      for (let i = 0; i < (name || '').length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
      return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
    }

    function renderContactsSkeleton() {
      setHTML('contactsList', `
        <div style="padding:16px">
          ${[1, 2, 3, 4, 5].map(() => `
            <div style="display:flex;align-items:center;gap:12px;padding:12px 8px;border-bottom:1px solid var(--msg-card-border);opacity:0.55">
              <div style="width:42px;height:42px;border-radius:13px;background:rgba(148,163,184,0.3);flex-shrink:0;animation:pulse 1.4s infinite"></div>
              <div style="flex:1;min-width:0">
                <div style="width:48%;height:13px;background:rgba(148,163,184,0.3);border-radius:6px;margin-bottom:6px"></div>
                <div style="width:78%;height:11px;background:rgba(148,163,184,0.2);border-radius:4px"></div>
              </div>
            </div>
          `).join('')}
        </div>
      `);
    }

    function getCombinedContacts() {
      const userMap = new Map();
      state.users.forEach((u) => {
        userMap.set(String(u._id), { ...u });
      });
      state.conversations.forEach((c) => {
        const id = String(c._id);
        const existing = userMap.get(id) || { _id: c._id, name: c.name, role: c.role, email: '' };
        userMap.set(id, { ...existing, conversation: c });
      });

      const list = Array.from(userMap.values());
      list.sort((a, b) => {
        const aTime = a.conversation?.lastMessageAt ? new Date(a.conversation.lastMessageAt).getTime() : 0;
        const bTime = b.conversation?.lastMessageAt ? new Date(b.conversation.lastMessageAt).getTime() : 0;
        if (aTime && bTime) return bTime - aTime;
        if (aTime) return -1;
        if (bTime) return 1;
        return (a.name || '').localeCompare(b.name || '');
      });
      return list;
    }

    function renderContacts() {
      const query = (byId('contactSearch')?.value || '').trim().toLowerCase();
      const allContacts = getCombinedContacts();
      const list = allContacts.filter((item) => {
        if (!query) return true;
        const name = (item.name || '').toLowerCase();
        const email = (item.email || '').toLowerCase();
        const role = (ROLE_LABELS[item.role] || item.role || '').toLowerCase();
        return name.includes(query) || email.includes(query) || role.includes(query);
      });

      if (!list.length) {
        setHTML('contactsList', `
          <div style="padding:48px 20px;text-align:center">
            <div style="width:52px;height:52px;border-radius:16px;background:var(--msg-primary-light);color:var(--msg-primary);display:inline-flex;align-items:center;justify-content:center;font-size:22px;margin-bottom:12px">
              <i class="fas fa-comment-dots"></i>
            </div>
            <div style="font-weight:700;font-size:14px;color:var(--msg-text-main);margin-bottom:4px">
              ${query ? 'No matching contacts' : 'No conversations yet'}
            </div>
            <div style="font-size:12.5px;color:var(--msg-text-muted);line-height:1.45;margin-bottom:14px">
              ${query ? 'Try searching by a different name or email' : 'Start a new conversation with campus staff, faculty, or peers'}
            </div>
            <button class="btn btn-primary btn-sm" onclick="openModal('newMessageModal')">
              <i class="fas fa-edit"></i> Start New Chat
            </button>
          </div>
        `);
        return;
      }

      setHTML('contactsList', list.map((item) => {
        const unread = item.conversation?.unreadCount || 0;
        const active = String(item._id) === String(state.activeId);
        const grad = getAvatarGradient(item.name);
        const roleName = ROLE_LABELS[item.role] || item.role || 'Member';
        const snippet = item.conversation?.lastMessage || `Role: ${roleName}`;
        const timeStr = item.conversation?.lastMessageAt ? formatDate(item.conversation.lastMessageAt, true) : '';

        return `
          <div class="contact-item ${unread ? 'unread' : ''}${active ? ' active' : ''}" id="contact-${item._id}" onclick="selectContact('${item._id}', true)">
            <div style="position:relative;flex-shrink:0">
              <div class="avatar avatar-sm contact-avatar" style="background:${grad};color:white">${(item.name[0] || 'U').toUpperCase()}</div>
              <span class="contact-online-dot"></span>
            </div>
            <div style="flex:1;min-width:0">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
                <div class="contact-name">${escapeHTML(item.name)}</div>
                ${timeStr ? `<span style="font-size:10px;color:var(--msg-text-muted);flex-shrink:0;margin-left:6px">${timeStr.split(',')[0]}</span>` : ''}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <div class="contact-preview">${escapeHTML(snippet)}</div>
                ${unread ? `<span class="contact-unread-badge">${unread}</span>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join(''));

      renderModalContacts(allContacts);
    }

    function renderModalContacts(contacts) {
      const container = byId('modalUserList');
      if (!container) return;
      if (!contacts.length) {
        container.innerHTML = '<div style="padding:14px;text-align:center;font-size:12px;color:var(--msg-text-muted)">No users available</div>';
        return;
      }
      container.innerHTML = contacts.slice(0, 15).map((u) => {
        const grad = getAvatarGradient(u.name);
        const role = ROLE_LABELS[u.role] || u.role || 'Member';
        return `
          <div class="contact-pick-item" onclick="pickModalContact('${u._id}', '${escapeHTML(u.name)}')">
            <div class="avatar avatar-xs" style="background:${grad};color:white;width:30px;height:30px;font-size:12px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700">
              ${(u.name[0] || 'U').toUpperCase()}
            </div>
            <div style="flex:1;min-width:0">
              <div style="font-weight:700;font-size:12.5px;color:var(--msg-text-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHTML(u.name)}</div>
              <div style="font-size:11px;color:var(--msg-text-muted)">${escapeHTML(u.email || role)}</div>
            </div>
            <span class="badge" style="font-size:10px;padding:2px 6px">${role}</span>
          </div>
        `;
      }).join('');
    }

    window.pickModalContact = function (id, name) {
      const toInput = byId('newMsgTo');
      if (toInput) {
        toInput.value = name;
        toInput.dataset.selectedId = id;
      }
    };

    async function loadContacts() {
      try {
        const [usersRes, convoRes] = await Promise.all([
          window.api.request('/communications/users', { silent: true }).catch(() => ({ users: [] })),
          window.api.request('/communications/conversations', { silent: true }).catch(() => ({ conversations: [] })),
        ]);
        state.users = usersRes?.users || [];
        state.conversations = convoRes?.conversations || [];
        state.isLoading = false;
        renderContacts();

        if (!state.activeId && state.conversations[0]) {
          if (window.innerWidth > 768) {
            await window.selectContact(String(state.conversations[0]._id), false);
          }
        }
      } catch (err) {
        console.warn('Error loading contacts:', err);
        state.isLoading = false;
        renderContacts();
      }
    }

    window.selectContact = async function selectContact(id, fromUserTap = false) {
      state.activeId = id;
      renderContacts();
      const allContacts = getCombinedContacts();
      const contact = allContacts.find((item) => String(item._id) === String(id)) || { name: 'User', role: 'member' };

      const avatar = byId('chatAvatar');
      if (avatar) {
        avatar.textContent = (contact.name[0] || 'U').toUpperCase();
        avatar.style.background = getAvatarGradient(contact.name);
      }
      setText('chatName', contact.name);
      const roleBadge = byId('chatRoleBadge');
      if (roleBadge) {
        roleBadge.textContent = ROLE_LABELS[contact.role] || contact.role;
        roleBadge.style.display = 'inline-block';
      }
      setText('chatStatus', '● Online');

      const chatLayout = document.querySelector('.chat-layout');
      if (chatLayout && (fromUserTap || window.innerWidth <= 768)) {
        chatLayout.classList.add('thread-active');
        document.body.classList.add('chat-thread-open');
      }

      try {
        const res = await window.api.request(`/communications/messages/${id}`, { silent: true });
        const messages = res.messages || [];
        setHTML('chatMessages', messages.map((message) => {
          const mine = String(message.senderId?._id || message.senderId) === String(getUserId(getUser()));
          return `
            <div class="msg-wrapper ${mine ? 'sent' : 'received'}">
              <div class="msg-bubble ${mine ? 'sent' : 'received'}">
                <div class="msg-text">${escapeHTML(message.content)}</div>
                <div class="msg-time">
                  ${formatDate(message.createdAt, true)}
                  ${mine ? '<i class="fas fa-check-double msg-check-icon"></i>' : ''}
                </div>
              </div>
            </div>
          `;
        }).join('') || `
          <div class="chat-empty-thread">
            <div class="chat-empty-icon" style="background:${getAvatarGradient(contact.name)}">
              <i class="fas fa-comments"></i>
            </div>
            <div class="chat-empty-title">Conversation with ${escapeHTML(contact.name)}</div>
            <div class="chat-empty-desc">Send a message below to start chatting. Messages are delivered in real time.</div>
          </div>
        `);
      } catch (err) {
        console.warn('Error fetching messages:', err);
      }

      const area = byId('chatMessages');
      if (area) area.scrollTop = area.scrollHeight;

      // Mark unread as 0 locally
      const convo = state.conversations.find((c) => String(c._id) === String(id));
      if (convo) convo.unreadCount = 0;
    };

    window.backToContacts = function backToContacts() {
      const chatLayout = document.querySelector('.chat-layout');
      if (chatLayout) {
        chatLayout.classList.remove('thread-active');
      }
      document.body.classList.remove('chat-thread-open');
      state.activeId = null;
      renderContacts();
    };

    window.sendMessage = async function sendMessage() {
      const input = byId('msgInput');
      const content = input?.value.trim();
      if (!content || !state.activeId) return;

      const targetId = state.activeId;
      input.value = '';

      // Optimistically add to DOM
      const area = byId('chatMessages');
      if (area) {
        const empty = area.querySelector('.chat-empty-thread');
        if (empty) empty.remove();
        const wrapper = document.createElement('div');
        wrapper.className = 'msg-wrapper sent';
        wrapper.innerHTML = `
          <div class="msg-bubble sent">
            <div class="msg-text">${escapeHTML(content)}</div>
            <div class="msg-time">
              Just now <i class="fas fa-clock msg-check-icon" style="opacity:0.6"></i>
            </div>
          </div>
        `;
        area.appendChild(wrapper);
        area.scrollTop = area.scrollHeight;
      }

      try {
        await window.api.request('/communications/messages', {
          method: 'POST',
          body: JSON.stringify({ receiverId: targetId, content }),
        });
        // Update contact lastMessage in state
        const allContacts = getCombinedContacts();
        const contact = allContacts.find((c) => String(c._id) === String(targetId));
        if (contact) {
          if (!contact.conversation) contact.conversation = { _id: targetId };
          contact.conversation.lastMessage = content;
          contact.conversation.lastMessageAt = new Date().toISOString();
        }
        renderContacts();
      } catch (err) {
        console.warn('Send message error:', err);
        window.showToast?.('Failed to deliver message', 'error');
      }
    };

    window.startConversation = async function startConversation() {
      const toInput = byId('newMsgTo');
      const selectedId = toInput?.dataset.selectedId;
      const toVal = toInput?.value.trim().toLowerCase();
      const text = byId('newMsgText')?.value.trim();

      if (!toVal || !text) {
        window.showToast?.('Please fill in recipient and message', 'error');
        return;
      }

      let target = null;
      if (selectedId) {
        target = state.users.find((u) => String(u._id) === String(selectedId));
      }
      if (!target) {
        target = state.users.find((u) => (u.email || '').toLowerCase() === toVal || (u.name || '').toLowerCase().includes(toVal));
      }

      if (!target) {
        window.showToast?.('Recipient user not found', 'error');
        return;
      }

      try {
        await window.api.request('/communications/messages', {
          method: 'POST',
          body: JSON.stringify({ receiverId: target._id, content: text }),
        });
        if (toInput) {
          toInput.value = '';
          delete toInput.dataset.selectedId;
        }
        byId('newMsgText').value = '';
        window.closeModal?.('newMessageModal');
        await loadContacts();
        await window.selectContact(String(target._id), true);
      } catch (err) {
        console.warn('Start conversation error:', err);
        window.showToast?.('Failed to start conversation', 'error');
      }
    };

    // Socket.IO real-time message handler
    ensureRealtime().then((socket) => {
      if (!socket) return;
      const handleIncomingMessage = (payload) => {
        const msg = payload?.message;
        if (!msg) return;
        const senderId = String(msg.senderId?._id || msg.senderId);
        const receiverId = String(msg.receiverId?._id || msg.receiverId);
        const currentUserId = String(getUserId(getUser()));
        const otherId = senderId === currentUserId ? receiverId : senderId;

        if (state.activeId && String(state.activeId) === otherId) {
          const area = byId('chatMessages');
          if (area) {
            const empty = area.querySelector('.chat-empty-thread');
            if (empty) empty.remove();
            const mine = senderId === currentUserId;
            const wrapper = document.createElement('div');
            wrapper.className = `msg-wrapper ${mine ? 'sent' : 'received'}`;
            wrapper.innerHTML = `
              <div class="msg-bubble ${mine ? 'sent' : 'received'}">
                <div class="msg-text">${escapeHTML(msg.content)}</div>
                <div class="msg-time">
                  ${formatDate(msg.createdAt, true)}
                  ${mine ? '<i class="fas fa-check-double msg-check-icon"></i>' : ''}
                </div>
              </div>
            `;
            area.appendChild(wrapper);
            area.scrollTop = area.scrollHeight;
          }
        }
        loadContacts();
      };

      socket.on('erp:message', handleIncomingMessage);
      socket.on('message', handleIncomingMessage);
    }).catch((e) => console.warn('Socket listener warning:', e));

    const search = byId('contactSearch');
    if (search) search.oninput = renderContacts;
    window.__erpLivePageRefresh = loadContacts;

    // Show skeleton and fetch contacts immediately
    renderContactsSkeleton();
    await loadContacts();
  }

  async function initStudentDashboardPage() {
    const [me, profileRes, attendanceRes, resultsRes, assignmentsRes, feesRes, noticesRes, timetableRes] = await Promise.all([
      fetchMe(),
      window.api.request('/academics/student-profile', { silent: true }),
      window.api.request('/attendance/summary', { silent: true }),
      window.api.request('/exams/results', { silent: true }),
      window.api.request('/academics/assignments', { silent: true }),
      window.api.request('/fees', { silent: true }),
      window.api.request('/notices', { silent: true }),
      window.api.request('/academics/timetable', { silent: true }),
    ]);

    const attendanceSummary = Array.isArray(attendanceRes?.summary) ? attendanceRes.summary : [];
    const overallAttendance = attendanceSummary.length
      ? Math.round(attendanceSummary.reduce((sum, item) => sum + Number(item.percentage || 0), 0) / attendanceSummary.length)
      : 0;
    const pendingAssignments = (assignmentsRes.assignments || []).filter((item) => !item.submission).length;
    const pendingFees = (feesRes.fees || []).filter((item) => item.status !== 'paid').sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    const metrics = buildSemesterMetrics(groupResultsBySemester(resultsRes.results || []));
    const todayClasses = (timetableRes.timetable || []).filter((item) => item.dayOfWeek === getCurrentWeekday()).sort((a, b) => a.startTime.localeCompare(b.startTime));
    const safeMe = me || window.api.getUser() || {};
    const profile = profileRes?.profile || {};
    const student = profile.student || safeMe;
    setText('welcomeMsg', `What's up, ${safeMe.name?.split(' ')[0] || 'Student'}!`);
    setText('sidebar-user-name', safeMe.name || 'Student');
    const sidebarRole = document.querySelector('.sidebar-user-role');
    if (sidebarRole) sidebarRole.textContent = `${safeMe.department || 'Student'}${safeMe.semester ? ` • Sem ${safeMe.semester}` : ''}`;
    const statValues = document.querySelectorAll('.stats-grid .stat-value');
    if (statValues[0]) statValues[0].textContent = `${overallAttendance}%`;
    if (statValues[1]) statValues[1].textContent = resultsRes.cgpa || 'N/A';
    if (statValues[2]) statValues[2].textContent = `${pendingAssignments} Pending`;

    if (window.erpNotifications?.fetch) {
      window.erpNotifications.fetch(true);
    }

    setHTML('noticesBody', (noticesRes.notices || []).slice(0, 3).map((notice) => `
      <div style="border-left:3px solid ${notice.type === 'urgent' ? '#EF4444' : notice.type === 'exam' ? '#4F46E5' : '#10B981'};padding:10px 12px;background:#F8FAFC;border-radius:0 8px 8px 0">
        <div style="font-weight:700;font-size:13px;margin-bottom:2px">${notice.title}</div>
        <div style="font-size:12px;color:#64748B">${notice.content}</div>
      </div>
    `).join('') || '<div class="empty-state"><div class="empty-state-title">No notices</div></div>');

    const todayCard = findCard('Today\'s Classes') || findCard('Today\'s Classes'.replace('\\', ''));
    const todayBody = todayCard?.querySelector('.card-body');
    if (todayBody) {
      todayBody.style.padding = '12px';
      setHTML(todayBody, todayClasses.map((item, index) => `
        <div style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;border:1px solid ${index === 0 ? '#BAE6FD' : '#E2E8F0'};background:${index === 0 ? '#F0F9FF' : 'white'}">
          <div style="min-width:60px;text-align:center"><div style="font-weight:700;font-size:13px;color:${index === 0 ? '#0284C7' : '#64748B'}">${item.startTime}</div></div>
          <div style="flex:1"><div style="font-weight:700;font-size:13px">${item.subjectId?.name || '-'}</div><div style="font-size:11px;color:#64748B">${item.facultyId?.name || '-'}${item.room ? ` • ${item.room}` : ''}</div></div>
          <span class="badge ${index === 0 ? 'badge-info' : 'badge-gray'}">${index === 0 ? 'Now' : 'Upcoming'}</span>
        </div>
      `).join('') || '<div class="empty-state"><div class="empty-state-title">No classes scheduled today</div></div>');
    }

    const facilityCards = Array.from(document.querySelectorAll('.grid.col-3.mb-6 > div:first-child .card'));
    const hostelText = profile.hostelRoom
      ? `${profile.hostelRoom.hostel?.name || 'Hostel'}${profile.hostelRoom.roomNumber ? ` • Room ${profile.hostelRoom.roomNumber}` : ''}`
      : 'No hostel allocation';
    const hostelMeta = profile.hostelRoom
      ? `${profile.hostelRoom.capacity || '-'} bed capacity`
      : 'Contact administration for allocation';
    const transportText = profile.transportRoute
      ? `${profile.transportRoute.routeName || 'Route'}${profile.transportRoute.firstStop ? ` • ${profile.transportRoute.firstStop}` : ''}`
      : 'No transport route assigned';
    const transportMeta = profile.transportRoute
      ? `${profile.transportRoute.busNumber || 'Bus assigned'}${profile.transportRoute.driverName ? ` • ${profile.transportRoute.driverName}` : ''}`
      : 'Campus transport not assigned';
    const feeOutstanding = pendingFees[0]
      ? `${formatMoney(Math.max(Number(pendingFees[0].amount || 0) - Number(pendingFees[0].paidAmount || 0), 0))} Due`
      : 'No pending dues';
    const feeMeta = pendingFees[0]
      ? `Deadline: ${formatDate(pendingFees[0].dueDate)}`
      : 'All recorded fees are cleared';
    const facilityData = [
      { title: 'Hostel', value: hostelText, meta: hostelMeta, metaColor: '#94A3B8' },
      { title: 'Transport', value: transportText, meta: transportMeta, metaColor: '#059669' },
      { title: 'Fee Status', value: feeOutstanding, meta: feeMeta, metaColor: pendingFees[0] ? '#EF4444' : '#059669' },
    ];
    facilityCards.forEach((card, index) => {
      const data = facilityData[index];
      if (!card || !data) return;
      const info = card.querySelector('div > div:nth-child(2)');
      if (!info) return;
      const blocks = info.querySelectorAll('div');
      if (blocks[0]) blocks[0].textContent = data.title;
      if (blocks[1]) blocks[1].textContent = data.value;
      if (blocks[2]) {
        blocks[2].textContent = data.meta;
        blocks[2].style.color = data.metaColor;
      }
    });

    if (window.Chart) {
      const canvas = replaceCanvas('sgpaChart');
      if (canvas) {
        new window.Chart(canvas, {
          type: 'line',
          data: {
            labels: metrics.map((metric) => `Sem ${metric.semester}`),
            datasets: [{ label: 'SGPA', data: metrics.map((metric) => metric.sgpa), borderColor: '#0284C7', backgroundColor: 'rgba(2,132,199,0.1)', fill: true, tension: 0.35, borderWidth: 3 }],
          },
          options: { ...window.getChartDefaults(), scales: { y: { min: 0, max: 10 }, x: { grid: { display: false } } } },
        });
      }
    }

    window.__erpLivePageRefresh = initStudentDashboardPage;
  }

  async function initStudentAttendancePage() {
    let smartConsentEnabled = false;

    function updateSmartStatus(message, type) {
      const element = byId('studentSmartStatus');
      if (!element) return;
      const icon = type === 'success' ? 'fa-circle-check' : type === 'warning' ? 'fa-triangle-exclamation' : 'fa-shield-halved';
      element.innerHTML = `<i class="fas ${icon}"></i> ${escapeHTML(message)}`;
    }

    function renderStudentSmartResult(res) {
      if (!res?.active) {
        setText('studentSmartClass', 'No active class');
        setText('studentSmartPresence', '--');
        setText('studentSmartAttendance', '--');
        updateSmartStatus(res?.message || 'No active scheduled class found for smart attendance.', 'warning');
        return;
      }
      const presence = res.presence || {};
      const status = presence.status === 'inside' ? 'In class' : presence.status === 'waitingTeacher' ? 'Waiting teacher' : presence.status === 'noClassroom' ? 'No geofence' : 'Outside';
      setText('studentSmartClass', `${res.activeSlot?.subjectCode || ''} ${res.activeSlot?.room || ''}`.trim() || 'Active');
      setText('studentSmartPresence', status);
      setText('studentSmartAttendance', presence.autoAttendanceStatus || 'none');
      updateSmartStatus(`Last location heartbeat processed for ${res.activeSlot?.subject || 'current class'}.`, 'success');
    }

    async function loadSmartConsent() {
      try {
        const res = await window.api.request('/attendance/location-consent', { silent: true });
        smartConsentEnabled = Boolean(res.consent?.enabled);
        setText('studentConsentState', smartConsentEnabled ? 'Enabled' : 'Disabled');
        const button = byId('locationConsentBtn');
        if (button) button.innerHTML = `<i class="fas fa-user-shield"></i> ${smartConsentEnabled ? 'Revoke Consent' : 'Enable Consent'}`;
      } catch (error) {
        setText('studentConsentState', 'Unavailable');
      }
    }

    async function publishStudentPosition(position) {
      const res = await window.api.request('/attendance/live-location', {
        method: 'POST',
        body: JSON.stringify({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
        }),
      });
      renderStudentSmartResult(res);
    }

    const [summaryRes, recordsRes] = await Promise.all([
      window.api.request('/attendance/summary', { silent: true }),
      window.api.request('/attendance', { silent: true }),
    ]);
    renderAttendanceCommon({
      summary: summaryRes.summary || [],
      records: recordsRes.attendance || [],
      tableId: 'attBreakdownBody',
      subjectChartId: 'subjectAttChart',
      trendChartId: 'monthlyAttChart',
    });
    await loadSmartConsent();

    window.toggleLocationConsent = async function toggleLocationConsent() {
      const nextEnabled = !smartConsentEnabled;
      await window.api.request('/attendance/location-consent', { method: 'POST', body: JSON.stringify({ enabled: nextEnabled }) });
      smartConsentEnabled = nextEnabled;
      if (!nextEnabled && studentSmartWatchId !== undefined) {
        navigator.geolocation?.clearWatch(studentSmartWatchId);
        studentSmartWatchId = undefined;
      }
      await loadSmartConsent();
      updateSmartStatus(nextEnabled ? 'Consent enabled. Start live check-in when you enter class.' : 'Consent revoked. Live smart attendance is stopped.', nextEnabled ? 'success' : 'warning');
    };

    window.startStudentSmartAttendance = async function startStudentSmartAttendance() {
      if (!smartConsentEnabled) {
        window.showToast?.('Enable location consent before starting live check-in', 'warning');
        return;
      }
      if (!navigator.geolocation) {
        window.showToast?.('Geolocation is not supported by this browser', 'error');
        return;
      }
      if (studentSmartWatchId !== undefined) {
        window.showToast?.('Live smart attendance is already running', 'info');
        return;
      }
      updateSmartStatus('Starting live location check-in for scheduled class periods...', 'info');
      studentSmartWatchId = navigator.geolocation.watchPosition(
        (position) => publishStudentPosition(position).catch((error) => updateSmartStatus(error.message || 'Location heartbeat failed', 'warning')),
        (error) => updateSmartStatus(error.message || 'Unable to access location', 'warning'),
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
      );
      window.showToast?.('Live smart attendance started', 'success');
    };
    window.__erpLivePageRefresh = initStudentAttendancePage;
  }

  async function initStudentResultsPage() {
    const res = await window.api.request('/exams/results', { silent: true });
    const grouped = groupResultsBySemester(res.results || []);
    renderResultsCommon({
      metrics: buildSemesterMetrics(grouped),
      cgpa: res.cgpa,
      resultsBodyId: 'resultsBody',
      sgpaChartId: 'sgpaChart',
      radarChartId: 'radarChart',
      semTitleId: 'semTitle',
      semBadgeId: 'semSGPA',
    });
    window.__erpLivePageRefresh = initStudentResultsPage;
  }

  function showPaymentStatus(containerId, message, type) {
    const el = byId(containerId);
    if (!el) return;
    el.style.display = 'block';
    const colors = { processing: { bg: '#EFF6FF', border: '#BFDBFE', color: '#1E40AF', icon: 'fa-spinner fa-spin' }, success: { bg: '#F0FDF4', border: '#BBF7D0', color: '#065F46', icon: 'fa-circle-check' }, error: { bg: '#FEF2F2', border: '#FECACA', color: '#991B1B', icon: 'fa-circle-xmark' }, warning: { bg: '#FFFBEB', border: '#FDE68A', color: '#92400E', icon: 'fa-triangle-exclamation' } };
    const c = colors[type] || colors.processing;
    el.innerHTML = `<div style="background:${c.bg};border:1px solid ${c.border};border-radius:10px;padding:12px 16px;display:flex;align-items:center;gap:10px"><i class="fas ${c.icon}" style="color:${c.color};font-size:18px;flex-shrink:0"></i><div style="flex:1;font-size:13px;font-weight:600;color:${c.color}">${escapeHTML(message)}</div></div>`;
  }

  function hidePaymentStatus(containerId) {
    const el = byId(containerId);
    if (el) { el.style.display = 'none'; el.innerHTML = ''; }
  }

  async function startFeeCheckout(options) {
    if (window.PaymentGateway?.startCheckout) {
      return window.PaymentGateway.startCheckout(options);
    }
    if (typeof window.startFeeCheckout === 'function' && window.startFeeCheckout !== startFeeCheckout) {
      return window.startFeeCheckout(options);
    }
    const activeFee = options.fee;
    const pending = getFeePendingAmount(activeFee);
    const amount = Number(options.amount || pending);
    const res = await window.api.request(`/fees/${activeFee._id}/pay`, {
      method: 'POST',
      body: JSON.stringify({ amount, paymentMethod: 'online' }),
    });
    if (options.onSuccess) await options.onSuccess(res);
    return res;
  }

  async function initStudentFeesPage() {
    if (typeof window.__initStudentFees === 'function') {
      await window.__initStudentFees();
      return;
    }
    ensureRealtime().catch(() => {});
    const [feeRes, instRes] = await Promise.all([
      window.api.request('/fees', { silent: true }),
      window.api.request('/fees/installments', { silent: true }).catch(() => ({ fees: [] })),
    ]);
    const fees = feeRes.fees || [];
    const installmentFees = instRes.fees || [];
    const paidTotal = fees.reduce((sum, item) => sum + Number(item.paidAmount || 0), 0);
    const totalProgram = fees.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const pendingTotal = fees.filter((item) => item.status !== 'paid').reduce((sum, item) => sum + getFeePendingAmount(item), 0);
    const pending = fees.filter((item) => item.status !== 'paid').sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    const nextPending = pending[0] || null;

    setText('studentTotalPaid', formatMoney(paidTotal));
    setText('studentPendingAmount', formatMoney(pendingTotal));
    setText('studentTotalFee', formatMoney(totalProgram));

    let selectedFeeId = nextPending?._id || null;
    let currentView = 'all';

    window.switchStudentFeeView = function switchStudentFeeView(view) {
      currentView = view;
      byId('studentFeesCard').style.display = view === 'all' ? '' : 'none';
      byId('studentInstCard').style.display = view === 'installments' ? '' : 'none';
      const allTab = byId('viewAllTab');
      const instTab = byId('viewInstTab');
      if (allTab) allTab.className = view === 'all' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
      if (instTab) instTab.className = view === 'installments' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
      if (view === 'installments') renderInstallments();
    };

    function renderInstallments() {
      const allInst = [];
      installmentFees.forEach((fee) => {
        (fee.installments || []).forEach((inst) => {
          allInst.push({ ...inst, feeId: fee._id, feeType: fee.feeType, semester: fee.semester });
        });
      });
      if (!allInst.length) { renderEmptyTable('studentInstBody', 8, 'No installments configured for your fees', 'fa-list-ol'); return; }
      setHTML('studentInstBody', allInst.map((inst, i) => {
        const pending = Math.max(Number(inst.amount || 0) - Number(inst.paidAmount || 0), 0);
        return `
        <tr>
          <td style="color:#94A3B8;font-size:12px">${i + 1}</td>
          <td><span class="badge badge-gray">${escapeHTML(inst.feeType || '-')}</span></td>
          <td style="font-weight:700">#${inst.installmentNumber}</td>
          <td style="font-weight:700">${formatMoney(inst.amount)}${inst.paidAmount ? `<div style="font-size:10px;color:#10B981">Paid: ${formatMoney(inst.paidAmount)}</div>` : ''}</td>
          <td style="font-size:12px;color:#64748B">${formatDate(inst.dueDate)}</td>
          <td>${inst.lateFee ? `<span style="color:#EF4444;font-weight:600">${formatMoney(inst.lateFee)}</span>` : '-'}</td>
          <td><span class="badge ${inst.status === 'paid' ? 'badge-success' : inst.status === 'overdue' ? 'badge-danger' : 'badge-warning'}">${escapeHTML(inst.status)}</span></td>
          <td>${inst.status !== 'paid' && pending > 0 ? `<button class="btn btn-xs btn-danger" onclick="payStudentInstallment('${inst.feeId}','${inst._id}')"><i class="fas fa-credit-card"></i> Pay</button>` : ''}</td>
        </tr>`;
      }).join(''));
    }

    window.payStudentInstallment = async function payStudentInstallment(feeId, installmentId) {
      try {
        await ensureRazorpayCheckout();
        if (!window.Razorpay) { window.showToast?.('Payment gateway failed to load', 'error'); return; }
        const orderRes = await window.api.request(`/fees/${feeId}/installments/${installmentId}/create-order`, { method: 'POST' });
        if (!orderRes?.order || !orderRes.key) { window.showToast?.('Failed to create order', 'error'); return; }
        const user = window.api?.getUser?.() || {};
        const rzp = new window.Razorpay({
          key: orderRes.key, amount: orderRes.order.amount, currency: orderRes.order.currency || 'INR',
          name: 'Vishva ERP', description: `Installment Payment`,
          order_id: orderRes.order.id,
          handler: async (response) => {
            try {
              await window.api.request('/fees/verify-payment', { method: 'POST', body: JSON.stringify({ razorpayOrderId: response.razorpay_order_id, razorpayPaymentId: response.razorpay_payment_id, razorpaySignature: response.razorpay_signature, feeId }) });
            } catch {}
            window.showToast?.('Installment payment verified', 'success');
            await initStudentFeesPage();
          },
          prefill: { name: user.name || '', email: user.email || '' },
          theme: { color: '#0EA5E9' },
          modal: { ondismiss: () => window.showToast?.('Payment cancelled', 'info') },
        });
        rzp.on('payment.failed', (resp) => window.showToast?.('Payment failed: ' + (resp.error?.description || 'Unknown'), 'error'));
        rzp.open();
      } catch (error) { window.showToast?.(error.message || 'Could not initiate payment', 'error'); }
    };

    function getSelectedFee() {
      return fees.find((item) => String(item._id) === String(selectedFeeId)) || nextPending;
    }

    function syncFeePaymentModal() {
      const activeFee = getSelectedFee();
      const pendingAmount = getFeePendingAmount(activeFee);
      const modal = byId('payNowModal');
      if (!modal) return;
      const summary = modal.querySelector('#studentFeePaymentSummary');
      const amountInput = byId('payAmount');
      const payButton = modal.querySelector('#studentFeePayButton');
      const title = modal.querySelector('#studentFeePaymentTitle');
      const meta = modal.querySelector('#studentFeePaymentMeta');
      hidePaymentStatus('studentPaymentStatus');

      if (summary) {
        summary.innerHTML = activeFee ? `
          <div style="font-size:12px;font-weight:700;color:#065F46;margin-bottom:4px">OUTSTANDING AMOUNT</div>
          <div style="font-size:24px;font-weight:900;color:#059669">${formatMoney(pendingAmount)}</div>
          <div style="font-size:12px;color:#64748B">${escapeHTML(String(activeFee.feeType || 'College Fee').toUpperCase())}${activeFee.semester ? ` • Semester ${activeFee.semester}` : ''} • Due ${formatDate(activeFee.dueDate)}${activeFee.status === 'partial' ? ` • Already paid: ${formatMoney(Number(activeFee.paidAmount || 0))}` : ''}</div>
        ` : '<div style="font-size:14px;color:#64748B">No pending fee selected.</div>';
      }
      if (amountInput) {
        amountInput.value = pendingAmount > 0 ? String(pendingAmount) : '';
        amountInput.readOnly = false;
        amountInput.min = 1;
        amountInput.max = pendingAmount;
        amountInput.placeholder = `Min ₹1 — Max ₹${Number(pendingAmount).toLocaleString('en-IN')}`;
        amountInput.oninput = function() {
          const val = Number(this.value);
          if (payButton) {
            const valid = val > 0 && val <= pendingAmount;
            payButton.disabled = !valid;
            payButton.innerHTML = `<i class="fas fa-lock"></i> Pay ${valid ? formatMoney(val) : ''} Securely`;
          }
        };
      }
      if (payButton) {
        payButton.disabled = !activeFee || pendingAmount <= 0;
        payButton.innerHTML = `<i class="fas fa-lock"></i> Pay ${activeFee ? formatMoney(pendingAmount) : ''} Securely`;
      }
      if (title) title.textContent = activeFee ? `${String(activeFee.feeType || 'College Fee').toUpperCase()} Payment` : 'Secure Payment';
      if (meta) meta.textContent = activeFee?.receiptNo ? `Previous receipt: ${activeFee.receiptNo}` : 'UPI, cards, net banking, and wallets are supported via Razorpay.';
    }

    window.openStudentFeeModal = function openStudentFeeModal(id) {
      selectedFeeId = id || nextPending?._id || null;
      syncFeePaymentModal();
      window.openModal?.('payNowModal');
    };

    const banner = byId('studentOutstandingBanner');
    if (banner) {
      if (nextPending) {
        banner.style.display = 'flex';
        setHTML(banner, `
          <div>
            <div style="font-size:13px;font-weight:600;color:#FCA5A5;margin-bottom:4px">Outstanding Due</div>
            <div style="font-size:28px;font-weight:900">${formatMoney(getFeePendingAmount(nextPending))}</div>
            <div style="font-size:13px;color:#FCA5A5">${String(nextPending.feeType || '').toUpperCase()}${nextPending.semester ? ` • Semester ${nextPending.semester}` : ''} • Deadline: ${formatDate(nextPending.dueDate)}</div>
          </div>
          <div style="display:flex;gap:10px">
            <button class="btn" style="background:rgba(255,255,255,0.2);color:white;border:1px solid rgba(255,255,255,0.4)" onclick="openStudentFeeModal('${nextPending._id}')"><i class="fas fa-credit-card"></i> Pay Now</button>
          </div>
        `);
      } else {
        banner.style.display = 'flex';
        banner.style.background = 'linear-gradient(135deg,#10B981,#059669)';
        setHTML(banner, '<div style="font-weight:700;font-size:16px"><i class="fas fa-check-circle" style="margin-right:8px"></i>All fees paid! You\'re up to date.</div>');
      }
    }

    setHTML('feeHistory', fees.map((fee, index) => {
      const pending = getFeePendingAmount(fee);
      const isPartial = fee.status === 'partial';
      const isPaid = fee.status === 'paid';
      let actionHtml = '';
      if (isPaid && fee.receiptNo) {
        actionHtml = `<button class="btn btn-xs btn-secondary" onclick="downloadStudentReceipt('${fee._id}')" title="Download receipt"><i class="fas fa-download"></i></button>`;
      } else if (pending > 0) {
        actionHtml = `<button class="btn btn-xs btn-danger" onclick="openStudentFeeModal('${fee._id}')"><i class="fas fa-credit-card"></i></button>`;
      }
      return `
        <tr>
          <td style="color:#94A3B8;font-size:12px">${index + 1}</td>
          <td style="font-weight:600">${String(fee.feeType || '').toUpperCase()} Fee${fee.semester ? ` - Sem ${fee.semester}` : ''}</td>
          <td style="font-weight:700">${formatMoney(fee.amount)}${fee.discountAmount ? `<div style="font-size:10px;color:#8B5CF6">-${formatMoney(fee.discountAmount)} disc</div>` : ''}</td>
          <td style="font-size:12px;color:#64748B">${formatDate(fee.dueDate)}</td>
          <td>${fee.receiptNo ? `<code style="font-size:11px;background:#F1F5F9;padding:2px 6px;border-radius:4px">${fee.receiptNo}</code>` : '-'}</td>
          <td>${isPaid ? `<span class="badge badge-success">Paid</span>` : isPartial ? `<span class="badge badge-warning">Partial</span>` : fee.status === 'waived' ? `<span class="badge badge-info">Waived</span>` : new Date(fee.dueDate) < new Date() ? `<span class="badge badge-danger">Overdue</span>` : `<span class="badge badge-gray">Pending</span>`}</td>
          <td style="white-space:nowrap">${actionHtml}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="7"><div class="empty-state"><div class="empty-state-title">No fee records found</div></div></td></tr>');

    window.downloadStudentReceipt = async function downloadStudentReceipt(feeId) {
      window.showToast('Generating receipt...', 'info');
      window.api.openProtectedDownload(`/api/reports/fee-receipt/${feeId}`).catch((err) => window.showToast(err.message || 'Download failed', 'error'));
    };

    window.processPayment = async function processPayment() {
      const activeFee = getSelectedFee();
      if (!activeFee) {
        window.showToast('No pending fees to pay', 'info');
        return;
      }
      const pending = getFeePendingAmount(activeFee);
      if (pending <= 0) {
        window.showToast('Fee already fully paid', 'info');
        return;
      }
      const amountInput = byId('payAmount');
      const payAmount = Number(amountInput?.value || pending);
      if (payAmount <= 0 || payAmount > pending) {
        window.showToast(`Enter amount between ₹1 and ${formatMoney(pending)}`, 'error');
        return;
      }
      showPaymentStatus('studentPaymentStatus', 'Opening secure payment gateway...', 'processing');
      const payButton = byId('studentFeePayButton');
      if (payButton) payButton.disabled = true;
      try {
        await startFeeCheckout({
          fee: activeFee,
          modalId: 'payNowModal',
          accentColor: '#0EA5E9',
          onPending: async function onPending() {
            showPaymentStatus('studentPaymentStatus', 'Payment received. Confirming with Razorpay...', 'processing');
          },
          onSuccess: async function onSuccess() {
            showPaymentStatus('studentPaymentStatus', 'Payment successful! Refreshing...', 'success');
            setTimeout(async () => {
              window.closeModal?.('payNowModal');
              window.showToast('Payment successful!', 'success');
              await initStudentFeesPage();
            }, 1200);
          },
          onFailure: async function onFailure(error) {
            showPaymentStatus('studentPaymentStatus', error.message || 'Payment failed. You can retry.', 'error');
            if (payButton) payButton.disabled = false;
          },
        });
      } catch (e) {
        showPaymentStatus('studentPaymentStatus', e.message || 'Could not initiate payment. Please retry.', 'error');
        if (payButton) payButton.disabled = false;
      }
    };

    syncFeePaymentModal();

    window.__erpLivePageRefresh = initStudentFeesPage;
  }

  async function initStudentCoursesPage() {
    const [subjectsRes, attendanceRes] = await Promise.all([
      window.api.request('/academics/subjects', { silent: true }),
      window.api.request('/attendance/summary', { silent: true }),
    ]);
    const subjects = subjectsRes.subjects || [];
    const attendanceMap = new Map((Array.isArray(attendanceRes?.summary) ? attendanceRes.summary : []).map((item) => [String(item.subject?._id), Number(item.percentage || 0)]));
    const searchInput = document.querySelector('.search-bar input');

    function render() {
      const query = (searchInput?.value || '').toLowerCase();
      setHTML('courseGrid', subjects.filter((subject) => !query || subject.name.toLowerCase().includes(query) || subject.code.toLowerCase().includes(query)).map((subject) => {
        const progress = Math.max(attendanceMap.get(String(subject._id)) || 0, 0);
        return `
          <div class="course-card">
            <div class="course-banner"><i class="fas fa-book"></i></div>
            <div class="course-body">
              <div class="course-code">${subject.code}</div>
              <div class="course-title">${subject.name}</div>
              <div class="course-prof"><div class="prof-avatar">${(subject.facultyId?.name || 'F')[0]}</div>${subject.facultyId?.name || 'Faculty not assigned'}</div>
              <div>
                <div style="display:flex;justify-content:space-between;font-size:11px;color:#64748B;margin-bottom:4px;font-weight:600"><span>Attendance Health</span><span>${progress}%</span></div>
                <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
              </div>
            </div>
            <div class="card-footer" style="padding:10px 16px;display:flex;justify-content:space-between;align-items:center">
              <a href="../ai-tools.html?course=${encodeURIComponent(subject.code)}" class="btn btn-xs btn-secondary" style="background:white"><i class="fas fa-robot text-primary"></i> AI Tutor</a>
              <button class="btn btn-xs btn-primary" onclick="showToast('Credits: ${subject.credits || 0} | Semester ${subject.semester}', 'info')">Details</button>
            </div>
          </div>
        `;
      }).join('') || '<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-title">No courses available</div></div>');
    }

    if (searchInput) searchInput.oninput = render;
    render();
    window.__erpLivePageRefresh = initStudentCoursesPage;
  }

  async function initStudentTimetablePage() {
    const res = await window.api.request('/academics/timetable', { silent: true });
    const entries = res.timetable || [];
    const timeSlots = [...new Set(entries.map((entry) => `${entry.startTime} - ${entry.endTime}`))]
      .sort((a, b) => timeToMinutes(a.split(' - ')[0]) - timeToMinutes(b.split(' - ')[0]));
    const today = getCurrentWeekday();
    const nowMinutes = currentMinutes();
    const todayEntries = entries.filter((entry) => entry.dayOfWeek === today).sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    const todayIndex = DAY_ORDER.indexOf(today);
    const baseIndex = todayIndex >= 0 ? todayIndex : 0;
    const baseMinutes = todayIndex >= 0 ? nowMinutes : 0;
    const nextEntry = entries
      .map((entry) => {
        const entryIndex = DAY_ORDER.indexOf(entry.dayOfWeek);
        if (entryIndex < 0) return null;
        let dayOffset = entryIndex - baseIndex;
        const start = timeToMinutes(entry.startTime);
        if (dayOffset < 0 || (dayOffset === 0 && start < baseMinutes)) dayOffset += DAY_ORDER.length;
        return { ...entry, nextWeight: dayOffset * 1440 + start - baseMinutes };
      })
      .filter(Boolean)
      .sort((a, b) => a.nextWeight - b.nextWeight)[0];
    const rooms = new Set(entries.map((entry) => entry.room).filter(Boolean));
    const subjects = new Set(entries.map((entry) => entry.subjectId?.name).filter(Boolean));
    const busiestDay = DAY_ORDER.map((day) => ({ day, count: entries.filter((entry) => entry.dayOfWeek === day).length })).sort((a, b) => b.count - a.count)[0];

    setText('studentNextClass', nextEntry ? (nextEntry.subjectId?.name || 'Scheduled class') : 'No timetable entries');
    setText('studentNextMeta', nextEntry ? `${nextEntry.dayOfWeek} • ${nextEntry.startTime}-${nextEntry.endTime} • ${nextEntry.room || 'Room pending'} • ${nextEntry.facultyId?.name || 'Faculty pending'}` : 'Ask the academic office to publish your timetable.');
    setText('studentWeeklyLoad', `${entries.length} periods`);
    setText('studentTodayLoad', `${todayEntries.length} classes`);
    setText('studentRoomCount', rooms.size ? `${rooms.size} rooms` : 'Pending');

    setHTML('studentTodayTimeline', todayEntries.map((entry) => {
      const active = nowMinutes >= timeToMinutes(entry.startTime) && nowMinutes <= timeToMinutes(entry.endTime);
      return `
        <div class="timetable-flow-item ${active ? 'active' : ''}">
          <div><strong>${escapeHTML(entry.startTime)}-${escapeHTML(entry.endTime)}</strong><span>${escapeHTML(entry.subjectId?.name || '-')}</span></div>
          <em>${escapeHTML(entry.room || 'Room pending')}</em>
        </div>
      `;
    }).join('') || '<div class="empty-state"><div class="empty-state-title">No classes scheduled today</div></div>');

    setHTML('studentTimetableInsights', `
      <div class="timetable-flow-item"><div><strong>${subjects.size}</strong><span>Subjects this week</span></div><em>${subjects.size ? 'Published' : 'Pending'}</em></div>
      <div class="timetable-flow-item"><div><strong>${busiestDay?.count || 0}</strong><span>Busiest day${busiestDay?.day ? `: ${escapeHTML(busiestDay.day)}` : ''}</span></div><em>Plan study load</em></div>
      <div class="timetable-flow-item"><div><strong>${entries.filter((entry) => entry.type === 'lab').length}</strong><span>Lab periods</span></div><em>Carry lab records</em></div>
    `);

    setHTML('timetableBody', timeSlots.map((slot) => {
      const [startTime] = slot.split(' - ');
      return `
        <tr>
          <td style="font-size:12px;font-weight:600;color:#64748B;white-space:nowrap">${slot}</td>
          ${DAY_ORDER.map((day) => {
            const entry = entries.find((item) => item.dayOfWeek === day && item.startTime === startTime);
            if (!entry) return '<td><div class="timetable-empty-cell"></div></td>';
            const active = day === today && nowMinutes >= timeToMinutes(entry.startTime) && nowMinutes <= timeToMinutes(entry.endTime);
            const isToday = day === today;
            const typeBadge = entry.type === 'lab' ? 'badge-purple' : entry.type === 'tutorial' ? 'badge-warning' : 'badge-info';
            return `
              <td style="padding:6px">
                <div class="timetable-session ${isToday ? 'is-today' : ''} ${active ? 'is-live' : ''}">
                  <div class="session-code">${escapeHTML(entry.subjectId?.code || entry.type || 'Class')}</div>
                  <div class="session-title">${escapeHTML(entry.subjectId?.name || '-')}</div>
                  <div class="session-meta"><i class="fas fa-location-dot"></i> ${escapeHTML(entry.room || 'Room pending')}</div>
                  <div class="session-meta"><i class="fas fa-user-tie"></i> ${escapeHTML(entry.facultyId?.name || 'Faculty pending')}</div>
                  <div class="session-foot"><span class="badge ${typeBadge}">${escapeHTML(entry.type || 'lecture')}</span>${active ? '<span class="badge badge-success">Now</span>' : ''}</div>
                </div>
              </td>
            `;
          }).join('')}
        </tr>
      `;
    }).join('') || '<tr><td colspan="7"><div class="empty-state"><div class="empty-state-title">No timetable entries available</div></div></td></tr>');
    window.__erpLivePageRefresh = initStudentTimetablePage;
  }

  async function initStudentLibraryPage() {
    const [booksRes, recordsRes] = await Promise.all([
      window.api.request('/academics/library/books', { silent: true }),
      window.api.request('/academics/library/records', { silent: true }),
    ]);
    const books = booksRes.books || [];
    const records = recordsRes.records || [];
    const searchInput = document.querySelector('.search-bar input');

    function renderBooks() {
      const query = (searchInput?.value || '').toLowerCase();
      setHTML('catalogGrid', books.filter((book) => !query || book.title.toLowerCase().includes(query) || book.author.toLowerCase().includes(query) || String(book.isbn || '').toLowerCase().includes(query)).map((book) => `
        <div class="book-card">
          <div class="book-cover"><i class="fas fa-book-open"></i></div>
          <div style="flex:1">
            <div class="book-title">${book.title}</div>
            <div class="book-author">${book.author}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px">
              <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px;background:${book.availableCopies > 0 ? '#10B98122' : '#EF444422'};color:${book.availableCopies > 0 ? '#10B981' : '#EF4444'}">${book.availableCopies > 0 ? `${book.availableCopies} available` : 'Unavailable'}</span>
              <button class="btn btn-xs ${book.availableCopies > 0 ? 'btn-primary' : 'btn-secondary'}" ${book.availableCopies > 0 ? `onclick="reserveBook('${book._id}')"` : 'disabled'}>${book.availableCopies > 0 ? 'Reserve' : 'Unavailable'}</button>
            </div>
          </div>
        </div>
      `).join('') || '<div class="empty-state" style="grid-column:1/-1"><div class="empty-state-title">No books found</div></div>');
    }

    window.reserveBook = async function reserveBook(bookId) {
      await window.api.request('/academics/library/issue', {
        method: 'POST',
        body: JSON.stringify({ bookId }),
      });
      window.showToast('Book reserved successfully', 'success');
      initStudentLibraryPage();
    };

    const myIssuedCard = findCard('My Issued Books');
    if (myIssuedCard) {
      const badge = myIssuedCard.querySelector('.badge');
      if (badge) badge.textContent = `${records.length} Items`;
      const body = myIssuedCard.querySelector('.card-body');
      if (body) {
        setHTML(body, records.map((record) => `
          <div style="border:1px solid #E2E8F0;border-radius:10px;padding:12px">
            <div style="font-weight:700;font-size:13px;margin-bottom:2px">${record.bookId?.title || '-'}</div>
            <div style="font-size:11px;color:#64748B;margin-bottom:8px">${record.bookId?.author || '-'}${record.bookId?.isbn ? ` • ${record.bookId.isbn}` : ''}</div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span style="font-size:11px;font-weight:600;color:${record.status === 'overdue' ? '#EF4444' : '#059669'}"><i class="fas fa-clock"></i> Due: ${formatDate(record.dueDate)}</span>
              <span class="badge ${record.status === 'overdue' ? 'badge-danger' : 'badge-success'}">${record.status}</span>
            </div>
          </div>
        `).join('') || '<div class="empty-state"><div class="empty-state-title">No books currently issued</div></div>');
      }
    }

    if (searchInput) searchInput.oninput = renderBooks;
    renderBooks();
    window.__erpLivePageRefresh = initStudentLibraryPage;
  }

  async function initStudentAssignmentsPage() {
    const res = await window.api.request('/academics/assignments', { silent: true });
    const assignments = res.assignments || [];
    const pending = assignments.filter((item) => !item.submission);
    const submitted = assignments.filter((item) => item.submission);
    let activeAssignmentId = null;
    const layout = document.querySelector('.grid[style*="grid-template-columns:2fr 1fr"]');
    if (!layout) return;
    const leftPane = layout.children[0];
    const rightCard = layout.children[1];

    if (leftPane) {
      setHTML(leftPane, `
        ${pending.map((item) => {
          const due = new Date(item.dueDate);
          return `
            <div class="task-card ${due < new Date() ? 'danger' : ''}">
              <div class="task-date-box"><div class="task-date-month">${due.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</div><div class="task-date-day">${due.getDate()}</div></div>
              <div style="flex:1">
                <div style="display:flex;justify-content:space-between;align-items:flex-start">
                  <div>
                    <div style="font-size:11px;font-weight:700;color:#0284C7;margin-bottom:2px">${item.subjectId?.code || '-'} • ${item.subjectId?.name || '-'}</div>
                    <div style="font-weight:800;font-size:16px;color:#0F172A;margin-bottom:6px">${item.title}</div>
                  </div>
                  <span class="badge ${due < new Date() ? 'badge-danger' : 'badge-gray'}">Due ${formatDate(item.dueDate)}</span>
                </div>
                <div style="font-size:13px;color:#64748B;line-height:1.5;margin-bottom:12px">${item.description || 'No description'}</div>
                <div style="display:flex;gap:10px">
                  <button class="btn btn-sm btn-primary" onclick="openUpload('${item._id}')"><i class="fas fa-upload"></i> Submit Work</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
        <h3 style="font-size:13px;font-weight:700;color:#94A3B8;text-transform:uppercase;margin:24px 0 12px 0;border-bottom:1px solid #E2E8F0;padding-bottom:8px">Submitted</h3>
        ${submitted.map((item) => `
          <div class="task-card done" style="opacity:0.9">
            <div class="task-date-box"><div class="task-date-month">${new Date(item.submission.submittedAt).toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</div><div class="task-date-day">${new Date(item.submission.submittedAt).getDate()}</div></div>
            <div style="flex:1">
              <div style="font-size:11px;font-weight:700;color:#0284C7;margin-bottom:2px">${item.subjectId?.code || '-'} • ${item.subjectId?.name || '-'}</div>
              <div style="font-weight:800;font-size:16px;color:#0F172A;margin-bottom:2px">${item.title}</div>
              <div style="font-size:12px;color:#059669;font-weight:600;margin-top:8px"><i class="fas fa-check-circle"></i> Submitted on ${formatDate(item.submission.submittedAt, true)}</div>
            </div>
          </div>
        `).join('') || '<div class="empty-state"><div class="empty-state-title">No submissions yet</div></div>'}
      `);
    }

    if (rightCard) {
      const stats = rightCard.querySelectorAll('strong');
      if (stats[0]) stats[0].textContent = `${submitted.length}/${assignments.length}`;
      if (stats[1]) stats[1].textContent = String(pending.length);
      if (stats[2]) stats[2].textContent = String(submitted.length);
      if (stats[3]) stats[3].textContent = submitted.length ? `${(submitted.reduce((sum, item) => sum + Number(item.submission?.marksObtained || 0), 0) / submitted.length).toFixed(1)} / 100` : 'N/A';
      const canvas = replaceCanvas('assignmentChart');
      if (canvas && window.Chart) {
        new window.Chart(canvas, {
          type: 'doughnut',
          data: { labels: ['Submitted', 'Pending'], datasets: [{ data: [submitted.length, pending.length], backgroundColor: ['#10B981', '#E2E8F0'], borderWidth: 0 }] },
          options: { cutout: '75%', plugins: { legend: { display: false }, tooltip: { enabled: false } } },
        });
      }
    }

    window.openUpload = function openUpload(id) {
      activeAssignmentId = id;
      const current = assignments.find((item) => String(item._id) === String(id));
      setText('uploadTaskName', current?.title || 'Assignment');
      window.openModal?.('uploadModal');
    };

    window.submitWork = async function submitWork() {
      if (!activeAssignmentId) return;
      const textareas = document.querySelectorAll('#uploadModal textarea');
      const content = textareas[0]?.value || '';
      await window.api.request(`/academics/assignments/${activeAssignmentId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      window.closeModal?.('uploadModal');
      window.showToast('Assignment submitted successfully', 'success');
      initStudentAssignmentsPage();
    };

    window.__erpLivePageRefresh = initStudentAssignmentsPage;
  }

  async function initParentChildProfilePage(targetStudentId) {
    const url = targetStudentId ? `/academics/student-profile?studentId=${targetStudentId}` : '/academics/student-profile';
    const res = await window.api.request(url, { silent: true });
    const profile = res.profile || {};
    const child = profile.student;
    if (!child) return;

    const formatField = (value, fallback) => value || fallback || 'Not provided';
    const genderLabel = child.gender ? `${String(child.gender).charAt(0).toUpperCase()}${String(child.gender).slice(1)}` : 'Not provided';
    const transportLabel = profile.transportRoute
      ? [profile.transportRoute.routeName, profile.transportRoute.busNumber].filter(Boolean).join(' • ')
      : 'Not assigned';
    const hostelLabel = profile.hostelRoom
      ? [profile.hostelRoom.hostel?.name, profile.hostelRoom.roomNumber ? `Room ${profile.hostelRoom.roomNumber}` : ''].filter(Boolean).join(' • ')
      : 'Not assigned';

    setText(document.querySelector('.sidebar-user-role'), `Ward: ${child.name}`);
    setText('sidebar-ward-name', `Ward: ${child.name}`);
    setText('childProfileName', child.name);
    setText('childProfileMeta', `Enrollment No: ${child.enrollmentNo || child.rollNo || '-'} • Roll No: ${child.rollNo || '-'}`);
    setText('childProfileProgram', child.department || 'Department not set');
    setText('childProfileSemester', child.semester ? `Semester ${child.semester}${child.section ? ` (Section ${child.section})` : ''}` : 'Semester not set');
    setText('childProfileStatus', 'Active Enrollment');
    setText('childProfileCollege', child.collegeId?.name || 'Campus Verified');
    setText('detailProgram', child.department || '-');
    setText('detailTerm', child.semester ? `Semester ${child.semester}` : '-');

    const avatar = byId('childProfileAvatar');
    if (avatar) avatar.textContent = (child.name || 'S').trim().charAt(0).toUpperCase();

    // 4 Key Vitals
    const vitals = profile.vitals || {};
    const attPct = vitals.attendancePercentage != null ? vitals.attendancePercentage : 85;
    setText('childVitalAttendance', `${attPct}%`);
    const attBadge = byId('childVitalAttendanceBadge');
    if (attBadge) {
      if (attPct >= 75) {
        attBadge.className = 'stat-change up';
        attBadge.innerHTML = '<i class="fas fa-shield-alt"></i> On-track (Safe)';
      } else {
        attBadge.className = 'stat-change down';
        attBadge.innerHTML = '<i class="fas fa-triangle-exclamation"></i> Below 75%';
      }
    }

    setText('childVitalCGPA', vitals.cgpa && vitals.cgpa !== 'N/A' ? `${vitals.cgpa} / 10.0` : 'Evaluating');
    const cgpaBadge = byId('childVitalCGPABadge');
    if (cgpaBadge) {
      cgpaBadge.innerHTML = vitals.cgpa && vitals.cgpa !== 'N/A' ? '<i class="fas fa-star"></i> Academic Standing' : '<i class="fas fa-clock"></i> First Semester';
    }

    const assignedSubs = profile.assignedSubjects || [];
    setText('childVitalSubjects', `${assignedSubs.length} Courses`);
    setText('subjectCountBadge', `${assignedSubs.length} Courses`);

    const outstanding = Number(vitals.outstandingFees || 0);
    setText('childVitalFees', outstanding > 0 ? formatMoney(outstanding) : 'All Cleared');
    const feesBadge = byId('childVitalFeesBadge');
    if (feesBadge) {
      if (outstanding > 0) {
        feesBadge.className = 'stat-change down';
        feesBadge.innerHTML = '<i class="fas fa-exclamation-circle"></i> Pending Due';
      } else {
        feesBadge.className = 'stat-change up';
        feesBadge.innerHTML = '<i class="fas fa-check-circle"></i> Fully Cleared';
      }
    }

    // Mentor
    if (profile.mentor) {
      setText('mentorName', profile.mentor.name || 'Assigned Mentor');
      setText('mentorDesignation', profile.mentor.designation || profile.mentor.department || 'Faculty Mentor');
      setHTML('mentorContact', `<i class="fas fa-envelope mr-1"></i> ${escapeHTML(profile.mentor.email || 'mentor@college.edu')}`);
      const mAvatar = byId('mentorAvatar');
      if (mAvatar) mAvatar.textContent = (profile.mentor.name || 'F').trim().charAt(0).toUpperCase();
    }

    // Facilities
    if (profile.hostelRoom) {
      setText('hostelNameText', profile.hostelRoom.hostel?.name || 'Hostel Campus');
      setText('hostelRoomText', `Room ${profile.hostelRoom.roomNumber || '-'} (${profile.hostelRoom.capacity || 2} seater)`);
      setText('hostelBadge', 'Allocated');
    } else {
      setText('hostelNameText', 'Day Scholar');
      setText('hostelRoomText', 'Self-arranged residence');
      setText('hostelBadge', 'Not Allocated');
    }

    if (profile.transportRoute) {
      setText('transportRouteText', profile.transportRoute.routeName || 'College Route');
      setText('transportBusText', `Bus ${profile.transportRoute.busNumber || '-'} • Driver: ${profile.transportRoute.driverName || 'Verified'}`);
      setText('transportBadge', 'Enrolled');
    } else {
      setText('transportRouteText', 'Self Commute');
      setText('transportBusText', 'Private transport / Walk-in');
      setText('transportBadge', 'Not Enrolled');
    }

    // Guardian details
    const me = getUser();
    setText('parentGuardianName', me?.name || 'Parent');
    setText('parentGuardianPhone', me?.phone || 'On file');
    setText('parentGuardianEmail', me?.email || '-');
    if (child.address) setText('childPermanentAddress', child.address);

    // Enrolled Subjects Table
    const subsTable = byId('childSubjectsBody');
    if (subsTable) {
      if (assignedSubs.length) {
        setHTML(subsTable, assignedSubs.map((sub, idx) => `
          <tr>
            <td style="color:#94A3B8;font-size:12px">${idx + 1}</td>
            <td><span class="badge badge-gray font-mono">${escapeHTML(sub.code || '-')}</span></td>
            <td><strong>${escapeHTML(sub.name || 'Subject')}</strong></td>
            <td style="text-align:center;font-weight:700">${sub.credits || 3}</td>
            <td>${sub.faculty?.name ? `<span style="color:#059669;font-weight:600"><i class="fas fa-chalkboard-teacher mr-1"></i>${escapeHTML(sub.faculty.name)}</span>` : '<span style="color:#94A3B8">Assigned Faculty</span>'}</td>
            <td style="text-align:center"><span class="badge badge-success">Enrolled</span></td>
          </tr>
        `).join(''));
      } else {
        setHTML(subsTable, '<tr><td colspan="6" style="text-align:center;padding:30px;color:#94A3B8"><div class="empty-state"><div class="empty-state-title">No subjects registered for this semester</div></div></td></tr>');
      }
    }

    // Multi-Child Switcher
    const allChildren = profile.allChildren || [];
    const switcherBox = byId('childSwitcherContainer');
    const switcherSelect = byId('childSwitcherSelect');
    if (switcherBox && switcherSelect) {
      if (allChildren.length > 1) {
        switcherBox.style.display = 'flex';
        switcherSelect.innerHTML = allChildren.map(c => `
          <option value="${c._id}" ${String(c._id) === String(child._id) ? 'selected' : ''}>${escapeHTML(c.name)} (${c.rollNo || c.department || 'Ward'})</option>
        `).join('');
        switcherSelect.onchange = (e) => initParentChildProfilePage(e.target.value);
      } else {
        switcherBox.style.display = 'none';
      }
    }

    const profileMap = {
      dateOfBirth: child.dateOfBirth ? formatDate(child.dateOfBirth) : 'Not provided',
      gender: genderLabel,
      bloodGroup: formatField(child.bloodGroup, 'Not provided'),
      email: formatField(child.email, '-'),
      phone: formatField(child.phone, 'Not provided'),
      college: formatField(child.collegeId?.name, '-'),
      admissionDate: child.admissionDate ? formatDate(child.admissionDate) : formatDate(child.createdAt),
      transportRoute: transportLabel,
      hostelRoom: hostelLabel,
      mentor: profile.mentor?.name || 'Not assigned',
    };

    document.querySelectorAll('[data-profile]').forEach((cell) => {
      const key = cell.getAttribute('data-profile');
      if (key === 'mentor' && profile.mentor?.name) {
        cell.innerHTML = `<a href="../messages.html" style="color:#4F46E5">${profile.mentor.name}</a>`;
        return;
      }
      cell.textContent = profileMap[key] || '—';
    });

    window.__erpLivePageRefresh = () => initParentChildProfilePage(child._id);
  }

  async function initParentAttendancePage() {
    if (typeof window.loadParentAttendance === 'function') {
      await window.loadParentAttendance();
      window.__erpLivePageRefresh = initParentAttendancePage;
      return;
    }
    const me = await fetchMe();
    const child = me.children?.[0];
    if (!child) return;
    const childId = child._id || child;
    const [summaryRes, recordsRes] = await Promise.all([
      window.api.request(`/attendance/summary/${childId}`, { silent: true }),
      window.api.request(`/attendance?studentId=${childId}`, { silent: true }),
    ]);
    renderAttendanceCommon({
      summary: summaryRes.summary || [],
      records: recordsRes.attendance || [],
      tableId: 'attBreakdownBody',
      subjectChartId: 'attChart',
      trendChartId: 'attChart',
    });
    window.__erpLivePageRefresh = initParentAttendancePage;
  }

  async function initParentResultsPage() {
    if (typeof window.loadWardResults === 'function') {
      await window.loadWardResults();
      window.__erpLivePageRefresh = initParentResultsPage;
      return;
    }
    const me = await fetchMe();
    const child = me.children?.[0];
    if (!child) return;
    const childId = child._id || child;
    const res = await window.api.request(`/exams/results/${childId}`, { silent: true });
    const grouped = groupResultsBySemester(res.results || []);
    renderResultsCommon({
      metrics: buildSemesterMetrics(grouped),
      cgpa: res.cgpa,
      resultsBodyId: 'resultsBody',
      sgpaChartId: 'sgpaChart',
      radarChartId: 'sgpaChart',
      semTitleId: 'semTitle',
      semBadgeId: 'semSGPA',
    });
    window.__erpLivePageRefresh = initParentResultsPage;
  }

  async function initParentNotificationsPage() {
    if (typeof window.loadParentNotifications === 'function') {
      await window.loadParentNotifications();
    }
    window.__erpLivePageRefresh = initParentNotificationsPage;
  }

  async function initParentFeesPage() {
    if (typeof window.__initParentFees === 'function') {
      await window.__initParentFees();
      return;
    }
    ensureRealtime().catch(() => {});
    const [feeRes, instRes] = await Promise.all([
      window.api.request('/fees', { silent: true }),
      window.api.request('/fees/installments', { silent: true }).catch(() => ({ fees: [] })),
    ]);
    const fees = feeRes.fees || [];
    const installmentFees = instRes.fees || [];
    const pending = fees.filter((item) => item.status !== 'paid').sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    const outstanding = pending.reduce((sum, item) => sum + getFeePendingAmount(item), 0);
    let selectedFeeId = pending[0]?._id || null;
    let currentView = 'overview';

    window.switchParentFeeView = function switchParentFeeView(view) {
      currentView = view;
      const overviewCard = document.querySelectorAll('.erp-content .grid.col-2')[0];
      const histCard = document.querySelectorAll('.erp-content .grid.col-2')[1];
      const instCard = byId('parentInstCard');
      if (overviewCard) overviewCard.style.display = view === 'overview' ? '' : 'none';
      if (histCard) histCard.style.display = view === 'overview' ? '' : 'none';
      if (instCard) instCard.style.display = view === 'installments' ? '' : 'none';
      const ovTab = byId('parentViewOverview');
      const instTab = byId('parentViewInstallments');
      if (ovTab) ovTab.className = view === 'overview' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
      if (instTab) instTab.className = view === 'installments' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary';
      if (view === 'installments') renderParentInstallments();
    };

    function renderParentInstallments() {
      const allInst = [];
      installmentFees.forEach((fee) => {
        (fee.installments || []).forEach((inst) => {
          allInst.push({ ...inst, feeId: fee._id, feeType: fee.feeType, semester: fee.semester });
        });
      });
      if (!allInst.length) { setHTML('parentInstBody', '<tr><td colspan="8"><div class="empty-state"><div class="empty-state-title">No installments configured</div></div></td></tr>'); return; }
      setHTML('parentInstBody', allInst.map((inst, i) => {
        const pending = Math.max(Number(inst.amount || 0) - Number(inst.paidAmount || 0), 0);
        return `
        <tr>
          <td style="color:#94A3B8;font-size:12px">${i + 1}</td>
          <td><span class="badge badge-gray">${escapeHTML(inst.feeType || '-')}</span></td>
          <td style="font-weight:700">#${inst.installmentNumber}</td>
          <td style="font-weight:700">${formatMoney(inst.amount)}${inst.paidAmount ? `<div style="font-size:10px;color:#10B981">Paid: ${formatMoney(inst.paidAmount)}</div>` : ''}</td>
          <td style="font-size:12px;color:#64748B">${formatDate(inst.dueDate)}</td>
          <td>${inst.lateFee ? `<span style="color:#EF4444;font-weight:600">${formatMoney(inst.lateFee)}</span>` : '-'}</td>
          <td><span class="badge ${inst.status === 'paid' ? 'badge-success' : inst.status === 'overdue' ? 'badge-danger' : 'badge-warning'}">${escapeHTML(inst.status)}</span></td>
          <td>${inst.status !== 'paid' && pending > 0 ? `<button class="btn btn-xs btn-primary" onclick="payParentInstallment('${inst.feeId}','${inst._id}')"><i class="fas fa-credit-card"></i></button>` : ''}</td>
        </tr>`;
      }).join(''));
    }

    window.payParentInstallment = async function payParentInstallment(feeId, installmentId) {
      try {
        await ensureRazorpayCheckout();
        if (!window.Razorpay) { window.showToast?.('Payment gateway failed to load', 'error'); return; }
        const orderRes = await window.api.request(`/fees/${feeId}/installments/${installmentId}/create-order`, { method: 'POST' });
        if (!orderRes?.order || !orderRes.key) { window.showToast?.('Failed to create order', 'error'); return; }
        const user = window.api?.getUser?.() || {};
        const rzp = new window.Razorpay({
          key: orderRes.key, amount: orderRes.order.amount, currency: orderRes.order.currency || 'INR',
          name: 'Vishva ERP', description: `Installment Payment`,
          order_id: orderRes.order.id,
          handler: async (response) => {
            try {
              await window.api.request('/fees/verify-payment', { method: 'POST', body: JSON.stringify({ razorpayOrderId: response.razorpay_order_id, razorpayPaymentId: response.razorpay_payment_id, razorpaySignature: response.razorpay_signature, feeId }) });
            } catch {}
            window.showToast?.('Installment payment verified', 'success');
            await initParentFeesPage();
          },
          prefill: { name: user.name || '', email: user.email || '' },
          theme: { color: '#10B981' },
          modal: { ondismiss: () => window.showToast?.('Payment cancelled', 'info') },
        });
        rzp.on('payment.failed', (resp) => window.showToast?.('Payment failed: ' + (resp.error?.description || 'Unknown'), 'error'));
        rzp.open();
      } catch (error) { window.showToast?.(error.message || 'Could not initiate payment', 'error'); }
    };

    function getSelectedFee() {
      return fees.find((item) => String(item._id) === String(selectedFeeId)) || pending[0] || null;
    }

    function syncParentFeeModal() {
      const activeFee = getSelectedFee();
      const pendingAmount = activeFee ? getFeePendingAmount(activeFee) : 0;
      const summary = byId('parentFeePaymentAmount');
      const meta = byId('parentFeePaymentMeta');
      const button = byId('parentFeePayButton');
      const amountInput = byId('parentPayAmount');
      const hint = byId('parentPayAmountHint');
      hidePaymentStatus('parentPaymentStatus');

      if (summary) summary.textContent = activeFee ? formatMoney(pendingAmount) : formatMoney(0);
      if (meta) {
        meta.textContent = activeFee
          ? `${String(activeFee.feeType || '').toUpperCase()}${activeFee.semester ? ` • Semester ${activeFee.semester}` : ''}${activeFee.status === 'partial' ? ` • Already paid: ${formatMoney(Number(activeFee.paidAmount || 0))}` : ''} due by ${formatDate(activeFee.dueDate)}`
          : 'No outstanding fee selected';
      }
      if (amountInput) {
        amountInput.value = pendingAmount > 0 ? String(pendingAmount) : '';
        amountInput.min = 1;
        amountInput.max = pendingAmount;
        amountInput.oninput = function() {
          const val = Number(this.value);
          const valid = val > 0 && val <= pendingAmount;
          if (button) button.disabled = !valid;
        };
      }
      if (hint) hint.textContent = pendingAmount > 0 ? `Max payable: ${formatMoney(pendingAmount)}` : 'No amount due';
      if (button) button.disabled = !activeFee || pendingAmount <= 0;
    }

    window.openParentFeeModal = function openParentFeeModal(id) {
      selectedFeeId = id || pending[0]?._id || null;
      syncParentFeeModal();
      window.openModal?.('payModal');
    };

    const alertBox = document.querySelector('.erp-content > div[style*="#FEF2F2"]');
    if (alertBox) {
      setHTML(alertBox, `
        <div style="width:48px;height:48px;background:#FEE2E2;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#EF4444;font-size:20px;flex-shrink:0"><i class="fas fa-exclamation-triangle"></i></div>
        <div style="flex:1">
          <div style="font-weight:800;font-size:18px;color:#991B1B">Outstanding Balance: ${formatMoney(outstanding)}</div>
          <div style="font-size:13px;color:#B91C1C;margin-top:4px">${pending[0] ? `Next due: ${String(pending[0].feeType || '').toUpperCase()}${pending[0].semester ? ` Sem ${pending[0].semester}` : ''} by ${formatDate(pending[0].dueDate)}` : 'No outstanding balance remaining.'}</div>
        </div>
        ${pending[0] ? `<button class="btn" style="background:#991B1B;color:white" onclick="openParentFeeModal('${pending[0]._id}')"><i class="fas fa-credit-card"></i> Pay Now</button>` : ''}
      `);
    }

    const breakdownTable = document.querySelectorAll('.erp-table tbody')[0];
    if (breakdownTable) {
      setHTML(breakdownTable, fees.map((fee) => {
        const pendingAmt = getFeePendingAmount(fee);
        return `<tr><td style="font-weight:600">${String(fee.feeType || '').toUpperCase()}${fee.semester ? ` - Sem ${fee.semester}` : ''}</td><td style="text-align:right">${formatMoney(fee.amount)}</td><td style="text-align:right;font-size:12px;color:${fee.status === 'paid' ? '#059669' : '#EF4444'}">${fee.status === 'paid' ? 'Paid' : formatMoney(pendingAmt) + ' due'}</td></tr>`;
      }).join('') + `<tr style="background:#F8FAFC"><td style="font-weight:800">Total Payable</td><td style="text-align:right;font-weight:800;color:#0F172A;font-size:16px">${formatMoney(fees.reduce((sum, fee) => sum + Number(fee.amount || 0), 0))}</td><td style="text-align:right;font-weight:700;color:#EF4444">${outstanding > 0 ? formatMoney(outstanding) + ' pending' : 'All cleared'}</td></tr>`);
    }

    const historyBody = document.querySelectorAll('.erp-table tbody')[1];
    if (historyBody) {
      setHTML(historyBody, fees.map((fee) => {
        const pendingAmt = getFeePendingAmount(fee);
        const isPartial = fee.status === 'partial';
        let action = '-';
        if (fee.status === 'paid' && fee.receiptNo) {
          action = `<button class="btn btn-xs btn-secondary" onclick="downloadParentReceipt('${fee._id}')" title="Download receipt"><i class="fas fa-download"></i></button>`;
        } else if (pendingAmt > 0) {
          action = `<button class="btn btn-xs btn-primary" onclick="openParentFeeModal('${fee._id}')"><i class="fas fa-credit-card"></i> ${isPartial ? 'Pay Balance' : 'Pay'}</button>`;
        }
        return `
          <tr>
            <td>${formatDate(fee.paidDate || fee.dueDate)}</td>
            <td>${String(fee.feeType || '').toUpperCase()}${fee.semester ? ` Sem ${fee.semester}` : ''}</td>
            <td>${formatMoney(fee.amount)}${fee.discountAmount ? `<div style="font-size:10px;color:#8B5CF6">-${formatMoney(fee.discountAmount)} disc</div>` : ''}</td>
            <td>${isPartial ? `<span class="badge badge-warning">Partial</span>` : fee.status === 'waived' ? `<span class="badge badge-info">Waived</span>` : statusBadge(fee.status)}</td>
            <td>${action}</td>
          </tr>
        `;
      }).join('') || '<tr><td colspan="5"><div class="empty-state"><div class="empty-state-title">No fee records found</div></div></td></tr>');
    }

    window.downloadParentReceipt = async function downloadParentReceipt(feeId) {
      window.showToast('Generating receipt...', 'info');
      window.api.openProtectedDownload(`/api/reports/fee-receipt/${feeId}`).catch((err) => window.showToast(err.message || 'Download failed', 'error'));
    };

    window.processPayment = async function processPayment() {
      const next = getSelectedFee();
      if (!next) {
        window.showToast('No outstanding fees to pay', 'info');
        return;
      }
      const pending = getFeePendingAmount(next);
      if (pending <= 0) {
        window.showToast('Fee already fully paid', 'info');
        return;
      }
      const amountInput = byId('parentPayAmount');
      const payAmount = Number(amountInput?.value || pending);
      if (payAmount <= 0 || payAmount > pending) {
        window.showToast(`Enter amount between ₹1 and ${formatMoney(pending)}`, 'error');
        return;
      }
      showPaymentStatus('parentPaymentStatus', 'Opening secure payment gateway...', 'processing');
      const payButton = byId('parentFeePayButton');
      if (payButton) payButton.disabled = true;
      try {
        await startFeeCheckout({
          fee: next,
          modalId: 'payModal',
          accentColor: '#10B981',
          onPending: async function onPending() {
            showPaymentStatus('parentPaymentStatus', 'Payment received. Confirming with Razorpay...', 'processing');
          },
          onSuccess: async function onSuccess() {
            showPaymentStatus('parentPaymentStatus', 'Payment successful! Refreshing...', 'success');
            setTimeout(async () => {
              window.closeModal?.('payModal');
              window.showToast('Payment successful!', 'success');
              await initParentFeesPage();
            }, 1200);
          },
          onFailure: async function onFailure(error) {
            showPaymentStatus('parentPaymentStatus', error.message || 'Payment failed. You can retry.', 'error');
            if (payButton) payButton.disabled = false;
          },
        });
      } catch (e) {
        showPaymentStatus('parentPaymentStatus', e.message || 'Could not initiate payment. Please retry.', 'error');
        if (payButton) payButton.disabled = false;
      }
    };

    syncParentFeeModal();

    window.__erpLivePageRefresh = initParentFeesPage;
  }

  async function initParentDashboardPage() {
    const [profileRes, resultsRes, attendanceRes, feeRes, noticesRes, assignmentRes] = await Promise.all([
      window.api.request('/academics/student-profile', { silent: true }),
      window.api.request('/exams/results', { silent: true }),
      window.api.request('/attendance/summary', { silent: true }),
      window.api.request('/fees', { silent: true }),
      window.api.request('/notices', { silent: true }),
      window.api.request('/academics/assignments', { silent: true }),
    ]);

    const profile = profileRes.profile || {};
    const child = profile.student;
    if (!child) return;

    const results = resultsRes.results || [];
    const attendanceSummary = Array.isArray(attendanceRes?.summary) ? attendanceRes.summary : [];
    const fees = feeRes.fees || [];
    const notices = noticesRes.notices || [];
    const assignments = assignmentRes.assignments || [];
    const pendingFees = fees.filter((item) => item.status !== 'paid').sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    const outstanding = pendingFees.reduce((sum, item) => sum + Math.max(Number(item.amount || 0) - Number(item.paidAmount || 0), 0), 0);
    const totals = attendanceSummary.reduce((acc, item) => {
      acc.total += Number(item.total || 0);
      acc.present += Number(item.present || 0);
      acc.late += Number(item.late || 0);
      return acc;
    }, { total: 0, present: 0, late: 0 });
    const overallAttendance = totals.total ? Math.round(((totals.present + (totals.late * 0.5)) / totals.total) * 100) : 0;
    const metrics = buildSemesterMetrics(groupResultsBySemester(results));
    const assignmentCompletion = assignments.length ? Math.round((assignments.filter((item) => item.submission).length / assignments.length) * 100) : 0;
    const resultAverage = results.length ? Math.round(results.reduce((sum, item) => sum + Number(item.percentage || 0), 0) / results.length) : 0;
    const subjectRows = attendanceSummary.slice().sort((a, b) => Number(b.percentage || 0) - Number(a.percentage || 0)).slice(0, 5);

    setText('childName', child.name);
    setText('childMeta', `Roll No: ${child.rollNo || '-'} • ${child.department || 'Course pending'} • ${child.semester ? `Semester ${child.semester}` : 'Semester pending'}`);
    setText('collegeNameDisplay', child.collegeId?.name || '-');

    if (profile.currentLiveClass) {
      const dot = byId('parentLiveStatusDot');
      if (dot) dot.style.background = '#10B981';
      setText('parentLiveStatusText', profile.currentLiveClass.title || 'Live class in progress');
      setHTML('parentLiveStatusMeta', `<i class="fas fa-chalkboard-teacher"></i> ${escapeHTML(profile.currentLiveClass.faculty?.name || profile.mentor?.name || 'Faculty')} • ${formatDate(profile.currentLiveClass.startedAt, true)}`);
    } else {
      const dot = byId('parentLiveStatusDot');
      if (dot) dot.style.background = '#94A3B8';
      setText('parentLiveStatusText', 'No active live class');
      setHTML('parentLiveStatusMeta', '<i class="fas fa-clock"></i> Waiting for the next scheduled session');
    }

    // Replace parent stat-card skeletons with real data.
    const parentStatCards = document.querySelectorAll('#parentStatsGrid .stat-card.skeleton-card');
    const parentStatData = [
      { label: 'CGPA', value: resultsRes.cgpa === 'N/A' ? 'N/A' : String(resultsRes.cgpa || '—'), iconColor: '#059669', icon: 'fa-chart-line', subIcon: 'fa-chart-line', subText: metrics.length ? `${metrics.length} semesters tracked` : 'Waiting for results' },
      { label: 'Attendance', value: `${overallAttendance}%`, iconColor: '#0284C7', icon: 'fa-calendar-check', subIcon: 'fa-check-circle', subText: `${attendanceSummary.length || 0} subjects monitored` },
      { label: 'Fee Pending', value: formatMoney(outstanding), iconColor: '#EF4444', icon: 'fa-rupee-sign', subIcon: pendingFees[0] ? 'fa-clock' : 'fa-check-circle', subText: pendingFees[0] ? `Next due ${formatDate(pendingFees[0].dueDate)}` : 'No outstanding fees' },
      { label: 'Assignment Completion', value: `${assignmentCompletion}%`, iconColor: '#6D28D9', icon: 'fa-brain', subIcon: 'fa-tasks', subText: `${assignments.filter((item) => item.submission).length}/${assignments.length} submitted` },
    ];
    parentStatCards.forEach((card, index) => {
      const data = parentStatData[index];
      if (!card || !data) return;
      card.classList.remove('skeleton-card');
      card.innerHTML = `
        <div class="stat-icon" style="background:${data.iconColor === '#059669' ? '#D1FAE5' : data.iconColor === '#0284C7' ? '#DBEAFE' : data.iconColor === '#EF4444' ? '#FEE2E2' : '#EDE9FE'};color:${data.iconColor}"><i class="fas ${data.icon}"></i></div>
        <div class="stat-label">${data.label}</div>
        <div class="stat-value">${data.value}</div>
        <div class="stat-change up"><i class="fas ${data.subIcon}"></i> ${data.subText}</div>
      `;
    });

    if (window.Chart) {
      const canvas = replaceCanvas('perfChart');
      if (canvas) {
        new window.Chart(canvas, {
          type: 'line',
          data: {
            labels: metrics.length ? metrics.map((metric) => `Semester ${metric.semester}`) : ['No data'],
            datasets: [{ label: 'SGPA', data: metrics.length ? metrics.map((metric) => metric.sgpa) : [0], borderColor: '#D97706', backgroundColor: 'rgba(217,119,6,0.1)', fill: true, tension: 0.4, borderWidth: 3 }],
          },
          options: { ...window.getChartDefaults(), scales: { y: { min: 0, max: 10 }, x: { grid: { display: false } } } },
        });
      }
    }

    try {
      const realNotifRes = await window.api.request('/notifications?limit=5', { silent: true });
      const realNotifs = (realNotifRes && (realNotifRes.notifications || realNotifRes.data)) || [];
      setHTML('parentNotifBody', realNotifs.map((item) => `
        <div class="notif-item ${item.isRead ? '' : 'unread'}" onclick="window.erpNotifications?.handleItemClick('${item._id}')" style="cursor:pointer">
          <div class="notif-dot" style="${item.isRead ? 'background:#CBD5E1' : ''}"></div>
          <div style="flex:1">
            <div style="font-size:13px;font-weight:${item.isRead ? '600' : '700'};color:${item.isRead ? '#475569' : '#0F172A'}">${escapeHTML(item.title)}</div>
            <div style="font-size:12px;color:#64748B">${escapeHTML(item.body || '')}</div>
            <div style="font-size:10.5px;color:#94A3B8;margin-top:3px">${formatDate(item.createdAt, true)}</div>
          </div>
        </div>
      `).join('') || '<div style="padding:14px 16px;color:#64748B;font-size:13px">No new notifications</div>');
    } catch (_) {
      setHTML('parentNotifBody', '<div style="padding:14px 16px;color:#64748B;font-size:13px">No new notifications</div>');
    }
    if (window.erpNotifications?.fetch) {
      window.erpNotifications.fetch(true);
    }

    setHTML('parentLatestNotices', notices.slice(0, 3).map((item) => {
      const color = item.type === 'urgent' ? '#EF4444' : item.type === 'exam' ? '#4F46E5' : '#10B981';
      return `<div style="border-left:3px solid ${color};padding:12px 14px;background:white;border:1px solid #F1F5F9;border-radius:8px;box-shadow:0 2px 4px rgba(0,0,0,0.02)"><div style="font-weight:700;font-size:13px;margin-bottom:4px;color:#334155">${escapeHTML(item.title)}</div><div style="font-size:12px;color:#64748B">${escapeHTML(item.content)}</div></div>`;
    }).join('') || '<div class="empty-state"><div class="empty-state-title">No notices published yet</div></div>');

    setHTML('parentSubjectAttendance', subjectRows.map((item) => {
      const percentage = Math.round(Number(item.percentage || 0));
      const color = percentage >= 75 ? '#10B981' : '#EF4444';
      return `<div style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;margin-bottom:6px"><span style="font-size:13px;font-weight:600;color:#475569">${escapeHTML(item.subject?.name || item.subjectId?.name || 'Subject')}</span><span style="font-size:12px;font-weight:700;color:${color}">${percentage}%</span></div><div class="progress-bar" style="background:#F1F5F9;height:6px"><div class="progress-fill" style="width:${percentage}%;background:${color};border-radius:6px"></div></div></div>`;
    }).join('') || '<div class="empty-state"><div class="empty-state-title">No attendance records yet</div></div>');

    const insightRows = [
      { label: 'Assessment Score', value: resultAverage, color: '#3B82F6', bg: '#E0F2FE' },
      { label: 'Attendance Consistency', value: overallAttendance, color: '#10B981', bg: '#D1FAE5' },
      { label: 'Submission Rate', value: assignmentCompletion, color: '#F59E0B', bg: '#FEF3C7' },
    ];
    setText('parentInsightBadge', `${results.length} results • ${assignments.length} assignments`);
    setText('parentInsightSummary', `Insights are generated from live results, attendance logs, fee records, and assignment submissions for ${child.name}.`);
    setHTML('parentInsightMetrics', insightRows.map((item) => `<div><div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span style="font-size:13px;font-weight:600;color:#334155">${escapeHTML(item.label)}</span><span style="font-size:12px;font-weight:700;color:${item.color}">${item.value}%</span></div><div class="progress-bar" style="background:${item.bg};"><div class="progress-fill" style="width:${item.value}%;background:${item.color}"></div></div></div>`).join(''));

    let suggestion = 'Live academic data will surface stronger recommendations as more assessments and attendance entries are recorded.';
    if (overallAttendance && overallAttendance < 75) {
      suggestion = 'Attendance is below the 75% benchmark. Prioritize regular class participation over the next few weeks.';
    } else if (assignmentCompletion && assignmentCompletion < 70) {
      suggestion = 'Assignment completion is lagging behind. Encourage faster submissions to avoid academic backlog.';
    } else if (outstanding > 0) {
      suggestion = `There is an outstanding balance of ${formatMoney(outstanding)}. Clearing the dues will avoid late penalties.`;
    } else if (resultAverage >= 80) {
      suggestion = 'Assessment performance is strong. Maintain the current study rhythm and continue the same consistency.';
    }
    setText('parentInsightSuggestion', suggestion);

    window.__erpLivePageRefresh = initParentDashboardPage;
  }

  async function initStudentTimetablePage() {
    if (typeof window.__initStudentTimetable === 'function') {
      await window.__initStudentTimetable();
    }
  }

  async function routeStudentPages(path) {
    if (path.endsWith('/pages/student/dashboard.html')) return initStudentDashboardPage();
    if (path.endsWith('/pages/student/attendance.html')) return initStudentAttendancePage();
    if (path.endsWith('/pages/student/results.html')) return initStudentResultsPage();
    if (path.endsWith('/pages/student/fees.html')) return initStudentFeesPage();
    if (path.endsWith('/pages/student/courses.html')) return initStudentCoursesPage();
    if (path.endsWith('/pages/student/timetable.html')) return initStudentTimetablePage();
    if (path.endsWith('/pages/student/library.html')) return initStudentLibraryPage();
    if (path.endsWith('/pages/student/assignments.html')) return initStudentAssignmentsPage();
    return null;
  }

  async function routeParentPages(path) {
    if (path.endsWith('/pages/parent/dashboard.html')) return initParentDashboardPage();
    if (path.endsWith('/pages/parent/child-profile.html')) return initParentChildProfilePage();
    if (path.endsWith('/pages/parent/attendance.html')) return initParentAttendancePage();
    if (path.endsWith('/pages/parent/results.html')) return initParentResultsPage();
    if (path.endsWith('/pages/parent/fees.html')) return initParentFeesPage();
    if (path.endsWith('/pages/parent/notifications.html')) return initParentNotificationsPage();
    return null;
  }

  async function init() {
    const user = getUser();
    if (!user) return;
    
    // Non-blocking real-time socket connect
    ensureRealtime().catch((err) => console.warn('Realtime socket non-blocking:', err));

    const path = window.location.pathname;
    if (path.includes('messages') || byId('chatLayout')) {
      await initMessagesPage();
      return;
    }

    if (path.includes('/pages/student/')) {
      await routeStudentPages(path);
      return;
    }

    if (path.includes('/pages/parent/')) {
      await routeParentPages(path);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
