import { formatDate, daysUntil } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';
import { Clock, CheckCircle2, Plus, RotateCcw } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function CirculationTab({
  activeAllIssues, allIssues, allIssuesError, allIssuesLoading, books, handleProcessReturn,
  refreshAllIssues, setIssueBookId, setIssueStudentQuery, setShowIssueModal,
}: any) {
  return (
            <View>
              <View style={styles.circulationHeaderBar}>
                <View>
                  <Text style={sharedStyles.sectionHeaderTitle}>Active Campus Borrowings</Text>
                  <Text style={sharedStyles.sectionHeaderSub}>
                    {activeAllIssues.length} books currently issued across campus
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setIssueBookId('');
                    setIssueStudentQuery('');
                    setShowIssueModal(true);
                  }}
                  style={styles.adminIssueBtnSmall}
                 accessibilityLabel="New Issue" accessibilityRole="button">
                  <Plus size={14} color={theme.colors.white} />
                  <Text style={styles.adminIssueBtnTextSmall}>New Issue</Text>
                </Pressable>
              </View>

              <AsyncView
                loading={allIssuesLoading && !allIssues}
                error={allIssuesError}
                onRetry={refreshAllIssues}
                empty={!allIssuesLoading && !allIssuesError && activeAllIssues.length === 0}
                emptyTitle="All Books Accounted For"
                emptySub="There are no books currently on loan."
                emptyIcon={<CheckCircle2 size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.issueList}>
                  {activeAllIssues.map((issue: any) => {
                    const days = daysUntil(issue.dueDate);
                    const isLate = days < 0;
                    return (
                      <View key={issue._id} style={styles.issueCard}>
                        <View style={styles.issueCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.issueBookTitle}>{issue.book?.title || 'Book'}</Text>
                            <Text style={styles.issueStudentName}>
                              Borrower: <Text style={{ fontWeight: '700', color: theme.colors.onSurface }}>{issue.user?.name || 'Student'}</Text> ({issue.user?.student_id || 'ID'})
                            </Text>
                            <Text style={styles.issueDatesText}>
                              Issued: {formatDate(issue.issueDate)} • Due: {formatDate(issue.dueDate)}
                            </Text>
                          </View>

                          <View style={[styles.dueBadge, { backgroundColor: isLate ? theme.colors.red50 : theme.colors.green50 }]}>
                            <Clock size={12} color={isLate ? theme.colors.red600 : theme.colors.green600} />
                            <Text style={[styles.dueBadgeText, { color: isLate ? theme.colors.red600 : theme.colors.green600 }]}>
                              {isLate ? `${Math.abs(days)}d Overdue` : `${days}d left`}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.issueCardFooter}>
                          <Pressable
                            onPress={() => handleProcessReturn(issue, false)}
                            style={styles.returnBtn}
                           accessibilityLabel="Process Return" accessibilityRole="button">
                            <RotateCcw size={14} color={theme.colors.emerald700} />
                            <Text style={styles.returnBtnText}>Process Return</Text>
                          </Pressable>

                          {isLate && (
                            <Pressable
                              onPress={() => handleProcessReturn(issue, true)}
                              style={styles.waiveBtn}
                             accessibilityLabel="Waive Fine" accessibilityRole="button">
                              <Text style={styles.waiveBtnText}>Waive Fine</Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  circulationHeaderBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  adminIssueBtnSmall: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.brandPrimary, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.pill },
  adminIssueBtnTextSmall: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  issueCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  issueCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  issueBookTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  issueStudentName: { fontSize: 12, color: theme.colors.muted, marginTop: 3 },
  issueDatesText: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  dueBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.sm },
  dueBadgeText: { fontSize: 11, fontWeight: '700' },
  issueCardFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  returnBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  returnBtnText: { color: theme.colors.emerald700, fontSize: 12, fontWeight: '700' },
  waiveBtn: { backgroundColor: theme.colors.gray100, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  waiveBtnText: { color: theme.colors.muted, fontSize: 12, fontWeight: '600' }
});
