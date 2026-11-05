// FUNC-012 (Phase 6.4) — INTENTIONAL shared screen, documented wrapper.
// The fees screen is self-scoped server-side: `/fees/my` returns only the
// requesting user's own fee documents, so one implementation serves this
// route and the parent route alike. See docs/SCREEN_INVENTORY.md §4.
export { default } from '../fees';
