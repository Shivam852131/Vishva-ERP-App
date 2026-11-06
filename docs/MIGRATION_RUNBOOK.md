# Migration runbook — tenant-field backfills (ARCH-001)

**Finding:** ARCH-001 (P2) — *no backend migration tooling for a schemaless store;
tenant-field backfills are manual.*
**Closed in:** Phase 7.9 · **Gate:** `backend/tests/migration-runbook.test.js`
(this document must keep every procedural section below — the test fails if one
is removed).

The backend stores data in MongoDB with **no schema enforcement**: new fields are
introduced by deploying code that reads/writes them, and existing documents only
gain the field through an explicit backfill. The dangerous case is a **tenant
field** (`collegeId`) — a collection left with a mix of stamped and unstamped
documents can expose one college's rows to another, or silently drop rows from
every view.

This runbook is the procedure for that backfill. It is deliberately copy-pasteable:
every snippet runs in `mongosh` against the application database.

---

## 0. Ground rules

1. **A missing tenant field must fail closed, not open.** Before backfilling,
   check the *direction* the queries run in this codebase: routes scope reads with
   an **equality** filter (`collegeId: req.userCollegeId` via `collegeFilter` /
   `collegeIdOrThrow` in `backend/src/routes/*`). Documents *without* the field
   simply don't match the equality — they are **excluded** (fail-closed), not
   leaked. Only if you are about to introduce `$ne` / `$or` / `$not` semantics on
   the tenant field do missing fields become a leak risk. Never ship a query in
   that shape before the backfill has run.
2. **Never backfill from client input.** The tenant id comes from the server's own
   data (`collegeIdOrThrow` ignores client-supplied college ids — SECURITY_AUDIT
   §4). A backfill derives it the same way: from stored relationships, or a
   constant for a single-tenant deployment.
3. **Never mutate audit trails.** `security_audit_log` (SEC-020) and
   `attendance_audit_log` are insert-only by contract — a backend static test
   asserts no source file ever mutates or deletes a `security_audit_log` document,
   and this runbook obeys the same rule. See §5.
4. **`$set` only.** Backfills add fields; they never `$unset`, never replace a
   document, never touch `_id`, and never bump `updatedAt` (a pure backfill must
   not change the document's visible recency — record the run in your change log
   instead).
5. **Idempotent filter.** Every update's filter must be "does not have the field
   yet", so an interrupted run is resumed by re-running the same script, and a
   fully migrated collection is a no-op.
6. **Batched, not one giant `updateMany`.** Work in bounded batches so no single
   write can stall a replica-set primary or exceed a write batch limit on large
   collections (see §2).

---

## 1. Measure first (dry run)

Nothing is written in this section. Run it against production data as-is:

```js
const C = 'attendance_records';            // the collection you are changing
const missing  = db.getCollection(C).countDocuments({ collegeId: { $exists: false } });
const nullish  = db.getCollection(C).countDocuments({ collegeId: null });   // present but null
const total    = db.getCollection(C).estimatedDocumentCount();
print(`missing=${missing} null=${nullish} total=${total}`);
```

- `missing + nullish` is your work list (count **both**: a field can exist with
  `null`, which an `$exists: false` filter alone would skip).
- Print a sample of the documents you would touch, including the fields the new
  value will be derived from:

```js
db.getCollection(C).find({ $or: [{ collegeId: { $exists: false } }, { collegeId: null }] })
  .limit(5).forEach(printjson);
```

- If `missing === 0 && nullish === 0` you are done — nothing to migrate.

## 2. Backup / pre-image

- Full backup before the run (your normal `mongodump` / snapshot procedure).
- For a backfill that **overwrites an existing field's value**, additionally dump
  just the pre-image of the touched set — that is what makes §4 rollback exact:

```js
db.getCollection(C).aggregate([
  { $match: { /* the same filter you will migrate */ } },
  { $project: { _id: 1, collegeId: 1 } },        // only the fields you change
  { $out: `backup_${C}_collegeId` }               // a real collection you keep
]);
```

Purely **additive** backfills (field did not exist) do not need the `$out`
pre-image: rollback is `$unset` (§4).

## 3. The migration — constant value (single-tenant / one-time stamping)

The filter is "field missing or null" ⇒ **idempotent**; batches are `_id` ranges
⇒ bounded. Re-running the script after a partial run resumes cleanly and the
final re-run matches `0`.

