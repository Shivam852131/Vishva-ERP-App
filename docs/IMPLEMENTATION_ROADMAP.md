# Vishva ERP — Implementation Roadmap

> Phase 1 deliverable. Sequencing of the work described in `PROJECT_AUDIT.md` and
> `SECURITY_AUDIT.md`.
> **Phase 2 (Stabilise) was approved and executed on 2026-10-26** — see §2.1 and §8.1 for what
> landed, what was deferred, and the verification numbers. Phases 3–8 remain planned work.

---

## 1. Principles

1. **P0 first, always.** No refactoring begins until every P0 has a fix and a test.
2. **One concern per change.** Never combine a security fix with a UI refactor.
3. **Never break what works.** The 12 backend suites (123 tests) are green today and must stay green.
4. **No removals without a decision.** Nothing is deleted in the same change that fixes something.
5. **Each step ends green:** tests, `tsc`, lint — with the count never worse than the recorded baseline.

---

## 2. Phase overview

| Phase | Name | Goal | Exit criteria |
|---|---|---|---|
| **1** | Audit | 5 documents | ✅ Done 2026-10-26 |
| **2** | Stabilise | All P0 + P1 functional/security defects | ✅ Done 2026-10-26 — backend 123/123, frontend 320/320, `tsc` 0, no P0/P1 open (details §2.1) |
| **3** | Unify the interface | Shared header/back/loading/error/empty + theme tokens + responsive helper | `PageHeader` on every stack screen; literal-hex count down ≥50%; ≥80% of screens on `theme.screen`; 0 missing back affordances |
| **4** | Accessibility & responsiveness | Labels, roles, touch targets | 0 screens with 0 labels; every interactive control labelled |
| **5** | Performance & cost | Chat N+1, pagination, screen splits | Chat list = 1 query; all list endpoints paginated |
| **6** | Product completeness | FUNC-003, FUNC-010, FUNC-011 decisions executed | Each uncalled endpoint triaged; Super Admin decision implemented |
| **7** | Hardening & dependencies | `SEC-012`, `SEC-015`, token storage, audit trail | `npm audit` trend down; rate limiter keys on client IP |
| **8** | Verification | Full regression + release gate | All suites green, lints within budget, release checklist signed |

Phases 3–5 may overlap per screen, but **Phase 2 must complete first**.

---

## 3. Sequenced work packages

### Phase 2 — Stabilise (P0 → P1)

| # | ID(s) | Task | Depends on | Verification |
|---|---|---|---|---|
| 2.1 | **SEC-015a → SEC-012** | **Upgrade `proxy-addr` (and its Express patch line) *before* enabling `trust proxy`.** Order is mandatory: flipping `trust proxy` while `proxy-addr` is vulnerable makes the critical advisory reachable. | — | `npm audit` shows no critical in `proxy-addr` tree |
| 2.2 | **SEC-012** | Set a *narrow* `app.set('trust proxy', 1)` (never `true`); confirm `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` disappears from logs | 2.1 | Spoofed `X-Forwarded-For` yields a distinct bucket; no validation warning |
| 2.3 | **FUNC-001** | Fix 23 reversed `sendError` sites (make `sendError` argument-order tolerant + fix the 3 files) | — | New tests: admission/canteen/gatepass validation → `400` with `detail` |
| 2.4 | **FUNC-002** | Fix 29 `sendError(res, err)` sites → `500` with a safe message | — | Forced exception returns `500` with non-empty `detail` |
| 2.5 | **SEC-001, SEC-002** | Add `requireRole` to `twilio` send/broadcast; dedicated daily budget | — | Student JWT → `403` (RBAC test) |
| 2.6 | **SEC-003** | Razorpay order + server-side signature verification before crediting the canteen wallet | — | Unsigned top-up → `400`, balance unchanged |
| 2.7 | **SEC-004** | Role checks + `collegeFilter` on gate-pass `/all`, `/approve`, `/verify` — **needs role decision (Q3)** | decision | Two-college isolation test; student → `403` |
| 2.8 | **SEC-005** | Add `collegeId` to admissions + **data migration** to backfill existing documents + `collegeFilter` on all reads/writes | **decision + migration plan** | Tenant-isolation test; non-overlapping lists |
| 2.9 | **SEC-006** | Recompute canteen totals server-side; reject orders exceeding balance | 2.6 | Client-supplied price ignored; over-balance rejected |
| 2.10 | **SEC-007** | Per-phone/per-IP rate limits on `send-otp`/`verify-otp` | 2.2 | 6th attempt in window → `429` |
| 2.11 | **SEC-008** | `crypto.randomInt` for OTP + application codes; honour requested length | — | Length honoured; entropy from `crypto` |
| 2.12 | **SEC-009** | OTP auto-provisioning decision **(Q4)** then implement | decision | Unknown phone without invitation cannot create a user |
| 2.13 | **SEC-010** | Ownership record on upload; scoped delete | — | Cross-tenant delete → `403`/`404` |
| 2.14 | **SEC-011** | Require a password or force reset on first login | — | Create without password → `400` |
| 2.15 | **FUNC-008** | Fix 3 `ToastContext` haptics errors | — | `npx tsc --noEmit` → 0 errors |
| 2.16 | **FUNC-007** | Fix the 5 failing frontend tests | 2.15 if related | `npx jest --ci` → 309/309 |
| 2.17 | **FUNC-004** | `router.back()` fallback to the role dashboard | — | Deep-linked screen Back lands on dashboard |
| 2.18 | **FUNC-005** | Back affordance on the 14 stack screens (temporary: standard back button) | 2.17 | Static test: every stack screen has back |
| 2.19 | **FUNC-006** | `useUnsavedChangesGuard` on form screens | 2.17 | Dirty form prompts; clean form does not |

**Phase 2 exit:** all P0 and P1 `SEC-*`/`FUNC-*` closed except the three that need product
decisions (SEC-004 roles, SEC-005 migration sign-off, SEC-009 sign-in policy), which must be
recorded as accepted risk if not decided.

#### Phase 2 result (executed 2026-10-26) ✅

All three product decisions were taken rather than deferred as risk:

- **SEC-004** → gate-pass approve/list/verify is **admin-only** (`college_admin`, `super_admin`).
- **SEC-009** → OTP sign-in **no longer auto-provisions**; unknown phone ⇒ 404, no account created.
- **SEC-005** → code fixed; the data migration script `backend/scripts/backfill-admissions.js`
  is written and dry-run by default — **still awaiting approval to run against the live DB.**

| Task(s) | Status |
|---|---|
| 2.1, 2.2 `proxy-addr` → `trust proxy` | ✅ done, in that order |
| 2.3, 2.4 `sendError` (FUNC-001/002) | ✅ done |
| 2.5, 2.6 twilio + OTP limits (SEC-001/002/007/008) | ✅ done |
| 2.7 canteen payment verification (SEC-003/006) | ✅ done (two-step top-up + server-side pricing) |
| 2.8 gate-pass role/tenant (SEC-004) | ✅ done |
| 2.9 admission tenancy (SEC-005) | ✅ code done — **migration script not yet run** |
| 2.10 upload scoping (SEC-010) | ✅ done |
| 2.11 default passwords (SEC-011) | ✅ done (random one-time passwords) |
| 2.12 crypto `makeCode` (SEC-008) | ✅ done |
| 2.13 `fees.js` signature check (SEC-019, partial) | ✅ done (shared `timingSafeEqual` helper) |
| 2.14 dependency bumps (SEC-015) | ⚠️ partial — backend 13 → **3** (0 critical); frontend blocked by Jitsi peer conflict |
| 2.15 `ToastContext` haptics (FUNC-008) | ✅ done |
| 2.16 failing frontend tests (FUNC-007) | ✅ done — 320/320 (target 309 exceeded; suite grew) |
| 2.17 `router.back()` fallback (FUNC-004) | ✅ done |
| 2.18 back affordance (FUNC-005) | ✅ done — 6 fixed, 5 were scan false-positives, 3 aliases |
| 2.19 unsaved-changes guards (FUNC-006) | ✅ done — 6 screens wired |

**Deferred out of Phase 2:** FUNC-003 / UI-013 (Super Admin persona → Phase 6),
PERF-001 (performance, Phase 5), SEC-013/014/016–018/020/021 (P2/P3 → Phases 3, 6, 7).

Verification numbers: `PROJECT_AUDIT.md` §2.1, `SECURITY_AUDIT.md` §2.1, `TECH_STACK.md` §6.2.

---

### Phase 3 — Unify the interface (P2 UI)

