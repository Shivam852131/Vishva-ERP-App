// scripts/apply-pagination.js — PERF-002 (Phase 5.2) codemod, v2.
//
// Every simple list handler gains pagination on its find() chain:
//
//   Mode A — chain inline in res.json:
//     const { skip, limit } = paginationParams(req.query, { defaultSize: N, maxSize: N });
//     const [pageItems, total] = await Promise.all([
//       db.collection(C).find(FILTER)<original sort/project links>.skip(skip).limit(limit).toArray(),
//       db.collection(C).countDocuments(FILTER),
//     ]);
//     sendPaginated(res, pageItems.map(...), total);
//
//   Mode B — chain bound to a const (possibly through .map() derivations):
//     the const's declaration becomes the Promise.all block above (same
//     variable name, so downstream code is untouched), and
//     `res.json(X)` becomes `sendPaginated(res, X, total)`.
//
// Sizing: an existing literal `.limit(N)` becomes defaultSize/maxSize = N
// (exact behaviour preservation: same first page, same cap, + paging).
// Previously unbounded lists get 500/500 — bounded worst case, generous
// enough that no realistic screen loses visible items (frontend load-more
// UI is a documented follow-up; X-Total-Count enables it).
//
// Skipped (reported): aggregates/stats, exports, multi-branch role responses,
// in-memory filter/slice/sort on the result (needs the filter moved into the
// query by hand), non-literal limits, name collisions, unresolvable chains.
// Idempotent (handlers already using paginationParams/sendPaginated are left
// alone). --dry reports without writing.
const fs = require('fs');
const path = require('path');
const ts = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'typescript'));

const ROUTES = path.join(__dirname, '..', 'backend', 'src', 'routes');
const DRY = process.argv.includes('--dry');

// Deliberate exemptions: thread endpoints whose response is a page-window of
// an ordered conversation. Naive skip/limit returns the OLDEST window first,
// which would visibly break screens that expect the latest messages; they need
// frontend load-more semantics first (documented in the gate).
const EXEMPT = new Set([
  "chat.js '/messages/:userId'",
  "ai.js '/sessions/:id/messages'",
]);
const report = { a: [], b: [], skip: [], exempt: [] };

const files = fs.readdirSync(ROUTES).filter((f) => f.endsWith('.js'));

const isResJson = (n) =>
  ts.isCallExpression(n)
  && ts.isPropertyAccessExpression(n.expression)
  && n.expression.name.getText() === 'json'
  && ts.isIdentifier(n.expression.expression)
  && n.expression.expression.getText() === 'res';

const unwrap = (n) => {
  let x = n;
  for (;;) {
    if (ts.isAwaitExpression(x)) { x = x.expression; continue; }
    if (ts.isParenthesizedExpression(x)) { x = x.expression; continue; }
    return x;
  }
};

