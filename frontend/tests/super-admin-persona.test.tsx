// Phase 6.1 / 6.4 gate — Super Admin persona (FUNC-003), role-appropriate
// profile (UI-013) and documented alias wrappers (FUNC-012).
//
// What this guards:
//   1. the Super Admin dashboard/reports are DEDICATED platform screens
//      that call the cross-tenant endpoints (/dashboard/admin,
//      /analytics/admin, /colleges) — not re-exports of the College Admin
//      tenant screens;
//   2. the shared profile screen adapts to the signed-in role: a visible
//      role label for every persona and NO /face/profile request for
//      anyone but students (the old screen fired it for all five roles);
//   3. the shared user management screen is cross-tenant for a super_admin:
//      a college scope strip appears and selecting a college refetches
//      /admin/users?college_id=;
//   4. the remaining 10 role aliases are DOCUMENTED wrappers (each carries
//      the FUNC-012 header) and the three super_admin screen aliases are
//      real screens, not `export { default } from` lines.

import fs from 'fs';
import path from 'path';
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { clearFetchCache } from '@/src/hooks/useFetch';

// Same convention as all-screens.test.tsx: rendering real screens (many
// lucide icons) is slow on this machine, and under full-suite CPU
// contention a single render can exceed jest's default 30s budget.
jest.setTimeout(120000);

let mockUser: any = {
  id: 'u-root',
  name: 'Platform Owner',
  role: 'super_admin',
  email: 'root@vishva.app',
};

jest.mock('@/src/providers/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: jest.fn(),
    logout: jest.fn(),
    refreshUser: jest.fn(),
  }),
}));

