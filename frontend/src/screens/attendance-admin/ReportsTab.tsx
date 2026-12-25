import sharedStyles from './sharedStyles';
import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import { AsyncView } from '@/src/ui';

export default function ReportsTab({ reports, loading, error, onRetry }: any) {
  const lowAtt = useMemo(() => (Array.isArray(reports?.low_attendance) ? reports.low_attendance : []), [reports?.low_attendance]);
  const courses = useMemo(() => (Array.isArray(reports?.by_course) ? reports.by_course : []), [reports?.by_course]);
  const patterns = useMemo(() => (Array.isArray(reports?.patterns) ? reports.patterns : []), [reports?.patterns]);

  return (
    <AsyncView loading={loading && !reports} error={error} onRetry={onRetry}>
      {reports && (
        <View style={sharedStyles.section}>
          <Text style={sharedStyles.sectionTitle}>Attendance Analytics (Last {reports.period_days || 30} Days)</Text>

          <View style={styles.analyticsCard}>
            <Text style={styles.analyticsBigNumber}>{reports.overall_percentage || 0}%</Text>
            <Text style={styles.analyticsSubtext}>Campus-wide Attendance Average</Text>
            <Text style={styles.analyticsDetail}>
              {reports.total_sessions || 0} total sessions logged • {reports.total_students || 0} students monitored
            </Text>
          </View>

          {lowAtt.length > 0 && (
            <View style={styles.lowAttCard}>
              <Text style={styles.lowAttTitle}>
                ⚠️ Regulatory Defaulter List ({lowAtt.length} students &lt; 75%)
              </Text>
              {lowAtt.slice(0, 6).map((s: any, i: number) => (
                <View key={i} style={styles.lowAttRow}>
                  <Text style={styles.lowAttName}>{s.student_name || 'Student'}</Text>
                  <Text style={styles.lowAttPct}>{s.percentage}%</Text>
                </View>
              ))}
              {lowAtt.length > 6 && (
                <Text style={styles.lowAttMore}>+{lowAtt.length - 6} more students in defaulter list</Text>
              )}
            </View>
          )}

          {courses.length > 0 && (
            <View style={styles.courseReportCard}>
              <Text style={styles.courseReportTitle}>Course-wise Attendance Breakdown</Text>
              {courses.map((c: any, i: number) => (
                <View key={i} style={styles.courseReportRow}>
                  <View style={styles.courseReportInfo}>
                    <View style={[styles.courseDot, { backgroundColor: c.color || theme.colors.brandPrimary }]} />
                    <Text style={styles.courseReportName} numberOfLines={1}>{c.course_code || c.course_name}</Text>
                  </View>
                  <View style={styles.courseReportBar}>
                    <View
                      style={[
                        styles.courseReportFill,
                        { width: `${c.percentage}%`, backgroundColor: c.color || theme.colors.brandPrimary },
                      ]}
                    />
                  </View>
                  <Text style={styles.courseReportPct}>{c.percentage}%</Text>
                </View>
              ))}
            </View>
          )}

          {patterns.length > 0 && (
            <View style={styles.patternCard}>
              <Text style={styles.patternTitle}>AI Attendance Anomaly Detection</Text>
              {patterns.map((p: any, i: number) => (
                <View key={i} style={styles.patternItem}>
                  <Text
                    style={[
                      styles.patternBadge,
                      {
                        backgroundColor: p.severity === 'high' ? theme.colors.red100 : theme.colors.amber100,
                        color: p.severity === 'high' ? theme.colors.red600 : theme.colors.amber600,
                      },
                    ]}
                  >
                    {(p.severity || 'INFO').toUpperCase()}
                  </Text>
                  <Text style={styles.patternDesc}>{p.description}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </AsyncView>
  );
}

const styles = StyleSheet.create({
  analyticsCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.xl),
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  analyticsBigNumber: {
    fontSize: 48,
    fontWeight: '900',
    color: theme.colors.brandPrimary,
  },
  analyticsSubtext: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
    marginTop: 4,
  },
  analyticsDetail: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 4,
  },
  lowAttCard: {
    backgroundColor: theme.colors.red50,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.red200,
  },
  lowAttTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.red600,
    marginBottom: 8,
  },
  lowAttRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.red200,
  },
  lowAttName: {
    fontSize: 13,
    color: theme.colors.red800,
    fontWeight: '600',
  },
  lowAttPct: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.red600,
  },
  lowAttMore: {
    fontSize: 11,
    color: theme.colors.red600,
    marginTop: 6,
    textAlign: 'center',
    fontWeight: '600',
  },
  courseReportCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  courseReportTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 12,
  },
  courseReportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  courseReportInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 80,
  },
  courseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  courseReportName: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.text,
    flexShrink: 1,
  },
  courseReportBar: {
    flex: 1,
    height: 6,
    backgroundColor: theme.colors.surfaceTertiary,
    borderRadius: 3,
    marginHorizontal: 8,
    overflow: 'hidden',
  },
  courseReportFill: {
    height: '100%',
    borderRadius: 3,
  },
  courseReportPct: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.text,
    width: 40,
    textAlign: 'right',
  },
  patternCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  patternTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 10,
  },
  patternItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  patternBadge: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: theme.screen.pad(6),
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
    marginRight: 8,
  },
  patternDesc: {
    fontSize: 12,
    color: theme.colors.text,
    flex: 1,
  }
});
