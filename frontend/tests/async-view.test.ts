/**
 * UI-004 / UI-005 / UI-006 (Phase 3): loading + error + empty go through `AsyncView`.
 *
 * `AsyncView` (src/ui.tsx) renders the loading UI, then the error UI (with Retry),
 * then the empty UI, then the children — so a screen that renders it has all three
 * states by construction. This test is the gate for task 3.2/3.3:
 *
 *   - every standalone screen either renders `<AsyncView`, is on the shrinking
 *     `PENDING` migration list, or is in `EXEMPT` with a written reason
 *     (screens with no mount-time fetch — auth, forms, camera capture, dev tools);
 *   - the 13 alias files are excluded (they re-export a screen that is counted once);
 *   - `EXPECTED_REMAINING` is lowered as batches land, so the allowlist can neither
 *     shrink unnoticed nor rot (a migrated screen left in `PENDING` fails).
 *
 * When `PENDING` is empty, UI-004/005/006 are closed.
 */
import fs from 'fs';
import path from 'path';

const INVENTORY = path.join(__dirname, '..', '..', 'docs', 'SCREEN_INVENTORY.md');
const APP_DIR = path.join(__dirname, '..', 'app');

/**
 * Screens that legitimately have no data-loading state to render.
 * Key = screen path as listed in SCREEN_INVENTORY §3, value = reason.
 * Anything not listed here must use AsyncView.
 */
const EXEMPT: Record<string, string> = {
  admission: 'form only — no mount fetch; submit errors surface via Alert',
  'edit-profile': 'form only — no mount fetch; guarded by useUnsavedChangesGuard',
  'exam-prep-question-manager': 'mutations only — no mount fetch',
  'face-enroll': 'camera capture — permission/processing states are its own UI',
  'id-card': 'static render, no backend call (FUNC-010 — data source is a Phase 6 decision)',
  index: 'splash/bootstrap screen — it IS the loading state',
  landing: 'static marketing screen, no fetch',
  'localshare-create': 'hook-driven P2P flow with its own connection states',
  'localshare-join': 'hook-driven P2P flow with its own connection states',
  'localshare-transfer': 'hook-driven P2P flow with its own connection states',
  login: 'auth form — no mount fetch',
  '(super_admin)/users': 'thin role wrapper — loading/error/empty are rendered by the shared UserManagement extract it hosts',
  'phone-login': 'auth form — no mount fetch',
  'resume-builder': 'purely client-side editor, no fetch',
  scan: 'camera capture — permission/result states are its own UI',
  'screenshot-test': 'dev-only capture harness (FUNC-009), no fetch',
  selfie: 'camera capture — permission/processing states are its own UI',
};

/** Standalone screens not yet migrated to AsyncView. Shrink to [] to close UI-004/005/006. */
const PENDING = new Set<string>([]);

type Row = { name: string; alias: boolean };

function inventoryRows(): Row[] {
  const md = fs.readFileSync(INVENTORY, 'utf8');
  const rows: Row[] = [];
  for (const line of md.split('\n')) {
    const m = line.match(/^\|\s*`([^`]+)`\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/);
    if (!m) continue;
    const notes = (m[13] || '').trim();
    rows.push({ name: m[1], alias: notes.startsWith('alias of') });
  }
  return rows;
}

function screenFile(name: string): string | null {
  for (const ext of ['.tsx', '.jsx', '.ts', '.js']) {
    const p = path.join(APP_DIR, `${name}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * The screen plus the components it pulled out into src/screens/<feature>/
 * (PERF-003 splits). The screen still renders those — the gate must see them.
 */
function screenSources(name: string): string[] {
  const file = screenFile(name);
  if (file === null) return [];
  const src = fs.readFileSync(file, 'utf8');
  const files = [file];
  for (const m of src.matchAll(/from '(@\/src\/screens\/[^']+)'/g)) {
    const p = path.join(__dirname, '..', m[1].replace('@/', '').replace(/\.tsx?$/, '') + '.tsx');
    if (fs.existsSync(p)) files.push(p);
  }
  return files;
}

function usesAsyncView(name: string): boolean {
  return screenSources(name).some((f) => /<AsyncView[\s/>]/.test(fs.readFileSync(f, 'utf8')));
}

describe('UI-004/005/006: screens render loading/error/empty through AsyncView', () => {
  const rows = inventoryRows();
  const standalone = rows.filter((r) => !r.alias);
  const aliases = rows.filter((r) => r.alias);

  it('parses the inventory', () => {
    // 6.1 replaced the three (super_admin) screen aliases with real screens:
    // 102 standalone + 10 documented wrapper aliases = 112 (Phase 9.4 added payment-gateway;
    // Owner Razorpay & Subscription studio added (super_admin)/subscriptions).
    expect(standalone.length).toBe(102);
    expect(aliases.length).toBe(10);
  });

  it.each(standalone.map((r) => r.name))('%s uses AsyncView (or is exempt/pending)', (name) => {
    expect(screenFile(name)).not.toBeNull();

    if (EXEMPT[name] !== undefined) {
      expect(EXEMPT[name].length).toBeGreaterThan(10); // reasons must stay written
      return;
    }
    if (PENDING.has(name)) return; // tracked by the progress assertion below
    expect(usesAsyncView(name)).toBe(true);
  });

  it('every exemption is a real standalone screen', () => {
    const standaloneNames = new Set(standalone.map((r) => r.name));
    expect(Object.keys(EXEMPT).filter((n) => !standaloneNames.has(n))).toEqual([]);
  });

  it('migration allowlist is exactly the not-yet-migrated screens', () => {
    const EXPECTED_REMAINING = 0;

    const rotted = Array.from(PENDING).filter((name) => usesAsyncView(name));
    const unknown = Array.from(PENDING).filter((name) => EXEMPT[name] !== undefined);

    expect(rotted).toEqual([]); // migrated but still listed
    expect(unknown).toEqual([]); // exempt screens must not be on the list
    expect(PENDING.size).toBe(EXPECTED_REMAINING);
  });
});
