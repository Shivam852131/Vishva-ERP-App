# Endpoint triage — every endpoint has a recorded decision

> FUNC-011 / Q5 (Phase 6.2). **Generated** by `node scripts/gen-endpoint-triage.js` —
> edit `scripts/endpoint-decisions.json`, never this file. The gate
> `backend/tests/endpoint-triage.test.js` recomputes the live enumeration + caller
> scan and fails if this table is stale, incomplete, or has an invalid decision.
> **No endpoint was deleted in this change** — `remove-candidate` is a recorded
> decision for a later, separately-reviewed change.

## Method

- **Endpoints**: live Express router stack of `createApp()` (`app._router.stack`,
  nested routers walked with their mount path) — the audit's own method, not grep.
- **Callers**: static scan of `frontend/app/**` + `frontend/src/**`. The first
  argument of every `api(` / `apiWithToken(` / `apiUrl(` / `useFetch(` / `mutate(`
  call is parsed *structurally*, so string literals, template literals, ternary
  paths (`useFetch(cond ? '/x' : null)`), concatenation (`'/x/' + id`), path
  variables (`const auditPath = cond ? '/x?…' : null` → `useFetch(auditPath)`,
  resolved per file) and file-local `const { mutate: NAME } =
  useMutate(defaultPath)` wrappers all count.
- **Coverage** is segment-shape matching, not prefix matching: a call segment
  must equal the route segment (or fill a `:param`), so `/attendance/${id}/sessions`
  covers `/attendance/:id/sessions` but **not** `/attendance/export`.
- **Caveats**: coverage is path-level, not method-level (a POST call counts the
  path for all methods); paths computed inside helpers (e.g. a query builder that
  returns `/attendance/history?…`) are resolved only when the helper's literal is
  visible at the call site — see the `keep` notes for the handful of endpoints
  reached that way or by an external caller (webhooks, OAuth, health probes).

## Summary

| Endpoints | Called | Uncalled | wire-up | defer | remove-candidate | keep (external) |
|---|---|---|---|---|---|---|
| 370 | 307 | 63 | 38 | 10 | 9 | 6 |

## Decision legend

| Decision | Meaning |
|---|---|
| `keep` | Has a frontend caller today (evidence in the table), **or** a caller named in the note that the static scan cannot see: an external/system caller (webhooks, OAuth redirects, health probes) or a path computed inside a helper (file:line in the note). |
| `wire-up` | Uncalled, but the capability is wanted by the product — scheduled for a future screen/flow; recorded here so it cannot be forgotten or deleted by mistake. |
| `defer` | Uncalled, and wiring it needs a product/config decision first (external credentials, permissions, or a feature not yet scoped). |
| `remove-candidate` | Uncalled, and decided to be **deleted in a later change** (debug, dead experiment, superseded legacy path). Recorded only — nothing is removed in 6.2. |

## Triage

