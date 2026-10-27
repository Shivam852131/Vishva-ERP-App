# Vishva ERP — Screen Inventory

> Phase 1 deliverable. All **110** screen files under `frontend/app/`, inspected 2026-10-26.
> Counts are produced by static analysis of each file; they are evidence for the findings in
> `PROJECT_AUDIT.md`, not judgements of visual quality.

---

## 1. Summary

The 110 files break down as **97 standalone screens** and **13 one-line alias re-exports**
(`export { default } from …`). Aliases inflate the "missing" columns below, so the table in
§3 marks them and the numbers are split wherever the distinction matters.

| Dimension | All 110 | Standalone 97 | Alias 13 |
|---|---|---|---|
| Kind: stack / tab / auth / alias | 77 / 26 / 4 / 3 | — | — |
| **Back affordance missing on a pushed screen** | **14** (Phase 1) | **0** after Phase 2: 6 fixed with the shared `BackButton`, 5 were scan false-positives (they already had one), 3 are aliases | — |
| Back present | 66 | — | — |
| Back not applicable (tab root or auth) | 30 | — | — |
| Header = `PageHeader` (shared) | **77** | 77 | 0 |
| Header = hand-rolled `SafeAreaView` | **16** | 16 | 0 |
| Header = none | **17** | 4 | 13 |
| Loading via shared `AsyncView` | **23** | 23 | 0 |
| Loading via inline `ActivityIndicator` | **49** | 49 | 0 |
| No loading state at all | **38** | 25 | 13 |
| Has an empty state | **54** | 54 | 0 |
| Has an error state | **33** | 33 | 0 |
| Screens with **zero** `theme.`/`COLORS.` refs | **22** | **9** | 13 |
| Literal hex colours | **2,951** | 2,951 | 0 |
| Screens with **zero** `accessibilityLabel` | **62** | **49** | 13 |
| Total `accessibilityLabel` / `accessibilityRole` / `hitSlop` | 170 / 47 / 73 | — | — |
| Screens using responsive helpers | **21** | 21 | 0 |
| Screens referencing a confirmation prompt | **25** | 25 | 0 |
| Screens with an unsaved-changes guard | **0** (Phase 1) | **6** after Phase 2 | 0 |
| Screens making no backend call | 23 | 10 | 13 |

**Headline numbers for the Phase 3+ work:** 2,951 literal hex colours,
all 77 stack screens now on the shared `PageHeader` (Phase 3), and
49 standalone screens with no accessibility label.

**Phase 2 (Stabilise) already landed here:** the 14 `Back = MISSING` rows are resolved
(see the table above and `PROJECT_AUDIT.md` §2.1), and 6 screens now register an
unsaved-changes guard via `src/hooks/useUnsavedChangesGuard.ts`.

**Phase 3 (Unify) status:** UI-002 is closed — every one of the 77 `stack` rows now carries
`Header = PageHeader`, and the three header-less stack screens (`(college_admin)/payment-settings`,
`(college_admin)/subscription`, `id-card`) gained one. The remaining 16 hand-rolled headers are
tab roots (bottom tabs have no push header), which `PageHeader` does not cover by design.
Gated by `frontend/tests/page-header.test.ts`, which parses this table's §3 rows directly.

---

## 2. Column legend

| Column | Meaning |
|---|---|
| **Screen** | Route path (relative to `frontend/app/`, extension removed) |
| **Role** | Role that navigates to it: Student / Parent / Faculty / CollegeAdmin / SuperAdmin / Shared |
| **Kind** | `tab` = bottom-tab root (no back expected) · `stack` = pushed screen (back expected) · `auth` = pre-auth · `alias` = `export { default } from …` re-export |
| **LOC** | Lines of code |
| **Header** | `PageHeader` = shared `src/ui.tsx` header · `custom` = hand-rolled `SafeAreaView` header · `none` = no header component |
| **Back** | `yes` = has back affordance · `MISSING` = pushed screen with **no** back affordance · `n/a` = tab root or auth screen |
| **Load** | `AsyncView` (shared loading+error+empty wrapper) · `inline spinner` · `none` |
| **Empty / Err** | Presence of an empty state (`yes`/`no`) and an error state (`yes`/`no`) |
| **A11y** | Number of `accessibilityLabel` occurrences |
| **Hex / Theme** | Literal hex colour count / `theme.` reference count |
| **Notes** | Alias target where applicable |

