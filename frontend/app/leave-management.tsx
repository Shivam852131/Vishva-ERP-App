import React, { useState, useCallback, useMemo } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Pressable, TextInput,
  ActivityIndicator, RefreshControl, Modal, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Plus, Calendar, Clock, CheckCircle2, XCircle, AlertTriangle,
  FileText, Send, Search, ChevronDown, ChevronRight,
  Stethoscope, User, GraduationCap, Heart, Briefcase,
  MessageSquare, X, Ban,
} from 'lucide-react-native';
import { theme } from '@/src/theme';
import { AsyncView, PageHeader } from '@/src/ui';
import { useAuth } from '@/src/providers/AuthContext';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import Animated, { FadeInUp, SlideInRight, FadeIn } from 'react-native-reanimated';
import { confirmDestructive } from '@/src/utils/confirm';
import { LEAVE_TYPES, QUICK_REASONS, DATE_REGEX } from '@/src/screens/leave-management/constants';
import { extractLeaveType, cleanReason, formatLeaveDate, getTimeAgo, validateDate, isDateBefore, getStatusColor, getStatusIcon } from '@/src/screens/leave-management/helpers';
import sharedStyles from '@/src/screens/leave-management/sharedStyles';
import CreateModal from '@/src/screens/leave-management/CreateModal';
import DetailModal from '@/src/screens/leave-management/DetailModal';

type LeaveRequest = {
  id: string;
  student_name: string;
  student_email: string;
  date: string;
  reason: string;
  course_id: string | null;
  course_name: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  updated_at: string;
  comment?: string;
};

