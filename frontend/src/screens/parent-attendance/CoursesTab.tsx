import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { AsyncView } from '@/src/ui';

export default function CoursesTab({
  attData, attError, attLoading, byCourse, refreshAtt, setSelectedCourseId,
  setShowLeaveModal,
}: any) {
  return (
            <View style={sharedStyles.tabContent}>
              <Text style={sharedStyles.sectionTitle}>Course-by-Course Attendance</Text>
              <AsyncView
                loading={attLoading && !attData}
                error={attError}
                onRetry={refreshAtt}
                empty={!attLoading && !attError && byCourse.length === 0}
                emptyNode={
                  <View style={sharedStyles.emptyCard}>
                    <BookOpen size={28} color={theme.colors.muted} />
                    <Text style={sharedStyles.emptyCardTitle}>No Enrolled Courses Found</Text>
                    <Text style={sharedStyles.emptyCardSub}>Course statistics will appear once attendance is logged.</Text>
                  </View>
                }
              >
                {byCourse.map((c: any, i: any) => {
                  const safe = c.percentage >= 75;
                  return (
                    <View key={c.course_id || i} style={styles.courseItemCard}>
                      <View style={styles.courseHeader}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.courseName}>{c.course_name}</Text>
                          <Text style={styles.courseSub}>
                            {c.present} attended of {c.total} classes
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.coursePctBadge,
                            { backgroundColor: safe ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.coursePctText,
                              { color: safe ? theme.colors.success : theme.colors.error },
                            ]}
                          >
                            {c.percentage}%
                          </Text>
                        </View>
                      </View>

                      {/* Progress Track */}
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.min(100, Math.max(0, c.percentage))}%`,
                              backgroundColor: safe ? theme.colors.success : theme.colors.error,
                            },
                          ]}
                        />
                      </View>

                      <View style={styles.courseFooter}>
                        <Text style={[styles.courseEligibility, { color: safe ? theme.colors.success : theme.colors.error }]}>
                          {safe ? '✓ Exam Eligible' : '⚠ Shortage Warning'}
                        </Text>
                        <Pressable
                          onPress={() => {
                            setSelectedCourseId(c.course_id);
                            setShowLeaveModal(true);
                          }}
                          style={styles.courseExcuseBtn}
                         accessibilityLabel="Submit Excuse" accessibilityRole="button">
                          <Text style={styles.courseExcuseBtnText}>Submit Excuse</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  courseItemCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  courseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  courseName: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.text,
  },
  courseSub: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  coursePctBadge: {
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  coursePctText: {
    fontSize: 14,
    fontWeight: '800',
  },
  progressTrack: {
    height: 6,
    backgroundColor: theme.colors.surfaceTertiary,
    borderRadius: 3,
    marginTop: 12,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  courseFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  courseEligibility: {
    fontSize: 12,
    fontWeight: '700',
  },
  courseExcuseBtn: {
    paddingVertical: 4,
    paddingHorizontal: theme.screen.pad(8),
  },
  courseExcuseBtnText: {
    color: theme.colors.brandPrimary,
    fontSize: 12,
    fontWeight: '700',
  }
});