// Is `n` a `db.collection('X').find(...)...toArray()` call chain?
// Returns analysis or null. Structural root check (not text) so multi-line
// `db\n.collection(...)` chains resolve too.
const analyzeFind = (n, sf, src) => {
  if (!ts.isCallExpression(n)) return null;
  // Walk the chain: Call -> PropertyAccess -> Call -> ... -> root identifier.
  const calls = [];
  let cur = n;
  for (;;) {
    if (ts.isCallExpression(cur)) { calls.unshift(cur); cur = cur.expression; continue; }
    if (ts.isPropertyAccessExpression(cur)) { cur = cur.expression; continue; }
    break;
  }
  // root must be the `db.collection(...)` call with exactly one argument
  const root = calls[0];
  if (!root || !ts.isCallExpression(root)) return null;
  if (root.arguments.length !== 1) return null;
  if (!ts.isPropertyAccessExpression(root.expression)) return null;
  if (root.expression.name.getText() !== 'collection') return null;
  if (!ts.isIdentifier(root.expression.expression) || root.expression.expression.getText() !== 'db') return null;
  const collection = root.arguments[0].getText(sf);

  const nameOf = (c) => (ts.isPropertyAccessExpression(c.expression) ? c.expression.name.getText() : null);
  const names = calls.map(nameOf);
  if (names[1] !== 'find') return null;
  const toArrayIdx = names.indexOf('toArray', 2);
  if (toArrayIdx === -1) return null;
  if (toArrayIdx !== names.length - 1) return null; // nothing after toArray()

  const tail = names.slice(2, toArrayIdx);
  if (tail.includes('skip')) return null;          // manual paging in chain
  if (tail.includes('count') || tail.includes('distinct')) return null;

  const findCall = calls[1];
  // keep every find() argument (filter + optional options/projection)
  const findArgsText = findCall.arguments.map((a) => a.getText(sf)).join(', ');
  const filter = findCall.arguments[0] ? findCall.arguments[0].getText(sf) : '{}';
  if (/\bawait\b/.test(filter)) return null;       // async filter: hand territory

  const limitCall = tail.includes('limit')
    ? calls.slice(2, toArrayIdx).find((c) => nameOf(c) === 'limit')
    : null;
  let defaultSize = '500';
  if (limitCall) {
    const argText = limitCall.arguments[0] ? limitCall.arguments[0].getText(sf) : '';
    if (!/^\d+$/.test(argText)) return null;       // non-literal limit: hand territory
    defaultSize = argText;
  }

  // preserve original links between find() and toArray() minus .limit();
  // slice from the END OF THE OBJECT so the `.name(...)` text survives
  let middleText = '';
  for (let i = 2; i < toArrayIdx; i++) {
    if (nameOf(calls[i]) === 'limit') continue;
    middleText += src.slice(calls[i].expression.expression.getEnd(), calls[i].getEnd());
  }
  return { collection, findArgsText, filter, defaultSize, middleText };
};

const isMapCall = (n) =>
  ts.isCallExpression(n)
  && ts.isPropertyAccessExpression(n.expression)
  && n.expression.name.getText() === 'map'
  && n.arguments[0]
  && (ts.isArrowFunction(n.arguments[0]) || ts.isIdentifier(n.arguments[0]));

// Find `const <name> = ...` visible from refNode: walk up from refNode
// through enclosing blocks to the handler body. Handlers here wrap their
// entire body in `try {}`, so a top-level-only search misses nearly
// everything. Returns { decl, declStmt } or null; refuses a declaration that
// appears AFTER the reference in the same block (TDZ-broken code we don't
// touch).
const findDecl = (name, refNode, handlerBody, sf) => {
  let child = refNode;
  let block = refNode.parent;
  while (block && !ts.isBlock(block)) { child = block; block = block.parent; }
  while (block) {
    const stmts = block.statements;
    const matches = (s) => ts.isVariableStatement(s)
      && s.declarationList.declarations.some((d) => ts.isIdentifier(d.name)
        && d.name.getText(sf) === name && d.initializer);
    const declIdx = stmts.findIndex(matches);
    if (declIdx !== -1) {
      const childIdx = stmts.indexOf(child);
      if (childIdx !== -1 && declIdx > childIdx) return null;
      const declStmt = stmts[declIdx];
      const decl = declStmt.declarationList.declarations.find((d) => ts.isIdentifier(d.name)
        && d.name.getText(sf) === name && d.initializer);
      return { decl, declStmt };
    }
    if (block === handlerBody) return null;
    child = block;
    block = block.parent;
    while (block && !ts.isBlock(block)) { child = block; block = block.parent; }
  }
  return null;
};