| # | ID(s) | Task | Depends on | Verification |
|---|---|---|---|---|
| 3.1 | UI-002 | Make `PageHeader` the only header for stack screens (title, `onBack`, right slot) | 2.18 | **✅ done (Phase 3)** — static test: all 77 stack screens use `PageHeader` |
| 3.2 | UI-004 | Standardise on `AsyncView` (loading + error + empty in one wrapper) | — | **✅ done (Phase 3)** — 0 screens with a bare fetch spinner; 0 with none (16 documented exemptions) |
| 3.3 | UI-005, UI-006 | Error + empty states everywhere (delivered by 3.2) | 3.2 | **✅ done (Phase 3)** — error 86/97, empty 71/97; the rest are single-object payloads / non-fetch screens (documented) |
| 3.4 | UI-001 | Extract colour literals into `theme` tokens, screen by screen; **keep indigo `#4F46E5`** | 3.1 | **✅ done (Phase 3)** — 2,772 literals → value-identical `theme.colors.*` refs; hex 2,951 → 68; per-screen `theme.`/`COLORS.` refs 97/97 |
| 3.5 | UI-009 | Responsive helpers in the same pass as 3.4 | 3.4 | **✅ done (Phase 3)** — `theme.screen.pad()` at 1,183 horizontal-padding sites; **96/110 screens (87.3%)** reference `theme.screen`, all 26 `Dimensions.get` call sites migrated |
| 3.6 | UI-008 | **Dark mode: documentation only.** Record the required work (ThemeContext, token indirection, persistence, per-screen verification). **Do not implement.** | 3.4 | **✅ done (Phase 3)** — `docs/DARK_MODE_DESIGN.md` written; `tsc` 0, suites green, markdown-only delta (no runtime change) |
| 3.7 | FUNC-009 | Register `/__screenshots` only in `__DEV__` | — | **✅ done (Phase 3)** — route registration and the profile easter-egg are both `__DEV__`-gated |
| 3.8 | FUNC-013 | Drop the trailing slash | — | **✅ done (Phase 3)** — string concat rewritten as a template literal; cross-check → 0 mismatches |

**Ordering note:** 3.4 must not start before 3.1/3.2, otherwise tokens are extracted into screens
that are about to be restructured.

#### Phase 3 progress

| Step | Status | Result |
|---|---|---|
| 3.7 `FUNC-009` | ✅ | `App.tsx` registers `/__screenshots` only when `__DEV__`; the profile tap-through is gated the same way, so the debug route never ships in a release bundle. |
| 3.8 `FUNC-013` | ✅ | The one trailing-slash path was a static-scan false positive (`'/exam-prep/quizzes/' + id`); rewritten as `` `/exam-prep/quizzes/${id}/start` `` so no literal ends in `/`. |
| 3.1 `UI-002` | ✅ | `PageHeader` extended (`tone`, `gradient`, `backgroundColor`, `badge`, `rightAction`, `testID`, `onBack`, `children` hero slot) so it can reproduce every hand-rolled header; **71 screens migrated in place** (68 custom + 3 header-less). Titles, subtitles, `testID`s, gradients and back handlers preserved character-for-character. Gate: `frontend/tests/page-header.test.ts` (PENDING allowlist now empty). |
| 3.2 / 3.3 | ✅ | `AsyncView` extended with `loadingNode`/`emptyNode` so screens keep bespoke skeletons and custom empty markup; **58 screens migrated** (81 of 81 data screens now use it, was 23). Tab/section loaders wrapped in place, never lifted; previously ignored fetch errors now surface with Retry. 16 screens are documented exemptions (auth, no-mount-fetch forms, camera capture, dev harness, P2P hook flows) in `frontend/tests/async-view.test.ts`. |
| 3.4 `UI-001` | ✅ | AST codemod over `frontend/app/**`: **2,772 hex colour string literals replaced across 90 screens** with value-identical `theme.colors.*` references (JSX attrs brace-wrapped to `attr={theme.colors.x}`), 127 tokens appended to `src/theme.ts` (`white`/`black` primitives, Tailwind-scale palette, `*A<NN>` alpha variants, 8 role aliases), the 4 theme-less screens gained the import, and a second pass re-aliased 115 refs so token names fit their usage role. Comments/exported-HTML CSS hex (68) left in place and allowlisted per screen. **Indigo `#4F46E5` untouched; no dark-mode tokens (UI-008 stays docs-only).** Gate: `frontend/tests/theme-tokens.test.ts` (103 assertions incl. inventory cross-check); `tsc` 0; 25/25 suites, 602/602; `app/**` hex lint warnings → 0. |
| 3.5 `UI-009` | ✅ | `theme.screen` grew `pad()` and became the app's single viewport helper. AST codemod over `frontend/app/**`: **1,183 horizontal-padding values across 96 screens** rewritten as `theme.screen.pad(<same value>)` (`padding`, `paddingHorizontal`, `paddingLeft/Right/Start/End`; numeric and `theme.spacing.*` values, one arithmetic case) and **26 `Dimensions.get('window')` call sites in 25 files** replaced with `theme.screen`, dropping the `Dimensions` import and nothing else (verified: zero import-specifier drift beyond `Dimensions`). `pad()` is a **no-op at ≥360 dp** — pixel-identical on every real device, asserted across 360/375/390/412/480/768/1024/1366 px — and floors down below 360 dp where fixed padding clipped content; vertical padding untouched (scroll clearance). Coverage **96/110 (87.3%)**, 96/97 standalone; the exception is `index.tsx`, a splash screen with no horizontal content, plus the 13 style-less aliases. Gate: `frontend/tests/responsive.test.ts` (16 assertions incl. inventory §1 cross-check); `tsc` 0; 26/26 suites, 618/618; eslint unchanged (3 errors / 772 warnings). |
| 3.6 `UI-008` | ✅ | **Design documentation only — no runtime change** (approved scope). `docs/DARK_MODE_DESIGN.md` records the full required work with evidence measured 2026-10-28: the `theme.colors.dark` overlay is **20 of 161 keys** and read by exactly **one line** (`login.tsx:538`); **zero** `useColorScheme`/`Appearance`/`ThemeContext` plumbing exists; 6,907 `theme.colors.` refs in 90 screens; 460 inline `rgba()` literals in 56 screens; `export const COLORS = theme.colors` (`theme.ts:264`) has **0 screen consumers** and is documented as an import-time-binding staleness hazard; `darkNavy`/`darkForest`/`darkPine`/`darkInk` are fixed dark tokens (camera/QR surfaces) excluded from mode switching; exported HTML/PDF stays light. Design: `ThemeProvider` + `useTheme()` returning a flat 161-key `colors` (identical shape, codemod-able migration), completed 161-key dark overlay + `resolveColors`, `light/dark/system` mode persisted in AsyncStorage with no cold-start flash for `system` users, and an 8-task rollout (T1–T8) where each step keeps the suite green. |

---

### Phase 4 — Accessibility & responsiveness

| # | ID(s) | Task | Depends on | Verification |
|---|---|---|---|---|
| 4.1 | UI-007 | Label every interactive control; add `accessibilityRole`; add `hitSlop` to icon buttons — auth and dashboard first | Phase 3 | **✅ done (Phase 4)** — every raw control labelled via AST codemod (`scripts/apply-a11y.js` + 153 hand-authored icon labels in `scripts/a11y-labels.json`); `frontend/tests/accessibility.test.ts`: no unlabelled `Pressable`/`TouchableOpacity`/`Switch` |
| 4.2 | UI-012 | Shared `confirmDestructive()` used by every delete path | — | **✅ done (Phase 4)** — `src/utils/confirm.ts` + all 21 `Alert.alert` cancel/destructive pairs migrated; the 8 inline tap-again flows retained; `frontend/tests/confirm-destructive.test.ts`: every press-bound destructive action confirms first |
| 4.3 | UI-011 | Consolidate on one icon system (`lucide`) opportunistically | 3.1 | **✅ done (Phase 4)** — `src/components/Ionicons.tsx` wrapper deleted; the 3 screens / 27 sites on direct lucide components; `frontend/tests/icons.test.ts`: zero `Ionicons` refs, lucide is the only icon library |

#### Phase 4 progress

