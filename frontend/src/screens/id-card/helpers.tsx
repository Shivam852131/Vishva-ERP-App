import { ROLE_THEMES } from './constants';
import type { RoleTheme } from './constants';

export function themeForRole(role?: string): RoleTheme {
  return ROLE_THEMES[role || 'student'] || ROLE_THEMES.student;
}

export function displayIdFor(user: any): string {
  if (user?.student_id) return String(user.student_id);
  const raw = String(user?.id || '');
  if (!raw) return '—';
  const initials = String(user?.role || 'user')
    .split('_')
    .map(part => part[0])
    .join('')
    .toUpperCase();
  return `${initials}-${raw.slice(-6).toUpperCase()}`;
}

export function collegeNameFor(user: any): string {
  return user?.collegeName || user?.college || 'College not assigned';
}

export function detailRowsFor(user: any): { label: string; value: string }[] {
  const role = user?.role;
  const rows: { label: string; value: string }[] = [];

  if (role === 'student') {
    if (user?.department) rows.push({ label: 'Branch', value: user.department });
    if (user?.year) rows.push({ label: 'Year', value: `Year ${user.year}` });
    if (user?.cgpa != null) rows.push({ label: 'CGPA', value: String(user.cgpa) });
  } else if (role === 'faculty') {
    if (user?.department) rows.push({ label: 'Department', value: user.department });
    rows.push({ label: 'Designation', value: 'Faculty Member' });
  } else if (role === 'parent') {
    rows.push({ label: 'Relation', value: 'Parent / Guardian' });
    if (user?.phone) rows.push({ label: 'Contact', value: user.phone });
  } else {
    rows.push({ label: 'Designation', value: themeForRole(role).label });
    if (user?.department) rows.push({ label: 'Department', value: user.department });
  }

  rows.push({ label: 'Institute', value: collegeNameFor(user) });
  return rows.slice(0, 4);
}

export function generateBarcodeLines(id: string): { width: number; opacity: number }[] {
  const seed = id || '5049199';
  const lines: { width: number; opacity: number }[] = [];
  for (let i = 0; i < 50; i++) {
    const charCode = seed.charCodeAt(i % seed.length);
    lines.push({
      width: (charCode + i) % 3 === 0 ? 2.5 : (charCode + i) % 2 === 0 ? 1.5 : 1,
      opacity: 1,
    });
  }
  return lines;
}
