// FUNC-012 (Phase 6.4) — INTENTIONAL shared screen, documented wrapper.
// The hostel module is ONE role-aware screen: it reads useAuth() and shows
// the admin "Hostel Executive Center" (allocations, rooms) for
// college_admin/super_admin and the personal "my room" view for
// students/parents. The hostel-admin tab hosts the same implementation
// under its own route. See docs/SCREEN_INVENTORY.md §4.
export { default } from '../hostel';
