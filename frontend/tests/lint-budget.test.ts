/**
 * UI-010 (Phase 7.8): the lint-budget ratchet.
 *
 * Phase-1 baseline was 7 errors / 3,686 warnings (`UI-010`); by Phase 7 the
 * live count had come down to 3 errors / 1,168 warnings. Phase 7.8 fixed the
 * last 3 errors and ratcheted the warning column to a DOCUMENTED BUDGET that
 * is pinned in the lint script itself: `eslint . --max-warnings=<budget>`
 * exits non-zero when warnings ever rise above the budget (and eslint already
 * exits non-zero on any error, so `npm run lint` enforces both halves of the
 * roadmap gate: "Errors = 0; warning count never rises").
 *
 * This gate keeps the ratchet honest without re-running eslint (which takes
 * ~2 minutes): the cap must exist and be numeric, it may never exceed the
 * documented ceiling without this file changing too (an explicit, reviewable
 * edit), and the docs must quote the same ceiling.
 */
import fs from 'fs';
import path from 'path';

const FRONTEND = path.join(__dirname, '..');

/** The documented warning ceiling (UI-010, Phase 7.8 commit-time count). */
const WARNING_BUDGET = 1168;

/** '1168' -> '1,168' (no ICU dependency, matches how docs quote counts). */
function withSeparators(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const pkg = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'package.json'), 'utf8'));

describe('UI-010 lint budget ratchet (Phase 7.8)', () => {
  it('pins a numeric --max-warnings cap in the lint script', () => {
    const lint: string = pkg?.scripts?.lint || '';
    expect(lint).toMatch(/eslint\s+\./);
    const cap = lint.match(/--max-warnings=(\d+)/);
    expect(cap).not.toBeNull();
    expect(Number(cap![1])).toBeGreaterThanOrEqual(0);
  });

  it('the pinned cap never exceeds the documented ceiling', () => {
    const lint: string = pkg?.scripts?.lint || '';
    const cap = Number((lint.match(/--max-warnings=(\d+)/) || [])[1]);
    expect(cap).toBeLessThanOrEqual(WARNING_BUDGET);
  });

  it('the docs quote the same ceiling', () => {
    const audit = fs.readFileSync(path.join(FRONTEND, '..', 'docs', 'PROJECT_AUDIT.md'), 'utf8');
    expect(audit).toContain(withSeparators(WARNING_BUDGET));
  });
});
