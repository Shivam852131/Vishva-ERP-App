// FUNC-012 (Phase 6.4) — INTENTIONAL shared screen, documented wrapper.
// The fees screen is self-scoped server-side: `/fees/my` returns only the
// requesting user's own fee documents (parents see their linked child's),
// so one implementation safely serves both the student and parent routes.
// See docs/SCREEN_INVENTORY.md §4.
export { default } from '../fees';
