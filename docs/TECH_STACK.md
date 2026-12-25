# Vishva ERP — Technical Stack

> Phase 1 deliverable. Generated from repository inspection on 2026-10-26.
> No secret values are recorded in this document — only environment variable **names**.

---

## 1. Repository layout

```
vishva erp app/
├── frontend/          React Native Android/iOS client (Yarn)
├── backend/           Express + MongoDB API (npm)
├── scripts/           Internal notes (video scripts)
├── .github/workflows/ CI: backend-ci, android-ci, android-release
└── VishvaERP-Android-Marketing-Assets/   Marketing material (not runtime code)
```

| Metric | Value |
|---|---|
| Frontend source files (`app/` + `src/`) | 172 |
| Frontend lines of code | 65,180 |
| Backend lines of code (`src/`) | 21,463 |
| Screen files | 110 |
| Registered client routes | 90 root-stack routes + 25 tab routes across 5 navigators |
| Registered backend endpoints | 365 |

---

## 2. Frontend

| Aspect | Technology | Version / notes |
|---|---|---|
| Framework | React Native | **0.81.5** (React Native CLI, **not** Expo runtime) |
| UI library | React | 19.1.0 |
| Language | TypeScript | 5.9.3 (`strict` config in `frontend/tsconfig.json`) |
| Routing | React Navigation 7 | `@react-navigation/native` 7.3.6, `native-stack` 7.17.8, `bottom-tabs` 7.18.6 |
| Route style | Custom expo-like paths | `frontend/app/` folder holds screens; `src/navigation/router.ts` is a shim exposing `push/replace/back/useRouter/useLocalSearchParams` |
| State management | React context + hooks | `src/providers/AuthContext.tsx`, `src/providers/ToastContext.tsx`; no Redux/Zustand/MobX |
| Server state | Custom fetch hook | `src/hooks/useFetch.ts` (`useFetch`, `useMutate`) |
| Styling | `StyleSheet` + inline styles | Design tokens in `src/theme.ts`; shared primitives in `src/ui.tsx` (23 components) |
| Icons | `lucide-react-native` 1.23.0 + custom `src/components/Ionicons.tsx` wrapper | Two icon systems in use |
| Animation | `react-native-reanimated` 4.1.1, `@gorhom/bottom-sheet` 5.2.14 | |
| Realtime | `socket.io-client` 4.8.x | `src/realtime/socket.ts` |
| Auth token storage | `react-native-keychain` — Keychain/Keystore entry `vishva-erp-secure:auth_token` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); `@react-native-async-storage/async-storage` keeps `campus_erp_user` plus the pre-7.3 legacy `campus_erp_token` that `getToken()` still dual-reads and migrates (SEC-016, Phase 7.3) |
| Video / live classes | `@jitsi/react-native-sdk` 12.1.5, `react-native-webrtc` 124.0.7 | SDK stubbed in Jest; metro fallback when SDK absent |
| Push notifications | `@react-native-firebase/messaging` 21.14.0 | |
| Payments | Razorpay (`src/razorpay.ts`) | key id from `frontend/.env` (`APP_RAZORPAY_KEY_ID`, public by design) — the **real** per-college key id arrives with every order from the backend, never from the bundle |
| Analytics | `@amplitude/analytics-react-native` 1.4.13 | |
| File handling | `react-native-document-picker`, `react-native-image-picker`, `react-native-fs` | |
| Build | Metro (`metro.config.js`), Gradle, EAS config present (`eas.json`) | Release artifacts built via `frontend/scripts/build-*.bat` |
| Test runner | Jest 29 + `@testing-library/react-native` 12.9 | 22 test files |
| Lint / format | ESLint 9 (flat config) + Prettier | `eslint.config.js` |
| Package manager | Yarn 1.22.22 (`packageManager` field) | note: `package-lock.json` also present in `frontend/` |

### 2.1 Screen architecture