// Walk res.json's argument back to the find chain, through const bindings and
// .map() derivations. Returns { findInfo, binding, ... } — binding is the
// const whose declaration holds the chain (null when the chain is inline in
// res.json). inlineWrap marks a chain embedded in a declaration's initializer
// (e.g. `const x = (await chain).map(f)`), which Mode B rewrites differently.
const resolveChain = (node, refNode, handlerBody, sf, src, seen) => {
  const n = unwrap(node);
  const direct = analyzeFind(n, sf, src);
  if (direct) return { findInfo: direct, binding: null, chainNode: n };
  if (isMapCall(n)) return resolveChain(n.expression.expression, refNode, handlerBody, sf, src, seen);
  if (ts.isIdentifier(n)) {
    const name = n.getText(sf);
    if (seen.has(name)) return null;
    const found = findDecl(name, refNode, handlerBody, sf);
    if (!found) return null;
    const { decl, declStmt } = found;
    const inner = unwrap(decl.initializer);
    const innerDirect = analyzeFind(inner, sf, src);
    if (innerDirect) {
      // chain lives in this declaration — only `const X = <chain>` single
      // declarators can be rewritten in place
      if ((decl.parent.flags & ts.NodeFlags.Const) === 0) return null;
      if (decl.parent.declarations.length !== 1) return null;
      return { findInfo: innerDirect, binding: name, bindingDecl: decl, declStmt, inlineWrap: false };
    }
    const r = resolveChain(decl.initializer, declStmt, handlerBody, sf, src, new Set([...seen, name]));
    if (r && r.binding === null) {
      // chain embedded in this initializer (wrapped in await/parens/.map)
      if ((decl.parent.flags & ts.NodeFlags.Const) === 0) return null;
      if (decl.parent.declarations.length !== 1) return null;
      return { ...r, binding: name, bindingDecl: decl, declStmt, inlineWrap: true };
    }
    return r;
  }
  return null;
};

