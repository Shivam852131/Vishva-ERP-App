# Vishva ERP — Security Hardening Record (Phase 10)

> Executed 2026-11-09 → 2026-11-11. This is the record of the defensive
> hardening pass: what was reviewed, what was found, what was fixed, what
> was deliberately left alone, and what only the owner can do.
>
> **Method:** static review of the whole tree (backend, frontend, Android,
> iOS, CI, deploy config) by four independent read-only passes, followed by
> **reproduction with ordinary API calls from a test client**. Nothing was
> exploited, no attack tooling was run, no live system was touched, and no
> secret value was ever printed or copied into a commit.

---

## 1. What was reviewed

| Area | Scope |
|---|---|
| Backend | every route in `backend/src/routes/**`, the auth layer, the payment/webhook layer, the AI + upload guards, `db.js`, `server.js`, the seed scripts |
| Frontend | every screen and helper under `frontend/app/**` and `frontend/src/**` (token storage, the read cache, all three WebViews, the Razorpay client, deep links) |
| Mobile platform | Android manifest + backup rules + Gradle signing, iOS Info.plist + privacy manifest + signing config |
| Repository / CI | `.gitignore`, the tracked-file inventory, the four workflows, dependency audit output |
| Deploy | `backend/render.yaml`, `backend/docker-compose.yml`, the environment-variable names |

## 2. Findings that were fixed

### P0 — critical (exploitable by an authenticated user of any college)

