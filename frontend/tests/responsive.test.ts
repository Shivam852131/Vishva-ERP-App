/**
 * UI-009 (Phase 3.5): one responsive helper, adopted by >=80% of screens.
 *
 * `theme.screen` is the app's single viewport helper. The 3.5 codemod routed
 * every horizontal padding value in `frontend/app/**` through
 * `theme.screen.pad()` (1,183 sites) and replaced all 26 direct
 * `Dimensions.get('window')` call sites with `theme.screen`, so a screen never
 * measures the window on its own any more.
 *
 * This test is the gate:
 *
 *   1. >=80% of the 110 screen files reference `theme.screen` (roadmap 3.5);
 *   2. no screen calls `Dimensions.get` directly - one helper, not two;
 *   3. no bare horizontal padding literal survives (templates stripped first,
 *      so exported-HTML/CSS inside backticks is out of scope);
 *   4. `pad()` is **value-identical at 360 dp and wider** - the proof that the
 *      migration changed no layout on any device people actually hold;
 *   5. `pad()` tightens below 360 dp, which is the whole point (small phones);
 *   6. the SCREEN_INVENTORY section 1 row matches the live count.
 *
 * `index.tsx` (the launch/splash screen) is the one standalone screen with no
 * horizontal content to adapt: it is a centred flex column with no padding.
 */
import fs from 'fs';
import path from 'path';
import { Dimensions } from 'react-native';
import { theme } from '@/src/theme';

const INVENTORY = path.join(__dirname, '..', '..', 'docs', 'SCREEN_INVENTORY.md');
const APP_DIR = path.join(__dirname, '..', 'app');

/** Roadmap 3.5: at least 80% of screens use a responsive helper. */
const MIN_RATIO = 0.8;
/** Design floor of `theme.screen.pad()` - below this width padding tightens. */
const DESIGN_WIDTH = 360;

type Row = { name: string; alias: boolean };

function inventoryRows(): Row[] {
  const md = fs.readFileSync(INVENTORY, 'utf8');
  const rows: Row[] = [];
  const row =
    /^\|\s*`([^`]+)`\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/;
  for (const line of md.split('\n')) {
    const m = line.match(row);
    if (!m) continue;
    rows.push({ name: m[1], alias: (m[13] || '').trim().startsWith('alias of') });
  }
  return rows;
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

function screenFile(name: string): string | null {
  for (const ext of ['.tsx', '.jsx', '.ts', '.js']) {
    const p = path.join(APP_DIR, `${name}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const usesHelper = (src: string) => /theme\.screen\./.test(src);

/**
 * The screen plus the `@/src/screens/...` files it imports (PERF-003 splits
 * move section components — and their `theme.screen` references — out of the
 * route file). Follows one level, which covers every current screen.
 */
function screenSources(name: string): string[] {
  const file = screenFile(name);
  if (file === null) return [];
  const src = fs.readFileSync(file, 'utf8');
  const files = [file];
  for (const m of src.matchAll(/from '(@\/src\/screens\/[^']+)'/g)) {
    for (const ext of ['.tsx', '.ts']) {
      const p = path.join(__dirname, '..', m[1].replace('@/', '').replace(/\.tsx?$/, '') + ext);
      if (fs.existsSync(p)) { files.push(p); break; }
    }
  }
  return files;
}

/** A screen (with its extracts) uses the responsive helper. */
function screenUsesHelper(name: string): boolean {
  return screenSources(name).some((f) => usesHelper(fs.readFileSync(f, 'utf8')));
}