jest.mock('@/src/navigation/router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

// Mock at the api() layer so the REAL useFetch (cache, null-path skipping)
// runs — that is exactly what tests 2 and 3 need to observe.
const apiCalls: string[] = [];
const mockApi = jest.fn((url: string) => {
  apiCalls.push(url);
  if (url.startsWith('/face/profile')) return Promise.resolve({ enrolled: true });
  if (url.startsWith('/dashboard/admin')) {
    return Promise.resolve({ students: 1200, faculty: 90, parents: 400, courses: 45, colleges: 3, pending_fees: 500000 });
  }
  if (url.startsWith('/analytics/admin')) return Promise.resolve({ attendance_rate: 82, student_faculty_ratio: 13 });
  if (url.startsWith('/colleges')) {
    return Promise.resolve([
      { id: 'c1', name: 'Alpha Institute', code: 'AI-1' },
      { id: 'c2', name: 'Beta University', code: 'BU-2' },
    ]);
  }
  if (url.startsWith('/admin/users')) {
    return Promise.resolve([{ id: 's1', name: 'Stu Dent', role: 'student', email: 's@x.com', status: 'active' }]);
  }
  return Promise.resolve({});
});
jest.mock('@/src/api', () => ({
  api: (...args: any[]) => (mockApi as any)(...args),
  apiUrl: (p: string) => p,
  getToken: jest.fn(() => Promise.resolve('mock-token')),
  cacheFeaturesOf: (p: string) => p.split('?')[0].split('/').filter(Boolean).slice(0, 2),
  registerCacheInvalidator: jest.fn(),
}));

beforeEach(() => {
  apiCalls.length = 0;
  mockApi.mockClear();
  clearFetchCache();
  mockUser = { id: 'u-root', name: 'Platform Owner', role: 'super_admin', email: 'root@vishva.app' };
});

describe('FUNC-003 — dedicated Super Admin platform screens', () => {
  it('dashboard fetches cross-tenant endpoints and renders the platform overview', async () => {
    const Dashboard = require('@/app/(super_admin)/dashboard').default;
    const { getByTestId, getByText } = render(<Dashboard />);

    await waitFor(() => expect(getByTestId('sa-dashboard-title')).toBeTruthy());
    expect(getByText('Platform Overview')).toBeTruthy();
    await waitFor(() => expect(apiCalls).toContain('/dashboard/admin'));
    expect(apiCalls).toContain('/colleges');
    // the colleges registry is real platform data, not a tenant view
    await waitFor(() => expect(getByText('Manage all 2 colleges')).toBeTruthy());
  });

  it('reports is a dedicated platform screen (not the college_admin re-export)', async () => {
    const Reports = require('@/app/(super_admin)/reports').default;
    const { getByTestId } = render(<Reports />);

    await waitFor(() => expect(getByTestId('sa-reports-title')).toBeTruthy());
    await waitFor(() => expect(apiCalls).toContain('/analytics/admin'));
    expect(apiCalls).toContain('/dashboard/admin');
    expect(apiCalls).toContain('/colleges');
  });

  it('the three super_admin screen files are real screens, not bare aliases', () => {
    const app = path.join(__dirname, '..', 'app', '(super_admin)');
    for (const screen of ['dashboard.tsx', 'users.tsx', 'reports.tsx']) {
      const src = fs.readFileSync(path.join(app, screen), 'utf8');
      expect(src).not.toMatch(/export \{ default \} from/);
    }
  });
});

describe('UI-013 — the shared profile screen is role-appropriate', () => {
  it('shows a Super Admin label and never requests the student face profile', async () => {
    const Profile = require('@/app/(student)/profile').default;
    const { getAllByText } = render(<Profile />);

    // the label appears in the hero pill and the info grid
    await waitFor(() => expect(getAllByText('Super Admin').length).toBeGreaterThan(0));
    // give any (wrong) fetch a chance to fire before asserting none did —
    // the profile screen has no other fetch, so the list may stay empty
    await new Promise((r) => setTimeout(r, 100));
    expect(apiCalls).not.toContain('/face/profile');
  });

  it('a student still gets the face-biometric fetch and a Student label', async () => {
    mockUser = { id: 'u-stu', name: 'Stu Dent', role: 'student', email: 'stu@vishva.app' };
    const Profile = require('@/app/(student)/profile').default;
    const { getAllByText } = render(<Profile />);

    await waitFor(() => expect(apiCalls).toContain('/face/profile'));
    expect(getAllByText('Student').length).toBeGreaterThan(0);
  });
});

describe('FUNC-003 — cross-tenant user management for super_admin', () => {
  it('renders the platform title and refetches scoped to a selected college', async () => {
    const Users = require('@/app/(super_admin)/users').default;
    const { getByTestId, getByText } = render(<Users />);

    await waitFor(() => expect(getByText('Platform Users')).toBeTruthy());
    await waitFor(() => expect(apiCalls).toContain('/admin/users'));
    expect(apiCalls).toContain('/colleges');

    // the college scope strip (super_admin only) narrows the list
    fireEvent.press(getByTestId('college-scope-c1'));
    await waitFor(() => expect(apiCalls).toContain('/admin/users?college_id=c1'));
  });
});

describe('FUNC-012 — remaining aliases are documented wrappers', () => {
  const wrappers = [
    ['(super_admin)', 'profile.tsx'],
    ['(college_admin)', 'profile.tsx'],
    ['(faculty)', 'profile.tsx'],
    ['(parent)', 'profile.tsx'],
    ['(college_admin)', 'users.tsx'],
    ['(college_admin)', 'hostel-admin.tsx'],
    ['(faculty)', 'ai.tsx'],
    ['(parent)', 'fees.tsx'],
    ['(student)', 'fees.tsx'],
    ['attendance-live.tsx'],
  ];

  it('every alias file carries the FUNC-012 documented-wrapper header', () => {
    for (const parts of wrappers) {
      const file = path.join(__dirname, '..', 'app', ...(parts as string[]));
      const src = fs.readFileSync(file, 'utf8');
      expect(src).toContain('FUNC-012');
      expect(src).toMatch(/export \{ default \} from/);
    }
  });
});
