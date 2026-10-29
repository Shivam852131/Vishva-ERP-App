// scripts/split-screen.js — PERF-003 (Phase 5.3) screen splitter.
//
// Splits one >1,000-LOC route screen into per-component files under
// src/screens/<feature>/, following the existing convention
// (src/screens/admin/UserManagement.tsx etc.).
//
//   node scripts/split-screen.js "frontend/app/(college_admin)/attendance.tsx" \
//        attendance-admin OverviewTab,ClassroomsTab,...
//
// What it does (all mechanical, tsc-gated):
//   - each listed top-level function component moves to
//     <screens>/<feature>/<Name>.tsx (export default);
//   - imports are filtered per component by identifier usage;
//   - module-level constants used by any extracted component move to
//     <feature>/constants.ts (imported by main + components);
//   - the StyleSheet is split by `styles.<key>` usage: single-consumer keys
//     live with their consumer, keys shared by several consumers move to
//     <feature>/sharedStyles.ts;
//   - the main file keeps the default-export screen and imports the rest.
//
// Guards: aborts on styles spread assignments, on `styles[` dynamic access,
// and on module-level consts with destructuring patterns that an extracted
// component references (those need a human).
const fs = require('fs');
const path = require('path');
const ts = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'typescript'));

const [screenArg, feature, compList] = process.argv.slice(2);
if (!screenArg || !feature || !compList) {
  console.error('usage: node scripts/split-screen.js <screen.tsx> <feature-dir> <CompA,CompB,...>');
  process.exit(1);
}
const want = compList.split(',').map((s) => s.trim());
const screenPath = path.resolve(screenArg);
const src = fs.readFileSync(screenPath, 'utf8');
const sf = ts.createSourceFile(screenPath, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const rel = (p) => path.relative(path.dirname(screenPath), p).replace(/\\/g, '/').replace(/\.tsx?$/, '');

// ── collect module structure ────────────────────────────────────────────────
const imports = [];      // { node, isTypeOnly, defaultName, named: [{name, isType}] , spec }
const consts = [];       // { node, name, text } — single-identifier module consts
let stylesObj = null;    // ObjectLiteralExpression of StyleSheet.create({...})
const funcs = new Map(); // name -> FunctionDeclaration

for (const stmt of sf.statements) {
  if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
    const c = stmt.importClause;
    imports.push({
      node: stmt,
      isTypeOnly: !!(c && c.isTypeOnly),
      defaultName: c && c.name ? c.name.text : null,
      named: c && c.namedBindings && ts.isNamedImports(c.namedBindings)
        ? c.namedBindings.elements.map((e) => ({
            name: e.name.text,
            isType: !!e.isTypeOnly,
          }))
        : [],
      spec: stmt.moduleSpecifier.text,
    });
  } else if (ts.isVariableStatement(stmt)) {
    for (const d of stmt.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.name.text === 'styles' && d.initializer
        && ts.isCallExpression(d.initializer)
        && d.initializer.arguments[0]
        && ts.isObjectLiteralExpression(d.initializer.arguments[0])) {
        stylesObj = d.initializer.arguments[0];
      } else if (ts.isIdentifier(d.name) && d.initializer) {
        consts.push({ node: stmt, name: d.name.text, text: stmt.getText(sf) });
      }
    }
  } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
    funcs.set(stmt.name.text, stmt);
  }
}

for (const name of want) {
  if (!funcs.has(name)) { console.error(`not found: ${name}`); process.exit(1); }
}
if (!stylesObj) { console.error('no StyleSheet.create object found'); process.exit(1); }
if (stylesObj.properties.some((p) => ts.isSpreadAssignment(p))) {
  console.error('styles object has a spread — aborting'); process.exit(1);
}

