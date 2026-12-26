#!/usr/bin/env node
/**
 * Local 9-role live website auditor (Playwright + Chrome).
 *
 * - Runs strictly on your machine so passwords never leave your shell.
 * - Logs into each qa.<role>@<domain> account via /pages/login.html in an
 *   isolated browser context, visits every page allowed for that role, and
 *   prints a sanitized pass/fail report (no tokens, cookies, emails, or PII).
 * - Writes JSON report to test-results/live-role-audit-report.json (git-ignored).
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require(path.resolve(__dirname, '../../node_modules/@playwright/test'));

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
const getArgValue = (flag, fallback) => {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return fallback;
};

const dryRun = hasFlag('--dry-run');
const headed = hasFlag('--headed');
const baseUrl = String(getArgValue('--base-url', process.env.AUDIT_BASE_URL || 'https://vishvaerp.vercel.app')).replace(/\/$/, '');
const domain = String(getArgValue('--domain', 'vishvaerp.demo')).trim().toLowerCase();
const delayMs = Math.max(0, Number(getArgValue('--delay-ms', '350')) || 0);
const rolesArg = getArgValue('--roles', '');

const COMPANY_ALL = [
  'college-admin/company-erp.html',
  'college-admin/finance-erp.html',
  'college-admin/crm-sales.html',
  'college-admin/procurement.html',
  'college-admin/payroll-hr.html',
  'college-admin/warehouse.html',
  'college-admin/projects.html',
];
const COMPANY_OPS = [
  'college-admin/finance-erp.html',
  'college-admin/procurement.html',
  'college-admin/payroll-hr.html',
  'college-admin/warehouse.html',
  'college-admin/projects.html',
];
const COMPANY_STAFF = [
  'college-admin/finance-erp.html',
  'college-admin/procurement.html',
  'college-admin/payroll-hr.html',
  'college-admin/projects.html',
];

const ROLE_PAGES = {
  superadmin: [
    'super-admin/dashboard.html', 'super-admin/colleges.html', 'super-admin/users.html',
    'super-admin/plans.html', 'super-admin/analytics.html', 'super-admin/audit-logs.html',
    'super-admin/broadcast.html', 'super-admin/database.html', 'super-admin/system.html',
    'super-admin/website-editor.html', 'super-admin/profile.html', 'super-admin/settings.html',
    ...COMPANY_ALL, 'ai-tools.html', 'messages.html',
  ],
  collegeAdmin: [
    'college-admin/dashboard.html', 'college-admin/students.html', 'college-admin/faculty.html',
    'college-admin/courses.html', 'college-admin/attendance.html', 'college-admin/fees.html',
    'college-admin/fee-analytics.html', 'college-admin/fee-structures.html', 'college-admin/notices.html',
    'college-admin/hr.html', 'college-admin/library.html', 'college-admin/hostel.html',
    'college-admin/transport.html', 'college-admin/logistics.html', 'college-admin/inventory.html',
    'college-admin/visitors.html', 'college-admin/complaints.html', 'college-admin/grievances.html',
    'college-admin/feedback.html', 'college-admin/events.html', 'college-admin/placement.html',
    'college-admin/alumni.html', 'college-admin/exam-generator.html', 'college-admin/ai-intelligence.html',
    'college-admin/iot-dashboard.html', 'college-admin/sustainability.html', 'college-admin/branding.html',
    'college-admin/subscription.html', 'college-admin/profile.html', 'college-admin/settings.html',
    ...COMPANY_ALL, 'ai-tools.html', 'messages.html',
  ],
  accountant: [
    'college-admin/fees.html', 'college-admin/fee-analytics.html', 'college-admin/fee-structures.html',
    'college-admin/subscription.html', ...COMPANY_ALL, 'college-admin/profile.html',
    'college-admin/settings.html', 'ai-tools.html', 'messages.html',
  ],
  librarian: [
    'college-admin/library.html', 'college-admin/inventory.html', ...COMPANY_OPS,
    'college-admin/profile.html', 'college-admin/settings.html', 'ai-tools.html', 'messages.html',
  ],
  warden: [
    'college-admin/hostel.html', 'college-admin/visitors.html', 'college-admin/complaints.html',
    'college-admin/grievances.html', ...COMPANY_OPS, 'college-admin/profile.html',
    'college-admin/settings.html', 'ai-tools.html', 'messages.html',
  ],
  transport: [
    'college-admin/transport.html', 'college-admin/logistics.html', ...COMPANY_OPS,
    'college-admin/profile.html', 'college-admin/settings.html', 'ai-tools.html', 'messages.html',
  ],
  faculty: [
    'faculty/dashboard.html', 'faculty/attendance.html', 'faculty/assignments.html',
    'faculty/grades.html', 'faculty/leave.html', 'faculty/live-class.html',
    'faculty/notes.html', 'faculty/question-bank.html', 'faculty/quiz-builder.html',
    'faculty/timetable.html', 'faculty/profile.html', 'faculty/settings.html',
    ...COMPANY_STAFF, 'ai-tools.html', 'messages.html',
  ],
  student: [
    'student/dashboard.html', 'student/courses.html', 'student/attendance.html',
    'student/timetable.html', 'student/assignments.html', 'student/assessments.html',
    'student/quiz-take.html', 'student/quiz-history.html', 'student/results.html',
    'student/fees.html', 'student/library.html', 'student/hostel.html',
    'student/transport.html', 'student/leave.html', 'student/complaints.html',
    'student/live-class.html', 'student/notes.html', 'student/exam-prep.html',
    'student/face-id.html', 'student/career.html', 'student/mentorship.html',
    'student/placements.html', 'student/skills.html', 'student/profile.html',
    'student/settings.html', 'ai-tools.html', 'messages.html',
  ],
  parent: [
    'parent/dashboard.html', 'parent/child-profile.html', 'parent/attendance.html',
    'parent/results.html', 'parent/fees.html', 'parent/notifications.html',
    'parent/profile.html', 'parent/settings.html', 'ai-tools.html', 'messages.html',
  ],
};

const BLOCKED_CHECK_FOR_STUDENT = [
  'college-admin/company-erp.html',
  'super-admin/dashboard.html',
];

function resolveChromePath() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function sanitizePath(rawUrl) {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return String(rawUrl || '').split('?')[0];
  }
}

async function run() {
  const allRoles = Object.keys(ROLE_PAGES);
  const selectedRoles = rolesArg
    ? rolesArg.split(',').map((r) => r.trim()).filter(Boolean)
    : allRoles;

  const unknown = selectedRoles.filter((r) => !ROLE_PAGES[r]);
  if (unknown.length) {
    console.error(`Unknown role(s): ${unknown.join(', ')}`);
    process.exit(1);
  }

  if (dryRun) {
    console.log(`[DRY-RUN] Target: ${baseUrl} | Domain: ${domain} | Delay: ${delayMs}ms`);
    let total = 0;
    for (const role of selectedRoles) {
      total += ROLE_PAGES[role].length;
      console.log(`  - ${role.padEnd(13)} ${String(ROLE_PAGES[role].length).padStart(2)} pages (qa.${role.toLowerCase()}@${domain})`);
    }
    console.log(`[DRY-RUN] Total role-page checks: ${total}`);
    return;
  }

  const password = process.env.DEMO_ACCOUNT_PASSWORD || '';
  if (!password) {
    console.error('Set DEMO_ACCOUNT_PASSWORD in your shell environment before running live audit.');
    process.exit(1);
  }

  const executablePath = resolveChromePath();
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: !headed });
  const report = { baseUrl, checkedAt: new Date().toISOString(), roles: {}, rbacGuards: [] };

  let anyFailures = false;
  let anyRateLimits = false;

  try {
    for (const role of selectedRoles) {
      const email = `qa.${role.toLowerCase()}@${domain}`;
      console.log(`\n=== Role: ${role} (${ROLE_PAGES[role].length} pages) ===`);
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();

      // Block destructive mutations accidentally triggered on load? No, only read navigation occurs.
      let loginError = null;
      let loginStatus = null;
      const loginRespHandler = (res) => {
        if (sanitizePath(res.url()).endsWith('/auth/login')) loginStatus = res.status();
      };
      page.on('response', loginRespHandler);

      try {
        await page.goto(`${baseUrl}/pages/login.html`, { waitUntil: 'networkidle', timeout: 25000 });
        await page.fill('#email', email);
        await page.fill('#password', password);
        await page.click('#loginBtn');
        await page.waitForFunction(
          () => !location.pathname.endsWith('/login.html') || document.querySelector('#errorMsg.show'),
          { timeout: 20000 }
        );
        await page.waitForTimeout(400);
        if (locationEndsWithLogin(page.url())) {
          const errText = await page.locator('#errorText').textContent().catch(() => '');
          loginError = (errText || `HTTP ${loginStatus || 'unknown'}`).trim();
        }
      } catch (err) {
        loginError = err.message;
      } finally {
        page.off('response', loginRespHandler);
      }

      if (loginError) {
        console.log(`  [LOGIN FAIL] ${role}: ${loginError}`);
        if (loginStatus === 429) anyRateLimits = true;
        report.roles[role] = { loginOk: false, loginError, loginStatus, pages: [] };
        anyFailures = true;
        await context.close();
        continue;
      }

      const roleResults = [];
      for (const relPath of ROLE_PAGES[role]) {
        const expectedPath = `/pages/${relPath}`;
        const consoleErrors = [];
        const pageErrors = [];
        const failedApis = [];
        let rateLimited = false;

        const onConsole = (msg) => {
          if (msg.type() === 'error' && consoleErrors.length < 3) {
            const text = msg.text();
            if (!text.includes('favicon.ico')) consoleErrors.push(text.slice(0, 180));
          }
        };
        const onPageError = (err) => {
          if (pageErrors.length < 3) pageErrors.push(String(err.message || err).slice(0, 180));
        };
        const onResponse = (res) => {
          const status = res.status();
          const pathname = sanitizePath(res.url());
          if (status === 429) {
            rateLimited = true;
            anyRateLimits = true;
          }
          if (status >= 400 && (pathname.includes('/api/') || res.url().startsWith(baseUrl))) {
            failedApis.push({ method: res.request().method(), status, pathname });
          }
        };

        page.on('console', onConsole);
        page.on('pageerror', onPageError);
        page.on('response', onResponse);

        try {
          await page.goto(`${baseUrl}${expectedPath}`, { waitUntil: 'networkidle', timeout: 15000 }).catch(() => {});
          await page.waitForTimeout(500);
          const finalPath = sanitizePath(page.url());
          const info = await page.evaluate(() => ({
            h1: (document.querySelector('h1')?.textContent || document.title || '').trim().slice(0, 60),
            overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
          })).catch(() => ({ h1: '', overflowPx: 0 }));

          const redirected = finalPath !== expectedPath;
          const ok = !redirected && pageErrors.length === 0 && failedApis.length === 0 && info.overflowPx <= 2;
          if (!ok && !rateLimited) anyFailures = true;

          const statusTag = ok ? 'PASS' : (rateLimited ? '429 ' : 'FAIL');
          if (!ok || hasFlag('--verbose')) {
            const reasons = [];
            if (redirected) reasons.push(`redirect->${finalPath}`);
            if (pageErrors.length) reasons.push(`pageErr=${pageErrors.length}`);
            if (failedApis.length) reasons.push(`api=${failedApis.map((a) => `${a.status}:${a.pathname}`).join(',')}`);
            if (info.overflowPx > 2) reasons.push(`overflow=${info.overflowPx}px`);
            console.log(`  [${statusTag}] ${relPath} ${reasons.join(' | ')}`);
          }

          roleResults.push({
            requestedPath: expectedPath,
            finalPath,
            redirected,
            h1: info.h1,
            overflowPx: info.overflowPx,
            rateLimited,
            consoleErrors,
            pageErrors,
            failedApis,
            ok,
          });
        } finally {
          page.off('console', onConsole);
          page.off('pageerror', onPageError);
          page.off('response', onResponse);
        }

        if (delayMs > 0) await page.waitForTimeout(delayMs);
      }

      if (role === 'student') {
        for (const blockedRel of BLOCKED_CHECK_FOR_STUDENT) {
          const blockedPath = `/pages/${blockedRel}`;
          await page.goto(`${baseUrl}${blockedPath}`, { waitUntil: 'networkidle', timeout: 12000 }).catch(() => {});
          await page.waitForTimeout(300);
          const finalPath = sanitizePath(page.url());
          const guardOk = finalPath !== blockedPath;
          if (!guardOk) anyFailures = true;
          report.rbacGuards.push({ role, requestedPath: blockedPath, finalPath, blocked: guardOk });
          console.log(`  [GUARD ${guardOk ? 'PASS' : 'FAIL'}] student blocked from ${blockedRel} -> ${finalPath}`);
        }
      }

      const passed = roleResults.filter((r) => r.ok).length;
      const failed = roleResults.length - passed;
      console.log(`  Summary (${role}): ${passed}/${roleResults.length} passed, ${failed} flagged`);
      report.roles[role] = { loginOk: true, passed, failed, total: roleResults.length, pages: roleResults };
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const outDir = path.resolve(__dirname, '../../test-results');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'live-role-audit-report.json');
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2), 'utf8');

  console.log(`\nReport written to: ${outFile}`);
  if (anyRateLimits) {
    console.log('NOTE: HTTP 429 rate-limit responses were encountered. Wait 15 min and re-run with --roles in two batches:');
    console.log('  Batch 1: --roles superadmin,collegeAdmin,accountant,librarian');
    console.log('  Batch 2: --roles warden,transport,faculty,student,parent');
  }
  if (anyFailures) process.exitCode = 1;
}

function locationEndsWithLogin(url) {
  return sanitizePath(url).endsWith('/login.html');
}

run().catch((err) => {
  console.error('auditLiveRoles failed:', err.message);
  process.exit(1);
});
