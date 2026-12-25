// FUNC-012 (Phase 6.4) — documented wrapper, not a duplicated screen.
// `attendance-live` is the stable route name (used by deep links); it
// resolves to the advanced implementation. The indirection lets that
// screen evolve without breaking existing links.
// See docs/SCREEN_INVENTORY.md §4.
export { default } from './attendance-live-advanced';
