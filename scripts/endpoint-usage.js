// scripts/endpoint-usage.js — shared source of truth for FUNC-011 (Phase 6.2).
//
// Answers one question for every backend endpoint: does the frontend call it,
// and if not, what is the recorded decision (wire-up / defer / remove-candidate)?
// Used by:
//   - scripts/gen-endpoint-triage.js  -> generates docs/ENDPOINT_TRIAGE.md
//   - backend/tests/endpoint-triage.test.js -> the gate ("every endpoint has
//     a recorded decision", doc cannot go stale)
//
// Enumeration matches the audit method (SECURITY_AUDIT §1 / PROJECT_AUDIT §7):
// the LIVE Express router stack of `createApp()`, not source grep — so router
// mounts, nested routers and aliases are counted exactly as Express serves them.
// The caller scan matches the audit's frontend method: a regex over
// frontend/app/** + frontend/src/** for api|apiWithToken|apiUrl|useFetch|mutate
// call literals (static strings and template literals by static prefix).
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TRIAGE_DOC = path.join(ROOT, 'docs', 'ENDPOINT_TRIAGE.md');
const DECISIONS_FILE = path.join(__dirname, 'endpoint-decisions.json');
const FRONTEND_DIRS = [path.join(ROOT, 'frontend', 'app'), path.join(ROOT, 'frontend', 'src')];

// ── Backend: enumerate the live router stack ────────────────────────────────

/**
 * Express 4 mount paths live in `layer.regexp.source` as a literal such as
 * `^\/api\/chat\/?(?=\/|$)`. Every mount in this app is a plain string path
 * (see `app.use(...)` in backend/src/app.js), so anything that does not
 * decode to a literal throws — a new parametric mount would fail loudly here.
 */
function mountPathOf(layer) {
  if (!layer.regexp || layer.regexp.fast_slash) return '';
  const src = layer.regexp.source;
  if (!src.startsWith('^')) throw new Error(`unparsed mount (no ^ anchor): ${src}`);
  let rest = src.slice(1);
  rest = rest.replace(/\\\/\?\(\?=\\\/\|\$\)$/, ''); // \/?(?=/|$)
  rest = rest.replace(/\$$/, '');
  rest = rest.replace(/\\\//g, '/'); // \/ -> /
  if (/[\\^$*+?()[\]{}|]/.test(rest)) {
    throw new Error(`unparsed mount (regex metachar remains): ${src}`);
  }
  return rest;
}

/**
 * Walk `stack` recursively. `route` layers are endpoints; nested router
 * layers recurse with their mount path; every other layer is plain
 * middleware (limiters, auth, body parsers) and is not an endpoint.
 */
function walkStack(stack, prefix, out) {
  for (const layer of stack) {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const rp of paths) {
        for (const method of Object.keys(layer.route.methods)) {
          if (method === 'head' || method === 'options') continue; // HEAD/OPTIONS are GET/any aliases
          out.push({ method: method.toUpperCase(), path: `${prefix}${rp}` });
        }
      }
    } else if (layer.name === 'router' && layer.handle && Array.isArray(layer.handle.stack)) {
      walkStack(layer.handle.stack, prefix + mountPathOf(layer), out);
    }
  }
  return out;
}

