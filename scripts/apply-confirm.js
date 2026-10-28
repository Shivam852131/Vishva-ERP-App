// scripts/apply-confirm.js — UI-012 (Phase 4.2) codemod.
// Rewrites every `Alert.alert(title, message, [ cancel, destructive ])` pair
// into `confirmDestructive({...})` from src/utils/confirm.ts, preserving the
// exact title/message/button labels and the confirm body. Non-destructive
// alerts (default-style confirm buttons, >2 buttons, variable button arrays)
// are left untouched. Idempotent; `--dry` reports without writing.
const fs = require('fs');
const path = require('path');
const ts = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'typescript'));

const FRONT = path.join(__dirname, '..', 'frontend');
const DRY = process.argv.includes('--dry');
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

const rel = (f) => path.relative(FRONT, f).split(path.sep).join('/');
let rewritten = 0;
const touched = [];

const propOf = (obj, name) =>
  (obj.properties || []).find((p) => ts.isPropertyAssignment(p) && p.name && p.name.getText() === name) || null;
const strValue = (node) => {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null; // template/expr -> keep as expression
};

for (const f of FILES) {
  const src = fs.readFileSync(f, 'utf8');
  if (!/confirmDestructive|Alert\.alert/.test(src)) continue;
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true,
    f.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TSX);
  const edits = [];

  const visit = (node) => {
    if (ts.isCallExpression(node)
      && node.expression.getText(sf) === 'Alert.alert'
      && node.arguments.length >= 3
      && ts.isArrayLiteralExpression(node.arguments[2])
      && node.arguments[2].elements.length === 2) {
      const [titleA, messageA, buttonsA] = node.arguments;
      const [cancelB, confirmB] = buttonsA.elements;
      const styleOf = (b) => {
        const p = b && ts.isObjectLiteralExpression(b) ? propOf(b, 'style') : null;
        return p ? strValue(p.initializer) : null;
      };
      const onPressOf = (b) => {
        const p = b && ts.isObjectLiteralExpression(b) ? propOf(b, 'onPress') : null;
        return p && (ts.isArrowFunction(p.initializer) || ts.isFunctionExpression(p.initializer))
          ? p.initializer.getText(sf) : null;
      };
      if (ts.isObjectLiteralExpression(cancelB) && ts.isObjectLiteralExpression(confirmB)
        && styleOf(cancelB) === 'cancel' && styleOf(confirmB) === 'destructive') {
        const cancelText = strValue(propOf(cancelB, 'text') && propOf(cancelB, 'text').initializer);
        const confirmText = strValue(propOf(confirmB, 'text') && propOf(confirmB, 'text').initializer);
        const onPress = onPressOf(confirmB);
        if (cancelText && confirmText && onPress) {
          const title = titleA.getText(sf);
          const message = messageA ? messageA.getText(sf) : null;
          // indentation: the edit starts AT the node, so the original line's
          // leading whitespace already precedes the emitted first line.
          const origIndent = src.slice(0, node.getStart(sf)).match(/[\t ]*$/)[0];
          const q = (s) => `'${s.replace(/'/g, "\\'")}'`;
          const out = [];
          out.push('confirmDestructive({');
          out.push(`${origIndent}  title: ${title},`);
          if (message) out.push(`${origIndent}  message: ${message},`);
          if (confirmText !== 'Delete') out.push(`${origIndent}  confirmLabel: ${q(confirmText)},`);
          if (cancelText !== 'Cancel') out.push(`${origIndent}  cancelLabel: ${q(cancelText)},`);
          // re-indent the onPress arrow so its body sits one level in
          const arrowLines = onPress.replace(/\r/g, '').split('\n');
          if (arrowLines.length === 1) {
            out.push(`${origIndent}  onConfirm: ${arrowLines[0].trim()},`);
          } else {
            const cont = arrowLines.slice(1).filter((l) => l.trim());
            const minIndent = Math.min(...cont.map((l) => l.match(/^[\t ]*/)[0].length));
            const shift = origIndent.length + 2 - minIndent;
            out.push(`${origIndent}  onConfirm: ${arrowLines[0].trim()}`);
            for (const l of arrowLines.slice(1)) {
              if (!l.trim()) { out.push(''); continue; }
              const cur = l.match(/^[\t ]*/)[0].length;
              out.push(' '.repeat(Math.max(0, cur + shift)) + l.trim());
            }
            out[out.length - 1] += ',';
          }
          out.push(`${origIndent}})`);
          let text = out.join('\n');
          // statement context: keep the trailing semicolon if the original had one
          const after = src.slice(node.getEnd(), node.getEnd() + 1);
          if (after === ';') text += ';';
          edits.push({ start: node.getStart(sf), end: node.getEnd() + (after === ';' ? 1 : 0), text });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  if (edits.length) {
    let out = src;
    for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
    // add the import if missing and now used (position from the pre-edit AST:
    // every rewrite is in the body, after all imports, so indices still hold)
    if (!/from '[^']*utils\/confirm'/.test(out)) {
      const importDecls = sf.statements.filter(ts.isImportDeclaration);
      const aliasStyle = /^import .* from '@\/src\//m.test(out);
      const imp = aliasStyle
        ? "import { confirmDestructive } from '@/src/utils/confirm';"
        : "import { confirmDestructive } from '../src/utils/confirm';";
      if (importDecls.length) {
        const at = importDecls[importDecls.length - 1].getEnd();
        out = out.slice(0, at) + '\n' + imp + out.slice(at);
      } else {
        out = imp + '\n' + out;
      }
    }
    rewritten += edits.length;
    touched.push(`${rel(f)}: ${edits.length}`);
    if (!DRY) fs.writeFileSync(f, out, 'utf8');
  }
}
console.log(`${DRY ? '[dry] ' : ''}confirm pairs rewritten: ${rewritten}`);
touched.forEach((t) => console.log('  ' + t));
