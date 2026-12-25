import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Building2,
  CheckCircle2,
  CircleAlert,
  CreditCard,
  Power,
  ShieldCheck,
  Sliders,
  Trash2,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { theme } from '@/src/theme';
import { AsyncView, PageHeader, SectionTitle } from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';

type GatewayStatus = {
  configured: boolean;
  enabled: boolean;
  status: string;
  mode: 'test' | 'live';
  keyId: string;
  keySecretMasked: string;
  webhookConfigured: boolean;
  accountLabel: string;
  ownerName: string;
  ownerEmail: string;
  lastVerifiedAt?: string | null;
  source?: string;
};

type PlanItem = {
  id: 'basic' | 'pro' | 'enterprise';
  name: string;
  tagline?: string;
  badge?: string;
  monthlyPrice: number;
  quarterlyPrice: number;
  halfYearlyPrice: number;
  yearlyPrice: number;
  studentLimit: number;
  facultyLimit?: number;
  features?: string[];
  active: boolean;
};

type OwnerPaymentRow = {
  id: string;
  collegeName?: string | null;
  buyerName: string;
  buyerEmail?: string;
  buyerRole?: string;
  plan: string;
  billingCycle: string;
  amount: number;
  status: string;
  razorpayPaymentId?: string;
  razorpayOrderId?: string;
  receiptNo?: string;
  createdAt?: string;
};

type SubscriptionRow = {
  _id: string;
  collegeId?: { _id: string; name?: string; code?: string } | null;
  userId?: { _id: string; name?: string; email?: string; role?: string } | null;
  buyerName?: string;
  buyerEmail?: string;
  plan: string;
  billingCycle?: string;
  amount: number;
  status: string;
  startDate?: string;
  endDate?: string;
};

type SubsPayload = {
  subscriptions?: SubscriptionRow[];
  summary?: {
    totalSubscriptions?: number;
    activeSubscriptions?: number;
    ownerCollectedRevenue?: number;
    capturedPaymentsCount?: number;
  };
  gateway?: GatewayStatus;
  plans?: PlanItem[];
};

type PaymentsPayload = {
  payments?: OwnerPaymentRow[];
  summary?: {
    totalCollected?: number;
    capturedCount?: number;
    monthCollected?: number;
    monthCount?: number;
  };
};

type CollegeOption = {
  _id?: string;
  id?: string;
  name: string;
  code?: string;
};