/** @param app the result of `createApp(mockIo)` */
function enumerateEndpoints(app) {
  const router = app._router || app.router;
  if (!router || !Array.isArray(router.stack)) {
    throw new Error('cannot find the Express router stack (app._router)');
  }
  const seen = new Set();
  const out = [];
  for (const e of walkStack(router.stack, '', [])) {
    const key = `${e.method} ${e.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  out.sort((a, b) => (a.path === b.path ? a.method.localeCompare(b.method) : a.path.localeCompare(b.path)));
  return out;
}

// ── Frontend: scan for API call literals ────────────────────────────────────

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, out);
    else if (/\.(ts|tsx|js|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

// api( | apiWithToken( | apiUrl( | useFetch( | mutate( — including generic
// calls like api<T>( — with the argument parsed structurally afterwards, so
// conditional paths (`useFetch(isStudent ? '/x' : null)`), concatenation and
// wrappers all count. Path *variables* are still not statically resolvable
// (documented caveat in the generated triage doc).
const CALL_RE = /\b(?:api|apiWithToken|apiUrl|useFetch|mutate)\s*(?:<[^<()]*>)?\s*\(/g;

function normalizeCallPath(raw) {
  // kept for the evidence table: the display path (query stripped, /api stripped)
  const cut = raw.indexOf('${');
  let p = cut >= 0 ? raw.slice(0, cut) : raw;
  p = p.replace(/\\(.)/g, '$1');
  p = p.split('?')[0].split('#')[0];
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.startsWith('/api/')) p = p.slice(4);
  else if (p === '/api') p = '/';
  if (p.length > 1 && p.endsWith('/') && cut < 0) p = p.slice(0, -1);
  return p;
}

/**
 * Segment shape of a call literal. Template literals are parsed into
 * alternating literal text and `${...}` spans (brace-depth matched), then
 * folded into segments:
 *   { lit: 'users' }      concrete segment
 *   { dyn: true }         one segment produced by `${...}` (a whole segment)
 *   { pre: 'ba' }         `${...}` cut mid-segment (`/users/ba${x}`)
 *   { tail: true }        everything after a cut is unknown — matches any
 *                         number of remaining endpoint segments
 *
 * Example: `/attendance/${id}/sessions` -> [lit attendance, dyn, lit sessions]
 * so it can only cover `/attendance/:x/sessions` — never `/attendance/export`.
 */
function shapeOf(rawPath) {
  // rebuild the ORIGINAL literal (normalize stripped the cut tail for paths)
  const segs = [];
  let buf = '';
  let tail = false;
  let i = 0;
  const flushLit = (text, final) => {
    if (!text) return;
    const parts = text.split('/');
    // all but last are complete segments; last continues into the next token
    for (let k = 0; k < parts.length - 1; k++) {
      if (parts[k]) segs.push({ lit: parts[k] });
    }
    const last = parts[parts.length - 1];
    if (final) {
      if (last) segs.push({ lit: last });
    } else if (last) {
      return last; // partial segment handed to the dynamic token
    }
    return '';
  };
  while (i < rawPath.length) {
    if (rawPath.startsWith('${', i)) {
      let depth = 1;
      let j = i + 2;
      while (j < rawPath.length && depth > 0) {
        if (rawPath[j] === '{') depth++;
        else if (rawPath[j] === '}') depth--;
        j++;
      }
      const partial = flushLit(buf, false) || '';
      buf = '';
      if (partial) segs.push({ pre: partial });
      else segs.push({ dyn: true });
      // concrete text after `}` continues until the next `${` or end
      i = j;
      // collect until next `${` in the next loop pass; mark that from here on
      // segments are only known if there IS following literal text
      const next = rawPath.indexOf('${', i);
      const rest = next >= 0 ? rawPath.slice(i, next) : rawPath.slice(i);
      if (rest) {
        // rest begins mid-segment after the dynamic; first char '/' closes it
        const after = rest.startsWith('/') ? rest : `/${rest}`;
        const parts = after.split('/');
        for (let k = 1; k < parts.length; k++) {
          if (k < parts.length - 1) { if (parts[k]) segs.push({ lit: parts[k] }); }
          else if (parts[k]) segs.push({ lit: parts[k] });
        }
        if (next < 0) { i = rawPath.length; continue; }
        i = next; // loop continues; next pass handles the `${`
      } else {
        tail = true; // literal ends right after the dynamic: remainder unknown
        i = rawPath.length;
      }
      continue;
    }
    buf += rawPath[i];
    i++;
  }
  flushLit(buf, true);
  if (tail) segs.push({ tail: true });
  // drop empty trailing pieces
  return segs.filter((s) => !(s.lit === ''));
}

function normalizePathText(p) {
  let s = p.replace(/\\(.)/g, '$1');
  // query/hash only before any interpolation (a `?` inside `${...}` is a
  // ternary expression, not a query string)
  const interp = s.indexOf('${');
  const cutAt = (c) => c >= 0 && (interp < 0 || c < interp);
  const q = s.indexOf('?');
  const h = s.indexOf('#');
  if (cutAt(q)) s = s.slice(0, q);
  else if (cutAt(h)) s = s.slice(0, h);
  if (!s.startsWith('/')) s = `/${s}`;
  if (s.startsWith('/api/')) s = s.slice(4);
  else if (s === '/api') s = '/';
  return s;
}

/**
 * First top-level argument of the call opening at index `i` ('('), scanned
 * with depth counting over parens/braces/brackets and quote awareness.
 * Returns the argument text (trimmed) and the index of the closing paren/comma.
 */
function firstArgOf(src, i) {
  let depth = 0;
  let quote = null;
  let start = i + 1;
  for (let j = i + 1; j < src.length; j++) {
    const ch = src[j];
    if (quote) {
      if (ch === '\\') { j++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') {
      if (depth === 0) return { arg: src.slice(start, j).trim(), end: j };
      depth--;
    } else if (ch === ',' && depth === 0) {
      return { arg: src.slice(start, j).trim(), end: j };
    }
  }
  return null;
}

/** `'/a/b/' + expr` — a literal concatenated with a value: same as a template cut. */
function splitConcat(arg) {
  // top-level + only (strings already excluded by depth scan of quotes)
  let depth = 0;
  let quote = null;
  for (let j = 0; j < arg.length; j++) {
    const ch = arg[j];
    if (quote) {
      if (ch === '\\') { j++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth--;
    else if (ch === '+' && depth === 0) {
      return { literal: arg.slice(0, j).trim(), rest: arg.slice(j + 1).trim() };
    }
  }
  return null;
}

/** Literal path (+ optional concat) -> segment shape. */
function shapeFromLiteral(lit, concat) {
  const base = shapeOf(lit);
  if (!concat) return base;
  if (lit.endsWith('/')) {
    base.push({ dyn: true });
  } else {
    // `/a/b` + value -> last segment is a prefix of the produced segment
    for (let i = base.length - 1; i >= 0; i--) {
      if (base[i].lit !== undefined) { base[i] = { pre: base[i].lit }; break; }
    }
  }
  return base;
}

/**
 * `const { mutate: NAME, ... } = useMutate(defaultPath?)` — the codebase's
 * API wrappers (saveUser, sendMsg, startSession, …) are all renamed mutates,
 * file-local to the component that uses them. Returns NAME -> defaultPath.
 */
const DESTRUCTURE_RE = /const\s*\{([\s\S]*?)\}\s*=\s*(useMutate|useFetch)\s*(?:<[^<>]*>)?\s*\(([^)]*)\)/g;

function collectFileAliases(src) {
  const aliases = new Map();
  for (const m of src.matchAll(DESTRUCTURE_RE)) {
    const inner = m[1];
    const defArg = m[3].trim();
    let defaultPath = null;
    const q = defArg.match(/^(['"`])((?:\\.|(?!\1).)*)\1$/s);
    if (q) defaultPath = normalizePathText(q[2]);
    for (const am of inner.matchAll(/\bmutate\s*:\s*([A-Za-z_$][\w$]*)/g)) {
      aliases.set(am[1], { defaultPath });
    }
  }
  return aliases;
}