`App.tsx` builds one native stack with `headerShown: false` for every route and lazily imports each screen (`React.lazy`), so **only the active role's navigator code is loaded**. Five role navigators:

| Navigator | Tabs | Screens |
|---|---|---|
| `StudentNavigator` | 5 | dashboard, timetable, assignments, ai, profile |
| `ParentNavigator` | 4 | dashboard, attendance, fees, profile |
| `FacultyNavigator` | 5 | dashboard, classes, assignments, ai, profile |
| `CollegeAdminNavigator` | 6 | dashboard, users, attendance, academics, reports, profile |
| `SuperAdminNavigator` | 5 | dashboard, colleges, users, reports, profile |

### 2.2 Navigation helpers

- `src/navigation/router.ts` — `router.push/replace/back`, `useRouter()`, `useLocalSearchParams()`.
- **`router.back()` falls back when there is no history:** current group's dashboard → the signed-in
  user's role dashboard → `/login` (was a silent no-op; `FUNC-004` fixed in Phase 2).
- `src/hooks/useUnsavedChangesGuard.ts` — `useUnsavedChangesGuard(dirty)` and
  `useUnsavedChangesGuardSignature(signature, ready)` prompt before removing a screen with unsaved
  edits (`FUNC-006`). Reads `NavigationContext` directly so screens rendered outside a navigator
  (unit tests) get a no-op instead of a crash.
- `src/navigation/navigation-ref.ts` — global ref used by the shim.
- `src/navigation/tabOptions.ts` — shared bottom-tab styling (`getResponsiveTabOptions`).

### 2.3 Design tokens

`src/theme.ts` exports `theme` (colors, spacing, radius, font, shadow, gradients) and `COLORS = theme.colors`.
Indigo `#4F46E5` is the current brand colour — **decision: keep it** (Phase 2 will not migrate to `#2563EB`).
A nested `theme.colors.dark` token block exists but is referenced by only **1** file (see `UI-008`).

---

## 3. Backend

| Aspect | Technology | Version / notes |
|---|---|---|
| Runtime | Node.js | engines `>=18`; audited under Node 24.16.0 |
| Web framework | Express | 4.22.2 |
| Error flow | `express-async-errors` 3.1.1 | unhandled rejections reach the terminal error middleware in `src/app.js` |
| Database | **MongoDB** via native `mongodb` driver 6.x | `src/db.js` (`getDB`, `oid`) — **Prisma is not used**; `backend/prisma/` contains seed scripts only |
| Schema/migrations | None | schemaless collections; no migration tooling |
| Auth | JWT (`jsonwebtoken` 9) + `bcrypt` 5 | `src/auth.js`: `authMiddleware`, `requireRole`, `requireCollegeAccess`, `collegeFilter`, `collegeIdOrThrow` |
| Session | Stateless Bearer token | `JWT_EXPIRES_IN` (default `2h`, Render sets `7d`) |
| Validation | `zod` 3.24.1 | available; usage is partial |
| Realtime | `socket.io` 4.8.x | `src/socket.js`, room helpers in `src/utils.js` (`emitToCollege`, `roomForUser`) |
| Logging | `pino` 9 + `pino-http` 10 | structured JSON; `/health` excluded from request logs |
| Security middleware | `helmet` 8, `cors`, `express-rate-limit` 7 | `trust proxy` is a **clamped** hop count (Phase 10.3: `[0, 3]`, so `req.ip` cannot be forged into bypassing the IP limiters); the Razorpay webhook is mounted **before** the global API limiter (machine traffic, not human traffic) |
| File storage | Cloudinary (`src/cloudinary.js`) | base64 upload API in `src/routes/upload.js` |
| Payments | Razorpay (per-college accounts + one platform account) | `src/routes/payment-config.js` (college keys, AES-256-GCM at rest), `src/routes/admin-payments.js` (Super Admin gateway management), `src/routes/webhooks.js` (HMAC-SHA256, constant-time, per-college secret, exactly-once), `src/routes/fees.js` (orders, verify, refunds, settlement, receipt PDF), `src/routes/college-payments.js`, `src/paymentIdempotency.js`, `src/encryption.js` — full reference: `docs/PAYMENT_MANAGEMENT.md` |
| SMS / WhatsApp | Twilio | `src/routes/twilio.js` |
| Email / calendar / sheets | Google OAuth + service account | `src/services/googleAuth.js`, `googleMeet.js`, `googleSheets.js` |
| AI / ML | `src/ml/llmService.js` (Gemini / Groq / OpenAI / Ollama), face recognition (`@vladmandic/face-api` + TensorFlow, optional deps) | every provider call has an `AbortSignal` deadline (Phase 10.3) |
| Video | Jitsi (`src/services/jitsi.js`) + Google Meet | |
| PDF / Excel | `pdfkit`, `pdf-parse`, `exceljs` | |
| Rate limiting | login 10/15min, register 20/15min, google 30/15min, global API 300/min, AI 60/min, WhatsApp 30/min, localshare 10/hr | |
| Test runner | Jest 30 + supertest 7 | 12 suites, real MongoDB (`tests/globalSetup.js`) |

