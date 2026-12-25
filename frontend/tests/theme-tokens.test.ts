/**
 * UI-001 (Phase 3): colour literals live in `theme.ts` tokens.
 *
 * The UI-001 codemod (2026-10-28) replaced every hex colour *string literal* in
 * `frontend/app/**` with a value-identical `theme.colors.*` reference — JSX
 * attributes became `attr={theme.colors.x}`, JS values `theme.colors.x` — so no
 * screen decides a colour on its own any more. This test is the gate:
 *
 *   1. zero quoted hex literals in screen code (exact, not a ceiling);
 *   2. the total hex count (inventory method, `#[0-9a-fA-F]{3,8}`) is at the
 *      reviewed post-codemod value — the 68 survivors are accounted for per
 *      screen: hex inside exported-HTML/CSS template strings (print, resume,
 *      report and exam exports) plus two JSX comments. There is no screen-*style*
 *      literal among them;
 *   3. every standalone screen references `theme.`/`COLORS.` — aliases are
 *      one-line re-exports and are excluded;
 *   4. the `Hex`/`Theme` columns of SCREEN_INVENTORY §3 match the live source,
 *      so the evidence table cannot go stale (regenerate with
 *      `node scripts/update-inventory.js`);
 *   5. `theme.ts` still carries the indigo brand `#4F46E5` (confirmed decision —
 *      UI-001 moved colours, it did not recolour) and still has its `dark`
 *      sub-object (UI-008 dark mode is docs-only: not implemented, not removed).
 *
 * Roadmap verification for 3.4: per-screen `theme.` refs > 0 ✓,
 * hex count down ≥ 50% (2,951 → 68 = 97.7%) ✓.
 */
import fs from 'fs';
import path from 'path';

const INVENTORY = path.join(__dirname, '..', '..', 'docs', 'SCREEN_INVENTORY.md');
const APP_DIR = path.join(__dirname, '..', 'app');
const THEME_FILE = path.join(__dirname, '..', 'src', 'theme.ts');

/** Phase 1 baseline recorded in SCREEN_INVENTORY §1 / PROJECT_AUDIT UI-001. */
const PHASE1_BASELINE = 2951;
/** Roadmap gate for 3.4: hex count down at least 50%. */
const MAX_HEX = Math.floor(PHASE1_BASELINE / 2);
/** Post-codemod total (2026-10-28). Raise only with a written reason. */
const EXPECTED_HEX = 68;

/**
 * Screens allowed to contain hex at all, with their exact counts.
 * Every occurrence is inside an exported-HTML/CSS template string or a JSX
 * comment — never in a style object or JSX colour attribute.
 */
const HEX_ALLOWLIST: Record<string, number> = {
  '(faculty)/question-paper': 6, // print-to-HTML export template
  '(college_admin)/payment-settings': 1, // JSX comment documenting the dark hero background
  '(college_admin)/subscription': 1, // JSX comment documenting the dark hero background
  exams: 9, // hall-ticket HTML export template
  'id-card': 16, // print-CSS template
  'report-card': 13, // report HTML export template
  results: 11, // results HTML export template
  'resume-builder': 11, // resume HTML export template
};

type Row = { name: string; alias: boolean; hex: number; theme: number };

