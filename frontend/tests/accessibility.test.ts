/**
 * UI-007 (Phase 4.1): every interactive control is labelled, has a role, and
 * icon-only targets have a hitSlop.
 *
 * The 4.1 pass (scripts/apply-a11y.js + scripts/a11y-labels.json) labelled every
 * raw <Pressable>/<TouchableOpacity>/<Switch> in frontend/app/** and
 * frontend/src/**:
 *
 *   - label from the control's own text where it has one (static strings,
 *     string conditionals, `cond && <JSX>` guards, `||` defaults - all
 *     template-wrapped so the prop is always a `string`), otherwise from the
 *     hand-authored map for icon-only controls (Close / Clear search / Delete x
 *     / ...), including the 12 <Switch>es (label + role="switch");
 *   - `accessibilityRole="button"` on every raw control that had none;
 *   - `hitSlop={8}` on icon-only controls (no text content; full-screen
 *     backdrops exempt) so small targets stay tappable.
 *
 * Shared components (src/ui.tsx Button/GradientButton/ChipBtn/PageHeader/Card,
 * ToastContext, UserManagement, Jitsi modal) were labelled at the source, so a
 * screen using <ChipBtn label="..."/> is labelled without any screen change.
 *
 * Scope note: <TextInput> (237) is not asserted here - its `placeholder`
 * already serves as the accessibility hint on both platforms; adding explicit
 * labels is a documented follow-up, not part of the roadmap's verification
 * ("no Pressable/TouchableOpacity without accessibilityLabel").
 *
 * Screens with zero labels are exactly the style-less aliases and the screens
 * with no interactive controls at all (splash, analytics, ...): RN announces
 * their child text without any control to label.
 */
import fs from 'fs';
import path from 'path';
import * as ts from 'typescript';

const INVENTORY = path.join(__dirname, '..', '..', 'docs', 'SCREEN_INVENTORY.md');
const FRONTEND = path.join(__dirname, '..');
const APP = path.join(FRONTEND, 'app');
const SRC = path.join(FRONTEND, 'src');

const CONTROL_TAGS = new Set(['Pressable', 'TouchableOpacity', 'Switch']);

type Ctl = { file: string; line: number; tag: string; label: boolean; role: boolean; slop: boolean; content: boolean; backdrop: boolean };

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

/**
 * A screen plus the components it pulled out into src/screens/<feature>/
 * (PERF-003 splits). Split screens keep their labelled controls — the gate
 * must see them, or the screen looks label-less.
 */
function screenSources(file: string): string[] {
  const src = fs.readFileSync(file, 'utf8');
  const files = [file];
  for (const m of src.matchAll(/from '(@\/src\/screens\/[^']+)'/g)) {
    const p = path.join(FRONTEND, m[1].replace('@/', '').replace(/\.tsx?$/, '') + '.tsx');
    if (fs.existsSync(p)) files.push(p);
  }
  return files;
}

function screenHasLabel(file: string): boolean {
  return screenSources(file).some((f) => /\baccessibilityLabel=/.test(fs.readFileSync(f, 'utf8')));
}

function hasContent(children: readonly ts.Node[], sf: ts.SourceFile): boolean {
  const expr = (e: ts.Expression | undefined): boolean => {
    if (!e) return false;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text.trim().length > 0;
    if (ts.isConditionalExpression(e)) return expr(e.whenTrue) || expr(e.whenFalse);
    if (ts.isBinaryExpression(e)) return e.operatorToken.getText(sf) === '&&' ? expr(e.right) : true;
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e)) return expr(e.expression);
    if (ts.isJsxElement(e) || ts.isJsxFragment(e)) return e.children.some(visit);
    if (ts.isJsxSelfClosingElement(e)) return false; // icon
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e) || ts.isObjectLiteralExpression(e)) return false;
    return true; // identifier / call / template / etc. render text
  };
  const visit = (n: ts.Node): boolean => {
    if (ts.isJsxText(n)) return n.text.trim().length > 0;
    if (ts.isJsxExpression(n)) return expr(n.expression);
    if (ts.isJsxElement(n) || ts.isJsxFragment(n)) return n.children.some(visit);
    return false;
  };
  return children.some(visit);
}

