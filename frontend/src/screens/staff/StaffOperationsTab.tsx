import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Briefcase,
  Bell,
  Clock,
  CheckCircle2,
  QrCode,
  Search,
  Wrench,
  ShieldCheck,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { router } from '@/src/navigation/router';
import { theme } from '@/src/theme';
import { Card, AsyncView, BadgePill, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';

function KpiBox({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <View style={styles.kpiCard}>
      <Text style={[styles.kpiVal, { color }]}>{value}</Text>
      <Text style={styles.kpiLbl}>{label}</Text>
    </View>
  );
}

export default function StaffOperationsTab() {
  const { user } = useAuth();
  const role = user?.role || 'warden';
  const [refreshing, setRefreshing] = useState(false);

  // Shared inputs across role workflows
  const [lookupInput, setLookupInput] = useState('');
  const [queueFilter, setQueueFilter] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [logTitle, setLogTitle] = useState('');
  const [logType, setLogType] = useState<'trip' | 'fuel' | 'maintenance' | 'delay'>('trip');
  const [logCost, setLogCost] = useState('');

  const { data: overview, loading, error, refresh } = useFetch<any>('/dashboard/specialist');
  const { data: settlement } = useFetch<any>(role === 'accountant' ? '/fees/reports/settlement' : null);
  const { data: libIssues, refresh: refreshLib } = useFetch<any>(role === 'librarian' ? '/library/issues?limit=60' : null);
  const { data: hostelApps, refresh: refreshApps } = useFetch<any>(role === 'warden' ? '/hostel/applications' : null);
  const { data: fleetRoutes } = useFetch<any>(role === 'transport' ? '/transport' : null);
  const { data: transportLogs, refresh: refreshLogs } = useFetch<any>(role === 'transport' ? '/transport/logs' : null);

  const { mutate: runMutate, loading: mutating } = useMutate();

  const kpis = overview?.kpis || {};

  const libQueue = useMemo(() => {
    const raw = Array.isArray(libIssues?.records) ? libIssues.records : Array.isArray(libIssues) ? libIssues : [];
    const q = queueFilter.trim().toLowerCase();
    return raw.filter((r: any) => {
      const matchStatus = r.status === 'reserved' || r.status === 'overdue' || Number(r.fine || 0) > 0;
      if (!matchStatus) return false;
      if (!q) return true;
      return `${r.bookId?.title || ''} ${r.userId?.name || ''} ${r.status || ''}`.toLowerCase().includes(q);
    });
  }, [libIssues, queueFilter]);

  const appQueue = useMemo(() => {
    const raw = Array.isArray(hostelApps?.applications) ? hostelApps.applications : Array.isArray(hostelApps) ? hostelApps : [];
    const q = queueFilter.trim().toLowerCase();
    return raw.filter((a: any) => {
      const matchStatus = a.status === 'pending' || a.status === 'waitlisted';
      if (!matchStatus) return false;
      if (!q) return true;
      return `${a.studentId?.name || ''} ${a.hostelId?.name || ''} ${a.requestedRoomType || ''}`.toLowerCase().includes(q);
    });
  }, [hostelApps, queueFilter]);

  const routeList = useMemo(() => {
    return Array.isArray(fleetRoutes?.routes) ? fleetRoutes.routes : Array.isArray(fleetRoutes) ? fleetRoutes : [];
  }, [fleetRoutes]);

  const logList = useMemo(() => {
    return Array.isArray(transportLogs?.logs) ? transportLogs.logs : Array.isArray(transportLogs) ? transportLogs : [];
  }, [transportLogs]);

  const onRefresh = async () => {
    setRefreshing(true);
    refresh();
    if (role === 'librarian') refreshLib();
    if (role === 'warden') refreshApps();
    if (role === 'transport') refreshLogs();
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
  };

  const titleByRole: Record<string, string> = {
    accountant: 'Finance & Ledger Desk',
    librarian: 'Circulation & Fine Desk',
    warden: 'Campus Ops & Admissions',
    transport: 'Fleet & Pass Operations',
  };

  const handleBulkRemind = async () => {
    try {
      const res: any = await runMutate('/fees/bulk-reminder', { method: 'POST', body: JSON.stringify({ onlyOverdue: true }) });
      Alert.alert('Reminders Sent', res?.message || `Dispatched ${res?.sent || 0} reminders`);
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not send fee reminders');
    }
  };

  const handleApplyLateFees = async () => {
    try {
      const res: any = await runMutate('/fees/late-fees/apply', { method: 'POST', body: JSON.stringify({}) });
      Alert.alert('Late Fees Updated', res?.message || `Updated ${res?.updated || 0} fees`);
      refresh();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not apply late fees');
    }
  };

  const handleLibOverdueScan = async () => {
    try {
      const res: any = await runMutate('/library/scan-overdue', { method: 'POST', body: JSON.stringify({}) });
      Alert.alert('Scan Complete', res?.message || `Updated ${res?.updatedCount || 0} overdue loans`);
      refresh();
      refreshLib();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Scan failed');
    }
  };

  const handleLibRemind = async () => {
    try {
      const res: any = await runMutate('/library/remind-overdue', { method: 'POST', body: JSON.stringify({}) });
      Alert.alert('Alerts Dispatched', res?.message || `Sent ${res?.sent || 0} overdue reminders`);
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not send reminders');
    }
  };

  const handleIsbnLookup = async () => {
    if (!lookupInput.trim()) return Alert.alert('Missing Code', 'Enter an ISBN or Barcode.');
    try {
      const res: any = await runMutate(`/library/isbn/${encodeURIComponent(lookupInput.trim())}`, { method: 'GET' });
      const b = res?.book || res?.data || res;
      Alert.alert('Catalog Match', `${b.title}\nAvailable: ${b.availableCopies ?? 0}/${b.totalCopies ?? 1}\nShelf: ${b.location || 'Main Stack'}`);
    } catch (e: any) {
      Alert.alert('Not Found', e?.message || 'No matching catalog entry');
    }
  };

  const handleVerifyGateQr = async () => {
    if (!lookupInput.trim()) return Alert.alert('Missing QR', 'Enter Gate Pass QR code.');
    try {
      const res: any = await runMutate('/gatepass/verify', { method: 'POST', body: JSON.stringify({ qrCode: lookupInput.trim() }) });
      Alert.alert(res?.valid ? 'Valid Gate Pass' : 'Pass Status', `${res?.gatePass?.studentName || 'Student'}\nStatus: ${res?.gatePass?.status}`);
    } catch (e: any) {
      Alert.alert('Invalid Pass', e?.message || 'Gate pass not found');
    }
  };

  const handleVerifyBusPass = async () => {
    if (!lookupInput.trim()) return Alert.alert('Missing Pass', 'Enter Bus Pass number or QR code.');
    try {
      const res: any = await runMutate('/transport/verify-pass', { method: 'POST', body: JSON.stringify({ code: lookupInput.trim() }) });
      Alert.alert(res?.valid ? 'Active Transit Pass' : 'Invalid / Expired', `${res?.pass?.studentId?.name || res?.pass?.passNumber}\nRoute: ${res?.route?.routeName || ''}\nStatus: ${res?.pass?.status}`);
    } catch (e: any) {
      Alert.alert('Not Found', e?.message || 'Pass not found');
    }
  };

  const accentByRole: Record<string, string> = {
    accountant: '#DB2777',
    librarian: '#059669',
    warden: '#D97706',
    transport: '#0284C7',
  };
  const roleAccent = accentByRole[role] || theme.colors.brand;

  const handleFulfillHold = async (id: string) => {
    try {
      await runMutate(`/library/fulfill-reservation/${id}`, { method: 'POST', body: JSON.stringify({}) });
      Alert.alert('Fulfilled', 'Reservation issued to borrower.');
      refreshLib();
      refresh();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not fulfill reservation');
    }
  };

  const handleCollectFine = async (id: string, amount: number) => {
    try {
      await runMutate(`/library/pay-fine/${id}`, { method: 'POST', body: JSON.stringify({}) });
      Alert.alert('Fine Collected', `Recorded fine payment of ₹${amount}.`);
      refreshLib();
      refresh();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not collect fine');
    }
  };

  const handleApproveHostelApp = async (id: string) => {
    try {
      await runMutate(`/hostel/applications/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) });
      Alert.alert('Approved', 'Hostel admission application approved.');
      refreshApps();
      refresh();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not approve application');
    }
  };

  const handleAddTransportLog = async () => {
    const activeRoute = routeList.find((r: any) => String(r._id || r.id) === selectedRouteId) || routeList[0];
    const rid = activeRoute?._id || activeRoute?.id;
    if (!rid) return Alert.alert('No Route', 'Create a transport route before adding logs.');
    if (!logTitle.trim()) return Alert.alert('Missing Summary', 'Enter trip/service log title.');
    try {
      await runMutate(`/transport/${rid}/logs`, {
        method: 'POST',
        body: JSON.stringify({ type: logType, title: logTitle.trim(), cost: Number(logCost) || 0 }),
      });
      setLogTitle('');
      setLogCost('');
      refreshLogs();
      Alert.alert('Saved', `Fleet log recorded for ${activeRoute?.busNumber || activeRoute?.routeName || 'route'}.`);
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not save log');
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <PageHeader
          title={titleByRole[role] || 'Operations Desk'}
          subtitle="Live specialist workflow & reconciliation"
          backgroundColor={theme.colors.surfaceSecondary}
          rightAction={<Briefcase size={20} color={theme.colors.brand} />}
        />
        <ScrollView
          contentContainerStyle={styles.body}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          <AsyncView loading={loading && !overview} error={error} empty={false} onRetry={onRefresh}>
            {role === 'accountant' && (
              <>
                <View style={styles.kpiGrid}>
                  <KpiBox label="Collection Rate" value={`${kpis.collectionRate ?? 0}%`} color={theme.colors.success} />
                  <KpiBox label="Collected" value={`₹${Number(kpis.collected || 0).toLocaleString()}`} color={theme.colors.brand} />
                  <KpiBox label="Pending Dues" value={`₹${Number(kpis.pending || 0).toLocaleString()}`} color={theme.colors.warning} />
                  <KpiBox label="Overdue Dues" value={`₹${Number(kpis.overdue || 0).toLocaleString()}`} color={theme.colors.error} />
                </View>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Settlement Summary</Text>
                  <Text style={styles.metaText}>
                    Gross Gateway: ₹{Number((settlement?.gross ?? settlement?.grossAmount ?? settlement?.totalCollected ?? 0) / 100).toLocaleString('en-IN')} · Refunded: ₹{Number((settlement?.refunded ?? settlement?.refundedAmount ?? settlement?.totalRefunded ?? 0) / 100).toLocaleString('en-IN')} · Net Settlement: ₹{Number((settlement?.net ?? settlement?.netAmount ?? settlement?.netSettlement ?? 0) / 100).toLocaleString('en-IN')}
                  </Text>
                  <Text style={[styles.metaText, { marginTop: 4 }]}>
                    Verified Gateway Payments: {settlement?.payments ?? settlement?.transactionCount ?? 0}
                  </Text>
                  <View style={styles.btnRow}>
                    <Pressable style={styles.primaryBtn} onPress={handleBulkRemind} disabled={mutating} accessibilityLabel="Remind overdue accounts" accessibilityRole="button">
                      <Bell size={14} color={theme.colors.white} />
                      <Text style={styles.primaryBtnTxt}>Remind Overdue</Text>
                    </Pressable>
                    <Pressable style={styles.secondaryBtn} onPress={handleApplyLateFees} disabled={mutating} accessibilityLabel="Apply late fees" accessibilityRole="button">
                      <Clock size={14} color={theme.colors.brand} />
                      <Text style={styles.secondaryBtnTxt}>Apply Late Fees</Text>
                    </Pressable>
                  </View>
                </Card>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Shortcuts</Text>
                  <Pressable style={styles.linkRow} onPress={() => router.push('/analytics' as any)} accessibilityLabel="Open financial analytics" accessibilityRole="button">
                    <Text style={styles.linkTxt}>Financial Analytics ({kpis.activeStructures ?? 0} Structures)</Text>
                    <ChevronRight size={16} color={theme.colors.muted} />
                  </Pressable>
                  <Pressable style={styles.linkRow} onPress={() => router.push('/grievances' as any)} accessibilityLabel="Open fee tickets" accessibilityRole="button">
                    <Text style={styles.linkTxt}>Fee Support Tickets ({kpis.openFeeTickets ?? 0} open)</Text>
                    <ChevronRight size={16} color={theme.colors.muted} />
                  </Pressable>
                </Card>
              </>
            )}

            {role === 'librarian' && (
              <>
                <View style={styles.kpiGrid}>
                  <KpiBox label="Catalog Titles" value={kpis.totalTitles ?? 0} color={theme.colors.brand} />
                  <KpiBox label="Active Loans" value={kpis.activeLoans ?? 0} color={theme.colors.info} />
                  <KpiBox label="Overdue" value={kpis.overdueCount ?? 0} color={theme.colors.error} />
                  <KpiBox label="Fines Collected" value={`₹${kpis.fineCollected ?? 0}`} color={theme.colors.success} />
                </View>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>ISBN / Barcode Lookup &amp; Overdue Desk</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      style={styles.input}
                      value={lookupInput}
                      onChangeText={setLookupInput}
                      placeholder="Enter ISBN or Barcode..."
                      placeholderTextColor={theme.colors.muted}
                    />
                    <Pressable style={styles.primaryBtn} onPress={handleIsbnLookup} accessibilityLabel="Lookup book ISBN" accessibilityRole="button" hitSlop={8}>
                      <Search size={14} color={theme.colors.white} />
                    </Pressable>
                  </View>
                  <View style={styles.btnRow}>
                    <Pressable style={styles.primaryBtn} onPress={handleLibOverdueScan} disabled={mutating} accessibilityLabel="Scan overdue books" accessibilityRole="button">
                      <Clock size={14} color={theme.colors.white} />
                      <Text style={styles.primaryBtnTxt}>Scan Overdues</Text>
                    </Pressable>
                    <Pressable style={styles.secondaryBtn} onPress={handleLibRemind} disabled={mutating} accessibilityLabel="Send overdue reminders" accessibilityRole="button">
                      <Bell size={14} color={theme.colors.brand} />
                      <Text style={styles.secondaryBtnTxt}>Remind Borrowers</Text>
                    </Pressable>
                  </View>
                </Card>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Hold Queue &amp; Pending Fines ({libQueue.length})</Text>
                  <TextInput
                    style={[styles.input, { marginBottom: 10 }]}
                    value={queueFilter}
                    onChangeText={setQueueFilter}
                    placeholder="Filter by book, borrower, or status..."
                    placeholderTextColor={theme.colors.muted}
                  />
                  {libQueue.slice(0, 12).map((r: any) => (
                    <View key={r._id} style={styles.listRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{r.bookId?.title || 'Book'}</Text>
                        <Text style={styles.metaText}>{r.userId?.name || 'Borrower'} · {r.status} · Fine ₹{r.fine || 0}</Text>
                      </View>
                      {r.status === 'reserved' && (
                        <Pressable
                          style={[styles.chipBtn, { backgroundColor: `${roleAccent}18` }]}
                          onPress={() => handleFulfillHold(r._id)}
                          disabled={mutating}
                          accessibilityLabel="Fulfill book reservation"
                          accessibilityRole="button"
                        >
                          <Text style={[styles.chipTxt, { color: roleAccent }]}>Fulfill</Text>
                        </Pressable>
                      )}
                      {Number(r.fine || 0) > 0 && !r.finePaid && (
                        <Pressable
                          style={[styles.chipBtn, { backgroundColor: `${roleAccent}18` }]}
                          onPress={() => handleCollectFine(r._id, Number(r.fine || 0))}
                          disabled={mutating}
                          accessibilityLabel="Mark fine paid"
                          accessibilityRole="button"
                        >
                          <Text style={[styles.chipTxt, { color: roleAccent }]}>Collect ₹{r.fine}</Text>
                        </Pressable>
                      )}
                    </View>
                  ))}
                  {!libQueue.length && <Text style={styles.metaText}>No pending holds or fines match your view.</Text>}
                </Card>
              </>
            )}

            {role === 'warden' && (
              <>
                <View style={styles.kpiGrid}>
                  <KpiBox label="Beds Occupied" value={`${kpis.occupiedBeds ?? 0}/${kpis.totalBeds ?? 0}`} color={theme.colors.brand} />
                  <KpiBox label="Pending Apps" value={kpis.pendingApps ?? 0} color={theme.colors.warning} />
                  <KpiBox label="Outpasses" value={kpis.pendingOutpasses ?? 0} color={theme.colors.info} />
                  <KpiBox label="Visitors Inside" value={kpis.visitorsInside ?? 0} color={theme.colors.success} />
                </View>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Gate Pass QR Verification</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      style={styles.input}
                      value={lookupInput}
                      onChangeText={setLookupInput}
                      placeholder="Enter Gate Pass QR (GP-...)"
                      placeholderTextColor={theme.colors.muted}
                    />
                    <Pressable style={styles.primaryBtn} onPress={handleVerifyGateQr} accessibilityLabel="Verify gate pass QR" accessibilityRole="button" hitSlop={8}>
                      <QrCode size={14} color={theme.colors.white} />
                    </Pressable>
                  </View>
                  <View style={styles.btnRow}>
                    <Pressable style={styles.secondaryBtn} onPress={() => router.push('/visitor' as any)} accessibilityLabel="Open Visitor Terminal" accessibilityRole="button">
                      <ShieldCheck size={14} color={theme.colors.brand} />
                      <Text style={styles.secondaryBtnTxt}>Visitors ({kpis.visitorsInside ?? 0})</Text>
                    </Pressable>
                    <Pressable style={styles.secondaryBtn} onPress={() => router.push('/gatepass' as any)} accessibilityLabel="Open Gate Passes" accessibilityRole="button">
                      <CheckCircle2 size={14} color={theme.colors.brand} />
                      <Text style={styles.secondaryBtnTxt}>Gate Passes</Text>
                    </Pressable>
                    <Pressable style={styles.secondaryBtn} onPress={() => router.push('/grievances' as any)} accessibilityLabel="Open Hostel Grievances" accessibilityRole="button">
                      <AlertTriangle size={14} color={theme.colors.brand} />
                      <Text style={styles.secondaryBtnTxt}>Tickets ({kpis.openHostelTickets ?? 0})</Text>
                    </Pressable>
                  </View>
                </Card>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Hostel Admission Queue ({appQueue.length})</Text>
                  <TextInput
                    style={[styles.input, { marginBottom: 10 }]}
                    value={queueFilter}
                    onChangeText={setQueueFilter}
                    placeholder="Filter by applicant, block, or room type..."
                    placeholderTextColor={theme.colors.muted}
                  />
                  {appQueue.slice(0, 10).map((a: any) => (
                    <View key={a._id} style={styles.listRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{a.studentId?.name || 'Applicant'}</Text>
                        <Text style={styles.metaText}>{a.hostelId?.name || 'Block'} · {a.requestedRoomType || 'double'}</Text>
                      </View>
                      <Pressable
                        style={[styles.chipBtn, { backgroundColor: `${roleAccent}18` }]}
                        onPress={() => handleApproveHostelApp(a._id)}
                        disabled={mutating}
                        accessibilityLabel="Approve hostel application"
                        accessibilityRole="button"
                      >
                        <Text style={[styles.chipTxt, { color: roleAccent }]}>Approve</Text>
                      </Pressable>
                    </View>
                  ))}
                  {!appQueue.length && <Text style={styles.metaText}>All hostel applications reviewed.</Text>}
                </Card>
              </>
            )}

            {role === 'transport' && (
              <>
                <View style={styles.kpiGrid}>
                  <KpiBox label="Active Routes" value={kpis.activeRoutes ?? 0} color={theme.colors.brand} />
                  <KpiBox label="Commuters" value={`${kpis.totalCommuters ?? 0}/${kpis.totalCapacity ?? 0}`} color={theme.colors.success} />
                  <KpiBox label="Digital Passes" value={kpis.activePasses ?? 0} color={theme.colors.info} />
                  <KpiBox label="Live GPS Buses" value={kpis.liveFleet ?? 0} color={theme.colors.warning} />
                </View>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Digital Bus Pass QR Check</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      style={styles.input}
                      value={lookupInput}
                      onChangeText={setLookupInput}
                      placeholder="Pass # or VISHVA-BUS-PASS QR..."
                      placeholderTextColor={theme.colors.muted}
                    />
                    <Pressable style={styles.primaryBtn} onPress={handleVerifyBusPass} accessibilityLabel="Verify bus pass" accessibilityRole="button" hitSlop={8}>
                      <QrCode size={14} color={theme.colors.white} />
                    </Pressable>
                  </View>
                </Card>

                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Quick Trip / Maintenance Log</Text>
                  {routeList.length > 0 && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {routeList.map((r: any, idx: number) => {
                          const rid = String(r._id || r.id);
                          const isSelected = selectedRouteId ? selectedRouteId === rid : idx === 0;
                          return (
                            <Pressable
                              key={rid}
                              style={[styles.chipBtn, isSelected && { backgroundColor: roleAccent }]}
                              onPress={() => setSelectedRouteId(rid)}
                              accessibilityLabel={`Select route ${r.busNumber || r.routeName}`}
                              accessibilityRole="button"
                            >
                              <Text style={[styles.chipTxt, isSelected && { color: theme.colors.white }]}>
                                {r.busNumber || r.routeName}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </ScrollView>
                  )}
                  <View style={styles.btnRow}>
                    {(['trip', 'fuel', 'maintenance', 'delay'] as const).map((t) => (
                      <Pressable
                        key={t}
                        style={[styles.chipBtn, logType === t && { backgroundColor: theme.colors.brand }]}
                        onPress={() => setLogType(t)}
                        accessibilityLabel={`Select ${t} log type`}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.chipTxt, logType === t && { color: theme.colors.white }]}>{t.toUpperCase()}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={[styles.inputRow, { marginTop: 10 }]}>
                    <TextInput
                      style={[styles.input, { flex: 2 }]}
                      value={logTitle}
                      onChangeText={setLogTitle}
                      placeholder="e.g. Morning loop / Diesel refill"
                      placeholderTextColor={theme.colors.muted}
                    />
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={logCost}
                      onChangeText={setLogCost}
                      keyboardType="numeric"
                      placeholder="₹ Cost"
                      placeholderTextColor={theme.colors.muted}
                    />
                  </View>
                  <Pressable style={[styles.primaryBtn, { marginTop: 10 }]} onPress={handleAddTransportLog} disabled={mutating} accessibilityLabel="Save fleet log" accessibilityRole="button">
                    <Wrench size={14} color={theme.colors.white} />
                    <Text style={styles.primaryBtnTxt}>Record Fleet Log ({logList.length} logged)</Text>
                  </Pressable>
                </Card>
              </>
            )}
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.surface },
  body: { padding: theme.screen.pad(theme.spacing.md), paddingBottom: 100 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpiCard: {
    width: '48%',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  kpiVal: { fontSize: 18, fontWeight: '900' },
  kpiLbl: { fontSize: 11, color: theme.colors.muted, marginTop: 2, fontWeight: '600' },
  card: { marginBottom: 14, padding: theme.screen.pad(theme.spacing.md) },
  cardTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface, marginBottom: 8 },
  metaText: { fontSize: 12, color: theme.colors.muted },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.screen.pad(14),
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  primaryBtnTxt: { color: theme.colors.white, fontWeight: '700', fontSize: 12.5 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.brandTertiary,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 10,
    borderRadius: theme.radius.md,
  },
  secondaryBtnTxt: { color: theme.colors.brand, fontWeight: '700', fontSize: 12.5 },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: theme.colors.surfaceTertiary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 9,
    color: theme.colors.onSurface,
    fontSize: 13,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 8,
  },
  rowTitle: { fontSize: 13.5, fontWeight: '700', color: theme.colors.onSurface },
  chipBtn: {
    backgroundColor: theme.colors.brandTertiary,
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  chipTxt: { fontSize: 11.5, fontWeight: '700', color: theme.colors.brand },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  linkTxt: { fontSize: 13.5, fontWeight: '600', color: theme.colors.onSurface },
});