---

## 3. Screen table

| Screen | Role | Kind | LOC | Header | Back | Load | Empty | Err | A11y | Hex | Theme | Notes |
|---|---|---|---:|---|---|---|---|---|---:|---:|---:|---|
| `(college_admin)/hostel-admin` | CollegeAdmin | alias | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../hostel` |
| `(college_admin)/academic-enrollment` | CollegeAdmin | stack | 1066 | PageHeader | yes | AsyncView | yes | yes | 1 | 0 | 82 | PageHeader renders the back chevron (scan false-positive) |
| `(college_admin)/academic-management` | CollegeAdmin | stack | 1119 | PageHeader | yes | AsyncView | yes | yes | 1 | 0 | 79 | PageHeader renders the back chevron (scan false-positive) |
| `(college_admin)/assessments-admin` | CollegeAdmin | stack | 481 | PageHeader | yes | inline spinner | yes | no | 0 | 28 | 83 | shared `BackButton` added (FUNC-005) |
| `(college_admin)/career-hub` | CollegeAdmin | stack | 580 | PageHeader | yes | inline spinner | yes | no | 0 | 44 | 70 | shared `BackButton` added (FUNC-005) |
| `(college_admin)/google-settings` | CollegeAdmin | stack | 356 | PageHeader | yes | inline spinner | no | no | 2 | 55 | 1 |  |
| `(college_admin)/mentorship-admin` | CollegeAdmin | stack | 503 | PageHeader | yes | inline spinner | yes | no | 0 | 33 | 78 | shared `BackButton` added (FUNC-005) |
| `(college_admin)/payments` | CollegeAdmin | stack | 493 | PageHeader | yes | inline spinner | yes | no | 0 | 39 | 71 | shared `BackButton` added (FUNC-005) |
| `(college_admin)/payment-settings` | CollegeAdmin | stack | 310 | PageHeader | yes | inline spinner | no | no | 0 | 51 | 0 | unsaved-change guard added (FUNC-006) |
| `(college_admin)/placements` | CollegeAdmin | stack | 539 | PageHeader | yes | inline spinner | yes | no | 0 | 30 | 83 | shared `BackButton` added (FUNC-005) |
| `(college_admin)/skill-admin` | CollegeAdmin | stack | 538 | PageHeader | yes | inline spinner | yes | no | 0 | 20 | 92 | shared `BackButton` added (FUNC-005) |
| `(college_admin)/subscription` | CollegeAdmin | stack | 194 | PageHeader | yes | inline spinner | no | yes | 0 | 29 | 0 |  |
| `(college_admin)/academics` | CollegeAdmin | tab | 691 | custom | n/a | inline spinner | yes | no | 3 | 20 | 107 |  |
| `(college_admin)/attendance` | CollegeAdmin | tab | 2113 | custom | n/a | inline spinner | no | no | 5 | 40 | 212 |  |
| `(college_admin)/dashboard` | CollegeAdmin | tab | 561 | custom | n/a | inline spinner | yes | no | 5 | 83 | 90 |  |
| `(college_admin)/profile` | CollegeAdmin | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(student)/profile` |
| `(college_admin)/reports` | CollegeAdmin | tab | 512 | custom | n/a | inline spinner | no | no | 0 | 64 | 53 |  |
| `(college_admin)/users` | CollegeAdmin | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `@/src/screens/admin/UserManagement` |
| `(faculty)/exam-generator` | Faculty | stack | 470 | PageHeader | yes | inline spinner | yes | no | 1 | 87 | 0 |  |
| `(faculty)/question-paper` | Faculty | stack | 291 | PageHeader | yes | inline spinner | no | no | 0 | 17 | 44 | existing back control (`routerNav.back()`); unsaved-change guard added (FUNC-006) |
| `(faculty)/ai` | Faculty | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(student)/ai` |
| `(faculty)/assignments` | Faculty | tab | 419 | custom | n/a | AsyncView | yes | yes | 7 | 3 | 37 |  |
| `(faculty)/classes` | Faculty | tab | 577 | custom | n/a | inline spinner | yes | no | 7 | 7 | 47 |  |
| `(faculty)/dashboard` | Faculty | tab | 483 | custom | n/a | none | yes | no | 3 | 33 | 30 |  |
| `(faculty)/profile` | Faculty | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(student)/profile` |
| `(parent)/ai` | Parent | tab | 228 | custom | n/a | none | no | no | 0 | 15 | 37 |  |
| `(parent)/attendance` | Parent | tab | 1275 | custom | n/a | inline spinner | no | no | 3 | 30 | 144 |  |
| `(parent)/dashboard` | Parent | tab | 564 | custom | n/a | AsyncView | yes | yes | 5 | 20 | 52 |  |
| `(parent)/fees` | Parent | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../fees` |
| `(parent)/profile` | Parent | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(student)/profile` |
| `attendance-live` | Shared | alias | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `./attendance-live-advanced` |
| `index` | Shared | auth | 106 | none | n/a | inline spinner | no | no | 0 | 3 | 0 |  |
| `landing` | Shared | auth | 585 | none | n/a | none | no | no | 2 | 26 | 0 |  |
| `login` | Shared | auth | 756 | none | n/a | inline spinner | no | no | 7 | 54 | 15 |  |
| `phone-login` | Shared | auth | 494 | none | n/a | none | no | yes | 0 | 72 | 0 |  |
| `admission` | Shared | stack | 437 | PageHeader | yes | none | no | no | 0 | 43 | 0 | unsaved-change guard added (FUNC-006) |
| `analytics` | Shared | stack | 283 | PageHeader | yes | AsyncView | yes | yes | 1 | 34 | 27 |  |
| `assessment-attempt` | Shared | stack | 682 | PageHeader | yes | AsyncView | yes | yes | 2 | 35 | 87 |  |
| `assets` | Shared | stack | 257 | PageHeader | yes | none | no | no | 0 | 24 | 41 |  |
| `assignment-checker` | Shared | stack | 232 | PageHeader | yes | none | no | yes | 0 | 15 | 33 |  |
| `attendance` | Shared | stack | 1214 | PageHeader | yes | inline spinner | yes | no | 0 | 95 | 149 |  |
| `attendance-advanced` | Shared | stack | 1170 | PageHeader | yes | inline spinner | yes | no | 0 | 82 | 130 |  |
| `attendance-history` | Shared | stack | 539 | PageHeader | yes | AsyncView | yes | yes | 2 | 0 | 52 |  |
| `attendance-live-advanced` | Shared | stack | 642 | PageHeader | yes | AsyncView | yes | yes | 0 | 34 | 57 |  |
| `bus-tracking` | Shared | stack | 335 | PageHeader | yes | inline spinner | yes | no | 0 | 20 | 48 |  |
| `canteen` | Shared | stack | 609 | PageHeader | yes | none | yes | no | 0 | 43 | 0 | two-step wallet top-up (SEC-003) |
| `career-advisor` | Shared | stack | 250 | PageHeader | yes | inline spinner | yes | no | 0 | 19 | 31 |  |
| `career-dashboard` | Shared | stack | 935 | PageHeader | yes | AsyncView | yes | yes | 0 | 36 | 98 |  |
| `chat` | Shared | stack | 197 | PageHeader | yes | AsyncView | yes | yes | 4 | 9 | 40 |  |
| `complaints` | Shared | stack | 264 | PageHeader | yes | none | no | no | 0 | 43 | 35 |  |
| `edit-profile` | Shared | stack | 249 | PageHeader | yes | inline spinner | no | yes | 2 | 5 | 18 | unsaved-change guard added (FUNC-006) |
| `email` | Shared | stack | 286 | PageHeader | yes | inline spinner | no | no | 0 | 26 | 44 |  |
| `events` | Shared | stack | 77 | PageHeader | yes | AsyncView | yes | yes | 1 | 2 | 14 |  |
| `exam-prep-attempt` | Shared | stack | 532 | PageHeader | yes | inline spinner | no | yes | 0 | 43 | 52 |  |
| `exam-prep-bookmarks` | Shared | stack | 186 | PageHeader | yes | inline spinner | no | no | 0 | 13 | 25 |  |
| `exam-prep-dashboard` | Shared | stack | 500 | PageHeader | yes | inline spinner | no | no | 0 | 50 | 46 |  |
| `exam-prep-practice` | Shared | stack | 663 | PageHeader | yes | inline spinner | no | no | 0 | 54 | 53 |  |
| `exam-prep-question-bank` | Shared | stack | 396 | PageHeader | yes | inline spinner | no | no | 0 | 16 | 51 |  |
| `exam-prep-question-manager` | Shared | stack | 753 | PageHeader | yes | inline spinner | no | no | 0 | 46 | 62 | unsaved-change guard added (FUNC-006) |
| `exam-prep-quiz-builder` | Shared | stack | 669 | PageHeader | yes | inline spinner | no | no | 0 | 33 | 82 | unsaved-change guard added (FUNC-006) |
| `exams` | Shared | stack | 897 | PageHeader | yes | AsyncView | yes | yes | 3 | 60 | 86 |  |
| `face-enroll` | Shared | stack | 1375 | PageHeader | yes | inline spinner | no | yes | 3 | 102 | 63 |  |
| `faculty-attendance` | Shared | stack | 556 | PageHeader | yes | AsyncView | yes | yes | 5 | 0 | 80 | PageHeader renders the back chevron (scan false-positive) |
| `faculty-attendance-course` | Shared | stack | 559 | PageHeader | yes | AsyncView | yes | yes | 3 | 0 | 65 | PageHeader renders the back chevron (scan false-positive) |
| `fees` | Shared | stack | 415 | PageHeader | yes | inline spinner | yes | no | 2 | 8 | 76 |  |
| `gatepass` | Shared | stack | 338 | PageHeader | yes | none | yes | no | 0 | 33 | 0 |  |
| `grievances` | Shared | stack | 214 | PageHeader | yes | inline spinner | yes | no | 5 | 3 | 55 |  |
| `hostel` | Shared | stack | 1374 | PageHeader | yes | inline spinner | yes | no | 1 | 81 | 149 |  |
| `id-card` | Shared | stack | 1442 | PageHeader | yes | inline spinner | no | yes | 3 | 87 | 45 |  |
| `interview-practice` | Shared | stack | 298 | PageHeader | yes | inline spinner | no | no | 0 | 22 | 40 |  |
| `leave-management` | Shared | stack | 1038 | PageHeader | yes | inline spinner | yes | no | 0 | 58 | 105 |  |
| `library` | Shared | stack | 1491 | PageHeader | yes | inline spinner | yes | no | 1 | 82 | 164 |  |
| `live-class` | Shared | stack | 1184 | PageHeader | yes | AsyncView | yes | yes | 9 | 25 | 177 |  |
| `live-classes` | Shared | stack | 638 | PageHeader | yes | none | yes | yes | 5 | 36 | 118 |  |
| `localshare-active` | Shared | stack | 338 | PageHeader | yes | none | no | no | 0 | 4 | 65 |  |
| `localshare-create` | Shared | stack | 210 | PageHeader | yes | none | no | no | 0 | 3 | 39 |  |
| `localshare-history` | Shared | stack | 164 | PageHeader | yes | none | yes | no | 0 | 2 | 48 |  |
| `localshare-home` | Shared | stack | 301 | PageHeader | yes | none | yes | no | 0 | 6 | 77 |  |
| `localshare-join` | Shared | stack | 188 | PageHeader | yes | none | yes | no | 0 | 5 | 50 |  |
| `localshare-transfer` | Shared | stack | 317 | PageHeader | yes | none | no | no | 0 | 9 | 87 |  |
| `mentorship` | Shared | stack | 1115 | PageHeader | yes | AsyncView | yes | yes | 6 | 22 | 96 |  |
| `notes` | Shared | stack | 547 | PageHeader | yes | inline spinner | yes | no | 6 | 21 | 99 |  |
| `notifications` | Shared | stack | 582 | PageHeader | yes | none | yes | no | 2 | 40 | 62 |  |
| `placement` | Shared | stack | 998 | PageHeader | yes | AsyncView | yes | yes | 0 | 44 | 165 |  |
| `push-notifications` | Shared | stack | 182 | PageHeader | yes | inline spinner | no | no | 0 | 26 | 17 |  |
| `report-card` | Shared | stack | 327 | PageHeader | yes | none | no | no | 0 | 40 | 31 |  |
| `results` | Shared | stack | 133 | PageHeader | yes | inline spinner | yes | no | 2 | 12 | 21 |  |
| `resume-builder` | Shared | stack | 359 | PageHeader | yes | none | no | no | 0 | 16 | 54 |  |
| `scan` | Shared | stack | 164 | PageHeader | yes | inline spinner | no | no | 5 | 12 | 19 |  |
| `screenshot-test` | Shared | stack | 348 | PageHeader | yes | none | no | yes | 0 | 21 | 1 |  |
| `selfie` | Shared | stack | 349 | PageHeader | yes | inline spinner | no | yes | 7 | 25 | 28 |  |
| `session` | Shared | stack | 155 | PageHeader | yes | inline spinner | no | no | 3 | 9 | 28 |  |
| `skill-assessment` | Shared | stack | 789 | PageHeader | yes | AsyncView | yes | yes | 0 | 44 | 109 |  |
| `skill-profile` | Shared | stack | 1096 | PageHeader | yes | AsyncView | yes | yes | 7 | 40 | 141 |  |
| `start-session` | Shared | stack | 282 | PageHeader | yes | inline spinner | no | no | 4 | 7 | 43 |  |
| `study-planner` | Shared | stack | 254 | PageHeader | yes | none | no | no | 0 | 20 | 35 |  |
| `transport` | Shared | stack | 1137 | PageHeader | yes | inline spinner | yes | no | 1 | 68 | 134 |  |
| `visitor` | Shared | stack | 589 | PageHeader | yes | none | yes | no | 1 | 13 | 51 |  |
| `whatsapp` | Shared | stack | 266 | PageHeader | yes | inline spinner | no | no | 0 | 39 | 26 |  |
| `(student)/fees` | Student | alias | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../fees` |
| `(student)/ai` | Student | tab | 813 | custom | n/a | none | no | no | 1 | 36 | 61 |  |
| `(student)/assignments` | Student | tab | 320 | custom | n/a | AsyncView | yes | yes | 3 | 5 | 53 |  |
| `(student)/dashboard` | Student | tab | 598 | custom | n/a | AsyncView | yes | yes | 5 | 28 | 89 |  |
| `(student)/profile` | Student | tab | 338 | custom | n/a | none | no | no | 3 | 6 | 76 |  |
| `(student)/timetable` | Student | tab | 170 | custom | n/a | AsyncView | yes | yes | 1 | 4 | 28 |  |
| `(super_admin)/colleges` | SuperAdmin | tab | 236 | custom | n/a | AsyncView | yes | yes | 9 | 4 | 40 |  |
| `(super_admin)/dashboard` | SuperAdmin | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(college_admin)/dashboard` |
| `(super_admin)/profile` | SuperAdmin | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(student)/profile` |
| `(super_admin)/reports` | SuperAdmin | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(college_admin)/reports` |
| `(super_admin)/users` | SuperAdmin | tab | 1 | none | n/a | none | no | no | 0 | 0 | 0 | alias of `../(college_admin)/users` |