/**
 * 3. identifier path variables — `const auditPath = cond ? \`/attendance/records/audit?…\``
 * `: null;` feeding `useFetch(auditPath)`, or `const endpoint = approve ? \`/gate-passes/${id}/approve\`
 * : \`/gate-passes/${id}/reject\`` feeding a wrapper. The initializer is read up to the
 * terminating `;` at depth 0 (ternaries may span lines) and every quoted literal
 * starting with `/` becomes a resolvable path for that identifier **in this file**.
 * Function helpers (`historyPath()` returning a path) are NOT assignments — those
 * stay scanner-invisible and are recorded as `keep` with file:line evidence.
 */
const IDENT_DEF_RE = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*/g;
const IDENT_RE = /^[A-Za-z_$][\w$]*$/;

function collectIdentPaths(src) {
  const map = new Map();
  for (const m of src.matchAll(IDENT_DEF_RE)) {
    const name = m[1];
    const start = m.index + m[0].length;
    let depth = 0;
    let quote = null;
    let quoteStart = -1;
    const lits = [];
    const end = Math.min(src.length, start + 800);
    for (let j = start; j < end; j++) {
      const ch = src[j];
      if (quote) {
        if (ch === '\\') { j++; continue; }
        if (ch === quote) {
          const lit = normalizePathText(src.slice(quoteStart + 1, j));
          if (lit.startsWith('/') && lit.length > 1) lits.push(lit);
          quote = null;
        }
        continue;
      }
      if (ch === '\'' || ch === '"' || ch === '`') { quote = ch; quoteStart = j; continue; }
      if (ch === '(' || ch === '{' || ch === '[') depth++;
      else if (ch === ')' || ch === '}' || ch === ']') depth--;
      else if (ch === ';' && depth === 0) break;
    }
    if (lits.length) {
      map.set(name, [...new Set([...(map.get(name) || []), ...lits])]);
    }
  }
  return map;
}

