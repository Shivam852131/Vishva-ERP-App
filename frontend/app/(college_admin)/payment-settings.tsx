import { theme } from '@/src/theme';
import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, TextInput, Switch, ActivityIndicator } from 'react-native';
import { CheckCircle2, CircleAlert, Eye, EyeOff, Info, Save, ShieldCheck, Trash2, TriangleAlert, Zap, Power } from 'lucide-react-native';
import { useAuth } from '../../src/providers/AuthContext';
import { useFetch, useMutate } from '../../src/hooks/useFetch';
import { BASE_URL } from '../../src/api';
import { useUnsavedChangesGuard } from '../../src/hooks/useUnsavedChangesGuard';
import { AsyncView, PageHeader } from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';

type PaymentConfig = {
  configured: boolean;
  configId?: string;
  mode?: string;
  keyId?: string;
  keySecretMasked?: string;
  webhookConfigured?: boolean;
  status?: string;
};

export default function PaymentSettingsScreen() {
  const { user } = useAuth();
  const { data: config, loading: configLoading, error, refresh } = useFetch<PaymentConfig>('/payment-config');
  const { mutate, loading: saving } = useMutate();

  const [keyId, setKeyId] = useState('');
  const [keySecret, setKeySecret] = useState('');
  const [mode, setMode] = useState<'test' | 'live'>('test');
  const [testing, setTesting] = useState(false);
  const [showSecret, setShowSecret] = useState(false);

  // FUNC-006: guard while credentials are being typed / mode flipped.
  useUnsavedChangesGuard(
    Boolean(keyId.trim() || keySecret.trim()) || mode !== (config?.mode || 'test'),
  );

  // Phase 9.4 — the secret is required only on first connect. When a config
  // already exists, a blank secret keeps the stored one (backend enforces
  // the same rule); the old guard required it always, which made the
  // "leave blank to keep" promise in the placeholder unfillable.
  const handleSave = async () => {
    if (!keyId.trim() || (!keySecret.trim() && !config?.configured)) {
      return Alert.alert('Error', config?.configured
        ? 'Please enter the Razorpay Key ID. Leave the secret blank to keep the current one.'
        : 'Please enter both Razorpay Key ID and Key Secret.');
    }
    if (!keyId.startsWith('rzp_')) {
      return Alert.alert('Error', 'Invalid Razorpay Key ID format. Must start with "rzp_".');
    }
    try {
      await mutate('/payment-config', {
        method: 'POST',
        body: JSON.stringify({ keyId: keyId.trim(), keySecret: keySecret.trim(), mode }),
      });
      Alert.alert('Success', 'Payment configuration saved successfully!');
      setKeySecret('');
      refresh();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save configuration.');
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const result = await mutate('/payment-config/verify', { method: 'POST' }) as any;
      Alert.alert('Connection Successful', result?.message || 'Razorpay connection verified!');
      refresh();
    } catch (e: any) {
      Alert.alert('Connection Failed', e.message || 'Could not connect to Razorpay. Check your keys.');
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    confirmDestructive({
      title: 'Remove Configuration',
      message: 'This will disconnect your Razorpay account. Students won\'t be able to pay fees until you reconfigure.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          await mutate('/payment-config', { method: 'DELETE' });
          Alert.alert('Removed', 'Payment configuration removed.');
          setKeyId('');
          refresh();
        } catch (e: any) {
          Alert.alert('Error', e.message);
        }
      },
    });
  };

  // Phase 9.4 — non-destructive pause/resume: collection stops WITHOUT
  // deleting the keys (the old choice was delete-or-nothing).
  const handleToggle = async () => {
    const enabling = config?.status !== 'active';
    try {
      await mutate('/payment-config/toggle', {
        method: 'POST',
        body: JSON.stringify({ enabled: enabling }),
      });
      Alert.alert(enabling ? 'Enabled' : 'Paused', enabling
        ? 'Students can pay fees again.'
        : 'Razorpay collection is paused. Your keys are unchanged.');
      refresh();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  return (
    <View style={styles.container}>
      {/* Dark hero: the screen body is #0f172a, so the shared header keeps a
          dark tone. paddingTop mirrors the old hand-rolled header — there is
          no SafeAreaView here, so the bar has to clear the status bar itself. */}
      <PageHeader
        title="Payment Settings"
        tone="dark"
        backgroundColor={theme.colors.surfaceInverse}
        testID="back-btn"
        style={{ paddingTop: 50 }}
      />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scroll}>
        <AsyncView
          loading={configLoading && !config}
          error={error}
          onRetry={refresh}
          loadingNode={<ActivityIndicator size="large" color={theme.colors.brandPrimary} style={{ marginTop: 40 }} />}
        >
          <>
            {config?.configured && (
              <View style={[styles.statusCard, { borderColor: config.status === 'active' ? theme.colors.success : theme.colors.warning }]}>
                <View style={styles.statusHeader}>
                  {config.status === 'active' ? <CheckCircle2 size={24} color={theme.colors.success} /> : <CircleAlert size={24} color={theme.colors.warning} />}
                  <Text style={[styles.statusText, { color: config.status === 'active' ? theme.colors.success : theme.colors.warning }]}>
                    {config.status === 'active' ? 'Connected' : 'Needs Attention'}
                  </Text>
                </View>
                <View style={styles.statusDetails}>
                  <View style={styles.statusRow}>
                    <Text style={styles.statusLabel}>Mode:</Text>
                    <View style={[styles.modeBadge, { backgroundColor: config.mode === 'live' ? theme.colors.success : theme.colors.warning }]}>
                      <Text style={styles.modeText}>{config.mode?.toUpperCase()}</Text>
                    </View>
                  </View>
                  <View style={styles.statusRow}>
                    <Text style={styles.statusLabel}>Key ID:</Text>
                    <Text style={styles.statusValue}>{config.keyId}</Text>
                  </View>
                  <View style={styles.statusRow}>
                    <Text style={styles.statusLabel}>Secret:</Text>
                    <Text style={styles.statusValue}>{config.keySecretMasked}</Text>
                  </View>
                  <View style={styles.statusRow}>
                    <Text style={styles.statusLabel}>Webhook:</Text>
                    <Text style={[styles.statusValue, { color: config.webhookConfigured ? theme.colors.success : theme.colors.warning }]}>
                      {config.webhookConfigured ? 'Configured' : 'Not Set'}
                    </Text>
                  </View>
                </View>
                <View style={styles.statusActions}>
                  <TouchableOpacity style={styles.testBtn} onPress={handleTest} disabled={testing} accessibilityLabel="Test Connection" accessibilityRole="button">
                    {testing ? (
                      <ActivityIndicator color={theme.colors.brandPrimary} size="small" />
                    ) : (
                      <>
                        <Zap size={16} color={theme.colors.brandPrimary} />
                        <Text style={styles.testBtnText}>Test Connection</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.toggleBtn} onPress={handleToggle} accessibilityLabel={config.status === 'active' ? 'Pause Collection' : 'Resume Collection'} accessibilityRole="button">
                    <Power size={16} color={config.status === 'active' ? theme.colors.warning : theme.colors.success} />
                    <Text style={[styles.toggleBtnText, { color: config.status === 'active' ? theme.colors.warning : theme.colors.success }]}>
                      {config.status === 'active' ? 'Pause' : 'Resume'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete} accessibilityLabel="Remove" accessibilityRole="button">
                    <Trash2 size={16} color={theme.colors.error} />
                    <Text style={styles.deleteBtnText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={styles.infoCard}>
              <Info size={20} color={theme.colors.brandPrimary} />
              <Text style={styles.infoText}>
                {config?.configured
                  ? 'Update your Razorpay credentials below. Keys are encrypted and stored securely.'
                  : 'Connect your Razorpay account to receive student fee payments directly into your bank account.'}
              </Text>
            </View>

            <Text style={styles.sectionTitle}>
              {config?.configured ? 'Update Configuration' : 'Connect Razorpay Account'}
            </Text>

            <Text style={styles.label}>Payment Mode</Text>
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[styles.modeBtn, mode === 'test' && styles.modeBtnActive]}
                onPress={() => setMode('test')}
               accessibilityLabel="Test Mode" accessibilityRole="button">
                <Text style={[styles.modeBtnText, mode === 'test' && styles.modeBtnTextActive]}>Test Mode</Text>
                <Text style={styles.modeDesc}>Sandbox environment</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, mode === 'live' && styles.modeBtnActiveLive]}
                onPress={() => setMode('live')}
               accessibilityLabel="Live Mode" accessibilityRole="button">
                <Text style={[styles.modeBtnText, mode === 'live' && styles.modeBtnTextActive]}>Live Mode</Text>
                <Text style={styles.modeDesc}>Real payments</Text>
              </TouchableOpacity>
            </View>

            {mode === 'live' && (
              <View style={styles.warningCard}>
                <TriangleAlert size={18} color={theme.colors.warning} />
                <Text style={styles.warningText}>
                  Live mode will process real payments. Ensure your Razorpay account is fully verified.
                </Text>
              </View>
            )}

            <Text style={styles.label}>Razorpay Key ID *</Text>
            <TextInput
              style={styles.input}
              value={keyId}
              onChangeText={setKeyId}
              placeholder="rzp_test_..."
              placeholderTextColor={theme.colors.slate600}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>Razorpay Key Secret *</Text>
            <View style={styles.secretRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={keySecret}
                onChangeText={setKeySecret}
                placeholder={config?.configured ? 'Enter new secret or leave blank' : 'Enter your key secret'}
                placeholderTextColor={theme.colors.slate600}
                secureTextEntry={!showSecret}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowSecret(!showSecret)} accessibilityLabel={showSecret ? 'Hide secret' : 'Show secret'} accessibilityRole="button" hitSlop={8}>
                {showSecret ? <EyeOff size={20} color={theme.colors.muted} /> : <Eye size={20} color={theme.colors.muted} />}
              </TouchableOpacity>
            </View>

            <View style={styles.securityNote}>
              <ShieldCheck size={16} color={theme.colors.success} />
              <Text style={styles.securityText}>
                Your Key Secret is encrypted with AES-256-GCM before storage. It is never sent to the frontend or any external service.
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
              onPress={handleSave}
              disabled={saving}
             accessibilityLabel={`(config?.configured) ? 'Update Configuration' : 'Save & Connect'`} accessibilityRole="button">
              {saving ? (
                <ActivityIndicator color={theme.colors.white} size="small" />
              ) : (
                <>
                  <Save size={18} color={theme.colors.white} />
                  <Text style={styles.saveBtnText}>
                    {config?.configured ? 'Update Configuration' : 'Save & Connect'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <View style={styles.helpCard}>
              <Text style={styles.helpTitle}>How to get your Razorpay keys?</Text>
              <Text style={styles.helpStep}>1. Log in to Razorpay Dashboard</Text>
              <Text style={styles.helpStep}>2. Go to Settings {'>'} API Keys</Text>
              <Text style={styles.helpStep}>3. Generate or copy your Key ID and Key Secret</Text>
              <Text style={styles.helpStep}>4. Paste them above and save</Text>
              <Text style={styles.helpStep}>5. Point your dashboard webhook URL to:</Text>
              <Text style={styles.webhookUrl}>{BASE_URL ? `${BASE_URL}/api/webhooks/razorpay` : '/api/webhooks/razorpay'}</Text>
              <Text style={styles.helpNote}>
                Note: The Key Secret is shown only once when generated. If lost, you'll need to regenerate it.
              </Text>
            </View>
          </>
        </AsyncView>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surfaceInverse },
  scroll: { padding: theme.screen.pad(16), paddingBottom: 40 },
  statusCard: { backgroundColor: theme.colors.slate800, borderRadius: 16, padding: theme.screen.pad(16), borderWidth: 1, marginBottom: 16 },
  statusHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  statusText: { fontSize: 16, fontWeight: '700' },
  statusDetails: { gap: 8 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusLabel: { color: theme.colors.slate400, fontSize: 13 },
  statusValue: { color: theme.colors.slate200, fontSize: 13, fontWeight: '600', flex: 1, textAlign: 'right' },
  modeBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 2, borderRadius: 6 },
  modeText: { color: theme.colors.white, fontSize: 11, fontWeight: '800' },
  statusActions: { flexDirection: 'row', gap: 10, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  testBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: 'rgba(99,102,241,0.15)', paddingVertical: 10, borderRadius: 10 },
  testBtnText: { color: theme.colors.brandPrimary, fontSize: 13, fontWeight: '700' },
  toggleBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.06)', paddingVertical: 10, paddingHorizontal: theme.screen.pad(12), borderRadius: 10 },
  toggleBtnText: { fontSize: 13, fontWeight: '700' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: 'rgba(239,68,68,0.15)', paddingVertical: 10, paddingHorizontal: theme.screen.pad(16), borderRadius: 10 },
  deleteBtnText: { color: theme.colors.error, fontSize: 13, fontWeight: '700' },
  infoCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: 'rgba(99,102,241,0.1)', padding: theme.screen.pad(14), borderRadius: 12, borderWidth: 1, borderColor: 'rgba(99,102,241,0.2)', marginBottom: 20 },
  infoText: { color: theme.colors.slate400, fontSize: 12, flex: 1, lineHeight: 18 },
  sectionTitle: { color: theme.colors.white, fontSize: 18, fontWeight: '700', marginBottom: 16 },
  label: { color: theme.colors.slate400, fontSize: 12, fontWeight: '600', marginBottom: 8, marginTop: 12 },
  input: { backgroundColor: theme.colors.slate800, borderRadius: 12, padding: theme.screen.pad(14), color: theme.colors.slate200, fontSize: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  secretRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyeBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: theme.colors.slate800, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  modeRow: { flexDirection: 'row', gap: 10 },
  modeBtn: { flex: 1, backgroundColor: theme.colors.slate800, borderRadius: 12, padding: theme.screen.pad(14), borderWidth: 2, borderColor: 'transparent' },
  modeBtnActive: { borderColor: theme.colors.warning, backgroundColor: 'rgba(245,158,11,0.1)' },
  modeBtnActiveLive: { borderColor: theme.colors.success, backgroundColor: 'rgba(16,185,129,0.1)' },
  modeBtnText: { color: theme.colors.slate400, fontSize: 14, fontWeight: '700' },
  modeBtnTextActive: { color: theme.colors.white },
  modeDesc: { color: theme.colors.muted, fontSize: 11, marginTop: 2 },
  warningCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: 'rgba(245,158,11,0.1)', padding: theme.screen.pad(12), borderRadius: 10, borderWidth: 1, borderColor: 'rgba(245,158,11,0.2)', marginTop: 12 },
  warningText: { color: theme.colors.warning, fontSize: 12, flex: 1, lineHeight: 17 },
  securityNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: 'rgba(16,185,129,0.1)', padding: theme.screen.pad(12), borderRadius: 10, marginTop: 16 },
  securityText: { color: theme.colors.success, fontSize: 11, flex: 1, lineHeight: 16, fontWeight: '600' },
  saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: theme.colors.brandPrimary, marginTop: 20, paddingVertical: 16, borderRadius: 12 },
  saveBtnText: { color: theme.colors.white, fontSize: 16, fontWeight: '700' },
  helpCard: { backgroundColor: theme.colors.slate800, borderRadius: 12, padding: theme.screen.pad(16), marginTop: 20 },
  helpTitle: { color: theme.colors.white, fontSize: 14, fontWeight: '700', marginBottom: 10 },
  helpStep: { color: theme.colors.slate400, fontSize: 12, marginBottom: 4, lineHeight: 18 },
  webhookUrl: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '700', marginTop: 4, marginBottom: 6 },
  helpNote: { color: theme.colors.muted, fontSize: 11, marginTop: 8, fontStyle: 'italic' },
});
