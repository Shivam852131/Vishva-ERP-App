# Dark mode design (UI-008) — documentation only

> **Status: design document.** Per the approved roadmap (task 3.6), dark mode is documented,
> **not implemented**. No runtime code changed for this document. Every number below was
> measured on 2026-10-28 (post-Phase 3.4/3.5) and is reproducible from the cited files.

## 1. Why it is not implemented yet

Dark mode is a cross-cutting change: it touches every colour read site, the app boot path,
and per-screen visual QA. Doing it "opportunistically" inside Phase 3 would have mixed a
behaviour change into the value-identical token/responsive passes. The roadmap therefore
sequences it as: **document now (3.6) → scaffold → migrate screen groups → verify**, each step
ending green (see §6).

## 2. Current state (evidence)

| Aspect | Measured state | Consequence for the design |
|---|---|---|
| Colour source of truth | `frontend/src/theme.ts` — `theme.colors`: **161 flat tokens** (all UI-001 value-identical refs point here) | Indirection point exists; screens already read from one object |
| Dark overlay | `theme.colors.dark`: **20 keys of 161** (surfaces/text/borders/brand variants + `overlay`, `glassLight`, `glassDark`) | Missing: `bg`, `text`, `brand`, all `success/warning/error/info` + `on*` + every `*A<NN>` alpha token |
| Overlay usage | Referenced by **1 line in 1 screen**: `login.tsx:538` (`theme.colors.dark.surfaceSecondary`); zero refs in `src/**` | The overlay is effectively dead code today — safe to reshape |
| Mode plumbing | **0** `useColorScheme` / `Appearance` / `ThemeContext` / `prefers-color-scheme` refs anywhere in `frontend/` | No half-built mechanism to preserve or migrate |
| Screen refs | `theme.colors.` × **6,907 in 90 files**; 13 alias screens carry no styles | Migration is mechanical but must be **complete** — a screen that still reads `theme.colors` directly ignores the user's mode |
| `COLORS` export | `theme.ts:264` `export const COLORS = theme.colors`; **0 consumers** in `frontend/app/**` (the `COLORS[i % …]` hits in `(student)/timetable.tsx` are a *local* array built from theme tokens) | See the staleness hazard in §4 |
| Inline colour | **460 `rgba(…)` literals in 56 screens** (plus 68 hex in exported-HTML/CSS templates, allowlisted by UI-001) | These bypass any token indirection; they are their own work item (§5 T6) |
| Name collision | `darkNavy`, `darkForest`, `darkPine`, `darkInk` are **fixed dark tokens** for camera/QR/scan surfaces (14 refs in `face-enroll`, `phone-login`, `scan`, `selfie`, `session`, `screenshot-test`) | Must **not** be renamed or mode-switched — they are intentionally dark in both modes |
| Exported HTML | Print/PDF/CSS templates in `id-card`, `report-card`, `results`, `resume-builder`, … are **light by design** (paper) | RN dark mode must never flow into exported documents |

## 3. Target architecture

### 3.1 ThemeContext + mode

```tsx
type Mode = 'light' | 'dark' | 'system';

// src/theme/ThemeContext.tsx (to be created in the implementation phase)
const ThemeContext = createContext<{ colors: Colors; mode: Mode; setMode: (m: Mode) => void }>(…);

export function ThemeProvider({ children }) { … }   // persisted mode, see 3.3
export const useTheme = () => useContext(ThemeContext);
```

- Default mode: **`system`** — reads `Appearance.getColorScheme()`; users can pin light/dark.
- `colors` is a **flat object with the identical 161-key shape** of today's `theme.colors`.
  Screens change *only* their source: `const { colors } = useTheme()` instead of importing
  `theme`. No key renames, no nesting — that keeps the migration codemod-able and reviewable.

### 3.2 Token indirection

```ts
// theme.ts (to be extended)
export const dark: Record<keyof Colors, Colors> = { … };   // 20 keys  →  161 keys
export const resolveColors = (mode: Mode, system: ColorSchemeName): Colors =>
  (mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode) === 'dark'
    ? { ...colors, ...dark } : colors;
```

- The `dark` overlay is **completed key-for-key** (every one of the 161 keys gets a dark
  value), so `resolveColors('dark')` can never produce `undefined` — enforced by a gate (§5 T1).
- Semantic judgement required per token group: surfaces/text/borders invert; brand stays
  indigo `#4F46E5`-family (confirmed product decision) with `brandPrimary` lightened for dark
  backgrounds; status colours keep hue, adjust lightness for AA contrast on `#020617`-class
  backgrounds; `*A<NN>` alpha tokens re-derived from the dark base colours.
