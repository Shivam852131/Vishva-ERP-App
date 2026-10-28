import { theme } from '@/src/theme';
import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@/src/components/Ionicons';
import { useFetch, useMutate } from '../../src/hooks/useFetch';
import { useAuth } from '../../src/providers/AuthContext';
import { getRazorpayOrderId, openRazorpayCheckout, type RazorpayOrderResponse } from '../../src/razorpay';
import { subscribeRealtime } from '@/src/realtime/socket';
import { AsyncView, PageHeader } from '@/src/ui';

const PLANS = [
  { id: 'basic', name: 'Basic', price: 999, duration: '1 Month', features: ['Up to 200 students', 'Basic analytics', 'Attendance tracking', 'Fee management', 'Notifications'] },
  { id: 'pro', name: 'Professional', price: 2999, duration: '6 Months', features: ['Up to 1000 students', 'Advanced analytics', 'AI Hub access', 'Exam generator', 'Library management', 'Priority support'] },
  { id: 'enterprise', name: 'Enterprise', price: 4999, duration: '12 Months', features: ['Unlimited students', 'All features', 'Custom integrations', 'Dedicated support', 'White-label branding', 'API access'] },
];

export default function SubscriptionScreen() {
  const { user } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const { data: subData, loading: subLoading, error: subError, refresh } = useFetch<any>('/subscription/current');
  const { mutate, loading } = useMutate<any>();

  React.useEffect(() => subscribeRealtime('subscription:update', () => refresh()), [refresh]);

  // subData is undefined until the fetch resolves; `undefined !== false` would
  // flash an "Active Subscription" banner with an Invalid Date.
  const isActive = subData?.active === true;
  const currentPlan = subData?.plan;
  const expiresAt = subData?.expires_at;

  const handleSelectPlan = (planId: string) => {
    setSelectedPlan(planId);
  };

  const handleRazorpay = async (planId: string) => {
    try {
      setSelectedPlan(planId);
      const order = await mutate('/subscription/create-order', {
        method: 'POST',
        body: JSON.stringify({ plan: planId }),
      }) as RazorpayOrderResponse;

      const plan = PLANS.find(p => p.id === planId);

      const payment = await openRazorpayCheckout({
        order,
        name: 'Vishva ERP Subscription',
        description: `${plan?.name || planId} Plan - ${plan?.duration || ''}`,
        prefill: { name: user?.name, email: user?.email, contact: user?.phone },
        themeColor: theme.colors.brandPrimary,
      });

      if (payment.openedExternal) {
        Alert.alert('Payment opened', 'Complete the payment in the Razorpay page. Your subscription will activate after confirmation.');
        refresh();
        return;
      }

      await mutate('/subscription/verify', {
        method: 'POST',
        body: JSON.stringify({
          plan: planId,
          razorpayPaymentId: payment.razorpay_payment_id,
          razorpayOrderId: getRazorpayOrderId(order),
          razorpaySignature: payment.razorpay_signature,
        }),
      });

      Alert.alert('Subscription active', `${plan?.name || planId} plan is now active!`, [{ text: 'OK', onPress: () => refresh() }]);
    } catch (error: any) {
      Alert.alert('Payment failed', error?.message || 'Please try again.');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Dark hero: the plans below sit on #0f172a, so the shared header keeps
          a dark tone. paddingTop mirrors the old hand-rolled header — there is
          no SafeAreaView here, so the bar has to clear the status bar itself. */}
      <PageHeader
        title="Subscription"
        tone="dark"
        backgroundColor={theme.colors.surfaceInverse}
        testID="back-btn"
        style={{ paddingTop: 50 }}
      />

      <AsyncView loading={subLoading && !subData} error={subError} onRetry={refresh}>
        <>
      {isActive && (
        <View style={styles.activeBanner}>
          <Ionicons name="checkmark-circle" size={24} color={theme.colors.success} />
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={styles.activeText}>Active Subscription</Text>
            <Text style={styles.activeSubtext} numberOfLines={1}>
              {currentPlan?.toUpperCase() || 'PLAN'}
              {expiresAt && !Number.isNaN(new Date(expiresAt).getTime())
                ? ` — expires ${new Date(expiresAt).toLocaleDateString()}`
                : ''}
            </Text>
          </View>
          <Ionicons name="shield-checkmark" size={28} color={theme.colors.success} />
        </View>
      )}

      <Text style={styles.sectionTitle}>Choose Your Plan</Text>
      <Text style={styles.sectionSub}>Unlock all features for your institution</Text>

      {PLANS.map((plan) => {
        const isSelected = selectedPlan === plan.id;
        const isCurrent = currentPlan === plan.id;
        return (
          <TouchableOpacity
            key={plan.id}
            style={[styles.planCard, isSelected && styles.planCardSelected, isCurrent && styles.planCardCurrent]}
            onPress={() => handleSelectPlan(plan.id)}
           accessibilityLabel="MOST POPULAR" accessibilityRole="button">
            {plan.id === 'pro' && <View style={styles.popularBadge}><Text style={styles.popularText}>MOST POPULAR</Text></View>}
            <View style={styles.planHeader}>
              <Text style={styles.planName}>{plan.name}</Text>
              <View style={styles.priceRow}>
                <Text style={styles.priceCurrency}>₹</Text>
                <Text style={styles.priceAmount}>{plan.price.toLocaleString()}</Text>
                <Text style={styles.priceDuration}>/ {plan.duration}</Text>
              </View>
            </View>
            <View style={styles.planFeatures}>
              {plan.features.map((f, i) => (
                <View key={i} style={styles.featureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
                  <Text style={styles.featureText}>{f}</Text>
                </View>
              ))}
            </View>
            {isCurrent ? (
              <View style={styles.currentBadge}>
                <Text style={styles.currentBadgeText}>Current Plan</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.subscribeBtn, loading && { opacity: 0.6 }]}
                onPress={() => handleRazorpay(plan.id)}
                disabled={loading}
               accessibilityLabel="Subscribe with Razorpay" accessibilityRole="button">
                {loading && selectedPlan === plan.id ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="card" size={18} color={theme.colors.white} />
                    <Text style={styles.subscribeText}>Subscribe with Razorpay</Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        );
      })}

      <View style={styles.infoCard}>
        <Ionicons name="information-circle" size={20} color={theme.colors.brandPrimary} />
        <Text style={styles.infoText}>
          All plans include a 7-day free trial. Payments are processed securely via Razorpay. Cancel anytime from your dashboard.
        </Text>
      </View>
        </>
      </AsyncView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surfaceInverse },
  activeBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16,185,129,0.15)', margin: 16, padding: theme.screen.pad(16), borderRadius: 16, borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  activeText: { color: theme.colors.success, fontSize: 16, fontWeight: '700' },
  activeSubtext: { color: theme.colors.slate400, fontSize: 12, marginTop: 2 },
  sectionTitle: { color: theme.colors.white, fontSize: 22, fontWeight: '700', textAlign: 'center', marginTop: 20, paddingHorizontal: theme.screen.pad(16) },
  sectionSub: { color: theme.colors.slate400, fontSize: 13, textAlign: 'center', marginTop: 4, paddingHorizontal: theme.screen.pad(16), marginBottom: 20 },
  planCard: { backgroundColor: theme.colors.slate800, marginHorizontal: 16, marginBottom: 16, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  planCardSelected: { borderColor: theme.colors.brandPrimary, backgroundColor: theme.colors.indigo950 },
  planCardCurrent: { borderColor: theme.colors.success },
  popularBadge: { backgroundColor: theme.colors.brandPrimary, paddingVertical: 4, alignItems: 'center' },
  popularText: { color: theme.colors.white, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  planHeader: { padding: theme.screen.pad(20) },
  planName: { color: theme.colors.white, fontSize: 20, fontWeight: '700' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  priceCurrency: { color: theme.colors.slate400, fontSize: 18, fontWeight: '600' },
  priceAmount: { color: theme.colors.white, fontSize: 32, fontWeight: '800', marginHorizontal: 2 },
  priceDuration: { color: theme.colors.slate400, fontSize: 14 },
  planFeatures: { paddingHorizontal: theme.screen.pad(20), paddingBottom: 16 },
  featureRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  featureText: { color: theme.colors.slate300, fontSize: 13, marginLeft: 8 },
  subscribeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.brandPrimary, marginHorizontal: 20, marginBottom: 20, paddingVertical: 14, borderRadius: 12, gap: 8 },
  subscribeText: { color: theme.colors.white, fontSize: 15, fontWeight: '700' },
  currentBadge: { backgroundColor: 'rgba(16,185,129,0.2)', marginHorizontal: 20, marginBottom: 20, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  currentBadgeText: { color: theme.colors.success, fontSize: 14, fontWeight: '700' },
  infoCard: { flexDirection: 'row', backgroundColor: 'rgba(99,102,241,0.1)', margin: 16, padding: theme.screen.pad(16), borderRadius: 12, borderWidth: 1, borderColor: 'rgba(99,102,241,0.2)' },
  infoText: { color: theme.colors.slate400, fontSize: 12, marginLeft: 10, flex: 1, lineHeight: 18 },
});
