import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from '@/src/navigation/router';
import {
  MapPin,
  Calendar,
  Users,
  BarChart3,
  Bell,
  ChevronRight,
  Plus,
  X,
  Radio,
  Wifi,
  Navigation,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Send,
  Settings,
  Download,
  Eye,
  FileText,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Award,
  Layers,
  Search,
  History,
} from 'lucide-react-native';
import { LinearGradient } from '@/src/components/LinearGradient';
import { theme } from '@/src/theme';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import type { Classroom, ClassSchedule, AttendanceReport } from '@/src/types';
import { subscribeRealtime } from '@/src/realtime/socket';
import { Card, AsyncView } from '@/src/ui';
import { DAYS, DAY_LABELS } from '@/src/screens/attendance-admin/constants';
import sharedStyles from '@/src/screens/attendance-admin/sharedStyles';
import OverviewTab from '@/src/screens/attendance-admin/OverviewTab';
import ClassroomsTab from '@/src/screens/attendance-admin/ClassroomsTab';
import SchedulesTab from '@/src/screens/attendance-admin/SchedulesTab';
import LiveTab from '@/src/screens/attendance-admin/LiveTab';
import ReportsTab from '@/src/screens/attendance-admin/ReportsTab';
import ClassroomModal from '@/src/screens/attendance-admin/ClassroomModal';
import ScheduleModal from '@/src/screens/attendance-admin/ScheduleModal';
import NotificationModal from '@/src/screens/attendance-admin/NotificationModal';

const { width: SCREEN_WIDTH } = theme.screen;

export default function CollegeAdminAttendanceScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<'overview' | 'classrooms' | 'schedules' | 'live' | 'reports'>('overview');
  const [showClassroomModal, setShowClassroomModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [selectedDay, setSelectedDay] = useState(new Date().getDay() === 0 ? 6 : new Date().getDay() - 1);

  const { data: classrooms, loading: classroomsLoading, error: classroomsError, refresh: refreshClassrooms } = useFetch<Classroom[]>('/classrooms');
  const { data: schedules, loading: schedulesLoading, error: schedulesError, refresh: refreshSchedules } = useFetch<ClassSchedule[]>('/schedules');
  const { data: liveData, loading: liveLoading, error: liveError, refresh: refreshLive } = useFetch<any>('/attendance/live');
  const { data: dailyReport, refresh: refreshDaily } = useFetch<any>('/attendance/daily');
  const { data: reports, loading: reportsLoading, error: reportsError, refresh: refreshReports } = useFetch<AttendanceReport>('/attendance/reports?days=30');
  const { data: courses } = useFetch<any[]>('/courses');
  const { data: facultyList } = useFetch<any[]>('/admin/users?role=faculty');
  const { mutate: _createClassroom } = useMutate('/classrooms');
  const { mutate: _createSchedule } = useMutate('/schedules');
  const { mutate: sendAbsentNotifications } = useMutate('/admin/notifications/absentees');

  const createClassroom = useCallback(async (data: any) => {
    const res = await _createClassroom(data);
    refreshClassrooms();
    return res;
  }, [_createClassroom, refreshClassrooms]);

  const createSchedule = useCallback(async (data: any) => {
    const res = await _createSchedule({
      courseId: data.course_id,
      classroomId: data.classroom_id,
      facultyId: data.faculty_id,
      dayOfWeek: data.day,
      startTime: data.start_time,
      endTime: data.end_time,
      attendanceMethod: data.attendance_method,
      gracePeriodMinutes: data.grace_period_minutes,
      autoNotifyAbsent: data.auto_notify_absent,
    });
    refreshSchedules();
    return res;
  }, [_createSchedule, refreshSchedules]);

  const onRefresh = useCallback(() => {
    refreshClassrooms();
    refreshSchedules();
    refreshLive();
    refreshDaily();
    refreshReports();
  }, [refreshClassrooms, refreshSchedules, refreshLive, refreshDaily, refreshReports]);

  React.useEffect(() => {
    const unsub = subscribeRealtime('attendance:live:update', () => {
      refreshLive();
      refreshDaily();
      refreshReports();
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [refreshDaily, refreshLive, refreshReports]);

  const tabs = [
    { key: 'overview', label: 'Overview', icon: BarChart3 },
    { key: 'classrooms', label: 'Rooms', icon: MapPin },
    { key: 'schedules', label: 'Schedules', icon: Calendar },
    { key: 'live', label: 'Live Radar', icon: Radio },
    { key: 'reports', label: 'Reports', icon: FileText },
  ] as const;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Enterprise Executive Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerSubtitle}>Campus Operations & Compliance</Text>
          <Text style={styles.headerTitle}>Attendance Command Center</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => router.push('/attendance-history')}
            style={styles.headerIconBtn}
            accessibilityLabel="Attendance History"
           accessibilityRole="button" hitSlop={8}>
            <History size={18} color={theme.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/leave-management')}
            style={styles.headerIconBtn}
            accessibilityLabel="Leave Management"
           accessibilityRole="button" hitSlop={8}>
            <FileText size={18} color={theme.colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setShowReportModal(true)}
            style={[styles.headerIconBtn, styles.headerAlertBtn]}
            accessibilityLabel="Notify Absentees"
           accessibilityRole="button" hitSlop={8}>
            <Bell size={18} color={theme.colors.white} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Segmented Tab Navigation */}
      <View style={styles.tabBar}>
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[styles.tabItem, active && styles.tabItemActive]}
              onPress={() => setTab(t.key)}
             accessibilityLabel={`t.label`} accessibilityRole="button">
              <t.icon size={16} color={active ? theme.colors.brandPrimary : theme.colors.muted} />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentScroll}
        refreshControl={
          <RefreshControl
            refreshing={classroomsLoading || liveLoading}
            onRefresh={onRefresh}
            tintColor={theme.colors.brandPrimary}
          />
        }
      >
        {tab === 'overview' && (
          <OverviewTab
            liveData={liveData}
            liveLoading={liveLoading}
            liveError={liveError}
            refreshLive={refreshLive}
            dailyReport={dailyReport}
            reports={reports}
            classrooms={classrooms}
            schedules={schedules}
            router={router}
            setTab={setTab}
            onOpenNotify={() => setShowReportModal(true)}
          />
        )}
        {tab === 'classrooms' && (
          <ClassroomsTab
            classrooms={classrooms}
            loading={classroomsLoading}
            error={classroomsError}
            onRetry={refreshClassrooms}
            onAdd={() => setShowClassroomModal(true)}
          />
        )}
        {tab === 'schedules' && (
          <SchedulesTab
            schedules={schedules}
            loading={schedulesLoading}
            error={schedulesError}
            onRetry={refreshSchedules}
            days={DAYS}
            dayLabels={DAY_LABELS}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            onAdd={() => setShowScheduleModal(true)}
          />
        )}
        {tab === 'live' && (
          <LiveTab
            liveData={liveData}
            loading={liveLoading}
            error={liveError}
            router={router}
            onRefresh={refreshLive}
          />
        )}
        {tab === 'reports' && (
          <ReportsTab
            reports={reports}
            loading={reportsLoading}
            error={reportsError}
            onRetry={refreshReports}
          />
        )}
      </ScrollView>

      {showClassroomModal && (
        <ClassroomModal onClose={() => setShowClassroomModal(false)} onSubmit={createClassroom} />
      )}
      {showScheduleModal && (
        <ScheduleModal
          onClose={() => setShowScheduleModal(false)}
          onSubmit={createSchedule}
          courses={courses}
          facultyList={facultyList}
          classrooms={classrooms}
        />
      )}
      {showReportModal && (
        <NotificationModal onClose={() => setShowReportModal(false)} onSend={sendAbsentNotifications} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.screen.pad(theme.spacing.lg),
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.text,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.surfaceTertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAlertBtn: {
    backgroundColor: theme.colors.brandPrimary,
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 2,
  },
  tabItemActive: {
    borderBottomWidth: 2,
    borderBottomColor: theme.colors.brandPrimary,
  },
  tabLabel: {
    fontSize: 11,
    color: theme.colors.muted,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: theme.colors.brandPrimary,
    fontWeight: '800',
  },
  content: {
    flex: 1,
  },
  contentScroll: {
    paddingBottom: 40,
  }
});
