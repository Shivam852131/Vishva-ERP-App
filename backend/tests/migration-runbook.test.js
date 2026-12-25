// ARCH-001 (Phase 7.9) — the tenant-backfill runbook cannot be gutted.
//
// docs/MIGRATION_RUNBOOK.md is the deliverable for "no backend migration
// tooling for a schemaless store": the procedure itself is the tool, so this
// gate keeps its required sections present. It deliberately does NOT run
// anything against the database — it asserts that the document still carries
// every safety-critical part of the procedure.

const fs = require('fs');
const path = require('path');

const RUNBOOK = path.join(__dirname, '..', '..', 'docs', 'MIGRATION_RUNBOOK.md');

const doc = fs.readFileSync(RUNBOOK, 'utf8');

describe('ARCH-001 migration runbook gate (Phase 7.9)', () => {
  it('exists and keeps the full procedure: measure, batch, verify, rollback, checklist', () => {
    expect(doc.length).toBeGreaterThan(4000);

    // §1 measure (dry run) before writing
    expect(doc).toMatch(/## 1\. Measure first/);
    expect(doc).toContain('$exists: false'); // the not-yet-migrated filter
    // §3/§3b bounded batches, not one giant updateMany
    expect(doc).toContain('bulkWrite');
    expect(doc).toContain('1000');
    // §4 verification: nothing left behind + tenant index
    expect(doc).toMatch(/## 4\. Verification/);
    expect(doc).toContain('countDocuments');
    expect(doc).toContain('getIndexes');
    // §2/§4 rollback material for value-changing backfills
    expect(doc).toContain('$out'); // pre-image collection
    expect(doc).toContain('$unset'); // additive-field rollback
    // §7 checklist the change ticket copies
    expect(doc).toMatch(/## 7\. Checklist/);
  });

  it('keeps the tenant-specific safety rules (fail-closed, idempotent, audit-trail immutability)', () => {
    // fail-closed direction check against this codebase's equality scoping
    expect(doc).toContain('collegeIdOrThrow');
    expect(doc).toMatch(/fail-closed/i);
    // idempotency: re-running a partial run must resume, never double-write
    expect(doc).toMatch(/idempotent/i);
    // audit trails are never backfilled (SEC-020 contract)
    expect(doc).toContain('security_audit_log');
    expect(doc).toMatch(/insert-only/i);
    // never from client input, $set only, no updatedAt bump
    expect(doc).toMatch(/Never backfill from client input/);
    expect(doc).toContain('$set` only');
  });

  it('grounds itself in this codebase (index mechanism, zero-default precedent)', () => {
    // indexes come from the startup table in backend/src/db.js
    expect(doc).toContain('backend/src/db.js');
    expect(doc).toContain('createIndexes');
    // SEC-017 (7.4) precedent: absence == zero needs no backfill
    expect(doc).toContain('tokenVersion');
    expect(doc).toMatch(/zero-default/i);
    // backfill first, feature that requires it ships after
    expect(doc).toMatch(/ships \*\*after\*\* this run/);
    // self-references its own gate so the pairing is discoverable
    expect(doc).toContain('migration-runbook.test.js');
  });
});