### 3.1 Route mounting (`src/app.js`)

`webhooks` are mounted **before** `authMiddleware` (correct — Razorpay cannot authenticate); everything else under `/api` is behind `authMiddleware`.

| Mount | Router |
|---|---|
| `/api` | auth, dashboard, academics, academic-structure, attendance, attendance-analytics, fees, notifications, campus, colleges, payment-config, college-payments, upload, localshare, reports, google, twilio |
| `/api/chat` | chat |
| `/api/library` | library |
| `/api/admin/users` | admin-users |
| `/api/ai` | ai (+ `aiLimiter`) |
| `/api/live-classes`, `/api/placement`, `/api/assessments`, `/api/mentorship`, `/api/skills`, `/api/career`, `/api/exam-prep`, `/api/gatepass`, `/api/canteen`, `/api/admission` | feature routers |

---

## 4. Data model (collections observed)

`users`, `colleges`, `courses`, `classrooms`, `schedules`, `attendance_sessions` / attendance records,
`assignments`, `submissions`, `notes`, `exams`, `exam_results`, `question bank`, `generated exams`,
`fees`, `payments`, `receipts`, `notifications`, `announcements`, `chat_messages`,
`gate_passes`, `canteen_items`, `canteen_orders`, `wallet_transactions`,
`admission_applications`, `hostels`, `library` collections, `placement` collections,
`mentorship` collections, `skills` collections, `localshare_*` collections,
`transport` routes, `grievances`, `assets`, `visitor` records.

Multi-tenancy is by `collegeId` on most documents, enforced ad-hoc via `collegeFilter(req)`.
**`admission_applications` and `canteen`/`wallet` documents carry no `collegeId`** — see `SEC-003`, `SEC-001`.

---

## 5. Hosting, CI and external integrations

| Layer | Detail |
|---|---|
| Backend hosting | Render free web service (`backend/render.yaml`), `healthCheckPath: /health`, `autoDeploy: false` |
| Frontend distribution | Prebuilt `app-release.aab` / `app-release.apk` in repo root of `frontend/`; GitHub Actions `android-release.yml` |
| CI | `backend-ci.yml`, `android-ci.yml`, `android-release.yml` |
| External APIs | Razorpay, Cloudinary, Twilio, Firebase (FCM), Google (OAuth, Meet, Calendar, Sheets), Gemini/Groq/OpenAI/Ollama, Jitsi, Amplitude |
| Env config | `backend/.env.example`, `backend/.env.test.example`, `frontend/.env` (2 keys) — `.env` is gitignored; only `.env.example` is tracked |

### 5.1 Environment variables (names only)