/** Backtick template literals (exported HTML/CSS) and comments, removed. */
function stripNonCode(src: string): string {
  return src
    .replace(/`(?:[^`\\]|\\[\s\S])*`/g, '``')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const HORIZONTAL_KEYS = 'padding|paddingHorizontal|paddingLeft|paddingRight|paddingStart|paddingEnd';

describe('UI-009: screens use the shared responsive helper', () => {
  const files = appFiles();
  const rows = inventoryRows();
  const standalone = rows.filter((r) => !r.alias);
  const aliases = rows.filter((r) => r.alias);

  it('parses the inventory and the file tree', () => {
    // Phase 6.1 replaced the three (super_admin) screen aliases with real
    // screens; Phase 9.4 added (super_admin)/payment-gateway; Owner Razorpay
    // added (super_admin)/subscriptions: 102 standalone + 10 aliases = 112.
    expect(files.length).toBe(112);
    expect(rows.length).toBe(112);
    expect(standalone.length).toBe(102);
    expect(aliases.length).toBe(10);
  });

  it('at least 80% of screens reference theme.screen (roadmap 3.5)', () => {
    const adopters = files.filter((f) => usesHelper(fs.readFileSync(f, 'utf8')));
    expect(adopters.length).toBeGreaterThanOrEqual(Math.ceil(files.length * MIN_RATIO)); // 89 of 111

    // count the screen AND its PERF-003 extracts: the references still exist,
    // they just moved from the route file into src/screens/<feature>/
    const standaloneAdopters = standalone.filter((r) => screenUsesHelper(r.name));
    expect(standaloneAdopters.length).toBeGreaterThanOrEqual(
      Math.ceil(standalone.length * MIN_RATIO), // 78 of 97
    );
    // the only standalone screen without horizontal content is the splash screen
    const missing = standalone.filter((r) => !standaloneAdopters.includes(r)).map((r) => r.name);
    expect(missing).toEqual(['index']);
  });

  it('no screen calls Dimensions.get directly - theme.screen is the one helper', () => {
    const offenders = files
      .filter((f) => /Dimensions\.get/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.basename(f));
    expect(offenders).toEqual([]);
    // `useWindowDimensions` (rotation-reactive) is a legitimate alternative and
    // is counted as an adopter; it appears on phone-login only.
    const hooks = files.filter((f) => /useWindowDimensions/.test(fs.readFileSync(f, 'utf8')));
    expect(hooks.map((f) => path.basename(f))).toEqual(['phone-login.tsx']);
  });

  it('every horizontal padding value goes through theme.screen.pad()', () => {
    const bare: string[] = [];
    for (const f of files) {
      const src = stripNonCode(fs.readFileSync(f, 'utf8'));
      const re = new RegExp(`\\b(${HORIZONTAL_KEYS})\\s*:\\s*([^,}\\n]+)`, 'g');
      for (const m of src.matchAll(re)) {
        const value = m[2].trim();
        if (value.startsWith('theme.screen.pad(')) continue;
        if (value === '0') continue; // scaling zero is a no-op
        bare.push(`${path.relative(APP_DIR, f).replace(/\\/g, '/')}: ${m[1]}: ${value.slice(0, 50)}`);
      }
    }
    expect(bare).toEqual([]); // wrap it: `theme.screen.pad(<value>)`
  });

  describe('theme.screen.pad()', () => {
    const mockWidth = (width: number) => {
      jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 2, fontScale: 1 } as never);
    };
    afterEach(() => jest.restoreAllMocks());

    const VALUES = [0, 2, 4, 6, 8, 10, 12, 13, 14, 16, 18, 20, 24, 30, 32, 40];
    const WIDE = [DESIGN_WIDTH, 375, 390, 412, 480, 768, 1024, 1366];

    it('exposes width, height and pad', () => {
      expect(theme.screen.width).toBeGreaterThan(0);
      expect(theme.screen.height).toBeGreaterThan(0);
      expect(typeof theme.screen.pad).toBe('function');
    });

    it.each(WIDE)('is value-identical at %ipx (no layout change on real devices)', (width) => {
      mockWidth(width);
      for (const v of VALUES) expect(theme.screen.pad(v)).toBe(v);
    });

    it('tightens below 360px, where fixed padding makes content clip', () => {
      mockWidth(320);
      expect(theme.screen.pad(16)).toBe(14);
      expect(theme.screen.pad(8)).toBe(7);
      expect(theme.screen.pad(0)).toBe(0);
      for (const v of VALUES) {
        if (v === 0) continue;
        const padded = theme.screen.pad(v);
        expect(padded).toBeGreaterThanOrEqual(1);
        expect(padded).toBeLessThanOrEqual(v);
      }
      mockWidth(359); // just under the floor: rounds down, never up
      expect(theme.screen.pad(16)).toBe(15);
      mockWidth(340); // a small Android: 16 -> 15
      expect(theme.screen.pad(16)).toBe(15);
    });

    it('reads the live window, not a value captured at import time', () => {
      mockWidth(320);
      expect(theme.screen.pad(16)).toBe(14);
      mockWidth(768);
      expect(theme.screen.pad(16)).toBe(16);
    });
  });

  it('SCREEN_INVENTORY section 1 reports the live responsive count', () => {
    const md = fs.readFileSync(INVENTORY, 'utf8');
    const m = md.match(
      /^\|\s*Screens using responsive helpers\s*\|\s*\*\*(\d+)\*\*\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/m,
    );
    expect(m).not.toBeNull();
    // a screen counts as using the helper if the route file or any of its
    // PERF-003 extracts (src/screens/<feature>/) reference theme.screen
    const fileUsesHelper = (f: string): boolean => {
      if (usesHelper(fs.readFileSync(f, 'utf8'))) return true;
      const rel = path.relative(APP_DIR, f).replace(/\.tsx?$/, '').replace(/\\/g, '/');
      return screenUsesHelper(rel);
    };
    const liveAll = files.filter(fileUsesHelper).length;
    const liveAlias = aliases.filter((r) => {
      const f = screenFile(r.name);
      return !!f && fileUsesHelper(f);
    }).length;
    expect(Number(m![1])).toBe(liveAll); // All 110
    expect(Number(m![2])).toBe(liveAll - liveAlias); // Standalone 97
    expect(Number(m![3])).toBe(liveAlias); // Alias 13
  });
});