function inventoryRows(): Row[] {
  const md = fs.readFileSync(INVENTORY, 'utf8');
  const rows: Row[] = [];
  for (const line of md.split('\n')) {
    const m = line.match(
      /^\|\s*`([^`]+)`\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/,
    );
    if (!m) continue;
    const notes = (m[13] || '').trim();
    rows.push({
      name: m[1],
      alias: notes.startsWith('alias of'),
      hex: Number((m[11] || '').trim()),
      theme: Number((m[12] || '').trim()),
    });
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

function appFiles(): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx|jsx)$/.test(e.name)) out.push(p);
    }
  };
  walk(APP_DIR);
  return out;
}

/** Inventory method (§7): `#[0-9a-fA-F]{3,8}` occurrences. */
const hexCount = (s: string) => (s.match(/#[0-9a-fA-F]{3,8}/g) || []).length;
/** `theme.`/`COLORS.` references; `(?!tsx?\b)` keeps prose like "theme.ts" out. */
const themeCount = (s: string) =>
  (s.match(/\btheme\.(?!tsx?\b)/g) || []).length + (s.match(/\bCOLORS\./g) || []).length;

describe('UI-001: screen colours come from theme tokens', () => {
  const rows = inventoryRows();
  const standalone = rows.filter((r) => !r.alias);
  const aliases = rows.filter((r) => r.alias);

  it('parses the inventory', () => {
    // Phase 6.1 replaced the three (super_admin) screen aliases with real
    // screens; Phase 9.4 added (super_admin)/payment-gateway; Owner Razorpay
    // added (super_admin)/subscriptions: 102 standalone + 10 aliases = 112.
    expect(standalone.length).toBe(102);
    expect(aliases.length).toBe(10);
  });

  it('no quoted hex colour literal remains in screen code', () => {
    const offenders: string[] = [];
    for (const f of appFiles()) {
      const src = fs.readFileSync(f, 'utf8');
      const hits = src.match(/['"]#[0-9a-fA-F]{3,8}['"]/g) || [];
      if (hits.length) offenders.push(`${path.basename(f)}: ${hits.join(' ')}`);
    }
    expect(offenders).toEqual([]);
  });

  it('hex count is at the reviewed post-codemod value (way below the 50% gate)', () => {
    const files = appFiles();
    const total = files.reduce((s, f) => s + hexCount(fs.readFileSync(f, 'utf8')), 0);
    expect(total).toBeLessThanOrEqual(MAX_HEX); // roadmap gate: ≥50% down from 2,951
    expect(total).toBe(EXPECTED_HEX); // reviewed state: the 68 documented survivors
  });

  it('every remaining hex literal is on the allowlist with its exact count', () => {
    const live: Record<string, number> = {};
    for (const f of appFiles()) {
      const n = hexCount(fs.readFileSync(f, 'utf8'));
      if (n) {
        const key = path.relative(APP_DIR, f).replace(/\\/g, '/').replace(/\.(tsx|jsx)$/, '');
        live[key] = n;
      }
    }
    expect(live).toEqual(HEX_ALLOWLIST); // new hex anywhere else fails; rotted entries fail
  });

  it.each(standalone.map((r) => r.name))('%s references theme./COLORS.', (name) => {
    const file = screenFile(name);
    expect(file).not.toBeNull();
    expect(themeCount(fs.readFileSync(file as string, 'utf8'))).toBeGreaterThan(0);
  });

  it('inventory Hex/Theme columns match the live source', () => {
    const stale: string[] = [];
    for (const r of rows) {
      const file = screenFile(r.name);
      expect(file).not.toBeNull();
      const src = fs.readFileSync(file as string, 'utf8');
      const hex = hexCount(src);
      const theme = themeCount(src);
      if (r.hex !== hex || r.theme !== theme) {
        stale.push(`${r.name}: inventory Hex=${r.hex}/Theme=${r.theme}, live ${hex}/${theme}`);
      }
    }
    expect(stale).toEqual([]); // run `node scripts/update-inventory.js` to refresh §3
  });

  it('theme.ts keeps the indigo brand and the (unimplemented) dark sub-object', () => {
    const src = fs.readFileSync(THEME_FILE, 'utf8');
    expect(src).toContain("brand: '#4F46E5'"); // confirmed decision: indigo stays
    expect(src).toMatch(/^ {4}dark: \{/m); // UI-008 is docs-only — tokens stay, unimplemented
    expect(src).toContain("white: '#FFFFFF'"); // primitives introduced by UI-001
    expect(src).toContain("black: '#000000'");
    // flat colour tokens: 34 pre-UI-001 entries + 127 added (119 palette + 8 role aliases)
    const flat = src.match(/^ {4}[A-Za-z0-9_]+: '[^']+'/gm) || [];
    expect(flat.length).toBeGreaterThanOrEqual(160);
  });
});