| # | Method | Path | Frontend caller | Decision | Note |
|---|---|---|---|---|---|
| 1 | GET | `/` | **no** | `keep` | root discovery route (app.js:77) — called by uptime probes and API discovery, never by the app |
| 2 | GET | `/api/academic/assignments` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:101 (+1 more) |
| 3 | POST | `/api/academic/assignments` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:101 (+1 more) |
| 4 | DELETE | `/api/academic/assignments/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:101 (+2 more) |
| 5 | PUT | `/api/academic/assignments/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:101 (+2 more) |
| 6 | GET | `/api/academic/branches` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:67 (+2 more) |
| 7 | POST | `/api/academic/branches` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:67 (+2 more) |
| 8 | PUT | `/api/academic/branches/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-management.tsx:270 (+1 more) |
| 9 | GET | `/api/academic/enrollments` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:129 (+1 more) |
| 10 | POST | `/api/academic/enrollments` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:129 (+1 more) |
| 11 | DELETE | `/api/academic/enrollments/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:396 |
| 12 | POST | `/api/academic/enrollments/promote` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:373 |
| 13 | POST | `/api/academic/enrollments/subjects` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:323 |
| 14 | GET | `/api/academic/programs` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:66 (+2 more) |
| 15 | POST | `/api/academic/programs` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:66 (+2 more) |
| 16 | PUT | `/api/academic/programs/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-management.tsx:236 (+1 more) |
| 17 | GET | `/api/academic/sections` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:68 (+2 more) |
| 18 | POST | `/api/academic/sections` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:68 (+2 more) |
| 19 | PUT | `/api/academic/sections/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-management.tsx:313 (+1 more) |
| 20 | GET | `/api/academic/sessions` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:65 (+2 more) |
| 21 | POST | `/api/academic/sessions` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:65 (+2 more) |
| 22 | PUT | `/api/academic/sessions/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-management.tsx:188 (+1 more) |
| 23 | GET | `/api/academic/settings` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:72 (+1 more) |
| 24 | PUT | `/api/academic/settings` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:72 (+1 more) |
| 25 | GET | `/api/academic/subjects` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:69 (+2 more) |
| 26 | POST | `/api/academic/subjects` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:69 (+2 more) |
| 27 | PUT | `/api/academic/subjects/:id` | yes | `keep` | called from frontend/app/(college_admin)/academic-management.tsx:124 (+2 more) |
| 28 | GET | `/api/admin/attendance/live/:sid` | yes | `keep` | called from frontend/app/attendance-live-advanced.tsx:223 |
| 29 | POST | `/api/admin/attendance/override/:sid` | yes | `keep` | called from frontend/app/attendance-live-advanced.tsx:288 |
| 30 | GET | `/api/admin/audit-log/` | **no** | `wire-up` | super-admin audit-log screen; router mounted at app.js:143 but no screen consumes it yet |
| 31 | POST | `/api/admin/courses` | **no** | `remove-candidate` | array-path alias of POST /courses in the same handler (academics.js:175); frontend uses /courses — remove the alias in a reviewed change |
| 32 | DELETE | `/api/admin/courses/:id` | **no** | `remove-candidate` | array-path alias of DELETE /courses/:id in the same handler (academics.js:251); frontend uses /courses/:id |
| 33 | PUT | `/api/admin/courses/:id` | **no** | `remove-candidate` | array-path alias of PUT /courses/:id in the same handler (academics.js:207); frontend uses /courses/:id |
| 34 | POST | `/api/admin/notifications/absentees` | yes | `keep` | called from frontend/app/attendance-live-advanced.tsx:262 |
| 35 | GET | `/api/admin/users/` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:70 (+9 more) |
| 36 | POST | `/api/admin/users/` | yes | `keep` | called from frontend/app/(college_admin)/academic-enrollment.tsx:70 (+9 more) |
| 37 | DELETE | `/api/admin/users/:id` | yes | `keep` | called from frontend/src/screens/admin/UserFormModal.tsx:69 (+2 more) |
| 38 | PUT | `/api/admin/users/:id` | yes | `keep` | called from frontend/src/screens/admin/UserFormModal.tsx:69 (+2 more) |
| 39 | POST | `/api/admin/users/:id/toggle-status` | yes | `keep` | called from frontend/src/screens/admin/UserFormModal.tsx:69 (+4 more) |
| 40 | POST | `/api/admin/users/bulk-import` | yes | `keep` | called from frontend/src/screens/admin/BulkImportModal.tsx:41 |
| 41 | GET | `/api/admin/users/emails` | **no** | `wire-up` | email typeahead for the admin create/invite-user form; route ready (admin-users.js:46), no screen consumes it |
| 42 | GET | `/api/admission/admin/list` | **no** | `wire-up` | admission review queue for admins (admission.js:90); the applicant list screen is not built yet |
| 43 | POST | `/api/admission/admin/update-status` | **no** | `wire-up` | approve/reject action for the admission review queue (admission.js:107); pairs with admin/list |
| 44 | POST | `/api/admission/apply` | yes | `keep` | called from frontend/app/admission.tsx:44 |
| 45 | GET | `/api/admission/status` | **no** | `wire-up` | applicant-side status check after apply (admission.js:53); apply flow has no status screen yet |
| 46 | POST | `/api/ai/academic-advisor` | **no** | `defer` | advisor chat needs its UX/prompt scope decided first; wiring deferred until the advisor screen is designed |
| 47 | POST | `/api/ai/chat` | yes | `keep` | called from frontend/app/(parent)/ai.tsx:55 |
| 48 | POST | `/api/ai/chat/stream` | yes | `keep` | called from frontend/src/ai-stream.ts:109 |
| 49 | POST | `/api/ai/check-assignment` | yes | `keep` | called from frontend/app/assignment-checker.tsx:50 |
| 50 | POST | `/api/ai/doubt-solver` | yes | `keep` | called from frontend/src/screens/ai/ChatTab.tsx:319 |
| 51 | GET | `/api/ai/insights` | yes | `keep` | called from frontend/app/report-card.tsx:18 |
| 52 | GET | `/api/ai/interview-questions` | yes | `keep` | called from frontend/app/interview-practice.tsx:52 |
| 53 | GET | `/api/ai/performance-insights` | **no** | `wire-up` | insights panel for the student AI/report screens; sibling /ai/check-assignment is already wired |
| 54 | GET | `/api/ai/providers` | **no** | `defer` | LLM provider config listing — needs an admin AI-settings product decision before any screen consumes it |
| 55 | GET | `/api/ai/sessions` | yes | `keep` | called from frontend/app/(student)/ai.tsx:277 (+1 more) |
| 56 | GET | `/api/ai/sessions/:id/messages` | yes | `keep` | called from frontend/src/screens/ai/ChatTab.tsx:243 |
| 57 | GET | `/api/ai/stats` | yes | `keep` | called from frontend/app/(student)/ai.tsx:276 |
| 58 | POST | `/api/ai/study-plan` | yes | `keep` | called from frontend/src/screens/ai/PlannerTab.tsx:61 |
| 59 | GET | `/api/ai/study-plans` | yes | `keep` | called from frontend/app/study-planner.tsx:29 (+1 more) |
| 60 | DELETE | `/api/ai/study-plans/:id` | yes | `keep` | called from frontend/src/screens/ai/PlannerTab.tsx:95 |
| 61 | POST | `/api/ai/study-plans/:id/toggle` | yes | `keep` | called from frontend/src/screens/ai/PlannerTab.tsx:79 (+1 more) |
| 62 | POST | `/api/ai/study-recommendations` | **no** | `wire-up` | study-plan recommendations feed for the student AI screen; API exists, feature not surfaced |
| 63 | GET | `/api/ai/submissions` | yes | `keep` | called from frontend/app/assignment-checker.tsx:28 |
| 64 | GET | `/api/analytics/admin` | yes | `keep` | called from frontend/app/(college_admin)/dashboard.tsx:25 (+3 more) |
| 65 | GET | `/api/analytics/faculty` | yes | `keep` | called from frontend/app/(faculty)/dashboard.tsx:51 (+1 more) |
| 66 | GET | `/api/analytics/student` | yes | `keep` | called from frontend/app/(student)/dashboard.tsx:27 |
| 67 | GET | `/api/announcements` | yes | `keep` | called from frontend/app/(college_admin)/dashboard.tsx:26 (+1 more) |
| 68 | POST | `/api/announcements` | yes | `keep` | called from frontend/app/(college_admin)/dashboard.tsx:26 (+1 more) |
| 69 | GET | `/api/assessments/` | yes | `keep` | called from frontend/app/(college_admin)/assessments-admin.tsx:16 (+2 more) |
| 70 | POST | `/api/assessments/` | yes | `keep` | called from frontend/app/(college_admin)/assessments-admin.tsx:16 (+2 more) |
| 71 | DELETE | `/api/assessments/:id` | yes | `keep` | called from frontend/app/(college_admin)/assessments-admin.tsx:80 |
| 72 | POST | `/api/assessments/:id/start` | yes | `keep` | called from frontend/app/(college_admin)/assessments-admin.tsx:80 (+1 more) |
| 73 | GET | `/api/assessments/attempts/:attemptId` | yes | `keep` | called from frontend/app/assessment-attempt.tsx:267 |
| 74 | POST | `/api/assessments/attempts/:attemptId/abandon` | yes | `keep` | called from frontend/app/assessment-attempt.tsx:267 |
| 75 | POST | `/api/assessments/attempts/:attemptId/answer` | yes | `keep` | called from frontend/app/assessment-attempt.tsx:267 (+1 more) |
| 76 | POST | `/api/assessments/attempts/:attemptId/submit` | yes | `keep` | called from frontend/app/assessment-attempt.tsx:241 (+1 more) |
| 77 | GET | `/api/assessments/history` | yes | `keep` | called from frontend/app/(college_admin)/assessments-admin.tsx:17 (+1 more) |
| 78 | GET | `/api/assessments/leaderboard` | yes | `keep` | called from frontend/app/(college_admin)/assessments-admin.tsx:18 (+1 more) |
| 79 | GET | `/api/assets` | yes | `keep` | called from frontend/app/assets.tsx:23 |
| 80 | GET | `/api/assignments` | yes | `keep` | called from frontend/app/(faculty)/assignments.tsx:30 (+2 more) |
| 81 | POST | `/api/assignments` | yes | `keep` | called from frontend/app/(faculty)/assignments.tsx:30 (+2 more) |
| 82 | DELETE | `/api/assignments/:id` | **no** | `wire-up` | assignment delete — the faculty assignment screen only creates/submits today |
| 83 | PUT | `/api/assignments/:id` | **no** | `wire-up` | assignment edit — same faculty screen; create path is wired but edit is not |
| 84 | GET | `/api/assignments/:id/submissions` | **no** | `wire-up` | per-assignment submissions drill-down for faculty; screens list assignments only |
| 85 | POST | `/api/assignments/:id/submit` | yes | `keep` | called from frontend/app/(student)/assignments.tsx:44 |
| 86 | GET | `/api/attendance/analytics` | yes | `keep` | called from frontend/app/attendance-advanced.tsx:44 (+1 more) |
| 87 | POST | `/api/attendance/batch-upload` | **no** | `wire-up` | CSV bulk attendance import (attendance-analytics.js:417); no importer UI exists yet |
| 88 | GET | `/api/attendance/certificate` | **no** | `wire-up` | student attendance certificate download (attendance-analytics.js:479); history screen exports only CSV/PDF |
| 89 | POST | `/api/attendance/checkin` | yes | `keep` | called from frontend/app/attendance-advanced.tsx:134 (+7 more) |
| 90 | GET | `/api/attendance/course-report` | **no** | `wire-up` | per-course report for faculty (attendance.js:716); analytics screens use /attendance/reports instead |
| 91 | GET | `/api/attendance/daily` | yes | `keep` | called from frontend/app/(college_admin)/attendance.tsx:75 (+1 more) |
| 92 | GET | `/api/attendance/export` | **no** | `wire-up` | student's own attendance export (attendance-analytics.js:543); student screens call /attendance/me only |
| 93 | GET | `/api/attendance/faculty/course/:courseId` | yes | `keep` | called from frontend/app/faculty-attendance-course.tsx:120 |
| 94 | GET | `/api/attendance/faculty/overview` | yes | `keep` | called from frontend/app/faculty-attendance.tsx:123 |
| 95 | GET | `/api/attendance/heatmap` | **no** | `wire-up` | student attendance heatmap (attendance-analytics.js:150); attendance-advanced screen has no heatmap view yet |
| 96 | GET | `/api/attendance/history` | **no** | `keep` | helper-computed path: historyPath() at attendance-history.tsx:87, called at :159 (list) and :204 (exports) — no literal at the call site for the scanner |
| 97 | GET | `/api/attendance/history/export` | **no** | `wire-up` | attendance-history.tsx:204 exports via /attendance/history?format= which ignores format (attendance.js:1813) — repoint exportFile() at this route |
| 98 | POST | `/api/attendance/leave-request` | yes | `keep` | called from frontend/app/(parent)/attendance.tsx:149 (+3 more) |
| 99 | POST | `/api/attendance/leave-request/:id/action` | yes | `keep` | called from frontend/app/leave-management.tsx:187 (+1 more) |
| 100 | GET | `/api/attendance/leave-requests` | yes | `keep` | called from frontend/app/(parent)/attendance.tsx:92 (+1 more) |
| 101 | GET | `/api/attendance/live` | yes | `keep` | called from frontend/app/(college_admin)/attendance.tsx:74 |
| 102 | GET | `/api/attendance/me` | yes | `keep` | called from frontend/app/(parent)/attendance.tsx:84 (+3 more) |
| 103 | POST | `/api/attendance/notify-absentees` | **no** | `remove-candidate` | duplicate of POST /admin/notifications/absentees (attendance-analytics.js:737) — same absent-student push, same roles; frontend uses the latter (attendance.tsx:81) |
| 104 | GET | `/api/attendance/records/audit` | yes | `keep` | called from frontend/app/faculty-attendance-course.tsx:133 |
| 105 | PATCH | `/api/attendance/records/correct` | yes | `keep` | called from frontend/app/faculty-attendance-course.tsx:185 |
| 106 | GET | `/api/attendance/reports` | yes | `keep` | called from frontend/app/(college_admin)/attendance.tsx:76 (+1 more) |
| 107 | POST | `/api/attendance/sessions` | yes | `keep` | called from frontend/app/(faculty)/classes.tsx:95 (+1 more) |
| 108 | GET | `/api/attendance/sessions/:id` | yes | `keep` | called from frontend/app/session.tsx:18 |
| 109 | POST | `/api/attendance/sessions/:id/close` | yes | `keep` | called from frontend/app/(faculty)/classes.tsx:114 (+2 more) |
| 110 | POST | `/api/attendance/sessions/:id/override` | yes | `keep` | called from frontend/app/session.tsx:18 |
| 111 | GET | `/api/attendance/sessions/active` | yes | `keep` | called from frontend/app/attendance-advanced.tsx:47 (+1 more) |
| 112 | GET | `/api/attendance/sessions/mine` | yes | `keep` | called from frontend/app/(faculty)/classes.tsx:70 |
| 113 | GET | `/api/attendance/trends` | **no** | `wire-up` | student attendance trends chart (attendance-analytics.js:191); no screen consumes it yet |
| 114 | POST | `/api/auth/google` | **no** | `defer` | native idToken sign-in alternative — app standardised on the WebView flow (/auth/google/start); revisit only if the native SDK is adopted |
| 115 | GET | `/api/auth/google/callback` | **no** | `keep` | Google OAuth redirect target (auth.js:209) — caller is Google's servers, reached via the WebView flow started in GoogleSignInWebView.tsx:40 |
| 116 | GET | `/api/auth/google/start` | **no** | `keep` | loaded as the WebView start URL in GoogleSignInWebView.tsx:40 (raw uri, not an api() call); its redirect lands on /auth/google/callback |
| 117 | POST | `/api/auth/login` | yes | `keep` | called from frontend/src/providers/AuthContext.tsx:51 |
| 118 | GET | `/api/auth/me` | yes | `keep` | called from frontend/src/providers/AuthContext.tsx:31 (+1 more) |
| 119 | PUT | `/api/auth/profile` | yes | `keep` | called from frontend/app/edit-profile.tsx:63 |
| 120 | POST | `/api/auth/register` | yes | `keep` | called from frontend/src/providers/AuthContext.tsx:61 |
| 121 | POST | `/api/auth/send-otp` | yes | `keep` | called from frontend/app/phone-login.tsx:95 (+1 more) |
| 122 | POST | `/api/auth/verify-otp` | yes | `keep` | called from frontend/app/phone-login.tsx:119 |
| 123 | GET | `/api/canteen/menu` | yes | `keep` | called from frontend/app/canteen.tsx:23 |
| 124 | POST | `/api/canteen/order` | yes | `keep` | called from frontend/app/canteen.tsx:87 |
| 125 | GET | `/api/canteen/orders` | yes | `keep` | called from frontend/app/canteen.tsx:25 |
| 126 | GET | `/api/canteen/wallet` | yes | `keep` | called from frontend/app/canteen.tsx:24 |
| 127 | POST | `/api/canteen/wallet/topup` | yes | `keep` | called from frontend/app/canteen.tsx:103 |
| 128 | POST | `/api/canteen/wallet/topup/verify` | yes | `keep` | called from frontend/app/canteen.tsx:127 |
| 129 | GET | `/api/career/dashboard` | yes | `keep` | called from frontend/app/(college_admin)/career-hub.tsx:45 (+1 more) |
| 130 | POST | `/api/chat/messages` | yes | `keep` | called from frontend/app/chat.tsx:59 |
| 131 | GET | `/api/chat/messages/:userId` | yes | `keep` | called from frontend/app/chat.tsx:28 |
| 132 | GET | `/api/chat/users` | yes | `keep` | called from frontend/app/chat.tsx:17 |
| 133 | GET | `/api/classrooms` | yes | `keep` | called from frontend/app/(college_admin)/attendance.tsx:72 (+1 more) |
| 134 | POST | `/api/classrooms` | yes | `keep` | called from frontend/app/(college_admin)/attendance.tsx:72 (+1 more) |
| 135 | DELETE | `/api/classrooms/:id` | **no** | `wire-up` | classroom delete — the college_admin attendance screen creates classrooms only |
| 136 | PUT | `/api/classrooms/:id` | **no** | `wire-up` | classroom edit — same screen; POST /classrooms is wired, edit/delete are not |
| 137 | POST | `/api/college-payments/create-order` | **no** | `defer` | platform-to-college billing flow needs a product/payment-config decision; admin payments screen uses /fees/* today |
| 138 | GET | `/api/college-payments/history` | **no** | `defer` | billing history for the same unscoped platform-payments flow (create-order); deferred pending that product decision |
| 139 | GET | `/api/college-payments/stats` | **no** | `defer` | billing stats for the same unscoped platform-payments flow (create-order); deferred pending that product decision |
| 140 | POST | `/api/college-payments/verify` | **no** | `defer` | payment verification for the same unscoped platform-payments flow (create-order); deferred pending that product decision |
| 141 | GET | `/api/colleges` | yes | `keep` | called from frontend/app/(super_admin)/colleges.tsx:12 (+5 more) |
| 142 | POST | `/api/colleges` | yes | `keep` | called from frontend/app/(super_admin)/colleges.tsx:12 (+5 more) |
| 143 | DELETE | `/api/colleges/:id` | yes | `keep` | called from frontend/app/(super_admin)/colleges.tsx:46 (+1 more) |
| 144 | PUT | `/api/colleges/:id` | yes | `keep` | called from frontend/app/(super_admin)/colleges.tsx:46 (+1 more) |
| 145 | GET | `/api/courses` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:36 (+7 more) |
| 146 | POST | `/api/courses` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:36 (+7 more) |
| 147 | DELETE | `/api/courses/:id` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:135 (+1 more) |
| 148 | PUT | `/api/courses/:id` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:135 (+1 more) |
| 149 | GET | `/api/dashboard/admin` | yes | `keep` | called from frontend/app/(college_admin)/dashboard.tsx:24 (+4 more) |
| 150 | GET | `/api/dashboard/faculty` | yes | `keep` | called from frontend/app/(faculty)/dashboard.tsx:49 |
| 151 | GET | `/api/dashboard/parent` | yes | `keep` | called from frontend/app/(parent)/ai.tsx:27 (+2 more) |
| 152 | GET | `/api/dashboard/student` | yes | `keep` | called from frontend/app/(student)/dashboard.tsx:24 |
| 153 | GET | `/api/events` | yes | `keep` | called from frontend/app/events.tsx:12 |
| 154 | GET | `/api/exam-prep/attempts/:aid` | yes | `keep` | called from frontend/app/exam-prep-attempt.tsx:67 (+1 more) |
| 155 | POST | `/api/exam-prep/attempts/:aid/answer` | yes | `keep` | called from frontend/app/exam-prep-attempt.tsx:67 (+2 more) |
| 156 | GET | `/api/exam-prep/attempts/:aid/result` | yes | `keep` | called from frontend/app/exam-prep-attempt.tsx:67 (+1 more) |
| 157 | POST | `/api/exam-prep/attempts/:aid/submit` | yes | `keep` | called from frontend/app/exam-prep-attempt.tsx:67 (+2 more) |
| 158 | GET | `/api/exam-prep/bookmarks` | yes | `keep` | called from frontend/app/exam-prep-bookmarks.tsx:90 (+4 more) |
| 159 | POST | `/api/exam-prep/bookmarks` | yes | `keep` | called from frontend/app/exam-prep-bookmarks.tsx:90 (+4 more) |
| 160 | DELETE | `/api/exam-prep/bookmarks/:qid` | yes | `keep` | called from frontend/app/exam-prep-bookmarks.tsx:101 (+1 more) |
| 161 | GET | `/api/exam-prep/dashboard` | yes | `keep` | called from frontend/app/exam-prep-dashboard.tsx:131 |
| 162 | POST | `/api/exam-prep/extract-image` | yes | `keep` | called from frontend/app/exam-prep-question-manager.tsx:240 |
| 163 | POST | `/api/exam-prep/generate-ai` | yes | `keep` | called from frontend/app/exam-prep-question-manager.tsx:258 |
| 164 | GET | `/api/exam-prep/my-attempts` | yes | `keep` | called from frontend/app/exam-prep-dashboard.tsx:135 |
| 165 | GET | `/api/exam-prep/practice/:sid` | yes | `keep` | called from frontend/app/exam-prep-practice.tsx:75 |
| 166 | POST | `/api/exam-prep/practice/:sid/answer` | yes | `keep` | called from frontend/app/exam-prep-practice.tsx:75 (+2 more) |
| 167 | POST | `/api/exam-prep/practice/:sid/submit` | yes | `keep` | called from frontend/app/exam-prep-practice.tsx:75 (+1 more) |
| 168 | POST | `/api/exam-prep/practice/start` | yes | `keep` | called from frontend/app/exam-prep-practice.tsx:128 |
| 169 | GET | `/api/exam-prep/questions` | yes | `keep` | called from frontend/app/exam-prep-question-bank.tsx:155 (+2 more) |
| 170 | POST | `/api/exam-prep/questions` | yes | `keep` | called from frontend/app/exam-prep-question-bank.tsx:155 (+2 more) |
| 171 | DELETE | `/api/exam-prep/questions/:id` | yes | `keep` | called from frontend/app/exam-prep-question-bank.tsx:196 |
| 172 | PATCH | `/api/exam-prep/questions/:id` | yes | `keep` | called from frontend/app/exam-prep-question-bank.tsx:196 |
| 173 | POST | `/api/exam-prep/questions/bulk` | yes | `keep` | called from frontend/app/exam-prep-question-manager.tsx:306 (+1 more) |
| 174 | GET | `/api/exam-prep/questions/stats` | yes | `keep` | called from frontend/app/exam-prep-question-bank.tsx:156 |
| 175 | POST | `/api/exam-prep/questions/upload` | yes | `keep` | called from frontend/app/exam-prep-question-manager.tsx:522 |
| 176 | GET | `/api/exam-prep/quizzes` | yes | `keep` | called from frontend/app/exam-prep-quiz-builder.tsx:261 (+1 more) |
| 177 | POST | `/api/exam-prep/quizzes` | yes | `keep` | called from frontend/app/exam-prep-quiz-builder.tsx:261 (+1 more) |
| 178 | DELETE | `/api/exam-prep/quizzes/:id` | yes | `keep` | called from frontend/app/exam-prep-quiz-builder.tsx:132 (+1 more) |
| 179 | GET | `/api/exam-prep/quizzes/:id` | yes | `keep` | called from frontend/app/exam-prep-quiz-builder.tsx:132 (+1 more) |
| 180 | PATCH | `/api/exam-prep/quizzes/:id` | yes | `keep` | called from frontend/app/exam-prep-quiz-builder.tsx:132 (+1 more) |
| 181 | GET | `/api/exam-prep/quizzes/:id/analytics` | yes | `keep` | called from frontend/app/exam-prep-quiz-builder.tsx:132 (+2 more) |
| 182 | POST | `/api/exam-prep/quizzes/:id/schedule` | yes | `keep` | called from frontend/app/exam-prep-quiz-builder.tsx:132 (+1 more) |
| 183 | POST | `/api/exam-prep/quizzes/:id/start` | yes | `keep` | called from frontend/app/exam-prep-attempt.tsx:75 (+3 more) |
| 184 | GET | `/api/exam-prep/recommendations` | **no** | `wire-up` | recommendations feed beside the wired /exam-prep/quizzes (exams.tsx:44); screen lists quizzes only |
| 185 | GET | `/api/exams` | yes | `keep` | called from frontend/app/exams.tsx:38 |
| 186 | DELETE | `/api/exams/:id` | **no** | `wire-up` | exam delete — the faculty exam-generator screen only creates exams |
| 187 | PUT | `/api/exams/:id` | **no** | `wire-up` | exam edit — same exam-generator screen; create is wired, edit is not |
| 188 | GET | `/api/exams/:id/hall-ticket` | **no** | `wire-up` | one examinee's ticket for an admin/faculty view; student flow uses /exams/my-hallticket (exams.tsx:40) |
| 189 | POST | `/api/exams/generate` | yes | `keep` | called from frontend/app/(faculty)/exam-generator.tsx:119 |
| 190 | POST | `/api/face/blink-report` | yes | `keep` | called from frontend/app/face-enroll.tsx:325 |
| 191 | POST | `/api/face/enroll` | yes | `keep` | called from frontend/app/face-enroll.tsx:415 |
| 192 | DELETE | `/api/face/profile` | yes | `keep` | called from frontend/app/(student)/profile.tsx:36 (+2 more) |
| 193 | GET | `/api/face/profile` | yes | `keep` | called from frontend/app/(student)/profile.tsx:36 (+2 more) |
| 194 | POST | `/api/face/verify` | yes | `keep` | called from frontend/app/face-enroll.tsx:440 |
| 195 | GET | `/api/fees` | **no** | `remove-candidate` | college-wide fee list without an admin role check — superseded by GET /fees/all (fees.js:299, admin-scoped); no caller |
| 196 | POST | `/api/fees` | **no** | `remove-candidate` | same insert as POST /fees/create with userId/dueDate body names (fees.js:85 vs :316); frontend uses /fees/create |
| 197 | POST | `/api/fees/:id/remind` | yes | `keep` | called from frontend/app/(college_admin)/payments.tsx:87 (+1 more) |
| 198 | GET | `/api/fees/all` | yes | `keep` | called from frontend/app/(college_admin)/payments.tsx:35 (+1 more) |
| 199 | POST | `/api/fees/create` | yes | `keep` | called from frontend/app/(college_admin)/payments.tsx:117 |
| 200 | GET | `/api/fees/me` | yes | `keep` | called from frontend/app/fees.tsx:35 |
| 201 | GET | `/api/fees/my` | **no** | `remove-candidate` | byte-identical duplicate of GET /fees/me (fees.js:46-64 vs :26-44); frontend uses /fees/me |
| 202 | POST | `/api/fees/pay` | yes | `keep` | called from frontend/app/fees.tsx:54 |
| 203 | GET | `/api/fees/payments/all` | **no** | `wire-up` | full transaction list for the admin payments screen (fees.js:414); screen currently shows receipts via /fees/receipts only |
| 204 | GET | `/api/fees/receipts` | yes | `keep` | called from frontend/app/(college_admin)/payments.tsx:34 (+1 more) |
| 205 | GET | `/api/fees/reminders` | **no** | `wire-up` | reminder history listing (fees.js:387) for a fee-reminders panel; only the single /fees/:id/remind action is wired |
| 206 | POST | `/api/fees/verify` | yes | `keep` | called from frontend/app/fees.tsx:77 |
| 207 | GET | `/api/gate-passes` | yes | `keep` | called from frontend/app/hostel.tsx:115 (+1 more) |
| 208 | POST | `/api/gate-passes` | yes | `keep` | called from frontend/app/hostel.tsx:115 (+1 more) |
| 209 | POST | `/api/gate-passes/:id/approve` | yes | `keep` | called from frontend/app/hostel.tsx:319 |
| 210 | POST | `/api/gate-passes/:id/reject` | yes | `keep` | called from frontend/app/hostel.tsx:319 |
| 211 | GET | `/api/gatepass/all` | **no** | `remove-candidate` | legacy admin list superseded by role-aware GET /gate-passes (campus.js:892) over the same gate_passes collection; no caller |
| 212 | POST | `/api/gatepass/approve` | **no** | `remove-candidate` | body-based approve/reject superseded by POST /gate-passes/:id/approve/reject (campus.js:1000/1018), same fields; hostel.tsx uses the :id form |
| 213 | GET | `/api/gatepass/my-passes` | yes | `keep` | called from frontend/app/gatepass.tsx:19 |
| 214 | POST | `/api/gatepass/request` | yes | `keep` | called from frontend/app/gatepass.tsx:33 |
| 215 | POST | `/api/gatepass/verify` | **no** | `wire-up` | QR scan/verify side of the gate-pass flow (gatepass.js:111); no scanner screen exists yet |
| 216 | GET | `/api/generated-exams` | yes | `keep` | called from frontend/app/(faculty)/exam-generator.tsx:46 |
| 217 | POST | `/api/google/meet/link` | yes | `keep` | called from frontend/app/live-class.tsx:188 (+1 more) |
| 218 | POST | `/api/google/sheets/connect` | yes | `keep` | called from frontend/app/(college_admin)/google-settings.tsx:80 |
| 219 | POST | `/api/google/sheets/disable` | yes | `keep` | called from frontend/app/(college_admin)/google-settings.tsx:120 |
| 220 | POST | `/api/google/sheets/enable` | yes | `keep` | called from frontend/app/(college_admin)/google-settings.tsx:120 |
| 221 | POST | `/api/google/sheets/sync-now` | yes | `keep` | called from frontend/app/(college_admin)/google-settings.tsx:110 |
| 222 | GET | `/api/google/status` | yes | `keep` | called from frontend/app/(college_admin)/google-settings.tsx:53 |
| 223 | GET | `/api/grievances` | yes | `keep` | called from frontend/app/complaints.tsx:30 (+4 more) |
| 224 | POST | `/api/grievances` | yes | `keep` | called from frontend/app/complaints.tsx:30 (+4 more) |
| 225 | POST | `/api/grievances/:id/respond` | **no** | `wire-up` | staff reply on a complaint thread (campus.js:801); hostel.tsx only changes status via /grievances/:id/status |
| 226 | PUT | `/api/grievances/:id/status` | yes | `keep` | called from frontend/app/hostel.tsx:354 |
| 227 | GET | `/api/hostel/allocations` | yes | `keep` | called from frontend/app/hostel.tsx:114 |
| 228 | POST | `/api/hostel/allocations/:id/deallocate` | **no** | `wire-up` | hostel.tsx:275 calls /hostels/:id/deallocate which 404s — repoint handleDeallocate() at this route (campus.js:306) |
| 229 | POST | `/api/hostel/allocations/admin-assign` | yes | `keep` | called from frontend/app/hostel.tsx:249 |
| 230 | GET | `/api/hostel/stats` | **no** | `wire-up` | hostel occupancy stats for a dashboard card (campus.js); hostel.tsx lists hostels/allocations only |
| 231 | GET | `/api/hostels` | yes | `keep` | called from frontend/app/hostel.tsx:113 (+1 more) |
| 232 | POST | `/api/hostels` | yes | `keep` | called from frontend/app/hostel.tsx:113 (+1 more) |
| 233 | DELETE | `/api/hostels/:id` | yes | `keep` | called from frontend/app/hostel.tsx:214 (+1 more) |
| 234 | GET | `/api/hostels/:id` | yes | `keep` | called from frontend/app/hostel.tsx:214 (+1 more) |
| 235 | PUT | `/api/hostels/:id` | yes | `keep` | called from frontend/app/hostel.tsx:214 (+1 more) |
| 236 | POST | `/api/hostels/:id/allocate` | yes | `keep` | called from frontend/app/hostel.tsx:214 (+1 more) |
| 237 | POST | `/api/library/admin-issue` | yes | `keep` | called from frontend/app/library.tsx:239 |
| 238 | GET | `/api/library/all-issues` | yes | `keep` | called from frontend/app/library.tsx:99 |
| 239 | GET | `/api/library/books` | yes | `keep` | called from frontend/app/library.tsx:97 (+1 more) |
| 240 | POST | `/api/library/books` | yes | `keep` | called from frontend/app/library.tsx:97 (+1 more) |
| 241 | DELETE | `/api/library/books/:id` | yes | `keep` | called from frontend/app/library.tsx:180 (+1 more) |
| 242 | PUT | `/api/library/books/:id` | yes | `keep` | called from frontend/app/library.tsx:180 (+1 more) |
| 243 | POST | `/api/library/issue` | yes | `keep` | called from frontend/app/library.tsx:287 |
| 244 | GET | `/api/library/my-issues` | yes | `keep` | called from frontend/app/library.tsx:98 |
| 245 | POST | `/api/library/return/:issueId` | yes | `keep` | called from frontend/app/library.tsx:270 |
| 246 | GET | `/api/library/stats` | yes | `keep` | called from frontend/app/library.tsx:96 |
| 247 | GET | `/api/live-classes/` | yes | `keep` | called from frontend/app/live-classes.tsx:214 (+1 more) |
| 248 | POST | `/api/live-classes/` | yes | `keep` | called from frontend/app/live-classes.tsx:214 (+1 more) |
| 249 | DELETE | `/api/live-classes/:id` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+1 more) |
| 250 | GET | `/api/live-classes/:id` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+1 more) |
| 251 | PATCH | `/api/live-classes/:id` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+1 more) |
| 252 | GET | `/api/live-classes/:id/attendance` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+1 more) |
| 253 | POST | `/api/live-classes/:id/attendance/sync` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+1 more) |
| 254 | POST | `/api/live-classes/:id/end` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 255 | POST | `/api/live-classes/:id/hand` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 256 | POST | `/api/live-classes/:id/join` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 257 | POST | `/api/live-classes/:id/leave` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+3 more) |
| 258 | GET | `/api/live-classes/:id/meeting` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 259 | GET | `/api/live-classes/:id/messages` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+3 more) |
| 260 | POST | `/api/live-classes/:id/messages` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+3 more) |
| 261 | POST | `/api/live-classes/:id/polls` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 262 | POST | `/api/live-classes/:id/polls/:pollId/close` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 263 | POST | `/api/live-classes/:id/polls/:pollId/vote` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 264 | POST | `/api/live-classes/:id/questions` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 265 | POST | `/api/live-classes/:id/questions/:questionId/answer` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 266 | POST | `/api/live-classes/:id/questions/:questionId/upvote` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 267 | POST | `/api/live-classes/:id/start` | yes | `keep` | called from frontend/app/live-class.tsx:80 (+2 more) |
| 268 | POST | `/api/localshare/cleanup` | **no** | `defer` | ops maintenance for stale P2P sessions (localshare.js:735) — needs an admin tooling decision first |
| 269 | GET | `/api/localshare/history` | yes | `keep` | called from frontend/app/localshare-history.jsx:19 |
| 270 | GET | `/api/localshare/join/:code` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:62 |
| 271 | GET | `/api/localshare/metrics` | **no** | `defer` | localshare observability counters (localshare.js:704) — no metrics screen is scoped yet |
| 272 | GET | `/api/localshare/sessions` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:17 (+1 more) |
| 273 | POST | `/api/localshare/sessions` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:17 (+1 more) |
| 274 | DELETE | `/api/localshare/sessions/:id` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:36 (+2 more) |
| 275 | GET | `/api/localshare/sessions/:id` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:36 (+2 more) |
| 276 | POST | `/api/localshare/sessions/:id/downloads` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:36 (+3 more) |
| 277 | POST | `/api/localshare/sessions/:id/end` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:36 (+3 more) |
| 278 | POST | `/api/localshare/sessions/:id/feedback` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:36 (+3 more) |
| 279 | GET | `/api/localshare/sessions/:id/monitor` | yes | `keep` | called from frontend/app/localshare-active.jsx:41 (+3 more) |
| 280 | GET | `/api/localshare/sessions/:id/status` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:36 (+3 more) |
| 281 | GET | `/api/localshare/sessions/by-code/:code/status` | yes | `keep` | called from frontend/src/localshare/hooks/useLocalShare.js:36 |
| 282 | GET | `/api/maintenance` | yes | `keep` | called from frontend/app/assets.tsx:29 |
| 283 | GET | `/api/mentorship/connections` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:20 |
| 284 | PATCH | `/api/mentorship/connections/:id` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:77 |
| 285 | POST | `/api/mentorship/connections/:id/accept` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:70 (+1 more) |
| 286 | GET | `/api/mentorship/goals` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:22 (+2 more) |
| 287 | POST | `/api/mentorship/goals` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:22 (+2 more) |
| 288 | DELETE | `/api/mentorship/goals/:id` | yes | `keep` | called from frontend/app/mentorship.tsx:185 (+1 more) |
| 289 | PATCH | `/api/mentorship/goals/:id` | yes | `keep` | called from frontend/app/mentorship.tsx:185 (+1 more) |
| 290 | GET | `/api/mentorship/mentors` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:19 (+1 more) |
| 291 | GET | `/api/mentorship/mentors/:id` | yes | `keep` | called from frontend/app/mentorship.tsx:131 |
| 292 | POST | `/api/mentorship/mentors/:id/request` | yes | `keep` | called from frontend/app/mentorship.tsx:131 (+1 more) |
| 293 | GET | `/api/mentorship/overview` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:23 (+1 more) |
| 294 | GET | `/api/mentorship/sessions` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:21 (+3 more) |
| 295 | POST | `/api/mentorship/sessions` | yes | `keep` | called from frontend/app/(college_admin)/mentorship-admin.tsx:21 (+3 more) |
| 296 | PATCH | `/api/mentorship/sessions/:id` | yes | `keep` | called from frontend/app/mentorship.tsx:148 (+1 more) |
| 297 | POST | `/api/mentorship/sessions/:id/feedback` | yes | `keep` | called from frontend/app/mentorship.tsx:148 (+2 more) |
| 298 | GET | `/api/notes` | yes | `keep` | called from frontend/app/notes.tsx:88 (+1 more) |
| 299 | POST | `/api/notes` | yes | `keep` | called from frontend/app/notes.tsx:88 (+1 more) |
| 300 | DELETE | `/api/notes/:id` | **no** | `wire-up` | note delete — the notes screen only uploads via POST /notes |
| 301 | PUT | `/api/notes/:id` | **no** | `wire-up` | note edit — same notes screen; create is wired, update is not |
| 302 | GET | `/api/notifications` | yes | `keep` | called from frontend/app/(college_admin)/dashboard.tsx:28 (+6 more) |
| 303 | POST | `/api/notifications/read-all` | yes | `keep` | called from frontend/app/notifications.tsx:179 |
| 304 | POST | `/api/notifications/read/:id` | yes | `keep` | called from frontend/app/notifications.tsx:172 |
| 305 | DELETE | `/api/payment-config` | yes | `keep` | called from frontend/app/(college_admin)/payment-settings.tsx:23 (+2 more) |
| 306 | GET | `/api/payment-config` | yes | `keep` | called from frontend/app/(college_admin)/payment-settings.tsx:23 (+2 more) |
| 307 | POST | `/api/payment-config` | yes | `keep` | called from frontend/app/(college_admin)/payment-settings.tsx:23 (+2 more) |
| 308 | POST | `/api/payment-config/verify` | yes | `keep` | called from frontend/app/(college_admin)/payment-settings.tsx:60 |
| 309 | GET | `/api/placement/applications` | yes | `keep` | called from frontend/app/(college_admin)/placements.tsx:23 (+1 more) |
| 310 | GET | `/api/placement/applications/:id` | **no** | `wire-up` | application detail drill-down; the placement flow only lists/creates applications |
| 311 | PATCH | `/api/placement/applications/:id/status` | yes | `keep` | called from frontend/app/(college_admin)/placements.tsx:146 (+1 more) |
| 312 | POST | `/api/placement/applications/:id/withdraw` | yes | `keep` | called from frontend/app/placement.tsx:446 |
| 313 | GET | `/api/placement/drives` | yes | `keep` | called from frontend/app/(college_admin)/career-hub.tsx:47 (+3 more) |
| 314 | POST | `/api/placement/drives` | yes | `keep` | called from frontend/app/(college_admin)/career-hub.tsx:47 (+3 more) |
| 315 | DELETE | `/api/placement/drives/:id` | yes | `keep` | called from frontend/app/(college_admin)/placements.tsx:121 (+2 more) |
| 316 | GET | `/api/placement/drives/:id` | yes | `keep` | called from frontend/app/(college_admin)/placements.tsx:121 (+2 more) |
| 317 | PATCH | `/api/placement/drives/:id` | yes | `keep` | called from frontend/app/(college_admin)/placements.tsx:121 (+2 more) |
| 318 | POST | `/api/placement/drives/:id/apply` | yes | `keep` | called from frontend/app/(college_admin)/placements.tsx:121 (+3 more) |
| 319 | GET | `/api/placement/stats` | yes | `keep` | called from frontend/app/(college_admin)/career-hub.tsx:49 (+2 more) |
| 320 | GET | `/api/question-bank` | yes | `keep` | called from frontend/app/(faculty)/exam-generator.tsx:45 (+1 more) |
| 321 | POST | `/api/question-bank` | yes | `keep` | called from frontend/app/(faculty)/exam-generator.tsx:45 (+1 more) |
| 322 | DELETE | `/api/question-bank/:id` | yes | `keep` | called from frontend/app/(faculty)/exam-generator.tsx:106 |
| 323 | POST | `/api/question-bank/generate` | yes | `keep` | called from frontend/app/(faculty)/question-paper.tsx:89 |
| 324 | GET | `/api/question-bank/stats` | yes | `keep` | called from frontend/app/(faculty)/exam-generator.tsx:47 |
| 325 | GET | `/api/question-bank/subjects` | yes | `keep` | called from frontend/app/(faculty)/exam-generator.tsx:44 (+1 more) |
| 326 | GET | `/api/reminders` | yes | `keep` | called from frontend/app/(student)/dashboard.tsx:26 (+1 more) |
| 327 | GET | `/api/reports/transcript` | yes | `keep` | called from frontend/app/report-card.tsx:97 |
| 328 | GET | `/api/results/me` | yes | `keep` | called from frontend/app/report-card.tsx:17 (+2 more) |
| 329 | GET | `/api/schedules` | yes | `keep` | called from frontend/app/(college_admin)/attendance.tsx:73 (+3 more) |
| 330 | POST | `/api/schedules` | yes | `keep` | called from frontend/app/(college_admin)/attendance.tsx:73 (+3 more) |
| 331 | DELETE | `/api/schedules/:id` | **no** | `wire-up` | schedule delete — the college_admin attendance screen creates schedules only |
| 332 | GET | `/api/skills/analytics` | **no** | `wire-up` | skills analytics panel for the skill-admin screen (skill-admin.tsx:18 fetches /skills/catalog only) |
| 333 | GET | `/api/skills/career-matches` | yes | `keep` | called from frontend/app/(college_admin)/skill-admin.tsx:21 (+1 more) |
| 334 | GET | `/api/skills/career-recommendations` | yes | `keep` | called from frontend/app/career-advisor.tsx:46 |
| 335 | GET | `/api/skills/catalog` | yes | `keep` | called from frontend/app/(college_admin)/assessments-admin.tsx:19 (+2 more) |
| 336 | POST | `/api/skills/certifications` | yes | `keep` | called from frontend/app/(college_admin)/skill-admin.tsx:80 (+1 more) |
| 337 | DELETE | `/api/skills/certifications/:id` | **no** | `wire-up` | remove a certification — skill-admin.tsx:80 adds them (POST) with no delete affordance |
| 338 | POST | `/api/skills/endorse` | yes | `keep` | called from frontend/app/(college_admin)/skill-admin.tsx:69 |
| 339 | GET | `/api/skills/learning-path/:careerKey` | **no** | `wire-up` | learning-path detail for a chosen career (skill-admin.tsx:21 fetches /skills/career-matches only) |
| 340 | GET | `/api/skills/profile` | yes | `keep` | called from frontend/app/(college_admin)/career-hub.tsx:48 (+3 more) |
| 341 | DELETE | `/api/skills/profile/:skillKey` | yes | `keep` | called from frontend/app/skill-profile.tsx:69 (+1 more) |
| 342 | PUT | `/api/skills/profile/:skillKey` | yes | `keep` | called from frontend/app/skill-profile.tsx:69 (+1 more) |
| 343 | POST | `/api/skills/projects` | yes | `keep` | called from frontend/app/(college_admin)/skill-admin.tsx:90 (+1 more) |
| 344 | DELETE | `/api/skills/projects/:id` | **no** | `wire-up` | remove a project — skill-admin.tsx:90 adds them (POST) with no delete affordance |
| 345 | PUT | `/api/submissions/:id/grade` | **no** | `wire-up` | faculty grading action; assignment-checker only runs POST /ai/check-assignment |
| 346 | POST | `/api/subscription/create-order` | yes | `keep` | called from frontend/app/(college_admin)/subscription.tsx:38 |
| 347 | GET | `/api/subscription/current` | yes | `keep` | called from frontend/app/(college_admin)/dashboard.tsx:27 (+1 more) |
| 348 | POST | `/api/subscription/verify` | yes | `keep` | called from frontend/app/(college_admin)/subscription.tsx:59 |
| 349 | GET | `/api/timetable` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:37 (+3 more) |
| 350 | POST | `/api/timetable` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:37 (+3 more) |
| 351 | DELETE | `/api/timetable/:id` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:178 (+1 more) |
| 352 | PUT | `/api/timetable/:id` | yes | `keep` | called from frontend/app/(college_admin)/academics.tsx:178 (+1 more) |
| 353 | POST | `/api/transport/deenroll/:routeId` | yes | `keep` | called from frontend/app/transport.tsx:289 |
| 354 | POST | `/api/transport/enroll` | yes | `keep` | called from frontend/app/transport.tsx:268 |
| 355 | GET | `/api/transport/my-route` | yes | `keep` | called from frontend/app/transport.tsx:109 |
| 356 | GET | `/api/transport/routes` | yes | `keep` | called from frontend/app/bus-tracking.tsx:42 (+2 more) |
| 357 | POST | `/api/transport/routes` | yes | `keep` | called from frontend/app/bus-tracking.tsx:42 (+2 more) |
| 358 | DELETE | `/api/transport/routes/:id` | yes | `keep` | called from frontend/app/transport.tsx:236 (+1 more) |
| 359 | PUT | `/api/transport/routes/:id` | yes | `keep` | called from frontend/app/transport.tsx:236 (+1 more) |
| 360 | POST | `/api/transport/routes/:id/broadcast` | yes | `keep` | called from frontend/app/transport.tsx:236 (+2 more) |
| 361 | GET | `/api/transport/routes/:id/students` | yes | `keep` | called from frontend/app/transport.tsx:111 (+2 more) |
| 362 | GET | `/api/transport/stats` | yes | `keep` | called from frontend/app/transport.tsx:107 |
| 363 | POST | `/api/twilio/whatsapp/broadcast` | **no** | `defer` | bulk WhatsApp needs Twilio config plus audience selection; single send (/twilio/whatsapp/send) is wired |
| 364 | POST | `/api/twilio/whatsapp/send` | yes | `keep` | called from frontend/app/whatsapp.tsx:67 |
| 365 | POST | `/api/upload/delete` | yes | `keep` | called from frontend/src/upload.ts:11 |
| 366 | POST | `/api/upload/image` | yes | `keep` | called from frontend/src/upload.ts:4 |
| 367 | GET | `/api/visitors` | yes | `keep` | called from frontend/app/visitor.tsx:26 (+1 more) |
| 368 | POST | `/api/visitors` | yes | `keep` | called from frontend/app/visitor.tsx:26 (+1 more) |
| 369 | POST | `/api/webhooks/razorpay` | **no** | `keep` | Razorpay server-to-server payment callback — external caller (the payment gateway); must never be called by the frontend |
| 370 | GET | `/health` | **no** | `keep` | load-balancer and container health probe (app.js:81) — external/system caller by design |
