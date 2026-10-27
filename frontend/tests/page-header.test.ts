/**
 * UI-002 / Phase 3: every pushed (stack) screen renders the shared `PageHeader`.
 *
 * The source of truth for "which screens are stack screens" is the Phase 1
 * inventory (`docs/SCREEN_INVENTORY.md` §3) — the test reads it rather than
 * hard-coding a second list that can drift.
 *
 * `PENDING` is the migration allowlist: every stack screen must either render
 * `PageHeader` or appear here. The list shrinks batch by batch during Phase 3
 * and must be empty when 3.1 is done — the last assertion enforces that.
 */
import fs from 'fs';
import path from 'path';

const INVENTORY = path.join(__dirname, '..', '..', 'docs', 'SCREEN_INVENTORY.md');
const APP_DIR = path.join(__dirname, '..', 'app');

/** Stack screens not yet migrated to PageHeader. Shrink to [] to close UI-002. */
const PENDING = new Set<string>([]);

function stackScreens(): string[] {
  const md = fs.readFileSync(INVENTORY, 'utf8');
  const screens: string[] = [];
  for (const line of md.split('\n')) {
    const m = line.match(/^\|\s*`([^`]+)`\s*\|[^|]+\|\s*stack\s*\|/);
    if (m) screens.push(m[1]);
  }
  return screens;
}

function screenFile(name: string): string | null {
  for (const ext of ['.tsx', '.jsx', '.ts', '.js']) {
    const p = path.join(APP_DIR, `${name}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

describe('UI-002: stack screens render the shared PageHeader', () => {
  const screens = stackScreens();

  it('finds the stack screens in the inventory', () => {
    expect(screens.length).toBeGreaterThanOrEqual(70);
  });

  it.each(screens)('%s uses PageHeader (or is on the migration list)', (name) => {
    const file = screenFile(name);
    expect(file).not.toBeNull();

    const src = fs.readFileSync(file as string, 'utf8');
    const usesPageHeader = /\bPageHeader\b/.test(src);

    if (PENDING.has(name)) {
      // Still on the migration list — the final assertion tracks completion.
      return;
    }
    expect(usesPageHeader).toBe(true);
  });

  /**
   * Progress gate: `EXPECTED_REMAINING` is lowered by one for every batch
   * migrated, so the allowlist can neither shrink unnoticed nor rot (a screen
   * that gains PageHeader but stays listed fails the check below).
   */
  it('migration allowlist is exactly the not-yet-migrated screens', () => {
    const EXPECTED_REMAINING = 0;

    const rotted = Array.from(PENDING).filter((name) => {
      const file = screenFile(name);
      return file !== null && /\bPageHeader\b/.test(fs.readFileSync(file, 'utf8'));
    });

    expect(rotted).toEqual([]); // migrated but still listed
    expect(PENDING.size).toBe(EXPECTED_REMAINING);
  });
});
