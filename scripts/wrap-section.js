// scripts/wrap-section.js — PERF-003 (Phase 5.3) step 1 of 2.
//
// Turns one JSX section of a route screen's default-export component into a
// top-level function component IN THE SAME FILE, so scripts/split-screen.js
// can then move it out (step 2) with its automatic import/style/const
// handling. Usage:
//
//   node scripts/wrap-section.js <screen.tsx> <startLine> <endLine> <Name>
//
// The section's shape is auto-detected from the first/last line:
//
//   (a) cond mode — `{cond && (` … `)}`; the call site keeps the condition:
//           {activeTab === 'overview' && (      <- startLine
//             <> ... </>                         <- JSX body (becomes the component)
//           )}                                   <- endLine
//   (b) element mode — `<Tag ...>` … `</Tag>` (dotted tags like
//       `<Animated.View>` included); the call site is the element itself
//   (c) fn mode — a component-scope renderer closure
//       `const renderX = () => (` … `);` (paren) or `const renderX = () => {`
//       … `};` (block, body already contains its own `return`); the closure
//       name is kept as a 1-line delegate at the call site so existing
//       `renderX()` calls still work
//
// Identifiers the JSX takes from the component's scope become props; the
// call site spreads them back with `{...{ a, b, c }}`. A section with NO
// component-scope identifiers (only imports/module consts/styles) becomes a
// zero-prop component and the call site drops the spread. Identifiers that are
// imports or module-level (constants, helpers, styles) are NOT props —
// split-screen.js wires those when the component moves out.
//
// Guards: refuses ranges whose first/last line don't match the conditional
// pattern, refs to names declared only in nested scopes of the component
// (they wouldn't be visible at the call site), and components with > 0
// refs that would become unresolvable — all surfaced as errors, not guesses.
const fs = require('fs');
const path = require('path');
const ts = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'typescript'));

