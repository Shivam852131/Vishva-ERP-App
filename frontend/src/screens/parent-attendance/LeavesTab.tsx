import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { FileText, Plus } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { AsyncView } from '@/src/ui';

export default function LeavesTab({
  leaveRequests, leavesError, leavesLoading, refreshLeaves, setShowLeaveModal,
}: any) {
  return (
            <View style={sharedStyles.tabContent}>
              <View style={sharedStyles.sectionHeader}>
                <Text style={sharedStyles.sectionTitle}>Submitted Leave Requests</Text>
                <Pressable
                  onPress={() => setShowLeaveModal(true)}
                  style={styles.smallAddBtn}
                 accessibilityLabel="New Request" accessibilityRole="button">
                  <Plus size={14} color={theme.colors.brand} />
                  <Text style={styles.smallAddBtnText}>New Request</Text>
                </Pressable>
              </View>

              <AsyncView
                loading={leavesLoading && !leaveRequests}
                error={leavesError}
                onRetry={refreshLeaves}
                empty={!leavesLoading && !leavesError && (!leaveRequests || leaveRequests.length === 0)}
                emptyNode={
                  <View style={sharedStyles.emptyCard}>
                    <FileText size={28} color={theme.colors.muted} />
                    <Text style={sharedStyles.emptyCardTitle}>No Leave Requests</Text>
                    <Text style={sharedStyles.emptyCardSub}>
                      Submit a formal medical or personal leave request for your ward to notify faculty.
                    </Text>
                  </View>
                }
              >
                {(leaveRequests || []).map((l: any, i: any) => (
                  <View key={l.id || i} style={styles.leaveCard}>
                    <View style={styles.leaveCardTop}>
                      <Text style={styles.leaveDate}>For Date: {l.date}</Text>
                      <View
                        style={[
                          styles.leaveStatusPill,
                          {
                            backgroundColor:
                              l.status === 'approved'
                                ? 'rgba(16, 185, 129, 0.15)'
                                : l.status === 'rejected'
                                ? 'rgba(239, 68, 68, 0.15)'
                                : 'rgba(245, 158, 11, 0.15)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.leaveStatusPillText,
                            {
                              color:
                                l.status === 'approved'
                                  ? theme.colors.success
                                  : l.status === 'rejected'
                                  ? theme.colors.error
                                  : theme.colors.warning,
                            },
                          ]}
                        >
                          {l.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.leaveReason}>{l.reason}</Text>
                    {l.course_name ? (
                      <Text style={styles.leaveCourseMeta}>Course: {l.course_name}</Text>
                    ) : null}
                  </View>
                ))}
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  smallAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 4,
  },
  smallAddBtnText: {
    color: theme.colors.brand,
    fontSize: 12,
    fontWeight: '700',
  },
  leaveCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  leaveCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  leaveDate: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.text,
  },
  leaveStatusPill: {
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  leaveStatusPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  leaveReason: {
    fontSize: 13,
    color: theme.colors.text,
    marginTop: 6,
  },
  leaveCourseMeta: {
    fontSize: 11,
    color: theme.colors.muted,
    marginTop: 4,
  }
});