/** First arg that is a bare identifier holding a path: push every literal it resolves to. */
function pushIdentCall(calls, file, line, argText, identPaths, kind, via) {
  const idn = argText.trim();
  if (!IDENT_RE.test(idn)) return false;
  const lits = identPaths.get(idn);
  if (!lits) return false;
  for (const lit of lits) {
    pushCall(calls, file, line, { literal: lit, concat: false }, kind, via || idn);
  }
  return true;
}

function pushCall(calls, file, line, pathLit, kind, via) {
  const shape = shapeFromLiteral(pathLit.literal, pathLit.concat);
  if (!shape.length) return;
  calls.push({
    path: normalizePathText(pathLit.literal),
    shape,
    kind,
    via,
    site: `${path.relative(ROOT, file).replace(/\\/g, '/')}:${line}`,
  });
}

function scanFrontendCalls() {
  const calls = [];
  for (const dir of FRONTEND_DIRS) {
    for (const file of walkFiles(dir)) {
      const src = fs.readFileSync(file, 'utf8');
      const lineAt = (idx) => src.slice(0, idx).split('\n').length;
      const identPaths = collectIdentPaths(src);

      // 1. direct calls: api / apiWithToken / apiUrl / useFetch / mutate —
      //    the FIRST ARGUMENT is parsed structurally so conditional paths
      //    (`useFetch(isStudent ? '/x' : null)`) and concatenation count too.
      for (const m of src.matchAll(CALL_RE)) {
        const openIdx = m.index + m[0].length - 1; // CALL_RE ends at the call's '('
        const a = firstArgOf(src, openIdx);
        if (!a || !a.arg) continue;
        const line = lineAt(m.index);
        // identifier holding a path variable (`useFetch(auditPath)`)
        if (pushIdentCall(calls, file, line, a.arg, identPaths, 'ident')) continue;
        // quoted string literals at depth 0 of the first argument
        let depth = 0;
        let quote = null;
        let quoteStart = -1;
        for (let j = 0; j < a.arg.length; j++) {
          const ch = a.arg[j];
          if (quote) {
            if (ch === '\\') { j++; continue; }
            if (ch === quote) {
              const lit = a.arg.slice(quoteStart + 1, j);
              quote = null;
              const p = normalizePathText(lit);
              if (p.startsWith('/')) {
                const concat = /^\s*\+/.test(a.arg.slice(j + 1));
                pushCall(calls, file, line, { literal: p, concat },
                  lit.includes('${') ? 'template' : 'static');
              }
              continue;
            }
            continue;
          }
          if (ch === '\'' || ch === '"' || ch === '`') { quote = ch; quoteStart = j; continue; }
          if (ch === '(' || ch === '{' || ch === '[') depth++;
          else if (ch === ')' || ch === '}' || ch === ']') depth--;
          else if (ch === ',' && depth === 0) break; // first arg already bounded
        }
      }

      // 2. renamed-mutate wrapper calls, resolved inside this file
      const aliases = collectFileAliases(src);
      for (const [name, def] of aliases) {
        const re = new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\s*(?:<[^<()]*>)?\\s*\\(`, 'g');
        for (const m of src.matchAll(re)) {
          const a = firstArgOf(src, m.index + m[0].length - 1);
          if (!a) continue;
          const line = lineAt(m.index);
          if (!a.arg) {
            // no path argument: useMutate(defaultPath) body-style call
            if (def.defaultPath) {
              pushCall(calls, file, line, { literal: def.defaultPath, concat: false }, 'default', name);
            } // else: unresolvable — recorded in the doc caveats
            continue;
          }
          // identifier holding a path variable (`gatePassReviewApi(endpoint)`)
          if (pushIdentCall(calls, file, line, a.arg, identPaths, 'ident', name)) continue;
          const q = a.arg.match(/^(['"`])((?:\\.|(?!\1).)*)\1$/s);
          if (q) {
            const lit = normalizePathText(q[2]);
            if (lit !== '/') pushCall(calls, file, line, { literal: lit, concat: false }, q[1] === '`' && q[2].includes('${') ? 'template' : 'wrapper', name);
            continue;
          }
          const c = splitConcat(a.arg);
          if (c) {
            const lit = normalizePathText(c.literal);
            if (lit !== '/') pushCall(calls, file, line, { literal: lit, concat: true }, 'wrapper', name);
            continue;
          }
          // non-literal path with no usable default: fall back to defaultPath
          if (def.defaultPath) {
            pushCall(calls, file, line, { literal: def.defaultPath, concat: false }, 'default', name);
          }
        }
      }
    }
  }
  return calls;
}

