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
//     <feature>/constants.ts (imported by main + components) — emitted as
//     constants.tsx when a moved const holds JSX, and it also carries any
//     screen-local type/interface declarations the moved code references
//     (wired with `import type`, dropped from the main file);
//   - helper functions referenced by the moved code move to
//     <feature>/helpers.tsx (mutual fixpoint with consts/types);
//   - the StyleSheet is split by `styles.<key>` usage: single-consumer keys
//     live with their consumer, keys shared by several consumers move to
//     <feature>/sharedStyles.ts;
//   - the main file keeps the default-export screen and imports the rest.
//
// NOT idempotent — a second run on the same screen re-imports sharedStyles
// and re-partitions style keys, breaking the first run's output. Run once.
//
// Guards: aborts on styles spread assignments, on `styles[` dynamic access,
// on helpers/consts that reference `styles.` (they must stay with the main
// file), and on a moved const that shares its declaration statement with an
// unmoved name (those need a human).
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

// all identifiers a declaration binds (handles `const { width: SCREEN_WIDTH }`)
const bindingNames = (name) => {
  if (ts.isIdentifier(name)) return [name.text];
  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    const out = [];
    for (const e of name.elements) if (ts.isBindingElement(e)) out.push(...bindingNames(e.name));
    return out;
  }
  return [];
};

