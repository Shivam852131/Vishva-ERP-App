// scripts/gen-endpoint-triage.js — regenerate docs/ENDPOINT_TRIAGE.md (FUNC-011, 6.2).
//
//   node scripts/gen-endpoint-triage.js --list-uncalled   # scaffold / review aid
//   node scripts/gen-endpoint-triage.js                    # write the doc
//
// Exits non-zero (without writing) when any uncalled endpoint has no recorded
// decision in scripts/endpoint-decisions.json — "every endpoint has a recorded
// decision" is enforced at generation time and again by the jest gate.
'use strict';

const fs = require('fs');
require('../backend/tests/loadTestEnv'); // same env as the test suite (dotenv, .env.test)
const { createApp } = require('../backend/src/app');
const {
  TRIAGE_DOC,
  computeTriage,
  loadDecisions,
  generateMarkdown,
} = require('./endpoint-usage');

const mockIo = () => {
  const handler = { emit: () => {} };
  return { to: () => handler, in: () => handler, emit: () => {}, on: () => {}, attach: () => {}, close: (cb) => cb && cb() };
};

const app = createApp(mockIo());
const triage = computeTriage(app);

const listOnly = process.argv.includes('--list-uncalled');

if (listOnly) {
  console.log(`endpoints: ${triage.endpoints.length}  called: ${triage.called.length}  uncalled: ${triage.uncalled.length}`);
  const bySeg = new Map();
  for (const r of triage.uncalled) {
    const seg = r.path.split('/').slice(0, 3).join('/') || r.path;
    if (!bySeg.has(seg)) bySeg.set(seg, []);
    bySeg.get(seg).push(`${r.method} ${r.path}`);
  }
  for (const [seg, list] of [...bySeg.entries()].sort()) {
    console.log(`\n${seg}  (${list.length})`);
    for (const l of list) console.log(`  ${l}`);
  }
  process.exit(0);
}

if (!fs.existsSync(require('path').join(__dirname, 'endpoint-decisions.json'))) {
  console.error('scripts/endpoint-decisions.json missing');
  process.exit(1);
}

const decisions = loadDecisions();
const { markdown, report } = generateMarkdown(triage, decisions);

if (report.missing.length || report.stale.length) {
  if (report.missing.length) {
    console.error(`uncalled endpoints WITHOUT a recorded decision (${report.missing.length}):`);
    for (const r of report.missing) console.error(`  ${r.method} ${r.path}`);
  }
  if (report.stale.length) {
    console.error(`decisions recorded for endpoints that now HAVE a caller (remove or justify) (${report.stale.length}):`);
    for (const k of report.stale) console.error(`  ${k}`);
  }
  process.exit(1);
}

fs.writeFileSync(TRIAGE_DOC, markdown);
console.log(
  `wrote ${TRIAGE_DOC}\n` +
    `endpoints ${report.total} / called ${report.called} / uncalled ${report.uncalled} ` +
    `(wire-up ${report.tally['wire-up']}, defer ${report.tally.defer}, remove-candidate ${report.tally['remove-candidate']})`,
);