export default function LeaveManagement() {
  const { user } = useAuth();

  const { data: requests, loading, error, refresh: refetchRequests } = useFetch<LeaveRequest[]>('/attendance/leave-requests');
  const { data: courses } = useFetch<any[]>('/courses');
  const { mutate: submitLeave, loading: submitting } = useMutate('/attendance/leave-request');
  const { mutate: actOnRequest, loading: processingAction } = useMutate();

  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<LeaveRequest | null>(null);

  const [leaveStartDate, setLeaveStartDate] = useState('');
  const [leaveEndDate, setLeaveEndDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveType, setLeaveType] = useState('sick');
  const [selectedCourse, setSelectedCourse] = useState('');
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [showQuickReasons, setShowQuickReasons] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [formErrors, setFormErrors] = useState<{ date?: string; endDate?: string; reason?: string }>({});

  const isFaculty = user?.role === 'faculty' || user?.role === 'college_admin';

  const filteredRequests = useMemo(() => {
    if (!requests) return [];
    return requests
      .filter(r => filter === 'all' || r.status === filter)
      .filter(r => {
        if (!search) return true;
        const q = search.toLowerCase();
        return (
          r.student_name.toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q) ||
          (r.course_name && r.course_name.toLowerCase().includes(q))
        );
      });
  }, [requests, filter, search]);

  const stats = useMemo(() => {
    if (!requests) return { total: 0, pending: 0, approved: 0, rejected: 0 };
    return {
      total: requests.length,
      pending: requests.filter(r => r.status === 'pending').length,
      approved: requests.filter(r => r.status === 'approved').length,
      rejected: requests.filter(r => r.status === 'rejected').length,
    };
  }, [requests]);

  const leaveBalance = useMemo(() => {
    if (!requests) return { sick: 5, personal: 3, medical: 4, family: 2, academic: 3, official: 2 };
    const approved = requests.filter(r => r.status === 'approved');
    const limits: Record<string, number> = { sick: 5, personal: 3, medical: 4, family: 2, academic: 3, official: 2 };
    const result: Record<string, number> = {};
    for (const [key, limit] of Object.entries(limits)) {
      const type = LEAVE_TYPES.find(t => t.key === key);
      const used = approved.filter(r => type && r.reason.includes(`[${type.label}]`)).length;
      result[key] = Math.max(0, limit - used);
    }
    return result;
  }, [requests]);

  const validateForm = useCallback((): boolean => {
    const errors: typeof formErrors = {};
    if (!leaveStartDate) {
      errors.date = 'Start date is required';
    } else if (!validateDate(leaveStartDate)) {
      errors.date = 'Use YYYY-MM-DD format';
    }
    if (leaveEndDate) {
      if (!validateDate(leaveEndDate)) {
        errors.endDate = 'Use YYYY-MM-DD format';
      } else if (leaveStartDate && validateDate(leaveStartDate) && !isDateBefore(leaveStartDate, leaveEndDate)) {
        errors.endDate = 'End date must be after start date';
      }
    }
    if (!leaveReason.trim()) {
      errors.reason = 'Reason is required';
    } else if (leaveReason.trim().length < 10) {
      errors.reason = 'Reason must be at least 10 characters';
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }, [leaveStartDate, leaveEndDate, leaveReason]);

  const resetForm = useCallback(() => {
    setLeaveStartDate('');
    setLeaveEndDate('');
    setLeaveReason('');
    setLeaveType('sick');
    setSelectedCourse('');
    setShowQuickReasons(false);
    setShowTypePicker(false);
    setFormErrors({});
  }, []);

  const handleCloseCreateModal = useCallback(() => {
    setShowCreateModal(false);
    resetForm();
  }, [resetForm]);

  const handleSubmitLeave = useCallback(async () => {
    if (!validateForm()) return;
    const typeLabel = LEAVE_TYPES.find(t => t.key === leaveType)?.label || 'Leave';
    const dateStr = leaveEndDate ? `${leaveStartDate} to ${leaveEndDate}` : leaveStartDate;
    const reasonStr = `[${typeLabel}] ${leaveReason.trim()}`;

    Alert.alert(
      'Confirm Submission',
      `Submit ${typeLabel} request for ${formatLeaveDate(dateStr)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit',
          onPress: async () => {
            try {
              await submitLeave({
                date: dateStr,
                reason: reasonStr,
                course_id: selectedCourse || undefined,
              });
              Alert.alert('Success', 'Leave request submitted successfully');
              setShowCreateModal(false);
              resetForm();
              refetchRequests();
            } catch (e: any) {
              Alert.alert('Error', e?.message || 'Failed to submit leave request');
            }
          },
        },
      ],
    );
  }, [validateForm, leaveType, leaveStartDate, leaveEndDate, leaveReason, selectedCourse, submitLeave, resetForm, refetchRequests]);

  const handleAction = useCallback(async (requestId: string, action: 'approved' | 'rejected') => {
    const label = action === 'approved' ? 'Approve' : 'Reject';
    Alert.alert(
      `${label} Request`,
      `Are you sure you want to ${label.toLowerCase()} this leave request?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: label,
          style: action === 'rejected' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await actOnRequest(`/attendance/leave-request/${requestId}/action`, {
                method: 'POST',
                body: JSON.stringify({ action, comment: commentText || undefined }),
              });
              setCommentText('');
              setShowDetailModal(false);
              setSelectedRequest(null);
              refetchRequests();
            } catch (e: any) {
              Alert.alert('Error', e?.message || `Failed to ${action} request`);
            }
          },
        },
      ],
    );
  }, [actOnRequest, commentText, refetchRequests]);

  const handleWithdraw = useCallback(async (requestId: string) => {
    confirmDestructive({
      title: 'Withdraw Request',
      message: 'Are you sure you want to withdraw this leave request?',
      confirmLabel: 'Withdraw',
      onConfirm: async () => {
        try {
          await actOnRequest(`/attendance/leave-request/${requestId}/action`, {
            method: 'POST',
            body: JSON.stringify({ action: 'rejected', comment: 'Withdrawn by student' }),
          });
          setShowDetailModal(false);
          setSelectedRequest(null);
          refetchRequests();
        } catch (e: any) {
          Alert.alert('Error', e?.message || 'Failed to withdraw request');
        }
      },
    });
  }, [actOnRequest, refetchRequests]);

  const handleCardPress = useCallback((request: LeaveRequest) => {
    setSelectedRequest(request);
    setCommentText('');
    setShowDetailModal(true);
  }, []);

  const handleCloseDetailModal = useCallback(() => {
    setShowDetailModal(false);
    setSelectedRequest(null);
    setCommentText('');
  }, []);

  // ── Loading or failed load ──
  // One AsyncView covers both full-screen states: the three-card skeleton
  // while the requests fetch runs (passed through verbatim as loadingNode),
  // and the fetch error with AsyncView's Retry — the screen previously
  // swallowed the message behind a bespoke error panel.
  if (loading || (error && (!requests || requests.length === 0))) {
    return (
      <SafeAreaView style={styles.container}>
        <PageHeader
          title="Leave Management"
          subtitle={loading ? 'Loading...' : undefined}
          backgroundColor={theme.colors.bg}
          style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.border }}
        />
        <AsyncView
          loading={loading}
          error={loading ? null : error}
          onRetry={refetchRequests}
          loadingNode={
            <View style={styles.skeletonContainer}>
              {[1, 2, 3].map(i => (
                <View key={i} style={styles.skeletonCard}>
                  <View style={styles.skeletonTop}>
                    <View style={styles.skeletonDot} />
                    <View style={styles.skeletonLines}>
                      <View style={[styles.skeletonLine, { width: '60%' }]} />
                      <View style={[styles.skeletonLine, { width: '40%', height: 8 }]} />
                    </View>
                  </View>
                  <View style={[styles.skeletonLine, { width: '80%', marginTop: 12 }]} />
                  <View style={[styles.skeletonLine, { width: '50%', marginTop: 6, height: 8 }]} />
                </View>
              ))}
            </View>
          }
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <PageHeader
        title="Leave Management"
        subtitle={`${stats.total} requests · ${stats.pending} pending`}
        backgroundColor={theme.colors.bg}
        style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.border }}
        rightAction={
          !isFaculty ? (
            <Pressable onPress={() => setShowCreateModal(true)} style={styles.addBtn} accessibilityLabel="Request leave" accessibilityRole="button" hitSlop={8}>
              <Plus size={20} color={theme.colors.white} />
            </Pressable>
          ) : null
        }
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.balanceScroll} contentContainerStyle={styles.balanceContent}>
        {LEAVE_TYPES.map(t => (
          <View key={t.key} style={[styles.balanceCard, { borderColor: t.color + '30' }]}>
            <View style={[styles.balanceIconWrap, { backgroundColor: t.bgColor }]}>
              {t.icon}
            </View>
            <Text style={styles.balanceCount}>{leaveBalance[t.key] ?? 0}</Text>
            <Text style={styles.balanceLabel} numberOfLines={1} ellipsizeMode="tail">
              {t.shortLabel || t.label.replace(' Leave', '')}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.statsRow}>
        {[
          { label: 'Pending', value: stats.pending, color: theme.colors.warning, icon: <Clock size={14} color={theme.colors.warning} /> },
          { label: 'Approved', value: stats.approved, color: theme.colors.success, icon: <CheckCircle2 size={14} color={theme.colors.success} /> },
          { label: 'Rejected', value: stats.rejected, color: theme.colors.error, icon: <XCircle size={14} color={theme.colors.error} /> },
        ].map(s => (
          <View key={s.label} style={styles.statCard}>
            <View style={styles.statRow}>
              {s.icon}
              <Text style={[styles.statVal, { color: s.color }]}>{s.value}</Text>
            </View>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.controls}>
        <View style={styles.searchBar}>
          <Search size={16} color={theme.colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, reason, course..."
            placeholderTextColor={theme.colors.muted}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search" accessibilityRole="button" hitSlop={8}>
              <X size={14} color={theme.colors.muted} />
            </Pressable>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar} contentContainerStyle={styles.filterBarContent}>
          {(['all', 'pending', 'approved', 'rejected'] as const).map(f => (
            <Pressable
              key={f}
              style={[styles.filterChip, filter === f && {
                backgroundColor: f === 'all' ? theme.colors.brandPrimary : getStatusColor(f),
              }]}
              onPress={() => setFilter(f)}
             accessibilityLabel={`f.charAt(0).toUpperCase() + f.slice(1)`} accessibilityRole="button">
              <Text style={[styles.filterText, filter === f && { color: theme.colors.white }]}>
                {f.charAt(0).toUpperCase() + f.slice(1)} ({f === 'all' ? stats.total : stats[f] || 0})
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.listContainer}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refetchRequests} tintColor={theme.colors.brandPrimary} />}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {/* AsyncView renders the same EmptyState the list used to build
            inline — title/sub/icon are passed through unchanged, and the
            refresh control above keeps working while it shows. */}
        <AsyncView
          empty={!loading && !error && filteredRequests.length === 0}
          emptyTitle="No leave requests"
          emptySub={search ? 'Try a different search' : filter !== 'all' ? `No ${filter} requests` : 'Submit your first leave request'}
          emptyIcon={<FileText size={48} color={theme.colors.muted} />}
        >
          {filteredRequests.map((request, index) => {
            const typeInfo = extractLeaveType(request.reason);
            const cleanedReason = cleanReason(request.reason);
            const isMultiDay = request.date.includes(' to ');
            return (
              <Animated.View key={request.id} entering={SlideInRight.delay(index * 40)}>
                <Pressable
                  style={styles.requestCard}
                  onPress={() => handleCardPress(request)}
                 accessibilityLabel={`request.student_name`} accessibilityRole="button">
                  <View style={styles.cardTop}>
                    <View style={[styles.typeDot, { backgroundColor: typeInfo.color }]} />
                    <View style={styles.cardInfo}>
                      <Text style={styles.cardName}>{request.student_name}</Text>
                      <Text style={styles.cardCourse}>{request.course_name || 'General Leave'}</Text>
                    </View>
                    <View style={styles.cardRight}>
                      <View style={[styles.statusBadge, { backgroundColor: getStatusColor(request.status) + '18' }]}>
                        {getStatusIcon(request.status, 12)}
                        <Text style={[styles.statusText, { color: getStatusColor(request.status) }]}>
                          {request.status.charAt(0).toUpperCase() + request.status.slice(1)}
                        </Text>
                      </View>
                      <Text style={styles.timeAgo}>{getTimeAgo(request.created_at)}</Text>
                    </View>
                  </View>

                  <View style={styles.cardBody}>
                    <View style={styles.dateRow}>
                      <View style={[styles.typeBadge, { backgroundColor: typeInfo.bgColor }]}>
                        {typeInfo.icon}
                        <Text style={[styles.typeText, { color: typeInfo.color }]}>{typeInfo.label}</Text>
                      </View>
                      {isMultiDay && (
                        <View style={styles.multiDayBadge}>
                          <Calendar size={10} color={theme.colors.brandPrimary} />
                          <Text style={styles.multiDayText}>Multi-day</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.dateInfo}>
                      <Calendar size={12} color={theme.colors.muted} />
                      <Text style={styles.dateText}>{formatLeaveDate(request.date)}</Text>
                    </View>
                    <Text style={styles.reasonText} numberOfLines={2}>{cleanedReason}</Text>
                  </View>

                  {request.comment && (
                    <View style={styles.commentPill}>
                      <MessageSquare size={10} color={theme.colors.muted} />
                      <Text style={styles.commentPillTxt} numberOfLines={1}>{request.comment}</Text>
                    </View>
                  )}

                  {isFaculty && request.status === 'pending' && (
                    <View style={styles.cardActions}>
                      <Pressable
                        style={styles.approveBtn}
                        onPress={() => handleAction(request.id, 'approved')}
                        disabled={!!processingAction}
                       accessibilityLabel="Approve" accessibilityRole="button">
                        {processingAction ? (
                          <ActivityIndicator color={theme.colors.white} size={12} />
                        ) : (
                          <CheckCircle2 size={14} color={theme.colors.white} />
                        )}
                        <Text style={styles.approveBtnTxt}>Approve</Text>
                      </Pressable>
                      <Pressable
                        style={styles.rejectBtn}
                        onPress={() => handleAction(request.id, 'rejected')}
                        disabled={!!processingAction}
                       accessibilityLabel="Reject" accessibilityRole="button">
                        {processingAction ? (
                          <ActivityIndicator color={theme.colors.error} size={12} />
                        ) : (
                          <XCircle size={14} color={theme.colors.error} />
                        )}
                        <Text style={styles.rejectBtnTxt}>Reject</Text>
                      </Pressable>
                    </View>
                  )}

                  {!isFaculty && request.status === 'pending' && (
                    <View style={styles.cardActions}>
                      <Pressable
                        style={styles.withdrawBtn}
                        onPress={() => handleWithdraw(request.id)}
                        disabled={!!processingAction}
                       accessibilityLabel="Withdraw" accessibilityRole="button">
                        <Ban size={14} color={theme.colors.error} />
                        <Text style={styles.withdrawBtnTxt}>Withdraw</Text>
                      </Pressable>
                    </View>
                  )}

                  <View style={styles.cardFooter}>
                    <Text style={styles.footerTxt}>Submitted {getTimeAgo(request.created_at)}</Text>
                    <ChevronRight size={14} color={theme.colors.muted} />
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}
        </AsyncView>
      </ScrollView>

      <CreateModal {...{
          courses, formErrors, handleCloseCreateModal, handleSubmitLeave, leaveEndDate,
          leaveReason, leaveStartDate, leaveType, selectedCourse, setFormErrors,
          setLeaveEndDate, setLeaveReason, setLeaveStartDate, setLeaveType, setSelectedCourse,
          setShowQuickReasons, setShowTypePicker, showCreateModal, showQuickReasons, showTypePicker,
          submitting,
      }} />

      <DetailModal {...{
          commentText, handleAction, handleCloseDetailModal, handleWithdraw, isFaculty,
          processingAction, selectedRequest, setCommentText, showDetailModal,
      }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  skeletonContainer: { flex: 1, padding: theme.screen.pad(12) },
  skeletonCard: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: 14, padding: theme.screen.pad(14), marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  skeletonTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  skeletonDot: { width: 4, height: 36, borderRadius: 2, backgroundColor: theme.colors.surfaceTertiary },
  skeletonLines: { flex: 1, gap: 6 },
  skeletonLine: { height: 12, borderRadius: 6, backgroundColor: theme.colors.surfaceTertiary },
  addBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: theme.colors.brandPrimary, alignItems: 'center', justifyContent: 'center', ...theme.shadow.sm },
  balanceScroll: { flexGrow: 0, maxHeight: 110 },
  balanceContent: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 8, alignItems: 'center' },
  balanceCard: { minWidth: 84, minHeight: 94, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: theme.screen.pad(6), backgroundColor: theme.colors.surfaceSecondary, borderRadius: 12, borderWidth: 1, marginRight: 8 },
  balanceIconWrap: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  balanceCount: { fontSize: 18, fontWeight: '800', color: theme.colors.text, marginBottom: 2 },
  balanceLabel: { fontSize: 10, color: theme.colors.muted, fontWeight: '600', textAlign: 'center' },
  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: theme.screen.pad(12), marginBottom: 8 },
  statCard: { flex: 1, backgroundColor: theme.colors.surfaceSecondary, borderRadius: 10, padding: theme.screen.pad(12), borderWidth: 1, borderColor: theme.colors.border },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  statVal: { fontSize: 18, fontWeight: '800' },
  statLabel: { fontSize: 10, color: theme.colors.muted, fontWeight: '600' },
  controls: { paddingHorizontal: theme.screen.pad(12), paddingBottom: 8 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.surfaceSecondary, borderRadius: 10, paddingHorizontal: theme.screen.pad(12), paddingVertical: 8, borderWidth: 1, borderColor: theme.colors.border },
  searchInput: { flex: 1, fontSize: 13, color: theme.colors.text, padding: 0 },
  filterBar: { marginTop: 8, flexGrow: 0 },
  filterBarContent: { alignItems: 'center' },
  filterChip: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: 16, backgroundColor: theme.colors.surfaceSecondary, marginRight: 8, borderWidth: 1, borderColor: theme.colors.border },
  filterText: { fontSize: 11, fontWeight: '600', color: theme.colors.text },
  listContainer: { flex: 1, padding: theme.screen.pad(12) },
  requestCard: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: 14, padding: theme.screen.pad(14), marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border, ...theme.shadow.xs },
  cardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  typeDot: { width: 4, height: 36, borderRadius: 2, marginRight: 10 },
  cardInfo: { flex: 1, marginRight: 8 },
  cardName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  cardCourse: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  cardRight: { alignItems: 'flex-end', gap: 4 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 11, fontWeight: '700' },
  timeAgo: { fontSize: 10, color: theme.colors.muted },
  cardBody: { marginBottom: 8 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  typeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: 6 },
  typeText: { fontSize: 11, fontWeight: '600' },
  multiDayBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: theme.screen.pad(6), paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(99,102,241,0.08)' },
  multiDayText: { fontSize: 9, fontWeight: '600', color: theme.colors.brandPrimary },
  dateInfo: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  dateText: { fontSize: 12, color: theme.colors.muted },
  reasonText: { fontSize: 13, color: theme.colors.text, lineHeight: 18 },
  commentPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, backgroundColor: theme.colors.surfaceTertiary, borderRadius: 6, marginBottom: 8 },
  commentPillTxt: { fontSize: 11, color: theme.colors.muted, flex: 1 },
  cardActions: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  approveBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.colors.success, paddingVertical: 10, borderRadius: 8 },
  approveBtnTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.white },
  rejectBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, borderColor: theme.colors.error },
  rejectBtnTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.error },
  withdrawBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, borderColor: theme.colors.error, borderStyle: 'dashed' },
  withdrawBtnTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.error },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  footerTxt: { fontSize: 10, color: theme.colors.muted }
});