export default function SuperAdminSubscriptions() {
  const [activeTab, setActiveTab] = useState<'gateway' | 'subscriptions' | 'pricing'>('gateway');
  const [refreshing, setRefreshing] = useState(false);

  const { data: gwRes, loading: gwLoading, error: gwError, refresh: refreshGw } =
    useFetch<{ gateway: GatewayStatus }>('/super-admin/subscription-gateway');
  const { data: subsRes, loading: subsLoading, error: subsError, refresh: refreshSubs } =
    useFetch<SubsPayload>('/super-admin/subscriptions?limit=40');
  const { data: payRes, refresh: refreshPays } =
    useFetch<PaymentsPayload>('/super-admin/subscriptions/payments?limit=40');
  const { data: plansRes, refresh: refreshPlans } =
    useFetch<{ plans: PlanItem[] }>('/super-admin/subscription-plans');
  const { data: collegesRes } =
    useFetch<{ colleges?: CollegeOption[] } | CollegeOption[]>('/super-admin/colleges?limit=100');

  const { mutate, loading: saving } = useMutate();

  // Owner Razorpay Form State
  const [accountLabel, setAccountLabel] = useState('Vishva ERP Owner Account');
  const [ownerName, setOwnerName] = useState('Platform Owner');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [keyId, setKeyId] = useState('');
  const [keySecret, setKeySecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [mode, setMode] = useState<'test' | 'live'>('test');
  const [testing, setTesting] = useState(false);
  const [busySubId, setBusySubId] = useState<string | null>(null);

  // Grant Subscription Form State
  const [grantCollegeId, setGrantCollegeId] = useState('');
  const [grantPlan, setGrantPlan] = useState<'basic' | 'pro' | 'enterprise'>('pro');
  const [grantCycle, setGrantCycle] = useState<'monthly' | 'quarterly' | 'yearly'>('yearly');

  // Plan Pricing Editor State
  const [planDrafts, setPlanDrafts] = useState<PlanItem[]>([]);

  const gateway = gwRes?.gateway || subsRes?.gateway;
  const payments = payRes?.payments || [];
  const paySummary = payRes?.summary || {};
  const subscriptions = subsRes?.subscriptions || [];
  const summary = subsRes?.summary || {};
  const collegesList: CollegeOption[] = Array.isArray(collegesRes)
    ? collegesRes
    : Array.isArray(collegesRes?.colleges)
      ? collegesRes.colleges
      : [];

  useEffect(() => {
    if (!gateway) return;
    setAccountLabel(gateway.accountLabel || 'Vishva ERP Owner Account');
    setOwnerName(gateway.ownerName || 'Platform Owner');
    setOwnerEmail(gateway.ownerEmail || '');
    if (gateway.keyId) setKeyId(gateway.keyId);
    if (gateway.mode === 'live' || gateway.mode === 'test') setMode(gateway.mode);
  }, [gateway]);

  useEffect(() => {
    const srcPlans = plansRes?.plans || subsRes?.plans;
    if (Array.isArray(srcPlans) && srcPlans.length > 0) {
      setPlanDrafts(srcPlans.map((p) => ({ ...p })));
    }
  }, [plansRes, subsRes]);

  const reloadAll = () => {
    refreshGw();
    refreshSubs();
    refreshPays();
    refreshPlans();
  };

  const onRefresh = () => {
    setRefreshing(true);
    reloadAll();
    setTimeout(() => setRefreshing(false), 1200);
  };

  const handleSaveGateway = async () => {
    const trimmedKey = keyId.trim();
    if (!trimmedKey.startsWith('rzp_')) {
      Alert.alert('Invalid Key ID', 'Razorpay Key ID must start with rzp_test_ or rzp_live_.');
      return;
    }
    if (!gateway?.configured && !keySecret.trim()) {
      Alert.alert('Secret Required', 'Enter your Razorpay Key Secret to connect your Owner account.');
      return;
    }
    try {
      const payload: Record<string, unknown> = {
        keyId: trimmedKey,
        mode,
        accountLabel: accountLabel.trim() || 'Vishva ERP Owner Account',
        ownerName: ownerName.trim() || 'Platform Owner',
        ownerEmail: ownerEmail.trim(),
      };
      if (keySecret.trim()) payload.keySecret = keySecret.trim();
      if (webhookSecret.trim()) payload.webhookSecret = webhookSecret.trim();

      const res = (await mutate('/super-admin/subscription-gateway', {
        method: 'POST',
        body: JSON.stringify(payload),
      })) as any;

      setKeySecret('');
      setWebhookSecret('');
      Alert.alert(
        'Owner Razorpay Saved',
        res?.message || 'All subscription purchases from colleges and users now route directly to this Razorpay account.',
      );
      reloadAll();
    } catch (e: any) {
      Alert.alert('Save Failed', e?.message || 'Could not save Owner Razorpay configuration.');
    }
  };

  const handleVerifyGateway = async () => {
    setTesting(true);
    try {
      const payload: Record<string, string> = {};
      if (keyId.trim()) payload.keyId = keyId.trim();
      if (keySecret.trim()) payload.keySecret = keySecret.trim();

      const res = (await mutate('/super-admin/subscription-gateway/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      })) as any;
      Alert.alert('Connection Verified', res?.message || 'Owner Razorpay credentials verified.');
      reloadAll();
    } catch (e: any) {
      Alert.alert('Verification Failed', e?.message || 'Razorpay test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleToggleGateway = async () => {
    const nextEnabled = !(gateway?.enabled !== false);
    try {
      const res = (await mutate('/super-admin/subscription-gateway/toggle', {
        method: 'POST',
        body: JSON.stringify({ enabled: nextEnabled }),
      })) as any;
      Alert.alert(nextEnabled ? 'Enabled' : 'Paused', res?.message || 'Gateway status updated.');
      reloadAll();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not toggle Owner gateway.');
    }
  };

  const handleRemoveGateway = () => {
    confirmDestructive({
      title: 'Remove Owner Razorpay Keys',
      message: 'This clears the saved Owner Razorpay credentials from the database.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        await mutate('/super-admin/subscription-gateway', { method: 'DELETE' });
        setKeyId('');
        setKeySecret('');
        setWebhookSecret('');
        reloadAll();
      },
    });
  };

  const handleGrantSubscription = async () => {
    const targetId = grantCollegeId || collegesList[0]?._id || collegesList[0]?.id || '';
    if (!targetId) {
      Alert.alert('Select Institution', 'Please choose an institution to grant or update its subscription.');
      return;
    }
    try {
      await mutate('/super-admin/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          collegeId: targetId,
          plan: grantPlan,
          billingCycle: grantCycle,
        }),
      });
      Alert.alert('Subscription Granted', `${grantPlan.toUpperCase()} plan activated successfully.`);
      reloadAll();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to grant subscription.');
    }
  };

  const handleSubscriptionAction = async (subId: string, body: Record<string, unknown>) => {
    setBusySubId(subId);
    try {
      await mutate(`/super-admin/subscriptions/${subId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      reloadAll();
    } catch (e: any) {
      Alert.alert('Update Failed', e?.message || 'Could not update subscription.');
    } finally {
      setBusySubId(null);
    }
  };

  const handleUpdatePlanDraft = (idx: number, field: keyof PlanItem, val: string | boolean) => {
    setPlanDrafts((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        if (field === 'active') return { ...item, active: Boolean(val) };
        if (field === 'monthlyPrice' || field === 'quarterlyPrice' || field === 'halfYearlyPrice' || field === 'yearlyPrice' || field === 'studentLimit') {
          const parsed = Number(val);
          return { ...item, [field]: Number.isFinite(parsed) ? parsed : 0 };
        }
        return { ...item, [field]: String(val) };
      }),
    );
  };

  const handleSavePricing = async () => {
    try {
      await mutate('/super-admin/subscription-plans', {
        method: 'PUT',
        body: JSON.stringify({ plans: planDrafts }),
      });
      Alert.alert('Pricing Saved', 'Live subscription plan prices updated across Web and Android.');
      reloadAll();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to save plan pricing.');
    }
  };

  const totalCollected = Number(paySummary.totalCollected ?? summary.ownerCollectedRevenue ?? 0);
  const activeCount = Number(summary.activeSubscriptions ?? 0);

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.root}>
        <PageHeader
          title="Subscriptions & Owner Pay"
          subtitle="Owner Razorpay account & plan management"
          backgroundColor={theme.colors.surface}
          testID="back-btn"
        />

        <View style={styles.tabRow}>
          {[
            { key: 'gateway', label: 'Owner Razorpay', icon: Wallet },
            { key: 'subscriptions', label: 'Revenue & Subs', icon: CreditCard },
            { key: 'pricing', label: 'Plan Pricing', icon: Sliders },
          ].map((tab) => {
            const selected = activeTab === tab.key;
            const Icon = tab.icon;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveTab(tab.key as any)}
                style={[styles.tabBtn, selected && styles.tabBtnActive]}
                accessibilityLabel={`Switch to ${tab.label} tab`}
                accessibilityRole="button"
              >
                <Icon size={15} color={selected ? theme.colors.white : theme.colors.muted} />
                <Text style={[styles.tabTxt, selected && styles.tabTxtActive]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          <AsyncView
            loading={(gwLoading || subsLoading) && !gateway && !subsRes}
            error={gwError || subsError}
            onRetry={reloadAll}
          >
            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>OWNER COLLECTED</Text>
                <Text style={[styles.kpiValue, { color: theme.colors.success }]}>
                  ₹{totalCollected.toLocaleString('en-IN')}
                </Text>
                <Text style={styles.kpiSub}>
                  {paySummary.capturedCount ?? summary.capturedPaymentsCount ?? 0} captured payments
                </Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>ACTIVE PLANS</Text>
                <Text style={styles.kpiValue}>{activeCount}</Text>
                <Text style={styles.kpiSub}>
                  Gateway: {gateway?.configured ? (gateway.enabled ? gateway.mode?.toUpperCase() : 'PAUSED') : 'NOT SET'}
                </Text>
              </View>
            </View>

            {activeTab === 'gateway' && (
              <>
                <View
                  style={[
                    styles.statusCard,
                    {
                      borderColor: gateway?.configured
                        ? gateway.enabled
                          ? theme.colors.success
                          : theme.colors.warning
                        : theme.colors.border,
                    },
                  ]}
                >
                  <View style={styles.statusHead}>
                    {gateway?.configured && gateway.enabled ? (
                      <CheckCircle2 size={22} color={theme.colors.success} />
                    ) : (
                      <CircleAlert size={22} color={theme.colors.warning} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.statusTitle}>
                        {gateway?.configured
                          ? gateway.enabled
                            ? 'Owner Razorpay Connected'
                            : 'Owner Razorpay Paused'
                          : 'Owner Razorpay Not Configured'}
                      </Text>
                      <Text style={styles.statusSub}>
                        Every subscription payment from college admins and users deposits to this account.
                      </Text>
                    </View>
                  </View>

                  {gateway?.configured && (
                    <View style={styles.metaBox}>
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Account</Text>
                        <Text style={styles.metaVal}>{gateway.accountLabel || 'Platform Owner'}</Text>
                      </View>
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Key ID</Text>
                        <Text style={styles.metaVal} numberOfLines={1}>{gateway.keyId}</Text>
                      </View>
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Secret / Webhook</Text>
                        <Text style={styles.metaVal}>
                          {gateway.keySecretMasked} · WH: {gateway.webhookConfigured ? 'Set' : 'No'}
                        </Text>
                      </View>
                      <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>Source</Text>
                        <Text style={styles.metaVal}>
                          {gateway.source === 'superadmin_db' ? 'Saved by Super Admin' : 'Environment'}
                        </Text>
                      </View>
                    </View>
                  )}

                  {gateway?.configured && (
                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={[styles.smallBtn, { borderColor: theme.colors.brandPrimary }]}
                        onPress={handleVerifyGateway}
                        disabled={testing}
                        accessibilityLabel="Test Owner Razorpay Connection"
                        accessibilityRole="button"
                      >
                        {testing ? (
                          <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
                        ) : (
                          <>
                            <Zap size={14} color={theme.colors.brandPrimary} />
                            <Text style={[styles.smallBtnTxt, { color: theme.colors.brandPrimary }]}>Test</Text>
                          </>
                        )}
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.smallBtn,
                          { borderColor: gateway.enabled ? theme.colors.warning : theme.colors.success },
                        ]}
                        onPress={handleToggleGateway}
                        accessibilityLabel={gateway.enabled ? 'Pause Owner Razorpay' : 'Enable Owner Razorpay'}
                        accessibilityRole="button"
                      >
                        <Power size={14} color={gateway.enabled ? theme.colors.warning : theme.colors.success} />
                        <Text
                          style={[
                            styles.smallBtnTxt,
                            { color: gateway.enabled ? theme.colors.warning : theme.colors.success },
                          ]}
                        >
                          {gateway.enabled ? 'Pause' : 'Enable'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallBtn, { borderColor: theme.colors.error }]}
                        onPress={handleRemoveGateway}
                        accessibilityLabel="Remove Owner Razorpay Keys"
                        accessibilityRole="button"
                      >
                        <Trash2 size={14} color={theme.colors.error} />
                        <Text style={[styles.smallBtnTxt, { color: theme.colors.error }]}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                <SectionTitle title={gateway?.configured ? 'Update Owner Razorpay Account' : 'Connect Owner Razorpay Account'} />
                <View style={styles.formCard}>
                  <Text style={styles.label}>Account Label</Text>
                  <TextInput
                    style={styles.input}
                    value={accountLabel}
                    onChangeText={setAccountLabel}
                    placeholder="Vishva ERP Owner Account"
                    placeholderTextColor={theme.colors.muted}
                    accessibilityLabel="Owner account label"
                  />

                  <Text style={styles.label}>Owner Name</Text>
                  <TextInput
                    style={styles.input}
                    value={ownerName}
                    onChangeText={setOwnerName}
                    placeholder="Platform Owner"
                    placeholderTextColor={theme.colors.muted}
                    accessibilityLabel="Platform owner name"
                  />

                  <Text style={styles.label}>Owner Email</Text>
                  <TextInput
                    style={styles.input}
                    value={ownerEmail}
                    onChangeText={setOwnerEmail}
                    placeholder="owner@vishvaerp.com"
                    placeholderTextColor={theme.colors.muted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    accessibilityLabel="Owner contact email"
                  />

                  <Text style={styles.label}>Mode</Text>
                  <View style={styles.modeRow}>
                    {(['test', 'live'] as const).map((m) => (
                      <TouchableOpacity
                        key={m}
                        onPress={() => setMode(m)}
                        style={[styles.modeChip, mode === m && styles.modeChipActive]}
                        accessibilityLabel={`Select ${m} Razorpay mode`}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.modeChipTxt, mode === m && styles.modeChipTxtActive]}>
                          {m === 'test' ? 'Test Mode' : 'Live Production'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.label}>Razorpay Key ID *</Text>
                  <TextInput
                    style={styles.input}
                    value={keyId}
                    onChangeText={setKeyId}
                    placeholder={mode === 'live' ? 'rzp_live_...' : 'rzp_test_...'}
                    placeholderTextColor={theme.colors.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel="Owner Razorpay Key ID"
                  />

                  <Text style={styles.label}>
                    Razorpay Key Secret {gateway?.configured ? '(leave blank to keep existing)' : '*'}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={keySecret}
                    onChangeText={setKeySecret}
                    placeholder="Enter Razorpay Key Secret"
                    placeholderTextColor={theme.colors.muted}
                    secureTextEntry
                    autoCapitalize="none"
                    accessibilityLabel="Owner Razorpay Key Secret"
                  />

                  <Text style={styles.label}>Webhook Secret (optional)</Text>
                  <TextInput
                    style={styles.input}
                    value={webhookSecret}
                    onChangeText={setWebhookSecret}
                    placeholder="Enter Razorpay Webhook Secret"
                    placeholderTextColor={theme.colors.muted}
                    secureTextEntry
                    autoCapitalize="none"
                    accessibilityLabel="Owner Razorpay Webhook Secret"
                  />

                  <TouchableOpacity
                    style={[styles.primaryBtn, saving && { opacity: 0.6 }]}
                    onPress={handleSaveGateway}
                    disabled={saving}
                    accessibilityLabel="Save Owner Razorpay Credentials"
                    accessibilityRole="button"
                  >
                    {saving ? (
                      <ActivityIndicator color={theme.colors.white} size="small" />
                    ) : (
                      <>
                        <ShieldCheck size={17} color={theme.colors.white} />
                        <Text style={styles.primaryBtnTxt}>Save Owner Razorpay Account</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}

            {activeTab === 'subscriptions' && (
              <>
                <SectionTitle title="Grant / Assign Institution Plan" />
                <View style={styles.formCard}>
                  <Text style={styles.label}>Institution</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    <View style={styles.pillStrip}>
                      {collegesList.map((col, idx) => {
                        const cid = String(col._id || col.id || '');
                        const selected = (grantCollegeId || String(collegesList[0]?._id || collegesList[0]?.id || '')) === cid;
                        return (
                          <Pressable
                            key={cid || idx}
                            onPress={() => setGrantCollegeId(cid)}
                            style={[styles.pillChip, selected && styles.pillChipActive]}
                            accessibilityLabel={`Select institution ${col.name}`}
                            accessibilityRole="button"
                          >
                            <Building2 size={13} color={selected ? theme.colors.white : theme.colors.brandPrimary} />
                            <Text style={[styles.pillChipTxt, selected && styles.pillChipTxtActive]} numberOfLines={1}>
                              {col.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>

                  <Text style={styles.label}>Plan & Billing Cycle</Text>
                  <View style={styles.modeRow}>
                    {(['basic', 'pro', 'enterprise'] as const).map((p) => (
                      <TouchableOpacity
                        key={p}
                        onPress={() => setGrantPlan(p)}
                        style={[styles.modeChip, grantPlan === p && styles.modeChipActive]}
                        accessibilityLabel={`Select ${p} tier`}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.modeChipTxt, grantPlan === p && styles.modeChipTxtActive]}>
                          {p.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={[styles.modeRow, { marginTop: 8 }]}>
                    {(['monthly', 'quarterly', 'yearly'] as const).map((c) => (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setGrantCycle(c)}
                        style={[styles.modeChip, grantCycle === c && styles.modeChipActive]}
                        accessibilityLabel={`Select ${c} cycle`}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.modeChipTxt, grantCycle === c && styles.modeChipTxtActive]}>
                          {c.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <TouchableOpacity
                    style={[styles.primaryBtn, { marginTop: 14 }, saving && { opacity: 0.6 }]}
                    onPress={handleGrantSubscription}
                    disabled={saving}
                    accessibilityLabel="Grant Subscription"
                    accessibilityRole="button"
                  >
                    <Text style={styles.primaryBtnTxt}>Grant / Activate Subscription</Text>
                  </TouchableOpacity>
                </View>

                <SectionTitle title="Owner Razorpay Payments Received" />
                {payments.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyTxt}>No subscription payments captured yet.</Text>
                  </View>
                ) : (
                  payments.map((pay) => (
                    <View key={pay.id} style={styles.listCard}>
                      <View style={styles.listTop}>
                        <Text style={styles.listTitle} numberOfLines={1}>
                          {pay.collegeName ? `${pay.collegeName} (${pay.buyerName})` : `${pay.buyerName} · Individual`}
                        </Text>
                        <Text style={[styles.listAmount, { color: theme.colors.success }]}>
                          ₹{Number(pay.amount || 0).toLocaleString('en-IN')}
                        </Text>
                      </View>
                      <Text style={styles.listSub}>
                        {pay.plan.toUpperCase()} ({pay.billingCycle}) · {pay.buyerEmail || pay.buyerRole || ''}
                      </Text>
                      <View style={styles.listBottom}>
                        <Text style={styles.listCode} numberOfLines={1}>
                          {pay.razorpayPaymentId || pay.receiptNo || pay.razorpayOrderId}
                        </Text>
                        <Text
                          style={[
                            styles.badgeTxt,
                            { color: pay.status === 'captured' ? theme.colors.success : theme.colors.warning },
                          ]}
                        >
                          {pay.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                  ))
                )}

                <SectionTitle title="All Platform Subscriptions" />
                {subscriptions.map((sub) => {
                  const isAct = sub.status === 'active';
                  const subscriber = sub.collegeId?.name || sub.buyerName || sub.userId?.name || 'Subscriber';
                  return (
                    <View key={sub._id} style={styles.listCard}>
                      <View style={styles.listTop}>
                        <Text style={styles.listTitle} numberOfLines={1}>{subscriber}</Text>
                        <Text
                          style={[
                            styles.badgeTxt,
                            { color: isAct ? theme.colors.success : theme.colors.error },
                          ]}
                        >
                          {sub.status.toUpperCase()}
                        </Text>
                      </View>
                      <Text style={styles.listSub}>
                        {sub.plan.toUpperCase()} · {sub.billingCycle || 'monthly'} · ₹{Number(sub.amount || 0).toLocaleString('en-IN')}
                      </Text>
                      <Text style={styles.listCode}>
                        Ends: {sub.endDate ? new Date(sub.endDate).toLocaleDateString('en-IN') : '—'}
                      </Text>
                      <View style={[styles.actionRow, { marginTop: 10 }]}>
                        <TouchableOpacity
                          style={[styles.smallBtn, { borderColor: theme.colors.brandPrimary }]}
                          onPress={() => handleSubscriptionAction(sub._id, { extendMonths: 1 })}
                          disabled={busySubId === sub._id}
                          accessibilityLabel={`Extend subscription for ${subscriber} by 1 month`}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.smallBtnTxt, { color: theme.colors.brandPrimary }]}>+1 Month</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.smallBtn,
                            { borderColor: isAct ? theme.colors.error : theme.colors.success },
                          ]}
                          onPress={() =>
                            handleSubscriptionAction(sub._id, { status: isAct ? 'cancelled' : 'active' })
                          }
                          disabled={busySubId === sub._id}
                          accessibilityLabel={`${isAct ? 'Cancel' : 'Activate'} subscription for ${subscriber}`}
                          accessibilityRole="button"
                        >
                          <Text
                            style={[
                              styles.smallBtnTxt,
                              { color: isAct ? theme.colors.error : theme.colors.success },
                            ]}
                          >
                            {isAct ? 'Cancel' : 'Activate'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </>
            )}

            {activeTab === 'pricing' && (
              <>
                <SectionTitle title="Edit SaaS Plan Pricing" />
                {planDrafts.map((plan, idx) => (
                  <View key={plan.id} style={styles.formCard}>
                    <View style={styles.pricingHeader}>
                      <Text style={styles.pricingTitle}>{plan.name} ({plan.id.toUpperCase()})</Text>
                      <View style={styles.switchRow}>
                        <Text style={styles.metaLabel}>Active</Text>
                        <Switch
                          value={plan.active !== false}
                          onValueChange={(v) => handleUpdatePlanDraft(idx, 'active', v)}
                          accessibilityLabel={`Toggle ${plan.name} plan visibility`}
                          accessibilityRole="switch"
                        />
                      </View>
                    </View>

                    <View style={styles.priceGrid}>
                      <View style={styles.priceCell}>
                        <Text style={styles.label}>Monthly (₹)</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="numeric"
                          value={String(plan.monthlyPrice)}
                          onChangeText={(v) => handleUpdatePlanDraft(idx, 'monthlyPrice', v)}
                          accessibilityLabel={`${plan.name} monthly price`}
                        />
                      </View>
                      <View style={styles.priceCell}>
                        <Text style={styles.label}>Quarterly (₹)</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="numeric"
                          value={String(plan.quarterlyPrice)}
                          onChangeText={(v) => handleUpdatePlanDraft(idx, 'quarterlyPrice', v)}
                          accessibilityLabel={`${plan.name} quarterly price`}
                        />
                      </View>
                      <View style={styles.priceCell}>
                        <Text style={styles.label}>6 Months (₹)</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="numeric"
                          value={String(plan.halfYearlyPrice)}
                          onChangeText={(v) => handleUpdatePlanDraft(idx, 'halfYearlyPrice', v)}
                          accessibilityLabel={`${plan.name} 6 month price`}
                        />
                      </View>
                      <View style={styles.priceCell}>
                        <Text style={styles.label}>Yearly (₹)</Text>
                        <TextInput
                          style={styles.input}
                          keyboardType="numeric"
                          value={String(plan.yearlyPrice)}
                          onChangeText={(v) => handleUpdatePlanDraft(idx, 'yearlyPrice', v)}
                          accessibilityLabel={`${plan.name} yearly price`}
                        />
                      </View>
                    </View>

                    <Text style={styles.label}>Student Limit (-1 for unlimited)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={String(plan.studentLimit)}
                      onChangeText={(v) => handleUpdatePlanDraft(idx, 'studentLimit', v)}
                      accessibilityLabel={`${plan.name} student limit`}
                    />
                  </View>
                ))}

                <TouchableOpacity
                  style={[styles.primaryBtn, saving && { opacity: 0.6 }]}
                  onPress={handleSavePricing}
                  disabled={saving}
                  accessibilityLabel="Save All Plan Pricing"
                  accessibilityRole="button"
                >
                  <Text style={styles.primaryBtnTxt}>Save Plan Pricing</Text>
                </TouchableOpacity>
              </>
            )}
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: theme.screen.pad(theme.spacing.lg),
    paddingBottom: theme.spacing.sm,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tabBtnActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  tabTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.muted },
  tabTxtActive: { color: theme.colors.white },
  scroll: { paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingBottom: 100 },
  kpiRow: { flexDirection: 'row', gap: 12, marginBottom: theme.spacing.lg },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  kpiLabel: { fontSize: 10, fontWeight: '800', color: theme.colors.muted, letterSpacing: 0.5 },
  kpiValue: { fontSize: 22, fontWeight: '900', color: theme.colors.onSurface, marginTop: 4 },
  kpiSub: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  statusCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1.5,
    marginBottom: theme.spacing.lg,
  },
  statusHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  statusTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface },
  statusSub: { fontSize: 12, color: theme.colors.muted, marginTop: 2, lineHeight: 17 },
  metaBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: 6,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaLabel: { fontSize: 12, color: theme.colors.muted },
  metaVal: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface, flex: 1, textAlign: 'right', marginLeft: 12 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  smallBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  smallBtnTxt: { fontSize: 12, fontWeight: '700' },
  formCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.lg,
  },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface, marginBottom: 6 },
  input: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 11,
    fontSize: 14,
    color: theme.colors.onSurface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 12,
  },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  modeChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  modeChipActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  modeChipTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.muted },
  modeChipTxtActive: { color: theme.colors.white },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.brandPrimary,
    borderRadius: theme.radius.md,
    paddingVertical: 14,
  },
  primaryBtnTxt: { fontSize: 14, fontWeight: '800', color: theme.colors.white },
  pillStrip: { flexDirection: 'row', gap: 8 },
  pillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    maxWidth: 180,
  },
  pillChipActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  pillChipTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  pillChipTxtActive: { color: theme.colors.white },
  listCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 10,
  },
  listTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  listTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface, flex: 1 },
  listAmount: { fontSize: 15, fontWeight: '900' },
  listSub: { fontSize: 12, color: theme.colors.muted, marginTop: 3 },
  listBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  listCode: { fontSize: 11, color: theme.colors.muted, flex: 1, marginRight: 8 },
  badgeTxt: { fontSize: 11, fontWeight: '800' },
  emptyBox: {
    padding: theme.screen.pad(theme.spacing.lg),
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceSecondary,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  emptyTxt: { fontSize: 13, color: theme.colors.muted },
  pricingHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  pricingTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  priceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  priceCell: { width: '48%' },
});
