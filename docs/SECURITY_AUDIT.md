# Vishva ERP — Security & Data-Protection Audit

> Phase 1 deliverable. Static review performed 2026-10-26.
> **Scope:** read-only analysis of `backend/src/**` and `frontend/src/**`. No destructive or
> production security testing was performed. No secret values appear in this document.
> **Out of scope for this phase:** implementing fixes (Phase 7), dependency upgrades (Phase 7).
> **Phase 2 (Stabilise)** has since remediated the P0/P1 findings — see **§2.1** below.

---

## 1. Method

| Technique | Detail |
|---|---|
| Guard matrix | Every route file in `backend/src/routes/` counted for `requireRole`, `requireCollegeAccess`, `collegeFilter`, `collegeIdOrThrow` |
| Endpoint inventory | All 365 registered Express routes enumerated from the live `createApp()` router stack (`app._router`), not from source pattern-matching |
| Frontend↔backend cross-check | 129 static + 74 template-literal API calls from the client matched against the 365 routes |
| Targeted code review | `auth.js`, `app.js`, `admin-users.js`, `admission.js`, `canteen.js`, `gatepass.js`, `upload.js`, `twilio.js`, `chat.js`, `reports.js`, `webhooks.js`, `fees.js`, `utils.js` |
| Reproduction | Isolated Express harness proving `sendError` argument-order behaviour (`FUNC-001`) |
| Dependency scan | `npm audit --omit=dev` for both packages, results attributed to their dependency trees |
| Secret exposure | `.gitignore`, `git ls-files` for tracked `.env`, environment-variable **names** only |

---

## 2. Findings summary

| ID | Severity | Title | Area |
|---|---|---|---|
| **SEC-001** | **P0** | Any authenticated user can send WhatsApp messages to arbitrary numbers | `twilio.js` |
| **SEC-002** | **P0** | Any authenticated user can broadcast to the whole college | `twilio.js` |
| **SEC-003** | **P0** | Canteen wallet top-up credits balance with no payment verification | `canteen.js` |
| **SEC-004** | **P0** | Gate-pass approve/verify has no role check and no tenant filter | `gatepass.js` |
| **SEC-005** | **P0** | Admission admin endpoints are not tenant-scoped (cross-tenant R/W) | `admission.js` |
| **SEC-006** | **P1** | Canteen order uses a client-supplied amount and never checks balance | `canteen.js` |
| **SEC-007** | **P1** | Unauthenticated OTP endpoint has no dedicated rate limit | `twilio.js`, `app.js` |
| **SEC-008** | **P1** | OTP and application codes use `Math.random()`; 6-digit space regardless of requested length | `utils.js`, `twilio.js` |
| **SEC-009** | **P1** | `/auth/verify-otp` auto-provisions users into an arbitrary default college | `twilio.js` |
| **SEC-010** | **P1** | Cloudinary delete has no ownership or tenant check (IDOR) | `upload.js` |
| **SEC-011** | **P1** | Default weak passwords (`password123`, `parent123`) when none supplied | `admin-users.js` |
| **SEC-012** | **P1** | Rate limiting is mis-keyed behind a proxy: `trust proxy` is never configured | `app.js` |
| **SEC-013** | **P2** | 10 of 31 route files declare no `requireRole` at all (closed in Phase 7.10: all 92 routes of the ten files carry an explicit policy in the `backend/tests/role-matrix.test.js` gate — the only new guard is admin-only `POST /announcements`; inline checks in exam-prep/mentorship/twilio/admission/gatepass documented as `inline:` policies) | route layer |
| **SEC-014** | **P2** | `CORS_ORIGINS` unset ⇒ CORS allows every origin with credentials (closed in Phase 7.2: production refuses to start when empty) | `app.js` |
| **SEC-015** | **P2** | 13 dependency vulnerabilities in production trees (1 critical, 8 high) (closed in Phase 7.1: backend **0**, frontend **8** — 0 critical, residuals documented in §2.1/SEC-015) | both packages |
| **SEC-016** | **P2** | Auth token stored unencrypted in AsyncStorage (closed in Phase 7.3: Keychain/Keystore via `react-native-keychain`, dual-read migration) | `frontend/src/api.ts` |
| **SEC-017** | **P2** | No refresh/revocation path for JWTs; `JWT_EXPIRES_IN=7d` in production (closed in Phase 7.4: `tokenVersion` claim — role changes revoke instantly) | `auth.js`, `render.yaml` |
| **SEC-018** | **P2** | Upload accepts arbitrary base64 with no MIME allowlist or size cap beyond the 10 MB body limit (closed in Phase 7.5: `uploadGuard.js` allowlist + 5 MB decoded cap + magic-byte sniff) | `upload.js` |
| **SEC-019** | **P3** | Non-constant-time comparisons in webhook and OTP verification (closed in Phase 7.6: shared `safeCompare` + reused `verifyRazorpaySignature`) | `webhooks.js`, `twilio.js` |
| **SEC-020** | **P3** | No security audit trail for sensitive operations (fixed in Phase 5.5: insert-only `security_audit_log` covering user create/update/toggle/delete/bulk-import and college create/update/delete, read via `GET /api/admin/audit-log`; gate test asserts insert-only + RBAC) | `auth.js`, `admin-users.js`, `colleges.js`, `audit.js` |
| **SEC-021** | **P3** | Debug route `/__screenshots` ships in production builds | `frontend/App.tsx` |

---

## 2.1 Phase 2 remediation status (Stabilise — P0/P1 security)

> Phase 2 executed 2026-10-26. Approved scope: **every P0 and P1 security finding**, no UI
> redesign. Nothing was deleted; every fix tightens an existing path.
> Product decisions taken: gate-pass approve/list/verify is **admin-only** (`college_admin`,
> `super_admin`), and `/auth/verify-otp` **no longer auto-provisions** unknown phone numbers.

