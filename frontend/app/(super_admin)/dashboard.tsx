import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Building2, GraduationCap, UserCheck, Baby, BookOpen, Wallet,
  Users, BarChart3, ChevronRight, TrendingUp,
} from 'lucide-react-native';
import type { AdminDashboardData, College } from '@/src/types';
import { router } from '@/src/navigation/router';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useFetch } from '@/src/hooks/useFetch';
import { theme } from '@/src/theme';
import { StatCard, Card, SectionTitle, ProgressBar, AsyncView } from '@/src/ui';

// FUNC-003 (Phase 6.1) — dedicated Super Admin platform overview.
// This screen replaces the old re-export of the College Admin dashboard.
// No backend changes were needed: `collegeFilter(req)` returns `{}` for
// super_admin, so `/dashboard/admin` already serves PLATFORM-WIDE counts
// (incl. the real colleges count) and `/colleges` is the master registry.
export default function SuperAdminDashboard() {
  const { data: dash, loading, error, refresh: reloadDash } = useFetch<AdminDashboardData>('/dashboard/admin');
  const { data: collegesRaw, refresh: reloadColleges } = useFetch<College[]>('/colleges');
  const colleges: College[] = Array.isArray(collegesRaw)
    ? collegesRaw
    : Array.isArray((collegesRaw as any)?.colleges)
      ? ((collegesRaw as any).colleges as College[])
      : [];
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    reloadDash();
    reloadColleges();
    setTimeout(() => setRefreshing(false), 1200);
  }, [reloadDash, reloadColleges]);

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <ScrollView
          contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          <Text style={styles.h1} testID="sa-dashboard-title">Platform Overview</Text>
          <Text style={styles.sub}>All institutions on Vishva ERP</Text>

          <AsyncView loading={!error && (!dash || loading)} error={error} onRetry={onRefresh}>
            {/* Platform-wide user counts */}
            <View style={styles.statRow}>
              <StatCard
                testID="stat-colleges"
                label="Colleges"
                value={(dash as AdminDashboardData)?.colleges ?? colleges.length}
                color={theme.colors.brandPrimary}
                icon={<Building2 size={18} color={theme.colors.brandPrimary} />}
              />
              <StatCard
                testID="stat-students"
                label="Students"
                value={(dash as AdminDashboardData)?.students ?? 0}
                color={theme.colors.info}
                icon={<GraduationCap size={18} color={theme.colors.info} />}
              />
            </View>
            <View style={styles.statRow}>
              <StatCard
                testID="stat-faculty"
                label="Faculty"
                value={(dash as AdminDashboardData)?.faculty ?? 0}
                color={theme.colors.violet500}
                icon={<UserCheck size={18} color={theme.colors.violet500} />}
              />
              <StatCard
                testID="stat-parents"
                label="Parents"
                value={(dash as AdminDashboardData)?.parents ?? 0}
                color={theme.colors.warning}
                icon={<Baby size={18} color={theme.colors.warning} />}
              />
            </View>
            <View style={styles.statRow}>
              <StatCard
                testID="stat-courses"
                label="Courses"
                value={(dash as AdminDashboardData)?.courses ?? 0}
                color={theme.colors.cyan500}
                icon={<BookOpen size={18} color={theme.colors.cyan500} />}
              />
              <StatCard
                testID="stat-pending-fees"
                label="Pending Fees"
                value={`₹${(((dash as AdminDashboardData)?.pending_fees || 0) / 100).toLocaleString()}`}
                color={theme.colors.pink500}
                icon={<Wallet size={18} color={theme.colors.pink500} />}
              />
            </View>

            {/* Cross-tenant user distribution */}
            <SectionTitle title="User Distribution (platform-wide)" />
            <Card style={{ marginBottom: theme.spacing.md }}>
              {[
                { label: 'Students', val: (dash as AdminDashboardData)?.students || 0, color: theme.colors.info },
                { label: 'Faculty', val: (dash as AdminDashboardData)?.faculty || 0, color: theme.colors.violet500 },
                { label: 'Parents', val: (dash as AdminDashboardData)?.parents || 0, color: theme.colors.warning },
              ].map((r) => {
                const total = ((dash as AdminDashboardData)?.students || 0)
                  + ((dash as AdminDashboardData)?.faculty || 0)
                  + ((dash as AdminDashboardData)?.parents || 0);
                return (
                  <View key={r.label} style={{ marginTop: 12 }}>
                    <ProgressBar value={total ? Math.round((r.val / total) * 100) : 0} max={100} label={`${r.label} (${r.val})`} showPct color={r.color} />
                  </View>
                );
              })}
            </Card>

            {/* Colleges preview */}
            <SectionTitle title="Institutions" />
            <Card style={{ marginBottom: theme.spacing.md }}>
              {colleges.slice(0, 5).map((c) => (
                <View key={c.id} style={styles.collegeRow}>
                  <Building2 size={16} color={theme.colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.collegeName} numberOfLines={1}>{c.name}</Text>
                    <Text style={styles.collegeCode}>{c.code}</Text>
                  </View>
                </View>
              ))}
              {colleges.length === 0 && <Text style={styles.emptyTxt}>No colleges registered yet.</Text>}
              <Pressable
                testID="manage-colleges"
                onPress={() => router.push('/(super_admin)/colleges' as any)}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Manage all colleges"
              >
                <Text style={styles.linkTxt}>Manage all {colleges.length} colleges</Text>
                <ChevronRight size={16} color={theme.colors.brand} />
              </Pressable>
            </Card>

            {/* Cross-tenant quick actions */}
            <SectionTitle title="Platform Management" />
            <Card>
              <Pressable
                testID="goto-platform-users"
                onPress={() => router.push('/(super_admin)/users' as any)}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Open platform-wide user management"
              >
                <Users size={16} color={theme.colors.brand} />
                <Text style={[styles.linkTxt, { flex: 1 }]}>Platform Users</Text>
                <ChevronRight size={16} color={theme.colors.muted} />
              </Pressable>
              <Pressable
                testID="goto-platform-reports"
                onPress={() => router.push('/(super_admin)/reports' as any)}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Open platform reports and analytics"
              >
                <BarChart3 size={16} color={theme.colors.brand} />
                <Text style={[styles.linkTxt, { flex: 1 }]}>Reports & Analytics</Text>
                <ChevronRight size={16} color={theme.colors.muted} />
              </Pressable>
              <Pressable
                testID="goto-company-erp"
                onPress={() => router.push('/company-erp' as any)}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Open Company ERP suite"
              >
                <Building2 size={16} color="#65A30D" />
                <Text style={[styles.linkTxt, { flex: 1 }]}>Company ERP Suite</Text>
                <ChevronRight size={16} color={theme.colors.muted} />
              </Pressable>
              <Pressable
                testID="goto-payment-gateways"
                onPress={() => router.push('/(super_admin)/payment-gateway' as any)}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Open payment gateway management"
              >
                <Wallet size={16} color={theme.colors.brand} />
                <Text style={[styles.linkTxt, { flex: 1 }]}>Payment Gateways</Text>
                <ChevronRight size={16} color={theme.colors.muted} />
              </Pressable>
              <Pressable
                testID="goto-super-admin-subscriptions"
                onPress={() => router.push('/(super_admin)/subscriptions' as any)}
                style={styles.linkRow}
                accessibilityRole="button"
                accessibilityLabel="Open subscription and owner Razorpay management"
              >
                <Wallet size={16} color={theme.colors.success} />
                <Text style={[styles.linkTxt, { flex: 1 }]}>Subscriptions & Owner Razorpay</Text>
                <ChevronRight size={16} color={theme.colors.muted} />
              </Pressable>
              <View style={styles.trendRow}>
                <TrendingUp size={14} color={theme.colors.success} />
                <Text style={styles.trendTxt}>
                  {colleges.length} institutions · {((dash as AdminDashboardData)?.students || 0)} students · {((dash as AdminDashboardData)?.faculty || 0)} faculty on the platform
                </Text>
              </View>
            </Card>
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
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
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  linkTxt: { fontSize: 14, fontWeight: '600', color: theme.colors.onSurface },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  trendTxt: { fontSize: 11, color: theme.colors.muted, flex: 1 },
});
