import React, { useState, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, TextInput, Modal, RefreshControl, ActivityIndicator, Share } from 'react-native';
import { useRouter } from '@/src/navigation/router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Wallet, ArrowUpRight, ArrowDownRight, Clock, CheckCircle, AlertTriangle,
  Send, Plus, X, Search, Filter, Download, Bell, Settings, TrendingUp,
  CreditCard, Users, Calendar, ChevronRight, RotateCcw,
} from 'lucide-react-native';
import { useAuth } from '../../src/providers/AuthContext';
import { useFetch, useMutate } from '../../src/hooks/useFetch';
import { subscribeRealtime } from '@/src/realtime/socket';
import { theme } from '@/src/theme';
import { StatCard, Card, SectionTitle, ProgressBar, AsyncView, BadgePill, PageHeader } from '@/src/ui';

type Receipt = {
  id: string; type: string; amount: number; currency: string;
  payment_id: string; order_id: string; status: string; created_at: string;
  plan_id?: string; student_id?: string; fee_id?: string;
};

type Fee = {
  id: string; student_id: string; type: string; amount: number;
  currency: string; due_date: string; semester: string; status: string;
};

const FEE_TYPES = ['Tuition Fee', 'Exam Fee', 'Library Fee', 'Hostel Fee', 'Lab Fee', 'Placement Fee'];

