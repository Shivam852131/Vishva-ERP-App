# Vishva ERP — Project Audit

> Phase 1 deliverable. Read-only audit of the repository as it exists on 2026-10-26.
> Companion documents: `TECH_STACK.md`, `SCREEN_INVENTORY.md`, `SECURITY_AUDIT.md`,
> `IMPLEMENTATION_ROADMAP.md`, `ENDPOINT_TRIAGE.md` (generated, Phase 6.2).
>
> **No code was changed in this phase.** Every baseline failure recorded below is pre-existing.

---

## 1. How to read this document

Each finding has a stable ID, a severity, and a verification method.

| Severity | Meaning |
|---|---|
| **P0** | Data loss, cross-tenant exposure, financial loss, or an app-breaking defect in a core flow. Fix before anything else. |
| **P1** | Broken or unsafe behaviour a real user will hit; security-relevant. Fix in the first working sprint after P0. |
| **P2** | Consistency, maintainability, and quality debt that slows every future change. |
| **P3** | Polish, nice-to-have, or low-probability. |

**ID prefixes:** `FUNC-*` functional defects · `UI-*` interface/consistency ·
`PERF-*` performance · `SEC-*` security (see `SECURITY_AUDIT.md`) ·
`ARCH-*` structure/maintainability.

Statuses used in §5: **Working** (verified to function) · **Broken** (exists but misbehaves) ·
**Missing** (not present at all — distinct from broken).

---

## 2. Findings summary