// ── Coverage ────────────────────────────────────────────────────────────────

/** Endpoint path -> segment shapes: 'lit' text, or { param } for `:x`. */
function endpointShape(endpointPath) {
  return endpointPath
    .split('/')
    .filter(Boolean)
    .map((s) => (s.startsWith(':') || s === '*' || s === '(.*)' ? { param: true } : { lit: s }));
}

/**
 * Segment-wise match (the audit's "dynamic prefix" rule made precise):
 * same segment count, each pair compatible —
 *   lit/lit      equal text required
 *   dyn/param    a `${...}` value fills a `:param` route
 *   dyn/lit      NOT compatible: a template value never intends a literal route
 *   lit/param    NOT compatible: a literal call cannot know a record id
 *   pre/lit      prefix-of (mid-segment cut), pre/param compatible
 *   tail/…       a literal that ends mid-expansion may be shorter: matches the
 *                remaining endpoint segments
 * `{ tail: true }` segments never appear in this codebase's call sites (all
 * templates end with concrete text or a full-segment interpolation) but are
 * handled defensively.
 */
function shapeMatches(endpointSegs, callSegs) {
  const e = endpointSegs;
  const c = callSegs;
  let hasTail = false;
  const cTailIdx = c.findIndex((s) => s.tail);
  if (cTailIdx >= 0) hasTail = true;
  const cMain = hasTail ? c.slice(0, cTailIdx) : c;
  if (!hasTail && e.length !== cMain.length) return false;
  if (hasTail && e.length < cMain.length) return false;
  for (let i = 0; i < cMain.length; i++) {
    const cs = cMain[i];
    const es = e[i];
    if (!es) return false;
    if (cs.tail) continue;
    if (cs.dyn) {
      if (es.param) continue;
      return false;
    }
    if (cs.pre !== undefined) {
      if (es.param) continue;
      if (es.lit && es.lit.startsWith(cs.pre)) continue;
      return false;
    }
    // concrete
    if (es.param) return false;
    if (es.lit !== cs.lit) return false;
  }
  if (hasTail) return true;
  return e.length === cMain.length;
}