```js
const C = 'fees';
const VALUE = ObjectId('...college id...');      // from the SERVER's own data
const filter = { $or: [{ collegeId: { $exists: false } }, { collegeId: null }] };

const cur = db.getCollection(C)
  .find(filter, { projection: { _id: 1 } })      // ids only — keep batches small
  .sort({ _id: 1 });

let batch = [], done = 0;
while (cur.hasNext()) {
  batch.push(cur.next()._id);
  if (batch.length === 1000) {
    const r = db.getCollection(C).bulkWrite(
      batch.map(_id => ({ updateOne: { filter: { _id }, update: { $set: { collegeId: VALUE } } } })),
      { ordered: false }
    );
    done += r.modifiedCount;
    print(`+${r.modifiedCount} (total ${done})`);
    batch = [];
  }
}
if (batch.length) {
  const r = db.getCollection(C).bulkWrite(
    batch.map(_id => ({ updateOne: { filter: { _id }, update: { $set: { collegeId: VALUE } } } })),
    { ordered: false }
  );
  done += r.modifiedCount;
}
print(`migrated ${done}`);
```

## 3b. The migration — derived value (tenant from a relationship)

When each document's tenant comes from another document (the common case: a
student's `collegeId` stamped onto their rows), build the lookup **once**, then
apply it in the same batched pattern, updating only when the derived value exists
(so you never stamp a wrong/null tenant onto rows whose owner you cannot resolve):

```js
const owners = new Map();
db.getCollection('users').find({}, { projection: { _id: 1, collegeId: 1 } })
  .forEach(u => owners.set(String(u._id), u.collegeId));

// inside the batch loop, for each id:
//   const doc   = db.getCollection(C).findOne({ _id }, { projection: { userId: 1, studentId: 1 } });
//   const owner = String(doc.studentId || doc.userId);
//   const value = owners.get(owner);
//   if (value) → updateOne { _id } $set { collegeId: value }
//   else       → log the unresolved id and LEAVE IT (verification in §4 fails loudly)
```

Unresolved ids are collected and re-checked after the run — they are reported by
the verification step, never silently skipped.

## 4. Verification (all four, in order)

```js
// 1. nothing left behind (re-invoke the exact filter)
db.getCollection(C).countDocuments({ $or: [{ collegeId: { $exists: false } }, { collegeId: null }] })
//    → must be 0

// 2. one tenant value per row set — no stray/null tenants
db.getCollection(C).distinct('collegeId')      // expect only ObjectIds, one per owner group

// 3. index that makes the tenant filter efficient exists
db.getCollection(C).getIndexes()               // must contain { collegeId: 1 }
```

- **Index note:** `backend/src/db.js` runs `createIndexes(db)` on every startup
  (the `INDEX_SPECS` table carries `{ collegeId: 1 }` for every tenant-scoped
  collection), so the index is created automatically on the next deploy. Step 3
  confirms it exists *now*; `backend/tests/*` cover the spec table itself.
- **App-level smoke:** read one list endpoint per affected module as a
  college-admin user and as a super-admin — rows must appear exactly once, scoped
  to their own college (the tenant-isolation suite in Phase 8 exercises this
  across modules).

Only after 1–4 pass does the code that *requires* the field get deployed —
backfill first, then the feature that reads it.

## 5. What must NOT be backfilled

| Collection | Why not | What to do instead |
|---|---|---|
| `security_audit_log` | Insert-only by contract (SEC-020); a static gate asserts no source file mutates it | Historical rows keep their shape; read paths already date-filter. If a tenant stamp is required for new rows, fix the **write path** only |
| `attendance_audit_log` | Immutable correction trail | Same: forward-fix the writer, never rewrite history |
| TTL collections (`localshare_sessions`, `localshare_downloads`, `localshare_audit_logs`) | Documents expire on their own (`expireAfterSeconds`) | Backfill only rows that still matter; expired rows age out |

## 6. Prefer a zero-default over a backfill when absence == zero

**Precedent — SEC-017 (Phase 7.4):** `tokenVersion` was added to `users` with
**no backfill at all**: the read side coerces (`Number(user.tokenVersion) || 0`)
and the token claim does the same, so pre-deploy documents behave exactly like
post-deploy ones. Use this shape whenever "field absent" is semantically equal to
`0`/`false`/empty — it is a migration with zero risk. Reach for a backfill only
when absence must be *replaced* by a non-default value (the tenant case).

## 7. Checklist (copy for the change ticket)

- [ ] §1 measured: `missing`/`null` counts and a sample recorded
- [ ] Query direction reviewed — missing field fails **closed** (§0.1)
- [ ] Backup taken; `$out` pre-image if a value is being overwritten (§2)
- [ ] Idempotent filter used; script re-run once and reported `migrated 0` (§3)
- [ ] Unresolved derived ids: none (§3b) or explicitly listed with a decision
- [ ] §4 verification 1–4 all pass
- [ ] Index present (`{ collegeId: 1 }`)
- [ ] App-level smoke across affected modules
- [ ] Audit-trail collections untouched (§5)
- [ ] Feature that requires the field ships **after** this run

---

*Phase 7.9 (ARCH-001). The gate `backend/tests/migration-runbook.test.js`
asserts this document exists and retains every section marker above — the runbook
cannot be silently gutted.*