export default function PaymentsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = ['college_admin', 'super_admin', 'accountant'].includes(user?.role || '');
  const canManageGateway = user?.role === 'college_admin' || user?.role === 'super_admin';
  const [tab, setTab] = useState<'overview' | 'receipts' | 'fees' | 'refunds' | 'settings'>('overview');
  const { data: receipts, loading: receiptsLoading, error: receiptsError, refresh: refreshReceipts } = useFetch<Receipt[]>('/fees/receipts');
  const { data: fees, loading: feesLoading, error: feesError, refresh: refreshF } = useFetch<Fee[]>(isAdmin ? '/fees/all' : null);
  const { data: gateway } = useFetch<any>(canManageGateway ? '/payment-config' : null);
  const { data: payments, loading: paymentsLoading, error: paymentsError, refresh: refreshPayments } = useFetch<any[]>(isAdmin ? '/fees/payments/all' : null);
  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);
  const { data: dash } = useFetch<any>(canManageGateway ? '/dashboard/admin' : null);
  const { data: users = [] } = useFetch<any[]>(canManageGateway ? '/admin/users' : null);
  const { mutate } = useMutate();
  const [refreshing, setRefreshing] = useState(false);
  const [showCreateFee, setShowCreateFee] = useState(false);
  const [newFee, setNewFee] = useState({ student_id: '', type: 'Tuition Fee', amount: '', due_date: '', semester: '' });
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sendingReminders, setSendingReminders] = useState<Set<string>>(new Set());

  React.useEffect(() => subscribeRealtime('payments:update', () => refreshReceipts()), [refreshReceipts]);
  React.useEffect(() => subscribeRealtime('fees:update', () => refreshF()), [refreshF]);

  const stats = useMemo(() => {
    const allFees = fees || [];
    const allReceipts = receipts || [];
    const totalPaid = allReceipts.filter(r => r.status === 'paid').reduce((s, r) => s + r.amount, 0);
    const totalPending = allFees.filter(f => f.status === 'pending').reduce((s, f) => s + f.amount, 0);
    const totalCollected = allFees.filter(f => f.status === 'paid').reduce((s, f) => s + f.amount, 0);
    const totalRevenue = totalPaid + totalCollected;
    const pendingCount = allFees.filter(f => f.status === 'pending').length;
    const paidCount = allFees.filter(f => f.status === 'paid').length;
    const overdueCount = allFees.filter(f => f.status === 'pending' && f.due_date && new Date(f.due_date) < new Date()).length;
    const collectionRate = totalRevenue > 0 ? Math.round((totalPaid / totalRevenue) * 100) : 0;
    return { totalPaid, totalPending, totalCollected, totalRevenue, pendingCount, paidCount, overdueCount, collectionRate };
  }, [fees, receipts]);

  const filteredFees = useMemo(() => {
    let list = fees || [];
    if (statusFilter !== 'all') list = list.filter((f: any) => f.status === statusFilter);
    if (searchQ) {
      const q = searchQ.toLowerCase();
      list = list.filter((f: any) =>
        f.student_id?.toLowerCase().includes(q) ||
        f.type?.toLowerCase().includes(q) ||
        f.semester?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [fees, statusFilter, searchQ]);

  const onRefresh = () => {
    setRefreshing(true);
    refreshReceipts();
    refreshF();
    refreshPayments();
    setTimeout(() => setRefreshing(false), 1500);
  };

  const handleRemind = async (feeId: string) => {
    setSendingReminders(prev => new Set(prev).add(feeId));
    try {
      await mutate(`/fees/${feeId}/remind`, { method: 'POST' });
      Alert.alert('Sent', 'Payment reminder sent to student!');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally {
      setSendingReminders(prev => { const next = new Set(prev); next.delete(feeId); return next; });
    }
  };

  const handleBulkRemind = async () => {
    const pendingFees = (fees || []).filter((f: any) => f.status === 'pending');
    if (pendingFees.length === 0) { Alert.alert('No pending fees', 'All fees are paid'); return; }
    Alert.alert('Bulk Remind', `Send reminders to ${pendingFees.length} students?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send All',
        onPress: async () => {
          try {
            for (const f of pendingFees) {
              await mutate(`/fees/${f.id}/remind`, { method: 'POST' });
            }
            Alert.alert('Done', `Reminders sent to ${pendingFees.length} students`);
          } catch (e: any) { Alert.alert('Error', e.message); }
        },
      },
    ]);
  };

  const handleCreateFee = async () => {
    if (!newFee.student_id || !newFee.amount) return Alert.alert('Error', 'Fill all required fields');
    try {
      await mutate('/fees/create', {
        method: 'POST',
        body: JSON.stringify({ ...newFee, amount: Number(newFee.amount) }),
      });
      Alert.alert('Created', 'Fee record created');
      setShowCreateFee(false);
      setNewFee({ student_id: '', type: 'Tuition Fee', amount: '', due_date: '', semester: '' });
      refreshF();
    } catch (e: any) { Alert.alert('Error', e.message); }
  };

  const exportFees = async () => {
    const header = 'Student ID,Type,Amount,Status,Due Date,Semester\n';
    const rows = filteredFees.map((f: any) =>
      `${f.student_id || ''},${f.type || ''},${f.amount || 0},${f.status || ''},${f.due_date || ''},${f.semester || ''}`
    ).join('\n');
    try {
      await Share.share({ title: 'VishvaERP Fee Ledger CSV', message: header + rows });
    } catch (e: any) {
      Alert.alert('Export Failed', e?.message || 'Could not share CSV export.');
    }
  };

  // Phase 9.4 — refunds (backend P9.3). A refund targets a captured
  // fee_payment; the gateway is called with that payment's own college keys.
  const isRefundable = (p: any) => !p.refundStatus && (p.status === 'captured' || p.status === 'completed');

  const openRefund = (p: any) => {
    setRefundTarget(p);
    setRefundAmount(String(p.amount));
    setRefundReason('');
  };

  const handleRefund = async () => {
    if (!refundTarget) return;
    const paise = Number(refundAmount);
    if (!paise || paise <= 0 || paise > refundTarget.amount) {
      return Alert.alert('Error', 'Enter an amount between 1 paise and the payment amount.');
    }
    setRefunding(true);
    try {
      const result = await mutate(`/fees/${refundTarget._id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount: paise, reason: refundReason.trim() }),
      }) as any;
      Alert.alert('Refund initiated', result?.alreadyRefunded
        ? 'This payment was already refunded.'
        : `₹${(paise / 100).toLocaleString()} refund sent to the gateway (${result?.refundStatus || 'created'}).`);
      setRefundTarget(null);
      refreshPayments();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Could not initiate the refund.');
    } finally {
      setRefunding(false);
    }
  };

  const tabs = [
    { key: 'overview', label: 'Overview', Icon: Wallet },
    { key: 'receipts', label: 'Receipts', Icon: CheckCircle },
    { key: 'fees', label: 'Fee Records', Icon: CreditCard },
    { key: 'refunds', label: 'Refunds', Icon: RotateCcw },
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
      >
        {/* Header */}
        <PageHeader
          title="Payments & Fees"
          subtitle="Manage fees, receipts and payments"
          backgroundColor={theme.colors.surface}
          testID="back-btn"
          rightAction={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity onPress={exportFees} style={styles.iconBtn} accessibilityLabel="Export fees" accessibilityRole="button" hitSlop={8}>
                <Download size={16} color={theme.colors.brand} />
              </TouchableOpacity>
              {canManageGateway && (
                <TouchableOpacity onPress={() => router.push('/(college_admin)/payment-settings' as any)} style={styles.iconBtn} accessibilityLabel="Payment settings" accessibilityRole="button" hitSlop={8}>
                  <Settings size={16} color={theme.colors.brand} />
                </TouchableOpacity>
              )}
            </View>
          }
        />

        {/* Gateway Banner — visible to college/super admins who manage Razorpay keys */}
        {canManageGateway && (
        <View style={styles.gatewayBanner}>
          {gateway?.configured
            ? (gateway.status === 'active'
              ? <CheckCircle size={14} color={theme.colors.success} />
              : <AlertTriangle size={14} color={theme.colors.warning} />)
            : <AlertTriangle size={14} color={theme.colors.warning} />}
          <Text style={styles.gatewayText} numberOfLines={1}>
            {gateway?.configured
              ? (gateway.status === 'active'
                ? `Razorpay ${gateway.mode?.toUpperCase() || ''} · Connected`
                : 'Razorpay collection paused')
              : 'Razorpay not configured'}
          </Text>
          <TouchableOpacity onPress={() => router.push('/(college_admin)/payment-settings' as any)} accessibilityLabel="Settings" accessibilityRole="button">
            <Text style={styles.gatewayLink}>Settings</Text>
          </TouchableOpacity>
        </View>
        )}

        {/* Tabs */}
        <View style={styles.tabBar}>
          {tabs.map(({ key, label, Icon }) => {
            const active = tab === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                onPress={() => setTab(key as any)}
               accessibilityLabel={`label`} accessibilityRole="button">
                <Icon size={14} color={active ? theme.colors.white : theme.colors.muted} />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <AsyncView
          loading={(receiptsLoading && !receipts) || (feesLoading && !fees)}
          error={receiptsError || feesError}
          onRetry={onRefresh}
        >
        <>
        {/* Overview Tab */}
        {tab === 'overview' && (
          <View style={{ padding: theme.screen.pad(theme.spacing.lg) }}>
            <View style={styles.statsRow}>
              <StatCard label="Total Collected" value={`₹${(stats.totalPaid / 100).toLocaleString()}`} color={theme.colors.success} icon={<ArrowUpRight size={18} color={theme.colors.success} />} />
              <StatCard label="Pending" value={`₹${(stats.totalPending / 100).toLocaleString()}`} color={theme.colors.warning} icon={<Clock size={18} color={theme.colors.warning} />} />
            </View>
            <View style={styles.statsRow}>
              <StatCard label="Collection Rate" value={`${stats.collectionRate}%`} color={theme.colors.info} icon={<TrendingUp size={18} color={theme.colors.info} />} />
              <StatCard label="Overdue" value={stats.overdueCount} color={theme.colors.error} icon={<AlertTriangle size={18} color={theme.colors.error} />} />
            </View>

            <SectionTitle title="Collection Progress" />
            <Card>
              <ProgressBar value={stats.collectionRate} max={100} label="Overall Collection" showPct height={10} />
              <View style={styles.breakdown}>
                <View style={styles.breakItem}>
                  <View style={[styles.breakDot, { backgroundColor: theme.colors.success }]} />
                  <Text style={styles.breakLabel}>Collected</Text>
                  <Text style={styles.breakVal}>₹{(stats.totalPaid / 100).toLocaleString()}</Text>
                </View>
                <View style={styles.breakItem}>
                  <View style={[styles.breakDot, { backgroundColor: theme.colors.warning }]} />
                  <Text style={styles.breakLabel}>Pending</Text>
                  <Text style={styles.breakVal}>₹{(stats.totalPending / 100).toLocaleString()}</Text>
                </View>
              </View>
            </Card>

            <SectionTitle title="Quick Actions" />
            <View style={styles.actionsRow}>
              <TouchableOpacity style={styles.actionCard} onPress={() => setShowCreateFee(true)} accessibilityLabel="Create Fee" accessibilityRole="button">
                <View style={[styles.actionIcon, { backgroundColor: theme.colors.successA15 }]}>
                  <Plus size={20} color={theme.colors.success} />
                </View>
                <Text style={styles.actionTitle}>Create Fee</Text>
                <Text style={styles.actionSub}>Add new record</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionCard} onPress={handleBulkRemind} accessibilityLabel="Bulk Remind" accessibilityRole="button">
                <View style={[styles.actionIcon, { backgroundColor: theme.colors.warningA15 }]}>
                  <Bell size={20} color={theme.colors.warning} />
                </View>
                <Text style={styles.actionTitle}>Bulk Remind</Text>
                <Text style={styles.actionSub}>{stats.pendingCount} pending</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionCard} onPress={exportFees} accessibilityLabel="Export" accessibilityRole="button">
                <View style={[styles.actionIcon, { backgroundColor: theme.colors.infoA15 }]}>
                  <Download size={20} color={theme.colors.info} />
                </View>
                <Text style={styles.actionTitle}>Export</Text>
                <Text style={styles.actionSub}>CSV report</Text>
              </TouchableOpacity>
            </View>

            <SectionTitle title="Recent Transactions" />
            <AsyncView
              empty={!receiptsLoading && !receiptsError && (!receipts || receipts.length === 0)}
              emptyTitle="No transactions"
              emptySub="Payment history will appear here"
            >
            {(receipts || []).slice(0, 5).map((r) => (
              <Card key={r.id} style={{ marginBottom: 8 }}>
                <View style={styles.receiptRow}>
                  <View style={[styles.statusDot, { backgroundColor: r.status === 'paid' ? theme.colors.success : theme.colors.warning }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.receiptType} numberOfLines={1}>{r.type === 'subscription' ? 'Subscription' : 'Fee Payment'}</Text>
                    <Text style={styles.receiptDate}>{new Date(r.created_at).toLocaleDateString()}</Text>
                  </View>
                  <Text style={styles.receiptAmount}>₹{(r.amount / 100).toLocaleString()}</Text>
                </View>
              </Card>
            ))}
            </AsyncView>
          </View>
        )}

        {/* Receipts Tab */}
        {tab === 'receipts' && (
          <View style={{ padding: theme.screen.pad(theme.spacing.lg) }}>
            <AsyncView
              empty={!receiptsLoading && !receiptsError && (!receipts || receipts.length === 0)}
              emptyTitle="No receipts"
              emptySub="Payment receipts will appear here"
            >
            {(receipts || []).map((r) => {
              const isPaid = r.status === 'paid';
              return (
                <Card key={r.id} variant="elevated" style={{ marginBottom: 10 }}>
                  <View style={styles.receiptRow}>
                    <View style={[styles.statusDot, { backgroundColor: isPaid ? theme.colors.success : theme.colors.warning }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.receiptType} numberOfLines={1}>{r.type === 'subscription' ? 'Subscription' : 'Fee Payment'}</Text>
                      <Text style={styles.receiptDate}>{new Date(r.created_at).toLocaleDateString()}</Text>
                    </View>
                    <Text style={styles.receiptAmount}>₹{(r.amount / 100).toLocaleString()}</Text>
                  </View>
                  <View style={styles.receiptFooter}>
                    <View style={{ flex: 1 }}>
                      {r.payment_id ? <Text style={styles.receiptId} numberOfLines={1}>Pay: {r.payment_id.slice(0, 20)}...</Text> : null}
                      {r.order_id ? <Text style={styles.receiptId} numberOfLines={1}>Order: {r.order_id.slice(0, 22)}...</Text> : null}
                    </View>
                    <BadgePill
                      label={r.status.toUpperCase()}
                      variant={isPaid ? 'success' : 'warning'}
                      size="sm"
                      dot={isPaid}
                    />
                  </View>
                </Card>
              );
            })}
            </AsyncView>
          </View>
        )}

        {/* Fee Records Tab */}
        {tab === 'fees' && isAdmin && (
          <View style={{ padding: theme.screen.pad(theme.spacing.lg) }}>
            <View style={styles.feeActionBar}>
              <TouchableOpacity style={styles.createBtn} onPress={() => setShowCreateFee(true)} accessibilityLabel="Create Fee" accessibilityRole="button">
                <Plus size={16} color={theme.colors.white} />
                <Text style={styles.createBtnText}>Create Fee</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.bulkRemindBtn} onPress={handleBulkRemind} accessibilityLabel="Remind All (" accessibilityRole="button">
                <Send size={14} color={theme.colors.warning} />
                <Text style={styles.bulkRemindTxt}>Remind All ({stats.pendingCount})</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.searchBox}>
              <Search size={16} color={theme.colors.muted} />
              <TextInput
                value={searchQ}
                onChangeText={setSearchQ}
                placeholder="Search by student, type, semester..."
                placeholderTextColor={theme.colors.muted}
                style={styles.searchInput}
              />
            </View>

            <View style={styles.filterRow}>
              {['all', 'pending', 'paid'].map(s => (
                <TouchableOpacity
                  key={s}
                  onPress={() => setStatusFilter(s)}
                  style={[styles.filterBtn, statusFilter === s && styles.filterBtnActive]}
                 accessibilityLabel={`s.charAt(0).toUpperCase() + s.slice(1)`} accessibilityRole="button">
                  <Text style={[styles.filterBtnTxt, statusFilter === s && styles.filterBtnTxtActive]}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <AsyncView
              empty={!feesLoading && !feesError && filteredFees.length === 0}
              emptyTitle="No fee records"
              emptySub="Create fee records for students"
            >
            {filteredFees.map((f: any) => {
              const isPaid = f.status === 'paid';
              return (
                <Card key={f.id} variant="elevated" style={{ marginBottom: 10 }}>
                  <View style={styles.feeHeader}>
                    <BadgePill label={f.type} variant={isPaid ? 'success' : 'brand'} size="sm" />
                    <Text style={styles.feeAmount}>₹{(f.amount / 100).toLocaleString()}</Text>
                  </View>
                  <View style={styles.feeMeta}>
                    <Text style={styles.feeMetaText} numberOfLines={1}>Student: {f.student_id.slice(0, 12)}...</Text>
                    <Text style={styles.feeMetaText}>Due: {f.due_date || 'N/A'}</Text>
                    <Text style={styles.feeMetaText}>Sem: {f.semester || 'N/A'}</Text>
                  </View>
                  <View style={styles.feeFooter}>
                    <BadgePill
                      label={f.status.toUpperCase()}
                      variant={isPaid ? 'success' : 'warning'}
                      size="sm"
                      dot
                    />
                    {f.status === 'pending' && (
                      <TouchableOpacity
                        style={styles.remindBtn}
                        onPress={() => handleRemind(f.id)}
                        disabled={sendingReminders.has(f.id)}
                       accessibilityLabel="Remind" accessibilityRole="button">
                        {sendingReminders.has(f.id)
                          ? <ActivityIndicator size={12} color={theme.colors.warning} />
                          : <Send size={12} color={theme.colors.warning} />}
                        <Text style={styles.remindBtnText}>Remind</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </Card>
              );
            })}
            </AsyncView>
          </View>
        )}
        {/* Refunds Tab */}
        {tab === 'refunds' && isAdmin && (
          <View style={{ padding: theme.screen.pad(theme.spacing.lg) }}>
            <AsyncView
              empty={!paymentsLoading && !paymentsError && (!payments || payments.length === 0)}
              emptyTitle="No payments"
              emptySub="Captured fee payments will appear here"
            >
            {(payments || []).map((p: any) => {
              const refunded = p.refundStatus === 'processed';
              return (
                <Card key={p._id} variant="elevated" style={{ marginBottom: 10 }}>
                  <View style={styles.feeHeader}>
                    <BadgePill label={p.feeType || 'fee'} variant="brand" size="sm" />
                    <Text style={styles.feeAmount}>₹{(p.amount / 100).toLocaleString()}</Text>
                  </View>
                  <View style={styles.feeMeta}>
                    <Text style={styles.feeMetaText} numberOfLines={1}>Pay: {(p.razorpayPaymentId || '').slice(0, 20)}...</Text>
                    <Text style={styles.feeMetaText}>{p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ''}</Text>
                  </View>
                  <View style={styles.feeFooter}>
                    <BadgePill
                      label={(p.refundStatus || p.status || '').toUpperCase()}
                      variant={refunded ? 'warning' : 'success'}
                      size="sm"
                      dot
                    />
                    {isRefundable(p) && (
                      <TouchableOpacity
                        style={styles.refundBtn}
                        onPress={() => openRefund(p)}
                        accessibilityLabel={`Refund payment ${p.razorpayPaymentId || ''}`}
                        accessibilityRole="button"
                        hitSlop={8}
                      >
                        <RotateCcw size={12} color={theme.colors.warning} />
                        <Text style={styles.refundBtnText}>Refund</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </Card>
              );
            })}
            </AsyncView>
          </View>
        )}
        </>
        </AsyncView>
      </ScrollView>

      {/* Create Fee Modal */}
      <Modal visible={showCreateFee} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Fee Record</Text>
              <TouchableOpacity onPress={() => setShowCreateFee(false)} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                <X size={22} color={theme.colors.muted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>Student ID *</Text>
              <TextInput style={styles.input} value={newFee.student_id} onChangeText={(t) => setNewFee({ ...newFee, student_id: t })} placeholder="Student ID" placeholderTextColor={theme.colors.muted} />
              <Text style={styles.label}>Fee Type</Text>
              <View style={styles.typeRow}>
                {FEE_TYPES.map((t) => (
                  <TouchableOpacity key={t} style={[styles.typeBtn, newFee.type === t && styles.typeBtnActive]} onPress={() => setNewFee({ ...newFee, type: t })} accessibilityLabel={`t`} accessibilityRole="button">
                    <Text style={[styles.typeBtnText, newFee.type === t && styles.typeBtnTextActive]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Amount (paise) *</Text>
              <TextInput style={styles.input} value={newFee.amount} onChangeText={(t) => setNewFee({ ...newFee, amount: t })} keyboardType="numeric" placeholder="50000" placeholderTextColor={theme.colors.muted} />
              <Text style={styles.label}>Due Date</Text>
              <TextInput style={styles.input} value={newFee.due_date} onChangeText={(t) => setNewFee({ ...newFee, due_date: t })} placeholder="YYYY-MM-DD" placeholderTextColor={theme.colors.muted} />
              <Text style={styles.label}>Semester</Text>
              <TextInput style={styles.input} value={newFee.semester} onChangeText={(t) => setNewFee({ ...newFee, semester: t })} placeholder="e.g. 2026-S1" placeholderTextColor={theme.colors.muted} />
              <TouchableOpacity style={styles.saveBtn} onPress={handleCreateFee} accessibilityLabel="Create Fee Record" accessibilityRole="button">
                <Text style={styles.saveBtnText}>Create Fee Record</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Refund Modal */}
      <Modal visible={!!refundTarget} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Refund Payment</Text>
              <TouchableOpacity onPress={() => setRefundTarget(null)} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                <X size={22} color={theme.colors.muted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>Payment</Text>
              <Text style={styles.modalSub}>
                {refundTarget ? `${refundTarget.razorpayPaymentId || ''} · ₹${(refundTarget.amount / 100).toLocaleString()}` : ''}
              </Text>
              <Text style={styles.label}>Amount (paise) *</Text>
              <TextInput
                style={styles.input}
                value={refundAmount}
                onChangeText={setRefundAmount}
                keyboardType="numeric"
                placeholder="50000"
                placeholderTextColor={theme.colors.muted}
                accessibilityLabel="Refund amount in paise"
              />
              <Text style={styles.label}>Reason</Text>
              <TextInput
                style={styles.input}
                value={refundReason}
                onChangeText={setRefundReason}
                placeholder="e.g. duplicate payment"
                placeholderTextColor={theme.colors.muted}
                accessibilityLabel="Refund reason"
              />
              <TouchableOpacity
                style={[styles.saveBtn, refunding && { opacity: 0.6 }]}
                onPress={handleRefund}
                disabled={refunding}
                accessibilityLabel="Confirm Refund"
                accessibilityRole="button"
              >
                {refunding
                  ? <ActivityIndicator size="small" color={theme.colors.white} />
                  : <Text style={styles.saveBtnText}>Confirm Refund</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  gatewayBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.green100, marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md, paddingHorizontal: theme.screen.pad(14), paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.emerald200 },
  gatewayText: { color: theme.colors.emerald800, fontSize: 11, fontWeight: '700', flex: 1 },
  gatewayLink: { color: theme.colors.info, fontSize: 11, fontWeight: '700' },
  tabBar: { flexDirection: 'row', paddingHorizontal: theme.screen.pad(theme.spacing.lg), gap: 6, marginTop: theme.spacing.md },
  tabBtn: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 8,
    paddingHorizontal: theme.screen.pad(2),
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tabBtnActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  tabText: { color: theme.colors.muted, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  tabTextActive: { color: theme.colors.white },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  breakdown: { flexDirection: 'row', justifyContent: 'space-around', marginTop: theme.spacing.md },
  breakItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  breakDot: { width: 8, height: 8, borderRadius: 4 },
  breakLabel: { fontSize: 12, color: theme.colors.muted },
  breakVal: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  actionsRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  actionCard: { flex: 1, backgroundColor: theme.colors.surfaceSecondary, padding: theme.screen.pad(theme.spacing.md), borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  actionIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  actionTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  actionSub: { fontSize: 10, color: theme.colors.muted, marginTop: 2 },
  receiptRow: { flexDirection: 'row', alignItems: 'center' },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 10 },
  receiptType: { color: theme.colors.onSurface, fontSize: 14, fontWeight: '600' },
  receiptDate: { color: theme.colors.muted, fontSize: 11, marginTop: 2 },
  receiptAmount: { color: theme.colors.onSurface, fontSize: 16, fontWeight: '700' },
  receiptFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  receiptId: { color: theme.colors.muted, fontSize: 10 },
  receiptStatus: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  feeActionBar: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  createBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.colors.success, paddingVertical: 12, borderRadius: 10 },
  createBtnText: { color: theme.colors.white, fontSize: 13, fontWeight: '700' },
  bulkRemindBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.amber100, paddingHorizontal: theme.screen.pad(14), paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.amber200 },
  bulkRemindTxt: { color: theme.colors.amber800, fontSize: 12, fontWeight: '700' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.screen.pad(12), height: 44, marginBottom: 12 },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.onSurface },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filterBtn: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 6, borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  filterBtnActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  filterBtnTxt: { fontSize: 12, fontWeight: '600', color: theme.colors.muted },
  filterBtnTxtActive: { color: theme.colors.white },
  feeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  feeTypeBadge: { paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: 8 },
  feeTypeText: { fontSize: 11, fontWeight: '700' },
  feeAmount: { color: theme.colors.onSurface, fontSize: 16, fontWeight: '700' },
  feeMeta: { flexDirection: 'row', gap: 12, marginTop: 10, flexWrap: 'wrap' },
  feeMetaText: { color: theme.colors.muted, fontSize: 11 },
  feeFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  feeStatus: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  remindBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.amber100, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: 8 },
  remindBtnText: { color: theme.colors.amber800, fontSize: 11, fontWeight: '600' },
  refundBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.amber100, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: 8 },
  refundBtnText: { color: theme.colors.amber800, fontSize: 11, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.surfaceSecondary, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '85%', padding: theme.screen.pad(theme.spacing.xl) },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  modalTitle: { color: theme.colors.onSurface, fontSize: 18, fontWeight: '700' },
  modalSub: { color: theme.colors.muted, fontSize: 12, marginBottom: 8 },
  label: { color: theme.colors.muted, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: theme.colors.surface, borderRadius: 10, padding: theme.screen.pad(12), color: theme.colors.onSurface, fontSize: 14, borderWidth: 1, borderColor: theme.colors.border },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  typeBtn: { paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: 8, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  typeBtnActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  typeBtnText: { color: theme.colors.muted, fontSize: 11, fontWeight: '600' },
  typeBtnTextActive: { color: theme.colors.white },
  saveBtn: { backgroundColor: theme.colors.brandPrimary, paddingVertical: 14, borderRadius: 12, alignItems: 'center', marginTop: 20, marginBottom: 30 },
  saveBtnText: { color: theme.colors.white, fontSize: 15, fontWeight: '700' },
});