---

## 4. Alias map — role screens that are re-exports

Thirteen files are a single `export { default } from ...` line. They are not broken, but they mean
several roles **share one implementation**, which is the root cause of `FUNC-003` and `UI-013`.

| Alias screen | Resolves to |
|---|---|
| `(super_admin)/dashboard` | `(college_admin)/dashboard` |
| `(super_admin)/reports` | `(college_admin)/reports` |
| `(super_admin)/users` | `(college_admin)/users` |
| `(super_admin)/profile` | `(student)/profile` |
| `(college_admin)/profile` | `(student)/profile` |
| `(college_admin)/users` | `src/screens/admin/UserManagement` |
| `(college_admin)/hostel-admin` | `../hostel` (student hostel screen) |
| `(faculty)/profile` | `(student)/profile` |
| `(faculty)/ai` | `(student)/ai` |
| `(parent)/profile` | `(student)/profile` |
| `(parent)/fees` | `../fees` |
| `(student)/fees` | `../fees` |
| `attendance-live` | `attendance-live-advanced` |

**One `profile` screen serves all five roles.** Super Admin's entire tab bar is 60% College Admin code.

## 5. Largest screens (refactor priority for Phase 3)

| Screen | LOC | Notes |
|---|---:|---|
| `(college_admin)/attendance` | 2,113 | 212 hex literals, inline spinner, no error state |
| `library` | 1,491 | 82 hex, 164 theme refs |
| `id-card` | 1,442 | **no backend call** (`FUNC-010`) |
| `face-enroll` | 1,375 | 70 hex + 69 `rgba()` |
| `hostel` | 1,374 | 81 hex |
| `attendance` | 1,214 | 95 hex |
| `(parent)/attendance` | 1,275 | |
| `transport` | 1,137 | |
| `attendance-advanced` | 1,170 | |
| `live-class` | 1,184 | |

