import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, RefreshControl, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from '@/src/navigation/router';
import {
  CreditCard, Search, Building2, Power, Zap, Trash2, CheckCircle2, CircleAlert, ChevronDown, ChevronRight,
} from 'lucide-react-native';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { theme } from '@/src/theme';
import { AsyncView, PageHeader, SectionTitle } from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';

// Phase 9.2/9.4 — Super Admin payment gateway management. Every college's
// Razorpay configuration lives in the backend `payment_configs` collection
// (encrypted keys); this screen lists each college's gateway status,
// filters/searches, and opens per-college detail (metrics, recent webhook
// events, config audit trail) with enable/disable, test-connection and
// remove actions. The raw key secrets never reach this screen — the API
// only ever returns the kind-prefix mask.

type GatewayRow = {
  id: string;
  name: string;
  code?: string | null;
  configured: boolean;
  status: string;
  mode?: string | null;
  keyId?: string | null;
  keySecretMasked?: string | null;
  webhookConfigured?: boolean;
  lastVerifiedAt?: string | null;
  capturedTotal?: number;
  capturedCount?: number;
};

type GatewayDetail = {
  college: { id: string; name: string; code?: string | null };
  payment: {
    configured: boolean;
    status: string;
    mode?: string | null;
    keyId?: string | null;
    keySecretMasked?: string | null;
    webhookConfigured?: boolean;
    lastVerifiedAt?: string | null;
  };
  metrics: { capturedTotal: number; capturedCount: number; pendingFees: number };
  recentWebhooks: { event: string; paymentId?: string | null; orderId?: string | null; createdAt?: string }[];
  recentConfigAudit: { action: string; actorName?: string; actorRole?: string; details?: Record<string, unknown>; createdAt?: string }[];
};

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'configured', label: 'Configured' },
  { key: 'not_configured', label: 'Not configured' },
  { key: 'active', label: 'Active' },
  { key: 'inactive', label: 'Inactive' },
  { key: 'error', label: 'Error' },
];

function statusColor(status: string) {
  if (status === 'active') return theme.colors.success;
  if (status === 'error') return theme.colors.error;
  if (status === 'inactive') return theme.colors.warning;
  return theme.colors.muted;
}

