// FUNC-012 (Phase 6.4) — INTENTIONAL shared screen, documented wrapper.
// The AI assistant screen is role-neutral: it renders the signed-in user's
// own chat/study tools (every AI call is user-scoped server-side), so the
// faculty tab hosts the same implementation under its own route.
// See docs/SCREEN_INVENTORY.md §4.
export { default } from '../(student)/ai';
