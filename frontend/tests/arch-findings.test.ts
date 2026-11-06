/**
 * ARCH-002 / ARCH-003 / ARCH-004 (Phase 7.9) — repo-hygiene gate.
 *
 * ARCH-002: `frontend/` claimed two package managers — `package-lock.json`
 *   plus a `packageManager: yarn@1.22.22` declaration (npm ignores the
 *   declaration but it made the repo look Yarn-managed). 7.9 removed it:
 *   one lockfile per package, npm everywhere.
 * ARCH-003: the Jitsi 12 peer mismatch (`react-native ~0.79.0` vs 0.81.5)
 *   cannot be closed by a version change yet (Jitsi 13 is a native major
 *   deferred to the Phase 8 device pass) — the accepted install path is
 *   `legacy-peer-deps=true` in `frontend/.npmrc` (Phase 7.1), and plain
 *   `npm ls` exits 0. This gate pins the documented install path.
 * ARCH-004: `app.json` declared a whole `expo` block (icon/splash/plugins,
 *   expo-camera/expo-image-picker config) although the runtime is React Native
 *   CLI and no `expo` dependency exists. Nothing consumed it — `index.js` only
 *   imports the top-level `name` for `AppRegistry.registerComponent` — so 7.9
 *   dropped it, keeping `name`/`displayName`.
 */
import fs from 'fs';
import path from 'path';

const FRONTEND = path.join(__dirname, '..');
const REPO = path.join(FRONTEND, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'package.json'), 'utf8'));

/** Directories that never contain lockfiles worth counting. */
const PRUNE = new Set([
  'node_modules',
  '.git',
  'coverage',
  'build',
  'dist',
  '.gradle',
  '.cxx',
  'Pods',
  '.next',
  '.expo',
]);

/** Walk the repo (pruned) and return every lockfile-ish path, repo-relative. */
function findLockfiles(dir: string, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (PRUNE.has(entry.name)) continue;
      found.push(...findLockfiles(path.join(dir, entry.name), `${prefix}${entry.name}/`));
    } else if (
      entry.name === 'package-lock.json' ||
      entry.name === 'yarn.lock' ||
      entry.name === 'pnpm-lock.yaml'
    ) {
      found.push(prefix + entry.name);
    }
  }
  return found;
}

describe('ARCH-002 single lockfile (Phase 7.9)', () => {
  it('no longer claims a package manager npm does not use', () => {
    expect(pkg.packageManager).toBeUndefined();
    expect(typeof pkg.scripts.lint).toBe('string'); // the 7.8 lint ratchet survives
  });

  it('exactly two package-lock.json (backend, frontend) and no Yarn/pnpm lockfile anywhere', () => {
    const lockfiles = findLockfiles(REPO).sort();
    expect(lockfiles).toEqual(['backend/package-lock.json', 'frontend/package-lock.json']);
  }, 20000);
});

describe('ARCH-004 stale expo block dropped (Phase 7.9)', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'app.json'), 'utf8'));

  it('app.json carries only what the React Native CLI runtime reads', () => {
    expect(appJson.expo).toBeUndefined();
    // index.js: `import { name as appName } from './app.json'` — must survive
    expect(appJson.name).toBe('VishvaERP');
    expect(appJson.displayName).toBe('Vishva ERP');
    const indexJs = fs.readFileSync(path.join(FRONTEND, 'index.js'), 'utf8');
    expect(indexJs).toContain("from './app.json'");
    expect(indexJs).toContain('AppRegistry.registerComponent');
  });
});

describe('ARCH-003 accepted install path documented (Phase 7.9)', () => {
  it('frontend/.npmrc pins legacy-peer-deps with the RN 0.81 rationale', () => {
    const npmrc = fs.readFileSync(path.join(FRONTEND, '.npmrc'), 'utf8');
    expect(npmrc).toMatch(/legacy-peer-deps\s*=\s*true/);
    // the file must keep explaining WHY (Jitsi peer on async-storage/RN)
    expect(npmrc).toMatch(/jitsi|peer/i);
  });
});
