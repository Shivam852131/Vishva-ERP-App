import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, GradientButton, BadgePill, TabSelector, AsyncView, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  ShieldCheck, FileText, Clock, CheckCircle2, AlertCircle,
  QrCode, Calendar, Send, UserCheck, Shield
} from 'lucide-react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';

export default function GatePassScreen() {
  const [activeTab, setActiveTab] = useState<'passes' | 'request'>('passes');
  const [reason, setReason] = useState('');
  const [outTime, setOutTime] = useState('');
  const [inTime, setInTime] = useState('');

  const { data, loading, error, refresh } = useFetch<{ passes: any[] }>('/gatepass/my-passes');
  const { mutate: requestPass, loading: submitting } = useMutate('/gatepass/request');

  const passes = data?.passes || [];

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
              tabs={[
                { id: 'passes', label: 'My Out-Passes' },
                { id: 'request', label: 'New Request' },
              ]}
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
                  </Card>
                ))}
              </AsyncView>
            </View>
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
});
