import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BarChart3, Users, BookOpen, TrendingUp,
  TrendingDown, GraduationCap, Building2, AlertTriangle,
  CheckCircle, Clock, DollarSign, Bus, Shield,
} from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { useFetch } from '@/src/hooks/useFetch';
import { theme } from '@/src/theme';
import { Card, StatCard, SectionTitle, ProgressBar, AsyncView, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';

export default function AnalyticsScreen() {
  const { user } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const isSpecialist = ['accountant', 'librarian', 'warden', 'transport'].includes(user?.role || '');

  const { data: studentData, loading: sLoad, error: sErr, refresh: sRefresh } = useFetch<any>(
    user?.role === 'student' ? '/analytics/dashboard/student' : null,
  );
  const { data: facultyData, loading: fLoad, error: fErr, refresh: fRefresh } = useFetch<any>(
    user?.role === 'faculty' ? '/analytics/faculty' : null,
  );
  const { data: adminData, loading: aLoad, error: aErr, refresh: aRefresh } = useFetch<any>(
    user?.role === 'college_admin' || user?.role === 'super_admin' ? '/analytics/admin' : null,
  );
  const { data: specialistData, loading: spLoad, error: spErr, refresh: spRefresh } = useFetch<any>(
    isSpecialist ? '/dashboard/specialist' : null,
  );

  const loading = sLoad || fLoad || aLoad || spLoad;
  const error = sErr || fErr || aErr || spErr;
  const hasData = !!(studentData || facultyData || adminData || specialistData);
  const onRefresh = async () => {
    setRefreshing(true);
    sRefresh();
    fRefresh();
    aRefresh();
    spRefresh();
    await new Promise(r => setTimeout(r, 800));
    setRefreshing(false);
  };
  const onRetry = () => { sRefresh(); fRefresh(); aRefresh(); spRefresh(); };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
        {/* Header */}
        <PageHeader
          title="Analytics"
          subtitle={
            user?.role === 'student' ? 'Your academic performance'
              : user?.role === 'faculty' ? 'Your courses and classes'
                : user?.role === 'accountant' ? 'Finance & fee ledger analytics'
                  : user?.role === 'librarian' ? 'Catalog & circulation analytics'
                    : user?.role === 'warden' ? 'Hostel occupancy & gate pass telemetry'
                      : user?.role === 'transport' ? 'Fleet capacity & commuter analytics'
                        : 'Institution-wide insights'
          }
          tone="dark"
          gradient={[theme.colors.brand, theme.colors.violet600]}
          testID="analytics-back"
          rightAction={
            <View style={styles.headerIcon}>
              <BarChart3 size={20} color={theme.colors.white} />
            </View>
          }
        />

        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
          showsVerticalScrollIndicator={false}
        >
          <AsyncView
            loading={loading && !hasData}
            error={error}
            onRetry={onRetry}
            empty={!loading && !hasData}
            emptyTitle="No Analytics Available"
            emptySub="Analytics data will appear here once you have activity."
            emptyIcon={<BarChart3 size={48} color={theme.colors.muted} />}
          >
          {/* Student Analytics */}
          {user?.role === 'student' && studentData && (
            <>
              <View style={styles.ringRow}>
                <View style={styles.ringCard}>
                  <Text style={styles.ringValue}>{studentData.attendance || 0}%</Text>
                  <ProgressBar value={studentData.attendance || 0} height={6} label="Attendance" showPct />
                </View>
                <View style={styles.ringCard}>
                  <Text style={[styles.ringValue, { color: theme.colors.violet500 }]}>{studentData.cgpa || 0}</Text>
                  <ProgressBar value={(studentData.cgpa || 0) * 10} max={100} height={6} label="CGPA" color={theme.colors.violet500} showPct />
                </View>
              </View>

              <SectionTitle title="Performance" />
              <View style={styles.statRow}>
                <StatCard label="Avg Marks" value={studentData.avg_marks || 0} color={theme.colors.sky500} icon={<BarChart3 size={18} color={theme.colors.sky500} />} />
                <StatCard label="Books" value={studentData.books_issued || 0} color={theme.colors.violet500} icon={<BookOpen size={18} color={theme.colors.violet500} />} />
              </View>

              <View style={styles.statRow}>
                <StatCard label="Overdue Books" value={studentData.overdue_books || 0} color={theme.colors.error} icon={<AlertTriangle size={18} color={theme.colors.error} />} />
                <StatCard label="Grievances" value={studentData.open_grievances || 0} color={theme.colors.warning} icon={<Clock size={18} color={theme.colors.warning} />} />
              </View>

              {studentData.attendance_by_course?.length > 0 && (
                <>
                  <SectionTitle title="Attendance by Course" />
                  <Card style={{ marginHorizontal: 0 }}>
                    {studentData.attendance_by_course.map((c: any, i: number) => (
                      <View key={i} style={{ marginBottom: 12 }}>
                        <ProgressBar
                          value={c.percentage}
                          height={8}
                          label={`${c.code} — ${c.course}`}
                          showPct
                          color={c.percentage >= 75 ? theme.colors.success : c.percentage >= 60 ? theme.colors.warning : theme.colors.error}
                        />
                      </View>
                    ))}
                  </Card>
                </>
              )}
            </>
          )}

          {/* Faculty Analytics */}
          {user?.role === 'faculty' && facultyData && (
            <>
              <SectionTitle title="Faculty Overview" />
              <View style={styles.statRow}>
                <StatCard label="Courses" value={facultyData.total_courses || 0} color={theme.colors.sky500} icon={<BookOpen size={18} color={theme.colors.sky500} />} />
                <StatCard label="Students" value={facultyData.total_students || 0} color={theme.colors.success} icon={<Users size={18} color={theme.colors.success} />} />
              </View>
              <View style={styles.statRow}>
                <StatCard label="Assignments" value={facultyData.total_assignments || 0} color={theme.colors.violet500} icon={<GraduationCap size={18} color={theme.colors.violet500} />} />
                <StatCard label="Submissions" value={facultyData.total_submissions || 0} color={theme.colors.warning} icon={<CheckCircle size={18} color={theme.colors.warning} />} />
              </View>
              <View style={styles.statRow}>
                <StatCard label="Total Classes" value={facultyData.total_classes || 0} color={theme.colors.cyan500} icon={<Clock size={18} color={theme.colors.cyan500} />} />
              </View>

              {facultyData.courses?.length > 0 && (
                <>
                  <SectionTitle title="Your Courses" />
                  {facultyData.courses.map((c: any, i: number) => (
                    <Card key={i} style={{ marginBottom: 8, marginHorizontal: 0 }}>
                      <View style={styles.courseRow}>
                        <View style={[styles.courseDot, { backgroundColor: c.color || theme.colors.sky500 }]} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.courseName}>{c.name}</Text>
                          <Text style={styles.courseCode}>{c.code} • {c.credits} credits</Text>
                        </View>
                      </View>
                    </Card>
                  ))}
                </>
              )}
            </>
          )}

          {/* Admin Analytics */}
          {(user?.role === 'college_admin' || user?.role === 'super_admin') && adminData && (
            <>
              <SectionTitle title="Institution Overview" />
              <View style={styles.statRow}>
                <StatCard label="Students" value={adminData.students || 0} color={theme.colors.sky500} icon={<Users size={18} color={theme.colors.sky500} />} />
                <StatCard label="Faculty" value={adminData.faculty || 0} color={theme.colors.success} icon={<GraduationCap size={18} color={theme.colors.success} />} />
              </View>
              <View style={styles.statRow}>
                <StatCard label="Courses" value={adminData.courses || 0} color={theme.colors.violet500} icon={<BookOpen size={18} color={theme.colors.violet500} />} />
                <StatCard label="Colleges" value={adminData.colleges || 0} color={theme.colors.cyan500} icon={<Building2 size={18} color={theme.colors.cyan500} />} />
              </View>

              <SectionTitle title="Operations" />
              <View style={styles.statRow}>
                <StatCard label="Books" value={adminData.books || 0} color={theme.colors.warning} icon={<BookOpen size={18} color={theme.colors.warning} />} />
                <StatCard label="Issued" value={adminData.books_issued || 0} color={theme.colors.error} icon={<TrendingDown size={18} color={theme.colors.error} />} />
              </View>
              <View style={styles.statRow}>
                <StatCard label="Hostel Occupants" value={adminData.hostel_occupants || 0} color={theme.colors.violet500} icon={<Building2 size={18} color={theme.colors.violet500} />} />
                <StatCard label="Pending Fees" value={adminData.pending_fees || 0} color={theme.colors.error} icon={<DollarSign size={18} color={theme.colors.error} />} />
              </View>

              <Card style={{ marginHorizontal: 0, marginTop: 8 }}>
                <View style={styles.metricRow}>
                  <Text style={styles.metricLabel}>Attendance Rate</Text>
                  <Text style={styles.metricValue}>{adminData.attendance_rate || 0}%</Text>
                </View>
                <ProgressBar value={adminData.attendance_rate || 0} height={8} showPct color={theme.colors.success} />
                <View style={[styles.metricRow, { marginTop: 16 }]}>
                  <Text style={styles.metricLabel}>Student:Faculty Ratio</Text>
                  <Text style={styles.metricValue}>{adminData.student_faculty_ratio || 0}:1</Text>
                </View>
              </Card>

              {adminData.open_grievances > 0 && (
                <Card style={{ marginHorizontal: 0, marginTop: 8, borderColor: theme.colors.amber100 }}>
                  <View style={styles.alertRow}>
                    <AlertTriangle size={18} color={theme.colors.warning} />
                    <Text style={styles.alertText}>{adminData.open_grievances} open grievances need attention</Text>
                  </View>
                </Card>
              )}
            </>
          )}

          {/* Specialist Role Analytics */}
          {isSpecialist && specialistData?.kpis && (
            <>
              {user?.role === 'accountant' && (
                <>
                  <SectionTitle title="Revenue & Fee Collection" />
                  <View style={styles.statRow}>
                    <StatCard label="Invoiced" value={`₹${specialistData.kpis.invoiced || 0}`} color={theme.colors.sky500} icon={<DollarSign size={18} color={theme.colors.sky500} />} />
                    <StatCard label="Collected" value={`₹${specialistData.kpis.collected || 0}`} color={theme.colors.success} icon={<CheckCircle size={18} color={theme.colors.success} />} />
                  </View>
                  <View style={styles.statRow}>
                    <StatCard label="Pending Dues" value={`₹${specialistData.kpis.pending || 0}`} color={theme.colors.warning} icon={<Clock size={18} color={theme.colors.warning} />} />
                    <StatCard label="Overdue Cases" value={specialistData.kpis.overdueCount || 0} color={theme.colors.error} icon={<AlertTriangle size={18} color={theme.colors.error} />} />
                  </View>
                  <Card style={{ marginHorizontal: 0, marginTop: 8 }}>
                    <View style={styles.metricRow}>
                      <Text style={styles.metricLabel}>Collection Rate</Text>
                      <Text style={styles.metricValue}>{specialistData.kpis.collectionRate || 0}%</Text>
                    </View>
                    <ProgressBar value={specialistData.kpis.collectionRate || 0} height={8} showPct color={theme.colors.success} />
                    <View style={[styles.metricRow, { marginTop: 14 }]}>
                      <Text style={styles.metricLabel}>Active Fee Structures</Text>
                      <Text style={styles.metricValue}>{specialistData.kpis.activeStructures || 0}</Text>
                    </View>
                    <View style={styles.metricRow}>
                      <Text style={styles.metricLabel}>Open Fee Tickets</Text>
                      <Text style={styles.metricValue}>{specialistData.kpis.openFeeTickets || 0}</Text>
                    </View>
                  </Card>
                </>
              )}

              {user?.role === 'librarian' && (
                <>
                  <SectionTitle title="Catalog & Circulation Metrics" />
                  <View style={styles.statRow}>
                    <StatCard label="Book Titles" value={specialistData.kpis.totalTitles || 0} color={theme.colors.brandPrimary} icon={<BookOpen size={18} color={theme.colors.brandPrimary} />} />
                    <StatCard label="Available Copies" value={specialistData.kpis.availableCopies || 0} color={theme.colors.success} icon={<CheckCircle size={18} color={theme.colors.success} />} />
                  </View>
                  <View style={styles.statRow}>
                    <StatCard label="Active Loans" value={specialistData.kpis.activeLoans || 0} color={theme.colors.info} icon={<TrendingUp size={18} color={theme.colors.info} />} />
                    <StatCard label="Overdue Books" value={specialistData.kpis.overdueCount || 0} color={theme.colors.error} icon={<AlertTriangle size={18} color={theme.colors.error} />} />
                  </View>
                  <Card style={{ marginHorizontal: 0, marginTop: 8 }}>
                    <View style={styles.metricRow}>
                      <Text style={styles.metricLabel}>Pending Reservations</Text>
                      <Text style={styles.metricValue}>{specialistData.kpis.reservations || 0}</Text>
                    </View>
                    <View style={styles.metricRow}>
                      <Text style={styles.metricLabel}>Fine Collected</Text>
                      <Text style={styles.metricValue}>₹{specialistData.kpis.fineCollected || 0}</Text>
                    </View>
                    <View style={styles.metricRow}>
                      <Text style={styles.metricLabel}>Pending Fines</Text>
                      <Text style={styles.metricValue}>₹{specialistData.kpis.finePending || 0}</Text>
                    </View>
                  </Card>
                </>
              )}

              {user?.role === 'warden' && (
                <>
                  <SectionTitle title="Hostel Occupancy & Gate Security" />
                  <View style={styles.statRow}>
                    <StatCard label="Hostels" value={specialistData.kpis.hostels || 0} color={theme.colors.brandPrimary} icon={<Building2 size={18} color={theme.colors.brandPrimary} />} />
                    <StatCard label="Vacant Beds" value={specialistData.kpis.vacantBeds || 0} color={theme.colors.success} icon={<CheckCircle size={18} color={theme.colors.success} />} />
                  </View>
                  <View style={styles.statRow}>
                    <StatCard label="Pending Passes" value={specialistData.kpis.pendingOutpasses || 0} color={theme.colors.warning} icon={<Shield size={18} color={theme.colors.warning} />} />
                    <StatCard label="Visitors Inside" value={specialistData.kpis.visitorsInside || 0} color={theme.colors.info} icon={<Users size={18} color={theme.colors.info} />} />
                  </View>
                  <Card style={{ marginHorizontal: 0, marginTop: 8 }}>
                    <View style={styles.metricRow}>
                      <Text style={styles.metricLabel}>Bed Occupancy</Text>
                      <Text style={styles.metricValue}>
                        {specialistData.kpis.occupiedBeds || 0} / {specialistData.kpis.totalBeds || 0}
                      </Text>
                    </View>
                    <ProgressBar
                      value={specialistData.kpis.totalBeds ? Math.round(((specialistData.kpis.occupiedBeds || 0) / specialistData.kpis.totalBeds) * 100) : 0}
                      height={8}
                      showPct
                      color={theme.colors.brandPrimary}
                    />
                    <View style={[styles.metricRow, { marginTop: 14 }]}>
                      <Text style={styles.metricLabel}>Open Hostel Tickets</Text>
                      <Text style={styles.metricValue}>{specialistData.kpis.openHostelTickets || 0}</Text>
                    </View>
                  </Card>
                </>
              )}

              {user?.role === 'transport' && (
                <>
                  <SectionTitle title="Fleet & Commuter Telemetry" />
                  <View style={styles.statRow}>
                    <StatCard label="Total Routes" value={specialistData.kpis.totalRoutes || 0} color={theme.colors.brandPrimary} icon={<Bus size={18} color={theme.colors.brandPrimary} />} />
                    <StatCard label="Live Fleet" value={specialistData.kpis.liveFleet || 0} color={theme.colors.success} icon={<CheckCircle size={18} color={theme.colors.success} />} />
                  </View>
                  <View style={styles.statRow}>
                    <StatCard label="Active Commuters" value={specialistData.kpis.totalCommuters || 0} color={theme.colors.info} icon={<Users size={18} color={theme.colors.info} />} />
                    <StatCard label="Active Passes" value={specialistData.kpis.activePasses || 0} color={theme.colors.violet500} icon={<TrendingUp size={18} color={theme.colors.violet500} />} />
                  </View>
                  <Card style={{ marginHorizontal: 0, marginTop: 8 }}>
                    <View style={styles.metricRow}>
                      <Text style={styles.metricLabel}>Seat Utilization</Text>
                      <Text style={styles.metricValue}>
                        {specialistData.kpis.totalCommuters || 0} / {specialistData.kpis.totalCapacity || 0}
                      </Text>
                    </View>
                    <ProgressBar
                      value={specialistData.kpis.totalCapacity ? Math.round(((specialistData.kpis.totalCommuters || 0) / specialistData.kpis.totalCapacity) * 100) : 0}
                      height={8}
                      showPct
                      color={theme.colors.emerald700}
                    />
                    <View style={[styles.metricRow, { marginTop: 14 }]}>
                      <Text style={styles.metricLabel}>Open Transport Tickets</Text>
                      <Text style={styles.metricValue}>{specialistData.kpis.openTransportTickets || 0}</Text>
                    </View>
                  </Card>
                </>
              )}
            </>
          )}
          </AsyncView>
        </ScrollView>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.bg },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: theme.screen.pad(16), paddingBottom: 40 },

  ringRow: { flexDirection: 'row', gap: 12, marginBottom: 8 },
  ringCard: {
    flex: 1,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(16),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  ringValue: { color: theme.colors.sky500, fontSize: 28, fontWeight: '900', marginBottom: 8 },

  statRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },

  courseRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  courseDot: { width: 8, height: 8, borderRadius: 4 },
  courseName: { color: theme.colors.onSurface, fontSize: 14, fontWeight: '700' },
  courseCode: { color: theme.colors.muted, fontSize: 11, marginTop: 2 },

  metricRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  metricLabel: { color: theme.colors.muted, fontSize: 13, fontWeight: '600' },
  metricValue: { color: theme.colors.onSurface, fontSize: 16, fontWeight: '800' },

  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  alertText: { color: theme.colors.warning, fontSize: 13, fontWeight: '600', flex: 1 },
});
