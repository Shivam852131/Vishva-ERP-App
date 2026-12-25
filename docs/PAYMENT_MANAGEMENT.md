# Vishva ERP — Multi-College Razorpay Payment Management

> Phase 9 deliverable (executed 2026-11-06 → 2026-11-10). This document is
> the reference for **how money moves in Vishva ERP**: which Razorpay account
> is used, by whom, in which order, and what an operator has to do.
>
> It replaces the scattered knowledge that used to live in
> `docs/TECH_STACK.md` §4 and the source comments. Nothing here is
> aspirational — every statement describes code that is committed and gated.

---

## 1. The one rule

> **College fee money never touches Vishva Technologies' Razorpay account.**

There are exactly **two** Razorpay accounts in this system, and they never
mix:

| Account | Where the keys live | What it pays for | Who configures it |
|---|---|---|---|
| **College account** (one per college) | `payment_configs` collection, encrypted at rest | Student **fee** payments, canteen wallet top-ups | The college's own `college_admin` (or a `super_admin` on their behalf) |
| **Platform account** (Vishva Technologies) | `PLATFORM_RAZORPAY_KEY_ID` / `_SECRET` / `_WEBHOOK_SECRET` env vars | **Vishva ERP subscriptions** only (`/api/subscription/*`) | Platform operator (Render dashboard) |

A college fee order is created with **that college's** `keyId`/`keySecret`
(`getCollegePaymentConfig(collegeId)` → `payment_configs`, decrypted inside
the request). The platform keys are read in exactly two places:
`backend/src/routes/fees.js` (the `/subscription/*` routes) and
`backend/src/routes/webhooks.js` (the fallback secret for webhook events
that carry **no** college note — i.e. platform subscription events).

`grep -n "PLATFORM_RAZORPAY" backend/src` → the only hits are those two
files. If a new feature needs money, the first question is *whose account
pays?* — and if it is a college's, the answer is always "read the college's
config", never an env var.

---

## 2. Credential storage

`payment_configs` (one document per college — unique index on `collegeId`,
`backend/src/db.js`):

| Field | Storage | Notes |
|---|---|---|
| `collegeId` | plain | tenant key |
| `provider` | plain | `'razorpay'` (the field exists so a second provider can be added without a migration) |
| `mode` | plain | `'test'` \| `'live'` |
| `keyId` | plain | **public** by design — the checkout needs it; it is not a secret |
| `keySecret` | **AES-256-GCM** | `backend/src/encryption.js`, key derived from `MASTER_ENCRYPTION_KEY` (PBKDF2-SHA512, 100k iterations, per-ciphertext salt + IV) |
| `webhookSecret` | **AES-256-GCM** | optional; per-college webhook HMAC secret |
| `status` | plain | `'active'` \| `'inactive'` \| `'error'` — `inactive` = collection paused (keys kept) |
| `lastVerifiedAt` | plain | stamp of the last live connection test |

Rules that hold everywhere:

- The raw `keySecret` is **never** returned by any endpoint. `GET
  /payment-config` and the super-admin list return a *kind prefix* mask
  (`rzp_test…****`) — the old mask also exposed the last 4 characters,
  which was a brute-force fingerprint and was removed in Phase 9.1.
- Secrets are decrypted **inside** the request that needs them
  (`getCollegePaymentConfig`, `getCollegeConfig`, `testCollegePaymentConfig`)
  and are never logged. `backend/src/logRedaction.js` censors
  `x-razorpay-signature` and `authorization` in the log stream.
- Configuration changes are written to `security_audit_log`
  (`payment_config.save` / `.verify` / `.delete` / `.toggle`,
  `payment_refund.initiate`) with **no** secret material in `details`.

---

## 3. Money flows

### 3.1 Student pays a fee