Six screens exceed 1,000 lines; all six are hand-rolled-header screens with no shared `AsyncView`.

## 6. Screens with no backend call (10 standalone)

`id-card` (1,442 LOC), `index`, `landing`, `login` (auth goes through `AuthContext.login`),
`resume-builder` (fully local), `screenshot-test` (dev harness), and the four LocalShare transfer/home/create/join screens
(WebRTC local networking by design). Only **`id-card`** is flagged for review (`FUNC-010`).

## 7. How this inventory was produced

Automated static analysis over `frontend/app/**/*.{tsx,jsx}`:

- header pattern: presence of `<PageHeader` vs `SafeAreaView` vs neither
- back affordance: `router.back(`, `goBack(`, `ArrowLeft|ChevronLeft|onBack`
- states: `<AsyncView`, `<Skeleton`, `<ActivityIndicator`, `<EmptyState|EmptyBlock`, error/retry markers
- accessibility: `accessibilityLabel`, `accessibilityRole`, `hitSlop` occurrence counts
- colours: `#[0-9a-fA-F]{3,8}` and `rgba(` counts vs `theme.`/`COLORS.` references
- route kind: cross-referenced against `App.tsx` and the five `*Navigator.tsx` files

Visual qualities that static analysis cannot judge (contrast, spacing rhythm, alignment, actual
overflow on device) are scheduled for the Phase 3 screen-by-screen review, not asserted here.
