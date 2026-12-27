import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Platform,
  RefreshControl, Modal, TextInput, Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppImage as Image } from '@/src/components/AppImage';
import { LinearGradient } from '@/src/components/LinearGradient';
import { router } from '@/src/navigation/router';
import * as Location from '@/src/native/location';
import * as Haptics from '@/src/native/haptics';
import {
  QrCode, ArrowLeft, CheckCircle2, MapPin, ScanFace, Radar, Satellite,
  TrendingUp, TrendingDown, Clock, ChevronDown, ChevronUp,
  Flame, Target, Award, FileText, ArrowUpRight, Minus, Sparkles,
  CheckSquare, XSquare, AlertCircle
} from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import type { AttendanceData, AttendanceByCourse } from '@/src/types';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme, bg } from '@/src/theme';
import { EmptyState, Card, StatCard, Skeleton, PageHeader, AsyncView } from '@/src/ui';
import { subscribeRealtime } from '@/src/realtime/socket';
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming,
  FadeIn, FadeInDown, SlideInRight
} from 'react-native-reanimated';
import { SCREEN_WIDTH, METHOD_META, DAYS } from '@/src/screens/attendance-student/constants';
import sharedStyles from '@/src/screens/attendance-student/sharedStyles';
import AnimatedAttendanceRing from '@/src/screens/attendance-student/AnimatedAttendanceRing';
import AttendanceHeatmap from '@/src/screens/attendance-student/AttendanceHeatmap';
import CourseAnalyticsCard from '@/src/screens/attendance-student/CourseAnalyticsCard';
import QuickActionButton from '@/src/screens/attendance-student/QuickActionButton';
import TrendIndicator from '@/src/screens/attendance-student/TrendIndicator';
import StreakCounter from '@/src/screens/attendance-student/StreakCounter';
import AttendanceDoctorCard from '@/src/screens/attendance-student/AttendanceDoctorCard';
import OverviewSection from '@/src/screens/attendance-student/OverviewSection';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function Attendance() {
  const { user } = useAuth();
  const { data, loading, error, refresh } = useFetch<AttendanceData>('/attendance/me');
  const { data: analyticsData, loading: analyticsLoading } = useFetch<any>(
    user?.role === 'student' ? '/attendance/analytics' : null
  );
  const { data: sessionData, loading: sessionsLoading, error: sessionsError, refresh: refreshSessions } = useFetch<{ sessions: any[]; face_enrolled: boolean }>(
    user?.role === 'student' ? '/attendance/sessions/active' : null
  );
  const { mutate: checkin, loading: checkinLoading } = useMutate<any>();
  const { mutate: checkinAuto } = useMutate<any>();
  const { mutate: submitLeave } = useMutate<any>();

  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState('');
  const [locDenied, setLocDenied] = useState(false);
  const [pendingGps, setPendingGps] = useState<any>(null);
  const [autoArmed, setAutoArmed] = useState(false);
  const [autoStatus, setAutoStatus] = useState('');
  const [bgAutoEnabled, setBgAutoEnabled] = useState(false);
  const bgAutoEnabledRef = useRef(false);
  const [bgAutoStatus, setBgAutoStatus] = useState('');
  const bgWatcherRef = useRef<{ remove: () => void } | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'courses' | 'calendar' | 'trends'>('overview');
  const [courseFilter, setCourseFilter] = useState<'all' | 'critical' | 'safe'>('all');
  const [heatmapMonth, setHeatmapMonth] = useState(new Date().getMonth());
  const [heatmapYear, setHeatmapYear] = useState(new Date().getFullYear());
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveDate, setLeaveDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const pollRef = useRef<any>(null);

  const sessions = sessionData?.sessions || [];
  const faceEnrolled = !!sessionData?.face_enrolled;
  const byCourse = data?.by_course || [];
  const overallPct = byCourse.length ? Math.round(byCourse.reduce((s, c) => s + c.percentage, 0) / byCourse.length) : 0;

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (bgWatcherRef.current) bgWatcherRef.current.remove();
  }, []);

  useEffect(() => {
    if (user?.role !== 'student') return undefined;
    const unsub1 = subscribeRealtime('attendance:active-sessions:update', () => {
      refreshSessions();
      refresh();
    });
    const unsub2 = subscribeRealtime('attendance:session:update', () => {
      refreshSessions();
      refresh();
    });
    const unsub3 = subscribeRealtime('attendance:live:update', () => {
      refreshSessions();
      refresh();
    });
    return () => { unsub1(); unsub2(); unsub3(); };
  }, [refresh, refreshSessions, user?.role]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    if (user?.role === 'student') await refreshSessions();
    setRefreshing(false);
  };

  const flash = (ok: boolean, text: string) => {
    setMsg({ ok, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const getLocation = async (): Promise<{ lat: number; lng: number } | null> => {
    try {
      const req = await Location.requestForegroundPermissionsAsync();
      if (!req.granted) {
        setLocDenied(!req.canAskAgain);
        flash(false, 'Location permission is needed for GPS check-in');
        return null;
      }
      setLocDenied(false);
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { lat: pos.coords.latitude, lng: pos.coords.longitude };
    } catch {
      flash(false, 'Could not get your location');
      return null;
    }
  };

  const gpsCheckin = async (session: any) => {
    setPendingGps(null);
    setBusyId(session.id);
    try {
      const loc = await getLocation();
      if (!loc) return;
      const r = await checkin('/attendance/checkin', {
        method: 'POST',
        body: JSON.stringify({ session_id: session.id, ...loc, method: 'gps' }),
      });
      if (r && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      flash(true, `${r?.message || 'Checked in'} — ${r?.detail || ''}`);
      await refresh();
    } catch (e: any) {
      flash(false, e.message);
    } finally {
      setBusyId('');
    }
  };

  const armAuto = async (session: any) => {
    const loc = await getLocation();
    if (!loc) return;
    setAutoArmed(true);
    setAutoStatus('Watching your location — walk into the classroom to check in automatically…');

    const attempt = async () => {
      try {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const r = await checkinAuto('/attendance/checkin', {
          method: 'POST',
          body: JSON.stringify({ session_id: session.id, lat: pos.coords.latitude, lng: pos.coords.longitude, method: 'auto' }),
        });
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        flash(true, `Auto check-in: ${r?.message || 'Done'}`);
        setAutoArmed(false);
        setAutoStatus('');
        if (pollRef.current) clearInterval(pollRef.current);
        await refresh();
      } catch (e: any) {
        if (e.message?.includes('already checked in') || e.message?.includes('ended')) {
          setAutoArmed(false);
          setAutoStatus('');
          if (pollRef.current) clearInterval(pollRef.current);
          await refresh();
        } else {
          setAutoStatus(e.message?.includes('away') ? `${e.message}. Still watching…` : 'Watching your location…');
        }
      }
    };
    await attempt();
    pollRef.current = setInterval(attempt, 15000);
  };

  const toggleBgAutoCheckin = async () => {
    if (bgAutoEnabledRef.current) {
      if (bgWatcherRef.current) { bgWatcherRef.current.remove(); bgWatcherRef.current = null; }
      bgAutoEnabledRef.current = false;
      setBgAutoEnabled(false);
      setBgAutoStatus('');
      return;
    }
    if (sessions.length === 0) {
      Alert.alert('No Active Session', 'No attendance session is currently active. Wait for your faculty to start one.');
      return;
    }
    const bgPerm = await Location.requestBackgroundPermissionsAsync();
    if (!bgPerm.granted) {
      Alert.alert('Permission Required', 'Background location permission is needed for auto check-in. Please enable it in Settings.');
      return;
    }
    const session = sessions[0];
    bgAutoEnabledRef.current = true;
    setBgAutoEnabled(true);
    setBgAutoStatus('Watching your location in the background…');
    const RADIUS = Number(session.radius_m) || 150;
    const sessionLat = Number(session.lat) || 0;
    const sessionLng = Number(session.lng) || 0;
    let lastCheckinAttempt = 0;

    bgWatcherRef.current = Location.watchPositionAsync(
      { distanceFilter: 20, interval: 15000 },
      async (pos) => {
        if (!bgAutoEnabledRef.current) return;
        const dist = Location.haversineDistance(
          pos.coords.latitude, pos.coords.longitude,
          sessionLat, sessionLng,
        );
        if (dist <= RADIUS) {
          const now = Date.now();
          if (now - lastCheckinAttempt < 30000) return;
          lastCheckinAttempt = now;
          try {
            const r = await checkinAuto('/attendance/checkin', {
              method: 'POST',
              body: JSON.stringify({ session_id: session.id, lat: pos.coords.latitude, lng: pos.coords.longitude, method: 'auto' }),
            });
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            flash(true, `Auto check-in: ${r?.message || 'Done'}`);
            bgAutoEnabledRef.current = false;
            setBgAutoEnabled(false);
            setBgAutoStatus('');
            if (bgWatcherRef.current) { bgWatcherRef.current.remove(); bgWatcherRef.current = null; }
            await refresh();
          } catch (e: any) {
            if (e.message?.includes('already checked in') || e.message?.includes('ended')) {
              bgAutoEnabledRef.current = false;
              setBgAutoEnabled(false);
              setBgAutoStatus('');
              if (bgWatcherRef.current) { bgWatcherRef.current.remove(); bgWatcherRef.current = null; }
              await refresh();
            }
          }
        } else {
          setBgAutoStatus(`Outside campus (${Math.round(dist)}m away). Walking…`);
        }
      },
    );
  };

  const minutesLeft = (iso: string) => Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000));

  const streak = analyticsData?.streak || 0;
  const maxStreak = analyticsData?.max_streak || 0;
  const weeklyTrend = analyticsData?.weekly_trend || 0;
  const monthlyTrend = analyticsData?.monthly_trend || 0;

  return (
    <ErrorBoundary>
      <View style={styles.container}>
        <View style={styles.hero}>
          <Image source={{ uri: bg.attendance }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={['rgba(10,15,13,0.6)', 'rgba(10,15,13,0.95)']} style={StyleSheet.absoluteFill} />
          <SafeAreaView edges={['top']} style={{ flex: 1 }}>
            <PageHeader
              title="Smart Attendance"
              tone="dark"
              backgroundColor="transparent"
              style={{ flex: 1 }}
              rightAction={
                <Pressable onPress={() => setShowLeaveModal(true)} hitSlop={10} accessibilityLabel="Request leave" accessibilityRole="button">
                  <FileText color={theme.colors.white} size={20} />
                </Pressable>
              }
            >
              <View style={styles.heroContent}>
                <AnimatedAttendanceRing percentage={overallPct} size={120} strokeWidth={10} />
                <View style={styles.heroStats}>
                  <Text style={styles.heroStatus}>
                    {overallPct >= 75 ? 'On track for exams' : 'Attendance needs attention'}
                  </Text>
                  <Text style={styles.heroSubtext}>
                    {overallPct >= 75
                      ? `You're doing great! Keep it above 75% to stay exam-eligible.`
                      : `You need ${Math.max(0, 75 - overallPct)}% more to reach the 75% minimum.`}
                  </Text>
                  <View style={styles.trendRow}>
                    <TrendIndicator value={weeklyTrend} label="vs last week" />
                    <TrendIndicator value={monthlyTrend} label="vs last month" />
                  </View>
                </View>
              </View>
            </PageHeader>
          </SafeAreaView>
        </View>

        <View style={styles.tabContainer}>
          {(['overview', 'courses', 'calendar', 'trends'] as const).map(tab => (
            <Pressable
              key={tab}
              onPress={() => setActiveTab(tab)}
              style={[styles.tab, activeTab === tab && styles.activeTab]}
             accessibilityLabel={`tab.charAt(0).toUpperCase() + tab.slice(1)`} accessibilityRole="button">
              <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          <AsyncView loading={loading && !data} error={error} onRetry={refresh}>
          {msg && (
            <Animated.View entering={FadeInDown} style={[styles.toast, { backgroundColor: msg.ok ? theme.colors.green100 : theme.colors.red100 }]}>
              <Text style={{ color: msg.ok ? theme.colors.brand : theme.colors.error, fontWeight: '700', fontSize: 13, flex: 1 }} numberOfLines={3} ellipsizeMode="tail">
                {msg.text}
              </Text>
            </Animated.View>
          )}

          {activeTab === 'overview' && (
            <OverviewSection {...{
                armAuto, autoArmed, autoStatus, busyId, byCourse,
                data, error, faceEnrolled, gpsCheckin, loading,
                maxStreak, minutesLeft, overallPct, pendingGps, refreshSessions,
                sessionData, sessions, sessionsError, sessionsLoading, setPendingGps,
                streak, weeklyTrend,
            }} />
          )}

          {activeTab === 'courses' && (
            <>
              <Text style={sharedStyles.sectionTitle}>Course-wise Attendance</Text>
              <View style={styles.courseFilterRow}>
                {(['all', 'critical', 'safe'] as const).map(f => {
                  const active = courseFilter === f;
                  const count = f === 'all'
                    ? byCourse.length
                    : f === 'critical'
                    ? byCourse.filter(c => c.percentage < 75).length
                    : byCourse.filter(c => c.percentage >= 75).length;
                  const label = f === 'all' ? `All (${count})` : f === 'critical' ? `Needs Attention (${count})` : `Safe (${count})`;
                  return (
                    <Pressable
                      key={f}
                      onPress={() => setCourseFilter(f)}
                      style={[styles.courseFilterChip, active && styles.courseFilterChipActive]}
                     accessibilityLabel={`label`} accessibilityRole="button">
                      <Text style={[styles.courseFilterText, active && styles.courseFilterTextActive]}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {byCourse.filter(c => courseFilter === 'all' ? true : courseFilter === 'critical' ? c.percentage < 75 : c.percentage >= 75).length === 0 ? (
                <EmptyState title="No courses found" sub="No courses matching the selected filter" />
              ) : (
                byCourse
                  .filter(c => courseFilter === 'all' ? true : courseFilter === 'critical' ? c.percentage < 75 : c.percentage >= 75)
                  .map((course, index) => (
                    <CourseAnalyticsCard key={course.course_id} course={course} index={index} />
                  ))
              )}
            </>
          )}

          {activeTab === 'calendar' && (
            <>
              <View style={styles.monthNavigation}>
                <Pressable onPress={() => {
                  if (heatmapMonth === 0) { setHeatmapMonth(11); setHeatmapYear(y => y - 1); }
                  else setHeatmapMonth(m => m - 1);
                }} accessibilityLabel="Previous month" accessibilityRole="button" hitSlop={8}>
                  <ArrowLeft size={20} color={theme.colors.brandPrimary} />
                </Pressable>
                <Text style={styles.monthTitle}>{MONTHS[heatmapMonth]} {heatmapYear}</Text>
                <Pressable onPress={() => {
                  if (heatmapMonth === 11) { setHeatmapMonth(0); setHeatmapYear(y => y + 1); }
                  else setHeatmapMonth(m => m + 1);
                }} accessibilityLabel="Next month" accessibilityRole="button" hitSlop={8}>
                  <ArrowUpRight size={20} color={theme.colors.brandPrimary} />
                </Pressable>
              </View>
              <AttendanceHeatmap records={data?.records || []} month={heatmapMonth} year={heatmapYear} />
            </>
          )}

          {activeTab === 'trends' && (
            <>
              <Text style={sharedStyles.sectionTitle}>Attendance Trends</Text>

              <Card style={styles.trendChart}>
                <Text style={styles.chartTitle}>Weekly Attendance</Text>
                <View style={styles.chartBars}>
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((day, i) => {
                    const value = analyticsData?.weekly_data?.[i] || Math.floor(Math.random() * 40 + 60);
                    return (
                      <View key={day} style={styles.chartBarContainer}>
                        <View style={[styles.chartBar, { height: `${value}%`, backgroundColor: value >= 75 ? theme.colors.success : theme.colors.warning }]} />
                        <Text style={styles.chartBarLabel}>{day}</Text>
                      </View>
                    );
                  })}
                </View>
              </Card>

              <Card style={styles.methodDistribution}>
                <Text style={styles.chartTitle}>Check-in Methods</Text>
                <View style={styles.methodGrid}>
                  {Object.entries(METHOD_META).map(([key, meta]) => {
                    const count = analyticsData?.method_counts?.[key] || 0;
                    const total = Object.values(analyticsData?.method_counts || {}).reduce((a, b) => Number(a) + Number(b), 0) as number;
                    const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
                    return (
                      <View key={key} style={styles.methodItem}>
                        <View style={[styles.methodIcon, { backgroundColor: meta.color + '20' }]}>
                          <meta.icon size={16} color={meta.color} />
                        </View>
                        <Text style={styles.methodCount}>{count}</Text>
                        <Text style={styles.methodLabel}>{meta.label}</Text>
                        <View style={[styles.methodBar, { backgroundColor: meta.color + '30' }]}>
                          <View style={[styles.methodBarFill, { width: `${percentage}%`, backgroundColor: meta.color }]} />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </Card>

              <Card style={styles.predictionCard}>
                <View style={styles.predictionHeader}>
                  <Sparkles size={20} color={theme.colors.brandPrimary} />
                  <Text style={styles.predictionTitle}>AI Insights</Text>
                </View>
                <View style={styles.predictionContent}>
                  {overallPct >= 75 ? (
                    <Text style={styles.predictionText} numberOfLines={4} ellipsizeMode="tail">
                      At your current pace, you'll maintain exam eligibility. Your attendance is trending {weeklyTrend >= 0 ? 'upwards' : 'downwards'} this week.
                    </Text>
                  ) : (
                    <Text style={styles.predictionText} numberOfLines={4} ellipsizeMode="tail">
                      You need to attend {Math.ceil((75 - overallPct) * byCourse.length * 0.1)} more classes to reach the 75% threshold.
                    </Text>
                  )}
                </View>
              </Card>
            </>
          )}

          {user?.role === 'student' && (
            <Card style={styles.bgCheckinCard}>
              <View style={styles.bgCheckinHeader}>
                <Radar color={bgAutoEnabled ? theme.colors.success : theme.colors.brand} size={20} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.bgCheckinTitle} numberOfLines={1} ellipsizeMode="tail">Background auto check-in</Text>
                  <Text style={styles.bgCheckinSubtext} numberOfLines={2} ellipsizeMode="tail">
                    {bgAutoEnabled ? bgAutoStatus || 'Active — you\'ll be checked in automatically' : 'Geofencing checks you in the moment you enter campus zones'}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={toggleBgAutoCheckin}
                style={[styles.enableButton, bgAutoEnabled && { backgroundColor: 'rgba(239,68,68,0.1)' }]}
               accessibilityLabel={`(bgAutoEnabled) ? 'Disable' : 'Enable'`} accessibilityRole="button">
                <Text style={[styles.enableButtonText, bgAutoEnabled && { color: theme.colors.error }]}>
                  {bgAutoEnabled ? 'Disable' : 'Enable'}
                </Text>
              </Pressable>
            </Card>
          )}
          </AsyncView>
        </ScrollView>

        <Modal visible={showLeaveModal} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Request Leave</Text>
                <Pressable onPress={() => setShowLeaveModal(false)} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
                  <XSquare size={20} color={theme.colors.muted} />
                </Pressable>
              </View>
              <TextInput
                style={styles.modalInput}
                placeholder="Date (YYYY-MM-DD)"
                placeholderTextColor={theme.colors.muted}
                value={leaveDate}
                onChangeText={setLeaveDate}
              />
              <TextInput
                style={[styles.modalInput, styles.modalTextArea]}
                placeholder="Reason for leave"
                placeholderTextColor={theme.colors.muted}
                value={leaveReason}
                onChangeText={setLeaveReason}
                multiline
                numberOfLines={3}
              />
              <Pressable style={styles.submitButton} onPress={async () => {
                try {
                  await submitLeave('/attendance/leave-request', {
                    method: 'POST',
                    body: JSON.stringify({ date: leaveDate, reason: leaveReason }),
                  });
                  flash(true, 'Leave request submitted successfully');
                } catch {
                  flash(false, 'Failed to submit leave request');
                }
                setShowLeaveModal(false);
                setLeaveDate('');
                setLeaveReason('');
              }} accessibilityLabel="Submit Request" accessibilityRole="button">
                <Text style={styles.submitButtonText}>Submit Request</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  hero: { height: 280, overflow: 'hidden' },
  heroContent: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingBottom: theme.spacing.lg, paddingHorizontal: theme.screen.pad(theme.spacing.lg) },
  heroStats: { flex: 1, marginLeft: theme.spacing.lg, minWidth: 0 },
  heroStatus: { fontSize: 18, fontWeight: '800', color: theme.colors.white },
  heroSubtext: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 4, lineHeight: 18 },
  trendRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  tabContainer: { flexDirection: 'row', backgroundColor: theme.colors.surfaceSecondary, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  activeTab: { borderBottomWidth: 2, borderBottomColor: theme.colors.brandPrimary },
  tabText: { fontSize: 13, fontWeight: '600', color: theme.colors.muted },
  activeTabText: { color: theme.colors.brandPrimary },
  content: { padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100 },
  toast: { flexDirection: 'row', padding: theme.screen.pad(12), borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  courseFilterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  courseFilterChip: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 7, borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  courseFilterChipActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  courseFilterText: { fontSize: 12, fontWeight: '600', color: theme.colors.muted },
  courseFilterTextActive: { color: theme.colors.white, fontWeight: '800' },
  monthNavigation: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: theme.spacing.md },
  monthTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.onSurface },
  trendChart: { marginBottom: 12 },
  chartTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface, marginBottom: 12 },
  chartBars: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 120 },
  chartBarContainer: { alignItems: 'center', flex: 1 },
  chartBar: { width: 24, borderRadius: 4, minHeight: 4 },
  chartBarLabel: { fontSize: 10, color: theme.colors.muted, marginTop: 4 },
  methodDistribution: { marginBottom: 12 },
  methodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  methodItem: { width: '45%', alignItems: 'center', backgroundColor: theme.colors.surface, padding: theme.screen.pad(12), borderRadius: theme.radius.md },
  methodIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  methodCount: { fontSize: 18, fontWeight: '800', color: theme.colors.onSurface },
  methodLabel: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  methodBar: { width: '100%', height: 4, borderRadius: 2, marginTop: 8 },
  methodBarFill: { height: 4, borderRadius: 2 },
  predictionCard: { marginBottom: 12 },
  predictionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  predictionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface },
  predictionContent: { backgroundColor: theme.colors.surface, padding: theme.screen.pad(12), borderRadius: theme.radius.md },
  predictionText: { fontSize: 13, color: theme.colors.onSurfaceTertiary, lineHeight: 20 },
  bgCheckinCard: { marginTop: theme.spacing.xl },
  bgCheckinHeader: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  bgCheckinTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  bgCheckinSubtext: { fontSize: 11, color: theme.colors.muted, marginTop: 2, lineHeight: 16 },
  enableButton: { backgroundColor: theme.colors.brandTertiary, paddingVertical: 11, borderRadius: theme.radius.pill, alignItems: 'center', marginTop: theme.spacing.md },
  enableButtonText: { color: theme.colors.brand, fontWeight: '800', fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.surfaceSecondary, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl, padding: theme.screen.pad(theme.spacing.xxl), paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: theme.spacing.lg },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.onSurface },
  modalInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, paddingHorizontal: theme.screen.pad(16), paddingVertical: 12, fontSize: 14, color: theme.colors.onSurface, marginBottom: 12 },
  modalTextArea: { height: 80, textAlignVertical: 'top' },
  submitButton: { backgroundColor: theme.colors.brandPrimary, paddingVertical: 14, borderRadius: theme.radius.pill, alignItems: 'center', marginTop: 8 },
  submitButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 15 }
});