export default function PaymentGateway() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const listPath = `/admin/payments/colleges?status=${status}${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`;
  const {
    data: rows, loading, error, refresh,
  } = useFetch<GatewayRow[]>(listPath);
  const {
    data: detail, loading: detailLoading, error: detailError, refresh: refreshDetail,
  } = useFetch<GatewayDetail>(expandedId ? `/admin/payments/colleges/${expandedId}` : null);
  const { mutate } = useMutate();

  const colleges = rows || [];

  const onRefresh = () => {
    setRefreshing(true);
    refresh();
    if (expandedId) refreshDetail();
    setTimeout(() => setRefreshing(false), 1200);
  };

  const runAction = async (id: string, label: string, fn: () => Promise<unknown>) => {
    setBusyId(id);
    try {
      await fn();
      refresh();
      if (expandedId === id) refreshDetail();
    } catch (e: any) {
      Alert.alert('Error', e.message || `Could not ${label.toLowerCase()}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = (row: GatewayRow) => {
    const enabling = row.status !== 'active';
    Alert.alert(
      enabling ? 'Enable gateway' : 'Disable gateway',
      enabling
        ? `${row.name} will be able to accept Razorpay payments again.`
        : `${row.name} will stop accepting Razorpay payments (keys are kept).`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: enabling ? 'Enable' : 'Disable',
          onPress: () => runAction(row.id, 'toggle gateway', () => mutate(
            `/admin/payments/colleges/${row.id}/toggle`,
            { method: 'POST', body: JSON.stringify({ enabled: enabling }) },
          )),
        },
      ],
    );
  };

  const handleVerify = (row: GatewayRow) => {
    runAction(row.id, 'test connection', async () => {
      try {
        const result = (await mutate(`/admin/payments/colleges/${row.id}/verify`, { method: 'POST' })) as any;
        Alert.alert('Connection Successful', result?.message || 'Razorpay connection verified!');
      } catch (e: any) {
        Alert.alert('Connection Failed', e.message || 'Could not connect to Razorpay. Check the stored keys.');
        throw e;
      }
    });
  };

  const handleRemove = (row: GatewayRow) => {
    confirmDestructive({
      title: 'Remove configuration',
      message: `${row.name} will lose its Razorpay keys. Students will not be able to pay fees until the college reconfigures them.`,
      confirmLabel: 'Remove',
      onConfirm: () => runAction(row.id, 'remove configuration', () => mutate(
        `/admin/payments/colleges/${row.id}/config`,
        { method: 'DELETE' },
      )),
    });
  };

  const renderDetail = (row: GatewayRow) => {
    if (expandedId !== row.id) return null;
    if (detailLoading && !detail) {
      return (
        <View style={styles.detailBox}>
          <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
        </View>
      );
    }
    if (detailError) {
      return (
        <View style={styles.detailBox}>
          <Text style={styles.detailError}>Could not load detail. {detailError}</Text>
          <Pressable
            onPress={refreshDetail}
            accessibilityLabel={`Retry loading ${row.name} detail`}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.retryTxt}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    if (!detail) return null;
    const p = detail.payment;
    return (
      <View style={styles.detailBox}>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Status</Text>
          <Text style={[styles.detailValue, { color: statusColor(p.status) }]}>
            {p.configured ? p.status.toUpperCase() : 'NOT CONFIGURED'}
          </Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Mode</Text>
          <Text style={styles.detailValue}>{p.mode ? p.mode.toUpperCase() : '—'}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Key ID</Text>
          <Text style={styles.detailValue} numberOfLines={1}>{p.keyId || '—'}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Secret</Text>
          <Text style={styles.detailValue}>{p.keySecretMasked || '—'}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Webhook</Text>
          <Text style={styles.detailValue}>{p.webhookConfigured ? 'Configured' : 'Not set'}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Collected</Text>
          <Text style={styles.detailValue}>
            ₹{(detail.metrics.capturedTotal / 100).toLocaleString()} ({detail.metrics.capturedCount} payments)
          </Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Pending fees</Text>
          <Text style={styles.detailValue}>{detail.metrics.pendingFees}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Last verified</Text>
          <Text style={styles.detailValue}>{p.lastVerifiedAt ? new Date(p.lastVerifiedAt).toLocaleString() : 'Never'}</Text>
        </View>

        {detail.recentWebhooks.length > 0 && (
          <>
            <SectionTitle title="Recent webhooks" />
            {detail.recentWebhooks.map((w, i) => (
              <Text key={i} style={styles.miniLine}>
                {w.event} · {w.paymentId || w.orderId || ''} · {w.createdAt ? new Date(w.createdAt).toLocaleString() : ''}
              </Text>
            ))}
          </>
        )}
        {detail.recentConfigAudit.length > 0 && (
          <>
            <SectionTitle title="Config audit" />
            {detail.recentConfigAudit.map((a, i) => (
              <Text key={i} style={styles.miniLine}>
                {a.action} · {a.actorName || '—'} ({a.actorRole || '—'}) · {a.createdAt ? new Date(a.createdAt).toLocaleString() : ''}
              </Text>
            ))}
          </>
        )}

        {p.configured && (
          <View style={styles.actionRow}>
            <Pressable
              style={[styles.actionBtn, { borderColor: statusColor(p.status) }]}
              onPress={() => handleToggle(row)}
              disabled={busyId === row.id}
              accessibilityLabel={p.status === 'active' ? `Disable gateway for ${row.name}` : `Enable gateway for ${row.name}`}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Power size={15} color={statusColor(p.status)} />
              <Text style={[styles.actionBtnTxt, { color: statusColor(p.status) }]}>
                {p.status === 'active' ? 'Disable' : 'Enable'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, { borderColor: theme.colors.brandPrimary }]}
              onPress={() => handleVerify(row)}
              disabled={busyId === row.id}
              accessibilityLabel={`Test connection for ${row.name}`}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Zap size={15} color={theme.colors.brandPrimary} />
              <Text style={[styles.actionBtnTxt, { color: theme.colors.brandPrimary }]}>Test</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, { borderColor: theme.colors.error }]}
              onPress={() => handleRemove(row)}
              disabled={busyId === row.id}
              accessibilityLabel={`Remove configuration for ${row.name}`}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Trash2 size={15} color={theme.colors.error} />
              <Text style={[styles.actionBtnTxt, { color: theme.colors.error }]}>Remove</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <PageHeader
          title="Payment Gateways"
          subtitle="Razorpay configuration per college"
          backgroundColor={theme.colors.surface}
          testID="back-btn"
        />

        <Pressable
          onPress={() => router.push('/(super_admin)/subscriptions' as any)}
          style={styles.ownerCallout}
          accessibilityLabel="Manage Owner Subscription Razorpay Account"
          accessibilityRole="button"
        >
          <CreditCard size={16} color={theme.colors.brandPrimary} />
          <Text style={styles.ownerCalloutTxt}>
            Manage Owner Subscription Razorpay & Plans
          </Text>
          <ChevronRight size={16} color={theme.colors.brandPrimary} />
        </Pressable>

        <View style={styles.searchRow}>
          <Search size={16} color={theme.colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search colleges…"
            placeholderTextColor={theme.colors.muted}
            style={styles.searchInput}
            accessibilityLabel="Search colleges by name or code"
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chipRow}
        >
          {STATUS_FILTERS.map((f) => {
            const active = status === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setStatus(f.key)}
                style={[styles.chip, active && styles.chipActive]}
                accessibilityLabel={`Show ${f.label} colleges`}
                accessibilityRole="button"
              >
                <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: theme.screen.pad(theme.spacing.lg), gap: 10, paddingBottom: 120 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          <AsyncView
            loading={loading && !rows}
            error={error}
            onRetry={refresh}
            empty={!loading && colleges.length === 0}
            emptyTitle="No colleges found"
            emptySub="Try a different search or filter"
          >
            {colleges.map((row) => {
              const expanded = expandedId === row.id;
              return (
                <View key={row.id} style={styles.collegeCard}>
                  <Pressable
                    testID={`gateway-${row.id}`}
                    onPress={() => setExpandedId(expanded ? null : row.id)}
                    accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} ${row.name} payment gateway`}
                    accessibilityRole="button"
                    hitSlop={8}
                    style={styles.collegeRow}
                  >
                    <Building2 size={18} color={theme.colors.brand} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.collegeName} numberOfLines={1}>{row.name}</Text>
                      <Text style={styles.collegeMeta} numberOfLines={1}>
                        {row.configured
                          ? `${row.status.toUpperCase()} · ${row.mode ? row.mode.toUpperCase() : ''} · ₹${((row.capturedTotal || 0) / 100).toLocaleString()} collected`
                          : 'Not configured'}
                      </Text>
                    </View>
                    {row.configured ? (
                      row.status === 'active'
                        ? <CheckCircle2 size={18} color={theme.colors.success} />
                        : <CircleAlert size={18} color={statusColor(row.status)} />
                    ) : (
                      <CreditCard size={18} color={theme.colors.muted} />
                    )}
                    {expanded
                      ? <ChevronDown size={16} color={theme.colors.muted} />
                      : <ChevronRight size={16} color={theme.colors.muted} />}
                  </Pressable>
                  {renderDetail(row)}
                </View>
              );
            })}
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  ownerCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: theme.screen.pad(theme.spacing.lg),
    marginBottom: 10,
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.brandTertiary,
    borderWidth: 1,
    borderColor: theme.colors.brandPrimary,
  },
  ownerCalloutTxt: { flex: 1, fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimary },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: theme.screen.pad(theme.spacing.lg),
    marginBottom: 10,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, color: theme.colors.onSurface, fontSize: 14, paddingVertical: 10 },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chipRow: { paddingHorizontal: theme.screen.pad(theme.spacing.lg), gap: 8, paddingBottom: 12, alignItems: 'center' },
  chip: {
    alignSelf: 'center',
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  chipTxt: { color: theme.colors.muted, fontSize: 12, fontWeight: '700' },
  chipTxtActive: { color: theme.colors.white },
  collegeCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.screen.pad(theme.spacing.md),
  },
  collegeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  collegeName: { color: theme.colors.onSurface, fontSize: 15, fontWeight: '700' },
  collegeMeta: { color: theme.colors.muted, fontSize: 12, marginTop: 2 },
  detailBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: 6,
  },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  detailLabel: { color: theme.colors.muted, fontSize: 12 },
  detailValue: { color: theme.colors.onSurface, fontSize: 13, fontWeight: '600', flex: 1, textAlign: 'right', marginLeft: 12 },
  detailError: { color: theme.colors.error, fontSize: 12 },
  retryTxt: { color: theme.colors.brand, fontSize: 13, fontWeight: '700', marginTop: 6 },
  miniLine: { color: theme.colors.muted, fontSize: 11, marginBottom: 4 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionBtnTxt: { fontSize: 12, fontWeight: '700' },
});