| ID | Status | What changed | Verification |
|---|---|---|---|
| **SEC-001** (P0) | ✅ Fixed | `POST /twilio/whatsapp/send` allows admins to message any number; every other role may only message its **own registered number** (normalised), which keeps the WhatsApp Integration self-notification flow working | route guard + `isAdmin()` in `auth.js`; backend 123/123 |
| **SEC-002** (P0) | ✅ Fixed | `POST /twilio/whatsapp/broadcast` now requires `requireRole('college_admin','super_admin')` | backend 123/123 |
| **SEC-003** (P0) | ✅ Fixed | Two-step wallet top-up: `POST /canteen/wallet/topup` creates a Razorpay order + `wallet_topup_orders` record (test env returns a demo order), `POST /canteen/wallet/topup/verify` checks the signature (constant-time) and credits. `payment.captured` webhooks credit too, via the shared idempotent `creditWallet` in `src/wallet.js`, so the mobile `openedExternal` flow still works | backend 123/123; client updated (`app/canteen.tsx`) |
| **SEC-004** (P0) | ✅ Fixed | `/gatepass/all`, `/approve`, `/verify` require the admin roles **and** a `collegeFilter`; unmatched updates return 404 instead of a silent success | backend 123/123 |
| **SEC-005** (P0) | ✅ Fixed + migration pending | `admission_applications` now stamped with `collegeId` + `applicantUserId` on `/apply`; `/admin/list` and `/admin/update-status` are role-gated and tenant-scoped; `/status` is tenant-scoped and ownership-checked. **Existing rows** need `backend/scripts/backfill-admissions.js` (dry-run by default; run `--apply` only after review) | backend 123/123; script not yet run against the live DB |
| **SEC-006** (P1) | ✅ Fixed | `POST /canteen/order` recomputes every line from the menu server-side, rejects unknown items/quantities, and refuses orders that exceed the wallet balance | backend 123/123 |
| **SEC-007** (P1) | ✅ Fixed | Dedicated limiters on `/auth/send-otp` (5 / 15 min keyed by phone, falling back to IP) and `/auth/verify-otp` (30 / 15 min) in `app.js` | `app.js` limiter wiring; suite green |
| **SEC-008** (P1) | ✅ Fixed | `makeCode(length)` uses `crypto.randomInt` **and honours the requested length**; OTP generation in `twilio.js` uses the CSPRNG too | backend 123/123 |
| **SEC-009** (P1) | ✅ Fixed | Unknown phone on `/auth/verify-otp` returns **404** with guidance; no account is created and no default-college fallback runs. Test rewritten to assert exactly that | `tests/auth.test.js`; backend 123/123 |
| **SEC-010** (P1) | ✅ Fixed | `POST /upload/delete` only accepts `public_id` inside the caller's own `vishva-erp/<collegeId>/` prefix; super admins may delete anything | backend 123/123 |
| **SEC-011** (P1) | ✅ Fixed | No shared default passwords: `admin-users.js` generates a random one-time password when none is supplied and returns `temporaryPassword` / `parent.temporaryPassword` / `temporary_passwords[]`; `mustChangePassword` is set. Client updated (`UserFormModal` requires a password, `BulkImportModal` shows the one-time list) | backend 123/123; `tsc` 0 |
| **SEC-012** (P1) | ✅ Fixed | `app.set('trust proxy', TRUST_PROXY_HOPS)` with a hop count (default `1`, never `true`), applied **after** `proxy-addr` was upgraded | `app.js`; see `SEC-015` |
| **SEC-015** (P2) | ✅ Fixed (7.1) | **Backend `npm audit --omit=dev` 13 → 0; frontend 31 → 8, criticals 1 → 0.** Phase 2 did `proxy-addr` + `multer`/`engine.io`/`axios`/`body-parser`/`js-yaml`/`brace-expansion`; Phase 7.1 closed the rest: `socket.io` 4.8.4 (socket.io-parser 4.2.7), **zod 3 → 4.6.7** (3 schema files, static route messages — v4 drop-in, suite green), **bcrypt 5 → 6** (re-resolution surfaced a fresh critical `tar` via node-pre-gyp; bcrypt 6 uses `node-gyp-build`, removing that chain), `uuid` npm-**overrides** 11.1.1 (exceljs calls only `uuidv4()`; npm's offered "fix" was an exceljs downgrade — refused). Frontend: the Jitsi `async-storage` peer conflict that blocked `npm audit fix` is recorded in `frontend/.npmrc` (`legacy-peer-deps=true`, RN 0.81 needs 2.2.0), so the non-breaking fix ran (shell-quote **critical** gone), and Yarn `resolutions` — which npm ignores — became npm-native **`overrides`** (uuid/plugin-kit/postcss + verified pins `@grpc/grpc-js@1.14.7` [gRPC unreachable in RN; firebase downgrade refused], `@xmldom/xmldom@0.8.15` [same-line patch], `decode-uri-component@0.5.1`, `html-parse-stringify2@2.0.2`). The 8 frontend residuals need `@jitsi/react-native-sdk` 13 (native major → device pass) or a forbidden downgrade (`react-native-svg-transformer` for a low); `image-size` is metro dev tooling over our own assets | `npm audit --omit=dev` both trees; backend 151/151 + frontend 660/660 after the bumps; exceljs/bcrypt smokes |
| **SEC-019** (P3) | ✅ Fixed (7.6) | Razorpay signature comparison moved to `src/razorpay.js` using `crypto.timingSafeEqual` and is shared by `fees.js` and `canteen.js`; the Phase 7.6 sweep then covered the rest: webhook HMAC (`webhooks.js`), OTP (`twilio.js`) and the inline duplicate in `college-payments.js` (now reuses `verifyRazorpaySignature`) all compare through a guarded `safeCompare` (length checked in **bytes** before `timingSafeEqual`, so a wrong-length input returns false instead of throwing) | `tests/timing-safe.test.js` (14 tests) + full backend jest **22/22, 191/191** |
| **SEC-014** (P2) | ✅ Fixed (7.2) | **Fail fast in production:** `assertProductionCorsConfigured()` (exported from `src/app.js`) throws when `NODE_ENV=production` and `CORS_ORIGINS` parses to an empty list (whitespace/comma-only included); `createApp` calls it, and `server.js` calls it at the **top of `main()`** so a cluster primary refuses before it can fork crash-looping workers. Dev/test keeps the warn + permissive fallback. The Render dashboard value stays unverifiable from the repo (`render.yaml` uses `sync: false`), so the guard turns "unset in production" from a silent all-origins-allowed state into a loud startup failure — **confirm `CORS_ORIGINS` in the Render dashboard before the next deploy** | `tests/cors-failfast.test.js` (8 tests); manual spawn `NODE_ENV=production CORS_ORIGINS= node src/server.js` ⇒ exit 1 with the SEC-014 message, before DB/fork; full backend jest **19/19, 159/159** |
| **SEC-016** (P2) | ✅ Fixed (7.3) | **Token moved to the platform Keychain/Keystore** (`react-native-keychain@10.0.0`) through the existing-but-unused `secure*` seam in `src/utils/storage/index.ts` (`vishva-erp-secure:auth_token`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`); web falls back to AsyncStorage in `index.web.ts` by design. `api.ts` dual-reads: Keychain first, then the legacy plaintext `campus_erp_token` → migrated into the Keychain and the plaintext deleted (existing logins survive; no plaintext left); `setAuth` degrades to the legacy write if the Keychain refuses (login never breaks) and migration retries on the next read; `clearAuth` wipes both. User record stays in AsyncStorage (non-sensitive) | `tests/secure-token.test.tsx` (5 tests: Keychain-only + plaintext absent; pre-7.3 session served/migrated/scrubbed; null on fresh device + after clearAuth; Keychain-failure fallback + recovery; hostile Keychain never throws); frontend jest **33/33, 665/665**, `tsc` 0; manual Android login/logout = Phase 8 device pass |
| **SEC-017** (P2) | ✅ Fixed (7.4) | **`tokenVersion` claim = revocation.** `issueToken` embeds the user's `tokenVersion` (absent ⇒ 0); `userFromToken` (HTTP + socket) rejects a mismatch with an immediate 401 instead of honouring the token until `JWT_EXPIRES_IN=7d`. `PUT /api/admin/users/:id` `$inc`s the version **only on an actual role change** (renames keep sessions). Exact backward compatibility: no claim + no field ⇒ 0 ⇒ pre-upgrade sessions live until expiry; first role change revokes all stale tokens. Refresh-token/short-lifetime option not taken (would log everyone out every 2h with no refresh flow); status stays per-request (403 while suspended) | `tests/token-revocation.test.js` (4 tests: role change ⇒ 401 + re-login works; non-role edit survives; legacy no-claim token accepted; unit bump/mismatch/forged-claim); backend jest **20/20, 163/163** |
| **SEC-018** (P2) | ✅ Fixed (7.5) | **New `backend/src/uploadGuard.js` runs before Cloudinary:** an optional `data:<mime>;base64,` prefix must declare an allow-listed type (`image/jpeg|png|webp` — no SVG, no `text/*`); the **encoded** length is capped first (`MAX_IMAGE_BYTES = 5 MB` decoded ⇒ ~6.7 MB encoded) so an oversized body is rejected without decoding it; the payload must be structurally valid base64 (explicit regex + length/padding checks, since `Buffer.from` silently drops bad characters); then the **decoded bytes are sniffed** — `FFD8FF`/PNG-magic/`RIFF….WEBP` — and the declared prefix is only a claim while the magic bytes decide. Rejections carry static user-safe messages and `status 400`; `POST /upload/image` never reaches Cloudinary. The route now passes the **sniffed** mime to `uploadImage(base64, folder, mime)` (no more hard-coded `data:image/jpeg`) so a raw PNG is stored as `image/png`. The exam-prep `multer` endpoint stays as-is (already 10 MB / `files: 1` memory-limited) | `tests/upload-guard.test.js` (14 tests: three formats accepted; `text/javascript` declared **and** raw ⇒ 400; SVG data-URL ⇒ 400; oversize rejected on encoded length before decode; invalid base64 ⇒ 400; lying `image/jpeg` claim over PNG bytes ⇒ sniffed `image/png`; wrapped base64 accepted; HTTP: 400s never call Cloudinary, PNG forwarded with sniffed mime, 401 unauthenticated); full backend jest **21/21, 177/177** |
| SEC-013, SEC-021 | ✅ Closed outside Phase 2 | Phase 2 covered P0/P1 only. **SEC-021** closed in Phase 3.7 (`__DEV__`-gated registration, same change as FUNC-009); **SEC-013** closed in Phase 7.10 (per-route role matrix gate `backend/tests/role-matrix.test.js` — one new guard, `POST /announcements` admin-only). Also completed since: SEC-014 (7.2), SEC-015 (7.1), SEC-016 (7.3), SEC-017 (7.4), SEC-018 (7.5), SEC-019 (7.6), SEC-020 (5.5) | both gates green |
| **SEC-020** (P3) | ✅ Fixed (Phase 5.5) | Security audit trail: insert-only `security_audit_log` (pattern from the attendance correction trail) written by `src/audit.js` for every privilege/identity mutation — user create / update (from→to diff of role, status, email …) / toggle-status / delete / bulk-import, and college create / update / delete. Read side `GET /api/admin/audit-log` is GET-only, college-scoped, paginated. No credentials in the log | backend 146/146 (`tests/security-audit.test.js`) |

**Phase 2 verification snapshot (re-run at the end of the phase):**

| Check | Baseline (Phase 1) | After Phase 2 |
|---|---|---|
| Backend jest | 12/12 suites, 123/123 | 12/12 suites, **123/123** |
| Frontend jest | 21/22 suites, 304/309 | 22/22 suites, **320/320** |
| `tsc --noEmit` | 3 errors | **0 errors** |
| Backend `npm audit --omit=dev` | 13 (1 critical, 8 high) | **3 (0 critical)** |
| Frontend `npm audit --omit=dev` | 31 (1 critical, 16 high) | 31 (peer-conflict blocked) |

**Open action for the reviewer:** run `node scripts/backfill-admissions.js` (dry run) from
`backend/`, review the counts, then re-run with `--apply`. The script only fills fields that are
absent and is safe to repeat. *(Still pending at the end of Phase 8 — this is a live-DB
operation reserved for the reviewer. The full measure → verify → rollback procedure now lives
in `docs/MIGRATION_RUNBOOK.md`, Phase 7.9.)*

---

## 2.2 Phase 9 payment hardening (Multi-college Razorpay)

> Phase 9 (2026-11-06 → 2026-11-10) audited the **existing** payment system end-to-end
> (92-route re-audit, four independent passes over backend, frontend, credential storage and
> tenant isolation) before changing anything. The two-tier key model was already sound —
> college accounts in the encrypted `payment_configs` collection, the platform account
> (`PLATFORM_RAZORPAY_*`) reserved for ERP subscriptions — so the phase hardened and completed
> that system instead of rebuilding it. Full reference: `docs/PAYMENT_MANAGEMENT.md`.

### Defects found and closed

| # | Defect | Severity | Fix | Gate |
|---|---|---|---|---|
| P-1 | **Webhook body-parse bug** — `express.raw` delivers a Buffer; the handler only JSON-parsed when `typeof rawBody === 'string'`, so `payload.event` was always `undefined` and **every production webhook silently no-op'd** (no college resolution, no dispatch) | **P0** | always parse from the raw string form; malformed JSON ⇒ 400 | `payment-security.test.js` (marks the fee paid from a raw-Buffer body) |
| P-2 | **Confused deputy on the webhook secret** — an event with a `notes.collegeId` fell back to the **platform** secret when the college config was missing/undecryptable, so the platform secret could validate (forge) any college's events | **P0** | fail closed: a college event is validated **only** against that college's `webhookSecret`; the platform secret remains the verifier solely for events with **no** college note (platform subscriptions) | `payment-security.test.js` (college event + platform signature ⇒ 400) |
| P-3 | **Client-asserted amounts** — `college-payments/verify` recorded `req.body.amount` as the ledger amount, so a valid signature over a cheap order could forge the recorded value | **P0** | server authority: the fee record's amount, else the amount read back from the Razorpay order with that college's keys (the test env keeps the client value but records `amountSource: 'client_test_env'`) | `payment-security.test.js` (forged 999999 ⇒ recorded 50000) |
| P-4 | **Duplicate ledger rows** — dedupe was check-then-insert with **no unique index** behind it, so a retried verify, a replayed webhook, or a verify racing a webhook could write the payment twice | P1 | `claimPayment()` (`backend/src/paymentIdempotency.js`): the Razorpay payment id **is** the document `_id` ⇒ uniqueness from the primary-key index — no unique index, therefore **no migration** on prod rows that may already hold duplicates | `payment-security.test.js` (webhook replay ⇒ 1 ledger row) |
| P-5 | **Verify not bound to the order** — `/fees/verify` accepted any valid signature over any order id and marked the fee paid; no student-ownership check either | P1 | the submitted order must equal `fee.razorpayOrderId`; students must own the fee; the two downstream `fees.updateOne` calls are re-scoped by `collegeFilter` | `payment-security.test.js` (order mismatch ⇒ 400, cross-owner ⇒ 403) |
| P-6 | **Orphan rows on a rejected fee id** — `college-payments/verify` inserted the `fee_payments` row *before* validating the fee, so a 404 still left a ledger row | P1 | validate the fee first; only then write | `payment-security.test.js` (unknown fee ⇒ 0 rows) |
| P-7 | **Intra-college fee enumeration** — `GET /fees` had no role filter: any authenticated college member (students included) listed every fee in the college | P1 | admins keep the college-wide list; everyone else sees only their own fees | `payment-security.test.js` (student 1 of 2, admin 2 of 2) |
| P-8 | **Secret mask fingerprint** — the masked key exposed the secret's last 4 characters | P2 | kind prefix only (`rzp_test…****`) | `payment-security.test.js` |
| P-9 | **Replayable material at rest** — the raw `razorpaySignature` was persisted on every payment row | P2 | never stored; its job ends at verification | `payment-security.test.js` |
| P-10 | **Config changes were not audited** — `payment_configs` writes produced no trail, although the credentials decide who controls the college's money | P1 | `payment_config.save/.verify/.delete/.toggle` + `payment_refund.initiate` written to `security_audit_log` (details carry the kind prefix only) | `payment-security.test.js`, `payment-admin.test.js`, `payment-refund.test.js` |
| P-11 | **College resolution by name** — `payment-config` resolved a `college_admin`'s college by **name**, so a renamed college 404'd every settings route; the super admin could not target a college at all | P1 | `collegeId` first for every role (name is the legacy fallback); `super_admin` may target any college | `payment-security.test.js`, `payment-admin.test.js` |

### Defence in depth that already existed (verified, not changed)

| Control | Evidence |
|---|---|
| Per-college credentials encrypted at rest | `payment_configs.keySecret`/`webhookSecret` — AES-256-GCM (`src/encryption.js`, PBKDF2 from `MASTER_ENCRYPTION_KEY`) |
| No global key on the college-fee path | `PLATFORM_RAZORPAY_*` is read in exactly two files (`fees.js` subscriptions, `webhooks.js` fallback); every fee/wallet order uses `getCollegePaymentConfig(collegeId)` |
| Raw secrets never returned | no endpoint serialises `keySecret`; the mask is a kind prefix |
| Constant-time verification | `src/razorpay.js` `verifyRazorpaySignature` + `safeCompare` (`timingSafeEqual`, byte-length guarded) on every webhook HMAC, fee signature, wallet signature and OTP |
| Webhook mounted before auth with a raw body | `app.js` (raw body → webhook router → `authMiddleware`), so Razorpay's unsigned-JWT delivery works and the HMAC is the only trust anchor |
| Atomic wallet credit | `wallet.js` claims the order (`{orderId, status:'created'}`) — verify and webhook can never both credit |
| Amount from the server | wallet top-up credits the stored order's amount; the canteen order re-prices from the menu |
| Tenant scoping of money reads | every fee/wallet/refund/settlement query pins `collegeFilter` or the caller's own `userId` |
| Log redaction | `src/logRedaction.js` censors `authorization` and `x-razorpay-signature` |

### Not implemented (documented, not faked)

**Razorpay Partner (X) integration** — merchant onboarding, Add/Invite Customer, merchant
KYC status, connected-merchant management and OAuth-instead-of-pasted-keys all require an
**approved Razorpay Partner account** and its OAuth flow. This deployment has no Partner
credentials, no Partner SDK and no Partner endpoints, so none of it exists and none of it is
simulated. The extension point is reserved (`payment_configs.provider` = `'razorpay'`). The
same limitation applies to Razorpay's **settlement/payout** API, which is why
`GET /fees/reports/settlement` is explicitly a **ledger-computed** view (gross − refunds = net)
and says so in its own response. See `docs/PAYMENT_MANAGEMENT.md` §7.

---

## 2.3 Phase 10 security hardening (2026-11-09 → 2026-11-11)

> A dedicated defensive pass over the whole tree (backend, frontend, Android, iOS, CI,
> deploy config) after the Phase 9 payment work. Method: four independent read-only static
> reviews, then reproduction with ordinary API calls from a test client — **no exploitation,
> no attack tooling, no live system touched, and no secret value ever printed or committed**.
>
> **Full record: `docs/SECURITY_HARDENING.md`** (every finding, the fix, what was
> deliberately left alone and why, and the operator actions that need the owner).

Headline: **4 P0, 14 P1 and 22 P2 findings fixed**, of which the four P0s are the ones
that mattered —

| Sev | Finding | Fix |
|---|---|---|
| **P0** | `backend/prisma/seed-atlas.js` was **tracked** with the Atlas host, user and **password hardcoded** — every clone carried a read/write path to the production cluster (student PII, attendance, biometrics, and the encrypted Razorpay secrets of every college) | credentials come from the environment now and the script refuses to run without them. **The old credential must be rotated** (operator action — it is in the git history) |
| **P0** | **Privilege escalation via a legacy role alias**: the guards compared the raw role against `{college_admin, super_admin}` while `auth.js` honoured `superadmin` as a super admin — a college_admin could mint a platform super admin | `canonicalRole()` normalises aliases in one place; every guard compares and stores the canonical name; unknown roles are rejected |
| **P0** | **Cross-tenant write**: `academic-structure.js` accepted `college_id` from any caller (a college_admin could write into another tenant and clear its `isCurrent` flag) | only a super admin may target another college |
| **P0** | **The tenant filter failed OPEN** for an account with no college (an empty filter = no restriction at all), and the admin UI created exactly such accounts | the filter now matches nothing; a new account must belong to a resolvable college |

P1 highlights: the OTP was **disclosed in the response** on any non-`production` deployment
(the endpoint is public — a full account-takeover primitive); the OTP limiter was bypassable
by phone-format variants and never keyed on the IP (300 paid messages/minute); the
attendance **QR code was returned to students** (it IS the proof of presence); a parent
could read/act for any student; chat and live-class writes crossed colleges; five DELETEs
deleted by bare `_id`; the email (the identity key) was not unique on update; the bulk
import was unbounded.

P2 highlights: 5xx messages were unmasked for the `sendError(res, e.message, 500)` form
(56 sites); user input was used as a Mongo `$regex`; outbound calls had no timeout; the
webhook shared the human rate-limit bucket; `trust proxy` was unbounded; the session token
was written in plaintext when the Keychain failed; the read cache survived a session
change (cross-account data on a shared device); the meeting WebView accepted any origin
with camera/mic already granted; the Google sign-in callback matched by string prefix;
Android's `dataExtractionRules` used the wrong schema (ignored on API 31+); CI published
**debug-key-signed** release artefacts.

**New gates:** `backend/tests/security-hardening.test.js` (16), `-2.test.js` (12) and
`-3.test.js` (13) — 41 tests that pin the fixes. Backend jest **33/33, 300/300**;
frontend jest **35/35, 677/677**; `tsc` 0; eslint 0 errors / 1,166 warnings.

**Owner actions required** (see `docs/SECURITY_HARDENING.md` §4): rotate the Atlas
credential and purge the git history; register the Android release-signing secrets; keep
`ALLOW_DEV_OTP` off in production; rename the production database; set the real
`TRUST_PROXY_HOPS`; configure the Apple team and the iOS entitlements.

---

## 3. Detailed findings

### SEC-001 — Unauthenticated-privilege WhatsApp sending (P0)

- **Affected area:** `backend/src/routes/twilio.js` → `POST /api/twilio/whatsapp/send`
- **Description:** The endpoint has **no `requireRole`** (0 occurrences in the file) and no
  ownership check. Any account that can log in — including a self-provisioned student account
  created via `SEC-009` — can send an arbitrary message body to any phone number, charged to the
  platform Twilio account.
- **Evidence:** guard matrix shows `twilio.js`: 4 endpoints, `requireRole = 0`, `collegeFilter = 1`.
  The handler validates only `to` and `message` shape with Zod before calling
  `client.messages.create(...)`. Global limiter allows 300 requests/minute.
- **Recommended fix:** `requireRole('college_admin', 'super_admin')` on `/twilio/whatsapp/send`
  (or remove the endpoint if it is not a real product feature), plus a dedicated rate limiter
  and a per-day message budget.
- **Dependencies:** none.
- **Verification:** test that a `student` JWT receives `403`; test that a `college_admin` JWT
  receives `200`/`503`; add the case to `backend/tests/`.

### SEC-002 — College-wide broadcast by any role (P0)

- **Affected area:** `backend/src/routes/twilio.js` → `POST /api/twilio/whatsapp/broadcast`
- **Description:** No `requireRole`. The handler does apply `collegeFilter(req)`, so a student can
  only spam *their own* college — but that is still every student/faculty/parent with a phone
  number, at the platform's expense, with a concurrency of 10 and no cap on recipient count.
- **Evidence:** `const users = await db.collection('users').find({ ...collegeFilter(req), role: { $in: roles }, phone: { $ne: null } })` with no role gate on the route.
- **Recommended fix:** `requireRole('college_admin', 'super_admin')`; add a confirmation token and
  a daily send cap; log the broadcast to the audit trail (`SEC-020`).
- **Dependencies:** none.
- **Verification:** RBAC test — student/faculty/parent ⇒ `403`; college_admin ⇒ `200`.

### SEC-003 — Wallet top-up without payment verification (P0)

- **Affected area:** `backend/src/routes/canteen.js` → `POST /api/canteen/wallet/topup`
- **Description:** The handler writes a `credit` transaction for any positive `amount` directly to
  `wallet_transactions`. The description says *"Wallet Top-up via Razorpay"* but **no Razorpay
  order is created and no signature is verified** — the balance is created from nothing.
  `fees.js` and `college-payments.js` both perform proper HMAC verification (`createHmac('sha256', …)`),
  so the correct pattern already exists elsewhere in the codebase.
- **Evidence:** `canteen.js` contains `razorpay|signature|hmac|verify` matches only because of the
  prose string in `description`; there is no `createHmac` call in the file. `canteen.js` has
  `requireRole = 0`, `collegeFilter = 0`, `collegeId = 0`.
- **Recommended fix:** create an order via the Razorpay SDK, verify the payment signature server-side
  before crediting, and reject otherwise. Model on `fees.js` `/fees/verify`.
- **Dependencies:** `payment-config.js` for key material; a migration to reconcile existing balances.
- **Verification:** unit test — top-up without a valid signature ⇒ `400` and no balance change;
  with a valid signature ⇒ balance increases by the paid amount.

### SEC-004 — Gate-pass approval: no role check, no tenant filter (P0)

- **Affected area:** `backend/src/routes/gatepass.js` — `POST /approve`, `POST /verify`, `GET /all`
- **Description:** All three use only `requireCollegeAccess`, which is satisfied by **any user with
  a `collegeId` — including students**. There is no role check, and no `collegeFilter` is applied
  (`collegeFilter` references in `gatepass.js` = 0), even though documents *do* store `collegeId`
  on write (line 22). Consequences:
  - any student can approve or reject **any** gate pass, including their own (`POST /approve` by `passId`);
  - any student can read the last 100 gate passes across **all colleges** (`GET /all`);
  - any student can flip QR verification state (`POST /verify`).
- **Evidence:** guard matrix row `gatepass.js`: 5 endpoints, `requireRole = 0`,
  `requireCollegeAccess = 6`, `collegeFilter = 0`. Source shows `find({})` in `/all` and
  `updateOne({ _id: oid(passId) })` in `/approve`.
- **Recommended fix:** `requireRole('college_admin', 'super_admin')` (and a warden role if required)
  on `/all` and `/approve`; add `...collegeFilter(req)` to every read and write; restrict `/verify`
  to authorised scanners.
- **Dependencies:** a decision on which roles may approve (business rule) — **confirm before implementing**.
- **Verification:** tenant-isolation test — college A admin must not see or approve college B passes;
  student JWT ⇒ `403` on `/approve` and `/all`.

### SEC-005 — Admission module has no tenant concept (P0)

- **Affected area:** `backend/src/routes/admission.js`
- **Description:** `admission_applications` documents are created **without a `collegeId` field**
  (the file contains **zero** references to `collegeId`). Therefore:
  - `GET /api/admission/admin/list` (`requireCollegeAccess` only) runs `find({})` and returns
    **every college's applications** to any college admin;
  - `POST /api/admission/admin/update-status` updates by `applicationId` with no tenant check ⇒
    **cross-tenant IDOR write**;
  - `GET /api/admission/status` resolves an application by `applicationNo` **or `email`** for any
    authenticated user with no tenant scope ⇒ cross-tenant personal-data disclosure.
- **Evidence:** guard matrix row `admission.js`: 4 endpoints, `requireRole = 0`,
  `collegeFilter = 0`, `collegeIdOrThrow = 0`; `grep collegeId admission.js` ⇒ 0 matches;
  source of `/admin/list` shows `.find({})`.
- **Recommended fix:** add `collegeId` to every application on write (backfill existing rows),
  apply `collegeFilter(req)` on all three reads, and scope the status update by college.
- **Dependencies:** **data migration** to stamp `collegeId` on existing `admission_applications` —
  this is a schema-affecting change; see risk note §6.
- **Verification:** tenant-isolation test with two seeded colleges; assert non-overlapping results
  and `404` when updating another tenant's application.

### SEC-006 — Canteen order: client-controlled price, no balance check (P1)

- **Affected area:** `backend/src/routes/canteen.js` → `POST /order`
- **Description:** `totalAmount` is taken from the request body and written as a `debit` without
  verifying it against `canteen_items` prices and **without checking the wallet balance**, so the
  balance can go arbitrarily negative and the order price is entirely attacker-chosen. `items` is
  stored verbatim (unvalidated array contents).
- **Evidence:** `const { items, totalAmount } = req.body;` → `amount: Number(totalAmount)` inserted
  directly; no `balance` computation in the write path.
- **Recommended fix:** recompute the total server-side from `canteen_items`; reject if
  `balance < total`; validate `items` with Zod (`id`, `qty`, bounds).
- **Dependencies:** `SEC-003` (a trustworthy balance source).
- **Verification:** test that a client-supplied lower `totalAmount` is rejected; test that an
  order exceeding the balance fails and leaves both collections unchanged.

### SEC-007 — OTP endpoints lack a dedicated rate limit (P1)

- **Affected area:** `backend/src/app.js`, `backend/src/routes/twilio.js` → `POST /api/auth/send-otp`
- **Description:** `app.js` limits `/api/auth/login`, `/api/auth/register`, `/api/auth/google`,
  AI, WhatsApp and localshare — but **not** `/api/auth/send-otp` or `/api/auth/verify-otp`.
  Both are public (`PUBLIC_PATHS` in `auth.js`) and fall back to the global 300/min limiter,
  which is an order of magnitude too permissive for an endpoint that sends paid WhatsApp/SMS
  messages and mints sessions.
- **Evidence:** `rateLimit(...)` declarations in `app.js` — no `send-otp` entry; `PUBLIC_PATHS`
  contains `/auth/send-otp` and `/auth/verify-otp`.
- **Recommended fix:** per-phone and per-IP limiters (e.g. 3/15min per phone, 20/15min per IP)
  on `send-otp`; attempts are already capped at 5 in-memory per phone — keep that.
- **Dependencies:** `SEC-012` (correct client IP resolution) so limits key on the real client.
- **Verification:** integration test — 6th `send-otp` inside the window ⇒ `429`.

### SEC-008 — Predictable OTP and application codes (P1)

- **Affected area:** `backend/src/utils.js` (`makeCode`), `backend/src/routes/twilio.js` (`generateOTP`)
- **Description:** both use `Math.floor(100000 + Math.random()*900000)` — a non-cryptographic PRNG
  and a **fixed 6-digit space**. `makeCode` accepts **no parameters**, so the call sites
  `makeCode(6)` (admission) and `makeCode(8)` (gate pass) silently produce 6 digits anyway.
  Gate-pass QR codes are therefore `GP-` + 6 digits ⇒ 900,000 possibilities, enumerable against
  `POST /api/gatepass/verify` at the global rate limit.
- **Evidence:** `function makeCode() { return String(Math.floor(100000 + Math.random() * 900000)); }`
  — signature takes no arguments; `grep makeCode\([^)]*\)` shows `makeCode(6)` and `makeCode(8)`.
- **Recommended fix:** `crypto.randomInt()` (or `crypto.randomBytes`) with an explicit length
  parameter; lengthen gate-pass codes to ≥128 bits of entropy or use an unguessable token plus a
  server-side lookup; rate-limit `gatepass/verify` per IP.
- **Dependencies:** migration for existing QR codes if the format changes — see §6.
- **Verification:** unit test asserting the requested length is honoured and values are drawn from
  `crypto`; rate-limit test on `gatepass/verify`.

### SEC-009 — Unauthenticated account auto-provisioning (P1)

- **Affected area:** `backend/src/routes/twilio.js` → `POST /api/auth/verify-otp`
- **Description:** when the phone number is unknown, the endpoint creates a `student` user
  assigned to `colleges.findOne({})` — **whichever college happens to be first in the collection**.
  Combined with `SEC-007`/`SEC-008` this lets anyone mint accounts in an arbitrary tenant, and the
  tenant assignment is non-deterministic rather than policy-driven.
- **Evidence:** `let defaultCol = await db.collection('colleges').findOne({});` then `role: 'student'`.
- **Recommended fix:** gate auto-provisioning behind an explicit product decision; if retained,
  require an invitation/college code instead of `findOne({})`, and rate-limit account creation.
- **Dependencies:** **business-rule confirmation required** before changing sign-in behaviour.
- **Verification:** test that an unknown phone without an invitation cannot create a user.

### SEC-010 — Cloudinary delete is an IDOR (P1)

- **Affected area:** `backend/src/routes/upload.js` → `POST /api/upload/delete`
- **Description:** `deleteFile(public_id)` is called for whatever `public_id` the caller supplies.
  `requireRole` includes `student`, and `collegeIdOrThrow(req)` is used **only** for the folder on
  upload — never to constrain deletion. Public IDs are exposed in upload responses and image URLs,
  so one tenant can delete another tenant's assets.
- **Evidence:** `const { public_id } = req.body;` → `await deleteFile(public_id);` with no lookup.
- **Recommended fix:** store an ownership record on upload (`public_id → uploaderId, collegeId`)
  and delete only where `collegeFilter(req)` and the uploader match; or sign deletions server-side.
- **Dependencies:** a persistent mapping collection (new).
- **Verification:** test that deleting another tenant's `public_id` returns `403`/`404`.

### SEC-011 — Default weak passwords (P1)

- **Affected area:** `backend/src/routes/admin-users.js` (`POST /`, `POST /bulk-import`)
- **Description:** when no password is supplied the code uses `hashPassword(req.body.password || 'password123')`
  and parents are created with `'parent123'`. Any account created without an explicit password is
  therefore reachable with a publicly known credential, and neither flow forces a password reset.
- **Evidence:** `admin-users.js` lines using `|| 'password123'` and `|| 'parent123'`.
- **Recommended fix:** make `password` required (Zod), or generate a random one-time password and
  force a reset on first login; never ship a shared default.
- **Dependencies:** may affect the bulk-import UX (UI must prompt for a password policy).
- **Verification:** test that `POST /admin/users` without `password` ⇒ `400`.

### SEC-012 — `trust proxy` never configured ⇒ rate limiting mis-keyed (P1)

- **Affected area:** `backend/src/app.js`
- **Description:** `app.set('trust proxy', …)` appears **0 times**, so Express keeps the default
  `false`. `express-rate-limit@7.5.1` explicitly detects this combination and reports
  `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` whenever a proxy sets `X-Forwarded-For`
  (verified in `node_modules/express-rate-limit/dist/index.cjs`). The failure is caught and only
  written to `console.error`, so requests still succeed — but the limiter keys on the **proxy's**
  address instead of the client's, meaning all users share one bucket (300/min globally, and
  **10 login attempts per 15 minutes for the entire deployment**).
- **Evidence:** `grep 'trust proxy' backend/src` ⇒ 0 matches; rate-limit source lines 174–190.
  `render.yaml` confirms a proxied deployment.
- **Recommended fix:** set a *narrow* trust proxy value (e.g. `app.set('trust proxy', 1)`), **not**
  `true` — `express-rate-limit` warns that `true` allows trivial bypass. Then re-run the limiter
  validation and confirm `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` no longer appears in logs.
- **Dependencies:** **`SEC-015` first** — enabling trust proxy activates `proxy-addr`, which carries
  a *critical* advisory (IP spoofing via IPv4-mapped IPv6). Upgrade `proxy-addr` before flipping.
- **Verification:** send a request with a spoofed `X-Forwarded-For` and assert distinct buckets;
  assert the validation error is absent from Render logs.

### SEC-013 — 10 route files declare no `requireRole` (P2)

- **Affected area:** route layer
- **Description:** `requireRole` is absent from `admission`, `canteen`, `gatepass`, `chat`, `twilio`,
  `reports`, `exam-prep`, `mentorship`, `notifications`, `ai`. Some compensate with
  `requireCollegeAccess`/`collegeFilter` (tenant scoping ≠ role authorization), and three of them
  (`admission`, `canteen`, `gatepass`) contain the P0/P1 issues above.
- **Evidence:** guard matrix §1 (`requireRole` column = 0 for those ten files).
- **Recommended fix:** per-route role declarations with a documented role matrix; treat
  `requireCollegeAccess` as a *tenant* control only, never as a substitute for roles.
- **Dependencies:** business decisions on which roles may access each endpoint.
- **Verification:** extend `backend/tests/rbac.test.js` to cover every route in these ten files.
- **Status:** ✅ resolved in Phase 7.10 — all **92 routes** of the ten files now carry an
  explicit, enforced role decision in **`backend/tests/role-matrix.test.js`**: the gate fails
  when a route exists without a recorded policy, when a policy loses its route, or when a
  policy leaves the declared vocabulary (`public` / `all-roles` / role array / `inline:…`).
  Re-auditing the ten files showed the decisions were mostly present *inside handlers* but
  absent from the middleware the finding inspected — plus one genuine hole:

  | File (routes) | Recorded policy |
  |---|---|
  | `admission` (4) | the two admin routes behind `requireRole(ADMIN_ROLES)`; `/apply` + `/status` `all-roles` (status is ownership-checked, SEC-005) |
  | `gatepass` (5) | `/all`, `/approve`, `/verify` behind `requireRole(APPROVER_ROLES)`; `/request`, `/my-passes` `all-roles` (caller-scoped) |
  | `twilio` (4) | OTP ×2 `public` (login flow, `PUBLIC_PATHS`); send = inline admin-**or-own-number**; broadcast `requireRole('college_admin','super_admin')` |
  | `exam-prep` (31) | 12 management routes inline `isFacultyOrAbove`; 3 attempt routes inline students-only; 16 reads + self-scoped practice/bookmark/attempt routes `all-roles` |
  | `mentorship` (15) | `/connections/:id/accept` inline staff check; the other 14 ownership- or college-scoped `all-roles` |
  | `notifications` (3) + `announcements` (2) | reads `all-roles` (self/college-scoped); **`POST /announcements` is the phase's only new code guard** — `requireRole('college_admin','super_admin')`, because a college-wide broadcast that fans a notification out to every matching user is an admin write (sole caller: the college_admin dashboard) |
  | `canteen` (6), `chat` (3), `reports` (1), `ai` (18) | `all-roles` by design — college reads plus caller-scoped rows (`studentId`/`userId` = the caller, `collegeFilter` on every query); `reports/transcript` builds the *caller's own* transcript |

  `requireCollegeAccess` is documented exactly as recommended: a **tenant** control only.
  Delivery deviation: the completeness check lives in `role-matrix.test.js` rather than
  `rbac.test.js` — a keyed matrix doesn't fit that file's request/response style, and rbac
  keeps its behavioural cases. Behavioural spot-checks in the new gate: student **and** faculty
  → `403` on `POST /announcements` / college_admin → `200` with one college-scoped
  notification; student → `403`, faculty → `400` (past the role gate) on question writes;
  staff → `403` on quiz attempts; an `all-roles` route answers `401` anonymously and `200`
  authenticated.

### SEC-014 — `CORS_ORIGINS` unset ⇒ all origins allowed with credentials (P2)

- **Affected area:** `backend/src/app.js`
- **Description:** `cors({ origin: corsOrigins.length ? corsOrigins : true, credentials: true })`
  falls back to `true` (reflect any origin) when `CORS_ORIGINS` is empty, and the code only logs a
  warning. `render.yaml` declares `CORS_ORIGINS` with `sync: false`, so whether it is set in
  production is **unverified from the repository**.
- **Evidence:** runtime log observed during test runs:
  `CORS_ORIGINS is not set — allowing all origins. Set CORS_ORIGINS in production.`
- **Recommended fix:** fail fast in `NODE_ENV=production` when `CORS_ORIGINS` is empty; allow-list
  the exact origins. (Mobile clients are not CORS-bound, so this affects browser surfaces only.)
- **Dependencies:** none.
- **Verification:** start with `NODE_ENV=production` and no `CORS_ORIGINS` ⇒ process refuses to start.

- **Status:** ✅ resolved in Phase 7.2 — `assertProductionCorsConfigured()` in `src/app.js`
  parses `CORS_ORIGINS` the same way the middleware does (split, trim, drop empties) and
  **throws** when `NODE_ENV=production` and nothing remains; `createApp` runs it, and
  `server.js` runs it at the top of `main()` — **before** the cluster primary forks workers
  (otherwise every worker would crash and be respawned in a loop) and before `connectDB`.
  Outside production the old behaviour is unchanged (warn + permissive fallback), so dev/test
  never break. The dashboard value itself remains unverifiable from the repository
  (`render.yaml` keeps `sync: false`); the guard makes an unset value fail **loudly at
  startup** instead of silently reflecting every origin with credentials — the operator
  remedy is one env var. Verification: `tests/cors-failfast.test.js` (8 tests — throw on
  empty/whitespace-only, guard exported for `server.js`, configured origins start, only
  allow-listed origins reflected with credentials, dev/test stay permissive, parser
  edge cases) plus a real spawn of `NODE_ENV=production CORS_ORIGINS= node src/server.js`
  ⇒ exit code 1 with the SEC-014 message before any DB/cluster work.

### SEC-015 — Dependency vulnerabilities (P2)

- **Affected area:** `backend/package.json`, `frontend/package.json`

| Package tree | Total | Critical | High | Moderate |
|---|---:|---:|---:|---:|
| Backend, production only | 13 | 1 | 8 | 4 |
| Frontend, production only | 31 | 1 | 16 | 14 |

| ID | Package | Severity | Practical exposure |
|---|---|---|---|
| SEC-015a | `proxy-addr` (via Express 4.22.2) | **critical** | Not exploitable today (`trust proxy` unset) — but **becomes live when `SEC-012` is fixed** |
| SEC-015b | `shell-quote` (via `@react-native-community/cli`, `react-devtools-core`) | **critical** | Build/dev tooling only; not shipped in the app bundle |
| SEC-015c | `zod` < 4.6.6 | high | **Runs on request payloads** — memory exhaustion via oversized collections; fix is a major version bump |
| SEC-015d | `multer` 2.0.0–2.4.0 | high | File upload path |
| SEC-015e | `engine.io` / `socket.io-parser` | high | **Realtime channel** — DoS; `socket.io-parser` is also in the client bundle |
| SEC-015f | `axios`, `follow-redirects`, `body-parser`, `js-yaml`, `brace-expansion` | high | Mixed direct/transitive |
| SEC-015g | `@jitsi/react-native-sdk` + `@xmldom/xmldom`, Firebase/Firestore tree | high | Fix suggested by npm is a **downgrade** (`@react-native-firebase/app` → 20.1.0); treat as noise and verify manually |

- **Recommended fix:** upgrade in dependency order — `proxy-addr` (enables `SEC-012`) →
  `socket.io`/`engine.io` → `multer` → `zod` (evaluate v4 migration) → frontend trees.
  **Do not run `npm audit fix --force` blindly**; several suggested "fixes" are downgrades.
- **Dependencies:** regression run of the 12 backend + 21 frontend suites after each bump.
- **Verification:** `npm audit --omit=dev` trend; full test suite green.
- **Status:** ✅ resolved in Phase 7.1 — backend **13 → 0 vulnerabilities**, frontend
  **31 → 8** (critical 1 → 0). Sub-finding outcomes:
  - `SEC-015a` `proxy-addr` — fixed in Phase 2 (critical gone before trust proxy was enabled).
  - `SEC-015b` `shell-quote` (frontend **critical**) — fixed by the unblocked non-breaking
    `npm audit fix` (the blocker was the Jitsi `async-storage` peer conflict, now recorded as
    `legacy-peer-deps=true` in `frontend/.npmrc` with the RN 0.81 rationale).
  - `SEC-015c` `zod` — **zod 4.6.7** installed; the v4 evaluation found only 3 schema files
    (`auth.js`, `twilio.js`, `google.js`) on stable APIs and routes that return their own
    static failure messages, so the major bump changed no behaviour; backend suite green.
  - `SEC-015d` `multer` — already 2.5.0 (outside the vulnerable 2.0.0–2.4.0 range).
  - `SEC-015e` `engine.io`/`socket.io-parser` — `socket.io` 4.8.4 → parser 4.2.7 in the
    backend and the client tree (fix range starts at 4.2.7).
  - `SEC-015f` `axios`, `follow-redirects`, `body-parser`, `js-yaml`, `brace-expansion` —
    cleared by Phase 2's non-breaking fix (frontend `js-yaml`/`brace-expansion`/`nanoid`/
    `browserslist`/`decode-uri-component` etc. in 7.1).
  - `SEC-015g` Jitsi/Firebase — **partly fixed, partly accepted**: `@xmldom/xmldom` overridden
    to 0.8.15 (same 0.8 line as Jitsi's exact 0.8.13) and `@grpc/grpc-js` to 1.14.7 (firebase
    declares `~1.9.0`; the gRPC transport is unreachable in React Native where Firestore uses
    WebChannel, and npm's suggested "fix" is a firebase **downgrade** to 20.1.0 — refused).
    The remaining Jitsi entries (`i18next-http-backend` 2.2.1 → needs 4.x, `linkify-it` via
    `react-linkify`, and `image-size` via metro — dev-only, over our own repo assets) plus the
    dev-only `deepmerge` (fix = `react-native-svg-transformer` **downgrade** to 0.14.3) are
    accepted until `@jitsi/react-native-sdk` 12 → 13 can be device-tested (manual pass, Phase 8).
  - **New in 7.1:** a re-resolution surfaced critical **`tar` ≤ 7.5.20** under bcrypt 5's
    `@mapbox/node-pre-gyp` (no fix inside node-pre-gyp's `tar@^6` range) → **bcrypt 6.0.0**
    replaces node-pre-gyp with `node-gyp-build`, deleting the chain; hash/compare smoke +
    the auth-heavy suite verify it. `uuid` (exceljs, frontend Jitsi rtcstats) pinned to
    **11.1.1** via npm `overrides` — this also activates the Yarn-style `resolutions` that npm
    had been silently ignoring.

### SEC-016 — Plaintext token in AsyncStorage (P2)

- **Affected area:** `frontend/src/api.ts`
- **Description:** `campus_erp_token` and `campus_erp_user` are stored in AsyncStorage. On a
  rooted/jailbroken device or via a backup extraction this is readable. This is the common React
  Native pattern and there is no evidence of leakage, but it should be documented as accepted risk
  or moved to Keychain/Keystore (`react-native-keychain`).
- **Evidence:** `AsyncStorage.setItem(TOKEN_KEY, token)`.
- **Recommended fix:** adopt `react-native-keychain`; keep AsyncStorage for non-sensitive UI prefs
  (including the future theme preference).
- **Dependencies:** new native dependency; must not break existing sessions (dual-read migration).
- **Verification:** existing auth tests + a manual login/logout cycle on Android.
- **Status:** ✅ resolved in Phase 7.3 — `react-native-keychain@10.0.0` added; the previously
  unused `secure*` seam in `src/utils/storage/index.ts` now backs onto the platform
  **Keychain (iOS) / Keystore (Android)** — one GenericPassword entry per key under
  `vishva-erp-secure:auth_token`, `accessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` so the token
  never leaves the device in an unencrypted backup (the exact leak described above). Web keeps
  the AsyncStorage fallback in `index.web.ts` (browsers have no Keychain; documented there).
  `src/api.ts` changed: `getToken()` **dual-reads** — Keychain first, then the pre-7.3
  plaintext `campus_erp_token`, which it migrates into the Keychain and **deletes** (so every
  existing session survives the upgrade and no plaintext token remains); `setAuth()` writes the
  Keychain and drops the plaintext copy, but if the Keychain write fails it falls back to the
  legacy location so **login never breaks**, with migration retried on the next read;
  `clearAuth()` wipes Keychain + AsyncStorage. The user record stays in AsyncStorage (non-sensitive
  UI data). Values keep the JSON contract of the storage wrapper (`secureSet` normalises
  keychain 10's `false | Result` return to a boolean). Verification: `tests/secure-token.test.tsx`
  (5 tests — Keychain-only storage with plaintext absent from disk, pre-7.3 session served →
  migrated → scrubbed, fresh-device/clearAuth null, Keychain-failure degradation + recovery
  migration, hostile-Keychain never throws); frontend jest **33/33, 665/665**, `tsc` 0. The
  **manual Android login/logout cycle remains the Phase 8 device-pass item** (native code —
  `pod install` for iOS before that pass).

### SEC-017 — JWT lifetime and no revocation (P2)

- **Affected area:** `backend/src/auth.js`, `backend/render.yaml`
- **Description:** tokens are verified on every request and the user row is re-read (so suspension
  **is** honoured — a genuine positive). However `render.yaml` sets `JWT_EXPIRES_IN=7d`, there is no
  refresh rotation, no denylist, and a leaked token is valid for a week. `issueToken` stores
  `sub`, `role`, `collegeId` — a role change does not invalidate already-issued tokens until expiry,
  though the per-request DB read means `req.user.role` is always fresh (mitigated).
- **Recommended fix:** shorten to ~2h for the access token with a refresh path, or add a `tokenVersion`
  claim checked against the user record.
- **Verification:** test that a token issued before a role change no longer grants the old role
  (already true for `requireRole`; confirm for any cached path).
- **Status:** ✅ resolved in Phase 7.4 — the **`tokenVersion` claim** option was taken (the
  refresh-token alternative would require a new frontend auth flow — deliberately not built
  alongside a security fix). `issueToken` now embeds `Number(user.tokenVersion) || 0`;
  `userFromToken` (shared by the HTTP middleware **and** the socket layer) rejects any token
  whose claim no longer equals the user record's current version → immediate **401**, not "valid
  until `JWT_EXPIRES_IN`". The only route that changes a role (`PUT /api/admin/users/:id`)
  `$inc`s `tokenVersion` **only when the role actually changed** — a cosmetic rename keeps
  sessions alive. Backward compatibility is exact: users created before 7.4 have no field and
  old tokens have no claim → both sides read `0` → every existing session survives the deploy
  until its own expiry; the first role change afterwards revokes everything stale. Status
  changes stay per-request enforced (suspended ⇒ 403 on the next call) and do not force a
  re-login on reinstatement. `JWT_EXPIRES_IN` remains `7d` because there is still no refresh
  path — shortening it would log every user out every 2 hours (a regression, not a fix); the
  claim closes the actual revocation hole. Verification: `tests/token-revocation.test.js`
  (4 tests — role change ⇒ old token 401 + fresh login works with the new role; non-role edit
  keeps the session; a pre-7.4 token with no claim is accepted; unit: bump ⇒ old null, new
  accepted, wrong-version claim rejected) + full backend jest **20/20, 163/163**.

### SEC-018 — Upload lacks a MIME allowlist and size cap (P2)

- **Affected area:** `backend/src/routes/upload.js`, `backend/src/app.js`
- **Description:** `express.json({ limit: '10mb' })` bounds the payload, and Cloudinary is asked to
  treat it as an image, but the server never validates the declared media type, decodes no length
  limit of its own, and `POST /upload/delete` is unconstrained (`SEC-010`). Base64 inflates size by
  ~33 %, so a "10 MB" body is a smaller image than it appears.
- **Recommended fix:** validate a base64 prefix against an allow-list (`image/jpeg|png|webp`),
  cap decoded bytes, and reject anything else before calling Cloudinary.
- **Verification:** test that a `text/javascript` payload ⇒ `400`.
- **Status:** ✅ resolved in Phase 7.5 — new `backend/src/uploadGuard.js`, called by
  `POST /upload/image` before any Cloudinary work, in four ordered gates: (1) an optional
  `data:<mime>;base64,` prefix must declare an allow-listed type — `image/svg+xml` and
  `text/javascript` data-URLs are refused outright; (2) the **encoded** length is compared to
  `MAX_IMAGE_BYTES = 5 MB` *decoded* (~6.7 M encoded chars) so an oversize body is rejected
  before `Buffer.from` ever runs; (3) structural base64 validity (regex + `length % 4`
  remainder — `Buffer.from` is lenient and would silently drop invalid characters, so the check
  is explicit); (4) the decoded bytes are **sniffed** (`FFD8FF` → jpeg, 8-byte PNG magic, `RIFF`
  … `WEBP`) — the declared prefix is only a claim and the magic bytes are the truth, so a payload
  that *claims* `image/jpeg` but carries PNG bytes is stored as `image/png`, and anything that is
  not one of the three images (raw JS, text, truncations shorter than a magic number) ⇒ `400`
  with a static, user-safe message. Cloudinary is never reached for a rejected payload, and
  `uploadImage` now takes the sniffed mime instead of a hard-coded `data:image/jpeg` prefix. The
  exam-prep question-import upload is out of this finding's scope (separate `multer` path,
  already bounded to 10 MB / 1 file in memory). Verification: `tests/upload-guard.test.js`
  (14 tests — the `text/javascript` payload ⇒ **400** both declared and raw; oversize ⇒ 400 on
  encoded length; SVG ⇒ 400; lying claim sniffed to its real type; HTTP tests prove Cloudinary
  is not called on any rejection and the sniffed mime is forwarded on success) + full backend
  jest **21/21, 177/177**.

### SEC-019 — Non-constant-time comparisons (P3)

- **Affected area:** `backend/src/routes/webhooks.js`, `backend/src/routes/twilio.js`
- **Description:** `expected === signature` for the Razorpay HMAC and `record.otp !== otp` for OTPs.
  Timing attacks against these over a network are impractical, but `crypto.timingSafeEqual` is a
  one-line change and removes the class of issue.
- **Verification:** existing webhook tests still pass.
- **Status:** ✅ resolved in Phase 7.6 — the earlier Phase 2 fix had already moved the *fees* and
  *canteen* Razorpay checks into `src/razorpay.js`'s `verifyRazorpaySignature`; this sweep closed
  the remaining three sites. New shared `safeCompare(a, b)` in `src/utils.js`: both sides become
  UTF-8 buffers, **byte** lengths are compared first (a mismatch returns `false` immediately —
  `timingSafeEqual` *throws* on unequal lengths, so without the guard a wrong-length signature
  would turn a 403 into a 500; measuring bytes rather than code units closes the same trap for
  multi-byte strings), and only equal-length buffers reach `crypto.timingSafeEqual`.
  `webhooks.js verifyWebhookSignature` now returns `safeCompare(expected, signature)`;
  `twilio.js` OTP verification uses `!safeCompare(record.otp, otp)` (the attempts counter and
  zod's `.length(6)` boundary still bound guessing); `college-payments.js` no longer duplicates
  the HMAC inline with `!==` — it calls the same constant-time `verifyRazorpaySignature` as
  `fees.js`/`canteen.js`, removing the duplicate rather than re-fixing it. Razorpay's
  `verify` endpoint already went through the shared helper in Phase 2, so every HMAC/OTP
  comparison in the backend is now constant-time. Verification: `tests/timing-safe.test.js`
  (14 tests — `safeCompare` unit: flipped byte false, differing lengths false **without
  throwing**, byte-vs-code-unit multi-byte case, non-string coercion; webhook HTTP: valid ⇒ 200,
  wrong same-length ⇒ 403, tampered body ⇒ 403, wrong-length signature ⇒ **403 not 500**,
  missing header ⇒ 400; OTP HTTP: correct ⇒ token, wrong same-length ⇒ 401 with attempts
  countdown, wrong length ⇒ 400 at the schema; college-payments: correct signature ⇒ 200 +
  payment recorded, wrong signature ⇒ 400 + **no** payment row) + full backend jest
  **22/22, 191/191**.

### SEC-020 — No security audit trail (P3) — fixed in Phase 5.5

- **Affected area:** route layer (`admin-users.js`, `colleges.js`, …).
- **Original description:** `pino` logs requests, but sensitive state changes (gate-pass approval,
  admission status change, user suspension, bulk import, WhatsApp broadcast, payment verification)
  are not recorded as security events. The attendance module already has an immutable audit trail
  (`GET /api/attendance/records/audit`), proving the pattern exists in the codebase.
- **Fixed (Phase 5.5):** the attendance pattern generalised into `backend/src/audit.js` —
  `securityAudit(db, req, { action, targetType, targetId, collegeId, details })` appends one row
  to the new insert-only `security_audit_log` collection (actor id/name/role, ip, user-agent,
  college scope, action, target, small `details` JSON — **never passwords or tokens**).
  Failure semantics mirror the attendance route: the mutation may have committed, but an
  un-loggable one answers 500 ("applied but could not be logged"), never silently drops
  (`securityAuditOr500`).
  * **Covered surface (privilege & identity):** `user.create` (with the temporary-password
    flag), `user.update` (from→to diff of role/status/email/…, so privilege escalation is
    always attributable), `user.toggle_status` (from→to), `user.delete` (keeps the identity of
    the now-gone account), `user.bulk_import` (summary counts), and super_admin-only
    `college.create` / `college.update` (diff) / `college.delete`.
  * **Read side:** `GET /api/admin/audit-log` (`routes/admin-audit.js`) — college_admins see
    their own college's rows (`collegeFilter`), super_admins see everything (narrowable with
    `?college_id=`), filters `?action`/`?target_type`/`?actor_id`, paginated like every list
    (body = plain array, `X-Total-Count` = unpaged total). **GET only, by design** — there is
    no route that could rewrite or erase the trail.
  * **Immutability is gated, not hoped for:** `backend/tests/security-audit.test.js` statically
    scans `src/` for any mutating call on `security_audit_log` (only `insertOne`,
    `find`/`countDocuments` are allowed) and asserts the router exposes GET only. Four indexes
    in `db.js` (college+time, action+time, target, actor+time).
  * **Out of scope, deliberately:** login attempts (a login-attempt log is a separate concern —
    candidate for SEC-017's revocation work), profile self-edits, and operational approvals
    (gate pass, fees, WhatsApp broadcast) whose business flows already carry their own records
    (`attendance_audit_log`, `localshare_audit_logs`, payment documents); extending the trail to
    them is a mechanical `securityAuditOr500` call each.
- **Discovered & fixed while testing:** `admin-users.js` compared
  `String(user.collegeId) !== req.userCollegeId` — but `req.userCollegeId` is the raw DB value
  (an ObjectId), so *every* college_admin edit/suspend/delete answered 403 "You can only edit
  users in your own college". Both sides are now normalised to strings.
- **Verification:** `backend/tests/security-audit.test.js` (11 tests: one attributable row per
  mutation incl. the role-escalation diff; the insert-only static scan; GET-only router; RBAC —
  students/faculty 403, college_admin scoped to own college, super_admin sees all;
  action filter + pagination; credentials never in the log). Backend jest 16 suites / 146 tests
  green.

### SEC-021 — Debug route shipped in production (P3)

- **Affected area:** `frontend/App.tsx` → `/__screenshots`
- **Description:** `ScreenshotTestScreen` is registered unconditionally in the root stack, so the
  screenshot harness ships in release builds.
- **Recommended fix:** register it only when `__DEV__` is true.
- **Verification:** grep the release bundle for the route name.
- **Status:** ✅ resolved in Phase 3.7 — `/__screenshots` route registration **and** the
  profile easter-egg are both `__DEV__`-gated (same change as FUNC-009), so release bundles
  ship neither; dev builds keep the harness.

---

## 4. Verified-good controls (no action needed)

| Control | Evidence |
|---|---|
| Global authentication on `/api` | `app.use('/api', authMiddleware)` in `app.js`; `PUBLIC_PATHS` is an explicit allow-list |
| Webhooks correctly exempted from auth but signature-verified | `app.use('/api', createWebhookRouter(io))` runs **before** `authMiddleware`; `x-razorpay-signature` checked with HMAC-SHA256 |
| Razorpay payment verification | `fees.js` and `college-payments.js` both use `crypto.createHmac('sha256', …)` |
| Privileged-role protection | `admin-users.js`: `router.use(requireRole('college_admin','super_admin'))` + per-route tenant checks + `PRIVILEGED_ROLES` gate on create/update/delete/toggle/bulk-import |
| `collegeId` derived server-side for non-super-admins | `collegeIdOrThrow(req)` ignores client input unless `req.isSuperAdmin` |
| Suspension honoured on every request | `authMiddleware` re-reads the user row and rejects `status === 'suspended'` |
| Helmet security headers | Enabled; responses observed with CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, frame rules |
| No secrets in source control | `.gitignore` covers `.env`; `git ls-files` shows only `.env.example` / `.env.test.example` / `ios/.xcode.env` tracked; `frontend/.env` holds only a backend URL and a **public** Razorpay key id |
| Secrets never logged | `pino-http` logs full request headers, but since Phase 7.7 every logger passes the shared `redact` config (`backend/src/logRedaction.js`): `req.headers.authorization`, `req.headers.cookie`, `req.headers["x-razorpay-signature"]`, `res.headers["set-cookie"]` are censored and `res.headers.location` keeps only its token-free path; `tests/log-redaction.test.js` asserts a live token never reaches captured log output |
| Password hashing | `bcrypt` with `SALT_ROUNDS = 10` |
| Input validation on several public endpoints | Zod schemas in `twilio.js` (phone/OTP/message shape) |
| CORS/Razorpay env names documented | `backend/.env.example` |

> **Resolved (Phase 7.7):** `pino-http` used to log full request headers, including
> `authorization: Bearer <jwt>` — **397 leaking lines in a single full test run** — and the
> Google OAuth redirect (`routes/auth.js` sends `?token=<jwt>`) put a fresh token into the
> logged `res.headers.location`. Both logger creation sites (`src/app.js`,
> `src/server.js`) now pass the shared redaction config from `src/logRedaction.js`; pino
> children inherit the parent's redaction stringifiers, so pino-http's `req`/`res` bindings
> are covered without touching the `pinoHttp()` call. `tests/log-redaction.test.js`
> (5 tests) captures the app's real log output and asserts the token/cookie never appear,
> the webhook signature header is censored, and the redirect keeps its query-free target.

---

## 5. Explicit non-findings (checked, not a problem)

| Checked | Result |
|---|---|
| Cross-tenant leaks in the *majority* of modules | Across 31 route files / 363 route definitions: `collegeFilter(` **421** refs, `requireCollegeAccess` **103**, `collegeIdOrThrow(` **9**, `requireRole(` **139**. Strongest scoping: `attendance` (76 `collegeFilter`), `academics` (48), `campus` (40), `exam-prep` (26), `mentorship` (29) |
| Broken frontend→backend wiring | 129 static + 74 template API calls; only `/api/exam-prep/quizzes/` differs by a trailing slash, which Express accepts (non-strict routing) |
| Client-supplied `collegeId` | Used in only `admin-users.js` (4) and `auth.js` (3); in `admin-users.js` it is honoured **only** when `req.isSuperAdmin` |
| Mass-assignment on users | `admin-users.js` builds `doc` from an explicit field list, not `req.body` spread |
| Secrets in reports | This document and all Phase 1 docs contain environment variable **names** only |
| Destructive testing | None performed |

---

## 6. Risk notes for later phases

1. **`SEC-005` requires a data migration** (backfill `collegeId` onto `admission_applications`).
   Without it, tenant filtering would return nothing. Stop and confirm before writing it.
2. **`SEC-008` changes the gate-pass QR format** if entropy is increased — existing printed QR
   codes would need a compatibility window.
3. **`SEC-012` activates `proxy-addr`** — upgrade `proxy-addr` **before** setting `trust proxy`,
   otherwise the critical advisory becomes reachable.
4. **`SEC-009` touches sign-in behaviour** — a product decision, not a purely technical one.
5. **`SEC-014`** may be a non-issue if `CORS_ORIGINS` is already set in the Render dashboard;
   verify in the environment before changing code. **(Done in Phase 7.2 — could not be read
   from the repo (`render.yaml` uses `sync: false`), so the code now enforces it: production
   refuses to start with an empty value. Check the dashboard value before the next deploy.)**

---

## 7. Limitations

- No dynamic or authenticated API testing was executed against a running instance with real data;
  findings are from source review plus isolated reproduction (`FUNC-001` harness).
- Production configuration (`CORS_ORIGINS`, `JWT_EXPIRES_IN` actual value, `NODE_ENV`) could not be
  read from the repository and must be confirmed in Render.
- Client-side security (root detection, certificate pinning, backup rules in `AndroidManifest.xml`)
  was not audited in this phase.
- Screen-level visual accessibility (contrast ratios) is deferred to Phase 6 — static analysis
  cannot measure it reliably.