- `theme.gradients` and `theme.shadow.*` get dark variants where visible (gradients yes;
  shadows keep `shadowColor: '#000'` — elevation reads correctly on dark surfaces).
- **Fixed dark tokens (`darkNavy`/`darkForest`/`darkPine`/`darkInk`) are excluded** — they are
  camera/QR surfaces that stay dark in both modes (§2).

### 3.3 Persistence without a flash

1. Store the pinned mode in AsyncStorage (`@vishva/theme-mode`); absence = `system`.
2. `system` followers need **no** storage read: `Appearance.getColorScheme()` is synchronous,
   so first paint is already correct — zero flash for the default audience.
3. Pinned-mode users: the provider boots with the system scheme and swaps on hydration
   (a sub-millisecond local read). If QA observes a flash on cold start for pinned users, gate
   the root behind the hydration flag (render `null` until the key is read) — decision deferred
   to T3 with a screenshot check on a low-end Android.
4. Status-bar style (`barStyle`/backgroundColor) follows the mode; already handled per-screen
   today, centralised in the provider during migration.

## 4. The `COLORS` staleness hazard

`theme.ts:264`: `export const COLORS = theme.colors;` binds the palette **once at module
import**. If any screen used `COLORS.x` after a mode switch, it would keep showing the light
palette forever — a silent, hard-to-spot dark-mode bug. Today it has **zero screen consumers**
(verified), so the clean fix is to **delete the export** during implementation (or, if kept for
compat, redefine it as a deprecated getter). Gate: `\bCOLORS\.` in `frontend/app/**` = 0.

## 5. Work breakdown (for the future implementation phase)

| # | Task | Depends on | Verification |
|---|---|---|---|
| T1 | Complete the `dark` overlay 20 → 161 keys; add `resolveColors`; delete/deprecate `COLORS` | — | Gate: every light key has a dark value; `resolveColors('dark')` returns 161 defined keys; `tsc` 0 |
| T2 | `ThemeProvider` + `useTheme` + `Mode` persistence (AsyncStorage), default `system` | T1 | Unit tests: mode cycle, hydration, `system` mapping |
| T3 | Wire the provider in the app root; status-bar follows mode | T2 | Cold-start screenshot check (light, dark, system-on-both-schemes); 618 existing tests still pass with default `light` |
| T4 | Migrate shared components (`src/components/**`, `src/ui/**`: `PageHeader`, `AsyncView`, cards, buttons…) to `useTheme` | T3 | Component tests ×2 modes |
| T5 | Migrate screens in role batches (student → faculty → parent → admins → shared), one commit per batch | T4 | Per batch: `theme.colors.` direct refs in that batch = 0; full suite green |
| T6 | Fold the 460 inline `rgba()` literals (56 screens) into tokens | T5 | `rgba(` count in `frontend/app/**` → 0 outside comments |
| T7 | Per-screen visual verification, both modes (§ below) | T6 | Screenshot matrix on the 97 standalone screens; contrast spot-checks |
| T8 | Docs + inventory refresh (this file → status, audit UI-008, roadmap) | T7 | `node scripts/update-inventory.js`; audit rows updated |

## 6. Per-screen verification checklist (T7)

- No white-on-white / dark-on-dark: cards, chips, badges, inputs, tab bar, sheets.
- Text contrast ≥ 4.5:1 body / 3:1 large (WCAG AA) — spot-check `text` on `surface*`,
  `on*` on status backgrounds, placeholder/muted text.
- Camera/QR/scan screens **unchanged** (fixed dark tokens).
- Charts, avatars, logos with transparent backgrounds readable on dark.
- Gradients legible; shadows not "double-dark".
- Exported HTML/PDF (print paths) still light — paper is paper.
- Status bar + Android navigation bar insets styled per mode.
- The `system` mode follows a live scheme change (control-centre toggle) without restart.

## 7. Rollout gates (every step ends green)

1. **Now (3.6):** this document. No runtime change. Existing gates unchanged:
   `tsc` 0 · jest 26/26 suites, 618/618 · eslint 3 errors / 772 warnings (baseline).
2. **T1–T3:** additive scaffolding; default mode renders pixel-identical light mode, so the
   618 existing assertions must pass untouched.
3. **T4–T5:** mechanical `useTheme` migration, batched; each batch keeps the suite green and
   reduces the direct-`theme.colors.` count (visible in the inventory §1 pattern).
4. **T6–T7:** inline-colour cleanup + visual matrix; new `dark-mode.test.ts` gate joins the
   sibling gates (`theme-tokens`, `responsive`, `async-view`, `page-header`).