```
POST /api/fees/pay            { feeId }
  ├─ fee loaded with collegeFilter(req) + student-ownership check
  ├─ college = fee.collegeId (the fee's college, not the caller's guess)
  ├─ config = getCollegePaymentConfig(college)  →  null ⇒ 400 "not configured"
  ├─ Razorpay order created with THAT college's keys
  │     notes: { feeId, collegeId, feeType }   ← the college rides the note
  └─ { orderId, amount, currency, keyId }      ← keyId is public, by design

(frontend) src/razorpay.ts opens Checkout with order.key_id
            (native: external browser + `openedExternal` — the client then
             cannot supply a signature, so the webhook is the source of truth)

POST /api/fees/verify         { feeId, razorpayOrderId, razorpayPaymentId, razorpaySignature }
  ├─ fee re-loaded with collegeFilter + student-ownership check
  ├─ fee.razorpayOrderId must match the submitted order (Phase 9.1)
  ├─ signature = HMAC(orderId|paymentId) with the college's keySecret,
  │             compared with crypto.timingSafeEqual
  ├─ claimPayment(paymentId)  → exactly-once (Phase 9.1)
  └─ fee → paid, fee_payments row, payment_receipts row, notification,
         socket `fees:update` + `payments:update`
```

The **webhook** is the safety net for the native flow (the client cannot
sign there):

```
POST /api/webhooks/razorpay   (mounted BEFORE authMiddleware, raw body)
  ├─ body is ALWAYS JSON.parsed from the raw buffer (Phase 9.1 fixed a
  │  Buffer-parse bug that silently no-op'd every production webhook)
  ├─ college = notes.collegeId → that college's webhookSecret ONLY
  │  (no platform-secret fallback for college events — Phase 9.1)
  ├─ HMAC(body, secret) verified with safeCompare (constant time)
  ├─ every accepted event is logged to `webhook_logs`
  ├─ claimPayment(paymentId) → replays and verify/webhook races cannot
  │  double-record a payment
  └─ payment.captured → fee paid / wallet credited / subscription activated
     payment.failed   → the payer is notified
     refund.*         → refund state updated on fee_payments
```

### 3.2 Canteen wallet top-up

`POST /api/canteen/wallet/topup` (order) → `POST /api/canteen/wallet/topup/verify`
(signature) **or** the `canteen_wallet_topup` webhook branch. The credit is
claimed atomically (`wallet.js`: `updateOne({orderId, status:'created'})`),
so the two paths can never both credit. The amount always comes from the
stored `wallet_topup_orders` record, never from the client.

### 3.3 Refund

```
POST /api/fees/:feePaymentId/refund   { amount?, reason? }   (college_admin/super_admin)
  ├─ payment loaded with collegeFilter → another college's payment is 404
  ├─ refundable only when status is captured/completed and no refund yet
  │  (an already-refunded payment is reported, never re-issued)
  ├─ refund issued with the PAYMENT'S OWN college keys
  ├─ fee_payments: refundId, refundAmount, refundStatus, refundReason, refundedAt
  ├─ audit row `payment_refund.initiate` + student notification
  └─ refund.processed / refund.failed webhooks finish the state machine
```

The **fee obligation is not reversed**: `fees.status` stays `'paid'`. A
refund settles money; it does not re-open the debt. Re-opening a fee is a
separate, explicit business action (not implemented — see §7).

### 3.4 Platform subscription

`POST /api/subscription/create-order` → `POST /api/subscription/verify`
(platform keys) **or** the `erp_subscription` webhook branch (Phase 9.5) —
so a plan still activates when the client never gets to call verify.
Subscription rows are stored separately from fee payments; they never
appear in a college's fee ledger.

---

## 4. Roles

| Capability | Who | Guard |
|---|---|---|
| Manage own college's Razorpay keys | `college_admin` | `requireRole('college_admin','super_admin')` + `getCollegeId` resolves **the caller's** college |
| Pause / resume own college's collection | `college_admin` | `POST /api/payment-config/toggle` |
| Manage **any** college's gateway | `super_admin` | `/api/admin/payments/*` — every route `requireRole('super_admin')` |
| Read another college's transactions | `super_admin` only | `?college_id=` target; `college_admin` cannot widen scope |
| Create / verify a payment | `student`, `college_admin` | `super_admin` deliberately cannot transact on a college's behalf |
| Refund | `college_admin`, `super_admin` | college-scoped |
| Settlement report | `college_admin`, `super_admin` | college-scoped |

`requireRole` has **no implicit super-admin bypass** — every list names
`super_admin` explicitly (`backend/src/auth.js`).

