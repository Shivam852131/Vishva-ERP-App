import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Building2 } from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { PageHeader, BadgePill } from '@/src/ui';
import { theme } from '@/src/theme';
import { OverviewTab } from '@/src/screens/company-erp/OverviewTab';
import { FinanceTab, CrmTab } from '@/src/screens/company-erp/FinanceCrmTab';
import { ProcurementTab, HrmsTab, WarehouseTab, ProjectsTab } from '@/src/screens/company-erp/OpsPeopleTab';
import { ROLE_ACCENT, isFinanceRole } from '@/src/screens/company-erp/shared';

type TabKey = 'overview' | 'finance' | 'crm' | 'procurement' | 'hrms' | 'warehouse' | 'projects';

export default function CompanyErpScreen() {
  const { user } = useAuth();
  const role = user?.role || 'college_admin';
  const accent = ROLE_ACCENT[role] || '#4F46E5';
  const canFin = isFinanceRole(role);
  const canWh = canFin || role === 'warden' || role === 'librarian' || role === 'transport';

  const tabs = useMemo<{ key: TabKey; label: string }[]>(() => {
    const list: { key: TabKey; label: string }[] = [];
    if (canFin) list.push({ key: 'overview', label: 'Overview' });
    list.push({ key: 'finance', label: canFin ? 'Finance' : 'Expenses' });
    if (canFin) list.push({ key: 'crm', label: 'CRM & Sales' });
    list.push({ key: 'procurement', label: canFin ? 'Procurement' : 'Requisitions' });
    list.push({ key: 'hrms', label: canFin ? 'Payroll' : 'Payslips' });
    if (canWh) list.push({ key: 'warehouse', label: 'Warehouse' });
    list.push({ key: 'projects', label: 'Projects' });
    return list;
  }, [canFin, canWh]);

  const [activeTab, setActiveTab] = useState<TabKey>(canFin ? 'overview' : 'finance');
  const [refreshTick, setRefreshingTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    setRefreshingTick((t) => t + 1);
    await new Promise((r) => setTimeout(r, 350));
    setRefreshing(false);
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <PageHeader
          title="Company ERP"
          subtitle="GL Finance · CRM · Procurement · Payroll · Stock · Projects"
          right={
            <BadgePill
              label={canFin ? 'Enterprise' : 'Staff'}
              variant="info"
              icon={<Building2 size={12} color={accent} />}
            />
          }
        />

        <View style={styles.tabWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
            {tabs.map((t) => {
              const active = activeTab === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => setActiveTab(t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={t.label}
                  style={[
                    styles.tabBtn,
                    active && { backgroundColor: accent, borderColor: accent },
                  ]}
                >
                  <Text style={[styles.tabTxt, active && { color: '#FFFFFF' }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={accent} />}
        >
          {activeTab === 'overview' && canFin && (
            <OverviewTab accent={accent} onJump={(k) => setActiveTab(k as TabKey)} refreshTick={refreshTick} />
          )}
          {activeTab === 'finance' && (
            <FinanceTab role={role} accent={accent} refreshTick={refreshTick} />
          )}
          {activeTab === 'crm' && canFin && (
            <CrmTab accent={accent} refreshTick={refreshTick} />
          )}
          {activeTab === 'procurement' && (
            <ProcurementTab role={role} accent={accent} refreshTick={refreshTick} />
          )}
          {activeTab === 'hrms' && (
            <HrmsTab role={role} accent={accent} refreshTick={refreshTick} />
          )}
          {activeTab === 'warehouse' && canWh && (
            <WarehouseTab refreshTick={refreshTick} />
          )}
          {activeTab === 'projects' && (
            <ProjectsTab role={role} accent={accent} refreshTick={refreshTick} />
          )}
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  tabWrap: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  tabRow: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  tabTxt: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
});