| Step | Status | Result |
|---|---|---|
| 4.1 `UI-007` | ✅ | AST codemod (`scripts/apply-a11y.js`) over `frontend/app/**` + `frontend/src/**`: **639 `accessibilityLabel`, 756 `accessibilityRole`, 156 `hitSlop` added across 97 files**; totals now **837 / 805 / 205**. Labels derive from each control's own text (static strings, string conditionals, `cond && <JSX>` guards, `||` defaults — template-wrapped so the prop is always a `string`); the **124 icon-only controls + 12 `Switch`es** got hand-authored labels from `scripts/a11y-labels.json` (153 entries); icon-only targets gained `hitSlop={8}` (full-screen backdrops exempt). Shared components (`src/ui.tsx` Button/GradientButton/ChipBtn/PageHeader/Card, ToastContext, UserManagement, Jitsi modal) labelled at the source. Zero-label screens dropped 62 → **19** = 13 aliases + 6 screens with no interactive controls (splash, analytics, events, gatepass, localshare-active/join). `<TextInput>` (237) intentionally out of gate scope — `placeholder` serves as the hint; documented follow-up. Gate: `frontend/tests/accessibility.test.ts` (8 assertions incl. inventory §1 cross-check); `tsc` 0; eslint baseline unchanged. |
| 4.2 `UI-012` | ✅ | New `src/utils/confirm.ts#confirmDestructive({ title, message, confirmLabel, cancelLabel, onConfirm })` — one shared `Alert.alert` with `Cancel` (style `cancel`) + a destructive-labelled confirm. An AST codemod (`scripts/apply-confirm.js`) migrated **all 21 hand-rolled `Alert.alert` cancel/destructive pairs across 17 files** onto it, preserving each site's exact title, message and button labels (e.g. 'Keep', 'Keep Pass', 'Vacate Bed'); non-destructive alerts (success/error toasts, multi-button rating prompts, default-style confirms like book-return) were left untouched by construction. The **8 inline "tap again to confirm" flows** (`if (!confirmX) { setConfirmX(true); return; }`) were kept — deliberate inline UX with no modal, and they prompt. Screens referencing a confirmation prompt: 25 → **26**. Gate: `frontend/tests/confirm-destructive.test.ts` (5 assertions: helper shape; scanner fires; **every press-bound destructive action confirmed** — `method: 'DELETE'`, delete-ish endpoint, or delete-ish same-file callee, one callee level deep; import present at every call site; inventory cross-check); `tsc` 0; suites green; eslint baseline unchanged. |
| 4.3 `UI-011` | ✅ | The last holdout of the second icon system: `src/components/Ionicons.tsx` — a string-name wrapper (`<Ionicons name="trash">`) that delegated to lucide with a silent `List` fallback for unknown names — is **deleted**. The 3 screens importing it (`(college_admin)/payment-settings`, `(college_admin)/subscription`, `(faculty)/exam-generator` — **27 usage sites**) now import lucide components directly, via the idempotent codemod `scripts/migrate-icons.js`. Dynamic name sources became components: EmptyBlock takes `Icon: React.ElementType` (`Icon={FileText}`/`Icon={Files}` at its call sites), the tab array stores components rendered as the valid JSX member-expression `<t.icon/>`, and a self-contained `TypeIcon` replaces the string-returning `getTypeIcon`. Eight names that were silently rendering the generic `List` fallback (`flash`, `warning`, `eye`, `eye-off`, `save`, `create`, `document-text-outline`, `documents-outline`) now show their intended glyphs (`Zap`, `TriangleAlert`, `Eye`/`EyeOff`, `Save`, `Pencil`, `FileText`, `Files`). Files on lucide: 101 → **114**; files on any other icon system: **0**. Gate: `frontend/tests/icons.test.ts` (6 assertions: wrapper deleted; zero case-sensitive `Ionicons` refs; lucide is the only icon library imported; no other icon package in package.json; the 3 migrated screens import lucide; lucide usage ≥100 files); `tsc` 0; suites green; eslint 3 errors / **771 warnings** (one below baseline — deleting the wrapper removed a warning). |

---

### Phase 5 — Performance

| # | ID(s) | Task | Depends on | Verification |
|---|---|---|---|---|
| 5.1 | PERF-001 | Rewrite `/chat/users` as a single aggregation; add index `{senderId, receiverId, createdAt}` | — | **✅ done (Phase 5)** — 2 route queries in parallel (was 1 + N); forward index existed, reverse `{receiverId, senderId, createdAt}` added; `backend/tests/chat-users.test.js`: constant query count + explain() shows IXSCAN ×2 |
| 5.2 | PERF-002 | `paginationParams` on all list endpoints | — | **✅ done (Phase 5)** — 59 list endpoints paginated (49 codemod + 10 hand-fixed); body stays a plain array, `X-Total-Count` carries the unpaged total; 41 documented exemptions; `backend/tests/pagination.test.js`: static coverage scan + live page/pageSize behaviour |
| 5.3 | PERF-003 | Split the fifteen >1,000-LOC screens (attendance first) | Phase 3 | **✅ done (Phase 5)** — all 15 split, none >1,000 LOC any more (largest screen now `placement`, 993): `(college_admin)/attendance` 2,142 → 343, `attendance` 1,223 → 577, `attendance-advanced` 1,179 → 577, `live-class` 1,172 → 486, `mentorship` 1,110 → 610, `skill-profile` 1,066 → 511, `(college_admin)/academic-management` 1,119 → 525, `leave-management` 1,008 → 551, `library` 1,461 → 544, `id-card` 1,418 → 474, `face-enroll` 1,372 → 554, `hostel` 1,358 → 532, `(parent)/attendance` 1,303 → 265, `transport` 1,114 → 458, `(college_admin)/academic-enrollment` 1,066 → 487 LOC (inventory method); all components < 600; `tsc --noEmit` 0 errors, frontend jest 29/637 green |
| 5.4 | PERF-004 | Cache invalidation on write paths | — | **✅ done (Phase 5)** — read-after-write returns fresh data: frontend `api()` invalidates the `useFetch` read cache (feature-scoped: first two path segments + courses↔academic alias; at request start and after success), backend wired for `GET /chat/users` + the 5 academic reference lists (per-user keys, router non-GET invalidation + `academics.js` `/courses` → subjects) |
| 5.5 | SEC-020 | Security audit trail reusing the attendance audit pattern | — | **✅ done (Phase 5)** — every sensitive mutation (user create/update/toggle/delete/bulk-import, college create/update/delete) writes one attributable row to the insert-only `security_audit_log`; read via `GET /api/admin/audit-log` (college-scoped, paginated); gate test asserts insert-only + RBAC + no credentials in the log |

#### Phase 5 progress

