import React from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { AlertTriangle, CheckCircle2, ChevronRight, Sparkles } from 'lucide-react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { Card, SectionTitle, AsyncView, BadgePill } from '@/src/ui';
import { theme } from '@/src/theme';
import { ceStyles, fmtINR } from './shared';

interface Props {
  accent: string;
  onJump: (tab: string) => void;
  refreshTick: number;
}

const HREF_TO_TAB: Record<string, string> = {
  'finance-erp.html': 'finance',
  'crm-sales.html': 'crm',
  'procurement.html': 'procurement',
  'payroll-hr.html': 'hrms',
  'warehouse.html': 'warehouse',
  'projects.html': 'projects',
};

export function OverviewTab({ accent, onJump, refreshTick }: Props) {
  const { data, loading, error, refresh } = useFetch<any>('/company/overview');
  const { mutate, loading: busy } = useMutate();

  React.useEffect(() => {
    if (refreshTick > 0) refresh();
  }, [refreshTick, refresh]);

  const k = data?.kpis || {};
  const actions: any[] = Array.isArray(data?.actions) ? data.actions : [];

  const handleSeedCoa = async () => {
    try {
      const res: any = await mutate('/company/finance/setup-standard', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      Alert.alert(
        'GST Ledger Ready',
        `Created ${res?.createdAccounts ?? 0} accounts and ${res?.createdTaxes ?? 0} GST tax slabs.`,
      );
      refresh();
    } catch (e: any) {
      Alert.alert('Setup Failed', e?.message || 'Could not initialize GST ledger');
    }
  };

  return (
    <AsyncView loading={loading && !data} error={error} onRetry={refresh}>
      <View style={ceStyles.row}>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>Invoiced Revenue</Text>
          <Text style={[ceStyles.kpiVal, { color: '#059669' }]}>{fmtINR(k.invoicedRevenue)}</Text>
          <Text style={ceStyles.kpiSub}>Collected {fmtINR(k.collectedRevenue)}</Text>
        </View>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>Net Profit / Loss</Text>
          <Text style={[ceStyles.kpiVal, { color: (k.netProfit || 0) >= 0 ? '#4F46E5' : '#E11D48' }]}>
            {fmtINR(k.netProfit)}
          </Text>
          <Text style={ceStyles.kpiSub}>
            {k.coaConfigured ? `${data?.postedJournals || 0} posted JE` : 'Seed CoA'}
          </Text>
        </View>
      </View>

      <View style={ceStyles.row}>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>Receivables (AR)</Text>
          <Text style={[ceStyles.kpiVal, { color: '#0284C7' }]}>{fmtINR(k.accountsReceivable)}</Text>
          <Text style={ceStyles.kpiSub}>Open invoices</Text>
        </View>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>Payables (AP)</Text>
          <Text style={[ceStyles.kpiVal, { color: '#E11D48' }]}>{fmtINR(k.accountsPayable)}</Text>
          <Text style={ceStyles.kpiSub}>Open bills</Text>
        </View>
      </View>

      <View style={ceStyles.row}>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>Cash & Bank</Text>
          <Text style={[ceStyles.kpiVal, { color: '#0D9488' }]}>{fmtINR(k.cashAndBank)}</Text>
          <Text style={ceStyles.kpiSub}>Active accounts</Text>
        </View>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>CRM Pipeline</Text>
          <Text style={[ceStyles.kpiVal, { color: '#7C3AED' }]}>{fmtINR(k.pipelineValue)}</Text>
          <Text style={ceStyles.kpiSub}>Weighted {fmtINR(k.weightedPipeline)}</Text>
        </View>
      </View>

      <View style={ceStyles.row}>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>Workforce</Text>
          <Text style={ceStyles.kpiVal}>{k.employeesCount ?? 0}</Text>
          <Text style={ceStyles.kpiSub}>Last run {fmtINR(k.latestPayrollNet)}</Text>
        </View>
        <View style={ceStyles.kpiCard}>
          <Text style={ceStyles.kpiLabel}>Inventory Value</Text>
          <Text style={[ceStyles.kpiVal, { color: '#D97706' }]}>{fmtINR(k.inventoryValue)}</Text>
          <Text style={ceStyles.kpiSub}>
            {k.lowStockCount ?? 0} low stock · {k.activeProjects ?? 0} projects
          </Text>
        </View>
      </View>

      <Pressable
        disabled={busy}
        onPress={handleSeedCoa}
        accessibilityRole="button"
        accessibilityLabel="Initialize GST Chart of Accounts"
        style={[ceStyles.btn, { backgroundColor: accent, paddingVertical: 12, marginBottom: 14, flexDirection: 'row', gap: 6 }]}
      >
        <Sparkles size={15} color="#FFFFFF" />
        <Text style={ceStyles.btnTxt}>
          {busy ? 'Initializing…' : k.coaConfigured ? 'Verify / Refresh GST Ledger' : 'Initialize India GST Ledger'}
        </Text>
      </Pressable>

      <SectionTitle title="Executive Action Queue" />
      <Card>
        {actions.length === 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 }}>
            <CheckCircle2 size={16} color="#059669" />
            <Text style={ceStyles.itemSub}>All clear — no pending cross-module alerts.</Text>
          </View>
        ) : (
          actions.map((a, idx) => (
            <Pressable
              key={`${a.title}-${idx}`}
              onPress={() => onJump(HREF_TO_TAB[a.href] || 'finance')}
              style={ceStyles.actionItem}
              accessibilityRole="button"
              accessibilityLabel={a.title}
            >
              <AlertTriangle size={16} color={a.severity === 'high' ? '#E11D48' : '#D97706'} />
              <View style={{ flex: 1 }}>
                <Text style={ceStyles.itemTitle}>{a.title}</Text>
                <Text style={ceStyles.itemSub}>{a.detail}</Text>
              </View>
              <ChevronRight size={16} color={theme.colors.muted} />
            </Pressable>
          ))
        )}
      </Card>

      <View style={{ marginTop: 14, alignItems: 'center' }}>
        <BadgePill
          label={data?.trialBalanceBalanced !== false ? 'Trial Balance Balanced' : 'Check Trial Balance'}
          variant={data?.trialBalanceBalanced !== false ? 'success' : 'danger'}
          dot
        />
      </View>
    </AsyncView>
  );
}
