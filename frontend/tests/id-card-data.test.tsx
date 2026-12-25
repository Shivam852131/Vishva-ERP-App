// FUNC-010 (Phase 6.3) — the Digital ID card renders data from a seeded user.
//
// The audit flagged `id-card.tsx` as "zero backend calls → data must be
// hard-coded". Decision (6.3): the screen is **wired**, through
// `useAuth().user` — AuthContext hydrates it from `GET /auth/me`
// (`serializeUserWithCollege`), which returns exactly the fields the card
// derives: `student_id`, `collegeName`, `collegeCode`, `department`, `year`,
// `cgpa`. So the fix is (a) a gate proving values track the auth record,
// (b) the LOC reduction the audit's verification asked for (share/download
// flows extracted to `src/screens/id-card/exporters.ts`, 474 → <400).
import fs from 'fs';
import path from 'path';

const mockWriteFile = jest.fn((..._args: any[]) => Promise.resolve());
const mockScanFile = jest.fn((..._args: any[]) => Promise.resolve());
const mockCaptureRef = jest.fn((..._args: any[]) => Promise.resolve('b64'));

// Mutable seed: the same mock module serves both renders below.
let mockUser: Record<string, any>;

jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    writeFile: (...args: any[]) => mockWriteFile(...args),
    scanFile: (...args: any[]) => mockScanFile(...args),
    DownloadDirectoryPath: '/mock/downloads',
    DocumentDirectoryPath: '/mock/documents',
  },
}));

jest.mock('react-native-view-shot', () => ({
  __esModule: true,
  default: { captureRef: (...args: any[]) => mockCaptureRef(...args) },
  captureRef: (...args: any[]) => mockCaptureRef(...args),
}));

jest.mock('react-native-qrcode-svg', () => {
  const { View } = require('react-native');
  return function MockQRCode() {
    return <View testID="mock-qr-code" />;
  };
});

jest.mock('@/src/navigation/router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

jest.mock('@/src/providers/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: jest.fn(),
    logout: jest.fn(),
    refreshUser: jest.fn(),
  }),
}));

import React from 'react';
import { render } from '@testing-library/react-native';
import IdCardScreen from '@/app/id-card';

// Rendering a real screen is slow under full-suite CPU contention.
jest.setTimeout(120000);

const SEED_A = {
  id: 'stu-12345',
  name: 'Shivam Kumar',
  role: 'student',
  department: 'Computer Science',
  email: 'shivam@example.com',
  phone: '+91 9876543210',
  year: 3,
  student_id: 'CS-2026-001',
  cgpa: 9.2,
  collegeName: 'Vishva Institute of Technology',
};

const SEED_B = {
  id: 'stu-777001',
  name: 'Priya Sharma',
  role: 'student',
  department: 'Electronics',
  email: 'priya@example.com',
  phone: '+91 9123456780',
  year: 2,
  student_id: 'EC-2048-077',
  cgpa: 8.4,
  collegeName: 'Beta College of Engineering',
};

describe('FUNC-010: id-card renders the seeded auth record', () => {
  it('shows the seeded student name, ID, college and detail rows', () => {
    mockUser = SEED_A;
    const { getAllByText } = render(<IdCardScreen />);
    // hero/card surfaces
    expect(getAllByText('SHIVAM KUMAR').length).toBeGreaterThan(0);
    expect(getAllByText('CS-2026-001').length).toBeGreaterThan(0);
    // detail rows derived from the same record
    expect(getAllByText('Vishva Institute of Technology').length).toBeGreaterThan(0);
    expect(getAllByText('Year 3').length).toBeGreaterThan(0);
    expect(getAllByText('9.2').length).toBeGreaterThan(0);
    expect(getAllByText('Computer Science').length).toBeGreaterThan(0);
  });

  it('tracks the auth record — a different seed renders different values', () => {
    mockUser = SEED_B;
    const { getAllByText, queryByText } = render(<IdCardScreen />);
    expect(getAllByText('PRIYA SHARMA').length).toBeGreaterThan(0);
    expect(getAllByText('EC-2048-077').length).toBeGreaterThan(0);
    expect(getAllByText('Beta College of Engineering').length).toBeGreaterThan(0);
    expect(getAllByText('Year 2').length).toBeGreaterThan(0);
    // nothing from the previous record leaks in
    expect(queryByText('Shivam Kumar')).toBeNull();
    expect(queryByText('CS-2026-001')).toBeNull();
  });
});

describe('FUNC-010: route file extracted below 400 LOC (inventory method)', () => {
  const routeFile = path.join(__dirname, '..', 'app', 'id-card.tsx');

  it('is under 400 LOC and delegates export flows to the extract', () => {
    const src = fs.readFileSync(routeFile, 'utf8');
    const loc = src.replace(/\r?\n$/, '').split(/\r?\n/).length;
    expect(loc).toBeLessThan(400); // was 474 before Phase 6.3
    expect(src).toContain("from '@/src/screens/id-card/exporters'");
    // the share/download flows live in the extract, not the route file
    expect(src).not.toContain('captureRef(targetRef');
    expect(src).not.toContain('Sharing.shareAsync');
  });

  it('SCREEN_INVENTORY id-card LOC matches the live source', () => {
    const md = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'SCREEN_INVENTORY.md'), 'utf8');
    const row = md.split('\n').find((l) => /^\|\s*`id-card`\s*\|/.test(l));
    expect(row).toBeDefined();
    const cells = (row as string).split('|').map((c) => c.trim());
    const inventoryLoc = Number(cells[4]); // | name | persona | kind | LOC | …
    const live = fs
      .readFileSync(routeFile, 'utf8')
      .replace(/\r?\n$/, '')
      .split(/\r?\n/).length;
    expect(inventoryLoc).toBe(live); // run `node scripts/update-inventory.js` after edits
  });
});