function isCoveredShape(endpointPath, calls) {
  const e = endpointShape(endpointPath);
  return calls.some((c) => shapeMatches(e, c.shape));
}

/** Strip Express `:param` segments for the caller evidence table. */
const paramFree = (p) => p.replace(/:[^/]+/g, ':param');

function computeTriage(app) {
  const endpoints = enumerateEndpoints(app);
  const calls = scanFrontendCalls();
  const rows = endpoints.map((e) => {
    const normalized = e.path.startsWith('/api/') ? e.path.slice(4) : e.path === '/api' ? '/' : e.path;
    const covered = isCoveredShape(normalized, calls);
    const evidence = covered
      ? [...new Set(calls.filter((c) => isCoveredShape(normalized, [c])).map((c) => c.site))]
      : [];
    return {
      method: e.method,
      path: e.path,
      covered,
      evidence,
    };
  });
  return {
    endpoints: rows,
    calls,
    called: rows.filter((r) => r.covered),
    uncalled: rows.filter((r) => !r.covered),
  };
}

// ── Decisions ───────────────────────────────────────────────────────────────

// Valid decisions for an endpoint with no frontend caller. `keep` is also
// allowed in the map for endpoints whose caller is OUTSIDE the app (webhooks,
// OAuth redirects, health probes) — the note must name that caller.
const DECISIONS = ['wire-up', 'defer', 'remove-candidate', 'keep'];