---

## 5. API surface (Phase 9 additions)

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/api/payment-config` | college_admin, super_admin | own (or targeted) college's config, masked |
| POST | `/api/payment-config` | college_admin, super_admin | save/update keys (secret optional on update) |
| POST | `/api/payment-config/verify` | college_admin, super_admin | live test connection, stamps `lastVerifiedAt` |
| POST | `/api/payment-config/toggle` | college_admin, super_admin | pause/resume collection (keys kept) |
| DELETE | `/api/payment-config` | college_admin, super_admin | remove the config |
| GET | `/api/admin/payments/colleges` | super_admin | every college + gateway status, `?search=`, `?status=` |
| GET | `/api/admin/payments/colleges/:id` | super_admin | detail: config, metrics, webhook log, config audit |
| POST | `/api/admin/payments/colleges/:id/toggle` | super_admin | enable/disable a college's gateway |
| POST | `/api/admin/payments/colleges/:id/verify` | super_admin | live test connection for a college |
| DELETE | `/api/admin/payments/colleges/:id/config` | super_admin | remove a college's config |
| POST | `/api/fees/:feePaymentId/refund` | college_admin, super_admin | full/partial refund |
| GET | `/api/fees/reports/settlement` | college_admin, super_admin | gross / refunded / net (`?from=`, `?to=`) |
| GET | `/api/fees/receipts/:id/pdf` | owner, same-college admin | receipt PDF (pdfkit) |

---

## 6. Operator runbook

**Configure a college (college admin):** Payment Settings screen → paste
Key ID + Key Secret → *Save & Connect* → *Test Connection* (a live
`GET /v1/payments` with that college's keys) → switch to **Live** mode when
the account is verified.

**Razorpay dashboard webhook (per college):** point the dashboard at
`https://<backend>/api/webhooks/razorpay`, event `payment.captured`,
`payment.failed`, `refund.processed`. The secret in the dashboard must match
the college's **webhook secret** stored in its `payment_configs` row.

> Each college sets its own webhook secret in the Razorpay dashboard and
> stores it in Vishva ERP. The platform secret
> (`PLATFORM_RAZORPAY_WEBHOOK_SECRET`) only signs events that carry **no**
> college note — i.e. Vishva ERP subscription payments.

**Rotate a college's keys:** Payment Settings → enter the new Key ID and
Secret → Save. The secret is re-encrypted on write; the old ciphertext is
overwritten (no history of past secrets is kept, by design).