| # | Finding | Fix |
|---|---|---|
| P0-1 | **`backend/prisma/seed-atlas.js` was TRACKED with the MongoDB Atlas host, user and password hardcoded** — every clone carried a read/write path to the production cluster (student PII, attendance, biometric profiles, and the encrypted Razorpay secrets of every college) | credentials read from `ATLAS_HOSTS` / `ATLAS_USER` / `ATLAS_PASS` / `ATLAS_REPLICA_SET`; the script refuses to run without them. **The old credential is still in the git history and MUST be rotated** (§4) |
| P0-2 | **Privilege escalation through a legacy role alias** — the privilege guards compared the raw role string against `{college_admin, super_admin}` while `auth.js` accepted the legacy alias `superadmin` as a super admin, so a college_admin could mint a platform super admin with one request | `canonicalRole()` normalises the aliases in one place (`src/auth.js`); every guard compares and stores the canonical name; an unknown role is rejected with 400 |
| P0-3 | **Cross-tenant write** — `academic-structure.js` accepted `req.body.college_id` from ANY caller, so a college_admin could write a session/programme/subject into another tenant (and clear that tenant's `isCurrent` flag) | only a super admin may target another college now |
| P0-4 | **The tenant filter failed OPEN** — `collegeFilter()` returned an empty filter for an account with no college, i.e. "no tenant restriction at all"; and the admin UI created exactly such accounts (it sends the college *name*, which the backend ignored) | the filter now matches nothing; a new account must belong to a resolvable college (the resolver accepts the name the UI sends, trying the unique code first) |

### P1 — high

| # | Finding | Fix |
|---|---|---|
| P1-1 | **The OTP was echoed in the response** whenever `NODE_ENV !== 'production'`; `/auth/send-otp` is PUBLIC, so any such deployment handed the code for ANY phone number to whoever asked — a complete account-takeover primitive | the disclosure is opt-in (`ALLOW_DEV_OTP=true`) and OFF by default |
| P1-2 | **The OTP rate-limit key used the raw body value** while the route normalises to the last 10 digits, so four spellings of one number were four buckets; and the IP never entered the key, so one IP could trigger 300 paid messages a minute | the key is the normalised number, plus a per-IP limiter (20 / 15 min) |
| P1-3 | **The phone→account lookup was not tenant-scoped** and picked an arbitrary match when a number existed in two colleges (signed into an arbitrary tenant, with that account's role) | an ambiguous number is refused with 409 |
| P1-4 | **The attendance QR code was returned to students** — the code IS the proof of presence, so any student could check in from anywhere | the code is returned to staff only |
| P1-5 | **A faculty export without a course id returned every attendance record of the college** | scoped to the courses that member teaches |
| P1-6 | **A parent could read any student's attendance and file leave requests for any student** | the ward must be linked to that parent account |
| P1-7 | **Cross-tenant chat** — the receiver was taken on trust, so anyone could post into any other user's socket room | the receiver must be in the caller's college |
| P1-8 | **Cross-tenant live-class write** — the meeting link could be overwritten by a college_admin of another college (and broadcast into that tenant's room) | read and write are college-scoped |
| P1-9 | **Five DELETE handlers deleted by bare `_id`** (timetable slots, assignments, notes, exams, question-bank items) while their sibling PUT handlers pre-checked the tenant | all five carry the tenant predicate |
| P1-10 | **Self-service hostel allocation** — only the tenant gate, so any student could self-allocate a bed and corrupt the occupancy counter | allocation is an administrative act, with a capacity check |
| P1-11 | **Any student could issue a library book to an arbitrary user id** | issuing is a staff action, and the target must be in the college |
| P1-12 | **Another college's students' skill ratings and scores were readable** (the skill rows had no tenant predicate while the three sibling collections did) | the read is tenant-scoped |
| P1-13 | **The email was not unique on update** — the email is the identity key that login and Google sign-in both match on, so a college_admin could point a victim account at an address they controlled and then claim it | the address must be free (409), the account must change its password, and its sessions are invalidated |
| P1-14 | **The bulk import was unbounded** (~100k rows, one bcrypt each — a single-request DoS from a college-level admin) | capped at 2 MB / 2 000 rows |

### P2 — hardening

| # | Finding | Fix |
|---|---|---|
| P2-1 | **5xx messages were not masked** in the `sendError(res, e.message, 500)` form (56 sites) — raw driver internals (index names, hostnames) reached the client | every 5xx is masked in production; an explicitly public message can opt out |
| P2-2 | **User input used as a Mongo `$regex`** in three routes — `.*` widened a search to the whole college; a catastrophic pattern ran on the Mongo server | `escapeRegex()` at every site |
| P2-3 | **Outbound calls had no timeout** — a hung Razorpay or LLM provider parked the request handler indefinitely | `AbortSignal.timeout` on every Razorpay and provider call |
| P2-4 | **The webhook shared the human-traffic rate-limit bucket** (Razorpay's egress IP) — a dropped confirmation leaves a fee unpaid | the webhook router is mounted before the global limiter |
| P2-5 | **`trust proxy` was unbounded** — a large `TRUST_PROXY_HOPS` made `req.ip` attacker-controlled and bypassed every IP limiter | clamped to [0, 3] |
| P2-6 | **The production database name fell back to `'test'`** when `MONGODB_DB` was unset | required in production |
| P2-7 | **The Cloudinary folder was client-controlled** — assets could be filed under another college's prefix | the caller's sub-folder is sanitised and always nested under their own college |
| P2-8 | **The LocalShare join code used `Math.random()`** over a 32⁴ space — it is the credential for a live class | CSPRNG, 6 characters |
| P2-9 | **The selfie payload was unbounded** (≈7.5 MB into the face-api worker) | bounded (2 MB) and structurally validated before the ML worker |
| P2-10 | **21 tenant-scoped collections had no index** — every hot-path query was a full collection scan | the indexes were added |
| P2-11 | **The session token was written in plaintext** when the Keychain failed; the **profile PII** stayed in plaintext always | in-memory-only fallback; the profile moved into the secure store |
| P2-12 | **The read cache survived a session change** — the next account could be served the previous account's response | the cache is cleared on login/register/sign-in/logout |
| P2-13 | **The meeting WebView accepted any origin** with camera/mic already granted | the origin is pinned |
| P2-14 | **The Google sign-in callback matched by string prefix** (`vishvaerp://auth.evil…` also matched) | parsed as a URL; scheme AND host must match; the flow is host-restricted |
| P2-15 | **The LocalShare WebView had a wildcard origin and file access** | both removed |
| P2-16 | **The demo payment short-circuit was live in release builds** | DEV-only |
| P2-17 | **Server URLs were opened with `Linking.openURL` unchecked** (`intent://`, `file://` also accepted) | an allowlist (https/http/tel/sms/mailto) |
| P2-18 | **Android's `dataExtractionRules` pointed at the wrong schema** and was therefore ignored on API 31+ | separate, correct documents; databases/prefs/files excluded |
| P2-19 | **iOS: local networking allowed, empty location prompt, deprecated `voip` mode, no file protection, empty privacy manifest** | all five fixed |
| P2-20 | **CI had no `permissions`, persisted the token, and its release gates were `|| true`**; a release build fell back to the **public debug keystore** | scoped permissions, `persist-credentials: false`, real gates, a release keystore is now REQUIRED and the artefact signature is verified |
| P2-21 | **No secret scanning, no Dependabot, credential filenames not ignored, a stale production bundle tracked** | gitleaks workflow, dependabot, a fuller `.gitignore`, the bundle untracked |
| P2-22 | **docker-compose published two PostgreSQL ports with a hardcoded password** for a database the app does not even use | password from the environment, no published ports |

## 3. Deliberately NOT changed (and why)

| Item | Decision |
|---|---|
| **Self-registration as faculty** | A product feature (the login screen offers student / faculty / parent). Removing it would break a working flow. The dangerous part was the over-broad faculty access, and that was fixed instead (attendance export, assignment grading). The residual risk — anyone can create a faculty account — is documented, with invite-only faculty as the recommended follow-up. |
| **R8 / minification in the release build** | It is off today (`enableProguardInReleaseBuilds = false`) and the release notes claimed otherwise; the notes are corrected. Turning it on needs keep-rules for RN + Jitsi + Reanimated + Amplitude and a **device pass** we cannot run from here — a broken release build is worse than an un-obfuscated one. |
| **Razorpay Partner (X) onboarding / OAuth** | Needs an approved Razorpay **Partner** account and its OAuth flow; this deployment has no Partner credentials, SDK or endpoints. Not implemented, not simulated. The extension point (`payment_configs.provider`) is reserved. |
| **Wallet-credit refunds** | A wallet top-up has no `fee_payments` row; reversing a wallet credit is a ledger decision, not a gateway refund. Documented in `PAYMENT_MANAGEMENT.md` §7. |
| **Cluster-wide rate-limit store** | `express-rate-limit`'s in-process store multiplies the effective limits per worker. The fix needs a shared store (`rate-limit-mongo`) or a single-process deployment — an infrastructure decision. |
| **iOS signing / entitlements** | Needs an Apple Developer team, an App ID and a provisioning profile. The `aps-environment` entitlement and `Apple Distribution` identity are recorded as operator actions (§4). |
| **The production database name** | Renaming it needs a coordinated cutover with the running service; the code now FAILS FAST if `MONGODB_DB` is unset, and the rename is an operator action. |

## 4. Operator actions (these cannot be done from the code)

1. **Rotate the MongoDB Atlas credential.** The old user/password are in the git history (commit `5a81656`, file `backend/prisma/seed-atlas.js`). Rotate in the Atlas console, then purge the history:
   `git filter-repo --path backend/prisma/seed-atlas.js --invert-paths` (or BFG), force-push, and **rotate again** afterwards.
2. **Register the release signing key with the repository secrets**: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Until they exist, `android-release.yml` **fails** — that is intentional (it used to publish debug-key-signed artefacts).
3. **Set `ALLOW_DEV_OTP` ONLY on a local/staging box** that talks to a non-production database. In production it must stay unset.
4. **Rename the production database** away from `test` and set `MONGODB_DB` accordingly (the code now fails fast if it is missing).
5. **Set `TRUST_PROXY_HOPS`** to the real number of proxies (1 behind Render). It is clamped to [0, 3]; use `0` if the service is exposed directly.
6. **iOS**: set `DEVELOPMENT_TEAM`, `CODE_SIGN_STYLE = Automatic`, `CODE_SIGN_IDENTITY[sdk=iphoneos*] = "Apple Distribution"` in the Release configuration, and add an entitlements file with `aps-environment` (push) and the Keychain access group.
7. **Review the `payment_configs` rows** of every college and confirm each one has its own Razorpay account (the design requires one account per college; the audit confirmed no college fee path uses a global key).

## 5. The gates that now protect this

| Gate | Protects |
|---|---|
| `backend/tests/security-hardening.test.js` (16) | role-alias escalation, unknown roles, the fail-closed tenant filter, cross-tenant academic writes, email uniqueness + session invalidation, college resolution, import caps, the credential-free seed scripts |
| `backend/tests/security-hardening-2.test.js` (12) | OTP disclosure, OTP limiter keying, ambiguous phone, the QR secret, cross-college delete/chat/live-class, self-allocation, book issuing, faculty export, parent ward, |
| `backend/tests/security-hardening-3.test.js` (13) | 5xx masking, `escapeRegex`, the selfie bound, and the repository/CI hygiene checks |
| `backend/tests/payment-*.test.js` (44) | the payment system itself (Phase 9) |
| `frontend/tests/secure-token.test.tsx` | the in-memory-only token fallback and the secure profile |
| `frontend/tests/client-security.test.ts` (26) | the **client** invariants of this pass: no plaintext token write, the secure profile, the cache clear on every session change, no wildcard WebView origin, the pinned meeting host, the sign-in callback matched on scheme **and** host, the DEV-only demo payment, the openURL scheme allowlist, the Android backup rules, the iOS ATS/privacy configuration, and no credential material in the client sources. It found a real gap on its first run (the Google sign-in WebView had no explicit allowlist, so the library default `['http://*','https://*']` applied) |

## 6. Residual risks (accepted, documented)

- Anyone can register a **faculty** account (product decision) — mitigated by the scoped faculty access, but invite-only faculty is the right follow-up.
- The release APK is **not** minified (see §3).
- The **iOS** build cannot be produced for distribution until the signing team is set up (§4).
- The **frontend** bundle still carries the public key-id fallback (`APP_RAZORPAY_KEY_ID`); it is a public identifier, and the real per-college key arrives with every order.
- The **payment** system's Partner (X) capabilities remain unavailable (§3).
