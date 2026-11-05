// FUNC-012 / UI-013 (Phase 6.4) — INTENTIONAL shared screen, documented wrapper.
// The profile screen is ONE role-aware implementation: it reads the
// signed-in role from AuthContext and adapts the role label, the quick
// links and (students only) the face-biometric section. Sharing it under
// this route is by design — a per-role copy would only duplicate code.
// See docs/SCREEN_INVENTORY.md §4.
export { default } from '../(student)/profile';