**Pause collection for a college:** Super Admin → Payment Gateways → the
college → *Disable* (or the college's own Payment Settings → *Pause*).
Students get "Payment gateway not configured" instead of a failed payment;
the keys stay intact.

**Reconcile:** Super Admin → Payment Gateways → college → *recent webhooks*
and the settlement report; the ledger view is gross − refunds = net.
Razorpay's own settlement/payout figures live in the **college's** Razorpay
dashboard (money settles to the college's bank account) — see §7.

---

## 7. Known limitations (honest list)

1. **Razorpay Partner (X) integration is NOT available in this
   deployment.** Partner onboarding (Add/Invite Customer, merchant KYC
   status, connected-merchant management, OAuth instead of manual
   API keys) requires an approved Razorpay **Partner** account and its
   OAuth flow; this project has no Partner credentials, no Partner SDK and
   no Partner endpoints, so none of it is implemented and **none of it is
   faked**. The extension point is reserved: `payment_configs.provider`
   already carries `'razorpay'`, so a Partner-backed provider can be added
   as a second provider without a data migration. Until then, each college
   supplies its own Razorpay account keys and the platform cannot see the
   college's KYC state.
2. **Settlement is ledger-computed.** `GET /api/fees/reports/settlement`
   summarises `fee_payments` (gross / refunded / net). Razorpay's
   authoritative settlement/payout data needs settlement API access
   (Partner tier), so bank-level reconciliation stays in the Razorpay
   dashboard.
3. **Canteen wallet top-ups cannot be refunded yet.** A wallet credit has
   no `fee_payments` row, so the refund route (which targets a fee
   payment) does not cover it. Reversing a wallet credit is a ledger
   decision, not yet a gateway refund.
4. **A refund does not re-open the fee.** `fees.status` stays `'paid'`
   after a refund; re-opening a fee is a separate product decision.
5. **Razorpay Partner OAuth** (letting a college authorise Vishva ERP
   instead of pasting keys) is unavailable for the reason in (1).

---

## 8. Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `MASTER_ENCRYPTION_KEY` | backend | encrypts `payment_configs.keySecret` / `webhookSecret` (AES-256-GCM). **Rotating it invalidates every stored college secret** — re-save the college keys after a rotation. |
| `PLATFORM_RAZORPAY_KEY_ID` | backend | platform account key id (subscriptions only) |
| `PLATFORM_RAZORPAY_KEY_SECRET` | backend | platform account secret (subscriptions only) |
| `PLATFORM_RAZORPAY_WEBHOOK_SECRET` | backend | signs webhook events that carry no college note |
| `APP_RAZORPAY_KEY_ID` | frontend | public fallback key id only; the real per-college key arrives with each order |

The legacy `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET`
names in `backend/.env.example` and `backend/render.yaml` are **dead** — no
code reads them (verified by grep). They can be deleted from the dashboard;
Phase 9.6 notes them as cleanup candidates rather than touching a live
deployment's variables.

---

## 9. Tests that protect this system

| Suite | Protects |
|---|---|
| `backend/tests/payment-security.test.js` (16) | webhook parse + fail-closed secret, exactly-once recording, verify order binding + ownership, server amount authority, `GET /fees` scoping, config resolution/masking/update/audit |
| `backend/tests/payment-admin.test.js` (13) | super-admin gateway management RBAC + list/detail/toggle/verify/delete, college-admin own-college toggle, super targeting of history/stats |
| `backend/tests/payment-refund.test.js` (8) | refund initiation, partial amounts, idempotency, validation, RBAC/cross-college, audit, refund webhooks |
| `backend/tests/payment-reports.test.js` (7) | settlement math + tenant isolation, receipt PDF access control, subscription activation via webhook |
| `backend/tests/payment-accounts.test.js` (7) | **which account each flow uses**: college A's order carries college A's credentials (captured from the outbound Basic header), college B's carries B's, the subscription order carries the **platform** credentials, a student cannot verify with another college's secret, invalid credentials are rejected and the config is marked `error` |
| `backend/tests/timing-safe.test.js` (14) | constant-time webhook HMAC + shared Razorpay verifier |
| `backend/tests/security-audit.test.js` | `security_audit_log` stays insert-only (now also covers the payment-config actions) |

---

## 10. Where the code lives

| File | Role |
|---|---|
| `backend/src/routes/payment-config.js` | college-admin config CRUD + toggle + shared `testCollegePaymentConfig` / `maskKey` / `getCollegePaymentConfig` |
| `backend/src/routes/admin-payments.js` | super-admin gateway management (`/api/admin/payments/*`) |
| `backend/src/routes/fees.js` | fee order/verify, refunds, settlement report, receipt PDF, subscriptions |
| `backend/src/routes/college-payments.js` | the second (legacy) fee-payment surface, now with server amount authority + claim gating |
| `backend/src/routes/webhooks.js` | Razorpay webhook (raw body, fail-closed secret, `webhook_logs`, claim, refund + subscription branches) |
| `backend/src/paymentIdempotency.js` | `claimPayment()` — the exactly-once primitive |
| `backend/src/encryption.js` | AES-256-GCM at-rest encryption for college secrets |
| `backend/src/razorpay.js` | shared constant-time signature verifier |
| `backend/src/wallet.js` | atomic wallet credit claim |
| `frontend/app/(super_admin)/payment-gateway.tsx` | super-admin gateway screen |
| `frontend/app/(college_admin)/payment-settings.tsx` | college-admin settings (keys, test, pause, webhook URL) |
| `frontend/app/(college_admin)/payments.tsx` | fee ops + Refunds tab + live gateway banner |
| `frontend/app/(college_admin)/reports.tsx` | settlement card in the finance tab |
| `frontend/app/fees.tsx` | student/parent payments + receipt PDF download |