`MONGODB_URI`, `MONGODB_DB`, `PORT`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGINS`,
`MASTER_ENCRYPTION_KEY`, `PLATFORM_RAZORPAY_KEY_ID/SECRET`,
`PLATFORM_RAZORPAY_WEBHOOK_SECRET`, `LOG_LEVEL`, `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET`,
`OLLAMA_BASE_URL/MODEL/TIMEOUT`, `GROQ_API_KEY/MODEL`, `GEMINI_API_KEY/MODEL`,
`OPENAI_API_KEY/MODEL`, `GOOGLE_CLIENT_ID/SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_APP_REDIRECT_URI`,
`GOOGLE_SERVICE_ACCOUNT_EMAIL/KEY`, `GOOGLE_CALENDAR_ID`, `GOOGLE_SHEET_SYNC_INTERVAL_MS`,
`TWILIO_ACCOUNT_SID/AUTH_TOKEN/WHATSAPP_FROM`, `APP_BACKEND_URL`, `APP_RAZORPAY_KEY_ID`.

> **Dead env names:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`
> are still declared in `backend/.env.example` and `backend/render.yaml`, but **no code reads
> them** (verified by grep — the only readers are the `PLATFORM_`-prefixed names). They are
> leftovers from the pre-Phase-9 single-account model; they can be removed from the Render
> dashboard. College Razorpay credentials live in the encrypted `payment_configs` collection,
> not in env vars — see `docs/PAYMENT_MANAGEMENT.md` §2 and §8.

> `CORS_ORIGINS` (comma-separated exact browser origins) is **required in production**: since
> SEC-014 / Phase 7.2 the backend refuses to start with `NODE_ENV=production` and an empty
> value (`assertProductionCorsConfigured` in `src/app.js`, also called before the cluster
> fork in `server.js`). In `render.yaml` it stays `sync: false` — dashboard-managed — so
> confirm it is set before the next deploy. Dev/test only warn and stay permissive.

---

## 6. Verification baseline

### 6.1 Phase 1 baseline (executed 2026-10-26, read-only)

| Check | Result |
|---|---|
| `backend: npx jest` | ✅ **12/12 suites, 123/123 tests passed** (81.7 s) |
| `frontend: npx jest --ci` | ⚠️ **20/21 suites, 304/309 tests** (75 s) — 5 failures in `tests/all-screens.test.tsx` (`FUNC-007`) |
| `frontend: npx tsc --noEmit` | ⚠️ **3 errors** in `src/providers/ToastContext.tsx` (`FUNC-008`) |
| `frontend: npx eslint .` | ⚠️ **7 errors, 3,686 warnings** (`UI-010`) |
| `backend: npm audit --omit=dev` | ⚠️ 13 vulnerabilities: 1 critical, 8 high, 4 moderate (`SEC-012`) |
| `frontend: npm audit --omit=dev` | ⚠️ 31 vulnerabilities: 1 critical, 16 high, 14 moderate (`SEC-012`) |

These are **pre-existing** baseline values. They are recorded, not fixed, in Phase 1.

### 6.2 Phase 2 snapshot (Stabilise — executed 2026-10-26)

| Check | Result | Change vs. baseline |
|---|---|---|
| `backend: npx jest --silent` | ✅ **12/12 suites, 123/123 tests passed** | unchanged (one test rewritten for the approved `SEC-009` behaviour change) |
| `frontend: npx jest --ci --silent` | ✅ **22/22 suites, 320/320 tests passed** | +1 suite, +11 tests, **0 failures** (`FUNC-007`) |
| `frontend: npx tsc --noEmit` | ✅ **0 errors** | −3 errors (`FUNC-008`) |
| `frontend: npx eslint .` | ⚠️ **7 errors, 3,689 warnings** | errors unchanged (all pre-existing, `UI-010`); +3 warnings from new code |
| `backend: npm audit --omit=dev` | ⚠️ **3 vulnerabilities: 0 critical, 1 high, 2 moderate** | −10, **critical eliminated** (`proxy-addr` 2.0.8 + non-breaking `npm audit fix`). Remaining: `zod` 3→4 and `exceljs`/`uuid`, both breaking upgrades |
| `frontend: npm audit --omit=dev` | ⚠️ 31 vulnerabilities: 1 critical, 16 high, 14 moderate | unchanged — `npm audit fix` aborts on a `@jitsi/react-native-sdk` peer conflict (`async-storage` 1.23.1 vs 2.2.0); the critical (`shell-quote`) is CLI/dev tooling only (`SEC-015b`) |