| Step | Status | Result |
|---|---|---|
| 5.1 `PERF-001` | ✅ | `GET /api/chat/users` (`backend/src/routes/chat.js`) was **1 + N queries** — the users list, then one `chat_messages.findOne` per user for their last message (a 1,000-user college made 1,001 round trips per chat-screen open). Now **2 route queries issued in parallel**: the same users list, plus one aggregation (`$match` on `{senderId: me} OR {receiverId: me}` → `$sort {createdAt: -1}` → `$group` by conversation partner keeping `$first`) — a constant **3 queries per request including auth**, at any college size. Response shape/semantics unchanged. Index: the forward `{senderId, receiverId, createdAt}` already existed in `src/db.js` `INDEX_DEFS`; the **reverse `{receiverId, senderId, createdAt}`** was added so the "they sent it" `$or` branch is an index seek too. Gate: `backend/tests/chat-users.test.js` (3 assertions: correctness with out-of-order inserts and a no-message user; constant query count via a `db.collection` wrapper with a depth guard — the driver's `findOne` runs on top of `find`, so naive wrapping double-counts; `explain()` of the exact pipeline shows the OR subplan with **IXSCAN on both branches, no COLLSCAN**). Backend jest 13/13 suites, 126/126. |
| 5.2 `PERF-002` | ✅ | **Pagination on every list endpoint.** Audit first (`scripts/apply-pagination.js` scan): of 103 list-ish GET handlers, **85 were unbounded** (`find().toArray()` with no `skip`/`limit` — every attendance row, message, fee record shipped on each screen load), 18 hard-limited, 10 already paged. Convention: `paginationParams(req.query, { defaultSize, maxSize })` + `sendPaginated(res, items, total)` — **the response body stays the same plain array** (frontend `useFetch` needs no change) and the total travels in the **`X-Total-Count`** header for the Phase 6 load-more UI. Sizing policy: existing literal `.limit(N)` → `{defaultSize: N, maxSize: N}` (exact behaviour preservation, e.g. `/assessments/history` stays 50); previously unbounded → `{defaultSize: 500, maxSize: 500}` — bounded worst case, generous because the frontend has no paging UI yet and truncating would remove visible rows. **59 endpoints converted: 49 by the idempotent AST codemod** (`scripts/apply-pagination.js`, kept for re-runs; handles const-bound chains inside `try {}`, `.map()` derivations, `{success: true, items}` envelopes, projection options, `_req`-named params, injects the `../utils` import per file) **+ 10 hand-fixed** (attendance `/classrooms` `/schedules` `/sessions/mine`, attendance-analytics `/leave-requests`, assessments `/history`, exam-prep `/my-attempts`, academics `/timetable`, live-classes `/`, placement `/drives`, mentorship `/mentors`). Documented caveats: `/drives` filters `eligibleOnly` **after** paging (eligibility needs the per-user skill map, so `X-Total-Count` is the pre-filter count); `/mentors` relevance sort applies within the page (500 default covers realistic rosters). **41 exemptions** in the gate's reviewed table: aggregates/stats/reports (23), thread page-windows that need frontend load-more first (`chat /messages/:userId`, `ai /sessions/:id/messages`, `live-classes /:id/messages` — naive skip/limit returns the *oldest* window), detail/profile views (11), manual-pagination contracts kept as-is (attendance `/history` `/records/audit`, exam-prep `/questions`), one export (`reports /transcript`). Gate: **`backend/tests/pagination.test.js`** — static AST scan of every route file (a `find().toArray()` + `res.json` handler must call `paginationParams` or sit in the EXEMPT table; stale exemptions fail too, so the table cannot rot) + live supertest (page/pageSize windows don't overlap, `X-Total-Count` stays the unpaged total). Backend jest **14/14 suites, 130/130**. |
| 5.3 `PERF-003` | ✅ | **Split complete (15 of 15 >1,000-LOC screens; none >1,000 LOC any more, largest screen now `placement` at 993).** Generic splitter `scripts/split-screen.js <screen.tsx> <feature-dir> <CompA,...>`: moves listed top-level function components to `frontend/src/screens/<feature>/<Name>.tsx` (`export default`), filters imports per component by identifier usage, moves shared module consts (incl. destructured ones like `const { width: SCREEN_WIDTH }`) to `<feature>/constants.ts` (exported; emitted as `constants.tsx` when a moved const holds JSX, and it also carries screen-local `type`/`interface` declarations referenced by moved code — `import type` wiring in components/helpers/main) and helper functions they reference to `<feature>/helpers.tsx` (mutual fixpoint, same for types), splits the `StyleSheet` by `styles.<key>` usage (single-consumer keys stay local to their component; keys shared by several consumers go to `<feature>/sharedStyles.ts`, references rewritten; relocated style values count as usage roots for imports/const-moves), and leaves the main route file importing the rest. Guards abort on style spreads, dynamic `styles[` access, non-literal style keys, helpers/consts that reference `styles.`, and const declarations shared with an unmoved name. Screens whose main component is one monolith get a helper first: `scripts/wrap-section.js <screen.tsx> <startLine> <endLine> <Name>` lifts one section into a top-level component *in the same file* (component-scope identifiers become props, spread back at the call site) — auto-detecting the section's shape: `{cond && (` … `)}` (cond), `<Tag>` … `</Tag>` including dotted tags (element), or a component-scope renderer closure `const renderX = () => (…)` / `= () => {…}` (fn — the closure name survives as a 1-line delegate so `renderX()` calls still work) — after which one `split-screen.js` run moves it out. **First screen `(college_admin)/attendance.tsx`: 2,142 → 343 LOC** (inventory method) — 8 components extracted to `src/screens/attendance-admin/` (OverviewTab 541, SchedulesTab 177, ReportsTab 246, ScheduleModal 229, LiveTab 158, ClassroomsTab 149, ClassroomModal 131, NotificationModal 122, `constants.ts`, `sharedStyles.ts` 134). **Second screen `attendance.tsx` (student): 1,223 → 577 LOC** — the main `Attendance` component was itself 642 LOC after a plain split, so the 171-line overview-tab JSX section was wrapped into `OverviewSection` (22 props) via `wrap-section.js`, then all 8 components moved to `src/screens/attendance-student/` (OverviewSection 219, CourseAnalyticsCard 134, AttendanceHeatmap 95, AnimatedAttendanceRing 71, AttendanceDoctorCard 60, StreakCounter 55, QuickActionButton 43, TrendIndicator 34 + `constants.ts` 14 + `sharedStyles.ts` 8); `Attendance` itself is now 480 LOC. Every file and component under the 600-LOC target. **Third screen `attendance-advanced.tsx`: 1,179 → 577 LOC** — same treatment: overview-tab JSX (171 lines) wrapped into `OverviewSection` (22 props, `wrap-section.js` now auto-annotates previously contextually-typed callback params with `: any`, including parenthesising single bare arrow params), then 7 components moved to `src/screens/attendance-advanced/` (OverviewSection 220, CourseAnalyticsCard 121, AttendanceHeatmap 95, AnimatedAttendanceRing 71, StreakCounter 55, QuickActionButton 43, TrendIndicator 34 + `constants.ts` 14 + `sharedStyles.ts` 8); `AdvancedAttendance` itself is 485 LOC. **Fourth screen `live-class.tsx`: 1,172 → 486 LOC** — purely mechanical (main `LiveClassRoom` was only ~387 LOC): 5 panels moved to `src/screens/live-class/` (QAPanel 225, PollsPanel 197, ChatPanel 140, PeoplePanel 108, StatusPill 36 + `helpers.tsx` for `timeOf` — the only helper the panels reference — + `sharedStyles.ts` 18); the unused-by-panels helpers (`elapsed`, `formatWhen`, `untilText`) and `TABS` stayed with the screen. **Fifth screen `mentorship.tsx`: 1,110 → 610 LOC** — purely mechanical (main `Mentorship` was ~510 LOC): 7 components moved to `src/screens/mentorship/` (MentorModal 192, BookSessionModal 124, GoalModal 99, CancelSessionModal 63, Avatar 17, Stars 18, StatusBadge 18 + `constants.ts`, `helpers.tsx` (`statusStyle`), `sharedStyles.ts` 22); the file total of 610 includes imports/header and the screen-local `usePollingRefresh` hook — every component is well under 600. **Sixth screen `skill-profile.tsx`: 1,066 → 511 LOC** — purely mechanical (main `SkillProfileScreen` ~303 LOC): 5 components moved to `src/screens/skill-profile/` (AddSkillModal 182, SkillRow 88, ProjectModal 81, CertificationModal 70, StatGrid 61 + `constants.ts` 44, `helpers.tsx` 20 (`getScoreColor`, `getLevelIcon`), `sharedStyles.ts` 42). **Seventh screen `(college_admin)/academic-management.tsx`: 1,119 → 525 LOC** — monolith (main ~988 LOC) requiring both wrap modes: 3 tab sections (`SessionsSection`, `ProgramsSection`, `SubjectsSection`) via cond mode and 5 modals (`SessionModal`, `ProgramModal`, `BranchModal`, `SectionModal`, `SubjectModal`) via the new **element mode** (`<Tag>` … `</Tag>` without a wrapping condition), plus the pre-existing `SectionHeader` — 9 components into `src/screens/academic-management/`; `AcademicManagementScreen` itself is 430 LOC. A scratch driver re-located each target by pattern after every wrap (each wrap shifts all later lines), then **one** `split-screen.js` run moved everything out (two runs are not idempotent — the second re-imports `sharedStyles` and re-partitions style keys, which breaks the first run's components). **Eighth screen `leave-management.tsx`: 1,008 → 551 LOC** — both modals (`DetailModal` 9 props/156 lines, `CreateModal` 21 props/137 lines) wrapped in element mode (the card `.map` block is not wrappable, so it stays in main), then one split run moved them to `src/screens/leave-management/` (CreateModal 186, DetailModal 207, `constants.tsx` 33, `helpers.tsx` 63, `sharedStyles.ts` 13); `LeaveManagementScreen` itself is 551 LOC. Splitter upgrades this screen required: (a) screen-local `type`/`interface` declarations referenced by moved code now move too (same mutual fixpoint as consts/funcs, emitted in `constants.tsx` with `import type { … }` wiring in components/helpers/main, dropped from the main file); (b) a moved const holding JSX (`LEAVE_TYPES.icon: <Stethoscope …/>`) no longer aborts — the constants file is emitted as `constants.tsx` (imports are extensionless, so resolution is unaffected) instead of the old `.ts` emit that failed with a TS1005 cascade. **Ninth screen `library.tsx`: 1,461 → 544 LOC** — monolith (main ~1,390 LOC) needing 10 wraps: 2 hero cards (cond mode), 5 tab sections (cond), the segmented tab bar `<View style={styles.tabBar}>` (element), and both modals (element) — 10 components into `src/screens/library/` (CatalogTab 234, CirculationTab 119, BookFormModal 115, MyBooksTab 107, OverdueTab 101, SegmentedTabs 97, HistoryTab 85, IssueModal 83, AdminHero 62, ParentHero 52 + `constants.ts` 13 + `helpers.tsx` 15 + `sharedStyles.ts` 35); `LibraryScreen` itself is 544 LOC. A first attempt split only 9 sections and left the main at 624 LOC — reverted (`git checkout --` + delete the feature dir) and redone with `SegmentedTabs` in the same driver run, since the splitter is not idempotent. **Tenth screen `id-card.tsx`: 1,418 → 474 LOC** — no-opener screen whose stylesheet was named `s` (the splitter only recognises `styles`): renamed `s` → `styles` token-aware via the AST (137 identifiers, 0 shadowing params), then 6 sections wrapped (2 modals via cond, the actions/details/security cards + flip card via element — `wrap-section.js` element mode learned to accept dotted tags like `<Animated.View>`), and split together with the 3 pre-existing top-level components (`FrontCard` 281, `BackCard` 151, `HolographicOverlay`) into `src/screens/id-card/` (DownloadModal 192, VerifyModal 85, ActionButtons 73 + `constants.ts` 78 carrying `ROLE_THEMES`/`holoStyles` + `helpers.tsx` 59); `IdCardScreen` itself is 474 LOC. The splitter also learned to preserve named-import aliases (`AppImage as Image` was being re-emitted as `Image`, a TS2459). Gate fix: `tests/accessibility.test.ts` now reads a screen **and** its `@/src/screens/...` imports for labels (`screenSources()`/`screenHasLabel()`) — which also cleared `(college_admin)/users.tsx` from the zero-label list (its labels live in the `UserManagement` extract). **Eleventh screen `face-enroll.tsx`: 1,372 → 554 LOC** — camera screen built from 8 component-scope `const renderX = () => …` renderer closures, which neither wrap mode covered: `wrap-section.js` gained a third **fn mode** that lifts a whole renderer closure into a top-level component and leaves a 1-line delegate (`const renderX = () => <Name {...props} />;`) at the call site, preserving the existing `renderX()` calls (paren shape `= () => (…);` and block shape `= () => {…};` with its own `return` both supported). 7 renderers wrapped (`Welcome` 204, `Liveness` 193, `Capture` 127, `Enroll` 89, `Success` 51, `VerifyTest` 44, `Header` 33 into `src/screens/face-enroll/`; the 11-line `renderStep` switch dispatcher stays in main); the split then still left main at 712, so the 4 pure image-quality/liveness estimators (`analyzeImageQuality`, `estimateEAR`, `estimateHeadPosition`, `estimateBrightnessVariance`, ~150 lines, referenced only by main so the splitter can't auto-move them) were lifted to `src/screens/face-enroll/imageQuality.ts` — main 554 LOC. Gate fix: `tests/accessibility.test.ts` control-count sanity floors re-based — PERF-003 moved raw controls out of `app/**` into `src/screens/<feature>/` extracts (app 593 + src 211 = 804 total vs 792 at 4.1), so the floors are now per-tree 550/150 plus a >650 combined. **Twelfth screen `hostel.tsx`: 1,358 → 532 LOC** — monolith needing 13 wraps in one driver run (2 hero cards + 6 tab sections in cond mode; segmented tab bar + all 4 modals in element mode) into `src/screens/hostel/` (HostelsTab 150, GatePassesTab 149, MaintenanceTab 101, AllocationsTab 87, MyRoomTab 78, SegmentedTabs 69, StudentHero 72, AdminHero 63, MessTab 60, HostelModal 59, AssignModal 52, GatePassModal 44, ComplaintModal 43 + `constants.ts` 11 + `sharedStyles.ts` 42); `HostelManagementScreen` itself is 532 LOC. Two tooling relaxations this screen needed: (a) `wrap-section.js` no longer refuses a section with zero component-scope identifiers — the mess tab only touches module consts + styles, so it became a clean zero-prop component; (b) gate fix in `tests/confirm-destructive.test.ts` — the scanner now resolves `onPress={handleX}` against the whole screen UNIT (the app route file + its transitive `@/src/screens/...` imports, reverse-indexed for extracts) instead of the single file, and handler text uses `getText()` (no sourceFile arg) so cross-file handlers aren't sliced against the wrong file's buffer; the hostel delete target is detected again (count back to 22, the 4.2 baseline). **Thirteenth screen `(parent)/attendance.tsx`: 1,303 → 265 LOC** — 8 wraps in one driver run (header bar, ward-summary banner, quick-tabs bar + leave modal in element mode; the overview/courses/timeline/leaves tab sections in cond mode) into `src/screens/parent-attendance/` (WardSummary 215, OverviewTab 204, ApplyLeaveModal 204, CoursesTab 154, LeavesTab 134, TimelineTab 107, QuickTabs 85, HeaderBar 65 + `sharedStyles` 42); main 265. Two gate fixes this screen needed: (a) `tests/accessibility.test.ts` control-count floors re-based on the STABLE combined invariant — combined app+src stayed 804 (544 + 260) but the per-tree split churns every time controls migrate, so floors are now combined >650, app >400 (loose sanity bound), src >150; (b) `tests/all-screens.test.tsx` got a file-scoped `jest.setTimeout(120000)` — that 190-test suite passes alone in ~60s but flaked on the global 30s `testTimeout` under full-run load. **Fourteenth screen `transport.tsx`: 1,114 → 458 LOC** — 10 wraps in one driver run (admin hero, student/parent bus-pass hero + the routes/telemetry/manifest/mybus tab sections in cond mode; segmented tab bar + route/enroll/broadcast modals in element mode) into `src/screens/transport/` (RoutesTab 166, TelemetryTab 109, StudentHero 89, ManifestTab 88, MyBusTab 75, RouteModal 77, AdminHero 62, SegmentedTabs 58, EnrollModal 55, BroadcastModal 33 + `sharedStyles` 34); main 458 — no gate fixes needed this screen (tsc 0, jest 29/637 green on the first run). **Fifteenth (last) screen `(college_admin)/academic-enrollment.tsx`: 1,066 → 487 LOC** — 6 wraps, all element mode, in one driver run (the whole `<AsyncView>` tab-content block including its tab ternary → `TabContent`, the FAB → `EnrollFab`, and the assignment/enroll/roster/promote sheet modals) into `src/screens/academic-enrollment/` (TabContent 309, AssignmentSheet 116, EnrollSheet 106, PromoteSheet 92, RosterSheet 48, EnrollFab 27 + `constants`/`helpers`/`sharedStyles`); main 487 — no gate fixes; **all 15 screens split, Phase 5.3 done**. Gate fix: `tests/responsive.test.ts` now counts `theme.screen` across a screen **and** its `src/screens/...` imports (`screenSources()`/`screenUsesHelper()`/`fileUsesHelper()`) — the references moved into the extracts, not away. Verification: `npx tsc --noEmit` **0 errors** (strict baseline) + frontend jest **29/29 suites, 637/637 tests**. Gate fixes: `tests/async-view.test.ts` now counts `<AsyncView` across the screen *and* the `@/src/screens/...` files it imports (`screenSources()`); `docs/SCREEN_INVENTORY.md` regenerated via `scripts/update-inventory.js` after each split (attendance rows only; hex total still 68). **Discovered, documented not fixed (behaviour-preservation mandate):** (a) pre-existing a11y bug — template-literal `accessibilityLabel={`t.label`}` renders the literal string, present in HEAD at 10+ sites in this screen; (b) 139 hex literals live in Phase 3's `src/screens/**` extracts (admin/ai dirs) that UI-001's `app/`-only count never saw; (c) wrapped sections lose contextual types where an `any`-typed prop feeds a callback — `wrap-section.js` auto-annotates those params `(s: any)` (pure typing, no runtime change). |
| 5.4 `PERF-004` | ✅ | **Cache invalidation on write paths — read-after-write returns fresh data.** Frontend: `api.ts` grew an invalidator registry (`registerCacheInvalidator` — no import cycle with the hooks, and a suite that `jest.mock`s the module simply has no cache registered) plus `cacheFeaturesOf(path)`: the first two path segments with query/`/api` stripped, plus cross-path aliases (`/courses` ↔ `/academic/subjects`/`assignments` — subjects live in the `courses` collection). `api()` calls the invalidators on every non-GET **at request start** (an in-flight read repopulating stale data can't survive the whole request) **and again after success** (catching a read that landed mid-write). `useFetch.ts` registers the invalidator that drops cached `memoryCache` entries intersecting the mutation's features (empty feature set ⇒ clear all, the conservative fallback). Backend: the exported TTL cache (`utils.js`, 30s/200) finally has callers — `GET /chat/users` (`chat-users:<user>:<url>`) and the 5 academic reference lists `GET /academic/{sessions,programs,branches,sections,subjects}` (`academic-ref:<res>:<user>:<url>`, always **per user** — responses are college/role-filtered, never shareable). Invalidation: `POST /chat/messages` → `cacheInvalidate('chat-users:')`; a `router.use` non-GET middleware in `academic-structure.js` drops the resource prefix by path (`REF_WRITE_PATHS`, incl. `/academic/assignments` → `subjects` since the POST mirrors `facultyId` onto a course); `academics.js` calls `invalidateSubjectsRefCache()` at all 4 `/courses` write sites (insert/update/deactivate/delete). Rules honoured: a GET with a write side effect (`chat GET /messages/:userId` marks read) is **never** cached, and the cache check sits **after** query-param validation so 400s aren't masked. Gate tests: `frontend/tests/cache-invalidation.test.tsx` (6 tests: cache-hit within TTL, read-after-write freshness, query-variant invalidation, sibling-feature survival, cross-path alias e2e, `cacheFeaturesOf` units) + `backend/tests/cache-invalidation.test.js` (5 tests using a `trackQueries` helper: cache-hit query counts, read-after-write freshness, per-user isolation, `X-Total-Count` survives the hit, `/courses` → subjects invalidation, sibling-resource survival). `tsc --noEmit` 0 errors, frontend jest 30/643, backend jest 15/135 green. |
| 5.5 `SEC-020` | ✅ | **Security audit trail reusing the attendance-correction pattern.** New `backend/src/audit.js` (`securityAudit` / `securityAuditOr500`): one insert-only row per sensitive mutation in the new `security_audit_log` collection — actor (id/name/role), ip, user-agent, college scope, action, target, and a small `details` JSON (changed fields with from→to, counts, emails — **never passwords**; failures surface as 500 "applied but could not be logged", never silently dropped, exactly like `attendance.js`). Wired into the privilege/identity surface: `admin-users.js` (user.create with temporary-password flag, user.update with a from→to diff of role/status/email/…, user.toggle_status from→to, user.delete keeping the identity of the now-gone account, user.bulk_import summary counts) and `colleges.js` (college.create/update(diff)/delete, super_admin-only). Read side: new `routes/admin-audit.js` → `GET /api/admin/audit-log` (college_admin+super_admin, `collegeFilter` scoping, super_admin `?college_id=` narrowing, filters `?action`/`?target_type`/`?actor_id`, paginated like every list with `X-Total-Count`) — **GET only, by design**: nothing in the API can rewrite the trail. Four new `security_audit_log` indexes in `db.js` (college+time, action+time, target, actor+time). Gate test `backend/tests/security-audit.test.js` (11 tests): one attributable row per mutation (incl. role-escalation diff), a static scan asserting no source file ever mutates/deletes a `security_audit_log` document, the router exposing GET only, RBAC (students/faculty 403; college_admin scoped to own college; super_admin sees all), pagination/filter behaviour, and credentials never in the log. Two fixes along the way: (a) `tests/helpers/db.js` `resetDb()` now clears `security_audit_log` (it uses an explicit collection list); (b) **pre-existing bug found & fixed** — `admin-users.js` compared `String(user.collegeId) !== req.userCollegeId` (an ObjectId), so *every* college_admin edit/suspend/delete 403'd with "You can only edit users in your own college"; both sides are now normalised to strings. Backend jest 16/146 green. |

---

### Phase 6 — Product completeness (needs decisions)

| # | ID(s) | Task | Depends on | Verification |
|---|---|---|---|---|
| 6.1 | FUNC-003, UI-013 | Super Admin persona decision **(Q2)** → build or retire platform-wide screens | decision | **✅ done (Phase 6)** — Super Admin sees cross-tenant data (`super-admin-persona` + `platform-scope` gates) |
| 6.2 | FUNC-011 | Triage the 107 uncalled endpoints into wire-up / delete / defer **(Q5)** | 6.1 | **✅ done (Phase 6)** - every endpoint has a recorded decision (`ENDPOINT_TRIAGE.md`: 370 endpoints, 307 called, 63 decided 38/10/9/6; nothing deleted; `endpoint-triage` gate green) |
| 6.3 | FUNC-010 | Decide `id-card`'s data source; wire or document | — | **✅ done (Phase 6)** — renders the seeded auth record (`id-card-data` gate); 474 → 395 LOC |
| 6.4 | FUNC-012 | Replace intentional/unintentional aliases with wrappers or role screens | 6.1 | **✅ done (Phase 6)** — role label matches on each role's screens; 10 documented wrappers remain, 100 standalone / 10 alias splits green |

#### Phase 6 progress

| Step | Status | Result |
|---|---|---|
| 6.1 `FUNC-003`/`UI-013` | ✅ | **Q2 answered: build the persona.** Frontend: the three `(super_admin)` screen aliases became real screens — `dashboard` (189 LOC) + `reports` (181 LOC) are dedicated platform screens over the already-cross-tenant `/dashboard/admin`, `/analytics/admin`, `/colleges` endpoints (backend needed no change: `collegeFilter(req)` returns `{}` for super_admin), rendered through `AsyncView`, themed, labelled; `(super_admin)/users` is a documented wrapper hosting the shared `UserManagement` with `title="Platform Users"`. `UserManagement` grew the `title` prop + a super_admin-only college scope strip (chips `testID="college-scope-<id>"` → refetch `/admin/users?college_id=<id>`). Backend: `GET /api/admin/users` accepts `?college_id=` **for super_admin only** — 400 on a malformed id, **ignored for college_admin** (`collegeFilter` still applies, so a tenant admin cannot widen scope). UI-013: the shared `(student)/profile` stays one screen but shows a `ROLE_LABEL` pill (Student/Parent/Faculty/College Admin/Super Admin) and gates `/face/profile` to students (`useFetch(isStudent ? … : null)`). Gates: `frontend/tests/super-admin-persona.test.tsx` (7 tests, 120 s file timeout per the `all-screens` convention) + `backend/tests/platform-scope.test.js` (2 tests — create the super_admin **before** inserting colleges: the factory reuses the first existing college). Inventory doc-sync: 100 standalone / 10 alias, a11y 843/810/205, zero-label 15/6/9, responsive 100/99/1, zero-theme 10 (all aliases) |
| 6.2 `FUNC-011` | ✅ | **Q5 answered: triage every endpoint, record a decision, delete nothing.** `scripts/endpoint-usage.js` enumerates the live Express router stack (the audit's own `app._router.stack` walk) and scans `frontend/app/**` + `frontend/src/**` by parsing each call's first argument *structurally* - literals, templates, ternaries (`useFetch(cond ? '/x' : null)`), concatenation, path variables (`const auditPath = cond ? '/x' : null` → `useFetch(auditPath)`; `hostel.tsx:318`'s approve/reject ternary → `gatePassReviewApi(endpoint)`) and file-local `useMutate(defaultPath)` wrappers - matched to routes by **segment shape**, not prefix: **370 live endpoints, 307 called, 63 uncalled**. Each uncalled endpoint carries a decision in `scripts/endpoint-decisions.json`, rendered to the generated `docs/ENDPOINT_TRIAGE.md`: **38 wire-up** (API halves of planned screens — admission queue, exam CRUD, skills delete/analytics, grievance respond — incl. a real bug noted for later: `hostel.tsx:275` calls `/hostels/:id/deallocate`, which 404s, while the route lives at `/hostel/allocations/:id/deallocate`; plus `attendance/history/export`, because the history screen exports via `/attendance/history?format=` which ignores `format`), **10 defer** (Twilio/LLM-provider/localshare config, platform billing), **9 remove-candidate** (proven duplicates: `/admin/courses` array-path aliases of `/courses`, `/fees/my` byte-identical to `/fees/me`, `POST /fees` vs `/fees/create`, `/attendance/notify-absentees` vs the called `/admin/notifications/absentees`, legacy `gatepass/{all,approve}` vs `gate-passes`, weaker-auth `GET /fees`), **6 keep** (external/indirect callers named with file:line: Razorpay webhook, Google OAuth start/callback via `GoogleSignInWebView.tsx:40`, `/`+`/health` probes, `historyPath()` at `attendance-history.tsx:87/159/204`). Gates: `backend/tests/endpoint-triage.test.js` (3 tests — doc == live regeneration, every uncalled endpoint decided with an evidence-bearing note, no stale decisions) and the generator itself, which exits non-zero on missing/stale decisions |
| 6.3 `FUNC-010` | ✅ | **Decided: the screen is wired — through `AuthContext`, not a direct `api()` call.** `id-card` renders `useAuth().user`, which AuthContext hydrates from `GET /auth/me` → `serializeUserWithCollege` — returning exactly the fields the card derives (`student_id`, `collegeName`/`collegeCode`, `department`, `year`, `cgpa`, `avatar`), so the audit's "data must be hard-coded" premise fails on static evidence and no endpoint wiring is needed. The audit's verification asked for two things, both delivered: (a) **renders data from a seeded user** — new `frontend/tests/id-card-data.test.tsx` (4 tests: seeded name/ID/college/detail rows; a second seed renders different values with nothing leaking between; route file <400 LOC with the `exporters` import; SCREEN_INVENTORY id-card LOC matches live); (b) **LOC below ~400** — the share/download flows moved verbatim to `src/screens/id-card/exporters.ts` (`shareCardSide`, `downloadCardImageToDisk`, `getDownloadDir`): **474 → 395 LOC**. The printable-HTML builder stayed in the route file on purpose — its 16 print-CSS hex literals are counted by the `theme-tokens` hex allowlist, which is scoped to `frontend/app/**`, so the extraction moved zero hexes and no colour gate needed updating. Existing `tests/id-card-download.test.tsx` (6 tests) stayed green through the extraction |
| 6.4 `FUNC-012` | ✅ | **13 → 10 one-line aliases.** The three `(super_admin)` aliases were superseded by 6.1's real screens. The remaining 10 re-exports (`(college_admin)/{profile,users,hostel-admin}`, `(faculty)/{profile,ai}`, `(parent)/{profile,fees}`, `(student)/fees`, `(super_admin)/profile`, `attendance-live`) each carry a `FUNC-012` header comment declaring them **documented wrappers** — stable route names for deep links sharing one implementation by intent — and are listed in `SCREEN_INVENTORY.md` §4. Gate updates: the alias splits in `async-view`/`responsive`/`theme-tokens` moved 97/13 → **100/10** (with `'(super_admin)/users'` added to async-view's EXEMPT map: loading/error/empty come from the hosted `UserManagement` extract), `accessibility`'s zero-label list lost the three real screens (19/6/13 → **15/6/9**), and the §1 summary rows were recomputed live |

---

### Phase 7 — Hardening & dependencies

| # | ID(s) | Task | Depends on | Verification |
|---|---|---|---|---|
| 7.1 | SEC-015 | Dependency upgrades in order: `socket.io`/`engine.io` → `multer` → `zod` (v4 evaluation) → frontend trees. **Never `npm audit fix --force`** - several "fixes" are downgrades | Phase 2 | **✅ done (Phase 7)** - backend audit **0** (zod 4.6.7, bcrypt 6, uuid override), frontend **8, 0 critical** (peer unblocked, resolutions → overrides); suites green after each bump |
| 7.2 | SEC-014 | Fail fast in production when `CORS_ORIGINS` is empty (after verifying the Render value) | env check | **✅ done (Phase 7)** - `assertProductionCorsConfigured` throws before cluster/DB in production; dev/test unchanged; Render value flagged for dashboard confirmation in `render.yaml` |
| 7.3 | SEC-016 | Move tokens to `react-native-keychain` with dual-read migration | — | **✅ done (Phase 7)** - Keychain/Keystore entry + legacy dual-read migration; pre-upgrade sessions keep working, plaintext scrubbed; 5 new tests + full suite green |
| 7.4 | SEC-017 | Shorten JWT lifetime + refresh, or `tokenVersion` claim | — | Stale token rejected after role change |
| 7.5 | SEC-018 | MIME allowlist + decoded-size cap on upload | 2.13 | Non-image payload → `400` |
| 7.6 | SEC-019 | `crypto.timingSafeEqual` in webhook + OTP checks | — | Existing tests pass |
| 7.7 | pino | Redact `req.headers.authorization` from logs | — | Tokens absent from log drain |
| 7.8 | UI-010 | Fix the 7 lint errors, then ratchet warnings to a documented budget | 2.15 | Errors = 0; warning count never rises |
| 7.9 | ARCH-001…004 | Migration runbook for tenant backfills; single lockfile; resolve RN peer mismatch; drop the stale `expo` block or document it | — | `npm ls` clean; one lockfile |

#### Phase 7 progress

| # | ID(s) | Result |
|---|---|---|
| 7.1 `SEC-015` | ✅ | **Backend `npm audit --omit=dev` 13 → 0; frontend 31 → 8 (critical 1 → 0), nothing force-fixed.** In roadmap order: `socket.io` 4.8.3 → **4.8.4** (engine.io 6.6.11, socket.io-parser 4.2.7 — fix range starts there; backend suite 18/18, 151/151); `multer` already 2.5.0 (advisory covered 2.0.0–2.4.0); **zod 3.25.76 → 4.6.7** — the v4 evaluation scoped to 3 schema files (`auth.js`, `twilio.js`, `google.js`) using only `z.object/z.string().trim().email()/.min/.max/.regex/z.enum/.optional` + `safeParse`, with every route returning its own static failure message (zod error text never surfaces), so the major was a drop-in (suite green); the lockfile re-resolution then exposed a **fresh critical `tar` ≤7.5.20** under bcrypt 5's `@mapbox/node-pre-gyp` (node-pre-gyp pins `tar@^6`, no fixed version in range) → **bcrypt 5.1.1 → 6.0.0**, which swaps node-pre-gyp for `node-gyp-build` and deletes the whole chain (hash/compare smoke + auth-heavy suite green; `$2b$` hashes unchanged); `uuid` (exceljs — verified to call only `uuidv4()`, no buf/v3/v5/v6 path) pinned to **11.1.1 via npm `overrides`** instead of accepting npm's offered exceljs **downgrade** to 3.4.0. Frontend: `npm audit fix` had been blocked by the Jitsi `async-storage@1.23.1` vs 2.2.0 peer conflict → `frontend/.npmrc` records `legacy-peer-deps=true` with the RN 0.81 rationale (ARCH-003), unblocking the non-breaking fix (shell-quote **critical** gone, plus socket.io-parser/nanoid/js-yaml/brace-expansion/browserslist…); the Yarn-style `resolutions` block — **which npm ignores** — was converted to npm-native `overrides` (activating the already-intended uuid 11.1.1 / plugin-kit 0.3.4 / postcss 8.5.10 pins) plus four hand-verified pins: `@grpc/grpc-js@1.14.7` (firebase declares `~1.9.0`; gRPC is unreachable in RN where Firestore uses WebChannel, and npm's suggested fix is a forbidden firebase downgrade to 20.1.0), `@xmldom/xmldom@0.8.15` (same-line patch of Jitsi's exact 0.8.13), `decode-uri-component@0.5.1` (deep-link query parsing), `html-parse-stringify2@2.0.2` (i18n HTML parse). **The 8 residuals are all fixable only by `@jitsi/react-native-sdk` 12 → 13 (native major — video calls, needs the device pass) or by a downgrade (`react-native-svg-transformer` for a low)**; `image-size` is metro dev tooling over our own repo assets. Verified after every bump: backend 18/18, 151/151; frontend `tsc` 0 + 32/32, 660/660; eslint still runs (3 errors → 7.8) |
| 7.2 `SEC-014` | ✅ | **Production now refuses to start on an empty CORS allow-list** (the old code fell through to `origin: true` — reflecting *any* origin *with credentials* — after a mere warning). `src/app.js` gained `parseCorsOrigins()` (split → trim → drop empties, the exact parse the middleware uses) and `assertProductionCorsConfigured()`, which throws `CORS_ORIGINS is empty in production — refusing to start (SEC-014)` when `NODE_ENV=production` and nothing remains (whitespace-only and comma-only values count as empty). The guard runs in **two places**: inside `createApp` (covers tests, the triage generator, any embedder) and at the **top of `server.js`'s `main()`** — before the cluster primary forks (otherwise workers would crash → respawn → crash in a loop) and before `connectDB`. Outside production nothing changed: same warning, same permissive fallback, so dev/test keep working. `render.yaml` keeps `CORS_ORIGINS sync: false` (dashboard-managed — the value is **not readable from the repo**, so the roadmap's "verify the Render value" is flagged as a pre-deploy checklist item in a comment there and in `SECURITY_AUDIT` §6): an unset dashboard value now produces a loud startup failure instead of silently allowing every browser origin. Verification: `backend/tests/cors-failfast.test.js` (8 tests — throw on empty/whitespace/comma-only; guard throws standalone; configured origins start; allow-listed origin gets `Access-Control-Allow-Origin` + credentials while a foreign origin gets **no** ACAO header; dev/test stay permissive; parser edge cases) + real spawn `NODE_ENV=production CORS_ORIGINS= node src/server.js` ⇒ exit code 1 with the SEC-014 message, no DB connect, no fork; full backend jest **19/19, 159/159** (the new suite counts) |
| 7.3 `SEC-016` | ✅ | **Auth token moved out of plaintext AsyncStorage into the platform Keychain/Keystore** — `react-native-keychain@10.0.0` installed (no transitive dependencies, ships TypeScript types) and the **already-present but never-used** `secure*` seam in `src/utils/storage/index.ts` was implemented on top of it (the repo had literally written "Sensitive values fallback to AsyncStorage in this standard RN build" as a placeholder): one GenericPassword entry per key (`vishva-erp-secure:auth_token`), `accessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` so the token can never ride out in an unencrypted backup (the exact SEC-016 leak); keychain 10 resolves `false | Result` from `setGenericPassword` instead of throwing, so `secureSet` normalises it to a boolean and the wrapper keeps its `Promise<boolean>` / never-throws contract. `index.web.ts` keeps the documented AsyncStorage fallback (browsers have no Keychain). **Dual-read migration in `api.ts`:** `getToken()` reads the Keychain first; if empty it reads the pre-7.3 plaintext `campus_erp_token` (raw — that value was never JSON-encoded), copies it into the Keychain and **deletes the plaintext**, so every existing login survives the upgrade and no plaintext token remains on disk afterwards; `setAuth()` writes the Keychain, drops the plaintext copy on success, and on Keychain failure **falls back to the legacy write** so login never breaks (migration retried on the next read); `clearAuth()` wipes the Keychain entry plus both AsyncStorage keys; the user record stays in AsyncStorage (non-sensitive UI data per the finding). Jest got an in-memory `react-native-keychain` fake in `jest.setup.js` (exposes `_store` for resets) so tests exercise the **real** migration logic, not a mocked api module. Verification: `tests/secure-token.test.tsx` (5 tests — Keychain-only storage with `campus_erp_token` absent from disk; pre-7.3 session served → migrated → scrubbed; fresh-device + `clearAuth` → null; Keychain-failure degradation then recovery migration; hostile Keychain never throws); frontend jest **33/33, 665/665**; `tsc` **0**; eslint **3 errors / 1,168 warnings unchanged** (changed files 0 errors). The **manual Android login/logout cycle** stays as the Phase 8 device-pass item; iOS needs `pod install` before that pass |

---

### Phase 8 — Verification gate

1. `backend: npx jest` → ≥123/123 (target: more, from new security tests)
2. `frontend: npx jest --ci` → 309/309
3. `frontend: npx tsc --noEmit` → 0 errors
4. `frontend: npx eslint .` → 0 errors, warnings ≤ agreed budget
5. `npm audit --omit=dev` (both) → 0 critical
6. Static gates: 0 stack screens without back; 0 screens without error/empty state; 0 unlabelled controls
7. Tenant-isolation test suite green across all modules
8. Manual device pass: Android + iOS, light theme, small phone + tablet

---

## 4. Dependency graph (critical paths)

```
2.1 proxy-addr upgrade ──► 2.2 trust proxy ──► 2.10 OTP rate limits
                                              └► accurate login limits

2.3 sendError fix ──► (admission/canteen/gatepass become testable)
2.6 wallet verification ──► 2.9 order integrity

2.17 back fallback ──► 2.18 back affordance ──► 3.1 PageHeader
                     └► 2.16 unsaved-changes guard

3.1 PageHeader ──► 3.2 AsyncView ──► 3.4 theme tokens ──► 3.6 dark-mode doc
                                                  └► 3.5 responsive
                                                  └► 4.1 a11y pass

6.1 Super Admin decision ──► 6.2 endpoint triage ──► 6.4 alias cleanup
```

**The two hard ordering rules:**
1. `proxy-addr` before `trust proxy` (SEC-015a → SEC-012).
2. Header/loading standardisation (3.1/3.2) before colour-token extraction (3.4).

---

## 5. Effort shape (relative, not a schedule)

| Phase | Relative size | Why |
|---|---|---|
| 2 | ●●●●○ | 19 work packages, mostly small but security-critical; 3 need decisions |
| 3 | ●●●●○ | Touches all 97 standalone screens; mechanical but broad |
| 4 | ●●○○○ | Once the header/loading pattern exists, labelling is systematic |
| 5 | ●●○○○ | Few files, high impact (chat N+1) |
| 6 | ●●○○○ | Small only if the product decisions are quick |
| 7 | ●●●○○ | Dependency upgrades are high-variance |
| 8 | ●○○○○ | Mostly running checks |

---

## 6. Risks

| Risk | Mitigation |
|---|---|
| `SEC-005` migration corrupts/empties admissions | Dry-run against a copy; count documents before/after; ship migration and filter in **separate** changes |
| Changing the gate-pass QR format strands printed codes | Compatibility window accepting old codes with a deprecation date |
| `trust proxy = true` (vs `1`) opens rate-limit bypass | Use `1`; `express-rate-limit` explicitly rejects `true` |
| Dependency upgrades break RN builds | One bump per commit, full suites after each, `npm ls` checked |
| Theme extraction regresses visuals | Extract only, never re-pick colours; screenshot comparison per screen |
| Removing a "dead" endpoint still used dynamically | Phase 6 triage requires a recorded decision per endpoint; nothing deleted speculatively |

---

## 7. Audit artifacts

Scratch analysis scripts created during Phase 1 (to be **deleted after review**, none are part of
the product): `backend/_audit_senderror.js`, `backend/_audit_routes.js`,
`backend/_audit_fecalls.js`, `backend/_audit_routes.json`, `backend/_audit_unused.txt`.

Generated data retained outside the repo: `$env:TEMP/opencode/screen_inventory2.csv`,
`table.md`, `unused_routes.txt`, `unused_strong.txt`.

---

## 8. What Phase 2 changed (preview → as executed)

The table below was the approval list; every file listed was touched, plus the additions in
§8.1.

| File | Change |
|---|---|
| `backend/src/utils.js` | `sendError` argument-order tolerance; `makeCode(length)` using `crypto` |
| `backend/src/routes/admission.js` | 8 argument fixes + `collegeId` + `collegeFilter` |
| `backend/src/routes/canteen.js` | 7 argument fixes + payment verification + balance check |
| `backend/src/routes/gatepass.js` | 8 argument fixes + role/tenant checks |
| `backend/src/routes/twilio.js` | `requireRole`, OTP crypto, rate limits |
| `backend/src/routes/ai.js`, `chat.js`, `library.js`, `skills.js` | *untouched* — their 29 `sendError(res, err)` sites are covered by the hardened helper in `utils.js` |
| `backend/src/routes/upload.js` | Scoped delete + MIME allowlist |
| `backend/src/routes/admin-users.js` | Password requirement |
| `backend/src/app.js` | `trust proxy`, OTP limiters, (later) CORS fail-fast |
| `frontend/src/providers/ToastContext.tsx` | 3 haptics call fixes |
| `frontend/src/navigation/router.ts` | `back()` fallback |
| `frontend/tests/null-payload.test.tsx` | 60 s timeout for the slow cold `require()` of the dashboard graph |
| `backend/tests/*` | New RBAC + tenant-isolation + validation tests |
| `package.json` (backend) | `proxy-addr` upgrade |

**No screen redesign, no colour changes, no dark mode, no feature removal.**

### 8.1 Files added in Phase 2 (beyond the preview)

| File | Purpose |
|---|---|
| `backend/src/razorpay.js` | Shared constant-time signature verification (SEC-019; used by fees + canteen) |
| `backend/src/wallet.js` | Idempotent `creditWallet` shared by the top-up verify route and the webhook (SEC-003) |
| `backend/scripts/backfill-admissions.js` | SEC-005 migration, dry-run by default — **not yet run against the live DB** |
| `frontend/src/hooks/useUnsavedChangesGuard.ts` | FUNC-006 guard (`dirty` + `…Signature` variants) |
| `frontend/src/ui.tsx` → `BackButton` | FUNC-005 shared back control for custom-header screens |

---

*Phase 1 reviewed and Phase 2 executed 2026-10-26. Phase 3 can start on approval; the one
outstanding Phase 2 action is running the admissions backfill script (dry run → review → `--apply`).*