for (const f of files) {
  const file = path.join(ROUTES, f);
  const src = fs.readFileSync(file, 'utf8');
  if (!/router\.get\(/.test(src)) continue;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const declIndentFix = (n) => src.slice(src.lastIndexOf('\n', n.getStart(sf) - 1) + 1, n.getStart(sf)).match(/^\s*/)[0];
  const edits = [];
  let needsImport = false;

  const visit = (node) => {
    if (!(ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.getText() === 'get' && node.expression.expression.getText() === 'router')) {
      ts.forEachChild(node, visit);
      return;
    }
    const route = node.arguments[0].getText(sf);
    const tag = `${f} ${route}`;
    if (EXEMPT.has(tag)) {
      report.exempt.push(`${tag} — thread page-window (needs frontend load-more)`);
      ts.forEachChild(node, visit);
      return;
    }
    const handler = node.arguments[node.arguments.length - 1];
    if (!(ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) || !ts.isBlock(handler.body)) {
      ts.forEachChild(node, visit);
      return;
    }
    const body = handler.body;
    const bodyText = body.getText(sf);
    const isListish = /\.find\(/.test(bodyText) && /\.toArray\(/.test(bodyText);
    // request param may be `req`, `_req`, ... — generated code must use it
    const reqParam = handler.parameters && handler.parameters[0];
    const reqName = reqParam && ts.isIdentifier(reqParam.name) ? reqParam.name.text : 'req';
    const skip = (why) => report.skip.push(`${tag} — ${why}${isListish ? ' [LIST]' : ''}`);
    if (/paginationParams|sendPaginated/.test(bodyText)) { ts.forEachChild(node, visit); return; } // done

    const jsonCalls = [];
    (function walk(n) {
      if (isResJson(n)) { jsonCalls.push(n); return; }
      ts.forEachChild(n, walk);
    })(body);
    if (jsonCalls.length === 0) { ts.forEachChild(node, visit); return; } // not a responding route
    if (jsonCalls.length > 1) { skip(`${jsonCalls.length} res.json branches`); ts.forEachChild(node, visit); return; }
    const jsonCall = jsonCalls[0];
    const stmt = jsonCall.parent;
    if (!(ts.isExpressionStatement(stmt) || ts.isReturnStatement(stmt))) {
      skip('res.json not a bare statement');
      ts.forEachChild(node, visit);
      return;
    }
    if (/aggregate\(/.test(bodyText)) { skip('aggregate/stats'); ts.forEachChild(node, visit); return; }
    if (/(?<![\w$.])(skip|limit|total|pageItems|pageTotal)(?![\w$])/.test(bodyText)) {
      skip('name collision (skip/limit/total/pageItems)');
      ts.forEachChild(node, visit);
      return;
    }

    // resolve the argument back to the find chain
    const originalArgText = jsonCall.arguments[0].getText(sf);
    let arg = jsonCall.arguments[0];
    let mapFnText = null;
    if (isMapCall(arg)) { mapFnText = arg.arguments[0].getText(sf); arg = arg.expression.expression; }
    let resolved = resolveChain(arg, stmt, body, sf, src, new Set());
    if (!resolved && ts.isObjectLiteralExpression(arg)) {
      // envelope response: exactly one property may carry the list
      const hits = [];
      for (const p of arg.properties) {
        const value = ts.isPropertyAssignment(p) ? p.initializer
          : ts.isShorthandPropertyAssignment(p) ? p.name : null;
        if (!value) continue;
        const r = resolveChain(value, stmt, body, sf, src, new Set());
        if (r) hits.push(r);
      }
      if (hits.length > 1) { skip('envelope with multiple list properties'); ts.forEachChild(node, visit); return; }
      if (hits.length === 1 && hits[0].binding) resolved = hits[0];
      // envelope + inline chain (no binding) is hand-fix territory: the
      // statement replacement would drop the envelope's other keys
    }
    if (!resolved) { skip('unresolvable find chain'); ts.forEachChild(node, visit); return; }

    const { findInfo, binding, bindingDecl, declStmt, inlineWrap, chainNode } = resolved;
    if (binding) {
      // in-memory subset/order changes on the result would break paging
      const re = new RegExp(`(?<![\\w$.])${binding}\\s*\\.\\s*(filter|slice|splice|sort|reverse|concat)\\s*\\(`);
      if (re.test(bodyText)) { skip(`in-memory filter/slice/sort on \`${binding}\``); ts.forEachChild(node, visit); return; }
      // an envelope echoing `<binding>.length` would report the PAGE size as total
      if (new RegExp(`(?<![\\w$.])${binding}\\.length\\b`).test(originalArgText)) {
        skip(`response echoes \`${binding}.length\``);
        ts.forEachChild(node, visit);
        return;
      }
    }

    const indent = src.slice(src.lastIndexOf('\n', stmt.getStart(sf) - 1) + 1, stmt.getStart(sf)).match(/^\s*/)[0];
    const maxSize = findInfo.defaultSize; // literal cap: preserve exact behaviour
    // first line of a replacement gets the original indent for free (the edit
    // starts at getStart()); only continuation lines need `indent`
    const pgLine = `const { skip, limit } = paginationParams(${reqName}.query, { defaultSize: ${findInfo.defaultSize}, maxSize: ${maxSize} });`;

    if (!binding) {
      // Mode A: chain inline in res.json — replace the whole statement
      const countVar = 'total';
      const mapExpr = mapFnText ? `.map(${mapFnText})` : '';
      const lines = [
        pgLine,
        `${indent}const [pageItems, ${countVar}] = await Promise.all([`,
        `${indent}  db.collection(${findInfo.collection}).find(${findInfo.findArgsText})${findInfo.middleText}.skip(skip).limit(limit).toArray(),`,
        `${indent}  db.collection(${findInfo.collection}).countDocuments(${findInfo.filter}),`,
        `${indent}]);`,
        `${indent}${ts.isReturnStatement(stmt) ? 'return ' : ''}sendPaginated(res, pageItems${mapExpr}, ${countVar});`,
      ];
      edits.push({ start: stmt.getStart(sf), end: stmt.getEnd(), text: lines.join('\n') });
      needsImport = true;
      report.a.push(`${tag} (default ${findInfo.defaultSize})`);
    } else {
      // Mode B: rewrite the binding's declaration, keep its name; then swap
      // res.json(X) for sendPaginated(res, X, total)
      const countVar = 'total'; // bare `total` collisions were rejected above
      // NOTE: replacements start at getStart(), so the original line's indent
      // is preserved as a prefix on the FIRST line — do not re-add it there.
      const pgDecl = `const { skip, limit } = paginationParams(${reqName}.query, { defaultSize: ${findInfo.defaultSize}, maxSize: ${maxSize} });`;
      const allDecl = `${declIndentFix(declStmt)}const [${inlineWrap ? 'pageItems' : binding}, ${countVar}] = await Promise.all([`
        + `\n${declIndentFix(declStmt)}  db.collection(${findInfo.collection}).find(${findInfo.findArgsText})${findInfo.middleText}.skip(skip).limit(limit).toArray(),`
        + `\n${declIndentFix(declStmt)}  db.collection(${findInfo.collection}).countDocuments(${findInfo.filter}),`
        + `\n${declIndentFix(declStmt)}]);`;
      let declText;
      if (inlineWrap) {
        // chain embedded in the initializer (e.g. `(await chain).map(f)`) —
        // fetch the page first, then re-run the original expression on it
        let repl = chainNode;
        for (;;) {
          if (ts.isParenthesizedExpression(repl.parent)) { repl = repl.parent; continue; }
          if (ts.isAwaitExpression(repl.parent) && repl.parent.expression === repl) { repl = repl.parent; continue; }
          break;
        }
        const init = bindingDecl.initializer;
        const rel = repl.getStart(sf) - init.getStart(sf);
        const initText = init.getText(sf);
        const newInit = initText.slice(0, rel) + 'pageItems' + initText.slice(rel + repl.getEnd() - repl.getStart(sf));
        declText = [pgDecl, allDecl, `${declIndentFix(declStmt)}const ${binding} = ${newInit};`].join('\n');
      } else {
        declText = [pgDecl, allDecl].join('\n');
      }
      edits.push({ start: declStmt.getStart(sf), end: declStmt.getEnd(), text: declText });
      edits.push({
        start: stmt.getStart(sf),
        end: stmt.getEnd(),
        text: `${ts.isReturnStatement(stmt) ? 'return ' : ''}sendPaginated(res, ${originalArgText}, ${countVar});`,
      });
      needsImport = true;
      report.b.push(`${tag} (default ${findInfo.defaultSize}${inlineWrap ? ', inline-wrap' : ''})`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  if (edits.length && !DRY) {
    let out = src;
    for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
    if (needsImport) {
      if (!/require\('\.\.\/utils'\)/.test(out)) throw new Error(`${f}: no require('../utils') — hand-fix`);
      const prelude = out.slice(0, out.indexOf('router.'));
      const missing = ['paginationParams', 'sendPaginated'].filter((n) => !new RegExp(`\\b${n}\\b`).test(prelude));
      if (missing.length) {
        const before = out;
        out = out.replace(/(const \{)([^}]*)(\} = require\('\.\.\/utils'\);)/, (m, a, names, c) => `${a}${names.replace(/\s+$/, '')}, ${missing.join(', ')} ${c}`);
        if (out === before) throw new Error(`${f}: could not inject ${missing.join(', ')} into the utils require — hand-fix`);
      }
    }
    fs.writeFileSync(file, out, 'utf8');
  }
}

console.log(`mode A (inline): ${report.a.length}   mode B (binding): ${report.b.length}   skip: ${report.skip.length}   exempt: ${report.exempt.length}`);
if (DRY) {
  console.log('\n=== MODE A ===');
  report.a.forEach((x) => console.log('  ' + x));
  console.log('\n=== MODE B ===');
  report.b.forEach((x) => console.log('  ' + x));
}
if (report.exempt.length) {
  console.log('\n=== EXEMPT (documented in gate) ===');
  report.exempt.forEach((x) => console.log('  ' + x));
}
if (report.skip.length) {
  console.log('\n=== SKIPPED (hand-fix or exempt in gate) ===');
  report.skip.forEach((x) => console.log('  ' + x));
}
