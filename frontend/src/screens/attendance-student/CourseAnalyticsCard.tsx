import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { TrendingUp, ChevronDown, ChevronUp, Target, Sparkles, CheckSquare, XSquare } from 'lucide-react-native';
import type { AttendanceByCourse } from '@/src/types';
import { theme } from '@/src/theme';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';

export default function CourseAnalyticsCard({ course, index }: { course: AttendanceByCourse; index: number }) {
  const [expanded, setExpanded] = useState(false);
  const scaleValue = useSharedValue(0.95);

  useEffect(() => {
    scaleValue.value = withSpring(1, { damping: 15, stiffness: 200 });
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scaleValue.value }],
  }));

  const getAttendanceColor = (pct: number) => {
    if (pct >= 90) return theme.colors.success;
    if (pct >= 75) return theme.colors.brandPrimary;
    if (pct >= 60) return theme.colors.warning;
    return theme.colors.error;
  };

  const getAttendanceStatus = (pct: number) => {
    if (pct >= 90) return 'Excellent';
    if (pct >= 75) return 'Good Standing';
    if (pct >= 60) return 'Needs Improvement';
    return 'At Risk';
  };

  return (
    <Animated.View style={[animatedStyle, { marginBottom: 12 }]}>
      <Pressable
        onPress={() => setExpanded(!expanded)}
        style={styles.courseCard}
       accessibilityLabel={`course.course_name`} accessibilityRole="button">
        <View style={styles.courseCardHeader}>
          <View style={[styles.courseColorBar, { backgroundColor: course.color || theme.colors.brandPrimary }]} />
          <View style={styles.courseInfo}>
            <Text style={styles.courseName} numberOfLines={1}>{course.course_name}</Text>
            <Text style={styles.courseCode}>{course.course_code}</Text>
          </View>
          <View style={styles.courseStats}>
            <View style={[styles.coursePercentageBadge, { backgroundColor: getAttendanceColor(course.percentage) + '20' }]}>
              <Text style={[styles.coursePercentageText, { color: getAttendanceColor(course.percentage) }]}>
                {course.percentage}%
              </Text>
            </View>
            {expanded ? <ChevronUp size={16} color={theme.colors.muted} /> : <ChevronDown size={16} color={theme.colors.muted} />}
          </View>
        </View>

        <View style={styles.courseProgressBar}>
          <View style={[styles.courseProgressFill, {
            width: `${course.percentage}%`,
            backgroundColor: getAttendanceColor(course.percentage)
          }]} />
        </View>

        <View style={styles.courseMetaRow}>
          <Text style={styles.courseMeta}>{getAttendanceStatus(course.percentage)}</Text>
          <Text style={styles.courseMeta}>{course.present}/{course.total} classes</Text>
        </View>

        {course.total > 0 && (
          <View style={[styles.forecastPill, { backgroundColor: course.percentage >= 75 ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)' }]}>
            <Sparkles size={12} color={course.percentage >= 75 ? theme.colors.success : theme.colors.error} />
            <Text style={[styles.forecastPillText, { color: course.percentage >= 75 ? theme.colors.emerald600 : theme.colors.red600 }]}>
              {course.percentage >= 75
                ? `Safe: Can miss ${Math.max(0, Math.floor((course.present - 0.75 * course.total) / 0.75))} lecture(s) safely`
                : `Action: Attend next ${Math.max(1, Math.ceil((0.75 * course.total - course.present) / 0.25))} lecture(s) to reach 75%`}
            </Text>
          </View>
        )}

        {expanded && (
          <View style={styles.courseExpanded}>
            <View style={styles.courseDetailGrid}>
              <View style={styles.courseDetailItem}>
                <CheckSquare size={14} color={theme.colors.success} />
                <Text style={styles.courseDetailLabel}>Present</Text>
                <Text style={styles.courseDetailValue}>{course.present}</Text>
              </View>
              <View style={styles.courseDetailItem}>
                <XSquare size={14} color={theme.colors.error} />
                <Text style={styles.courseDetailLabel}>Absent</Text>
                <Text style={styles.courseDetailValue}>{course.total - course.present}</Text>
              </View>
              <View style={styles.courseDetailItem}>
                <Target size={14} color={theme.colors.brandPrimary} />
                <Text style={styles.courseDetailLabel}>Target</Text>
                <Text style={styles.courseDetailValue}>75%</Text>
              </View>
              <View style={styles.courseDetailItem}>
                <TrendingUp size={14} color={course.percentage >= 75 ? theme.colors.success : theme.colors.error} />
                <Text style={styles.courseDetailLabel}>Status</Text>
                <Text style={[styles.courseDetailValue, { color: course.percentage >= 75 ? theme.colors.success : theme.colors.error }]}>
                  {course.percentage >= 75 ? 'Passing' : 'Failing'}
                </Text>
              </View>
            </View>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  courseCard: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden' },
  courseCardHeader: { flexDirection: 'row', alignItems: 'center', padding: theme.screen.pad(theme.spacing.lg) },
  courseColorBar: { width: 4, height: 40, borderRadius: 2 },
  courseInfo: { flex: 1, marginLeft: 12, minWidth: 0 },
  courseName: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface },
  courseCode: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  courseStats: { alignItems: 'flex-end' },
  coursePercentageBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.sm },
  coursePercentageText: { fontSize: 14, fontWeight: '800' },
  courseProgressBar: { height: 4, backgroundColor: theme.colors.surfaceTertiary, marginHorizontal: theme.spacing.lg },
  courseProgressFill: { height: 4, borderRadius: 2 },
  courseMetaRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingVertical: 8 },
  courseMeta: { fontSize: 11, color: theme.colors.muted },
  forecastPill: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: theme.spacing.lg, marginBottom: 8, paddingHorizontal: theme.screen.pad(10), paddingVertical: 5, borderRadius: theme.radius.sm },
  forecastPillText: { fontSize: 11, fontWeight: '700', flex: 1 },
  courseExpanded: { padding: theme.screen.pad(theme.spacing.lg), borderTopWidth: 1, borderTopColor: theme.colors.slate200 },
  courseDetailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  courseDetailItem: { width: '45%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  courseDetailLabel: { fontSize: 12, color: theme.colors.muted, flex: 1 },
  courseDetailValue: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface }
});