Notes from this run:

- The frontend suite gained a test file since Phase 1 (`tests/jitsi-sdk-resolution.test.ts`
  aside, `null-payload` and the others are now all green); `testTimeout` for the
  `null-payload` suite was raised to 60 s because a cold `require()` of the admin dashboard
  module graph costs 7–10 s on this machine (profiled: `require` 7.5–9.9 s, render ~0.6 s).
- Backend jest output is flooded by `pino` request logs — use `npx jest --silent` and grep
  for `Tests:`.

---

## 7. Notable compatibility observations

- `npm ls` **used to** report `react-native@0.81.5 invalid: "~0.79.0" from @jitsi/react-native-sdk` — the Jitsi SDK declares an older React Native peer range than the version in use. Its second stale peer (`@react-native-async-storage/async-storage@1.23.1`, vs the 2.2.0 that RN 0.81 requires) used to fail `npm install`/`npm audit fix` resolution outright; `frontend/.npmrc` records `legacy-peer-deps=true` with that rationale (SEC-015/ARCH-003, Phase 7.1). **Phase 7.9 state:** plain `npm ls` (default depth — the roadmap's check) exits **0**; `npm ls --all` still lists `invalid:` rows and *every* one comes from `@jitsi/react-native-sdk@12.1.5`'s declared peers (react-native `~0.79.0` vs 0.81.5, react `19.0.0` vs 19.1.0, async-storage `1.23.1` vs 2.2.0, react-native-screens `4.11.1` vs 4.16.0, plus react-redux's `^16.8.3 || ^17 || ^18` react range and `@react-navigation/{material-top-tabs,stack}` wanting `@react-navigation/native ^6`). Closing them requires **Jitsi 13** (native major — deferred to the Phase 8 device pass) or downgrading RN (forbidden), so the mismatch is accepted and documented rather than force-fixed (ARCH-003, Phase 7.9); `frontend/tests/arch-findings.test.ts` pins the `.npmrc` install path.
- `frontend/package.json` **used to** carry Yarn-style `resolutions` (uuid, `@eslint/plugin-kit`, postcss) — npm silently ignores `resolutions`, so those pins never applied under the npm lockfile actually in use. Phase 7.1 converted them to npm-native **`overrides`** (and added four verified pins: `@grpc/grpc-js`, `@xmldom/xmldom`, `decode-uri-component`, `html-parse-stringify2`); `backend/package.json` gained a `uuid` override for exceljs.
- `frontend/` **used to** carry both `package-lock.json` and a `packageManager: yarn` declaration — two lockfiles for one project (ARCH-002). Phase 7.9 removed the declaration: the repo now has exactly one `package-lock.json` per package (`backend/`, `frontend/`) and no `yarn.lock`/`pnpm-lock.yaml` anywhere (gated by `frontend/tests/arch-findings.test.ts`).
- `app.json` **used to** declare a full `expo` block (icon/splash/plugins, expo-camera/expo-image-picker config) although the runtime is React Native CLI; Phase 7.9 dropped it (ARCH-004) — nothing consumed it (no `expo` dependency exists and the only reader, `index.js`, imports the top-level `name` for `AppRegistry.registerComponent`), and the real iOS/Android permissions live in `ios/*/Info.plist` and `AndroidManifest.xml`. The block affected splash/icon tooling only while it existed.
- Screens live in `frontend/app/` but there is **no Expo Router**; the folder is a naming convention wired up manually in `App.tsx`.
