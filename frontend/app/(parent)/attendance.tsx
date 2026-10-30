import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from '@/src/components/LinearGradient';
import {
  User,
  GraduationCap,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  Plus,
  Send,
  X,
  Phone,
  MessageCircle,
  ShieldCheck,
  ChevronRight,
  Sparkles,
  Award,
  BookOpen,
  ArrowUpRight,
  Download,
} from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import type { ParentDashboardData, AttendanceData, AttendanceByCourse } from '@/src/types';
import { theme } from '@/src/theme';
import { Card, StatCard, AsyncView } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { subscribeRealtime } from '@/src/realtime/socket';
import sharedStyles from '@/src/screens/parent-attendance/sharedStyles';
import HeaderBar from '@/src/screens/parent-attendance/HeaderBar';
import WardSummary from '@/src/screens/parent-attendance/WardSummary';
import QuickTabs from '@/src/screens/parent-attendance/QuickTabs';
import OverviewTab from '@/src/screens/parent-attendance/OverviewTab';
import CoursesTab from '@/src/screens/parent-attendance/CoursesTab';
import TimelineTab from '@/src/screens/parent-attendance/TimelineTab';
import LeavesTab from '@/src/screens/parent-attendance/LeavesTab';
import ApplyLeaveModal from '@/src/screens/parent-attendance/ApplyLeaveModal';

const { width: SCREEN_WIDTH } = theme.screen;

interface LeaveRequestItem {
  id: string;
  date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  course_name?: string;
  created_at?: string;
}

export default function ParentAttendanceScreen() {
  const { user: parent } = useAuth();

  // 1. Fetch parent dashboard to get ward profile
  const {
    data: parentData,
    loading: parentLoading,
    error: parentError,
    refresh: refreshParent,
  } = useFetch<ParentDashboardData>('/dashboard/parent');

  // 2. Fetch ward's attendance details
  const {
    data: attData,
    loading: attLoading,
    error: attError,
    refresh: refreshAtt,
  } = useFetch<AttendanceData>('/attendance/me');

  // 3. Fetch leave requests
  const {
    data: leaveRequests,
    loading: leavesLoading,
    error: leavesError,
    refresh: refreshLeaves,
  } = useFetch<LeaveRequestItem[]>('/attendance/leave-requests');

  const { mutate: submitLeave, loading: submittingLeave } = useMutate<any>();

  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'courses' | 'timeline' | 'leaves'>('overview');
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveDate, setLeaveDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');

  // Socket real-time updates
  useEffect(() => {
    const unsub1 = subscribeRealtime('attendance:session:update', () => {
      refreshAtt();
      refreshParent();
    });
    const unsub2 = subscribeRealtime('attendance:live:update', () => {
      refreshAtt();
      refreshParent();
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, [refreshAtt, refreshParent]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshParent(), refreshAtt(), refreshLeaves()]);
    setRefreshing(false);
  }, [refreshParent, refreshAtt, refreshLeaves]);

  const child = parentData?.child;
  const records = useMemo(() => (Array.isArray(attData?.records) ? attData.records : []), [attData?.records]);
  const byCourse = useMemo(() => (Array.isArray(attData?.by_course) ? attData.by_course : []), [attData?.by_course]);

  // Aggregate stats
  const totalClasses = records.length;
  const attendedClasses = records.filter((r) => r.status === 'present' || r.status === 'late').length;
  const absentClasses = records.filter((r) => r.status === 'absent').length;
  const overallPercentage = totalClasses > 0
    ? Math.round((attendedClasses / totalClasses) * 100)
    : (parentData?.attendance || 0);

  const isEligible = overallPercentage >= 75;

  // Filter today's records
  const todayStr = new Date().toISOString().split('T')[0];
  const todayRecords = records.filter((r) => r.date === todayStr);

  const handleApplyLeave = async () => {
    if (!leaveDate.trim() || !leaveReason.trim()) {
      Alert.alert('Missing Fields', 'Please specify both the date and reason for leave.');
      return;
    }
    try {
      await submitLeave('/attendance/leave-request', {
        method: 'POST',
        body: JSON.stringify({
          date: leaveDate.trim(),
          reason: leaveReason.trim(),
          course_id: selectedCourseId || undefined,
          student_id: child?.id,
        }),
      });
      Alert.alert('Success', 'Leave excuse request submitted to the department.');
      setShowLeaveModal(false);
      setLeaveDate('');
      setLeaveReason('');
      setSelectedCourseId('');
      refreshLeaves();
    } catch (e: any) {
      Alert.alert('Submission Error', e?.message || 'Failed to submit leave request');
    }
  };

  const contactFaculty = (contactType: 'call' | 'msg') => {
    if (contactType === 'call') {
      Linking.openURL('tel:9876543210').catch(() =>
        Alert.alert('Contact', 'Advisor Hotline: +91 98765 43210')
      );
    } else {
      Linking.openURL('sms:9876543210').catch(() =>
        Alert.alert('Contact', 'Advisor SMS: +91 98765 43210')
      );
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.container}>
        {/* Top Header */}
        <HeaderBar {...{
            setShowLeaveModal,
        }} />

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.brandPrimary}
            />
          }
        >
          {/* Ward Identification Banner */}
          <WardSummary {...{
              absentClasses, attendedClasses, child, isEligible, overallPercentage,
              parentData, parentError, parentLoading, refreshParent, totalClasses,
          }} />

          {/* Quick Tabs */}
          <QuickTabs {...{
              activeTab, byCourse, leaveRequests, records, setActiveTab,
          }} />

          {/* TAB 1: OVERVIEW & TODAY'S TIMELINE */}
          {activeTab === 'overview' && (
            <OverviewTab {...{
                attData, attError, attLoading, child, contactFaculty,
                refreshAtt, todayRecords,
            }} />
          )}

          {/* TAB 2: COURSE BREAKDOWN */}
          {activeTab === 'courses' && (
            <CoursesTab {...{
                attData, attError, attLoading, byCourse, refreshAtt,
                setSelectedCourseId, setShowLeaveModal,
            }} />
          )}

          {/* TAB 3: RECENT TIMELINE */}
          {activeTab === 'timeline' && (
            <TimelineTab {...{
                attData, attError, attLoading, records, refreshAtt,
            }} />
          )}

          {/* TAB 4: LEAVE REQUESTS */}
          {activeTab === 'leaves' && (
            <LeavesTab {...{
                leaveRequests, leavesError, leavesLoading, refreshLeaves, setShowLeaveModal,
            }} />
          )}
        </ScrollView>

        {/* APPLY LEAVE / EXCUSE NOTE MODAL */}
        <ApplyLeaveModal {...{
            byCourse, child, handleApplyLeave, leaveDate, leaveReason,
            selectedCourseId, setLeaveDate, setLeaveReason, setSelectedCourseId, setShowLeaveModal,
            showLeaveModal, submittingLeave, todayStr,
        }} />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: theme.screen.pad(theme.spacing.lg),
    paddingBottom: 40,
  }
});
