import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, Alert, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, GradientButton, BadgePill, TabSelector, AsyncView, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { useAuth } from '@/src/providers/AuthContext';
import {
  ShieldCheck, FileText, Clock, CheckCircle2, AlertCircle,
  QrCode, Send, Shield, Search, XCircle,
} from 'lucide-react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';

export default function GatePassScreen() {
  const { user } = useAuth();
  const canManageGatePass = ['warden', 'college_admin', 'super_admin'].includes(user?.role || '');
  const [activeTab, setActiveTab] = useState<'passes' | 'request' | 'verify'>('passes');
  const [reason, setReason] = useState('');
  const [outTime, setOutTime] = useState('');
  const [inTime, setInTime] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; gatePass?: any } | null>(null);

  const { data, loading, error, refresh } = useFetch<{ passes: any[] }>(
    canManageGatePass ? '/gatepass/all' : '/gatepass/my-passes'
  );
  const { mutate: requestPass, loading: submitting } = useMutate('/gatepass/request');
  const { mutate: approvePass, loading: updatingPass } = useMutate('/gatepass/approve');
  const { mutate: verifyPass, loading: verifyingPass } = useMutate('/gatepass/verify');

  const passes = data?.passes || [];

  const handleDecision = async (passId: string, status: 'approved' | 'rejected') => {
    try {
      await approvePass({ passId, status });
      Alert.alert('Updated', `Gate pass ${status}.`);
      refresh();
    } catch (err: any) {
      Alert.alert('Error', err?.message || `Failed to mark pass as ${status}.`);
    }
  };

  const handleVerifyQr = async () => {
    const code = verifyCode.trim();
    if (!code) {
      return Alert.alert('Missing Token', 'Enter a gate pass QR code token (e.g. GP-XXXXXXXX).');
    }
    try {
      const res: any = await verifyPass({ qrCode: code });
      setVerifyResult({ valid: Boolean(res?.valid), gatePass: res?.gatePass });
    } catch (err: any) {
      setVerifyResult(null);
      Alert.alert('Verification Failed', err?.message || 'Gate pass not found.');
    }
  };

  const handleRequestPass = async () => {
    if (!reason.trim()) {
      return Alert.alert('Missing Reason', 'Please enter a valid reason for out-pass.');
    }
    try {
      const now = new Date();
      const outIso = outTime ? new Date(outTime).toISOString() : new Date(now.getTime() + 3600000).toISOString();
      const inIso = inTime ? new Date(inTime).toISOString() : new Date(now.getTime() + 86400000).toISOString();

      await requestPass({
        reason: reason.trim(),
        outTime: outIso,
        inTime: inIso,
      });

      Alert.alert('Out-Pass Requested', 'Your out-pass request has been submitted for warden/parent approval.');
      setReason('');
      setOutTime('');
      setInTime('');
      refresh();
      setActiveTab('passes');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to submit out-pass request.');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved': return theme.colors.success;
      case 'active': return theme.colors.info;
      case 'pending': return theme.colors.warning;
      case 'rejected': return theme.colors.error;
      default: return theme.colors.gray500;
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <PageHeader
          title="Digital Gate Pass"
          subtitle="Hostel Out-Pass & Security QR Pass"
          tone="dark"
          gradient={[theme.colors.brand, theme.colors.violet600]}
          testID="back-btn"
          rightAction={<ShieldCheck color={theme.colors.white} size={24} />}
          style={{ borderBottomLeftRadius: 20, borderBottomRightRadius: 20, overflow: 'hidden' }}
        >
          <View style={{ paddingHorizontal: theme.screen.pad(16), paddingBottom: 20 }}>
            <TabSelector
              tabs={
                canManageGatePass
                  ? [
                      { key: 'passes', label: 'All Gate Passes' },
                      { key: 'verify', label: 'Verify QR' },
                    ]
                  : [
                      { key: 'passes', label: 'My Out-Passes' },
                      { key: 'request', label: 'New Request' },
                    ]
              }
              activeTab={activeTab}
              onSelect={(tab: any) => setActiveTab(tab)}
            />
          </View>
        </PageHeader>

        <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
          {activeTab === 'passes' ? (
            <View>
              <SectionTitle title="Active & Recent Gate Passes" icon={FileText} />
              <AsyncView
                loading={loading && !data}
                error={error}
                onRetry={refresh}
                empty={!loading && !error && passes.length === 0}
                emptyTitle="No Out-Passes Found"
                emptySub="Submit a new request when leaving campus."
                emptyIcon={<Shield size={48} color={theme.colors.muted} />}
              >
                {passes.map((pass: any) => (
                  <Card key={pass._id || pass.id} style={styles.passCard}>
                    <View style={styles.passHeader}>
                      <View style={styles.passInfo}>
                        <Text style={styles.passReason}>{pass.reason}</Text>
                        {pass.studentName || pass.student_name ? (
                          <Text style={styles.passStudent}>Resident: {pass.studentName || pass.student_name}</Text>
                        ) : null}
                        <Text style={styles.passCode}>Token: {pass.qrCode}</Text>
                      </View>
                      <BadgePill
                        label={pass.status.toUpperCase()}
                        color={getStatusColor(pass.status)}
                      />
                    </View>

                    <View style={styles.passDivider} />

                    <View style={styles.timeRow}>
                      <View style={styles.timeCol}>
                        <Clock size={16} color={theme.colors.gray500} />
                        <Text style={styles.timeLabel}>Out:</Text>
                        <Text style={styles.timeVal}>
                          {new Date(pass.outTime).toLocaleDateString()} {new Date(pass.outTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                      <View style={styles.timeCol}>
                        <Clock size={16} color={theme.colors.gray500} />
                        <Text style={styles.timeLabel}>In:</Text>
                        <Text style={styles.timeVal}>
                          {new Date(pass.inTime).toLocaleDateString()} {new Date(pass.inTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                    </View>

                    {pass.status === 'approved' || pass.status === 'active' ? (
                      <View style={styles.qrContainer}>
                        <QrCode size={48} color={theme.colors.brand} />
                        <Text style={styles.qrHelpText}>Show this pass to campus security gate scanner</Text>
                      </View>
                    ) : null}

                    {pass.approvedBy ? (
                      <Text style={styles.approvedByText}>Approved by: {pass.approvedBy}</Text>
                    ) : null}

                    {canManageGatePass && pass.status === 'pending' ? (
                      <View style={styles.actionRow}>
                        <Pressable
                          onPress={() => handleDecision(pass._id || pass.id, 'approved')}
                          disabled={updatingPass}
                          style={styles.approveBtn}
                          accessibilityLabel={`Approve gate pass for ${pass.studentName || 'resident'}`}
                          accessibilityRole="button">
                          <CheckCircle2 size={14} color={theme.colors.white} />
                          <Text style={styles.approveBtnTxt}>Approve</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => handleDecision(pass._id || pass.id, 'rejected')}
                          disabled={updatingPass}
                          style={styles.rejectBtn}
                          accessibilityLabel={`Reject gate pass for ${pass.studentName || 'resident'}`}
                          accessibilityRole="button">
                          <XCircle size={14} color={theme.colors.error} />
                          <Text style={styles.rejectBtnTxt}>Reject</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </Card>
                ))}
              </AsyncView>
            </View>
          ) : activeTab === 'verify' && canManageGatePass ? (
            <Card style={styles.formCard}>
              <SectionTitle title="Security QR Pass Verification" icon={Search} />
              <Text style={styles.inputLabel}>Gate Pass Token *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Enter token e.g. GP-9A3F1B2C"
                placeholderTextColor={theme.colors.gray400}
                autoCapitalize="characters"
                value={verifyCode}
                onChangeText={setVerifyCode}
              />
              <GradientButton
                title={verifyingPass ? 'Checking...' : 'Verify Gate Pass'}
                onPress={handleVerifyQr}
                disabled={verifyingPass}
                style={{ marginTop: 14 }}
              />
              {verifyResult ? (
                <View style={[styles.verifyBanner, verifyResult.valid ? styles.verifyValid : styles.verifyInvalid]}>
                  <Text style={verifyResult.valid ? styles.verifyTitleValid : styles.verifyTitleInvalid}>
                    {verifyResult.valid ? 'VERIFIED — APPROVED FOR EXIT' : `NOT APPROVED (${String(verifyResult.gatePass?.status || 'UNKNOWN').toUpperCase()})`}
                  </Text>
                  {verifyResult.gatePass ? (
                    <Text style={styles.verifySub}>
                      {verifyResult.gatePass.studentName || 'Resident'} • {verifyResult.gatePass.reason}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </Card>
          ) : (
            <Card style={styles.formCard}>
              <SectionTitle title="Request Out-Pass" icon={Send} />

              <Text style={styles.inputLabel}>Reason for Leaving Campus *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Weekend Home Visit / Doctor Appointment"
                placeholderTextColor={theme.colors.gray400}
                value={reason}
                onChangeText={setReason}
              />

              <Text style={styles.inputLabel}>Expected Out-Time (YYYY-MM-DD HH:MM)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Leave blank for 1 hr from now"
                placeholderTextColor={theme.colors.gray400}
                value={outTime}
                onChangeText={setOutTime}
              />

              <Text style={styles.inputLabel}>Expected Return-Time (YYYY-MM-DD HH:MM)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Leave blank for tomorrow"
                placeholderTextColor={theme.colors.gray400}
                value={inTime}
                onChangeText={setInTime}
              />

              <View style={styles.infoBox}>
                <AlertCircle size={18} color={theme.colors.brand} />
                <Text style={styles.infoBoxText}>
                  Your request will be routed to your Hostel Warden and registered Parent phone for approval before gate pass generation.
                </Text>
              </View>

              <GradientButton
                title={submitting ? 'Submitting...' : 'Submit Out-Pass Request'}
                onPress={handleRequestPass}
                disabled={submitting}
              />
            </Card>
          )}
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.gray50,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: theme.screen.pad(16),
  },
  passCard: {
    marginBottom: 14,
    padding: theme.screen.pad(14),
  },
  passHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  passInfo: {
    flex: 1,
    paddingRight: theme.screen.pad(8),
  },
  passReason: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.gray900,
  },
  passStudent: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.gray700,
    marginTop: 2,
  },
  passCode: {
    fontSize: 12,
    color: theme.colors.brand,
    fontWeight: '500',
    marginTop: 2,
  },
  passDivider: {
    height: 1,
    backgroundColor: theme.colors.gray200,
    marginVertical: 10,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeLabel: {
    fontSize: 12,
    color: theme.colors.gray500,
    fontWeight: '500',
  },
  timeVal: {
    fontSize: 12,
    color: theme.colors.gray800,
    fontWeight: '600',
  },
  qrContainer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.gray100,
    alignItems: 'center',
    gap: 6,
  },
  qrHelpText: {
    fontSize: 12,
    color: theme.colors.gray500,
  },
  approvedByText: {
    fontSize: 11,
    color: theme.colors.emerald600,
    marginTop: 8,
    fontStyle: 'italic',
  },
  formCard: {
    padding: theme.screen.pad(16),
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.gray700,
    marginTop: 12,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: theme.colors.gray100,
    borderRadius: 8,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.gray900,
  },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: theme.colors.brandTertiary,
    padding: theme.screen.pad(12),
    borderRadius: 8,
    alignItems: 'center',
    gap: 10,
    marginVertical: 16,
  },
  infoBoxText: {
    flex: 1,
    fontSize: 12,
    color: theme.colors.onBrandTertiary,
    lineHeight: 16,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  approveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.success,
    paddingVertical: 9,
    borderRadius: 8,
  },
  approveBtnTxt: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  rejectBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: theme.colors.error,
    backgroundColor: theme.colors.surface,
    paddingVertical: 9,
    borderRadius: 8,
  },
  rejectBtnTxt: {
    color: theme.colors.error,
    fontSize: 12,
    fontWeight: '700',
  },
  verifyBanner: {
    marginTop: 16,
    padding: theme.screen.pad(12),
    borderRadius: 8,
    borderWidth: 1,
  },
  verifyValid: {
    backgroundColor: theme.colors.emerald50,
    borderColor: theme.colors.success,
  },
  verifyInvalid: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.error,
  },
  verifyTitleValid: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.emerald700,
  },
  verifyTitleInvalid: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.error,
  },
  verifySub: {
    fontSize: 12,
    color: theme.colors.gray700,
    marginTop: 4,
  },
});