| ID | Sev | Title | Area |
|---|---|---|---|
| **FUNC-001** | **P0** | `sendError` called with reversed arguments in 23 sites — all validation errors return HTTP 500 | `admission.js`, `canteen.js`, `gatepass.js` |
| **FUNC-002** | P1 | `sendError(res, err)` passes an `Error` as the message — 400 with an empty `detail` | `ai.js`, `chat.js`, `library.js`, `skills.js` |
| **FUNC-003** | P1 | Super Admin's dashboard/users/reports tabs are re-exports of College Admin screens (closed in Phase 6.1: dedicated platform screens + platform-scoped user list) | `frontend/app/(super_admin)/*` |
| **FUNC-004** | P1 | `router.back()` silently does nothing when there is no navigation history | `src/navigation/router.ts` |
| **FUNC-005** | P1 | 14 pushed screens have no back affordance at all | 14 screens (see §4.3) |
| **FUNC-006** | P1 | 0 of 110 screens guard against losing unsaved changes | all form screens |
| **FUNC-007** | P1 | 5 frontend tests fail in the baseline | `tests/all-screens.test.tsx` |
| **FUNC-008** | P1 | `tsc --noEmit` reports 3 errors — calls to non-existent haptics methods | `src/providers/ToastContext.tsx` |
| **FUNC-009** | P2 | `/__screenshots` debug route ships in release builds | `App.tsx` |
| **FUNC-010** | P2 | `id-card.tsx` (474 LOC after the 5.3 split; was 1,418) makes zero backend calls (resolved in Phase 6.3: renders the auth record from `GET /auth/me`, 474 → 395 LOC) | `frontend/app/id-card.tsx` |
| **FUNC-011** | P2 | 107 of 365 backend endpoints have no frontend caller (closed in Phase 6.2: live re-scan gives **370** endpoints — 307 called, **63 with recorded decisions** in `ENDPOINT_TRIAGE.md`; nothing deleted) | backend route layer |
| **FUNC-012** | P2 | 12 screens are 1-line aliases — several roles share one implementation (closed in Phase 6.4/6.1: 10 documented wrappers, 3 `(super_admin)` aliases replaced by real screens) | `frontend/app/**` |
| **FUNC-013** | P3 | Trailing-slash mismatch on `/api/exam-prep/quizzes/` | `exam-prep-dashboard.tsx` |
| **UI-001** | P2 | 2,951 literal hex colours; 9 of 97 standalone screens had zero theme references (closed in Phase 3.4: 2,951 → 68) | all screens |
| **UI-002** | P2 | 84 hand-rolled headers vs 6 uses of the shared `PageHeader` | all screens |
| **UI-003** | — | *(folded into FUNC-005)* | |
| **UI-004** | P2 | 3 competing loading patterns; 38 screens have no loading state | all screens |
| **UI-005** | P2 | Only 33 of 110 screens render an error state | all screens |
| **UI-006** | P2 | Only 54 of 110 screens render an empty state | all screens |
| **UI-007** | P2 | 49 standalone screens have zero `accessibilityLabel` (closed in Phase 4.1: all 792 raw controls labelled; only 13 aliases + 6 control-less screens have none) | all screens |
| **UI-008** | P3 | `theme.colors.dark` token exists but is referenced by 1 line (dark mode deferred; full design recorded in `docs/DARK_MODE_DESIGN.md`, Phase 3.6) | `src/theme.ts` |
| **UI-009** | P2 | 89 of 110 screens did not use any responsive helper (closed in Phase 3.5: 96/110 on `theme.screen`) | all screens |
| **UI-010** | P2 | ESLint: 7 errors, 3,686 warnings (closed in Phase 7.8: **0 errors**, warnings ratcheted to a documented budget of **1,168** pinned via `--max-warnings`, gate test added) | frontend |
| **UI-011** | P3 | Two icon systems in use (`lucide-react-native` + custom `Ionicons`) (closed in Phase 4.3: wrapper deleted, 27 sites on direct lucide components) | frontend |
| **UI-012** | P3 | Destructive actions inconsistently confirmed (25 of 110 screens reference a prompt; closed in Phase 4.2: shared `confirmDestructive()`, 21 alert pairs migrated, 0 unguarded delete paths) | all screens |
| **UI-013** | P1 | One `profile` screen serves all five roles (closed in Phase 6.1: role-aware screen — role pill + face fetch gated to students) | `frontend/app/**` |
| **PERF-001** | P1 | `/chat/users` runs 1 + N queries (one `findOne` per user in the college) (closed in Phase 5.1: one aggregation, constant 2 route queries, + reverse index) | `chat.js` |
| **PERF-002** | P2 | No pagination strategy on several list endpoints; `/gatepass/all` returns a hard-coded 100 with no `skip` (closed in Phase 5.2: 59 endpoints paginated, 41 documented exemptions, gate test) | `gatepass.js` |
| **PERF-003** | P2 | 15 screens exceed 1,000 LOC with no memoisation boundaries (`attendance`, `library`, `hostel`, …) (closed in Phase 5.3: all 15 split — attendance ×3, live-class, mentorship, skill-profile, academic-management, leave-management, library, id-card, face-enroll, hostel, (parent)/attendance, transport, (college_admin)/academic-enrollment: 2,143→343, 1,223→577, 1,179→577, 1,172→486, 1,110→610, 1,066→511, 1,119→525, 1,008→551, 1,461→544, 1,418→474, 1,372→554, 1,358→532, 1,303→265, 1,114→458, 1,066→487 LOC; every screen <1,000 LOC, largest now `placement` 993) | `attendance`, `library`, `hostel`, … |
| **PERF-004** | P3 | TTL query cache (`utils.js`) has no invalidation on most write paths (fixed in Phase 5.4: cache wired for `GET /chat/users` + 5 academic reference lists with per-user keys, invalidated from every write that changes them, frontend `useFetch` cache invalidated from `api()` on every non-GET) | `src/utils.js` |
| **ARCH-001** | P2 | No backend migration tooling for a schemaless store — tenant-field backfills are manual (closed in Phase 7.9: `docs/MIGRATION_RUNBOOK.md` — measure → backup → idempotent batched `$set` → verify → rollback procedure, gated by `backend/tests/migration-runbook.test.js`) | backend |
| **ARCH-002** | P2 | Two lockfiles (`package-lock.json` + Yarn `packageManager`) in `frontend/` (closed in Phase 7.9: the `packageManager: yarn…` declaration removed — exactly one `package-lock.json` per package, no `yarn.lock`/`pnpm-lock.yaml` anywhere, gate test) | frontend |
| **ARCH-003** | P3 | `react-native` peer mismatch reported by `npm ls` (Jitsi SDK wants `~0.79.0`) (closed in Phase 7.9: plain `npm ls` exits 0 with `.npmrc` `legacy-peer-deps`; the full-depth `--all` residual is Jitsi 12's peer ranges — Jitsi 13 upgrade deferred to the device pass, documented in TECH_STACK §7) | frontend |
| **ARCH-004** | P3 | `app.json` declares an `expo` block though the runtime is React Native CLI (closed in Phase 7.9: block dropped — nothing consumed it; `name`/`displayName` kept for `index.js`, gate test) | frontend |
| **SEC-001…SEC-021** | P0–P3 | 21 security findings — see `SECURITY_AUDIT.md` | backend |

---

## 2.1 Phase 2 remediation status (Stabilise — P0/P1 functional)

> Phase 2 executed 2026-10-26. Approved scope: **every P0/P1 functional finding**, with no UI
> redesign. The security counterpart lives in `SECURITY_AUDIT.md` §2.1.
> Product decisions taken during the phase: the Super Admin persona is deferred to Phase 6,
> gate-pass approval stays admin-only, and OTP sign-in no longer auto-provisions accounts.

| ID | Status | What changed | Verification |
|---|---|---|---|
| **FUNC-001** | ✅ Fixed | All 23 reversed `sendError(res, status, message)` sites corrected at source in `admission.js`, `canteen.js`, `gatepass.js`; `sendError` in `utils.js` also tolerates the reversed order so any straggler cannot 500 again | `grep "sendError(res, <digits>,"` → 0 hits; backend 123/123 |
| **FUNC-002** | ✅ Fixed | `sendError` treats an `Error` argument as a 500 with a readable message (44 `sendError(res, err)` sites now behave), and masks `fromError` 5xx messages in production | backend 123/123; `{"detail":{}}` no longer produced |
| **FUNC-003** | ⏸ Deferred | Super Admin duplicate tabs — product decision: build the persona properly in Phase 6 *(completed in Phase 6.1 — dedicated platform screens; see §4.4 and the findings table)* | — |
| **FUNC-004** | ✅ Fixed | `router.back()` and `useRouter().back()` now fall back to the current group's dashboard → the signed-in user's role dashboard → `/login`, instead of doing nothing | `tsc --noEmit` 0; suites green |
| **FUNC-005** | ✅ Fixed | New shared `BackButton` in `src/ui.tsx` added to the 6 pushed screens with genuinely custom headers (`assessments-admin`, `career-hub`, `mentorship-admin`, `payments`, `placements`, `skill-admin`). The 4 `PageHeader` screens and `faculty/question-paper` already rendered a back control (the inventory's static scan missed them) and the 3 `alias` rows are not pushed screens — inventory corrected | `SCREEN_INVENTORY.md` §4.3 |
| **FUNC-006** | ✅ Fixed | New `src/hooks/useUnsavedChangesGuard.ts` (`dirty` form + `…Signature` variant for prefilled forms) wired into the real text-entry forms: `admission`, `edit-profile`, `(college_admin)/payment-settings`, `exam-prep-quiz-builder`, `(faculty)/question-paper`, and all three tabs of `exam-prep-question-manager` | guard is a no-op outside a navigator (screens still mount in tests); suite green |
| **FUNC-007** | ✅ Fixed | Frontend suite is fully green: baseline 304/309 → **320/320, 22/22 suites**. Root cause of the residual `null-payload` timeouts was Jest's default budget vs. a 7–10 s cold `require()` of the dashboard module graph — that suite now declares a 60 s timeout with a comment | `npx jest --ci` |
| **FUNC-008** | ✅ Fixed | `ToastContext` calls the haptics API that actually exists — `Haptics.notificationAsync(type)` instead of the non-existent `notificationSuccess/notificationError/selection` | `tsc --noEmit` → 0 errors (baseline 3) |
| **UI-013** | ⏸ Deferred | One profile screen for five roles — bundled with the Super Admin decision into Phase 6 *(completed in Phase 6.1 — role-aware profile)* | — |
| **PERF-001** | ⏸ Out of scope | `/chat/users` N+1 is a performance finding; Phase 2 covered security/functional P0-P1 only *(fixed in Phase 5.1 — constant-query rewrite)* | — |

**Phase 2 verification snapshot (re-run at the end of the phase):**

| Check | Baseline (Phase 1) | After Phase 2 |
|---|---|---|
| Backend jest | 12/12 suites, 123/123 | 12/12 suites, **123/123** |
| Frontend jest | 21/22 suites, 304/309 | 22/22 suites, **320/320** |
| `tsc --noEmit` | 3 errors | **0 errors** |
| `eslint .` | 7 errors, 3,686 warnings | 7 errors (all pre-existing), 3,689 warnings |
| `npm audit --omit=dev` backend | 13 (1 critical, 8 high) | **0 vulnerabilities** — Phase 7.1: zod 3→4.6.7, bcrypt 5→6 (drops the `tar`/`node-pre-gyp` chain), `uuid` override 11.1.1, socket.io 4.8.4; detail in `SECURITY_AUDIT.md` |
| `npm audit --omit=dev` frontend | 31 (1 critical, 16 high) | **8 (0 critical)** — Phase 7.1: peer conflict unblocked (`frontend/.npmrc`), non-breaking `npm audit fix` + Yarn `resolutions` converted to npm `overrides` (grpc, xmldom, decode-uri-component, html-parse-stringify2); residuals are all behind the Jitsi 12→13 native major or a forbidden downgrade — see `SEC-015` |

---

## 3. Functional defects

### FUNC-001 — Reversed `sendError` arguments make every validation error a 500 (P0)

- **Affected area:** `backend/src/routes/admission.js` (8 sites), `canteen.js` (7), `gatepass.js` (8) — **23 sites total**.
- **Description:** `utils.sendError(res, message, status = 400)` expects the message second.
  These three files call `sendError(res, 400, 'msg')` / `sendError(res, 500, err.message)`,
  so the numeric status lands in the `message` parameter and the real message lands in `status`.
  `res.status('Name, email…')` throws `ERR_HTTP_INVALID_STATUS_CODE`, which the surrounding
  `try/catch` does not catch (the throw happens inside `sendError`'s own `catch`, after
  `res.status(status)` — actually outside it), so the response becomes an **HTTP 500 with no body**.
  Every client-side validation message in admissions, canteen and gate-pass is therefore lost and
  reported to the user as a server failure.
- **Evidence:** reproducible harness run 2026-10-26:
  ```
  /wrong  -> HTTP 500 | {"crashed":"RangeError [ERR_HTTP_INVALID_STATUS_CODE]: Invalid status code: Name, email, phone, and course are required"}
  /right  -> HTTP 400 | {"detail":"Name, email, phone, and course are required"}
  ```
  Static count: `sendError(res, <digits>,` → admission.js 8, canteen.js 7, gatepass.js 8.
- **Recommended fix:** reverse the arguments at all 23 sites, **or** (preferred, one change)
  make `sendError` tolerant: accept `(res, a, b)` and coerce — if `typeof a === 'number'` swap
  them. The tolerant form also protects future call sites. Add a unit test for both orders.
- **Dependencies:** none. Touches only these three files (or `utils.js` if the tolerant fix is chosen).
- **Verification:** new backend test per module asserting a validation failure returns `400` with
  `{"detail": "…"}` rather than `500`; re-run `npx jest` (baseline 123/123 must stay green).

---

### FUNC-002 — `sendError(res, err)` returns 400 with an empty detail (P1)

- **Affected area:** `backend/src/routes/ai.js` (13), `chat.js` (3), `library.js` (10), `skills.js` (3) — 29 sites.
- **Description:** these sites pass the caught `Error` object as the `message`. `sendError` sets
  status 400 (default) and serialises `detail: err`, which JSON-stringifies an `Error` to `{}`
  because `Error`'s properties are non-enumerable. The client receives `400 {"detail":{}}` for
  what was actually a server-side failure — wrong status *and* no information.
- **Evidence:** harness output: `/err-obj -> HTTP 400 | {"detail":{}}`.
- **Recommended fix:** `sendError(res, err.message || 'Something went wrong', 500)` in catch
  blocks, keeping `400` only for genuine validation failures.
- **Dependencies:** none.
- **Verification:** assert a forced exception yields `500` with a non-empty `detail`; confirm no
  internal message leaks to clients in production (map to a generic string when
  `NODE_ENV === 'production'`).

---

### FUNC-003 — Super Admin tabs are College Admin screens (P1)

- **Affected area:** `frontend/app/(super_admin)/dashboard.tsx`, `reports.tsx`, `users.tsx`.
- **Description:** all three are one-line re-exports of their `(college_admin)` equivalents
  (`export { default } from '../(college_admin)/dashboard'`, etc.). The College Admin dashboard
  contains only two `super_admin` branches (a subscription bypass and a label), and it fetches
  `/dashboard/admin` + `/analytics/admin` — i.e. tenant-scoped data. Super Admin therefore has
  no platform-wide view: no cross-college user list, no platform revenue roll-up, no
  college-management screen in the tab bar (colleges is a separate tab that does exist, but
  dashboard/reports/users are tenant views).
- **Evidence:** alias map in `SCREEN_INVENTORY.md` §4; grep of `(college_admin)/dashboard.tsx`
  for `super_admin` returns 2 lines (51, 212).
- **Recommended fix:** decide whether Super Admin is a supported persona. If yes, build dedicated
  screens calling platform endpoints (`/colleges`, `/admin/users` without a tenant filter —
  several already exist and have no frontend caller, see FUNC-011). If no, remove the role's tab
  bar and document it as out of scope. **Product decision required before coding.**
- **Dependencies:** product decision; existing unused endpoints likely cover most needs.
- **Verification:** Super Admin login shows cross-tenant aggregates; user list contains users
  from more than one college.
- **Status:** ✅ resolved in Phase 6.1 — **decision Q2: build the persona**; see §4.4. Dedicated
  `(super_admin)/dashboard` + `(super_admin)/reports` screens render the platform-wide
  `/dashboard/admin` + `/analytics/admin` + `/colleges` data through `AsyncView`, and
  `(super_admin)/users` is a documented wrapper hosting the shared `UserManagement` with
  `title="Platform Users"` plus a super_admin-only college scope strip that narrows the list via
  `?college_id=` (`GET /api/admin/users` accepts it for super_admin only — 400 on a malformed id,
  ignored for college_admin so tenant admins cannot widen their scope). Gates:
  `frontend/tests/super-admin-persona.test.tsx`, `backend/tests/platform-scope.test.js`.

---

### FUNC-004 — `router.back()` has no fallback destination (P1)

- **Affected area:** `frontend/src/navigation/router.ts`.
- **Description:** `back()` calls `navigationRef.goBack()` only when `canGoBack()` is true.
  When there is no history (deep link, cold start on a pushed screen, restored state) the call is
  a **silent no-op** — the user taps Back and nothing happens. Android hardware back is registered
  in only **3 files**, so there is no second mechanism.
- **Evidence:** `router.ts` `if (navigationRef.isReady() && navigationRef.canGoBack()) …`;
  `BackHandler` present in 3 files only.
- **Recommended fix:** fall back to a route derived from the user's role (e.g. `/${role}/dashboard`),
  and always offer a hardware-back listener for pushed screens.
- **Dependencies:** `FUNC-005` (both concern back navigation — fix together).
- **Verification:** open a pushed screen via deep link with empty history; tapping Back lands on
  the role dashboard.

---

### FUNC-005 — 14 pushed screens have no back affordance (P1)

- **Affected area:** the 14 screens listed in `SCREEN_INVENTORY.md` §3 with `Back = MISSING`
  (all `CollegeAdmin` and `Faculty` pushed screens — e.g. `academic-enrollment`,
  `academic-management`, `assessments-admin`, `career-hub`, `mentorship-admin`, `payments`,
  `placements`, `skill-admin`, `question-paper`, …).
- **Description:** these are `kind = stack` (pushed, not tab roots) yet contain no
  `router.back(`, `goBack(`, `ArrowLeft`, `ChevronLeft` or `onBack`. Combined with
  `headerShown: false` on every route, the user has **no way to leave the screen except the
  Android hardware button** (which only 3 screens listen for) — on iOS there is no escape.
- **Evidence:** inventory classification: `Back = MISSING` on 14 of 77 stack screens;
  tab/auth screens correctly marked `n/a`.
- **Recommended fix:** adopt the shared `PageHeader` with an `onBack` prop (see `UI-002`) as the
  single header for all pushed screens; this resolves FUNC-005, UI-002 and most of UI-004 in one change.
- **Dependencies:** `UI-002` (header standardisation) should land first or at the same time.
- **Verification:** every screen with `kind = stack` renders a back control — add a static test
  that fails when a stack screen lacks an `onBack`/back icon.

---

### FUNC-006 — No unsaved-changes guards anywhere (P1)

- **Affected area:** all 110 screens; specifically every form screen (admission, users,
  payment-settings, academic-management, question/quiz builders, profile editors).
- **Description:** **0 screens** contain `beforeRemove`, `unsaved`, or an equivalent prompt.
  A user who swipes back mid-edit loses all input with no warning. React Navigation supports
  `beforeRemove` precisely for this and the app never subscribes to it.
- **Evidence:** grep across `frontend/app/**` for `beforeRemove|unsaved|You have unsaved` → 0 files.
- **Recommended fix:** a `useUnsavedChangesGuard(dirty)` hook wired into the shared form
  components; apply to the ~20 screens that own a text form.
- **Dependencies:** none; ideally delivered with `FUNC-005`/`UI-002`.
- **Verification:** unit test that a dirty form emits a confirm on `beforeRemove` and does not
  when clean.

---

### FUNC-007 — Five frontend tests failing in the baseline (P1)

- **Affected area:** `frontend/tests/all-screens.test.tsx`.
- **Description:** baseline run 2026-10-26 gives **20/21 suites, 304/309 tests**. The five
  failures are in `landing`, `localshare-active`, `localshare-transfer` — 2 mount failures and
  2 failed-fetch failures. These are pre-existing and are **not** caused by Phase 1 work.
- **Evidence:** `npx jest --ci` output recorded in `TECH_STACK.md` §6.
- **Recommended fix:** diagnose individually (likely missing async-observer teardown or an
  unmocked `fetch`), then either fix or mark `.skip` with a comment — but decide deliberately.
- **Decision needed (open question):** freeze as baseline or fix? **Recommendation: freeze the
  count, fix the tests.** Freezing the *number* protects against regressions while the five
  specific failures are addressed early in Phase 2, so the suite can go fully green.
- **Verification:** `npx jest --ci` → 21/21, 309/309.

---

### FUNC-008 — TypeScript errors from non-existent haptics methods (P1)

- **Affected area:** `frontend/src/providers/ToastContext.tsx`.
- **Description:** the file calls `haptics.notificationSuccess()`, `haptics.notificationError()`
  and `haptics.selection()` — none of which exist on the imported haptics module, producing
  3 `tsc --noEmit` errors. At runtime these are `undefined is not a function` calls wrapped in
  the toast path, so **toast feedback may throw** when triggered.
- **Evidence:** `npx tsc --noEmit` → 3 errors, all in `ToastContext.tsx`.
- **Recommended fix:** map to the methods that do exist (e.g. `impactAsync` / `selectionAsync`)
  behind a small wrapper, or guard with `typeof haptics.x === 'function'`.
- **Dependencies:** none.
- **Verification:** `npx tsc --noEmit` → 0 errors; toast tests pass.

---

### FUNC-009 — Debug screenshot route ships in release builds (P2)

- **Affected area:** `frontend/App.tsx` → `/__screenshots`.
- **Description:** `ScreenshotTestScreen` is registered unconditionally in the root stack.
- **Evidence:** route registration in `App.tsx`; screen file `app/screenshot-test.tsx`.
- **Recommended fix:** register only when `__DEV__`.
- **Verification:** grep the release bundle for `__screenshots`.

---

### FUNC-010 - `id-card.tsx` (474 LOC after the 5.3 split) makes no backend call (P2)

- **Affected area:** `frontend/app/id-card.tsx` (components in `frontend/src/screens/id-card/`).
- **Description:** the 8th-largest screen contains **zero** `api(` / `useFetch` / `mutate(` /
  `fetch(` calls. It is entirely local, so any data it shows must be hard-coded or passed in —
  meaning the ID-card feature does not reflect real records. *(Assessed from static evidence; a
  manual device review should confirm what it actually renders before deciding the fix.)*
- **Evidence:** grep count = 0; file was 1,418 LOC / 48 KB at audit time (Phase 5.3 has since
  split it — 474 LOC main + `src/screens/id-card/` — which does not change this finding).
- **Recommended fix:** wire it to the user/college endpoints, or if it is a template generator,
  document it as such and reduce its size.
- **Verification:** screen renders data from a seeded user; LOC drops below ~400 after extraction.
- **Status:** ✅ resolved in Phase 6.3 — see §4.4. **Decision: the screen is already wired**,
  through `useAuth().user` (hydrated from `GET /auth/me` → `serializeUserWithCollege`, which
  returns `student_id`, `collegeName`, `collegeCode`, `department`, `year`, `cgpa` — every field
  the card derives), so no direct `api()` call is required; the "hard-coded data" premise came
  from static evidence only. Both verification clauses met: `tests/id-card-data.test.tsx`
  (seeded render + second-seed change proof + inventory LOC sync) and the share/download flows
  extracted to `src/screens/id-card/exporters.ts` (474 → **395** LOC; the print-CSS hex template
  stayed, so the `theme-tokens` hex allowlist needed no change).

---

### FUNC-011 — 107 backend endpoints have no frontend caller (P2)

- **Affected area:** backend route layer.
- **Description:** of 365 registered endpoints, 129 static + 74 template-literal calls from the
  client cover **258**; **107 have no caller** (counting dynamic prefixes). Examples:
  `GET /api/admission/admin/list`, `GET /api/admission/status`, `GET /api/gatepass/all`,
  `GET /api/exams/:id/hall-ticket`, `GET /api/attendance/export`, `GET /api/hostel/stats`,
  all `DELETE /api/:entity/:id` for classrooms/colleges/hostels/notes/schedules/timetables,
  `GET /api/auth/google/*`. Some are reached indirectly (dynamic strings, modals), so this is a
  candidate list, not proof of dead code. It is also the **supply of missing features**: several
  are the API half of screens that currently show hard-coded data.
- **Evidence:** `backend/_audit_fecalls.js` cross-check (see §7 for method); superseded in 6.2
  by `scripts/endpoint-usage.js` (live router enumeration + structural caller scan) which
  regenerated the candidate list as **370 registered / 307 called / 63 uncalled** — the old
  regex scan undercounted calls (wrappers, ternaries, path variables) and over-counted
  prefixes.
- **Recommended fix:** triage into three buckets — (a) wire up, (b) delete, (c) keep for a future
  phase. Do not delete anything in the same change as a fix.
- **Dependencies:** the FUNC-003 product decision determines which endpoints Super Admin needs.
- **Verification:** each endpoint ends up with either a caller or a documented decision.
- **Status:** ✅ resolved in Phase 6.2 — see §4.4. Every one of the 370 live endpoints now has
  a recorded decision: **307** have a frontend caller (evidence column), and the **63** that do
  not are decided in `scripts/endpoint-decisions.json` → generated `docs/ENDPOINT_TRIAGE.md`:
  **38 wire-up** (API halves of planned screens, incl. `hostel.tsx`'s deallocate call that 404s
  today), **10 defer** (external config/product scoping), **9 remove-candidate** (proven
  duplicates — `/admin/courses` array-path aliases, `/fees/my` byte-identical to `/fees/me`,
  `/attendance/notify-absentees` vs the called `/admin/notifications/absentees`, legacy
  `gatepass/*` vs `gate-passes/*`), **6 keep** (external/system or helper-computed callers:
  webhooks, OAuth redirect, health probes, `historyPath()`). Nothing was deleted. Gate:
  `backend/tests/endpoint-triage.test.js` recomputes the triage and fails on a stale doc,
  a missing decision, or a decision left behind for an endpoint that gained a caller.

---

### FUNC-012 — Thirteen screens are one-line aliases (P2)

- **Affected area:** see alias map in `SCREEN_INVENTORY.md` §4.
- **Description:** 13 files contain only `export { default } from …`. This is not broken, but it
  means role-specific UI does not exist: five roles share **one** profile screen, and Super Admin
  shares dashboard/reports/users with College Admin (`FUNC-003`, `UI-013`).
- **Recommended fix:** keep aliases only where sharing is intentional (e.g. `attendance-live`);
  replace the rest with thin wrappers that pass a `role` prop, or build dedicated screens.
- **Verification:** each role's tab bar resolves to a screen whose header label matches the role.
- **Status:** ✅ resolved in Phase 6.4 + 6.1 — see §4.4. 13 → **10** one-line aliases; the three
  `(super_admin)` screen aliases became real screens (6.1), and every remaining alias file now
  carries a `FUNC-012` header comment declaring it a documented wrapper plus a row in the
  `SCREEN_INVENTORY.md` §4 alias map. The alias-split gates were updated with the change:
  100 standalone / 10 alias (async-view, responsive, theme-tokens suites).

---

### FUNC-013 — Trailing slash on one API path (P3)

- **Affected area:** `frontend/app/exam-prep-dashboard.tsx` → `/api/exam-prep/quizzes/`.
- **Description:** the only frontend↔backend path mismatch across 203 checked calls. Express
  non-strict routing accepts it, so it works today.
- **Recommended fix:** drop the trailing slash for consistency.
- **Verification:** re-run the cross-check script; 0 mismatches.

---

## 4. UI / UX findings

### UI-001 — 2,951 literal hex colours (P2)

- **Affected area:** all 97 standalone screens.
- **Description:** 2,951 hex literals plus 300+ `rgba()` values across the screens, while only
  **9 of 97** standalone screens had *zero* `theme.`/`COLORS.` references — colour decisions
  were spread across every screen instead of living in one place. This is the root cause of
  inconsistent colour and the single biggest obstacle to any future theming work.
- **Evidence:** `SCREEN_INVENTORY.md` §1 and the `Hex`/`Theme` columns of §3.
- **Recommended fix:** extract per-screen palettes into `src/theme.ts` tokens screen by screen
  (Phase 3), starting with the highest-`Hex` screens. **Brand colour `#4F46E5` is retained**
  (confirmed decision) — this is about *where* colours live, not changing them.
- **Resolution (task 3.4, 2026-10-28):** an AST codemod replaced **2,772 hex string literals
  across 90 screens** with value-identical `theme.colors.*` references (JSX attributes
  brace-wrapped), 127 tokens were appended to `src/theme.ts` (Tailwind-scale palette names plus
  `white`/`black` primitives and role aliases), and the 4 screens that never imported the theme
  now do. A second pass re-aliased 115 refs so token names match their usage role
  (`backgroundColor={theme.colors.text}` → `theme.colors.surfaceInverse`). Every replacement is
  value-identical: zero visual change.
- **Verification:** `theme.`/`COLORS.` refs > 0 on **97 of 97** standalone screens; literal hex
  **2,951 → 68 (−97.7%)**, the 68 being hex inside exported-HTML/CSS templates and two JSX
  comments (no screen-*style* literal remains — allowlisted per screen in the gate);
  `frontend/tests/theme-tokens.test.ts` (103 assertions, incl. inventory cross-check);
  `tsc` 0; 25/25 suites, 602/602; eslint `no-restricted-syntax` hex warnings in `app/**` → 0.
  Residual: `src/**` components still hold ~204 hex literals (out of the approved UI-001 scope,
  tracked by the same eslint rule).

### UI-002 — 84 hand-rolled headers vs 6 shared `PageHeader` (P2)

- **Affected area:** all screens (84 custom `SafeAreaView`, 6 `PageHeader`, 20 none).
- **Description:** three different header implementations coexist, producing inconsistent
  spacing, titles and back behaviour — and it is why `FUNC-005` was able to happen: there is no
  single component that guarantees a back control.
- **Recommended fix:** make `PageHeader` (already in `src/ui.tsx`) mandatory for pushed screens,
  with `title`, `onBack`, optional `right` slot.
- **Verification:** static test — every `kind = stack` screen renders `PageHeader`.
- **Status:** ✅ fixed in Phase 3 — see §4.1 (71 screens migrated; gate test added).

### UI-004 — Three loading patterns, 38 screens with none (P2)

- **Description:** 23 `AsyncView`, 49 inline `ActivityIndicator`, 38 screens with no loading
  indicator at all (25 standalone + 13 aliases). Screens in the last group show stale content
  or blank space while fetching.
- **Recommended fix:** standardise on `AsyncView` (which already bundles error + empty states).

### UI-005 / UI-006 — Missing error and empty states (P2)

- **Description:** only **33/110** render an error state and **54/110** an empty state. A failed
  request in 77 screens and an empty list in 56 screens both degrade to an unexplained blank view.
- **Recommended fix:** `AsyncView` already provides both — adopting it (UI-004) closes these too.

### UI-007 — Accessibility labels (P2)

- **Description:** **49 standalone screens** have zero `accessibilityLabel` (62/110 including
  aliases); totals across screens are 170 labels, 47 `accessibilityRole`, 73 `hitSlop`.
  Screen-reader users cannot operate most of the app; several icon-only controls have no
  `hitSlop`, hurting touch targets.
- **Recommended fix:** label every interactive control; add `accessibilityRole` on
  button/header/list; add `hitSlop` to icon buttons. Prioritise auth, dashboard and any flow
  with icon-only buttons.
- **Verification:** lint rule (`@react-native/native`) or a static test asserting no
  `Pressable`/`TouchableOpacity` without `accessibilityLabel`.
- **Status:** ✅ fixed in Phase 4.1 — see §4.2. An AST codemod labelled all 727 raw controls
  in `app/**` (124 icon-only ones from the hand-authored map) plus the 65 in `src/**`, added
  `accessibilityRole="button"` to 690 role-less controls and `hitSlop={8}` to 156 icon-only
  targets, and labelled all 12 `Switch`es with `role="switch"`. Gate:
  `frontend/tests/accessibility.test.ts` (no unlabelled/role-less control; icon-only controls
  all have `hitSlop`).

### UI-008 — Dark-mode token present but unused (P3)

- **Description:** `theme.colors.dark` exists and is referenced by **1 file**. **Decision: dark
  mode is deferred** — this phase documents the required work only: a `ThemeContext` with a
  `mode` value, token indirection on every colour (depends on UI-001), a persisted preference,
  and per-screen re-verification. Do **not** implement in Phase 2.
- **Verification (when eventually built):** preference survives restart; every screen has a
  light and dark variant.
- **Resolution (task 3.6, 2026-10-28):** delivered as design documentation only —
  `docs/DARK_MODE_DESIGN.md`, with the required work recorded and evidence-measured: the
  `dark` overlay is 20 of 161 keys and is read by exactly **one line** (`login.tsx:538`); zero
  `useColorScheme`/`Appearance`/`ThemeContext` plumbing exists; 6,907 `theme.colors.` refs in
  90 screens; 460 inline `rgba()` literals in 56 screens await tokenisation; the
  `export const COLORS = theme.colors` alias (`theme.ts:264`) has **0 screen consumers** and is
  flagged as an import-time-binding staleness hazard; `darkNavy`/`darkForest`/`darkPine`/
  `darkInk` are fixed dark tokens (camera/QR surfaces) excluded from mode switching. No
  runtime change. The doc specifies the ThemeContext/`mode`/persistence design, the 8-task
  rollout (T1–T8) and per-screen verification checklist, each step gated green.

### UI-009 — 89 of 110 screens are not responsive (P2)

- **Description:** only **21** screens use `useWindowDimensions`/`Dimensions.get`/theme screen
  helpers; two screens hard-code widths ≥400px (`attendance`, `id-card`). On tablets and small
  phones layouts will clip or waste space.
- **Recommended fix:** introduce `theme.screen` helpers and adopt them during the Phase 3
  per-screen pass.
- **Resolution (task 3.5, 2026-10-28):** `theme.screen` grew a `pad()` helper and became the
  app's single viewport API. An AST codemod routed **1,183 horizontal-padding values across
  96 screens** through `theme.screen.pad()` (`padding`, `paddingHorizontal`,
  `paddingLeft/Right/Start/End`, numeric and `theme.spacing.*` values alike) and migrated all
  **26 direct `Dimensions.get('window')` call sites** (25 files) to `theme.screen`, removing
  the now-unused `Dimensions` import and nothing else. `pad()` is a **no-op at 360 dp and
  wider** — every converted layout is pixel-identical on real devices — and floors down below
  360 dp, where fixed horizontal padding is what pushes content off-screen; vertical padding is
  deliberately left alone (scroll clearance, not horizontal fit). Coverage: **96/110 screens
  (87.3%)**, 96/97 standalone screens — the only exception is `index.tsx`, the splash screen,
  which is a centred flex column with no horizontal content — plus the 13 one-line aliases,
  which carry no styles.
- **Verification:** `frontend/tests/responsive.test.ts` (16 assertions: ≥80% coverage of both
  the 110-file and 97-standalone denominators, `Dimensions.get` count = 0, zero bare
  horizontal-padding literals after template/comment stripping, `pad()` value-identity across
  360/375/390/412/480/768/1024/1366 px, tightening below 360 px, inventory §1 cross-check);
  `tsc` 0; 26/26 suites, 618/618; eslint unchanged at 3 errors / 772 warnings.
- **Evidence correction:** the original "hard-code widths ≥400px" note refers to `maxWidth`
  caps (`(parent)/attendance` 440, `id-card` 420) and a `max-width: 780px` rule inside
  `id-card`'s exported print CSS — caps, not clipping widths, and the CSS template is
  out of scope. No fixed `width ≥ 400` exists in any style object, so there was nothing
  to un-clip.

### UI-010 — Lint baseline: 7 errors, 3,686 warnings (P2)

- **Description:** `npx eslint .` reported **7 errors and 3,686 warnings** at the Phase-1
  baseline (2026-10-26). The errors included the `ToastContext` haptics issue (`FUNC-008`).
  (Trajectory per the phase snapshots below: errors 7 → 3 in Phase 3.2/3.3; warnings
  3,689 → 772 when the Phase 3.4 hex codemod removed ~2,776 raw-hex
  `no-restricted-syntax` warnings, then grew to **1,168** with Phases 5–6 screen work — the
  live count when 7.8 started was **3 errors / 1,168 warnings**.)
- **Recommended fix:** fix the 7 errors first, then ratchet warnings down with a documented
  budget rather than attempting 3,686 fixes at once.
- **Status:** ✅ resolved in Phase 7.8 — the last **3 errors → 0**: (1)
  `app/exam-prep-question-manager.tsx` used a ternary as a statement
  (`ns.has(i) ? ns.delete(i) : ns.add(i)`) for `@typescript-eslint/no-unused-expressions` →
  rewritten as `if/else` with identical set-toggling behaviour; (2)+(3)
  `tests/attendance-roles.test.tsx` and `tests/management-roles.test.tsx` returned an
  **anonymous** arrow component from the `jest.mock('react-native-qrcode-svg')` factory
  (`react/display-name`) → both now declare a named `function MockQrCode`. The ratchet half:
  `frontend/package.json`'s `lint` script is now **`eslint . --max-warnings=1168`** — the
  budget is the commit-time warning count — so **`npm run lint` fails on any error (eslint's
  own exit code) or on any warning above the budget**, which is exactly the roadmap gate
  ("Errors = 0; warning count never rises"). Raising the budget requires editing the
  documented ceiling, and `frontend/tests/lint-budget.test.ts` (3 assertions: a numeric
  `--max-warnings` is pinned; it never exceeds the documented ceiling; the docs quote that
  ceiling) keeps the cap from being silently removed. Verification: `npx eslint .` →
  **0 errors, 1,168 warnings**; `npx tsc --noEmit` → 0; `npm run lint` → exit 0 at budget.

### UI-011 — Two icon systems (P3)

- **Description:** `lucide-react-native` 1.23.0 and a custom `src/components/Ionicons.tsx`
  wrapper are both in use. Inconsistent iconography.
- **Recommended fix:** pick one (recommend `lucide`, already a direct dependency) and migrate
  incrementally when touching a screen anyway.
- **Status:** ✅ fixed in Phase 4.3 — see §4.2. Measured baseline: **104 files on
  `lucide-react-native`** vs **3 screens importing the `Ionicons` wrapper** (27 usage sites).
  The wrapper already delegated to lucide, but through string names with a silent `List`
  fallback — several names actually used (`flash`, `warning`, `eye`, `eye-off`, `save`,
  `document-text-outline`, `documents-outline`, `create`) were missing from its map and
  rendered a generic list icon. All 27 sites now render the lucide component directly
  (via `scripts/migrate-icons.js`), the dynamic name sources became components (EmptyBlock
  `Icon: React.ElementType`, the tab array holds components, a self-contained `TypeIcon`
  replaces the string-returning `getTypeIcon`), and the wrapper file is deleted.
  Gate: `frontend/tests/icons.test.ts`.

### UI-012 — Inconsistent destructive-action confirmation (P3)

- **Description:** only **25 of 110** screens reference a confirmation prompt, while
  `Alert.alert` appears across the app. Delete/reject actions are inconsistently guarded.
- **Recommended fix:** a shared `confirmDestructive()` helper used by every delete path.
- **Status:** ✅ fixed in Phase 4.2 — see §4.2. Measured baseline: 21 hand-rolled
  `Alert.alert` cancel/destructive pairs (with three different cancel labels and six confirm
  labels) plus 8 inline "tap again to confirm" flows; **0 press-bound delete paths were
  unguarded**. All 21 alert pairs now route through `src/utils/confirm.ts#confirmDestructive`
  (labels preserved per site); the 8 tap-again flows were kept as deliberate inline UX.
  Gate: `frontend/tests/confirm-destructive.test.ts`.

### UI-013 — One profile screen for five roles (P1)

- **Description:** `(student)/profile` is re-exported by College Admin, Faculty, Parent and
  Super Admin. A super admin and a student therefore see the identical screen, including any
  role-inappropriate actions or fields it contains.
- **Recommended fix:** split by role or pass a `role` prop and branch the sections.
- **Dependencies:** ties into `FUNC-003`.
- **Status:** ✅ resolved in Phase 6.1 — see §4.4. The shared screen is now **role-aware** instead
  of split: a `ROLE_LABEL` pill in the hero and info grid shows the signed-in persona
  (Student/Parent/Faculty/College Admin/Super Admin), and the `/face/profile` fetch is gated to
  students (`useFetch(isStudent ? '/face/profile' : null)`), so admins no longer request
  student-only face data. Gate: `frontend/tests/super-admin-persona.test.tsx`.

---

## 4.1 Phase 3 remediation status (Unify — P2 UI)

> Phase 3 started 2026-10-27. Approved scope: UI-002 headers, UI-004/005/006 async + error +
> empty states, UI-001 theme tokens (keeping indigo `#4F46E5`), UI-009 responsive helpers,
> UI-008 dark mode as documentation only, plus the two remaining quick wins FUNC-009/FUNC-013.

| ID | Status | What changed | Verification |
|---|---|---|---|
| **FUNC-009** | ✅ Fixed | `App.tsx` registers `/__screenshots` only when `__DEV__` (and the `(student)/profile` five-tap easter egg only navigates there in dev), so the debug capture screen cannot ship in a release bundle | `tsc` 0; route registration is conditional |
| **FUNC-013** | ✅ Fixed | The single trailing-slash path was a static-scan false positive (string concatenation `'/exam-prep/quizzes/' + id`); rewritten as `` `/exam-prep/quizzes/${id}/start` `` | grep for `quizzes/"` → 0; suites green |
| **UI-002** | ✅ Fixed | `PageHeader` extended with `tone`, `gradient`, `backgroundColor`, `badge`, `rightAction`, `testID`, `onBack` and a `children` hero slot so it can reproduce every hand-rolled header; **71 screens migrated in place** (68 custom + 3 header-less). Exact titles, subtitles, `testID`s, gradients and back handlers preserved — visual no-op | `frontend/tests/page-header.test.ts` parses `SCREEN_INVENTORY.md` §3 and asserts all 77 `stack` rows render `PageHeader` (allowlist empty); `tsc` 0; 23/23 suites, 399/399 |
| **UI-004/005/006** | ✅ Fixed | `AsyncView` gained `loadingNode`/`emptyNode` slots so screens keep bespoke Skeletons and custom empty markup while moving under one wrapper. **All 81 data screens** now render loading + error + empty through it (was 23); 16 screens are documented exemptions (auth, forms with no mount fetch, camera capture, dev harness, P2P hook flows) listed with reasons in the gate test. Tab/section loaders were wrapped in place, never lifted | `frontend/tests/async-view.test.ts` (allowlist empty); `Load`/`Empty`/`Err` columns regenerated in `SCREEN_INVENTORY.md` §3: AsyncView 81, empty 71, error 86 |
| **UI-001** | ✅ Fixed | 3.4 — an AST codemod replaced **2,772 hex literals in 90 screens** with value-identical `theme.colors.*` refs (JSX attrs brace-wrapped) and added 127 tokens to `src/theme.ts` (`white`/`black` primitives, Tailwind-scale palette, 8 role aliases); 4 screens gained the `theme` import; a second pass re-aliased 115 refs so token names fit their role. Brand indigo `#4F46E5` untouched; dark-mode tokens not added (UI-008 docs-only) | `frontend/tests/theme-tokens.test.ts` (103 assertions: quoted hex = 0, hex 2,951→68 with per-screen allowlist, 97/97 standalone screens on `theme.`/`COLORS.`, inventory `Hex`/`Theme` cross-check); `tsc` 0; 25/25 suites, 602/602; `app/**` hex lint warnings 0 |
| **UI-009** | ✅ Fixed | 3.5 — `theme.screen` became the single viewport helper: a new `pad()` value-identity helper adopted at **1,183 horizontal-padding sites across 96 screens**, and all 26 `Dimensions.get('window')` call sites (25 files) migrated over (the `Dimensions` import removed with nothing else touched). `pad()` is a no-op at ≥360 dp and floors down below it; vertical padding left alone on purpose | `frontend/tests/responsive.test.ts` (16 assertions: ≥80% coverage on both denominators = 96/110 overall and 96/97 standalone, `Dimensions.get` = 0, zero bare horizontal-padding literals, `pad()` identity at 360→1366 px + tightening at 320/340/359, inventory §1 cross-check); `tsc` 0; 26/26 suites, 618/618; eslint unchanged |
| **UI-008** | ✅ Documented | 3.6 — `docs/DARK_MODE_DESIGN.md`: ThemeContext + `mode` (`light`/`dark`/`system`), 161-key token indirection (overlay 20 → 161 keys), AsyncStorage persistence without a cold-start flash, the `COLORS` import-time-binding hazard, the fixed-dark-token exclusion, the 460-inline-`rgba()` work item, and an 8-task rollout (T1–T8) with a per-screen verification checklist. **No runtime change** (approved scope: docs only) | Design doc exists; `git status` shows markdown-only deltas for 3.6; `tsc` 0; jest 26/26, 618/618; eslint baseline unchanged |

**Phase 3 verification snapshot:**

| Check | After Phase 2 | After 3.1 | After 3.2/3.3 | After 3.4 | After 3.5 |
|---|---|---|---|---|---|
| Frontend jest | 22/22 suites, 320/320 | 23/23 suites, 399/399 | 24/24 suites, 499/499 | 25/25 suites, 602/602 | **26/26 suites, 618/618** |
| `tsc --noEmit` | 0 errors | 0 errors | 0 errors | 0 errors | **0 errors** |
| `eslint .` | 7 errors (pre-existing), 3,689 warnings | 7 errors, 3,586 warnings | 3 errors, 3,548 warnings | 3 errors (all pre-existing), 772 warnings | **3 errors (all pre-existing), 772 warnings** |
| Stack screens on `PageHeader` | 6/77 | 77/77 | 77/77 | 77/77 | 77/77 |
| Screens on `AsyncView` | 23/81 data screens | 23/81 | 81/81 | 81/81 | 81/81 |
| Literal hex in `frontend/app` | 2,951 | 2,951 | 2,840 | 68 (allowlisted: exported-CSS templates + 2 comments) | **68** (unchanged) |
| Standalone screens with `theme.`/`COLORS.` refs | 88/97 | 88/97 | 93/97 | 97/97 | **97/97** |
| Screens on the `theme.screen` responsive helper | 21 | 21 | 21 | 21 | **96/110 (87.3%)**, 96/97 standalone |

The 21 in the responsive row is Phase 1's count of `useWindowDimensions`/`Dimensions.get`/`theme.screen`
users. Re-measured with the gate's own method immediately before 3.5 it was **25 screens (26 call
sites)** — all `Dimensions.get('window')` — and every one of them is now `theme.screen`; the helper
row above counts `theme.screen.` references, which the codemod added to 96 files.

Four of the seven pre-existing eslint errors were fixed as a side effect of 3.2: the three
conditional `useMemo` calls in `(college_admin)/attendance.tsx` (the early-return that guarded
them is gone) and the ternary expression statement in `exam-prep-practice.tsx`. The three that
remain are unrelated to this work (one in `exam-prep-question-manager.tsx`, two `display-name`
in role tests).

The warning collapse at 3.4 (3,548 → 772) is UI-001 itself: the repo's
`no-restricted-syntax` guardrail flags every raw hex `Literal`, and ~2,776 of those warnings
were the literals the codemod replaced. The 772 that remain are unrelated rules plus **204 raw
hex warnings in `src/**` components — outside the approved UI-001 scope (`frontend/app/**` only)
and still guarded by the same rule**.

---

## 4.2 Phase 4 remediation status (Accessibility — P2/P3 UI)

> Phase 4 started 2026-10-28. Approved scope: UI-007 accessibility labels (4.1), UI-012 shared
> destructive-action confirmation (4.2), UI-011 consolidate on `lucide` icons (4.3).

| ID | Status | What changed | Verification |
|---|---|---|---|
| **UI-007** | ✅ Fixed | 4.1 — an AST codemod (`scripts/apply-a11y.js`) over `frontend/app/**` + `frontend/src/**` added **639 `accessibilityLabel`, 756 `accessibilityRole`, 156 `hitSlop`** across 97 files (totals 170/47/73 → **837/805/205**). Labels derive from each control's own text — static strings, string conditionals, `cond && <JSX>` guards and `||` defaults, template-wrapped as `` accessibilityLabel={`${expr}`} `` so the prop is always a `string` for tsc (one backtick-bearing expression brace-wrapped instead); the **124 icon-only controls** got hand-authored labels from `scripts/a11y-labels.json` (153 entries keyed `path:line`), including meaningful names for Trash2/X/Chevron buttons ("Delete book", "Clear search", "Next month", …). All 12 raw `Switch`es were labelled with `accessibilityRole="switch"`. `hitSlop={8}` went onto icon-only targets; full-screen backdrop `Pressable`s were exempted by style match. Shared components (`src/ui.tsx` Button/GradientButton/ChipBtn/PageHeader/Card, `ToastContext`, `UserManagement`, Jitsi modal) were labelled at the source so their call sites inherit it. `<TextInput>` (237) is out of gate scope — `placeholder` already acts as the hint on both platforms; explicit labels are a documented follow-up | `frontend/tests/accessibility.test.ts` (8 assertions: every raw `Pressable`/`TouchableOpacity`/`Switch` in `app/**` and `src/**` labelled; every control has a role; icon-only controls have `hitSlop`; every screen with controls has ≥1 label; zero-label screen list = 13 aliases + 6 control-less; inventory §1 cross-check = 837/805/205); `tsc` 0; suites green; eslint baseline unchanged |
| **UI-012** | ✅ Fixed | 4.2 — new `src/utils/confirm.ts#confirmDestructive({ title, message, confirmLabel, cancelLabel, onConfirm })`: a shared `Alert.alert` with `Cancel` (style `cancel`) + a destructive-labelled confirm button. An AST codemod (`scripts/apply-confirm.js`) migrated **all 21 hand-rolled cancel/destructive alert pairs across 17 files** onto it, preserving each site's exact title, message and button labels ('Keep', 'Keep Pass', 'Vacate Bed', …); non-destructive alerts (success/error toasts, rating prompts, default-style confirms such as book-return) are left untouched **by construction** — the codemod only matches exactly `[cancel, destructive]` two-button arrays. Measured baseline: **0 press-bound delete paths were unguarded**, but three confirmation styles coexisted (21 alert pairs + 8 inline tap-again flows); the tap-again flows were kept as deliberate inline UX and both styles are now gate-enforced. Screens referencing a confirmation prompt: 25 → **26** | `frontend/tests/confirm-destructive.test.ts` (5 assertions: the helper wraps a cancel + destructive alert; the destructive-scanner fires; **every press-bound destructive action confirms first** — `method: 'DELETE'`, delete-ish API path, or delete-ish same-file callee one level deep; every call site imports the helper; inventory §1 cross-check = 26); `tsc` 0; suites green; eslint baseline unchanged |
| **UI-011** | ✅ Fixed | 4.3 — `src/components/Ionicons.tsx` (a string-name wrapper mapping ionicon names onto lucide components) deleted. The 3 screens that imported it (`(college_admin)/payment-settings`, `(college_admin)/subscription`, `(faculty)/exam-generator` — 27 usage sites) now import lucide components directly via `scripts/migrate-icons.js`. Dynamic name sources became components: EmptyBlock takes `Icon: React.ElementType` (call sites pass `Icon={FileText}`/`Icon={Files}`), the tab array stores components rendered as the valid JSX member-expression `<t.icon/>`, and a self-contained `TypeIcon` replaces the string-returning `getTypeIcon`. Eight names that were silently falling back to a generic `List` icon (`flash`→`Zap`, `warning`→`TriangleAlert`, `eye`/`eye-off`→`Eye`/`EyeOff`, `save`→`Save`, `create`→`Pencil`, `document-text-outline`→`FileText`, `documents-outline`→`Files`) now render their intended glyph | `frontend/tests/icons.test.ts` (6 assertions: wrapper file deleted; **zero case-sensitive `Ionicons` refs** in `app/**`+`src/**`; only icon library imported is `lucide-react-native`; no other icon/vector package in package.json; the 3 migrated screens import lucide; ≥100 files use lucide — 114 at 4.3); `tsc` 0; suites green; eslint 3 errors / **771 warnings** (one below baseline — deleting the wrapper removed a warning) |

**Phase 4 verification snapshot:**

| Check | Before 4.1 | After 4.1 | After 4.2 | After 4.3 |
|---|---|---|---|---|
| Raw controls labelled (app 727 + src 65 = 792) | 165/792 | **792/792** | 792/792 | 792/792 |
| `accessibilityLabel` / `accessibilityRole` / `hitSlop` totals | 170 / 47 / 73 | **837 / 805 / 205** | 837 / 805 / 205 | 837 / 805 / 205 |
| Screens with interactive controls but no label | 49 standalone | **0** | 0 | 0 |
| Screens with zero `accessibilityLabel` | 62 | **19** (13 aliases + 6 control-less) | 19 | 19 |
| `Switch`es labelled with `role="switch"` | 0/12 | **12/12** | 12/12 | 12/12 |
| Hand-rolled `Alert.alert` cancel/destructive pairs | 21 (3 cancel-label styles) | 21 | **0** (all on `confirmDestructive()`) | 0 |
| Press-bound destructive actions confirmed | 22/22 | 22/22 | **22/22** (gate-enforced) | 22/22 |
| Screens referencing a confirmation prompt | 25 | 25 | **26** | 26 |
| Files importing an icon system other than lucide | 3 (27 sites via the `Ionicons` wrapper) | 3 | 3 | **0** (wrapper deleted; 114 files on lucide) |
| Frontend jest | 26/26 suites, 618/618 | 27/27 suites, 626/626 | 28/28 suites, 631/631 | 29/29 suites, 637/637 |
| `tsc --noEmit` | 0 errors | 0 errors | 0 errors | 0 errors |
| `eslint .` | 3 errors (all pre-existing), 772 warnings | 3 errors (all pre-existing), 772 warnings | 3 errors (all pre-existing), 772 warnings | 3 errors (all pre-existing), **771** warnings (deleting the wrapper dropped one) |

The six control-less screens are `index.tsx` (splash), `analytics`, `events`, `gatepass`,
`localshare-active` and `localshare-join` — they render no `Pressable`/`TouchableOpacity` at all,
so there is nothing for a screen reader to operate but their text. The 13 aliases re-export a
labelled screen. TextInput labels (237 inputs, 14 currently labelled) are the documented
follow-up if accessibility QA later wants explicit field names beyond `placeholder`.

---

## 4.3 Phase 5 remediation status (Performance — P1/P2/P3)

> Phase 5 started 2026-10-29. Approved scope: PERF-001 chat/users aggregation (5.1),
> PERF-002 pagination on list endpoints (5.2), PERF-003 split >1,000-LOC screens (5.3),
> PERF-004 cache invalidation on writes (5.4), SEC-020 security audit trail (5.5).

| ID | Status | What changed | Verification |
|---|---|---|---|
| **PERF-001** | ✅ Fixed | 5.1 — `GET /api/chat/users` (`backend/src/routes/chat.js`) rewritten from **1 + N queries** (one `chat_messages.findOne` per user in the college) to **2 route queries issued in parallel**: the users list, and one aggregation (`$match` on `{senderId: me} OR {receiverId: me}` → `$sort {createdAt: -1}` → `$group` by the conversation partner keeping `$first`). That is a constant **3 queries per request including auth**, for any college size. Response shape and semantics are unchanged (latest message wins in either direction; users with no conversation get `null`). The forward compound index `{senderId: 1, receiverId: 1, createdAt: -1}` already existed in `src/db.js`; the **reverse `{receiverId: 1, senderId: 1, createdAt: -1}`** was added so the "they sent it" `$or` branch is an index seek too | `backend/tests/chat-users.test.js` (3 assertions: response correctness with out-of-order inserts and a no-message user; **constant query count** — 2 users queries (auth `findOne` + list `find`) + exactly 1 chat_messages `aggregate`, counted by wrapping `db.collection` with a depth guard because the driver's `findOne` is implemented on top of `find`; `explain()` of the exact pipeline shows the OR subplan with **IXSCAN on both branches and no COLLSCAN**). Backend jest: **13/13 suites, 126/126 tests** |
| **PERF-002** | ✅ Fixed | 5.2 — **every list endpoint paginated.** An AST audit of all 31 route files found 103 list-ish GET handlers: **85 unbounded** (`find().toArray()` with no `skip`/`limit`), 18 hard-limited, 10 already paged. **59 converted** — 49 by the idempotent codemod `scripts/apply-pagination.js` (const-bound chains inside `try {}`, `.map()` derivations, `{success, items}` envelopes, projection options, `_req`-named request params, per-file `../utils` import injection) + 10 hand-fixed (enrichment/ternary/multi-branch handlers: attendance `/classrooms` `/schedules` `/sessions/mine`, attendance-analytics `/leave-requests`, assessments `/history`, exam-prep `/my-attempts`, academics `/timetable`, live-classes `/`, placement `/drives`, mentorship `/mentors`). Convention: `paginationParams(req.query, {defaultSize, maxSize})` + `sendPaginated(res, items, total)` — **response body unchanged (plain array)**, total in the **`X-Total-Count`** header for the Phase 6 load-more UI. Sizing: existing literal `.limit(N)` → `N/N` (exact preservation, e.g. `/gatepass/all` stays 100); unbounded → `500/500` (bounded worst case without truncating what the no-paging frontend currently shows). Documented caveats: `/drives` `eligibleOnly` filters page-then-filter (X-Total-Count is pre-filter); `/mentors` relevance sort applies within the page. **41 exemptions** reviewed into the gate's table: aggregates/stats/reports (23), thread page-windows needing frontend load-more first (3), detail/profile views (11), manual-pagination contracts kept as-is (3), export (1) | `backend/tests/pagination.test.js` (4 assertions: **static AST coverage scan** — every `find().toArray()` + `res.json` handler must call `paginationParams` or sit in the EXEMPT table, and stale exemptions fail so the table cannot rot; **live**: `page`/`pageSize` windows don't overlap, `X-Total-Count` is the unpaged total, body stays an array). Backend jest: **14/14 suites, 130/130 tests** |
| **PERF-003** | ✅ Fixed | 5.3 — screen splitting with the generic AST splitter `scripts/split-screen.js` (kept; takes `<screen.tsx> <feature-dir> <CompA,...>`): moves top-level section components to `frontend/src/screens/<feature>/<Name>.tsx` with per-component import filtering, shared module consts to `constants.ts` (`constants.tsx` when a moved const holds JSX; + screen-local `type`/`interface` declarations referenced by moved code, `import type`-wired) (+ helper functions to `helpers.tsx`, mutual fixpoint, destructured consts supported), and the StyleSheet split by `styles.<key>` usage (single-consumer keys local, shared keys → `sharedStyles.ts` with references rewritten); aborts on style spreads / dynamic `styles[` / non-literal keys. Monolith mains get `scripts/wrap-section.js` first (wraps one `{cond && (` … `)}` JSX section **or** — in element mode — one bare `<Tag>` … `</Tag>` block like a `<Modal>` — dotted tags such as `<Animated.View>` included — **or** — in the newest fn mode — a component-scope renderer closure `const renderX = () => (…)` / `= () => {…}`, whose name survives as a 1-line delegate so `renderX()` calls still work — into a top-level component with prop wiring (zero-prop sections allowed too), auto-annotating callback params that lose contextual typing, same file; then **one** splitter run moves everything out — the splitter is not idempotent, a second run re-imports `sharedStyles` and re-partitions style keys). **15 of 15 done (complete) — `(college_admin)/attendance`: 2,142 → 343 LOC**, **`attendance` (student): 1,223 → 577 LOC**, **`attendance-advanced`: 1,179 → 577 LOC**, **`live-class`: 1,172 → 486 LOC**, **`mentorship`: 1,110 → 610 LOC**, **`skill-profile`: 1,066 → 511 LOC**, **`(college_admin)/academic-management`: 1,119 → 525 LOC**, **`leave-management`: 1,008 → 551 LOC**, **`library`: 1,461 → 544 LOC**, **`id-card`: 1,418 → 474 LOC**, **`face-enroll`: 1,372 → 554 LOC**, **`hostel`: 1,358 → 532 LOC** (attendance screens: overview section wrapped into `OverviewSection`, then 7–8 components each into `src/screens/attendance-{admin,student,advanced}/`; live-class/mentorship/skill-profile purely mechanical; academic-management: 3 tab sections + 5 modals + `SectionHeader` into `src/screens/academic-management/`, using both wrap modes; leave-management: both modals via element mode into `src/screens/leave-management/`; library: 10 sections — 2 heroes, 5 tabs, the segmented tab bar, 2 modals — into `src/screens/library/`; id-card: stylesheet renamed `s` → `styles`, 6 wraps + 3 pre-existing components into `src/screens/id-card/`; face-enroll: 7 renderer closures lifted via the new fn mode + 4 pure image-quality estimators hand-lifted to `imageQuality.ts`, `renderStep` dispatcher stays in main; hostel: 13 wraps — 2 heroes + 6 tabs (cond), segmented bar + 4 modals (element) — into `src/screens/hostel/`, with a zero-prop `MessTab` allowed by a `wrap-section.js` relaxation); (parent)/attendance: 8 wraps — header bar, ward banner, quick-tabs bar, leave modal (element) + the 4 tab sections (cond) — into `src/screens/parent-attendance/`, largest WardSummary 215; transport: 10 wraps — 2 heroes + 4 tab sections (cond), segmented bar + 3 modals (element) — into `src/screens/transport/`, largest RoutesTab 166; academic-enrollment: 6 element-mode wraps — the whole `<AsyncView>` tab-content block (incl. its tab ternary) as `TabContent`, the FAB, and 4 sheet modals — into `src/screens/academic-enrollment/`, largest TabContent 309. All components under the 600-LOC target (largest: CatalogTab 234; note OverviewTab 541 from the first split). 0 screens >1,000 LOC (`SCREEN_INVENTORY.md` §5; largest screen now `placement` at 993). Discovered, documented not fixed (behaviour-preservation mandate): pre-existing template-literal `accessibilityLabel={...}` a11y bugs (10+ sites in the admin attendance screen at HEAD) and 139 hex literals in Phase 3's `src/screens/**` extracts outside UI-001's `app/`-only count | `npx tsc --noEmit` **0 errors** (strict, behaviour gate) + frontend jest **29/29 suites, 637/637 tests**; gates updated: `tests/async-view.test.ts` counts `<AsyncView` across the screen **and** its `src/screens/...` imports (`screenSources()`); `tests/responsive.test.ts` does the same for `theme.screen` (`screenUsesHelper()`/`fileUsesHelper()`); `tests/accessibility.test.ts` reads labels the same way (`screenHasLabel()`) and its control-count sanity floors were re-based for the app→src extract migration (593+211=804 vs 792 at 4.1; re-based again to the stable combined invariant, 804 = 544+260, floors >650/>400/>150); `tests/all-screens.test.tsx` runs with a file-scoped `jest.setTimeout(120000)` (its 190 tests pass alone in ~60s but flaked on the global 30s under full-run load); `tests/confirm-destructive.test.ts` resolves `onPress` handlers across the screen unit (app route file + transitive `@/src/screens/...` imports) with cross-file-safe `getText()` — the destructive-press count is back to 22, the 4.2 baseline; `SCREEN_INVENTORY.md` regenerated after each split (split screens' rows only; hex total still 68) |
| **PERF-004** | ✅ Fixed | 5.4 — **caches wired + invalidated on every write that changes them, read-after-write returns fresh data.** Frontend: `api.ts` owns an invalidator registry (`registerCacheInvalidator`, so `api()` has no hook dependency / import cycle; suites that `jest.mock` the module just have nothing registered) and `cacheFeaturesOf(path)` = first two path segments (query string + `/api/` stripped) + cross-path aliases (`/^\/(admin\/)?courses/` adds `academic`, `/^\/academic\/(subjects|assignments)/` adds `courses` — subjects live in the `courses` collection); every non-GET invalidates the intersecting `useFetch` `memoryCache` entries **at request start and again after success** (the cache itself stays in `useFetch`, 60s TTL; empty feature set ⇒ clear all). Backend: the exported TTL cache (`utils.js`, 30s/200) now actually has callers — `GET /chat/users` keyed `chat-users:<user>:<url>`, and the 5 academic reference lists (`sessions`/`programs`/`branches`/`sections`/`subjects`) keyed `academic-ref:<res>:<user>:<url>` — **always per user**, because those responses are college/role-filtered and must never be shared. Invalidation by resource prefix: `POST /chat/messages` → `cacheInvalidate('chat-users:')`; a `router.use` non-GET middleware in `academic-structure.js` (`REF_WRITE_PATHS`, incl. `/academic/assignments` → `subjects`, whose POST mirrors `facultyId` onto a course); `academics.js` `invalidateSubjectsRefCache()` at all 4 `/courses` write sites. Side-effecting GET (`chat GET /messages/:userId` marks read) is exempt — never cached — and every cache check sits **after** query-param validation so 400s aren't masked. Gates: `frontend/tests/cache-invalidation.test.tsx` (6: cache-hit within TTL, read-after-write freshness, query-variant invalidation, sibling-feature survival, courses→subjects alias e2e, `cacheFeaturesOf` units) + `backend/tests/cache-invalidation.test.js` (5: a `trackQueries(db, names)` helper wraps `db.collection` counting `find`/`findOne`/`aggregate`/`countDocuments` depth-guarded — cache-hit query counts, read-after-write freshness, per-user isolation, `X-Total-Count` survives the hit, `/courses` → subjects cross-file invalidation, sibling-resource survival). |
| **SEC-020** | ✅ Fixed | 5.5 — **security audit trail reusing the attendance-correction pattern.** `backend/src/audit.js` (`securityAudit` / `securityAuditOr500`) appends one row per sensitive mutation to the new **insert-only** `security_audit_log` (actor id/name/role, ip, user-agent, college scope, action, target, small `details` JSON — never passwords; a log failure answers 500 "applied but could not be logged", never silently dropped). Covered: `user.create` (temporary-password flag), `user.update` (from→to diff of role/status/email/…), `user.toggle_status`, `user.delete` (identity of the deleted account survives), `user.bulk_import` (counts), and super_admin `college.create`/`update`(diff)/`delete`. Read side `GET /api/admin/audit-log` (`routes/admin-audit.js`): college_admin+super_admin, `collegeFilter`-scoped, super_admin `?college_id=` narrowing, `?action`/`?target_type`/`?actor_id` filters, paginated with `X-Total-Count`, **GET only by design**. 4 indexes in `db.js`. Gate: `backend/tests/security-audit.test.js` (11 tests — attributable row per mutation incl. role escalation, **static scan asserting no source file mutates/deletes a `security_audit_log` document**, GET-only router, RBAC scoping, filters/pagination, no credentials in the log). Found & fixed en route: `admin-users.js` compared `String(user.collegeId) !== req.userCollegeId` (an ObjectId) so every college_admin edit/suspend/delete 403'd — both sides now normalised; `resetDb()` (tests/helpers/db.js) clears `security_audit_log`. Backend jest 16/146. |

**Phase 5 verification snapshot (grows with each step):**

| Check | After 5.1 | After 5.2 | After 5.3 (split 1) |
|---|---|---|---|
| `/chat/users` database queries per request | **3** (auth + users list + one aggregation) — was 2 + N | unchanged | unchanged |
| `chat_messages` indexes | forward **+ reverse** `{receiverId, senderId, createdAt}` (165 total, 0 failed) | unchanged | unchanged |
| Aggregation plan (`explain`) | OR subplan, IXSCAN ×2, no COLLSCAN | unchanged | unchanged |
| List-ish GET handlers (`find().toArray()` + `res.json`) | 10 paginated | **every one paginated or in the reviewed exemption table (41)** — gate test enforces 0 violations | unchanged |
| Unbounded list reads | 85 | **0** | 0 |
| Largest single list response | unbounded | **500 items max** (`X-Total-Count` carries the rest) | unchanged |
| Screens >1,000 LOC | 15 | 15 | **8** (attendance ×3 2,143→343/1,223→577/1,179→577; live-class 1,172→486; mentorship 1,110→610; skill-profile 1,066→511; academic-management 1,119→525) |
| Largest single file/component | — | — | 541 LOC (`OverviewTab`) — under the 600 target; screen mains 480–485 |
| Frontend `tsc --noEmit` | 0 errors | 0 errors | **0 errors** |
| Frontend jest | 29/29 suites, 637/637 | 29/29 suites, 637/637 | **29/29 suites, 637/637** |
| Backend jest | 13/13 suites, 126/126 | **14/14 suites, 130/130** | unchanged |

---

## 4.4 Phase 6 remediation status (Product completeness — P1/P2)

> Phase 6 started 2026-10-31. Approved scope: the product decisions the earlier phases deferred
> — **Q2** (Super Admin persona → FUNC-003/UI-013, step 6.1) and **Q5** (endpoint triage →
> FUNC-011, step 6.2 — decisions recorded, nothing deleted speculatively). Step 6.4 (FUNC-012
> alias cleanup) executes alongside 6.1; 6.3 (FUNC-010 id-card) followed it; 6.2 (FUNC-011
> endpoint triage) closed it — every endpoint now has a caller or a recorded decision.

| ID | Status | What changed | Verification |
|---|---|---|---|
| **FUNC-003** | ✅ Fixed (6.1) | **Q2: build the persona.** The three `(super_admin)` screen aliases became real screens: `dashboard` + `reports` are dedicated platform screens over the already-cross-tenant `/dashboard/admin`, `/analytics/admin` and `/colleges` endpoints (backend needed no change — `collegeFilter(req)` returns `{}` for super_admin), and `users` is a documented wrapper hosting the shared `UserManagement` with `title="Platform Users"` and a super_admin-only college scope strip (chips → `/admin/users?college_id=<id>`). Backend: `GET /api/admin/users` accepts `?college_id=` for super_admin only — 400 on a malformed id, **ignored for college_admin** so a tenant admin can never widen their scope | `frontend/tests/super-admin-persona.test.tsx` (7 tests: platform stats, cross-tenant user list + scope narrowing, labels/roles); `backend/tests/platform-scope.test.js` (2 tests: all-college list + narrowing + malformed 400, college_admin cannot widen) |
| **UI-013** | ✅ Fixed (6.1) | The shared `(student)/profile` stayed one screen but became **role-aware**: `ROLE_LABEL` pill in the hero and info grid (Student/Parent/Faculty/College Admin/Super Admin), and the `/face/profile` request is gated to students via `useFetch(isStudent ? '/face/profile' : null)` — non-students no longer fetch student-only face data | same persona suite; `tsc --noEmit` 0 |
| **FUNC-012** | ✅ Fixed (6.4) | 13 → **10** one-line aliases: the three `(super_admin)` aliases were superseded by 6.1's real screens, and every remaining alias file now carries a `FUNC-012` header comment declaring it a documented wrapper (route-name stability for deep links) + a `SCREEN_INVENTORY.md` §4 row. `(super_admin)/profile`/`users` are documented wrappers too, not duplicates | `tests/async-view.test.ts` + `responsive` + `theme-tokens` (100 standalone / 10 alias splits); `SCREEN_INVENTORY.md` §1/§4 |
| **FUNC-010** | ✅ Fixed (6.3) | **Decision: wired via AuthContext, documented.** `id-card` renders `useAuth().user`, hydrated from `GET /auth/me` → `serializeUserWithCollege` (the exact card fields: `student_id`, `collegeName`, `department`, `year`, `cgpa`) — no hard-coded identity, no direct `api()` call needed. Size goal met by extracting the share/download flows verbatim to `src/screens/id-card/exporters.ts`: **474 → 395 LOC**; the print-CSS template stayed in the route file so no hex gate moved | `frontend/tests/id-card-data.test.tsx` (4 tests: seeded values render; second seed changes every value with no leakage; <400 LOC + extract import; inventory LOC sync); `tests/id-card-download.test.tsx` (6) still green |
| **FUNC-011** | ✅ Fixed (6.2) | **Q5: triage, record, delete nothing.** `scripts/endpoint-usage.js` enumerates the live router stack (the audit's own method) and scans `frontend/**` by parsing each call's first argument structurally — literals, templates, ternaries, concatenation, path variables (`const auditPath = …` → `useFetch(auditPath)`) and file-local `useMutate` wrappers — with **segment-shape** coverage (no prefix over-count). Result: **370 endpoints, 307 called, 63 uncalled**, each with a decision in `scripts/endpoint-decisions.json` → generated `docs/ENDPOINT_TRIAGE.md`: **38 wire-up / 10 defer / 9 remove-candidate / 6 keep** (webhooks, OAuth redirect, health probes, `historyPath()` helper). The remove-candidates are proven duplicates (`/admin/courses` = array aliases of `/courses`; `/fees/my` byte-identical to `/fees/me`; `/attendance/notify-absentees` = the called `/admin/notifications/absentees`; legacy `gatepass/{all,approve}` vs `gate-passes`); **nothing was removed in 6.2** | `backend/tests/endpoint-triage.test.js` (3 tests: doc == live regeneration, every uncalled endpoint decided with evidence-bearing note, no stale decisions + 370 total); `node scripts/gen-endpoint-triage.js` exits non-zero on missing/stale decisions |

**Phase 6 verification snapshot (after 6.1 + UI-013 + 6.4 + 6.3 + 6.2):** `tsc --noEmit` **0 errors**;
frontend jest **32/32 suites, 660/660**; backend jest **18/18 suites, 151/151**.

---

## 4.5 Phase 7 remediation status (Hardening & dependencies)

> Phase 7 started 2026-11-05. Scope: the hardening items Phases 2–6 deferred — dependency
> upgrades (7.1), fail-fast CORS (7.2), keychain tokens (7.3), JWT revocation (7.4), upload
> allowlist (7.5), timing-safe compares (7.6), log redaction (7.7), lint ratchet (7.8) and the
> architecture leftovers (7.9).

| # | ID(s) | Status | What changed | Verification |
|---|---|---|---|---|
| 7.1 | SEC-015 | ✅ done | **Backend `npm audit --omit=dev`: 13 → 0.** In roadmap order: `socket.io` 4.8.3 → 4.8.4 (engine.io 6.6.11 / socket.io-parser 4.2.7); `multer` already 2.5.0 (advisory range was 2.0.0–2.4.0); **zod 3.25.76 → 4.6.7** — the v4 evaluation found only 3 schema files (`auth.js`, `twilio.js`, `google.js`) using `z.object/z.string().trim().email()/.min/.max/.regex/z.enum/.optional` + `safeParse`, and every route returns its own static message on failure (zod error text is never surfaced), so v4 is a drop-in; the re-resolution then exposed a fresh **critical `tar`** advisory via bcrypt 5's `@mapbox/node-pre-gyp` (tar 6.x has no fix in range) → **bcrypt 5.1.1 → 6.0.0**, which replaces node-pre-gyp with `node-gyp-build` and removes the whole chain; `uuid` (via exceljs, only `uuidv4()` called — no buf/v3/v5/v6 path) pinned by **npm `overrides` to 11.1.1** instead of npm's offered exceljs **downgrade** to 3.4.0. **Frontend: 31 → 8 (0 critical, was 1):** `npm audit fix` was blocked by the Jitsi `async-storage@1.23.1` peer conflict → `frontend/.npmrc` now records `legacy-peer-deps=true` (RN 0.81 needs async-storage 2.2.0; ARCH-003), which unblocked the non-breaking fix (shell-quote **critical** gone, socket.io-parser, nanoid, js-yaml, brace-expansion, browserslist…); Yarn-style `resolutions` (uuid/plugin-kit/postcss — npm ignores `resolutions`) were converted to npm-native **`overrides`** plus four verified pins: `@grpc/grpc-js@1.14.7` (firebase's `~1.9.0` range; the gRPC transport is unreachable in React Native and npm's "fix" is a forbidden firebase downgrade), `@xmldom/xmldom@0.8.15` (same-line patch of Jitsi's exact 0.8.13), `decode-uri-component@0.5.1` and `html-parse-stringify2@2.0.2` (deep-link query parsing + i18n HTML parse). The 8 residuals are all fixable only by `@jitsi/react-native-sdk` 12 → 13 (native major, video calls — needs the manual device pass) or by a downgrade (`react-native-svg-transformer` 1.2.0 → 0.14.3 for a **low**, dev-only `deepmerge`); `image-size` is metro/dev build tooling parsing our own repo assets | `npm audit --omit=dev`: backend **0**, frontend **8 (0 critical)**; backend jest **18/18, 151/151** after each backend bump; frontend `tsc --noEmit` **0** + jest **32/32, 660/660**; exceljs xlsx round-trip smoke + bcrypt hash/compare smoke under the new versions; eslint still runs (3 errors — owned by 7.8) |
| 7.2 | SEC-014 | ✅ done | **Production fails fast on an empty CORS allow-list.** `assertProductionCorsConfigured()` (exported from `src/app.js`) parses `CORS_ORIGINS` exactly like the middleware (split → trim → drop empties) and throws `CORS_ORIGINS is empty in production — refusing to start (SEC-014)` when `NODE_ENV=production` yields nothing; `createApp` calls it (covers every embedder) and `server.js` calls it at the **top of `main()`** so a cluster primary refuses before forking respawn-looping workers and before `connectDB`. Dev/test keeps the warn + permissive fallback, so nothing existing broke. The Render dashboard value is unverifiable from the repo (`render.yaml` keeps `sync: false`) — a comment there now records the requirement, turning "unset in production" from a silent all-origins-with-credentials state into a loud startup failure | `backend/tests/cors-failfast.test.js` (8 tests: throw on empty/whitespace-only/comma-only, guard exported, configured origins start, only allow-listed origins reflected with credentials while a foreign origin gets no `Access-Control-Allow-Origin`, dev/test stay permissive, parser cases); manual spawn `NODE_ENV=production CORS_ORIGINS= node src/server.js` ⇒ **exit 1** with the SEC-014 message before DB/fork |
| 7.3 | SEC-016 | ✅ done | **Auth token moved to the platform Keychain/Keystore.** Added `react-native-keychain@10.0.0` (no transitive deps, ships types) and implemented the previously-unused `secure*` seam in `src/utils/storage/index.ts` over it: one GenericPassword entry per key (`vishva-erp-secure:auth_token`), `accessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` (device-only = never in an unencrypted backup — the leak the finding describes); keychain 10's `false | Result` return is normalised to boolean so the wrapper keeps its `Promise<boolean>` contract; helpers still never throw. Web (`index.web.ts`) keeps the documented AsyncStorage fallback — browsers have no Keychain. `api.ts`: `getToken()` reads Keychain first, then **dual-reads the legacy plaintext** `campus_erp_token`, migrates it into the Keychain and deletes the plaintext (pre-upgrade sessions keep working, no plaintext remains); `setAuth()` writes the Keychain and drops the plaintext copy, but on Keychain failure falls back to the legacy write so **login never breaks** (migration retried on next read); `clearAuth()` wipes Keychain + both AsyncStorage keys; the user record stays in AsyncStorage (non-sensitive UI data). Jest gets an in-memory `react-native-keychain` fake in `jest.setup.js` (`_store` for resets) so the real dual-read logic runs in tests | `frontend/tests/secure-token.test.tsx` (5 tests: token Keychain-only with `campus_erp_token` absent from disk; pre-7.3 session served → migrated → scrubbed; fresh device + `clearAuth` → null; Keychain-failure degradation then recovery migration; hostile Keychain never throws); frontend jest **33/33, 665/665**; `tsc` **0**; eslint 3 errors/1,168 warnings unchanged (my files 0 errors); manual Android login/logout cycle = Phase 8 device pass (iOS needs `pod install`) |
| 7.4 | SEC-017 | ✅ done | **`tokenVersion` claim — instant revocation instead of a refresh-token rebuild.** `issueToken` (backend/src/auth.js) now embeds `tokenVersion: Number(user.tokenVersion) || 0`; `userFromToken` — shared by the HTTP middleware **and** `socket.js` — rejects any token whose claim no longer equals the user record's current version, so a mismatch is an immediate **401** rather than "valid until `JWT_EXPIRES_IN=7d`". The single route that can change a role (`PUT /api/admin/users/:id`) adds `$inc: { tokenVersion: 1 }` **only when the role actually differs** (`update.role && String(update.role) !== String(user.role)`) — a cosmetic rename keeps sessions alive; the `$set`/`$inc` pair shares one update document. Status changes deliberately do NOT bump: suspension is already enforced per request (403 on the next call) and reinstatement should not force a re-login. **Exact backward compatibility:** users created before 7.4 have no field and old tokens have no claim → both sides read `0` → every pre-upgrade session keeps working until its own expiry, and the first role change afterwards revokes all stale tokens at once. The refresh-token / short-lifetime option was rejected on purpose: with no refresh flow in the app, cutting `JWT_EXPIRES_IN` to ~2h would log everyone out every 2 hours (a UX regression, not a fix); the claim closes the actual revocation hole the finding describes. `render.yaml` keeps `JWT_EXPIRES_IN=7d` | `backend/tests/token-revocation.test.js` (4 tests: role change ⇒ old token **401** + fresh `/auth/login` token works and carries the new role; non-role edit does not revoke; pre-7.4 token with **no claim** against a user with **no field** is accepted; unit — bump ⇒ old `null`, fresh `issueToken` accepted, wrong-version claim rejected); full backend jest **20/20, 163/163** |
| 7.5 | SEC-018 | ✅ done | **Upload MIME allowlist + decoded-size cap before Cloudinary.** New `backend/src/uploadGuard.js` gates `POST /upload/image` in four ordered steps: (1) an optional `data:<mime>;base64,` prefix must declare an allow-listed type (`image/jpeg|png|webp` — SVG/`text/*` refused); (2) the **encoded** length is compared against `MAX_IMAGE_BYTES = 5 MB` *decoded* (~6.7 M encoded chars) so an oversize body is rejected without ever being decoded; (3) explicit structural base64 validation (regex + `length % 4` remainder — `Buffer.from` silently drops invalid characters, so the check cannot be delegated to it); (4) the decoded bytes are **sniffed** by magic number (`FFD8FF`, 8-byte PNG magic, `RIFF`…`WEBP`) — the declared prefix is only a claim, the sniff decides, so a payload claiming `image/jpeg` with PNG bytes becomes `image/png` and raw JS/text/truncated data ⇒ `400` with a static user-safe message. Cloudinary is never called on a rejection; `uploadImage(base64, folder, mime)` now receives the sniffed mime instead of the hard-coded `data:image/jpeg` prefix. Exam-prep's separate `multer` import path is out of scope for this finding (already 10 MB / 1 file, memory storage) | `backend/tests/upload-guard.test.js` (14 tests: three formats accepted by sniff; declared `text/javascript` **and** raw JS ⇒ 400 (the finding's verification target); SVG data-URL ⇒ 400; oversize rejected on encoded length before decode; invalid base64 ⇒ 400; lying `image/jpeg` claim over PNG bytes sniffed to `image/png`; newline-wrapped base64 accepted; HTTP — 400s never reach Cloudinary, real PNG forwarded with sniffed `image/png`, unauthenticated ⇒ 401); full backend jest **21/21, 177/177** |
| 7.6 | SEC-019 | ✅ done | **Every webhook/OTP/signature comparison is now constant-time.** New shared `safeCompare(a, b)` in `backend/src/utils.js`: both inputs → UTF-8 buffers, **byte** length compared first (mismatch ⇒ `false` without calling `timingSafeEqual`, which *throws* on unequal lengths — otherwise a wrong-length signature would turn a 403 into a 500; byte measurement also protects against equal-code-unit multi-byte strings), then `crypto.timingSafeEqual`. Applied to: `webhooks.js verifyWebhookSignature` (`expected === signature` → `safeCompare`), `twilio.js` OTP (`record.otp !== otp` → `!safeCompare`; attempts counter + zod `.length(6)` still bound guessing), and `college-payments.js` — which had a *third* inline copy of the Razorpay HMAC with `!==` — now reuses the already-constant-time `verifyRazorpaySignature` from `razorpay.js` (shared with `fees.js`/`canteen.js`), deleting the duplicate | `backend/tests/timing-safe.test.js` (14 tests: `safeCompare` unit — flipped byte false, differing lengths false **without throwing**, multi-byte byte-vs-code-unit case, non-string coercion; webhook — valid ⇒ 200, wrong same-length ⇒ 403, tampered body ⇒ 403, wrong-length signature ⇒ **403 not 500**, missing header ⇒ 400; OTP — correct ⇒ token, wrong same-length ⇒ 401 with attempts message, wrong length ⇒ 400 at schema; college-payments — correct signature ⇒ 200 + row inserted, wrong ⇒ 400 + no row); full backend jest **22/22, 191/191** |
| 7.7 | pino | ✅ done | **No token material reaches the log drain.** Discovery: pino-http logs the full request headers on every completion line and pino's `res` serializer logs response headers too — one full-suite run contained **397 lines with `authorization: "Bearer <jwt>"`**, the `x-razorpay-signature` webhook HMAC on every delivery, and the Google OAuth redirect (`routes/auth.js` sends `<APP_REDIRECT_URI>?token=<jwt>`) puts a fresh token in the logged `res.headers.location`. New shared `backend/src/logRedaction.js`: `req.headers.authorization`, `req.headers.cookie`, `req.headers["x-razorpay-signature"]`, `res.headers["set-cookie"]` → `[Redacted]`, while `res.headers.location` is handled by a censor **function** that strips query/fragment so the redirect target stays visible without `?token=`. Wired into BOTH logger sites (`app.js createApp` and the `server.js` process logger); pino-http's logger is a *child* of the app logger and children inherit the parent's redaction stringifiers, which apply to the `req`/`res` bindings pino-http attaches — so `pinoHttp()` itself is untouched. `createApp(io, opts)` gained an optional `{ logStream }` test seam only; every single-argument caller is behaviourally unchanged. Residual (deliberate): `req.url` query strings are not redacted — inbound Google `?code=` is single-use and useless without `client_secret` | `backend/tests/log-redaction.test.js` (5 tests: authenticated `/api/auth/me` line contains censored `authorization`/`cookie` and **no** JWT / `Bearer ` / cookie value while `method`/`host` survive; a 401 with a junk token is censored too; unit — all five configured paths censored, `location` keeps its query-free target, diagnostics intact; `censorValue` edge cases incl. non-array path; static — both logger sites wire `redact: REDACT_OPTIONS` and `REDACT_PATHS` contains `req.headers.authorization`); full backend jest **23/23, 196/196** |
| 7.8 | UI-010 | ✅ done | **Last 3 lint errors → 0, warnings ratcheted to a documented budget.** The errors: (1) `app/exam-prep-question-manager.tsx:413` used a ternary as a statement — `ns.has(i) ? ns.delete(i) : ns.add(i)` (`@typescript-eslint/no-unused-expressions`) → rewritten as `if/else`, identical set-toggling behaviour; (2)+(3) `tests/attendance-roles.test.tsx:310` and `tests/management-roles.test.tsx:438` returned an **anonymous** arrow component from the `jest.mock('react-native-qrcode-svg')` factory (`react/display-name`) → both now declare a named `function MockQrCode(props)` with the same rendered `<View testID="mock-qr-code">`. The ratchet: `frontend/package.json`'s `lint` script became `eslint . --max-warnings=1168` — the budget IS the commit-time warning count — so **`npm run lint` fails on any error (eslint's own exit code) and on any warning above budget**, which mechanically enforces the roadmap gate ("Errors = 0; warning count never rises"); raising the budget requires editing the documented ceiling (and docs, cross-checked by the gate) | `frontend/tests/lint-budget.test.ts` (3 tests: a numeric `--max-warnings` is pinned in `scripts.lint`; the pinned cap never exceeds the documented `WARNING_BUDGET = 1168` ceiling; `docs/PROJECT_AUDIT.md` quotes that ceiling with separators); `npx eslint .` → **0 errors, 1,168 warnings** (was 3/1,168); `tsc --noEmit` → **0**; frontend jest **34/34, 668/668** |
| 7.9 | ARCH-001…004 | ✅ done | **All four architecture findings closed.** ARCH-001 — new `docs/MIGRATION_RUNBOOK.md`: the tenant-backfill procedure for this schemaless store, grounded in the codebase: fail-closed direction check (reads scope by **equality** — `collegeFilter`/`collegeIdOrThrow` — so a missing `collegeId` excludes rather than leaks; only `$ne`/`$or` semantics would flip that), measure first (`$exists: false` **and** `null` counts + sample, dry run), backup (`$out` pre-image only when a value is overwritten), the standard recipe — **idempotent** filter ("field missing or null", so a resumed run continues and a finished run matches 0) over `_id`-sorted **1,000-doc `bulkWrite` batches** instead of one giant `updateMany`, `$set` only, no `updatedAt` bump — derived-tenant variant that looks each owner up in `users` and **never stamps an unresolved one**, verification (0-remaining count, `distinct('collegeId')`, `{collegeId:1}` index — `db.js createIndexes` creates it on startup — plus per-tenant smoke), rollback (`$unset` for additive, pre-image restore for value-changes), audit trails (`security_audit_log`/`attendance_audit_log`) explicitly **never** backfilled, the zero-default alternative with the SEC-017/`tokenVersion` precedent, and a copy checklist. ARCH-002 — `packageManager: yarn@1.22.22…` removed from `frontend/package.json`: the repo now has exactly two lockfiles (`backend/package-lock.json`, `frontend/package-lock.json`) and no `yarn.lock`/`pnpm-lock.yaml` anywhere. ARCH-003 — plain `npm ls` exits **0**; `npm ls --all`'s only `invalid:` entries come from `@jitsi/react-native-sdk@12.1.5`'s declared peers (react-native ~0.79.0 vs 0.81.5, react 19.0.0 vs 19.1.0, async-storage 1.23.1 vs 2.2.0, screens 4.11.1 vs 4.16.0, plus react-redux's react ^16‖^17‖^18 and `@react-navigation/{material-top-tabs,stack}` wanting native ^6 — all inside the Jitsi tree): closing them needs Jitsi 13 (native major → Phase 8 device pass) or a forbidden downgrade, so the accepted path stays `.npmrc legacy-peer-deps` (7.1) + full documentation in TECH_STACK §7. ARCH-004 — stale `expo` block dropped from `app.json`: nothing consumed it (no `expo` dependency; the only reader is `index.js`, importing top-level `name` for `AppRegistry`), real permissions live in `ios/*/Info.plist` + `AndroidManifest.xml`; `name`/`displayName` kept | `backend/tests/migration-runbook.test.js` (3 tests: procedure sections present — measure/`$exists`/`bulkWrite`/batch 1000/verify/`$out`/`$unset`/checklist; tenant rules — fail-closed, idempotent, `security_audit_log` insert-only, no client input, `$set` only; codebase grounding — `db.js createIndexes`, `tokenVersion` zero-default, self-reference); `frontend/tests/arch-findings.test.ts` (4 tests: no `packageManager` field (lint ratchet survives); exact lockfile inventory via pruned repo walk; `app.json` has no `expo` with `name`/`displayName` + the `index.js` import intact; `.npmrc` `legacy-peer-deps=true`); manual `npm ls` → **exit 0**; full suites green |
| 7.10 | SEC-013 | ✅ done | **Role matrix for the ten files the audit found with no `requireRole` (the one P2/P3 that slipped its Phase 3/6/7 schedule).** Live re-audit of all **92 routes**: most role decisions existed *inline* in handlers — `exam-prep`'s `isFacultyOrAbove` on 12 management routes + students-only checks on 3 attempt routes, `mentorship`'s staff check on connection-accept, `twilio` send's admin-or-own-number, `requireRole(ADMIN_ROLES/APPROVER_ROLES)` on the `admission`/`gatepass` admin routes — and `canteen`/`chat`/`reports`/`ai` are legitimately `all-roles` (caller-scoped rows under `collegeFilter`). The single real hole: **`POST /api/announcements` was writable by any authenticated user** (college-wide broadcast + notification fan-out; sole caller = college_admin dashboard) → now `requireRole('college_admin','super_admin')`. Every route of the ten files carries an explicit policy in the new gate, and the matrix is documented in `SECURITY_AUDIT.md` §3 | `backend/tests/role-matrix.test.js` (7 tests: MATRIX completeness both directions, policy vocabulary, `public` = OTP only, announcements 403/403/200, exam-prep 403-vs-400, attempts 403 for staff, all-roles 401/200); backend jest **25/25, 206/206** |

**Phase 7 verification snapshot (after 7.1 → 7.10):** backend jest **25/25 suites, 206/206**;
frontend jest **35/35 suites, 672/672**; `tsc --noEmit` **0 errors**; `npm audit --omit=dev`
backend **0** / frontend **8 (0 critical)**; `eslint .` **0 errors, 1,168 warnings = the pinned budget** (`npm run lint` → exit 0); `npm ls` **exit 0** (one lockfile per package).

---

## 4.6 Phase 9 remediation status (Multi-college Razorpay payment management)

> Phase 9 executed 2026-11-06 → 2026-11-10 in six green commits. The premise was that the
> project **already had** a per-college Razorpay configuration (encrypted `payment_configs`,
> one row per college, used by every fee/wallet path) — so this phase was an **upgrade of an
> existing system**, not a rebuild. The audit that preceded it is in
> `docs/PAYMENT_MANAGEMENT.md` (§1 the two-tier key rule, §7 the honest limitations, incl.
> **Razorpay Partner (X) / OAuth being unavailable in this deployment** — not implemented,
> not faked).

| # | Area | Status | What changed | Verification |
|---|---|---|---|---|
| 9.1 | Payment security | ✅ done | **Three P0 payment defects closed + exactly-once ledger.** (1) **Webhook body-parse bug:** `express.raw` delivers a Buffer and the handler only parsed when `typeof rawBody === 'string'`, so `payload.event` was always undefined and **every production webhook silently no-op'd** — it now always parses the raw buffer. (2) **Fail-closed college secret:** an event with a `notes.collegeId` is validated **only** against that college's webhook secret (the old platform-secret fallback was a confused deputy). (3) **Server amount authority:** `college-payments/verify` recorded the client-supplied amount; it now takes the fee record's amount, or reads it back from the Razorpay order with the college's keys. Plus `claimPayment()` (payment id as `_id` ⇒ uniqueness from the primary-key index, **no migration**) shared by webhook + both verify routes, verify→order binding + student ownership, `GET /fees` scoped to the caller (admins keep the college list), the key mask no longer leaking the secret's last 4 chars, raw signatures no longer persisted, and `payment_config.*` audit logging | `backend/tests/payment-security.test.js` (16 tests); backend jest **26/26, 222/222** |
| 9.2 | Super Admin gateway management | ✅ done | **`/api/admin/payments/*` (`super_admin` only):** list every college with gateway status + search/status filters, per-college detail (metrics, webhook log, config audit), enable/disable, live test connection, delete. College admins get a non-destructive `POST /payment-config/toggle` (pause/resume). `getCollegeId` resolves `collegeId` first for every role (it used the college *name* for `college_admin`, so a renamed college 404'd every settings route) | `backend/tests/payment-admin.test.js` (13 tests); backend jest **27/27, 235/235** |
| 9.3 | Refunds | ✅ done | **The capability did not exist at all** (0 hits for `refund` repo-wide). `POST /api/fees/:id/refund` (full/partial, the **payment's own college keys**, idempotent initiator, audit + student notification) + `refund.processed/.created/.failed` webhook branches. Deliberately not done: reversing a canteen wallet credit, and re-opening the fee | `backend/tests/payment-refund.test.js` (8 tests); backend jest **28/28, 243/243** |
| 9.4 | Payment frontend | ✅ done | New `app/(super_admin)/payment-gateway.tsx`; college-admin settings (keep-existing-secret save, Pause/Resume, webhook URL); live gateway banner + **Refunds** tab on the admin payments screen; receipt download for students/parents — all on the existing design-system primitives (a11y/hex/responsive gates still hold) | frontend jest **35/35, 677/677**; `tsc` **0**; eslint **0 errors / 1,166 warnings** (under the pinned 1,168) |
| 9.5 | Reports & receipts | ✅ done | `GET /fees/reports/settlement` (gross/refunded/net, tenant-isolated, date window — ledger-computed, because Razorpay's settlement API needs Partner access), `GET /fees/receipts/:id/pdf` (pdfkit — already a dependency; owner or same-college admin, 404 otherwise), and the webhook now activates **platform subscriptions** itself (so a plan activates even when the client never verifies) | `backend/tests/payment-reports.test.js` (7 tests); backend jest **29/29, 250/250**; frontend **35/35, 677/677** |
| 9.6 | Documentation | ✅ done | **`docs/PAYMENT_MANAGEMENT.md`** — architecture, credential storage, the four money flows, role matrix, API surface, operator runbook, env vars, test map, file map, and §7 "Known limitations" (Partner/X + OAuth unavailable ⇒ not implemented; settlement is ledger-computed; wallet credits not yet refundable; a refund does not re-open a fee). `SECURITY_AUDIT.md` §2.2 + `TECH_STACK.md` payment row updated | `docs/PAYMENT_MANAGEMENT.md`; `SECURITY_AUDIT.md` §2.2 |
| 9.7 | Scenario proof | ✅ done | **Test-only: the "which account" question is now measured, not argued.** The outbound Basic auth header is captured and decoded, proving a College A fee order carries College A's key id + secret, a College B order carries College B's, and an ERP subscription order carries the **platform** (Vishva Technologies) credentials — the separation the whole design rests on. A student cannot verify with another college's secret; invalid credentials are rejected end-to-end (connection test 400 with the gateway message, config marked `status: error`, that college then cannot create fee orders at all). Only the HTTP boundary is stubbed — no business logic is mocked | `backend/tests/payment-accounts.test.js` (7 tests); backend jest **30/30, 257/257** |

**Phase 9 verification snapshot (after 9.1 → 9.7):** backend jest **30/30 suites, 257/257**;
frontend jest **35/35 suites, 677/677**; `tsc --noEmit` **0 errors**; `eslint .` **0 errors,
1,166 warnings** (pinned budget 1,168 — the live count is 2 under the ceiling, and the
`lint-budget` gate still pins the documented ceiling at **1,168**); `npm audit --omit=dev`
backend **0** / frontend **8 (0 critical)**; live endpoints **379**, of which **317** now have
a real frontend caller (`docs/ENDPOINT_TRIAGE.md`).

---

## 4.7 Phase 10 remediation status (Security hardening)

> Phase 10 executed 2026-11-09 → 2026-11-11. A defensive pass over the WHOLE tree (backend,
> frontend, Android, iOS, CI, deploy config) after the Phase 9 payment work. Method: four
> independent read-only static reviews, then reproduction with ordinary API calls from a test
> client — **no exploitation, no attack tooling, no live system touched, and no secret value
> ever printed or committed**.
>
> **Full record: `docs/SECURITY_HARDENING.md`** (findings, fixes, what was deliberately left
> alone and why, and the owner actions).

| # | Area | Status | What changed | Verification |
|---|---|---|---|---|
| 10.1 | Credentials, privilege, tenancy | ✅ done | The **tracked** `prisma/seed-atlas.js` with a hardcoded Atlas **password** is environment-only now (and refuses to run without it) and both seed scripts lost their shared password; `canonicalRole()` closes the alias-based super-admin escalation; `targetCollegeId` is super-admin-only; `collegeFilter` fails **closed**; the email is unique on update and changing it revokes the account's sessions; the CSV import is bounded | `backend/tests/security-hardening.test.js` (16); backend **31/31, 273/273** |
| 10.2 | OTP, attendance QR, cross-tenant writes | ✅ done | The OTP is no longer disclosed unless `ALLOW_DEV_OTP=true`; the limiter keys on the **normalised** number and adds a per-IP cap; the attendance **QR code is staff-only**; the faculty export is scoped to their courses; a parent can only read their own ward; chat and live-class writes are college-scoped; five unscoped DELETEs are tenant-scoped; hostel allocation and book issuing are staff actions | `backend/tests/security-hardening-2.test.js` (12); backend **32/32, 286/286** |
| 10.3 | Validation, runtime, CI | ✅ done | 5xx messages are masked in production (56 call sites); user input can no longer become a Mongo `$regex`; every outbound call has a deadline; the webhook sits outside the human rate-limit bucket; `trust proxy` is clamped; `MONGODB_DB` is required in production; the Cloudinary folder and the LocalShare code are sanitised/CSPRNG; the selfie payload is bounded; 21 tenant indexes added; **CI can no longer publish debug-key-signed release artefacts** (the keystore is required, the signature verified); permissions scoped, token not persisted, gitleaks + Dependabot added, the stale bundle untracked | `backend/tests/security-hardening-3.test.js` (13); backend **33/33, 300/300** |
| 10.4 | Client, WebViews, platform | ✅ done | The session token is no longer written in plaintext when the Keychain fails (memory-only, re-secured when it recovers) and the profile PII moved into the secure store; the read cache is cleared on every session change; the meeting WebView pins its origin; the Google sign-in callback matches scheme **and** host; the LocalShare WebView lost its wildcard origin and file access; the demo payment path is DEV-only; server URLs are scheme-checked; Android's `dataExtractionRules` uses the right schema; iOS local networking / location prompt / `voip` / privacy manifest fixed | frontend **35/35, 677/677**, `tsc` 0, eslint **0 errors / 1,166 warnings** |
| 10.5 | Documentation | ✅ done | `docs/SECURITY_HARDENING.md` (findings, fixes, deliberate omissions, **owner actions**, gates, residual risks), `SECURITY_AUDIT.md` §2.3, the roadmap Phase 10 section | `docs/SECURITY_HARDENING.md` |
| 10.6 | Client-security gate | ✅ done | `frontend/tests/client-security.test.ts` (26 tests) pins the Phase 10.4 client invariants that no other test covered: no plaintext token write, the secure profile, the cache clear on every session change, no wildcard WebView origin, the pinned meeting host, the scheme-**and**-host match of the sign-in callback, the DEV-only demo payment, the openURL scheme allowlist, the Android backup rules, the iOS ATS/privacy configuration, and "no credential material in the client sources". **It found a real gap on its first run**: the Google sign-in WebView had no explicit allowlist, so the library default (`['http://*','https://*']`) applied — it now declares `['https://*','vishvaerp://*']` | frontend **36/36, 703/703**, `tsc` 0, eslint **0 errors / 1,166 warnings** |

**Phase 10 verification snapshot (after 10.1 → 10.6):** backend jest **33/33 suites,
300/300**; frontend jest **36/36 suites, 703/703**; `tsc --noEmit` **0 errors**; `eslint .`
**0 errors, 1,166 warnings** (pinned ceiling 1,168); `npm audit --omit=dev` backend **0** /
frontend **8 (0 critical)**; 41 backend hardening tests across three suites + 26
client-security tests.

---

## 5. Performance findings

### PERF-001 — `/chat/users` N+1 query (P1)

- **Affected area:** `backend/src/routes/chat.js` → `GET /api/chat/users`.
- **Description:** after fetching all users in the college it runs
  `Promise.all(users.map(u => chat_messages.findOne(...)))` — **one database round-trip per
  user**. A college with 1,000 users issues 1,001 queries on every chat-screen open.
- **Evidence:** source lines in `chat.js`; the second `POST /messages` handler likewise performs
  two extra `findOne`s (sender + receiver) per message.
- **Recommended fix:** one aggregation (`$match` on college + either side → `$sort` →
  `$group` by the other party, `last: $$FIRST`) or a single `find` with a `$or` on the set of
  user ids, grouped in memory. Add an index on `{ senderId, receiverId, createdAt }`.
- **Dependencies:** none.
- **Verification:** query-count assertion in a test, or `explain()` before/after; the chat screen
  loads in one round-trip per list.
- **Status:** ✅ fixed in Phase 5.1 — see §4.3. `GET /api/chat/users` now issues **2 route
  queries in parallel** (the users list + one `$sort → $group` aggregation taking the last
  message of every conversation), i.e. a constant 3 per request including auth — for any college
  size. The forward index `{senderId, receiverId, createdAt}` already existed; the reverse
  `{receiverId, senderId, createdAt}` was added so the "they sent it" `$or` branch is also an
  index seek. Gate: `backend/tests/chat-users.test.js`. The two extra `findOne`s in
  `POST /messages` (sender + receiver names) are a constant 2 per message, not an N+1, and were
  left as-is.

### PERF-002 — Unbounded / unpaginated list reads (P2)

- **Affected area:** `gatepass.js` (`find({}).sort().limit(100)` — fixed limit, no `skip`),
  `chat.js`, several dashboard endpoints.
- **Description:** some endpoints hard-limit to 100 with no way to page; others have no limit.
  The codebase already has `paginationParams`/`sendPaginated` in `utils.js` but it is not used
  consistently.
- **Recommended fix:** adopt `paginationParams` on every list endpoint; return `total`.
- **Verification:** each list endpoint accepts `page`/`limit` and returns a total.
- **Status:** ✅ fixed in Phase 5.2 — see §4.3. The audit found the problem was far wider than
  the original three examples: **85 of 103 list-ish GET handlers were unbounded**. All 58
  convertible handlers now use `paginationParams` + `sendPaginated` (body stays a plain array —
  no frontend change; the total is in the `X-Total-Count` header for the Phase 6 load-more UI).
  The 41 non-convertible handlers (aggregates, thread page-windows, detail views, existing
  manual-pagination contracts, one export) are individually reviewed and exempted in
  `backend/tests/pagination.test.js`, whose static scan keeps future list handlers honest.

### PERF-003 — Fifteen screens exceed 1,000 LOC (P2)

- **Affected area:** `(college_admin)/attendance` (2,143), `library` (1,463), `id-card` (1,418),
  `face-enroll` (1,372), `hostel` (1,362), `(parent)/attendance` (1,304), and nine more
  between 1,013 and 1,223 lines (`SCREEN_INVENTORY.md` §5).
  *(Original list; all 15 are now split.)*
- **Description:** large single-component screens re-render wholesale on any state change.
  They were also the densest sources of UI-001/UI-004 inconsistency; both are now closed at the
  source (colour tokens, `AsyncView`), so what remains is the component-size problem itself.
- **Recommended fix:** extract section components and memoise during the Phase 3 pass; split
  `attendance` first (it is the largest screen and a tab root on every role's home).
- **Status:** ✅ done in Phase 5.3 (15 of 15 split; no screen >1,000 LOC — largest now `placement` at 993) — the "extract during Phase 3" plan
  was not executed then, so 5.3 does it with the generic AST splitter `scripts/split-screen.js`
  (per-component files under `src/screens/<feature>/`, per-component imports, StyleSheet split
  by usage into local + `sharedStyles.ts`, shared module consts into `constants.ts`
  (`constants.tsx` when a const holds JSX, and it also carries screen-local `type`/`interface`
  declarations referenced by moved code), helper functions into `helpers.tsx`; monolith mains
  first get `scripts/wrap-section.js` to lift a JSX
  section into a prop-wired component).
  **`(college_admin)/attendance` done: 2,142 → 343 LOC** (8 components into
  `src/screens/attendance-admin/`, largest 541); **`attendance` (student) done: 1,223 → 577 LOC**
  and **`attendance-advanced` done: 1,179 → 577 LOC** (overview tab wrapped into
  `OverviewSection`, then 7–8 components into `src/screens/attendance-{student,advanced}/`,
  mains 480–485 LOC); **`live-class` done: 1,172 → 486 LOC** (5 panels into
  `src/screens/live-class/`, no wrap needed); **`mentorship` done: 1,110 → 610 LOC**
  (7 components into `src/screens/mentorship/`, main 510 LOC); **`skill-profile` done:
  1,066 → 511 LOC** (5 components into `src/screens/skill-profile/`, main ~303 LOC);
  **`(college_admin)/academic-management` done: 1,119 → 525 LOC** (3 tab sections + 5 modals +
  `SectionHeader` — 9 components into `src/screens/academic-management/`, main 430 LOC; the
  modals needed the new `element` mode of `wrap-section.js` — `<Tag>` … `</Tag>` without a
  wrapping condition);
  **`leave-management` done: 1,008 → 551 LOC** (both modals wrapped in element mode, then 2
  components + `constants.tsx`/`helpers.tsx`/`sharedStyles.ts` into `src/screens/leave-management/`,
  main 551 LOC; the split taught the extractor to move screen-local `type`/`interface`
  declarations and to emit `constants.tsx` instead of failing when a moved const holds JSX —
  `LEAVE_TYPES.icon: <Stethoscope …/>` — all components under the 600-LOC target);
  **`library` done: 1,461 → 544 LOC** (10 wraps — 2 hero cards + 5 tab sections (cond mode),
  the segmented tab bar + both modals (element mode) — 10 components into
  `src/screens/library/`, largest CatalogTab 234; a first attempt with 9 sections left main at
  624 LOC and was reverted + redone in one driver run because the splitter is not idempotent);
  **`id-card` done: 1,418 → 474 LOC** (stylesheet `s` renamed `styles` token-aware via the AST —
  137 identifiers, no shadowing; 6 sections wrapped: 2 modals (cond), actions/details/security
  cards + flip card (element, which taught `wrap-section.js` dotted tags like `<Animated.View>`)
  — plus the 3 pre-existing top-level components (`FrontCard`/`BackCard`/`HolographicOverlay`)
  into `src/screens/id-card/`, largest FrontCard 281; the splitter learned to preserve
  named-import aliases — `AppImage as Image` was re-emitted as `Image`);
  **`face-enroll` done: 1,372 → 554 LOC** (camera screen built from 8 component-scope
  `const renderX = () => …` renderer closures — `wrap-section.js` gained **fn mode** to lift
  a whole closure into a top-level component while keeping a 1-line `renderX()` delegate at
  the call site; 7 renderers wrapped into `src/screens/face-enroll/` — Welcome 204,
  Liveness 193, Capture 127, Enroll 89, Success 51, VerifyTest 44, Header 33 — with the
  11-line `renderStep` switch dispatcher staying in main; the split still left main at 712,
  so the 4 pure image-quality/liveness estimators (~150 lines, used only by main so the
  splitter cannot auto-move them) were hand-lifted to `imageQuality.ts` — main 554);
  **`hostel` done: 1,358 → 532 LOC** (13 wraps in one driver run — 2 hero cards + 6 tab
  sections (cond), segmented tab bar + all 4 modals (element) — 13 components into
  `src/screens/hostel/`, largest HostelsTab 150; `wrap-section.js` had to stop refusing
  sections with zero component-scope identifiers — the mess tab only touches module consts
  and styles, so it is now a clean zero-prop component);
  **`(parent)/attendance` done: 1,303 → 265 LOC** (8 wraps in one driver run — header bar,
  ward-summary banner, quick-tabs bar + the leave modal (element), the overview/courses/
  timeline/leaves tab sections (cond) — 8 components into `src/screens/parent-attendance/`,
  largest WardSummary 215);
  **`transport` done: 1,114 → 458 LOC** (10 wraps in one driver run — admin hero,
  student/parent bus-pass hero + routes/telemetry/manifest/mybus tab sections (cond),
  segmented tab bar + route/enroll/broadcast modals (element) — 10 components into
  `src/screens/transport/`, largest RoutesTab 166; the self-closing `<PageHeader />` was
  left in main, which still landed at 458);
  **`(college_admin)/academic-enrollment` done: 1,066 → 487 LOC** (6 element-mode wraps in
  one driver run — the entire `<AsyncView>` tab-content block, including the tab ternary
  inside it, became `TabContent`, plus the FAB and the assignment/enroll/roster/promote
  sheet modals — 6 components into `src/screens/academic-enrollment/`, largest TabContent
  309; **all 15 screens are now split, 5.3 complete** — no screen >1,000 LOC, largest
  screen `placement` at 993);
  `tsc --noEmit`
  0 errors, frontend jest 29/29 suites 637/637 tests.
  Gate fixes along the way: `tests/async-view.test.ts` counts `<AsyncView` across a screen's
  `src/screens/...` imports (`screenSources()`), `tests/responsive.test.ts` does the same
  for `theme.screen` (`screenUsesHelper()` / per-file `fileUsesHelper()`), and
  `tests/accessibility.test.ts` reads a screen's labels the same way
  (`screenSources()` / `screenHasLabel()` — which also cleared `(college_admin)/users.tsx`
  from the zero-label list: its labels live in the `UserManagement` extract) and its
  control-count sanity floors were re-based when face-enroll's controls moved to extracts
  (app 593 + src 211 = 804 total vs 792 at 4.1; floors then 550/150 + >650 combined) — the
  references moved into the extracts, not away. Hostel's split then exposed a deeper issue in
  `tests/confirm-destructive.test.ts`: its scanner resolved `onPress={handleX}` against the
  single file's handlers, and `text()` sliced with the current file's buffer — both wrong once
  the Pressable moves to an extract and the handler stays in main. It now resolves against the
  whole screen unit (the app route file + its transitive `@/src/screens/...` imports,
  reverse-indexed for extracts) and uses cross-file-safe `getText()`, putting the destructive
  count back at 22 (the 4.2 baseline) with hostel's delete target detected again.
  Parent-attendance's split then re-based `tests/accessibility.test.ts`'s control-count floors
  a second time: the combined app+src count is the stable invariant (804 = 544 + 260 after this
  split, vs 593 + 211 = 804 after id-card and 792 at 4.1) while the per-tree split churns with
  every migration — floors are now combined >650, app >400 (loose sanity bound), src >150.
  `tests/all-screens.test.tsx` also gained a file-scoped `jest.setTimeout(120000)`: that
  190-test suite passes alone in ~60s but flaked against the global 30s `testTimeout` under
  full-run load.
  Two findings discovered while splitting, documented rather than fixed (behaviour-preservation
  mandate of 5.3): (a) pre-existing a11y bug — template-literal
  `accessibilityLabel={\`t.label\`}` renders the literal string "t.label", at 10+ sites in this
  screen at HEAD; (b) 139 hex literals live in Phase 3's `src/screens/**` extracts
  (admin/ai dirs) that UI-001's `app/`-only count never saw.

### PERF-004 — Query cache invalidation gaps (P3) — fixed in Phase 5.4

- **Affected area:** `backend/src/utils.js` (`queryCache`, 30s TTL, 200 entries) and the
  frontend `useFetch` `memoryCache` (60s TTL, keyed by request path).
- **Original description:** `cacheInvalidate(prefix)` exists but write paths do not
  consistently call it, so a 30-second stale window is possible after mutations. When Phase 5.4
  started the situation was actually worse *and* better than the finding stated: the backend
  cache was **dead code** (exported, zero route call sites — the stale window existed only in
  the design), while the frontend `useFetch` cache was live and served up to **60 seconds** of
  pre-mutation data after any write, on every screen.
- **Fixed:** both caches are now wired and invalidated on every write that changes them —
  * **frontend:** `api.ts` owns an invalidator registry (`registerCacheInvalidator`; `api()`
    keeps no hook dependency, and a suite that `jest.mock`s the module simply has nothing
    registered) and `cacheFeaturesOf(path)` — first two path segments (query string + `/api/`
    stripped) plus the cross-path aliases `/^\/(admin\/)?courses(\/|$)/` → `academic` and
    `/^\/academic\/(subjects|assignments)(\/|$)/` → `courses` (subjects live in the `courses`
    collection, and the assignments POST mirrors `facultyId` onto a course). Every non-GET
    through `api()` drops the `useFetch` entries whose features intersect the mutation's —
    **at request start** (an in-flight read repopulating stale data cannot survive the whole
    request) **and again after success** (catching a read that landed mid-write). An empty
    feature set clears everything, the conservative fallback for unclassifiable paths.
  * **backend:** the TTL cache finally has callers with per-user keys — `GET /chat/users`
    (`chat-users:<user>:<url>`) and the five academic reference lists
    `GET /academic/{sessions,programs,branches,sections,subjects}`
    (`academic-ref:<res>:<user>:<url>`). Keys are always per user because those responses are
    college/role-filtered (the subjects list is even per-role: admin/faculty/student see
    different rows) and must never be shared. Invalidation by resource prefix: `POST
    /chat/messages` → `cacheInvalidate('chat-users:')`; a `router.use` non-GET middleware in
    `academic-structure.js` (`REF_WRITE_PATHS`) drops the resource prefix for any write under
    its paths — including `/academic/assignments` → `subjects`; `academics.js` calls
    `invalidateSubjectsRefCache()` at all four `/courses` write sites (insert, update,
    deactivate, delete). A GET with a write side effect (`chat GET /messages/:userId` marks
    messages read) is deliberately **never cached** — a cache hit would skip the side effect —
    and every cache check sits **after** query-param validation so 400s aren't masked.
- **Verification:** gate tests `frontend/tests/cache-invalidation.test.tsx` (6 tests: cache
  hit inside the TTL = one network call, read-after-write freshness, query-variant
  invalidation, sibling-feature survival, the `/admin/courses` → `/academic/subjects` alias
  end-to-end, `cacheFeaturesOf` units) and `backend/tests/cache-invalidation.test.js` (5
  tests using a `trackQueries(db, names)` helper that wraps `db.collection` and counts
  `find`/`findOne`/`aggregate`/`countDocuments` depth-guarded: cache-hit query counts,
  read-after-write freshness, per-user isolation, `X-Total-Count` survives the hit,
  cross-file `/courses` → subjects invalidation, sibling-resource survival). `tsc --noEmit`
  0 errors; frontend jest 30 suites / 643 tests; backend jest 15 suites / 135 tests — all
  green.

---

## 6. Per-module status matrix

Legend: **W** working · **B** broken · **M** missing · **—** not applicable.

### 6.1 Backend modules

| Module | Status | Notes |
|---|---|---|
| Auth (login/register/JWT) | **W** | Baseline tests green; `SEC-007`/`SEC-009`/`SEC-011` on OTP + defaults |
| Google auth | **W** | Endpoints work; the WebView flow (`login.tsx` → `GoogleSignInWebView.tsx:40` loads `GET /api/auth/google/start`, Google redirects to `/api/auth/google/callback`) is the caller — the triage keeps both as `keep` with that evidence (FUNC-011/6.2). Native `POST /api/auth/google` (idToken) is decided `defer` |
| Dashboard | **W** | Tenant-scoped, guarded |
| Academics / academic-structure | **W** | Strong `collegeFilter` usage (48 refs) |
| Attendance (incl. analytics) | **W** | 26 `requireRole`, 76 `collegeFilter`, immutable audit trail |
| Fees | **W** | Proper HMAC verification; `GET /fees` unused by client (6.2: `remove-candidate` — weaker-auth duplicate of `/fees/all`) |
| College payments | **W** | HMAC verified; history/stats endpoints unused |
| Payment config | **W** | |
| Notifications | **W** | Tenant-guarded |
| Campus | **W** | |
| Colleges | **W** | |
| Upload (Cloudinary) | **B** | Works, but `SEC-010` delete is an IDOR; `SEC-018` no MIME allowlist |
| Reports | **W** | Single endpoint, guarded |
| Library | **B** | Works; 10 `sendError(res, err)` sites (FUNC-002) |
| Skills | **B** | Works; 3 `sendError(res, err)` sites |
| AI | **B** | Works; 13 `sendError(res, err)` sites; `aiLimiter` in place |
| Chat | **W** | FUNC-002 + PERF-001 both closed (Phase 2 / 5.1: `/chat/users` is a constant 2-route-query aggregation with a gate test) |
| Exam prep | **W** | 31 endpoints, 26 `collegeFilter`; client has 1 trailing slash (FUNC-013) |
| Mentorship | **W** | 15 endpoints, 29 tenant refs |
| Live classes | **W** | Jitsi/Meet integration |
| Placement / career / assessments | **W** | |
| Admin users | **W** | Best-guarded file; but `SEC-011` default passwords |
| **Admission** | **B** | FUNC-001 (8 reversed call sites) + `SEC-005` no tenant field + `SEC-006`-adjacent |
| **Canteen** | **B** | FUNC-001 (7 sites) + `SEC-003` unverified top-up + `SEC-006` client price |
| **Gate pass** | **B** | FUNC-001 (8 sites) + `SEC-004` no role/tenant checks |
| **Twilio** | **B** | `SEC-001`/`SEC-002`/`SEC-007`/`SEC-008`/`SEC-009` |
| Webhooks | **W** | Correctly exempted from auth, HMAC verified |
| Localshare | **W** | Dedicated rate limiter |
| Hostel / transport / grievances | **W** | Backend present; some endpoints uncalled |
| `/__screenshots` (frontend) | **B** | Debug route in release (FUNC-009) |

### 6.2 Frontend roles

| Role | Status | Notes |
|---|---|---|
| Student | **W** | 5 tabs; profile shared with all other roles but role-aware (UI-013 closed in Phase 6.1) |
| Parent | **W** | 4 tabs; `fees` + `profile` are aliases |
| Faculty | **W** | 5 tabs; `ai` and `profile` are aliases |
| College Admin | **W** | 6 tabs; several pushed screens lack back (FUNC-005) |
| **Super Admin** | **W** | dedicated `dashboard` + `reports` (platform-wide aggregates) and `users` (cross-tenant list with college scope strip) since Phase 6.1 (FUNC-003 closed) |
| Auth / onboarding | **W** | landing + login + phone-login; 5 baseline test failures touch `landing` |

### 6.3 Features present in the backend but **missing** in the client

| Backend capability | Endpoint(s) with no caller |
|---|---|
| Google sign-in | `GET /api/auth/google/start`, `/callback` |
| Admission status self-check | `GET /api/admission/status` |
| Admission admin list | `GET /api/admission/admin/list` |
| Gate-pass admin list | `GET /api/gatepass/all` |
| Exam hall tickets | `GET /api/exams/:id/hall-ticket` |
| Attendance export / heatmap / trends / certificate | 8 `GET /api/attendance/*` endpoints |
| Hostel statistics | `GET /api/hostel/stats` |
| Entity deletion (classrooms, colleges, hostels, notes, schedules, timetables, courses) | 12 `DELETE` endpoints |
| Attendance live by session | `GET /api/admin/attendance/live/:sid` |
| Bulk user email list | `GET /api/admin/users/emails` |
| AI provider list, interview questions, performance insights | 3 `GET /api/ai/*` |

These are recorded as **missing, not broken** — the API exists and is exercised by the backend
test suite; only the client surface is absent.

---

## 7. Method and reproducibility

| Check | How it was produced |
|---|---|
| Endpoint count (370) | Enumerated from the live Express router stack of `createApp()` (`app._router` / `app.router.stack`), not source grep — refreshed by `scripts/endpoint-usage.js` in 6.2 |
| Frontend API calls | Regex over `frontend/app/**` + `frontend/src/**` for `api|mutate|useFetch|apiUrl(` with static and template-literal handling (129 static, 74 dynamic); 6.2 replaced it with structural first-argument parsing (307 covered of 370 — wrappers, ternaries, path variables count) |
| Guard matrix | Per-file counts of `requireRole`, `requireCollegeAccess`, `collegeFilter`, `collegeIdOrThrow` across 31 route files |
| Screen metrics | PowerShell static analysis of 110 files: header pattern, back affordance, loading/empty/error state, a11y counts, hex/`rgba`/theme counts |
| Route kinds | Cross-reference of `App.tsx` (90 routes), 5 navigators (25 tabs), and `export { default }` alias detection |
| `sendError` bug | Isolated Express harness asserting live HTTP status + body for both argument orders |
| Baselines | `npx jest` (both packages), `npx tsc --noEmit`, `npx eslint .`, `npm audit --omit=dev` |

Scratch scripts used during the audit are listed in `IMPLEMENTATION_ROADMAP.md` §7 and are
**not** part of the product; they are deleted after Phase 1 review.

---

## 8. Open questions for the reviewer

1. **FUNC-007:** freeze the 5 failing tests as baseline, or fix them immediately? *(Recommendation: fix in Phase 2 sprint 1 so the suite is fully green.)*
2. **FUNC-003 / UI-013:** is Super Admin a supported persona requiring platform-wide screens, or is College Admin the real ceiling of the product? **(Q2 — answered in Phase 6.1: supported persona, built — dedicated platform screens, cross-tenant user management, role-aware shared profile; see §4.4.)**
3. **SEC-004:** which roles may approve a gate pass (admin only, or a warden role)?
4. **SEC-009:** should OTP sign-in continue to auto-provision students into an arbitrary college?
5. **FUNC-011:** who owns the triage of the 107 uncalled endpoints — wire up, or delete? **(Q5 — answered in Phase 6.2: triaged, nothing deleted — every one of the 63 uncalled endpoints has a recorded decision in `ENDPOINT_TRIAGE.md` (38 wire-up / 10 defer / 9 remove-candidate / 6 keep); deletion is a separately-reviewed later change; see §4.4.)**
6. **Dark mode:** confirm the deferral (documented only, UI-008).

---

## 9. Phase 8 gate — final verification (executed 2026-11-06)

The Phase 8 verification gate (`IMPLEMENTATION_ROADMAP.md` §3, items 1–9) was executed
against the Phase 7.9 tree (`ef0bd46`, commit `950ae26`) and **re-validated after Phase 7.10**
(SEC-013 role matrix — backend route guard + `role-matrix.test.js`) on 2026-11-06.
Items 1–8 are **green** on the current tree; item 9 (manual device pass) is the only
outstanding item and needs physical hardware.

| # | Gate item | Result |
|---|---|---|
| 1 | Backend jest | ✅ **25/25 suites, 206/206 tests** (floor was ≥123/123; re-measured after 7.10: +1 suite, +7 tests) |
| 2 | Frontend jest | ✅ **35/35 suites, 672/672 tests** (`npx jest --ci`; plan was 309/309) |
| 3 | `tsc --noEmit` | ✅ **exit 0, 0 errors** |
| 4 | ESLint | ✅ **0 errors, 1,168 warnings** — exactly the pinned budget; `npm run lint` (`--max-warnings=1168`) → **exit 0** |
| 5 | `npm audit --omit=dev` | ✅ backend **0 vulnerabilities (exit 0)**; frontend **8 (3 low, 1 moderate, 4 high) = 0 critical** (exit 1; highs are in the dev/build chain — reaching 0 would require `audit fix --force`, forbidden by SEC-015) |
| 6 | Static gates | ✅ `page-header.test.ts` (0 stack screens without back), `async-view.test.ts` + `empty-state.test.tsx` (0 screens without error/empty state), `accessibility.test.ts` (0 unlabelled controls) — all green within the frontend 672/672 |
| 7 | Tenant-isolation suite | ✅ green within the backend 206/206: `academic-structure.test.js:426` / `:674`, `live-class-meeting.test.js:135`, `platform-scope.test.js:29`/`61`, `attendance-history.test.js:80`, `security-audit.test.js:207` |
| 8 | Repo hygiene (7.9) | ✅ `frontend: npm ls` → **exit 0**; `arch-findings.test.ts` **4/4**; `migration-runbook.test.js` **3/3** |
| 9 | Manual device pass | ⏳ **pending** — Android + iOS, light theme, small phone + tablet (incl. 7.3 keychain login/logout on Android, iOS `pod install` + Info.plist permissions, Jitsi 13 peer evaluation for ARCH-003) |

**End state:** Phases 1–10 are complete and committed; every automated gate of the
Phase 8 checklist passes on this tree (backend 33/33, 300/300 — including the SEC-013
role-matrix gate from 7.10, the four Phase 9 payment gates and the three Phase 10
hardening gates) and the Phase 9 payment work (per-college gateway management, refunds,
settlement + receipt PDF, webhook integrity) is documented in `IMPLEMENTATION_ROADMAP.md` §3
and `docs/PAYMENT_MANAGEMENT.md`, with the Phase 10 hardening pass in
`docs/SECURITY_HARDENING.md`. The roadmap is closed except for item 9, which is
recorded above and in `IMPLEMENTATION_ROADMAP.md` §3 as a pending hardware checklist, and
the owner actions in `docs/SECURITY_HARDENING.md` §4.

---

*End of Phase 1 audit. No code changes have been made. Awaiting review before Phase 2.*
