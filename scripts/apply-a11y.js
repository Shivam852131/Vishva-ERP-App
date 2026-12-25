// scripts/apply-a11y.js — Phase 4.1 (UI-007) codemod.
//
// For every raw <Pressable>/<TouchableOpacity>/<Switch> in frontend/app/** and
// frontend/src/** that lacks an explicit accessibilityLabel:
//   1. label from scripts/a11y-labels.json (hand-authored, key = path:line), else
//   2. derived from the element's own text content: first static string wins;
//      conditionals of strings keep the conditional; a spinner branch is ignored
//      in favour of the text branch; other expressions are template-wrapped so
//      the prop is always a `string` for tsc.
// It also adds `accessibilityRole="button"` wherever a raw control has none, and
// `hitSlop={8}` on icon-only controls (no text content, not a backdrop) so small
// targets stay tappable. Formatting outside the inserted attributes is untouched.
// `--dry` reports without writing; `--verbose` lists every insertion.
const fs = require('fs');
const path = require('path');
const ts = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'typescript'));

const ROOT = path.join(__dirname, '..');
const FRONT = path.join(ROOT, 'frontend');
const MAP = JSON.parse(fs.readFileSync(path.join(__dirname, 'a11y-labels.json'), 'utf8'));
const DRY = process.argv.includes('--dry');
const VERBOSE = process.argv.includes('--verbose');

const FILES = [];
for (const base of [path.join(FRONT, 'app'), path.join(FRONT, 'src')]) {
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx|jsx)$/.test(e.name)) FILES.push(p);
    }
  })(base);
}

const keyOf = (f, line) => path.relative(FRONT, f).split(path.sep).join('/') + ':' + line;

let preLabel = 0;
let preRole = 0;
let preSlop = 0;
let addedLabel = 0;
let addedRole = 0;
let addedSlop = 0;
let switchHandled = 0;
const injected = [];
const missing = [];
const spreads = [];
let filesChanged = 0;

