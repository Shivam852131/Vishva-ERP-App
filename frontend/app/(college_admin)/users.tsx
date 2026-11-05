// FUNC-012 (Phase 6.4) — INTENTIONAL shared screen, documented wrapper.
// UserManagement is role-aware: it reads useAuth() and adapts — e.g. only a
// super_admin ever sees the cross-tenant college scope strip. The Super
// Admin persona wraps the same component with its own platform title in
// (super_admin)/users.tsx. See docs/SCREEN_INVENTORY.md §4.
export { default } from '@/src/screens/admin/UserManagement';
