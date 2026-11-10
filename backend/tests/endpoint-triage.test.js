// FUNC-011 / Q5 (Phase 6.2) — endpoint triage gate.
//
// Every registered endpoint must carry a recorded decision: either a live
// frontend caller (row says `keep` + evidence) or an explicit entry in
// scripts/endpoint-decisions.json. This test recomputes the whole triage from
// source (live Express router stack + static frontend caller scan) and fails
// when docs/ENDPOINT_TRIAGE.md is stale, a decision is missing/invalid, or a
// decision is left behind for an endpoint that has since gained a caller.
//
// Nothing is deleted by 6.2 — `remove-candidate` only records the intent for a
// later, separately-reviewed change.

const fs = require('fs');
const { buildTestApp } = require('./helpers/testApp');
const {
  TRIAGE_DOC,
  computeTriage,
  loadDecisions,
  generateMarkdown,
  DECISIONS,
} = require('../../scripts/endpoint-usage');

const app = buildTestApp();

// One enumeration + caller scan for the whole suite (the live stack and the
// frontend sources cannot change mid-run) — keeps each test far from the 15s timeout.
let triage;
let decisions;

beforeAll(() => {
  triage = computeTriage(app);
  decisions = loadDecisions();
});

describe('endpoint triage gate (FUNC-011, Phase 6.2)', () => {
  it('docs/ENDPOINT_TRIAGE.md is exactly the generated triage of the live app', () => {
    const { markdown, report } = generateMarkdown(triage, decisions);

    // every uncalled endpoint has a decision; no stale ones for called endpoints
    expect(report.missing).toEqual([]);
    expect(report.stale).toEqual([]);

    // byte-compare modulo line endings (core.autocrlf may check the doc out as CRLF)
    const onDisk = fs.readFileSync(TRIAGE_DOC, 'utf8').replace(/\r\n/g, '\n');
    expect(onDisk).toBe(markdown);
  });

  it('every uncalled endpoint is decided, with a note naming its evidence', () => {
    const undecided = triage.uncalled.filter((r) => !decisions[`${r.method} ${r.path}`]);
    expect(undecided).toEqual([]);

    // `keep` is only legitimate when the note names the caller the scan cannot
    // see (file:line for helper paths, or the external/system caller).
    for (const r of triage.uncalled) {
      const d = decisions[`${r.method} ${r.path}`];
      expect(DECISIONS).toContain(d.decision);
      expect(typeof d.note).toBe('string');
      expect(d.note.length).toBeGreaterThanOrEqual(8);
      if (d.decision === 'keep') {
        expect(
          /\S+:\d+/.test(d.note) || /external|probe|gateway|OAuth|server-to-server/i.test(d.note),
        ).toBe(true);
      }
    }
  });

  it('keeps the tallies honest: decisions only exist for uncalled endpoints', () => {
    const calledKeys = new Set(
      triage.called.map((r) => `${r.method} ${r.path}`),
    );
    const stale = Object.keys(decisions).filter((k) => calledKeys.has(k));
    expect(stale).toEqual([]);

    // counts quoted in the roadmap/audit: 379 live endpoints (377 + 2 Phase 9.5 reports/receipt), all accounted for
    expect(triage.endpoints.length).toBe(379);
    expect(triage.called.length + triage.uncalled.length).toBe(379);
  });
});
