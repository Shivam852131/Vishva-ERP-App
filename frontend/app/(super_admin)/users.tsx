// FUNC-003 (Phase 6.1) — dedicated Super Admin users screen.
// The heavy lifting lives in the shared `UserManagement` screen, which is
// already role-aware: for a super_admin it lists USERS ACROSS ALL COLLEGES
// (the backend's collegeFilter is `{}` for super_admin) and shows a college
// scope strip to narrow the list via ?college_id=. This wrapper supplies the
// platform persona's own title instead of the tenant-flavoured default.
import React from 'react';
import { View } from 'react-native';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme } from '@/src/theme';
import UserManagement from '@/src/screens/admin/UserManagement';

export default function SuperAdminUsers() {
  return (
    <ErrorBoundary>
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <UserManagement title="Platform Users" />
      </View>
    </ErrorBoundary>
  );
}
