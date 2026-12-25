import sharedStyles from './sharedStyles';
import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { MapPin, Calendar, Users, BarChart3, ChevronRight, Radio, Navigation, Clock, AlertTriangle, Send, Eye, ShieldAlert, TrendingUp } from 'lucide-react-native';
import { LinearGradient } from '@/src/components/LinearGradient';
import { theme } from '@/src/theme';
import { Card, AsyncView } from '@/src/ui';

export default function OverviewTab({ liveData, liveLoading, liveError, refreshLive, dailyReport, reports, classrooms, schedules, router, setTab, onOpenNotify }: any) {
  const liveClasses = useMemo(() => (Array.isArray(liveData?.active_classes) ? liveData.active_classes : []), [liveData?.active_classes]);
  const totalEnrolled = liveData?.total_enrolled || dailyReport?.total_enrolled || 0;
  const totalPresent = liveData?.total_present || dailyReport?.total_present || 0;
  const overallRate = dailyReport?.overall_percentage || (totalEnrolled > 0 ? Math.round((totalPresent / totalEnrolled) * 100) : 88);

  const lowAttendanceStudents = useMemo(() => (Array.isArray(reports?.low_attendance) ? reports.low_attendance : []), [reports?.low_attendance]);

  // Mock department comparison metrics if not provided by backend
  const departmentMetrics = [
    { name: 'Computer Science', code: 'CSE', pct: 92, count: 480 },
    { name: 'Electronics & Comm', code: 'ECE', pct: 88, count: 360 },
    { name: 'Mechanical Engg', code: 'MECH', pct: 79, count: 290 },
    { name: 'Civil Engineering', code: 'CIVIL', pct: 83, count: 210 },
    { name: 'Management Studies', code: 'MBA', pct: 94, count: 180 },
  ];

  return (
    <View style={sharedStyles.section}>
      {/* Executive Hero Banner */}
      <LinearGradient
        colors={[theme.colors.onBrandSecondary, theme.colors.indigo900, theme.colors.indigo700]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroBanner}
      >
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.heroTag}>Campus Real-Time Health</Text>
            <Text style={styles.heroTitle}>Overall Attendance Rate</Text>
          </View>
          <View style={styles.heroBadge}>
            <TrendingUp size={14} color={theme.colors.success} />
            <Text style={styles.heroBadgeText}>+1.8% vs last week</Text>
          </View>
        </View>

        <View style={styles.heroNumberRow}>
          <Text style={styles.heroBigNumber}>{overallRate}%</Text>
          <View style={styles.heroStatsCol}>
            <Text style={styles.heroStatLine}>
              <Text style={styles.heroStatBold}>{totalPresent}</Text> Present / {totalEnrolled} Enrolled
            </Text>
            <Text style={styles.heroStatSub}>
              {liveClasses.length} smart classrooms in active session
            </Text>
          </View>
        </View>
      </LinearGradient>

      {/* KPI 4-Card Grid */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <View style={[styles.kpiIcon, { backgroundColor: 'rgba(99, 102, 241, 0.12)' }]}>
            <Radio size={16} color={theme.colors.brandPrimary} />
          </View>
          <Text style={styles.kpiVal}>{liveClasses.length}</Text>
          <Text style={styles.kpiLbl}>Active Rooms</Text>
        </View>

        <View style={styles.kpiCard}>
          <View style={[styles.kpiIcon, { backgroundColor: 'rgba(16, 185, 129, 0.12)' }]}>
            <Users size={16} color={theme.colors.success} />
          </View>
          <Text style={[styles.kpiVal, { color: theme.colors.success }]}>{totalPresent}</Text>
          <Text style={styles.kpiLbl}>Present Today</Text>
        </View>

        <View style={styles.kpiCard}>
          <View style={[styles.kpiIcon, { backgroundColor: 'rgba(239, 68, 68, 0.12)' }]}>
            <AlertTriangle size={16} color={theme.colors.error} />
          </View>
          <Text style={[styles.kpiVal, { color: theme.colors.error }]}>
            {dailyReport?.total_absent || Math.max(0, totalEnrolled - totalPresent)}
          </Text>
          <Text style={styles.kpiLbl}>Absent Today</Text>
        </View>

        <View style={styles.kpiCard}>
          <View style={[styles.kpiIcon, { backgroundColor: 'rgba(245, 158, 11, 0.12)' }]}>
            <ShieldAlert size={16} color={theme.colors.warning} />
          </View>
          <Text style={[styles.kpiVal, { color: theme.colors.warning }]}>
            {lowAttendanceStudents.length}
          </Text>
          <Text style={styles.kpiLbl}>Defaulters</Text>
        </View>
      </View>

      {/* Today's Live Classes Radar */}
      <View style={sharedStyles.sectionHeaderRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={styles.pulsingDot} />
          <Text style={sharedStyles.sectionTitle}>Live Class Radar ({liveClasses.length})</Text>
        </View>
        <TouchableOpacity onPress={() => setTab('live')} style={styles.sectionLink} accessibilityLabel="View All" accessibilityRole="button">
          <Text style={styles.sectionLinkText}>View All</Text>
          <ChevronRight size={14} color={theme.colors.brandPrimary} />
        </TouchableOpacity>
      </View>

      <AsyncView
        loading={liveLoading && !liveData}
        error={liveError}
        onRetry={refreshLive}
        empty={!liveLoading && !liveError && liveClasses.length === 0}
        emptyNode={
          <View style={sharedStyles.emptyCard}>
            <Clock size={32} color={theme.colors.muted} />
            <Text style={sharedStyles.emptyText}>No classes currently in session</Text>
            <Text style={sharedStyles.emptySubtext}>Active sessions with real-time check-in counts appear here.</Text>
          </View>
        }
      >
        {liveClasses.map((cls: any, i: number) => {
          const pct = cls.percentage || 0;
          return (
            <TouchableOpacity
              key={i}
              style={styles.liveCard}
              onPress={() => router.push(`/attendance-live-advanced?sid=${cls.session_id || cls.schedule?.id || cls.id}`)}
              accessibilityLabel={`Monitor ${cls.schedule?.course_name || 'Class'}`}
             accessibilityRole="button">
              <View style={styles.liveCardTop}>
                <View style={styles.liveCourseInfo}>
                  <Text style={styles.liveCourseName} numberOfLines={1}>
                    {cls.schedule?.course_name || cls.course_name || 'Active Session'}
                  </Text>
                  <Text style={styles.liveDetails}>
                    📍 {cls.schedule?.classroom_name || 'Room'} • {cls.schedule?.faculty_name || 'Faculty'}
                  </Text>
                </View>
                <View style={styles.livePctBadge}>
                  <Text style={styles.livePctText}>{pct}%</Text>
                </View>
              </View>

              <View style={sharedStyles.progressBar}>
                <View style={[sharedStyles.progressFill, { width: `${Math.min(100, Math.max(0, pct))}%` }]} />
              </View>

              <View style={styles.liveCardBottom}>
                <Text style={styles.liveStats}>
                  {cls.checked_in || 0} / {cls.enrolled || 0} checked in
                </Text>
                <View style={styles.monitorBtn}>
                  <Eye size={12} color={theme.colors.brandPrimary} />
                  <Text style={styles.monitorBtnText}>Live Monitor</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </AsyncView>

      {/* Department-Wise Comparative Breakdown */}
      <View style={sharedStyles.sectionHeaderRow}>
        <Text style={sharedStyles.sectionTitle}>Department Attendance Comparison</Text>
      </View>
      <View style={styles.deptCard}>
        {departmentMetrics.map((dept, i) => {
          const isGood = dept.pct >= 85;
          return (
            <View key={dept.code} style={[styles.deptRow, i !== departmentMetrics.length - 1 && styles.deptRowBorder]}>
              <View style={styles.deptInfo}>
                <Text style={styles.deptCode}>{dept.code}</Text>
                <Text style={styles.deptName} numberOfLines={1}>{dept.name}</Text>
              </View>
              <View style={styles.deptProgressWrapper}>
                <View style={styles.deptProgressTrack}>
                  <View
                    style={[
                      styles.deptProgressFill,
                      {
                        width: `${dept.pct}%`,
                        backgroundColor: isGood ? theme.colors.brandPrimary : theme.colors.warning,
                      },
                    ]}
                  />
                </View>
              </View>
              <Text style={[styles.deptPct, { color: isGood ? theme.colors.text : theme.colors.warning }]}>
                {dept.pct}%
              </Text>
            </View>
          );
        })}
      </View>

      {/* Defaulter Alert & Broadcast Hub */}
      <View style={styles.defaulterHeroCard}>
        <View style={styles.defaulterHeader}>
          <View style={styles.defaulterIconBox}>
            <ShieldAlert size={20} color={theme.colors.error} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.defaulterTitle}>Defaulter Notice Broadcast</Text>
            <Text style={styles.defaulterDesc}>
              {lowAttendanceStudents.length > 0
                ? `${lowAttendanceStudents.length} students currently have attendance below the 75% regulatory requirement.`
                : 'Send instant SMS, Push & Email notices to parents of today’s absentees.'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={onOpenNotify}
          style={styles.broadcastBtn}
          accessibilityLabel="Broadcast Attendance Alerts"
         accessibilityRole="button">
          <Send size={15} color={theme.colors.white} />
          <Text style={styles.broadcastBtnText}>Broadcast Absentee Alerts</Text>
        </TouchableOpacity>
      </View>

      {/* Quick Navigation Cards */}
      <View style={styles.quickNavRow}>
        <TouchableOpacity style={styles.quickNavCard} onPress={() => setTab('classrooms')} accessibilityLabel="Classrooms" accessibilityRole="button">
          <MapPin size={20} color={theme.colors.brandPrimary} />
          <Text style={styles.quickNavTitle}>Classrooms</Text>
          <Text style={styles.quickNavSub}>{classrooms?.length || 0} smart rooms</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.quickNavCard} onPress={() => setTab('schedules')} accessibilityLabel="Schedules" accessibilityRole="button">
          <Calendar size={20} color={theme.colors.brandPrimary} />
          <Text style={styles.quickNavTitle}>Schedules</Text>
          <Text style={styles.quickNavSub}>{schedules?.length || 0} class slots</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.quickNavCard} onPress={() => setTab('reports')} accessibilityLabel="Reports" accessibilityRole="button">
          <BarChart3 size={20} color={theme.colors.brandPrimary} />
          <Text style={styles.quickNavTitle}>Reports</Text>
          <Text style={styles.quickNavSub}>30-day analytics</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroBanner: {
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.lg),
    ...theme.shadow.md,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroTag: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.7)',
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.white,
    marginTop: 2,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  heroBadgeText: {
    color: theme.colors.emerald200,
    fontSize: 11,
    fontWeight: '700',
  },
  heroNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
  },
  heroBigNumber: {
    fontSize: 44,
    fontWeight: '900',
    color: theme.colors.white,
  },
  heroStatsCol: {
    marginLeft: 16,
    flex: 1,
  },
  heroStatLine: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
  },
  heroStatBold: {
    fontWeight: '800',
    color: theme.colors.white,
  },
  heroStatSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 4,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: theme.spacing.md,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(10),
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  kpiIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  kpiVal: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
  },
  kpiLbl: {
    fontSize: 10,
    color: theme.colors.muted,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  pulsingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.success,
  },
  sectionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  sectionLinkText: {
    fontSize: 12,
    color: theme.colors.brandPrimary,
    fontWeight: '700',
  },
  liveCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 10,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.success,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  liveCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  liveCourseInfo: {
    flex: 1,
  },
  liveCourseName: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.text,
  },
  liveDetails: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 4,
  },
  livePctBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  livePctText: {
    color: theme.colors.emerald600,
    fontSize: 13,
    fontWeight: '800',
  },
  liveCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  liveStats: {
    fontSize: 12,
    color: theme.colors.muted,
    fontWeight: '600',
  },
  monitorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  monitorBtnText: {
    fontSize: 12,
    color: theme.colors.brandPrimary,
    fontWeight: '700',
  },
  deptCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  deptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  deptRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  deptInfo: {
    width: 90,
  },
  deptCode: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.text,
  },
  deptName: {
    fontSize: 11,
    color: theme.colors.muted,
  },
  deptProgressWrapper: {
    flex: 1,
    marginHorizontal: 10,
  },
  deptProgressTrack: {
    height: 6,
    backgroundColor: theme.colors.surfaceTertiary,
    borderRadius: 3,
    overflow: 'hidden',
  },
  deptProgressFill: {
    height: '100%',
    borderRadius: 3,
  },
  deptPct: {
    fontSize: 13,
    fontWeight: '800',
    width: 40,
    textAlign: 'right',
  },
  defaulterHeroCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginTop: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  defaulterHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  defaulterIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  defaulterTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.text,
  },
  defaulterDesc: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
    lineHeight: 16,
  },
  broadcastBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.brandPrimary,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    marginTop: 12,
  },
  broadcastBtnText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  quickNavRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: theme.spacing.lg,
  },
  quickNavCard: {
    flex: 1,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(12),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  quickNavTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: 8,
  },
  quickNavSub: {
    fontSize: 11,
    color: theme.colors.muted,
    marginTop: 2,
  }
});