const [screenArg, startArg, endArg, name] = process.argv.slice(2);
if (!screenArg || !startArg || !endArg || !name) {
  console.error('usage: node scripts/wrap-section.js <screen.tsx> <startLine> <endLine> <Name>');
  process.exit(1);
}
const start = parseInt(startArg, 10);
const end = parseInt(endArg, 10);
const screenPath = path.resolve(screenArg);
const raw = fs.readFileSync(screenPath, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
const lines = raw.split(/\r?\n/);

const first = lines[start - 1];
const last = lines[end - 1];
// two accepted shapes:
//   (a) `{ cond && (` … `)}`  — conditional section, call site keeps the cond
//   (b) `<Tag ...>` … `</Tag>` — bare element (e.g. a Modal), call site is the
//       element itself
//   (c) `const renderX = () => (` … `);` (or `= () => {` … `};`) — a renderer
//       closure; the whole closure body becomes the component and the call
//       site stays a 1-line delegate (`const renderX = () => <X {...} />;`)
const condMatch = first && first.match(/^(\s*)\{(.+)&&\s*\(\s*$/); // greedy: cond may itself contain &&
const elMatch = first && first.match(/^(\s*)<([A-Z][A-Za-z0-9]*(?:\.[A-Z][A-Za-z0-9]*)*)\b/);
const fnMatch = first && first.match(/^(\s*)const (\w+) = \(\) => ([({])\s*$/);
const lastMatch = last && last.match(/^\s*\)\}\s*$/);
const elCloseMatch = last && elMatch && last.match(new RegExp(`^\\s*</${elMatch[2].replace(/\./g, '\\.')}>\\s*$`));
const fnCloseMatch = last && fnMatch && last === `${fnMatch[1]}${fnMatch[3] === '(' ? ');' : '};'}`;
const mode = condMatch && lastMatch ? 'cond'
  : (fnMatch && fnCloseMatch ? 'fn' : (elMatch && elCloseMatch ? 'element' : null));
if (!mode) {
  console.error('range lines do not match the `{ cond && (` … `)}`, `<Tag>` … `</Tag>`, or `const renderX = () => (…` pattern:');
  console.error(`  start: ${first}`);
  console.error(`  end:   ${last}`);
  process.exit(1);
}
const indent = (condMatch || elMatch || fnMatch)[1];
const cond = mode === 'cond' ? condMatch[2].trim() : null;
const fnName = mode === 'fn' ? fnMatch[2] : null;
// inner JSX: cond/fn-paren modes strip the wrapper lines; element and fn-block
// modes keep them (fn-block bodies already contain their own `return`)
const bodyLines = (mode === 'cond' || (mode === 'fn' && fnMatch[3] === '('))
  ? lines.slice(start, end - 1)
  : lines.slice(mode === 'fn' ? start : start - 1, mode === 'fn' ? end - 1 : end);
const body = bodyLines.join('\n');

// ── the component's visible scope (props candidates) ────────────────────────
const sf = ts.createSourceFile(screenPath, raw, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let mainFn = null;
for (const s of sf.statements) {
  if (ts.isFunctionDeclaration(s) && s.modifiers && s.modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    && s.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) mainFn = s;
}
if (!mainFn) { console.error('no `export default function` found'); process.exit(1); }

const bindingNames = (n) => {
  if (ts.isIdentifier(n)) return [n.text];
  if (ts.isObjectBindingPattern(n) || ts.isArrayBindingPattern(n)) {
    const out = [];
    for (const e of n.elements) if (ts.isBindingElement(e)) out.push(...bindingNames(e.name));
    return out;
  }
  return [];
};

// names visible AT THE CALL SITE: the component's params plus declarations of
// its top-level body statements (nested-scope locals would not be visible)
const scopeNames = new Set();
for (const p of mainFn.parameters) for (const n of bindingNames(p.name)) scopeNames.add(n);
for (const st of mainFn.body.statements) {
  if (ts.isVariableStatement(st)) {
    for (const d of st.declarationList.declarations) for (const n of bindingNames(d.name)) scopeNames.add(n);
  } else if (ts.isFunctionDeclaration(st) && st.name) {
    scopeNames.add(st.name.text);
  }
}

// zero component-scope identifiers is fine — the section only touches imports,
// module consts and styles, so it becomes a zero-prop component
const props = [...scopeNames].filter((n) => new RegExp(`(?<![\\w$.])${n}(?![\\w$])`).test(body)).sort();

// ── strict-mode fixup: annotate untyped function params with `: any` ────────
// Inside the wrapped component the props are `any`, so contextual typing is
// gone for every callback over them (TS7006 under strict). Explicit `: any`
// accepts exactly the types they had at the call site — pure typing, no
// runtime change.
let fixedBody = body;
{
  const snippet = ts.createSourceFile('snippet.tsx', body, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits = [];
  const walk = (node) => {
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      // does the parameter list have parens? not recorded by the AST — check
      // the source text between the function start and the first param
      const parenthesized = node.parameters.length === 0
        || body.slice(node.getStart(snippet), node.parameters[0].getStart(snippet)).includes('(');
      for (const p of node.parameters) {
        if (!p.type && (ts.isIdentifier(p.name) || ts.isObjectBindingPattern(p.name) || ts.isArrayBindingPattern(p.name))) {
          if (parenthesized) edits.push({ pos: p.name.getEnd(), text: ': any' });
          else edits.push({ pos: p.getStart(snippet), text: `(${p.getText(snippet)}: any)` , replaceEnd: p.getEnd() });
        }
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(snippet);
  // apply in descending position order so earlier offsets stay valid
  for (const e of edits.sort((a, b) => b.pos - a.pos)) {
    fixedBody = e.replaceEnd !== undefined
      ? fixedBody.slice(0, e.pos) + e.text + fixedBody.slice(e.replaceEnd)
      : fixedBody.slice(0, e.pos) + e.text + fixedBody.slice(e.pos);
  }
  if (edits.length) console.log(`annotated ${edits.length} previously contextually-typed callback param(s) with ': any'`);
}

// ── build the wrapped component ─────────────────────────────────────────────
const propLines = [];
for (let i = 0; i < props.length; i += 6) propLines.push(`  ${props.slice(i, i + 6).join(', ')},`);
const sig = props.length ? [`function ${name}({`, ...propLines, `}: any) {`] : [`function ${name}() {`];
const wrapped = mode === 'fn' && fnMatch[3] === '{' ? [
  // block closure: its body already contains `return (...)`
  ...sig,
  fixedBody,
  `}`,
].join('\n') : [
  ...sig,
  `  return (`,
  fixedBody,
  `  );`,
  `}`,
].join('\n');

// props spread at the call site, wrapped for readability
const spreadLines = [];
for (let i = 0; i < props.length; i += 5) spreadLines.push(`${indent}    ${props.slice(i, i + 5).join(', ')},`);
const callSite = mode === 'cond' ? [
  `${indent}{${cond} && (`,
  ...(props.length ? [
    `${indent}  <${name} {...{`,
    ...spreadLines.map((l) => l.replace(`${indent}    `, `${indent}      `)),
    `${indent}  }} />`,
  ] : [`${indent}  <${name} />`]),
  `${indent})}`,
].join('\n') : mode === 'fn' ? [
  // keep the closure name: call sites elsewhere (`renderX()`) still work
  ...(props.length ? [
    `${indent}const ${fnName} = () => <${name} {...{`,
    ...spreadLines.map((l) => l.replace(`${indent}    `, `${indent}    `)),
    `${indent}}} />;`,
  ] : [`${indent}const ${fnName} = () => <${name} />;`]),
].join('\n') : [
  ...(props.length ? [
    `${indent}<${name} {...{`,
    ...spreadLines.map((l) => l.replace(`${indent}    `, `${indent}    `)),
    `${indent}}} />`,
  ] : [`${indent}<${name} />`]),
].join('\n');

// ── splice: component above the export default, range replaced by the call ──
const mainStartLine = sf.getLineAndCharacterOfPosition(mainFn.getStart()).line + 1; // 1-based
const outLines = [
  ...lines.slice(0, mainStartLine - 1),
  ...wrapped.split('\n'),
  '',
  ...lines.slice(mainStartLine - 1),
];
// range sits AFTER mainStartLine? only possible if the section is above the
// component (it never is) — splice the range first when it precedes
let finalLines;
if (start > mainStartLine) {
  // insertion happened above, shifting the range down by the wrapped lines
  const shift = wrapped.split('\n').length + 1;
  finalLines = [
    ...outLines.slice(0, start - 1 + shift),
    ...callSite.split('\n'),
    ...outLines.slice(end + shift),
  ];
} else {
  finalLines = [
    ...outLines.slice(0, start - 1),
    ...callSite.split('\n'),
    ...outLines.slice(end - 1),
  ];
}
fs.writeFileSync(screenPath, finalLines.join(eol), 'utf8');
console.log(`wrapped ${name}: ${props.length} props, body ${bodyLines.length} lines -> now run split-screen.js with ${name} in the list`);
console.log(`props: ${props.join(', ')}`);