// ── collect module structure ────────────────────────────────────────────────
const imports = [];      // { node, isTypeOnly, defaultName, named: [{name, isType}] , spec }
const consts = [];       // { node, name, text } — single-identifier module consts
const types = [];        // { node, name, text } — top-level type/interface declarations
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
            imported: e.propertyName ? e.propertyName.text : null, // `AppImage as Image`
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
      } else if (d.initializer) {
        for (const nm of bindingNames(d.name)) {
          consts.push({ node: stmt, name: nm, text: stmt.getText(sf) });
        }
      }
    }
  } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
    funcs.set(stmt.name.text, stmt);
  } else if ((ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt)) && stmt.name) {
    types.push({ node: stmt, name: stmt.name.text, text: stmt.getText(sf) });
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
// style VALUES that move out of the module styles block (component-local keys
// and the shared block) are usage roots too: `quickActionContainer` used
// SCREEN_WIDTH even though no component *body* mentions it
const relocatedStyleTexts = [
  ...Object.values(localKeys).flatMap((keys) => keys.map((k) => styleEntry.get(k))),
  ...[...sharedKeys].map((k) => styleEntry.get(k)),
];

// module consts used by extracted components — and helper functions those
// components (or those consts) reference. Mutually recursive fixpoint: a
// helper used by a moved const also moves, a const used by a moved helper
// also moves, until nothing changes.
const movedConsts = [];
const movedConstNames = new Set();
const movedFuncs = []; // { name, node }
const movedFuncNames = new Set();
const movedTypes = []; // { name, node, text }
const movedTypeNames = new Set();
const reFor = (name) => new RegExp(`(?<![\\w$.])${name}(?![\\w$])`);
{
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of consts) {
      if (movedConstNames.has(c.name)) continue;
      const re = reFor(c.name);
      if (want.some((n) => re.test(fnText[n]))
        || relocatedStyleTexts.some((t) => re.test(t))
        || movedFuncs.some((f) => re.test(f.node.getText(sf)))
        || movedTypes.some((t) => re.test(t.text))) {
        movedConsts.push(c);
        movedConstNames.add(c.name);
        changed = true;
      }
    }
    for (const [name, node] of funcs) {
      if (want.includes(name) || movedFuncNames.has(name)) continue;
      const text = node.getText(sf);
      if (/^export\s+default/.test(text)) continue; // the screen itself stays
      const re = reFor(name);
      if (want.some((n) => re.test(fnText[n]))
        || movedConsts.some((c) => re.test(c.text))
        || movedFuncs.some((f) => re.test(f.node.getText(sf)))
        || movedTypes.some((t) => re.test(t.text))) {
        movedFuncs.push({ name, node });
        movedFuncNames.add(name);
        changed = true;
      }
    }
    // screen-local types used by moved code move with it; a moved type may
    // itself reference other screen-local types (mutual fixpoint)
    for (const t of types) {
      if (movedTypeNames.has(t.name)) continue;
      const re = reFor(t.name);
      if (want.some((n) => re.test(fnText[n]))
        || relocatedStyleTexts.some((s) => re.test(s))
        || movedConsts.some((c) => re.test(c.text))
        || movedFuncs.some((f) => re.test(f.node.getText(sf)))
        || movedTypes.some((m) => re.test(m.text))) {
        movedTypes.push(t);
        movedTypeNames.add(t.name);
        changed = true;
      }
    }
  }
}
// a declaration statement moves as a WHOLE: if one of its names moves, every
// name it binds moves too (imports on both sides are per-name, so an unused
// import is harmless while a half-moved statement is not)
for (const c of [...movedConsts]) {
  const stmt = c.node;
  for (const d of stmt.declarationList.declarations) {
    for (const nm of bindingNames(d.name)) {
      if (!movedConstNames.has(nm)) {
        movedConstNames.add(nm);
        movedConsts.push(consts.find((x) => x.node === stmt && x.name === nm)
          || { node: stmt, name: nm, text: stmt.getText(sf) });
      }
    }
  }
}
// a moved helper/const that reaches into the module `styles` would break in
// its new file (styles stays with the screen) — surface it instead of guessing
for (const f of movedFuncs) {
  if (/(?<![\w$.])styles\./.test(f.node.getText(sf))) {
    console.error(`helper ${f.name} references styles. — handle it manually`);
    process.exit(1);
  }
}
for (const c of movedConsts) {
  if (/(?<![\w$.])styles\./.test(c.text)) {
    console.error(`const ${c.name} references styles. — handle it manually`);
    process.exit(1);
  }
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
    if (named.length) parts.push(`{ ${named.map((n) => {
      const local = n.imported && n.imported !== n.name ? `${n.imported} as ${n.name}` : n.name;
      return (n.isType ? `type ` : '') + local;
    }).join(', ')} }`);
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
  // style keys shared with other consumers live in sharedStyles — rewrite
  // those references; single-consumer keys stay as local `styles.x`
  let fnOut = fnText[name];
  for (const k of fnStyles[name]) {
    if (sharedKeys.has(k)) fnOut = fnOut.replace(new RegExp(`(?<![\\w$.])styles\\.${k}(?![\\w$])`, 'g'), `sharedStyles.${k}`);
  }
  const localText = localKeys[name].length
    ? localKeys[name].map((k) => indentEntry(styleEntry.get(k))).join(',\n')
    : '';
  // imports must see the body AND the relocated local style values (they can
  // reference module consts/helpers the body does not — SCREEN_WIDTH, ...)
  const combined = `${fnOut}\n${localText}`;
  const constImports = [...new Set(movedConsts
    .filter((c) => reFor(c.name).test(combined))
    .map((c) => c.name))];
  const extra = constImports.length
    ? [`import { ${constImports.join(', ')} } from './constants';`]
    : [];
  // moved screen-local types (isolatedModules: import them type-only)
  const typeImports = [...new Set(movedTypes
    .filter((t) => reFor(t.name).test(combined))
    .map((t) => t.name))];
  if (typeImports.length) extra.push(`import type { ${typeImports.join(', ')} } from './constants';`);
  const helperImports = movedFuncs
    .filter((f) => reFor(f.name).test(combined))
    .map((f) => f.name);
  if (helperImports.length) extra.push(`import { ${helperImports.join(', ')} } from './helpers';`);
  // extracted components that render a sibling extracted component
  const siblingImports = want
    .filter((o) => o !== name && reFor(o).test(fnOut))
    .map((o) => o);
  for (const o of siblingImports) extra.push(`import ${o} from './${o}';`);
  const usesShared = [...fnStyles[name]].some((k) => sharedKeys.has(k));
  if (usesShared) extra.push(`import sharedStyles from './sharedStyles';`);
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

// constants.ts/.tsx (only if there are moved consts or types)
if (movedConsts.length || movedTypes.length) {
  // entries are per bound name; a multi-name declaration has one shared text
  const constStmts = [...new Set(movedConsts.map((c) => c.node))];
  const constTexts = constStmts.map((s) => s.getText(sf));
  const typeStmts = [...new Set(movedTypes.map((t) => t.node))];
  const typeTexts = typeStmts.map((s) => s.getText(sf));
  const joined = [...constTexts, ...typeTexts].join('\n\n');
  // a module const holding JSX (<Stethoscope …/>) cannot live in a .ts file —
  // emit constants.tsx instead (every import is extensionless, so it resolves).
  // Generics (`Record<string, X>`) never produce a self-closing tag or a
  // closing tag, so those two shapes identify JSX reliably.
  const hasJsx = /<[A-Za-z][A-Za-z0-9]*\s[^<>]*\/>/.test(joined) || /<\/[A-Za-z]/.test(joined);
  const constantsFile = hasJsx ? 'constants.tsx' : 'constants.ts';
  const extraLines = [];
  const helperNames = movedFuncs.filter((f) => constTexts.some((t) => reFor(f.name).test(t))).map((f) => f.name);
  if (helperNames.length) extraLines.push(`import { ${helperNames.join(', ')} } from './helpers';`);
  const impBlock = emitImports(joined, extraLines);
  const constBody = constStmts
    .map((s) => s.getText(sf).replace(/^const /, 'export const '))
    .join('\n\n');
  const typeBody = typeStmts
    .map((s) => s.getText(sf).replace(/^(type|interface) /, 'export $1 '))
    .join('\n\n');
  const body = [typeBody, constBody].filter(Boolean).join('\n\n');
  fs.writeFileSync(path.join(outDir, constantsFile), `${impBlock ? `${impBlock}\n\n` : ''}${body}\n`, 'utf8');
  written.push(path.join(outDir, constantsFile));
}

// helpers.tsx (only if non-listed functions were pulled along)
if (movedFuncs.length) {
  const helperTexts = movedFuncs.map((f) => f.node.getText(sf));
  const exported = helperTexts
    .map((t) => t.replace(/^async function /, 'export async function ').replace(/^function /, 'export function '))
    .join('\n\n');
  const extraLines = [];
  const constNames = movedConsts.filter((c) => helperTexts.some((t) => reFor(c.name).test(t))).map((c) => c.name);
  if (constNames.length) extraLines.push(`import { ${constNames.join(', ')} } from './constants';`);
  const helperTypeNames = movedTypes.filter((t) => helperTexts.some((x) => reFor(t.name).test(x))).map((t) => t.name);
  if (helperTypeNames.length) extraLines.push(`import type { ${helperTypeNames.join(', ')} } from './constants';`);
  const impBlock = emitImports(helperTexts.join('\n\n'), extraLines);
  fs.writeFileSync(path.join(outDir, 'helpers.tsx'), `${impBlock ? `${impBlock}\n\n` : ''}${exported}\n`, 'utf8');
  written.push(path.join(outDir, 'helpers.tsx'));
}

// sharedStyles.ts (only if shared keys exist)
if (sharedKeys.size) {
  const sharedText = [...sharedKeys].map((k) => indentEntry(styleEntry.get(k))).join(',\n');
  const lines = [`import { StyleSheet } from 'react-native';`];
  if (/\btheme\./.test(sharedText)) lines.push(`import { theme } from '@/src/theme';`);
  const sharedConstNames = [...new Set(movedConsts.filter((c) => reFor(c.name).test(sharedText)).map((c) => c.name))];
  if (sharedConstNames.length) lines.push(`import { ${sharedConstNames.join(', ')} } from './constants';`);
  fs.writeFileSync(
    path.join(outDir, 'sharedStyles.ts'),
    `${lines.join('\n')}\n\n// Style keys consumed by more than one component of this screen.\nexport default StyleSheet.create({\n${sharedText}\n});\n`,
    'utf8',
  );
  written.push(path.join(outDir, 'sharedStyles.ts'));
}

// ── rewrite the main file ───────────────────────────────────────────────────
// 1. drop moved consts AND moved helpers from mainText. Offsets from the
//    original parse are NOT valid here (the extracted functions are already
//    gone and may have sat above them), so re-parse mainText and locate each
//    drop statement in ITS coordinates, applying removals in descending order.
const sfMain = ts.createSourceFile(screenPath, mainText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const dropNodes = [];
for (const stmt of sfMain.statements) {
  if (ts.isFunctionDeclaration(stmt) && stmt.name && movedFuncNames.has(stmt.name.text)) {
    dropNodes.push(stmt);
  } else if ((ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt))
    && stmt.name && movedTypeNames.has(stmt.name.text)) {
    dropNodes.push(stmt);
  } else if (ts.isVariableStatement(stmt)) {
    const names = stmt.declarationList.declarations.flatMap((d) => bindingNames(d.name));
    const hit = names.filter((n) => movedConstNames.has(n));
    if (hit.length) {
      if (hit.length !== names.length) {
        console.error(`moved const shares a declaration statement with an unmoved one (${names.join(', ')}) — split it manually`);
        process.exit(1);
      }
      dropNodes.push(stmt);
    }
  }
}
let out = mainText;
for (const node of dropNodes.sort((a, b) => b.getFullStart() - a.getFullStart())) {
  out = out.slice(0, node.getFullStart()) + out.slice(node.getEnd());
}
const extraImports = [];
if (movedConsts.length) extraImports.push(`import { ${movedConsts.map((c) => c.name).join(', ')} } from '@/src/screens/${feature}/constants';`);
const mainTypeImports = movedTypes.filter((t) => reFor(t.name).test(out)).map((t) => t.name);
if (mainTypeImports.length) extraImports.push(`import type { ${mainTypeImports.join(', ')} } from '@/src/screens/${feature}/constants';`);
const mainHelperImports = movedFuncs.filter((f) => reFor(f.name).test(out)).map((f) => f.name);
if (mainHelperImports.length) extraImports.push(`import { ${mainHelperImports.join(', ')} } from '@/src/screens/${feature}/helpers';`);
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