function loadDecisions() {
  const file = fs.readFileSync(DECISIONS_FILE, 'utf8');
  const map = JSON.parse(file);
  for (const [key, val] of Object.entries(map)) {
    if (!/^(GET|POST|PUT|PATCH|DELETE) \//.test(key)) throw new Error(`bad decision key: ${key}`);
    if (!val || !DECISIONS.includes(val.decision)) throw new Error(`bad decision for ${key}`);
    if (!val.note || val.note.length < 8) throw new Error(`missing note for ${key}`);
  }
  return map;
}

// ── Markdown generation ─────────────────────────────────────────────────────

function generateMarkdown(triage, decisions) {
  const total = triage.endpoints.length;
  const called = triage.called.length;
  const uncalled = triage.uncalled.length;

  const missing = triage.uncalled.filter((r) => !decisions[`${r.method} ${r.path}`]);
  const stale = Object.keys(decisions).filter((k) => {
    const [method, ...rest] = k.split(' ');
    const p = rest.join(' ');
    const row = triage.endpoints.find((e) => e.method === method && e.path === p);
    return row && row.covered; // decision recorded but endpoint now has a caller
  });

  const tally = { 'wire-up': 0, defer: 0, 'remove-candidate': 0, keep: 0 };
  for (const r of triage.uncalled) {
    const d = decisions[`${r.method} ${r.path}`];
    if (d) tally[d.decision] += 1;
  }

  const lines = [];
  lines.push('# Endpoint triage — every endpoint has a recorded decision');
  lines.push('');
  lines.push('> FUNC-011 / Q5 (Phase 6.2). **Generated** by `node scripts/gen-endpoint-triage.js` —');
  lines.push('> edit `scripts/endpoint-decisions.json`, never this file. The gate');
  lines.push('> `backend/tests/endpoint-triage.test.js` recomputes the live enumeration + caller');
  lines.push('> scan and fails if this table is stale, incomplete, or has an invalid decision.');
  lines.push('> **No endpoint was deleted in this change** — `remove-candidate` is a recorded');
  lines.push('> decision for a later, separately-reviewed change.');
  lines.push('');
  lines.push('## Method');
  lines.push('');
  lines.push('- **Endpoints**: live Express router stack of `createApp()` (`app._router.stack`,');
  lines.push('  nested routers walked with their mount path) — the audit\'s own method, not grep.');
  lines.push('- **Callers**: static scan of `frontend/app/**` + `frontend/src/**`. The first');
  lines.push('  argument of every `api(` / `apiWithToken(` / `apiUrl(` / `useFetch(` / `mutate(`');
  lines.push('  call is parsed *structurally*, so string literals, template literals, ternary');
  lines.push('  paths (`useFetch(cond ? \'/x\' : null)`), concatenation (`\'/x/\' + id`), path');
  lines.push('  variables (`const auditPath = cond ? \'/x?…\' : null` → `useFetch(auditPath)`,');
  lines.push('  resolved per file) and file-local `const { mutate: NAME } =');
  lines.push('  useMutate(defaultPath)` wrappers all count.');
  lines.push('- **Coverage** is segment-shape matching, not prefix matching: a call segment');
  lines.push('  must equal the route segment (or fill a `:param`), so `/attendance/${id}/sessions`');
  lines.push('  covers `/attendance/:id/sessions` but **not** `/attendance/export`.');
  lines.push('- **Caveats**: coverage is path-level, not method-level (a POST call counts the');
  lines.push('  path for all methods); paths computed inside helpers (e.g. a query builder that');
  lines.push('  returns `/attendance/history?…`) are resolved only when the helper\'s literal is');
  lines.push('  visible at the call site — see the `keep` notes for the handful of endpoints');
  lines.push('  reached that way or by an external caller (webhooks, OAuth, health probes).');
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push(`| Endpoints | Called | Uncalled | wire-up | defer | remove-candidate | keep (external) |`);
  lines.push('|---|---|---|---|---|---|---|');
  lines.push(`| ${total} | ${called} | ${uncalled} | ${tally['wire-up']} | ${tally.defer} | ${tally['remove-candidate']} | ${tally.keep} |`);
  lines.push('');
  lines.push('## Decision legend');
  lines.push('');
  lines.push('| Decision | Meaning |');
  lines.push('|---|---|');
  lines.push('| `keep` | Has a frontend caller today (evidence in the table), **or** a caller named in the note that the static scan cannot see: an external/system caller (webhooks, OAuth redirects, health probes) or a path computed inside a helper (file:line in the note). |');
  lines.push('| `wire-up` | Uncalled, but the capability is wanted by the product — scheduled for a future screen/flow; recorded here so it cannot be forgotten or deleted by mistake. |');
  lines.push('| `defer` | Uncalled, and wiring it needs a product/config decision first (external credentials, permissions, or a feature not yet scoped). |');
  lines.push('| `remove-candidate` | Uncalled, and decided to be **deleted in a later change** (debug, dead experiment, superseded legacy path). Recorded only — nothing is removed in 6.2. |');
  lines.push('');
  lines.push('## Triage');
  lines.push('');
  lines.push('| # | Method | Path | Frontend caller | Decision | Note |');
  lines.push('|---|---|---|---|---|---|');

  triage.endpoints.forEach((r, i) => {
    const key = `${r.method} ${r.path}`;
    let decision;
    let note;
    if (r.covered) {
      decision = 'keep';
      const ev = r.evidence[0] || '';
      const more = r.evidence.length > 1 ? ` (+${r.evidence.length - 1} more)` : '';
      note = `called from ${ev}${more}`.replace(/\|/g, '/');
    } else {
      const d = decisions[key];
      decision = d.decision;
      note = d.note.replace(/\|/g, '/');
    }
    lines.push(`| ${i + 1} | ${r.method} | \`${r.path}\` | ${r.covered ? 'yes' : '**no**'} | \`${decision}\` | ${note} |`);
  });
  lines.push('');

  return {
    markdown: lines.join('\n'),
    report: { total, called, uncalled, tally, missing, stale },
  };
}

module.exports = {
  ROOT,
  TRIAGE_DOC,
  enumerateEndpoints,
  scanFrontendCalls,
  computeTriage,
  loadDecisions,
  generateMarkdown,
  DECISIONS,
};