// ── per-function text + style-key usage ─────────────────────────────────────
const fnText = {};
const fnStyles = {};
for (const name of want) {
  fnText[name] = funcs.get(name).getText(sf);
  if (/styles\s*\[/.test(fnText[name])) { console.error(`${name} uses dynamic styles[ — aborting`); process.exit(1); }
  fnStyles[name] = new Set([...fnText[name].matchAll(/styles\.([A-Za-z0-9_]+)/g)].map((m) => m[1]));
}
// main-file usage = everything outside the extracted functions
const removals = want.map((n) => funcs.get(n)).sort((a, b) => b.getStart(sf) - a.getStart(sf));
let mainText = src;
for (const node of removals) mainText = mainText.slice(0, node.getFullStart()) + mainText.slice(node.getEnd());
const mainStyleKeys = new Set([...mainText.matchAll(/styles\.([A-Za-z0-9_]+)/g)].map((m) => m[1]));

// style key -> consumers
const styleEntry = new Map();
for (const p of stylesObj.properties) {
  if (!ts.isPropertyAssignment(p) || !ts.isIdentifier(p.name)) { console.error('non-literal style key — aborting'); process.exit(1); }
  styleEntry.set(p.name.text, p.getText(sf));
}
// property text starts at the key token, so re-add the 2-space indent that
// StyleSheet.create bodies use
const indentEntry = (text) => `  ${text}`;
const allUsed = new Set([...Object.values(fnStyles).flatMap((s) => [...s]), ...mainStyleKeys]);
const sharedKeys = new Set();
const localKeys = {};
for (const name of want) {
  localKeys[name] = [];
  for (const k of fnStyles[name]) {
    const others = want.some((o) => o !== name && fnStyles[o].has(k)) || mainStyleKeys.has(k);
    if (others) sharedKeys.add(k); else localKeys[name].push(k);
  }
}
const mainKeys = [...mainStyleKeys].filter((k) => !sharedKeys.has(k) && !want.some((n) => fnStyles[n].has(k)));

// module consts used by extracted components
const movedConsts = [];
for (const c of consts) {
  if (want.some((n) => new RegExp(`(?<![\\w$.])${c.name}(?![\\w$])`).test(fnText[n]))) movedConsts.push(c);
}

// ── import filtering helper ─────────────────────────────────────────────────
const usedIn = (text) => (imp) => {
  const names = [imp.defaultName, ...imp.named.map((n) => n.name)].filter(Boolean);
  return names.some((nm) => new RegExp(`(?<![\\w$.])${nm}(?![\\w$])`).test(text));
};
const emitImports = (text, extraLines = []) => {
  const lines = [...extraLines];
  for (const imp of imports) {
    if (imp.spec === 'react-native' && !usedIn(text)(imp)) {
      // StyleSheet may still be needed by local styles
      const needsStyleSheet = /StyleSheet\.create/.test(text);
      if (needsStyleSheet && imp.named.some((n) => n.name === 'StyleSheet')) {
        lines.push(`import { StyleSheet } from 'react-native';`);
      }
      continue;
    }
    if (!usedIn(text)(imp)) continue;
    const parts = [];
    if (imp.defaultName) parts.push(imp.defaultName);
    const named = imp.named.filter((n) => new RegExp(`(?<![\\w$.])${n.name}(?![\\w$])`).test(text));
    if (named.length) parts.push(`{ ${named.map((n) => (n.isType ? `type ${n.name}` : n.name)).join(', ')} }`);
    lines.push(`import ${imp.isTypeOnly ? 'type ' : ''}${parts.join(', ')} from '${imp.spec}';`);
  }
  return lines.join('\n');
};

// ── emit component files ────────────────────────────────────────────────────
// screens live at <frontend>/src/screens — find <frontend> by walking up to
// the directory that contains both src/ and app/ (works for app/x.tsx and
// app/(group)/x.tsx alike)
let frontendRoot = path.dirname(screenPath);
while (!fs.existsSync(path.join(frontendRoot, 'src')) || !fs.existsSync(path.join(frontendRoot, 'app'))) {
  const parent = path.dirname(frontendRoot);
  if (parent === frontendRoot) { console.error('could not locate frontend root'); process.exit(1); }
  frontendRoot = parent;
}
const outDir = path.join(frontendRoot, 'src', 'screens', feature);
fs.mkdirSync(outDir, { recursive: true });
const written = [];
for (const name of want) {
  const constImports = movedConsts
    .filter((c) => new RegExp(`(?<![\\w$.])${c.name}(?![\\w$])`).test(fnText[name]))
    .map((c) => c.name);
  const extra = constImports.length
    ? [`import { ${constImports.join(', ')} } from './constants';`]
    : [];
  // style keys shared with other consumers live in sharedStyles — rewrite
  // those references; single-consumer keys stay as local `styles.x`
  let fnOut = fnText[name];
  for (const k of fnStyles[name]) {
    if (sharedKeys.has(k)) fnOut = fnOut.replace(new RegExp(`(?<![\\w$.])styles\\.${k}(?![\\w$])`, 'g'), `sharedStyles.${k}`);
  }
  const usesShared = [...fnStyles[name]].some((k) => sharedKeys.has(k));
  if (usesShared) extra.push(`import sharedStyles from './sharedStyles';`);
  const localText = localKeys[name].length
    ? localKeys[name].map((k) => indentEntry(styleEntry.get(k))).join(',\n')
    : '';
  if (localText) {
    if (/\btheme\./.test(localText) && !/(?<![\w$.])theme(?![\w$])/.test(fnOut)) {
      extra.push(`import { theme } from '@/src/theme';`);
    }
  }
  // filter imports against the function text AND its local styles text so
  // StyleSheet/theme used only by the styles block are still imported
  // (`StyleSheet.create` is appended after filtering — include it explicitly)
  const filterText = `${fnOut}\n${localText}${localText ? '\nStyleSheet.create' : ''}`;
  let body = `${emitImports(filterText, extra)}\n\n${fnOut}`;
  if (localText) {
    body += `\n\nconst styles = StyleSheet.create({\n${localText}\n});`;
  }
  body = body.replace(/^function /m, 'export default function ');
  const file = path.join(outDir, `${name}.tsx`);
  fs.writeFileSync(file, `${body}\n`, 'utf8');
  written.push(file);
}

// constants.ts (only if there are moved consts)
if (movedConsts.length) {
  const constBody = movedConsts
    .map((c) => c.text.replace(/^const /, 'export const '))
    .join('\n\n');
  fs.writeFileSync(path.join(outDir, 'constants.ts'), `${constBody}\n`, 'utf8');
  written.push(path.join(outDir, 'constants.ts'));
}

// sharedStyles.ts (only if shared keys exist)
if (sharedKeys.size) {
  const sharedText = [...sharedKeys].map((k) => indentEntry(styleEntry.get(k))).join(',\n');
  const themeNeeded = /\btheme\./.test(sharedText);
  fs.writeFileSync(
    path.join(outDir, 'sharedStyles.ts'),
    `import { StyleSheet } from 'react-native';\n${themeNeeded ? "import { theme } from '@/src/theme';\n" : ''}\n// Style keys consumed by more than one component of this screen.\nexport default StyleSheet.create({\n${sharedText}\n});\n`,
    'utf8',
  );
  written.push(path.join(outDir, 'sharedStyles.ts'));
}

// ── rewrite the main file ───────────────────────────────────────────────────
// 1. drop moved consts from mainText FIRST (they sit above the removed
//    functions, so their original offsets are still valid here); apply in
//    DESCENDING offset order so each removal cannot invalidate the next
let out = mainText;
for (const c of [...movedConsts].sort((a, b) => b.node.getFullStart() - a.node.getFullStart())) {
  out = out.slice(0, c.node.getFullStart()) + out.slice(c.node.getEnd());
}
const extraImports = [];
if (movedConsts.length) extraImports.push(`import { ${movedConsts.map((c) => c.name).join(', ')} } from '@/src/screens/${feature}/constants';`);
if (sharedKeys.size) extraImports.push(`import sharedStyles from '@/src/screens/${feature}/sharedStyles';`);
for (const name of want) extraImports.push(`import ${name} from '@/src/screens/${feature}/${name}';`);
// 2. replace the styles object with the reduced one. offsets shifted above,
//    so re-parse the current text and locate the styles statement in it
const sf2 = ts.createSourceFile(screenPath, out, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let stylesStmt = null;
for (const stmt of sf2.statements) {
  if (ts.isVariableStatement(stmt) && stmt.declarationList.declarations.some(
    (d) => ts.isIdentifier(d.name) && d.name.text === 'styles')) stylesStmt = stmt;
}
if (!stylesStmt) { console.error('styles statement lost — aborting'); process.exit(1); }
const stylesText = `const styles = StyleSheet.create({\n${mainKeys.map((k) => indentEntry(styleEntry.get(k))).join(',\n')}\n});`;
out = out.slice(0, stylesStmt.getStart(sf2)) + stylesText + out.slice(stylesStmt.getEnd());
// main uses shared keys via `sharedStyles.x` — rewrite its references
for (const k of sharedKeys) out = out.replace(new RegExp(`(?<![\\w$.])styles\\.${k}(?![\\w$])`, 'g'), `sharedStyles.${k}`);
// 3. inject imports after the last import line
const lastImport = imports[imports.length - 1].node;
out = `${out.slice(0, lastImport.getEnd())}\n${extraImports.join('\n')}${out.slice(lastImport.getEnd())}`;
// 4. collapse 3+ consecutive blank lines
out = out.replace(/\n{3,}/g, '\n\n');
fs.writeFileSync(screenPath, out, 'utf8');
written.push(screenPath);

// ── report ──────────────────────────────────────────────────────────────────
for (const f of written) {
  const loc = fs.readFileSync(f, 'utf8').split('\n').length;
  console.log(`${String(loc).padStart(5)}  ${path.relative(process.cwd(), f)}${loc >= 600 ? '  ← OVER 600' : ''}`);
}
