/**
 * Role -> dashboard route map kept independent of router.ts so Jest suites
 * that mock `@/src/navigation/router` preserve role-based redirects.
 */
export const ROLE_DASHBOARDS: Record<string, string> = {
  student: '/(student)/dashboard',
  faculty: '/(faculty)/dashboard',
  parent: '/(parent)/dashboard',
  college_admin: '/(college_admin)/dashboard',
  collegeAdmin: '/(college_admin)/dashboard',
  super_admin: '/(super_admin)/dashboard',
  superadmin: '/(super_admin)/dashboard',
  accountant: '/(staff)/dashboard',
  librarian: '/(staff)/dashboard',
  warden: '/(staff)/dashboard',
  transport: '/(staff)/dashboard',
};

export function getDashboardRouteForRole(role?: string | null): string {
  const key = typeof role === 'string' ? role.trim() : '';
  return (key && ROLE_DASHBOARDS[key]) || '/login';
}
