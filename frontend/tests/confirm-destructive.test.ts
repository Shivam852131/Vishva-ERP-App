/**
 * UI-012 (Phase 4.2): every destructive action is confirmed before it runs.
 *
 * Evidence measured 2026-10-28: 21 hand-rolled `Alert.alert` cancel/destructive
 * pairs (varying button labels: 'Cancel'/'Keep'/'Keep Pass' + 'Delete'/'Remove'
 * /'Vacate Bed'/...) and 8 inline "tap again to confirm" flows (`if (!confirmX)
 * { setConfirmX(true); return; }`).
 *
 * The Phase 4.2 pass introduced `src/utils/confirm.ts#confirmDestructive()` —
 * the one shared confirmation (Cancel + a destructive-labelled confirm button,
 * labels and messages preserved per call site) — and migrated all 21 alert
 * pairs onto it via `scripts/apply-confirm.js`. The 8 tap-again flows stay:
 * they are deliberate inline UX (no modal) and still satisfy "all deletes
 * prompt".
 *
 * The gate asserts, per press handler that reaches a destructive action
 * (`method: 'DELETE'`, a delete-ish API endpoint, or a same-file delete-ish
 * callee), that one of the two confirmation styles is present — same-file,
 * one callee level deep, matching how the app wires deletes.
 */
import fs from 'fs';
import path from 'path';
import * as ts from 'typescript';

const FRONTEND = path.join(__dirname, '..');
const DIRS = [path.join(FRONTEND, 'app'), path.join(FRONTEND, 'src')];
const APP = path.join(FRONTEND, 'app');
const INVENTORY = path.join(__dirname, '..', '..', 'docs', 'SCREEN_INVENTORY.md');

const DESTRUCT_PATH =
  /(delete|remove|destroy|revoke|reject|suspend|deactivate|terminate|unenroll|withdraw)/i;

function collect(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx|jsx)$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

type Finding = { where: string; why: string };