function controls(dir: string): Ctl[] {
  const out: Ctl[] = [];
  for (const f of collect(dir)) {
    const src = fs.readFileSync(f, 'utf8');
    const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true,
      f.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      let open: ts.JsxOpeningElement | ts.JsxSelfClosingElement | null = null;
      let children: readonly ts.Node[] = [];
      if (ts.isJsxSelfClosingElement(node)) { open = node; }
      else if (ts.isJsxElement(node)) { open = node.openingElement; children = node.children; }
      else { ts.forEachChild(node, visit); return; }

      const tag = open.tagName.getText(sf);
      if (CONTROL_TAGS.has(tag)) {
        const propName = (a: ts.JsxAttribute) => (ts.isIdentifier(a.name) ? a.name.text : '');
        const attr = (name: string) =>
          (open!.attributes.properties || []).some((a) => ts.isJsxAttribute(a) && propName(a) === name);
        const styleAttr = (open.attributes.properties || [])
          .find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && propName(a) === 'style');
        const styleText = styleAttr ? styleAttr.getText(sf) : '';
        out.push({
          file: path.relative(FRONTEND, f).split(path.sep).join('/'),
          line: sf.getLineAndCharacterOfPosition(open.getStart(sf)).line + 1,
          tag,
          label: attr('accessibilityLabel'),
          role: attr('accessibilityRole'),
          slop: attr('hitSlop'),
          content: hasContent(children, sf),
          backdrop: /absoluteFill|backdrop/i.test(styleText),
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return out;
}

const appControls = controls(APP);
const srcControls = controls(SRC);
const where = (c: Ctl[]) => c.map((x) => `${x.file}:${x.line} <${x.tag}>`);

describe('UI-007: every interactive control is labelled, roled and tappable', () => {
  it('parses both trees (110 screens + shared components)', () => {
    expect(collect(APP).length).toBe(110);
    // 544 + 260 = 804 at 5.3 — identical to the app-side total before the
    // PERF-003 splits moved screen controls into src/screens/<feature>/
    // extracts (593 + 211 = 804 just after id-card; 727 + 65 = 792 at 4.1).
    // The combined count is the stable invariant; per-tree floors are only
    // sanity bounds, so the app floor stays loose as more controls migrate.
    expect(appControls.length + srcControls.length).toBeGreaterThan(650);
    expect(appControls.length).toBeGreaterThan(400);
    expect(srcControls.length).toBeGreaterThan(150);
  });

  it('every raw Pressable/TouchableOpacity/Switch in app/** has an accessibilityLabel', () => {
    const unlabelled = appControls.filter((c) => !c.label);
    expect(where(unlabelled)).toEqual([]);
  });

  it('every raw control in src/** has an accessibilityLabel', () => {
    const unlabelled = srcControls.filter((c) => !c.label);
    expect(where(unlabelled)).toEqual([]);
  });

  it('every raw control has an accessibilityRole', () => {
    const roleless = [...appControls, ...srcControls].filter((c) => !c.role);
    expect(where(roleless)).toEqual([]);
  });

  it('every icon-only control (no text content, not a backdrop) has a hitSlop', () => {
    const small = [...appControls, ...srcControls]
      .filter((c) => c.tag !== 'Switch' && !c.content && !c.backdrop && !c.slop);
    expect(where(small)).toEqual([]);
  });

  it('every screen with interactive controls has at least one label', () => {
    const byScreen = new Map<string, number>();
    for (const c of appControls) {
      const screen = c.file.replace(/^app\//, '').replace(/\.(tsx|jsx)$/, '');
      byScreen.set(screen, (byScreen.get(screen) || 0) + 1);
    }
    const missing = [...byScreen.entries()]
      .filter(([screen]) => {
        // screens are .tsx or .jsx (localshare-*) - resolve the real file
        const file = ['.tsx', '.jsx']
          .map((ext) => path.join(APP, `${screen}${ext}`))
          .find((p) => fs.existsSync(p));
        if (!file) throw new Error(`no source file for screen ${screen}`);
        return !screenHasLabel(file);
      });
    expect(missing.map(([s]) => s)).toEqual([]);
  });

  it('the only screens without labels are control-less aliases and splash/analytics-class screens', () => {
    const zero: string[] = [];
    for (const f of collect(APP)) {
      if (!screenHasLabel(f)) zero.push(path.relative(APP, f).split(path.sep).join('/'));
    }
    expect(zero.sort()).toEqual([
      '(college_admin)/hostel-admin.tsx', '(college_admin)/profile.tsx',
      '(faculty)/ai.tsx', '(faculty)/profile.tsx', '(parent)/fees.tsx', '(parent)/profile.tsx',
      '(student)/fees.tsx', '(super_admin)/profile.tsx',
      'analytics.tsx', 'attendance-live.tsx', 'events.tsx', 'gatepass.tsx', 'index.tsx',
      'localshare-active.jsx', 'localshare-join.jsx',
    ]); // 9 aliases + 6 control-less screens; the three (super_admin) screens
    // left this list in Phase 6.1 — they are real, labelled screens now
    // `(college_admin)/users.tsx` no longer lists: it renders the labelled
    // `src/screens/admin/UserManagement` extract (screenSources()).
  });

  it('SCREEN_INVENTORY section 1 reports the live accessibility counts', () => {
    const md = fs.readFileSync(INVENTORY, 'utf8');
    const totals = md.match(
      /^\|\s*Total `accessibilityLabel` \/ `accessibilityRole` \/ `hitSlop`\s*\|\s*([\d,]+)\s*\/\s*([\d,]+)\s*\/\s*([\d,]+)\s*\|/m,
    );
    expect(totals).not.toBeNull();
    const live = (re: RegExp) =>
      [...collect(APP), ...collect(SRC)]
        .reduce((n, f) => n + ((fs.readFileSync(f, 'utf8').match(re) || []).length), 0);
    const num = (s: string) => Number(s.replace(/,/g, ''));
    expect(num(totals![1])).toBe(live(/\baccessibilityLabel=/g));
    expect(num(totals![2])).toBe(live(/\baccessibilityRole=/g));
    expect(num(totals![3])).toBe(live(/\bhitSlop=/g));

    const zeroRow = md.match(
      /^\|\s*Screens with \*\*zero\*\* `accessibilityLabel`\s*\|\s*\*\*(\d+)\*\*\s*\|\s*\*\*(\d+)\*\*\s*\|\s*(\d+)\s*\|/m,
    );
    expect(zeroRow).not.toBeNull();
    // 15 zero-label screens: 9 aliases + 6 control-less standalone screens
    // (Phase 6.1: the three real (super_admin) screens left this list)
    expect(Number(zeroRow![1])).toBe(15);
    expect(Number(zeroRow![2])).toBe(6);
    expect(Number(zeroRow![3])).toBe(9);

    const noLabelRow = md.match(
      /^\|\s*Screens with interactive controls but no label\s*\|\s*\*\*(\d+)\*\*\s*\|/m,
    );
    expect(noLabelRow).not.toBeNull();
    expect(Number(noLabelRow![1])).toBe(0);
  });
});
