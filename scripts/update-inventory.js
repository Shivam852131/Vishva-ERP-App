// scripts/update-inventory.js — regenerate the static-analysis columns of
// docs/SCREEN_INVENTORY.md §3 (LOC, Hex, Theme) from the current source.
// Method matches §7 of that document; frontend/tests/theme-tokens.test.ts
// cross-checks the Hex/Theme columns against the same method, so this script
// is the supported way to refresh them after a change.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const INVENTORY = path.join(ROOT, 'docs', 'SCREEN_INVENTORY.md');
const APP_DIR = path.join(ROOT, 'frontend', 'app');

// theme./COLORS. references — `(?!tsx?\b)` keeps prose like "theme.ts" out.
const themeRefs = (s) => (s.match(/\btheme\.(?!tsx?\b)/g) || []).length + (s.match(/\bCOLORS\./g) || []).length;
const hexRefs = (s) => (s.match(/#[0-9a-fA-F]{3,8}/g) || []).length;
const loc = (s) => s.replace(/\r?\n$/, '').split(/\r?\n/).length;

function screenFile(name) {
  for (const ext of ['.tsx', '.jsx', '.ts', '.js']) {
    const p = path.join(APP_DIR, `${name}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const md = fs.readFileSync(INVENTORY, 'utf8');
const lines = md.split('\n');
const ROW = /^(\|\s*`[^`]+`\s*\|)([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/;

let rows = 0;
let hexTotal = 0;
let zeroTheme = 0;
let zeroStandalone = 0;
const drift = [];

for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(ROW);
  if (!m) continue;
  const name = m[1].match(/`([^`]+)`/)[1];
  const alias = (m[13] || '').trim().startsWith('alias of');
  const file = screenFile(name);
  if (!file) throw new Error(`no source file for inventory row: ${name}`);
  const src = fs.readFileSync(file, 'utf8');

  const oldLoc = Number((m[4] || '').trim());
  const oldHex = Number((m[11] || '').trim());
  const oldTheme = Number((m[12] || '').trim());
  const newLoc = loc(src);
  const newHex = hexRefs(src);
  const newTheme = themeRefs(src);

  const cells = [m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], m[12], m[13]];
  if (oldLoc !== newLoc || oldHex !== newHex || oldTheme !== newTheme) {
    drift.push(`${name}: LOC ${oldLoc}->${newLoc}, Hex ${oldHex}->${newHex}, Theme ${oldTheme}->${newTheme}`);
  }

  cells[2] = ` ${newLoc} `; // LOC
  cells[9] = ` ${newHex} `; // Hex
  cells[10] = ` ${newTheme} `; // Theme
  lines[i] = m[1] + cells.map((c) => `${c}|`).join('');

  rows++;
  hexTotal += newHex;
  if (newTheme === 0) {
    zeroTheme++;
    if (!alias) zeroStandalone++;
  }
}

if (process.argv.includes('--dry')) {
  console.log(`rows: ${rows}  hex total: ${hexTotal}  zero-theme: ${zeroTheme} (standalone ${zeroStandalone})`);
  drift.forEach((d) => console.log('  ' + d));
  process.exit(0);
}

fs.writeFileSync(INVENTORY, lines.join('\n'), 'utf8');
console.log(`rows updated: ${rows}`);
console.log(`hex total: ${hexTotal}   zero theme./COLORS.: ${zeroTheme} (${zeroStandalone} standalone)`);
console.log(`rows changed: ${drift.length}`);
drift.forEach((d) => console.log('  ' + d));