function scan(): { destructive: Finding[]; unguarded: Finding[]; confirmFiles: Set<string> } {
  const destructive: Finding[] = [];
  const unguarded: Finding[] = [];
  const confirmFiles = new Set<string>();

  // ── parse every file once; a screen's handlers may stay in its app/ route
  // file while the Pressable that calls them moved into a src/screens/<feature>/
  // extract (PERF-003), so onPress identifiers resolve against the whole screen
  // UNIT: the app route file + its (transitive) @/src/screens/... imports.
  interface Parsed {
    f: string; rel: string; src: string; sf: ts.SourceFile;
    handlers: Map<string, ts.Node>; screenImports: string[];
  }
  const parsed: Parsed[] = [];
  for (const dir of DIRS) {
    for (const f of collect(dir)) {
      const src = fs.readFileSync(f, 'utf8');
      const rel = path.relative(FRONTEND, f).split(path.sep).join('/');
      if (/\bconfirmDestructive\s*\(/.test(src)) confirmFiles.add(rel);
      const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true,
        f.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TSX);
      const handlers = new Map<string, ts.Node>();
      const collectFns = (n: ts.Node) => {
        if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer
          && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))) {
          handlers.set(n.name.text, n.initializer);
        } else if (ts.isFunctionDeclaration(n) && n.name) handlers.set(n.name.text, n);
        ts.forEachChild(n, collectFns);
      };
      collectFns(sf);
      const screenImports = [...src.matchAll(/from '(@\/src\/screens\/[^']+)'/g)]
        .map((m) => path.join(FRONTEND, m[1].replace('@/', '').replace(/\.tsx?$/, '') + '.tsx'))
        .filter((p) => fs.existsSync(p));
      parsed.push({ f, rel, src, sf, handlers, screenImports });
    }
  }
  const byFile = new Map(parsed.map((p) => [p.f, p]));
  // transitive @/src/screens/... closure of an app route file
  const closureOf = (rootFile: string): Set<string> => {
    const out = new Set<string>([rootFile]);
    const queue = [rootFile];
    while (queue.length) {
      const p = byFile.get(queue.pop()!);
      if (!p) continue;
      for (const imp of p.screenImports) if (!out.has(imp)) { out.add(imp); queue.push(imp); }
    }
    return out;
  };
  // extract -> the app route file(s) that render it
  const importers = new Map<string, string[]>();
  for (const p of parsed) {
    if (!p.f.startsWith(APP)) continue;
    for (const imp of p.screenImports) {
      if (!importers.has(imp)) importers.set(imp, []);
      importers.get(imp)!.push(p.f);
    }
  }
  // a file's handler scope = its own + every file of its screen unit
  const unitHandlers = (p: Parsed): Map<string, ts.Node> => {
    const roots = p.f.startsWith(APP) ? [p.f] : (importers.get(p.f) ?? []);
    const files = new Set<string>([p.f]);
    for (const r of roots) for (const x of closureOf(r)) files.add(x);
    const map = new Map<string, ts.Node>();
    for (const x of files) {
      const q = byFile.get(x);
      if (q) for (const [k, v] of q.handlers) if (!map.has(k)) map.set(k, v);
    }
    return map;
  };

  for (const p of parsed) {
    const { f, rel, src, sf } = p;
    const handlers = unitHandlers(p);

      // getText() without the sourceFile arg: callee nodes may come from
      // another file of the same screen unit (PERF-003 extracts), where
      // getText(sf) would slice the wrong file's text
      const text = (n: ts.Node) => n.getText();
      const destructiveIn = (fn: ts.Node, depth: number): string | null => {
        const t = text(fn);
        if (/method:\s*'DELETE'/.test(t)) return 'method DELETE';
        const paths = [...t.matchAll(/api(?:WithToken)?(<[^>]*>)?\(\s*[`'"]([^`'"]+)/g)].map((m) => m[0]);
        if (paths.some((p) => DESTRUCT_PATH.test(p))) return 'delete-ish endpoint';
        if (depth > 0) {
          for (const m of t.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
            const callee = handlers.get(m[1]);
            if (callee && callee !== fn) {
              const why = destructiveIn(callee, depth - 1);
              if (why) return `${why} via ${m[1]}()`;
            }
          }
        }
        for (const m of t.matchAll(/\b((?:do)?(?:delete|remove|destroy|revoke|reject|suspend|terminate|withdraw|purge|deactivate|unenroll|archive)\w*)\s*\(/gi)) {
          if (m.index > 0 && t[m.index - 1] === '.') continue; // Set/Object .delete()
          if (handlers.has(m[1])) continue; // resolved above
          return `calls ${m[1]}()`;
        }
        return null;
      };
      const guardedIn = (fn: ts.Node, depth: number): string | null => {
        const t = text(fn);
        if (/\bconfirmDestructive\s*\(/.test(t)) return 'confirmDestructive';
        // tap-again: `if (!x) { setX(true); return; }` or `confirmX !== id` guards
        if (/\bconfirm[A-Z]\w*\s*(!==|===)/.test(t)) return 'tap-again';
        if (/if\s*\(\s*!\s*\w+\)\s*\{\s*set[A-Z]\w*\(true\)\s*;\s*return/.test(t)) return 'tap-again';
        if (/Alert\.alert/.test(t)) return 'Alert.alert';
        if (depth > 0) {
          for (const m of t.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
            const callee = handlers.get(m[1]);
            if (callee && callee !== fn) {
              const g = guardedIn(callee, depth - 1);
              if (g) return g;
            }
          }
        }
        return null;
      };

      const visit = (node: ts.Node) => {
        if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
          for (const a of node.attributes.properties) {
            if (!ts.isJsxAttribute(a) || !ts.isIdentifier(a.name)) continue;
            if (!/^on(Press|LongPress)/.test(a.name.text)) continue;
            let target: ts.Node | null = null;
            let label = '';
            const iv = a.initializer;
            if (iv && ts.isJsxExpression(iv)) {
              const e = iv.expression;
              if (e && (ts.isArrowFunction(e) || ts.isFunctionExpression(e))) { target = e; label = 'inline'; }
              else if (e && ts.isIdentifier(e)) { target = handlers.get(e.text) || null; label = `${e.text}()`; }
            }
            if (!target) continue;
            const line = sf.getLineAndCharacterOfPosition(a.getStart(sf)).line + 1;
            const why = destructiveIn(target, 1);
            if (!why) continue;
            const where = `${rel}:${line} <${node.tagName.getText(sf)} onPress=${label}>`;
            destructive.push({ where, why });
            if (!guardedIn(target, 1)) unguarded.push({ where, why });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
  }
  return { destructive, unguarded, confirmFiles };
}

const { destructive, unguarded, confirmFiles } = scan();
const where = (f: Finding[]) => f.map((x) => `${x.where} [${x.why}]`);

describe('UI-012: destructive actions confirm first', () => {
  it('confirmDestructive() exists and wraps a cancel + destructive alert', () => {
    const src = fs.readFileSync(path.join(FRONTEND, 'src', 'utils', 'confirm.ts'), 'utf8');
    expect(src).toMatch(/export function confirmDestructive/);
    expect(src).toMatch(/Alert\.alert\(title, message, buttons\)/);
    expect(src).toMatch(/style: 'cancel'/);
    expect(src).toMatch(/style: 'destructive'/);
    expect(src).toMatch(/confirmLabel = 'Delete'/);
    expect(src).toMatch(/cancelLabel = 'Cancel'/);
  });

  it('the scanner finds a meaningful number of destructive press targets', () => {
    // sanity: the detector must actually fire (22 at 4.2: 14 alert-guarded + 8 tap-again)
    expect(destructive.length).toBeGreaterThan(20);
  });

  it('every press-bound destructive action is confirmed', () => {
    expect(where(unguarded)).toEqual([]);
  });

  it('every screen calling confirmDestructive imports it from src/utils/confirm', () => {
    for (const rel of confirmFiles) {
      const src = fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
      if (!/import \{ confirmDestructive \} from '[^']*utils\/confirm'/.test(src)) {
        throw new Error(`${rel} calls confirmDestructive without importing it`);
      }
    }
    expect(confirmFiles.size).toBeGreaterThanOrEqual(17); // 17 files at 4.2
  });

  it('SCREEN_INVENTORY section 1 reports the live confirmation counts', () => {
    const md = fs.readFileSync(INVENTORY, 'utf8');
    const row = md.match(/^\|\s*Screens referencing a confirmation prompt\s*\|\s*\*?\*?(\d+)\*?\*?\s*\|/m);
    // live: screens with confirmDestructive OR an Alert cancel-button pair
    const live = [...collect(path.join(FRONTEND, 'app'))]
      .filter((f) => {
        const s = fs.readFileSync(f, 'utf8');
        if (/\bconfirmDestructive\s*\(/.test(s)) return true;
        // window = from each Alert.alert( to the next one (capped): a cancel
        // button belongs to the alert that precedes it, so don't bleed forward
        for (let i = s.indexOf('Alert.alert('); i !== -1; i = s.indexOf('Alert.alert(', i + 1)) {
          const nxt = s.indexOf('Alert.alert(', i + 1);
          if (s.slice(i, nxt === -1 ? i + 2000 : Math.min(nxt, i + 2000)).includes("style: 'cancel'")) return true;
        }
        return false;
      }).length;
    if (!row) throw new Error('inventory must carry the confirmation-screens row');
    expect(Number(row[1])).toBe(live);
  });
});
