import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, CheckCircle2, CircleAlert, CreditCard, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { getRazorpayOrderId, openRazorpayCheckout, RazorpayOrderResponse } from '@/src/razorpay';
import { theme } from '@/src/theme';
import { AsyncView, PageHeader, SectionTitle } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';

type BillingCycle = 'monthly' | 'quarterly' | 'halfyearly' | 'yearly';

type PlanItem = {
  id: string;
  name: string;
  tagline?: string;
  badge?: string;
  monthlyPrice?: number;
  quarterlyPrice?: number;
  halfYearlyPrice?: number;
  yearlyPrice?: number;
  pricing?: Record<BillingCycle, number>;
  features: string[];
  active?: boolean;
};

type OwnerGatewayInfo = {
  configured: boolean;
  enabled: boolean;
  status: string;
  mode?: string;
  accountLabel?: string;
  ownerName?: string;
};

type PlansResponse = {
  plans?: PlanItem[];
  ownerGateway?: OwnerGatewayInfo;
};

type SubscriptionPaymentRow = {
  id: string;
  plan: string;
  billingCycle: string;
  amount: number;
  status: string;
  paymentId: string;
  receiptNo?: string | null;
  ownerAccountLabel?: string;
  date?: string;
};

const BILLING_CYCLES: { id: BillingCycle; label: string; suffix: string }[] = [
  { id: 'monthly', label: '1 Month', suffix: '/ 1 Month' },
  { id: 'quarterly', label: '3 Months', suffix: '/ 3 Months' },
  { id: 'halfyearly', label: '6 Months', suffix: '/ 6 Months' },
  { id: 'yearly', label: '12 Months', suffix: '/ 12 Months' },
];

