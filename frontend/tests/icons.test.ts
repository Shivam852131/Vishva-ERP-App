/**
 * UI-011 (Phase 4.3): one icon system — lucide-react-native.
 *
 * Evidence measured 2026-10-28: the app already rendered 101 files on
 * `lucide-react-native`, but 3 screens still routed icons through
 * `src/components/Ionicons.tsx` — a string-name wrapper (`<Ionicons name="trash">`)
 * that mapped ionicon names onto lucide components with a `List` fallback for
 * unknown names (several names in use, e.g. `flash`/`eye`/`save`, silently fell
 * back to that generic icon).
 *
 * The Phase 4.3 pass replaced every `<Ionicons name=...>` with the lucide
 * component directly (via `scripts/migrate-icons.js`), turned the dynamic name
 * sources into components (EmptyBlock `Icon: React.ElementType`, the tabs array
 * holds components, a self-contained `TypeIcon`), and deleted the wrapper.
 *
 * The gate asserts: no `Ionicons` reference remains anywhere in the app, the
 * wrapper file is gone, and the only icon library imported is lucide.
 */
import fs from 'fs';
import path from 'path';

const FRONTEND = path.join(__dirname, '..');
const DIRS = [path.join(FRONTEND, 'app'), path.join(FRONTEND, 'src')];

function collect(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx|jsx|ts)$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

const FILES = DIRS.flatMap(collect);
const rel = (f: string) => path.relative(FRONTEND, f).split(path.sep).join('/');

// every `from '...'` specifier in the codebase that looks like an icon library
const ICON_LIBS = /lucide-react-native|@expo\/vector-icons|react-native-vector-icons|@react-native-vector-icons|react-native-svg-icons|expo-icons/;

describe('UI-011: lucide-react-native is the only icon system', () => {
  it('the Ionicons wrapper component is deleted', () => {
    expect(fs.existsSync(path.join(FRONTEND, 'src', 'components', 'Ionicons.tsx'))).toBe(false);
  });

  it('no source file references Ionicons (case-sensitive)', () => {
    const refs = FILES.filter((f) => fs.readFileSync(f, 'utf8').includes('Ionicons'))
      .map((f) => rel(f));
    expect(refs).toEqual([]);
  });

  it('the only icon library imported anywhere is lucide-react-native', () => {
    const foreign: string[] = [];
    for (const f of FILES) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/from ['"]([^'"]+)['"]/g)) {
        if (ICON_LIBS.test(m[1]) && m[1] !== 'lucide-react-native') foreign.push(`${rel(f)} -> ${m[1]}`);
      }
    }
    expect(foreign).toEqual([]);
  });

  it('lucide-react-native is a direct dependency and no other icon package is installed', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'package.json'), 'utf8'));
    expect(pkg.dependencies['lucide-react-native']).toBeDefined();
    const others = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
      .filter((d) => /icon|vector/i.test(d) && d !== 'lucide-react-native');
    expect(others).toEqual([]);
  });

  it('the three former wrapper consumers import their icons from lucide', () => {
    for (const rel2 of [
      'app/(college_admin)/payment-settings.tsx',
      'app/(college_admin)/subscription.tsx',
      'app/(faculty)/exam-generator.tsx',
    ]) {
      const src = fs.readFileSync(path.join(FRONTEND, rel2), 'utf8');
      if (!src.includes("from 'lucide-react-native'")) throw new Error(`${rel2} has no lucide import`);
    }
  });

  it('lucide is widely used (the consolidation did not create a second island)', () => {
    const users = FILES.filter((f) => fs.readFileSync(f, 'utf8').includes("from 'lucide-react-native'"));
    // 114 files at 4.3 (was 101 .tsx-only before the migration; +3 migrated screens, wrapper deleted)
    expect(users.length).toBeGreaterThanOrEqual(100);
  });
});
