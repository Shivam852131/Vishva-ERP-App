# Vishva ERP

A multi-college ERP: React Native (0.81) mobile app, Express + MongoDB
backend. Fees, attendance (QR + GPS + face), academics, library, hostel,
placements, chat, live classes, canteen wallet, and **per-college Razorpay
payment collection**.

> **Phases 1–10 are complete and committed.** The roadmap is closed except
> for the human items in [Pending human actions](#pending-human-actions).

---

## Layout

| Path | What |
|---|---|
| `backend/` | Express API, MongoDB (driver, not Mongoose), Jest suites |
| `frontend/` | React Native app (bare RN CLI, Hermes, new architecture) |
| `docs/` | The audit trail and the operating manuals (see [Docs](#docs)) |
| `scripts/` | Repo tooling: endpoint triage, screen inventory, a11y codemods |

## Quick start

**Backend** (Node 20+):
```bash
cd backend
npm ci
cp .env.test.example .env.test     # or set MONGODB_URI yourself
npm run test:unit                  # 33 suites / 300 tests
npm run dev                        # http://localhost:8000
```

**Frontend** (Node 20+, JDK 17, Android SDK):
```bash
cd frontend
npm ci --legacy-peer-deps          # the Jitsi SDK peer tree needs it
npx jest --ci                      # 36 suites / 704 tests
npm start                          # Metro
cd android && ./gradlew assembleDebug
```

**Release APK** (uses the repo's own script — it sets the JDK/SDK, maps the
`Z:` drive the React Native Gradle plugin needs on Windows, and verifies the
artefact):
```bash
cd frontend
scripts\build.bat apk              # clean + assembleProductionRelease
scripts\build.bat apk --no-clean   # incremental
scripts\build.bat aab               # Play Store bundle
```
The APK lands in `frontend\app-release.apk`.

## Environment variables (names only — never commit values)

| Variable | Where | Purpose |
|---|---|---|
| `MONGODB_URI`, `MONGODB_DB` | backend | database; **required in production** |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | backend | token signing (7d) |
| `CORS_ORIGINS` | backend | comma-separated exact origins; **required in production** (the server refuses to start empty) |
| `TRUST_PROXY_HOPS` | backend | proxy hops for `req.ip`, clamped to `[0,3]` |
| `MASTER_ENCRYPTION_KEY` | backend | encrypts each college's Razorpay secret at rest |
| `PLATFORM_RAZORPAY_KEY_ID` / `_SECRET` | backend | **Vishva ERP subscription payments only** |
| `PLATFORM_RAZORPAY_WEBHOOK_SECRET` | backend | signs webhook events with no college note |
| `TWILIO_ACCOUNT_SID` / `_AUTH_TOKEN` / `_WHATSAPP_FROM` | backend | OTP delivery |
| `CLOUDINARY_*`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID`/`_SECRET`, `GOOGLE_SERVICE_ACCOUNT_KEY` | backend | third-party services |
| `APP_BACKEND_URL`, `APP_RAZORPAY_KEY_ID` | frontend | build-time only (`react-native-dotenv`) |

**College Razorpay credentials are NOT env vars** — each college stores its
own key id + secret in MongoDB (`payment_configs`), encrypted with
`MASTER_ENCRYPTION_KEY`, managed by that college's admin. See
[`docs/PAYMENT_MANAGEMENT.md`](docs/PAYMENT_MANAGEMENT.md).

## Release signing (Android)

A release build is signed with the project upload key. The CI workflow
**fails on purpose** rather than falling back to the public debug key:

| GitHub secret | Contents |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the `release.keystore`, base64, one line |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | key alias |
| `ANDROID_KEY_PASSWORD` | key password |

Locally: `frontend\android\keystore.properties` + `frontend\android\app\release.keystore`
(both git-ignored).

## Docs

| Document | What it is |
|---|---|
| [`docs/IMPLEMENTATION_ROADMAP.md`](docs/IMPLEMENTATION_ROADMAP.md) | every phase, what landed, verification numbers |
| [`docs/SECURITY_HARDENING.md`](docs/SECURITY_HARDENING.md) | the Phase 10 hardening record + **operator actions** |
| [`docs/PAYMENT_MANAGEMENT.md`](docs/PAYMENT_MANAGEMENT.md) | the payment architecture, money flows, operator runbook |
| [`docs/MIGRATION_RUNBOOK.md`](docs/MIGRATION_RUNBOOK.md) | tenant-data backfill procedure |
| [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md) · [`docs/PROJECT_AUDIT.md`](docs/PROJECT_AUDIT.md) | the original audits and their remediation status |
| [`docs/TECH_STACK.md`](docs/TECH_STACK.md) · [`docs/ENDPOINT_TRIAGE.md`](docs/ENDPOINT_TRIAGE.md) · [`docs/SCREEN_INVENTORY.md`](docs/SCREEN_INVENTORY.md) | stack, every endpoint's caller, every screen |

## Verification

```bash
cd backend  && npx jest --silent        # 33 suites, 300 tests
cd frontend && npx jest --ci --silent   # 36 suites, 704 tests
cd frontend && npx tsc --noEmit         # 0 errors
cd frontend && npm run lint             # 0 errors, warnings <= the pinned budget
```

Gates worth knowing about (they fail the build when the invariant breaks):
`backend/tests/role-matrix.test.js` (every route has a recorded role policy),
`backend/tests/security-hardening*.test.js` (the Phase 10 findings),
`frontend/tests/client-security.test.ts` (the client invariants),
`frontend/tests/lint-budget.test.ts` (the warning ceiling), plus the a11y,
theme, responsive, inventory and endpoint-triage gates.

## Pending human actions

Things that need an account, a device or a live database — everything else
is done:

1. **Rotate the MongoDB Atlas credential.** It was committed to git before
   Phase 10 (`backend/prisma/seed-atlas.js`). Rotate it in Atlas, purge the
   history (`git filter-repo --path backend/prisma/seed-atlas.js --invert-paths`),
   rotate again. → `docs/SECURITY_HARDENING.md` §4
2. **Add the four Android release secrets** to GitHub (table above), then run
   *Android Release Build* from the Actions tab before tagging `v*`.
3. **Rename the production database** away from `test` and set `MONGODB_DB`.
4. **Set `TRUST_PROXY_HOPS`** to the real number of proxies (1 behind Render).
5. **Configure the Apple team** (`DEVELOPMENT_TEAM`, `Apple Distribution`
   identity, entitlements incl. `aps-environment`) before an iOS release.
6. **Manual device pass** — Android + iOS, light theme, small phone + tablet,
   keychain login/logout, `pod install`, Jitsi 13 peer evaluation.
7. **Run the admissions backfill** against the live DB:
   `node backend/scripts/backfill-admissions.js` (dry run → review → `--apply`).
