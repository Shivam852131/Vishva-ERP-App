/**
 * SEC-005 backfill: stamp `collegeId` (and `applicantUserId`) on existing
 * `admission_applications` documents.
 *
 * The admission routes are tenant-scoped as of Phase 2, but rows written before
 * that carry no `collegeId`, so an admin's `collegeFilter` would hide them and
 * `/admission/status` cannot match them. This script retro-fits the field.
 *
 * Resolution order per document:
 *   1. `applicantUserId` (new writes)  -> that user's collegeId
 *   2. `email` matching a user         -> that user's collegeId (+ applicantUserId)
 *   3. otherwise                       -> reported as unresolved, left untouched
 *
 * Usage (from backend/):
 *   node scripts/backfill-admissions.js                 # dry run (default, writes nothing)
 *   node scripts/backfill-admissions.js --apply         # actually update
 *   node scripts/backfill-admissions.js --limit 50      # cap documents scanned
 *
 * Safe to run repeatedly: it only fills in fields that are absent.
 */
require('dotenv').config();

const { connectDB, getDB, closeDB } = require('../src/db');

const APPLY = process.argv.includes('--apply');
const LIMIT_INDEX = process.argv.indexOf('--limit');
const LIMIT = LIMIT_INDEX !== -1 ? Math.max(1, parseInt(process.argv[LIMIT_INDEX + 1], 10) || 0) : 0;

async function main() {
  await connectDB();
  const db = getDB();

  const missing = { $or: [{ collegeId: { $exists: false } }, { collegeId: null }] };

  const total = await db.collection('admission_applications').countDocuments(missing);
  console.log(`\n[backfill-admissions] ${total} application(s) without collegeId.`);
  console.log(`[backfill-admissions] mode: ${APPLY ? 'APPLY (will write)' : 'DRY RUN (no writes)'}\n`);

  if (total === 0) {
    await closeDB();
    return;
  }

  const cursor = db.collection('admission_applications').find(missing).sort({ createdAt: 1 });
  if (LIMIT) cursor.limit(LIMIT);

  let resolvedByUserId = 0;
  let resolvedByEmail = 0;
  let unresolved = 0;
  let written = 0;
  const unresolvedSamples = [];
  const emailToUser = new Map();

  async function userForEmail(email) {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return null;
    if (emailToUser.has(key)) return emailToUser.get(key);
    const user = await db.collection('users').findOne({ email: key }, { projection: { email: 1, collegeId: 1 } });
    emailToUser.set(key, user);
    return user;
  }

  for await (const doc of cursor) {
    let collegeId = null;
    let applicantUserId = doc.applicantUserId || null;
    let source = null;

    if (doc.applicantUserId) {
      const user = await db.collection('users').findOne({ _id: doc.applicantUserId });
      if (user && user.collegeId) {
        collegeId = user.collegeId;
        source = 'applicantUserId';
        resolvedByUserId += 1;
      }
    }

    if (!collegeId) {
      const user = await userForEmail(doc.email);
      if (user && user.collegeId) {
        collegeId = user.collegeId;
        applicantUserId = applicantUserId || String(user._id);
        source = 'email';
        resolvedByEmail += 1;
      }
    }

    if (!collegeId) {
      unresolved += 1;
      if (unresolvedSamples.length < 10) {
        unresolvedSamples.push(`  ${doc.applicationNo || doc._id}  <${doc.email || 'no email'}>`);
      }
      continue;
    }

    if (APPLY) {
      const $set = { collegeId };
      if (applicantUserId) $set.applicantUserId = applicantUserId;
      const result = await db.collection('admission_applications').updateOne({ _id: doc._id }, { $set });
      written += result.modifiedCount;
    }
  }

  console.log(`[backfill-admissions] resolved via applicantUserId: ${resolvedByUserId}`);
  console.log(`[backfill-admissions] resolved via email match:      ${resolvedByEmail}`);
  console.log(`[backfill-admissions] unresolved (left untouched):  ${unresolved}`);
  if (unresolvedSamples.length) {
    console.log('[backfill-admissions] sample unresolved rows:');
    unresolvedSamples.forEach(line => console.log(line));
  }

  if (APPLY) {
    console.log(`\n[backfill-admissions] DONE — ${written} document(s) updated.`);
  } else {
    console.log('\n[backfill-admissions] DRY RUN — nothing was written. Re-run with --apply to commit.');
  }

  await closeDB();
}

main().catch(async err => {
  console.error('[backfill-admissions] failed:', err);
  try { await closeDB(); } catch { /* ignore */ }
  process.exitCode = 1;
});
