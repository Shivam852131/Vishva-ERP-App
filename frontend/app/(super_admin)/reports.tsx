import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Building2, GraduationCap, UserCheck, Baby, BookOpen, TrendingUp, Users,
  ChevronRight,
} from 'lucide-react-native';
import type { AdminDashboardData, College } from '@/src/types';
import { router } from '@/src/navigation/router';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useFetch } from '@/src/hooks/useFetch';
import { theme } from '@/src/theme';
import { StatCard, Card, SectionTitle, ProgressBar, AsyncView } from '@/src/ui';

// FUNC-003 (Phase 6.1) — dedicated Super Admin reports & analytics.
// Replaces the old re-export of the College Admin reports screen. All three
// endpoints are already platform-wide for super_admin (collegeFilter is `{}`):
// `/dashboard/admin` (counts incl. colleges), `/analytics/admin` (attendance
// rate, student:faculty ratio) and `/colleges` (the master registry).
// Deliberately lighter than the college-level screen: the college admin digs
// into THEIR tenant's fees/attendance breakdowns; the platform owner needs
// cross-institution totals and the registry.
export default function SuperAdminReports() {
  const { data: dash, loading, error, refresh: reloadDash } = useFetch<AdminDashboardData>('/dashboard/admin');
  const { data: analyticsRaw, refresh: reloadAnalytics } = useFetch<any>('/analytics/admin');
  const { data: collegesRaw, refresh: reloadColleges } = useFetch<College[]>('/colleges');
  const analytics = analyticsRaw ?? {};
  const colleges: College[] = Array.isArray(collegesRaw)
    ? collegesRaw
    : Array.isArray((collegesRaw as any)?.colleges)
      ? ((collegesRaw as any).colleges as College[])
      : [];
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    reloadDash();
    reloadAnalytics();
    reloadColleges();
    setTimeout(() => setRefreshing(false), 1200);
  }, [reloadDash, reloadAnalytics, reloadColleges]);

  const d = dash as AdminDashboardData | undefined;
  const totalUsers = (d?.students || 0) + (d?.faculty || 0) + (d?.parents || 0);

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <ScrollView
          contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          <Text style={styles.h1} testID="sa-reports-title">Platform Reports</Text>
          <Text style={styles.sub}>Cross-institution analytics</Text>

          <AsyncView loading={!error && (!dash || loading)} error={error} onRetry={onRefresh}>
            <SectionTitle title="Platform Totals" />
            <View style={styles.statRow}>
              <StatCard
                testID="rep-stat-institutions"
                label="Institutions"
                value={d?.colleges ?? colleges.length}
                color={theme.colors.brandPrimary}
                icon={<Building2 size={18} color={theme.colors.brandPrimary} />}
              />
              <StatCard
                testID="rep-stat-users"
                label="Total Users"
                value={totalUsers}
                color={theme.colors.info}
                icon={<Users size={18} color={theme.colors.info} />}
              />
            </View>
            <View style={styles.statRow}>
              <StatCard
                testID="rep-stat-students"
                label="Students"
                value={d?.students ?? 0}
                color={theme.colors.info}
                icon={<GraduationCap size={18} color={theme.colors.info} />}
              />
              <StatCard
                testID="rep-stat-faculty"
                label="Faculty"
                value={d?.faculty ?? 0}
                color={theme.colors.violet500}
                icon={<UserCheck size={18} color={theme.colors.violet500} />}
              />
            </View>
            <View style={styles.statRow}>
              <StatCard
                testID="rep-stat-attendance"
                label="Attendance"
                value={`${analytics.attendance_rate || 0}%`}
                color={theme.colors.success}
                icon={<TrendingUp size={18} color={theme.colors.success} />}
              />
              <StatCard
                testID="rep-stat-ratio"
                label="Student:Faculty"
                value={`${analytics.student_faculty_ratio || 0}:1`}
                color={theme.colors.pink500}
                icon={<Baby size={18} color={theme.colors.pink500} />}
              />
            </View>

            {/* User distribution across the platform */}
            <SectionTitle title="User Distribution" />
            <Card style={{ marginBottom: theme.spacing.md }}>
              {[
                { label: 'Students', val: d?.students || 0, color: theme.colors.info },
                { label: 'Faculty', val: d?.faculty || 0, color: theme.colors.violet500 },
                { label: 'Parents', val: d?.parents || 0, color: theme.colors.warning },
              ].map((r) => (
                <View key={r.label} style={{ marginTop: 12 }}>
                  <ProgressBar value={totalUsers ? Math.round((r.val / totalUsers) * 100) : 0} max={100} label={`${r.label} (${r.val})`} showPct color={r.color} />
                </View>
              ))}
            </Card>

            {/* Academic + finance roll-up */}
            <SectionTitle title="Academics & Finance" />
            <View style={styles.statRow}>
              <StatCard
                testID="rep-stat-courses"
                label="Courses"
                value={d?.courses ?? 0}
                color={theme.colors.cyan500}
                icon={<BookOpen size={18} color={theme.colors.cyan500} />}
              />
              <StatCard
                testID="rep-stat-pending-fees"
                label="Pending Fees"
                value={`₹${((d?.pending_fees || 0) / 100).toLocaleString()}`}
                color={theme.colors.warning}
                icon={<TrendingUp size={18} color={theme.colors.warning} />}
              />
            </View>

            {/* Institution registry summary */}
            <SectionTitle title="Institutions" />
            <Card>
              {colleges.slice(0, 10).map((c) => (
                <View key={c.id} style={styles.collegeRow}>
                  <Building2 size={16} color={theme.colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.collegeName} numberOfLines={1}>{c.name}</Text>
                    <Text style={styles.collegeCode}>{c.code}</Text>
                  </View>
                </View>
              ))}
              {colleges.length === 0 && <Text style={styles.emptyTxt}>No colleges registered yet.</Text>}
              <PressableRow label={`All ${colleges.length} institutions`} onPress={() => router.push('/(super_admin)/colleges' as any)} />
            </Card>
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

function PressableRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      testID="sa-reports-all-colleges"
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={{ fontSize: 14, fontWeight: '600', color: theme.colors.onSurface, flex: 1 }}>{label}</Text>
      <ChevronRight size={16} color={theme.colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 24, fontWeight: '800', color: theme.colors.onSurface },
  sub: { color: theme.colors.muted, marginTop: 3, fontSize: 12, marginBottom: theme.spacing.md },
  statRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  collegeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  collegeName: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface },
  collegeCode: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  emptyTxt: { fontSize: 13, color: theme.colors.muted, paddingVertical: 8 },
});