const FALLBACK_PLANS: PlanItem[] = [
  {
    id: 'basic',
    name: 'Basic',
    tagline: 'Core campus & portal operations',
    pricing: { monthly: 999, quarterly: 2699, halfyearly: 4999, yearly: 9999 },
    features: ['Up to 500 students', 'Core attendance & fees', 'Email notifications', '5 GB storage'],
  },
  {
    id: 'pro',
    name: 'Professional',
    tagline: 'Complete academic suite + AI Hub',
    badge: 'MOST POPULAR',
    pricing: { monthly: 2999, quarterly: 7999, halfyearly: 14999, yearly: 29999 },
    features: ['Up to 2,000 students', 'All ERP modules', 'AI Hub & Exam Generator', 'Priority support'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'Unlimited campus scale & SLA',
    badge: 'BEST VALUE',
    pricing: { monthly: 7999, quarterly: 21999, halfyearly: 39999, yearly: 79999 },
    features: ['Unlimited students & staff', 'All modules + white-label branding', 'API access & SLA guarantee'],
  },
];

function getPlanCyclePrice(plan: PlanItem, cycle: BillingCycle): number {
  if (plan.pricing && typeof plan.pricing[cycle] === 'number') {
    return plan.pricing[cycle];
  }
  if (cycle === 'monthly' && typeof plan.monthlyPrice === 'number') return plan.monthlyPrice;
  if (cycle === 'quarterly' && typeof plan.quarterlyPrice === 'number') return plan.quarterlyPrice;
  if (cycle === 'halfyearly' && typeof plan.halfYearlyPrice === 'number') return plan.halfYearlyPrice;
  if (cycle === 'yearly' && typeof plan.yearlyPrice === 'number') return plan.yearlyPrice;
  return plan.monthlyPrice || 999;
}

export default function Subscription() {
  const { user } = useAuth();
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const { data: plansRes, loading: plansLoading, refresh: refreshPlans } = useFetch<PlansResponse>('/subscription/plans');
  const { data: current, loading: currentLoading, error, refresh: refreshCurrent } = useFetch<any>('/subscription/current');
  const { data: paymentsRes, refresh: refreshPayments } = useFetch<{ payments?: SubscriptionPaymentRow[] }>('/subscription/payments');
  const { mutate, loading: paying } = useMutate();

  const plans = useMemo(() => {
    const remote = plansRes?.plans;
    if (Array.isArray(remote) && remote.length > 0) return remote;
    return FALLBACK_PLANS;
  }, [plansRes]);

  const ownerGateway = plansRes?.ownerGateway;
  const gatewayBlocked = ownerGateway ? (!ownerGateway.configured || ownerGateway.enabled === false) : false;
  const activeSub = current?.subscription || current;
  const isActive = Boolean(
    activeSub && (activeSub.status === 'active' || activeSub.isActive) && activeSub.plan,
  );
  const recentPayments = paymentsRes?.payments || [];
  const activeCycleMeta = BILLING_CYCLES.find((c) => c.id === billingCycle) || BILLING_CYCLES[0];

  const onRefresh = () => {
    setRefreshing(true);
    refreshPlans();
    refreshCurrent();
    refreshPayments();
    setTimeout(() => setRefreshing(false), 1200);
  };

  const handleRazorpay = async (planId: string) => {
    if (gatewayBlocked) {
      Alert.alert(
        'Checkout Unavailable',
        'Platform Owner has not configured or has paused the Subscription Razorpay account.',
      );
      return;
    }

    try {
      setSelectedPlan(planId);
      const order = (await mutate('/subscription/create-order', {
        method: 'POST',
        body: JSON.stringify({ plan: planId, billingCycle }),
      })) as RazorpayOrderResponse & {
        subscriptionId?: string;
        ownerAccount?: { label?: string; name?: string };
      };

      const planMeta = plans.find((p) => p.id === planId);
      const payment = await openRazorpayCheckout({
        order,
        name: order.ownerAccount?.label || 'Vishva ERP',
        description: `${planMeta?.name || planId} Plan (${activeCycleMeta.label})`,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        themeColor: theme.colors.brandPrimary,
      });

      await mutate('/subscription/verify', {
        method: 'POST',
        body: JSON.stringify({
          plan: planId,
          billingCycle,
          subscriptionId: order.subscriptionId,
          razorpayPaymentId: payment.razorpay_payment_id,
          razorpayOrderId: payment.razorpay_order_id || getRazorpayOrderId(order),
          razorpaySignature: payment.razorpay_signature,
        }),
      });

      Alert.alert(
        'Subscription Activated!',
        `Payment settled to ${order.ownerAccount?.label || 'Platform Owner'}. Your ${planMeta?.name || planId} plan is now active.`,
      );
      refreshCurrent();
      refreshPayments();
    } catch (e: any) {
      if (e?.message && String(e.message).toLowerCase().includes('cancel')) {
        return;
      }
      Alert.alert('Payment failed', e?.message || 'Could not complete Razorpay checkout.');
    } finally {
      setSelectedPlan(null);
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container} edges={['top']}>
        {/* Dark hero canvas replacing legacy #0f172a style literal */}
        <PageHeader
          title="Subscription"
          subtitle="Platform plans & billing"
          tone="dark"
          backgroundColor={theme.colors.surfaceInverse}
          testID="back-btn"
        />

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          <AsyncView loading={(currentLoading || plansLoading) && !current && !plansRes} error={error} onRetry={onRefresh}>
            <View style={styles.ownerBanner}>
              {gatewayBlocked ? (
                <CircleAlert size={18} color={theme.colors.warning} />
              ) : (
                <ShieldCheck size={18} color={theme.colors.success} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.ownerTitle}>
                  {gatewayBlocked
                    ? 'Subscription Checkout Paused by Super Admin'
                    : `Direct Payment to ${ownerGateway?.accountLabel || 'Platform Owner'}`}
                </Text>
                <Text style={styles.ownerSub}>
                  {gatewayBlocked
                    ? 'Super Admin needs to configure/enable Owner Razorpay before new purchases.'
                    : `Verified Razorpay settlement (${String(ownerGateway?.mode || 'test').toUpperCase()}) · Open to colleges & all users`}
                </Text>
              </View>
            </View>

            {isActive && (
              <View style={styles.activeCard}>
                <View style={styles.activeBadge}>
                  <CheckCircle2 size={15} color={theme.colors.success} />
                  <Text style={styles.activeBadgeText}>ACTIVE SUBSCRIPTION</Text>
                </View>
                <Text style={styles.activePlan}>{String(activeSub.plan).toUpperCase()} PLAN</Text>
                <Text style={styles.activeExpiry}>
                  {activeSub.billingCycle ? `${String(activeSub.billingCycle).toUpperCase()} · ` : ''}
                  Expires: {activeSub.endDate ? new Date(activeSub.endDate).toLocaleDateString('en-IN') : 'Active'}
                </Text>
              </View>
            )}

            <Text style={styles.title}>Choose Your Plan</Text>
            <Text style={styles.subtitle}>
              {user?.collegeId
                ? 'Unlock full ERP modules for your institution'
                : 'Upgrade your personal Vishva ERP access directly via Owner Razorpay'}
            </Text>

            <View style={styles.cycleRow}>
              {BILLING_CYCLES.map((c) => {
                const selected = billingCycle === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setBillingCycle(c.id)}
                    style={[styles.cycleChip, selected && styles.cycleChipActive]}
                    accessibilityLabel={`Select ${c.label} billing cycle`}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.cycleTxt, selected && styles.cycleTxtActive]}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {plans.map((p) => {
              const price = getPlanCyclePrice(p, billingCycle);
              const isCurrentPlan = isActive && String(activeSub.plan).toLowerCase() === p.id;
              const isPopular = Boolean(p.badge) || p.id === 'pro';
              const busy = paying && selectedPlan === p.id;

              return (
                <View key={p.id} style={[styles.planCard, isPopular && styles.planPopular]}>
                  {p.badge ? (
                    <View style={styles.popularBadge}>
                      <Text style={styles.popularText}>{p.badge.toUpperCase()}</Text>
                    </View>
                  ) : null}

                  <Text style={styles.planName}>{p.name}</Text>
                  {p.tagline ? <Text style={styles.planTagline}>{p.tagline}</Text> : null}

                  <View style={styles.priceRow}>
                    <Text style={styles.price}>₹{Number(price).toLocaleString('en-IN')}</Text>
                    <Text style={styles.duration}> {activeCycleMeta.suffix}</Text>
                  </View>

                  {(p.features || []).map((f, i) => (
                    <View key={i} style={styles.featRow}>
                      <Check size={15} color={theme.colors.success} />
                      <Text style={styles.featText}>{f}</Text>
                    </View>
                  ))}

                  <TouchableOpacity
                    style={[
                      styles.subBtn,
                      isPopular && styles.subBtnPrimary,
                      (busy || gatewayBlocked) && { opacity: 0.6 },
                    ]}
                    onPress={() => handleRazorpay(p.id)}
                    disabled={paying || gatewayBlocked}
                    accessibilityLabel={`${isCurrentPlan ? 'Renew' : 'Subscribe'} to ${p.name} plan with Razorpay`}
                    accessibilityRole="button"
                  >
                    {busy ? (
                      <ActivityIndicator color={theme.colors.white} size="small" />
                    ) : (
                      <>
                        <CreditCard size={17} color={theme.colors.white} />
                        <Text style={styles.subBtnText}>
                          {isCurrentPlan ? `Renew ${p.name}` : 'Pay Owner via Razorpay'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              );
            })}

            {recentPayments.length > 0 && (
              <>
                <SectionTitle title="Your Subscription Payments" />
                {recentPayments.map((pay) => (
                  <View key={pay.id} style={styles.payRowCard}>
                    <View style={styles.payTop}>
                      <Text style={styles.payTitle}>
                        {pay.plan.toUpperCase()} ({pay.billingCycle})
                      </Text>
                      <Text style={styles.payAmt}>₹{Number(pay.amount || 0).toLocaleString('en-IN')}</Text>
                    </View>
                    <Text style={styles.payMeta}>
                      Paid to: {pay.ownerAccountLabel || 'Platform Owner'} · Status: {pay.status.toUpperCase()}
                    </Text>
                    <Text style={styles.payMeta} numberOfLines={1}>
                      Ref: {pay.paymentId}
                    </Text>
                  </View>
                ))}
              </>
            )}
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surfaceInverse },
  scroll: { paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingBottom: 100 },
  ownerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.slate800,
    borderRadius: 14,
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.slate700,
  },
  ownerTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurfaceInverse },
  ownerSub: { fontSize: 11, color: theme.colors.slate400, marginTop: 2 },
  activeCard: {
    backgroundColor: theme.colors.emerald50,
    borderRadius: 16,
    padding: theme.screen.pad(18),
    marginBottom: 20,
    borderWidth: 1,
    borderColor: theme.colors.success,
  },
  activeBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  activeBadgeText: { fontSize: 11, fontWeight: '800', color: theme.colors.success, letterSpacing: 0.8 },
  activePlan: { fontSize: 21, fontWeight: '800', color: theme.colors.onSurface, marginTop: 6 },
  activeExpiry: { fontSize: 12, color: theme.colors.muted, marginTop: 3 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.onSurfaceInverse, textAlign: 'center' },
  subtitle: { fontSize: 13, color: theme.colors.slate400, textAlign: 'center', marginTop: 4, marginBottom: 14 },
  cycleRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  cycleChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: theme.colors.slate800,
    borderWidth: 1,
    borderColor: theme.colors.slate700,
  },
  cycleChipActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  cycleTxt: { fontSize: 11, fontWeight: '700', color: theme.colors.slate400 },
  cycleTxtActive: { color: theme.colors.white },
  planCard: {
    backgroundColor: theme.colors.slate800,
    borderRadius: 18,
    padding: theme.screen.pad(20),
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.slate700,
  },
  planPopular: { borderColor: theme.colors.brandPrimary, borderWidth: 2 },
  popularBadge: {
    backgroundColor: theme.colors.brandPrimary,
    alignSelf: 'flex-start',
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 10,
  },
  popularText: { fontSize: 10, fontWeight: '800', color: theme.colors.white, letterSpacing: 0.8 },
  planName: { fontSize: 20, fontWeight: '800', color: theme.colors.onSurfaceInverse },
  planTagline: { fontSize: 12, color: theme.colors.slate400, marginTop: 2 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 10, marginBottom: 14 },
  price: { fontSize: 30, fontWeight: '800', color: theme.colors.onSurfaceInverse },
  duration: { fontSize: 13, color: theme.colors.slate400 },
  featRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7 },
  featText: { fontSize: 13, color: theme.colors.slate400, flex: 1 },
  subBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.slate700,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 12,
  },
  subBtnPrimary: { backgroundColor: theme.colors.brandPrimary },
  subBtnText: { fontSize: 14, fontWeight: '700', color: theme.colors.white },
  payRowCard: {
    backgroundColor: theme.colors.slate800,
    borderRadius: 12,
    padding: theme.screen.pad(14),
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.slate700,
  },
  payTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  payTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurfaceInverse },
  payAmt: { fontSize: 14, fontWeight: '800', color: theme.colors.success },
  payMeta: { fontSize: 11, color: theme.colors.slate400, marginTop: 3 },
});