for (const f of FILES) {
  const src = fs.readFileSync(f, 'utf8');
  preLabel += (src.match(/\baccessibilityLabel=/g) || []).length;
  preRole += (src.match(/\baccessibilityRole=/g) || []).length;
  preSlop += (src.match(/\bhitSlop=/g) || []).length;

  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true,
    f.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TSX);
  const edits = [];
  const attrOf = (open, name) =>
    (open.attributes.properties || []).find((a) => ts.isJsxAttribute(a) && a.name.text === name) || null;

  const collapse = (t) => t.replace(/\s+/g, ' ').trim();
  const S = (text) => ({ kind: 'static', text });
  const E = (text) => ({ kind: 'expr', text });
  const T = (text) => ({ kind: 'template', text });

  // First "content" of an element: static string > template/expr > nested JSX.
  // Icons (self-closing uppercase components without text) yield null.
  const resolve = (n) => {
    if (!n) return null;
    if (ts.isJsxText(n)) { const t = collapse(n.text); return t ? S(t) : null; }
    if (ts.isJsxExpression(n)) return resolve(n.expression);
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      const t = collapse(n.text);
      return t ? S(t) : null;
    }
    if (ts.isTemplateExpression(n)) return T(n.getText(sf));
    if (ts.isConditionalExpression(n)) {
      const a = resolve(n.whenTrue);
      const b = resolve(n.whenFalse);
      if (a && b && a.kind === 'static' && b.kind === 'static') {
        // flatten to the extracted strings (branch JSX may span lines)
        const q = (t) => `'${t.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
        return E(`(${n.condition.getText(sf)}) ? ${q(a.text)} : ${q(b.text)}`);
      }
      if (a && a.kind !== 'none' && !b) return a; // spinner branch: use the text branch
      if (b && b.kind !== 'none' && !a) return b;
      if (a && b) return E(n.getText(sf));
      return null;
    }
    if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
      for (const c of n.children) { const r = resolve(c); if (r) return r; }
      return null;
    }
    if (ts.isJsxSelfClosingElement(n)) return null; // icon
    if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) return null;
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)) {
      return resolve(n.expression); // unwrap so JSX/text branches resolve properly
    }
    if (ts.isBinaryExpression(n)) {
      // `cond && <JSX>`: the content is the right operand; other binaries
      // (string concat, `||` defaults) are expressions to template-wrap
      if (n.operatorToken.getText(sf) === '&&') return resolve(n.right);
      return E(n.getText(sf));
    }
    if (ts.isIdentifier(n) || ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)
      || ts.isCallExpression(n) || ts.isAsExpression(n) || ts.isParenthesizedExpression(n)
      || ts.isNonNullExpression(n)) return E(n.getText(sf));
    return null;
  };

  const attrText = (r) => {
    if (r.kind === 'static') {
      const t = r.text;
      if (!t.includes('"')) return `accessibilityLabel="${t}"`;
      return `accessibilityLabel={'${t.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'}`;
    }
    if (r.kind === 'template') return `accessibilityLabel={${r.text}}`;
    // an expression that already contains backticks must not be template-wrapped
    // (nested templates are a syntax error) - brace-wrap it instead
    if (r.text.includes('`')) return `accessibilityLabel={(${r.text})}`;
    return 'accessibilityLabel={`' + r.text + '`}';
  };

  const visit = (node) => {
    let open = null;
    let children = [];
    if (ts.isJsxSelfClosingElement(node)) { open = node; }
    else if (ts.isJsxElement(node)) { open = node.openingElement; children = node.children; }
    else { ts.forEachChild(node, visit); return; }

    const tag = open.tagName.getText(sf);
    if (tag !== 'Pressable' && tag !== 'TouchableOpacity' && tag !== 'Switch') {
      ts.forEachChild(node, visit);
      return;
    }

    const line = sf.getLineAndCharacterOfPosition(open.getStart(sf)).line + 1;
    const k = keyOf(f, line);
    const hasLabel = !!attrOf(open, 'accessibilityLabel');
    const hasRole = !!attrOf(open, 'accessibilityRole');
    const hasSlop = !!attrOf(open, 'hitSlop');
    if ((open.attributes.properties || []).some((a) => ts.isJsxSpreadAttribute(a))) spreads.push(k);

    let snippet = MAP[k] || null;
    if (tag === 'Switch') {
      if (!hasLabel) {
        if (snippet) switchHandled++;
        else missing.push(`${k} Switch`);
      }
    } else if (!hasLabel && !snippet) {
      const r = children.map(resolve).find(Boolean) || null;
      if (r) snippet = attrText(r);
      else missing.push(k);
    }

    let add = '';
    if (!hasLabel && snippet) add += ` ${snippet}`;
    if (!hasRole && tag !== 'Switch' && !(snippet && snippet.includes('accessibilityRole'))) {
      add += ' accessibilityRole="button"';
    }
    if (!hasSlop && tag !== 'Switch') {
      const styleText = attrOf(open, 'style') ? attrOf(open, 'style').getText(sf) : '';
      const isBackdrop = /absoluteFill|backdrop/i.test(styleText);
      const hasContent = children.some((c) => resolve(c));
      if (!hasContent && !isBackdrop && !(snippet && snippet.includes('hitSlop'))) add += ' hitSlop={8}';
    }

    if (add) {
      const at = open.getEnd() - (ts.isJsxSelfClosingElement(open) ? 2 : 1);
      edits.push({ start: at, text: add });
      if (VERBOSE) console.log(`  ${k} ->${add}`);
      injected.push(`${k} ->${add.trim().slice(0, 120)}`);
      if (add.includes('accessibilityLabel')) addedLabel++;
      if (add.includes('accessibilityRole')) addedRole++;
      if (add.includes('hitSlop')) addedSlop++;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  if (edits.length) {
    filesChanged++;
    if (!DRY) {
      let out = src;
      for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.start);
      fs.writeFileSync(f, out, 'utf8');
    }
  }
}

console.log(`${DRY ? '[dry] ' : ''}files changed: ${filesChanged}`);
console.log(`attrs added -> label: ${addedLabel}, role: ${addedRole}, hitSlop: ${addedSlop}, switch entries: ${switchHandled}`);
console.log(`totals before -> label: ${preLabel}, role: ${preRole}, hitSlop: ${preSlop}`);
console.log(`totals after  -> label: ${preLabel + addedLabel}, role: ${preRole + addedRole}, hitSlop: ${preSlop + addedSlop}`);
if (spreads.length) console.log(`NOTE: ${spreads.length} controls use attribute spreads: ${spreads.slice(0, 10).join(', ')}`);
if (missing.length) {
  console.log(`\nMISSING (${missing.length}) - no map entry and no derivable text; add to a11y-labels.json:`);
  missing.forEach((m) => console.log('  ' + m));
  process.exit(1);
}
if (VERBOSE) { console.log('\ninjected:'); injected.forEach((i) => console.log('  ' + i)); }
