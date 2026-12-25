import { daysUntil } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, Alert } from 'react-native';
import { theme } from '@/src/theme';
import { CheckCircle2, Send, RotateCcw } from 'lucide-react-native';
import { EmptyState } from '@/src/ui';

export default function OverdueTab({
  books, handleProcessReturn, handleSendReminder, overdueAllIssues,
}: any) {
  return (
            <View>
              <View style={sharedStyles.sectionHeader}>
                <Text style={sharedStyles.sectionHeaderTitle}>Defaulter Watchlist</Text>
                <Text style={sharedStyles.sectionHeaderSub}>
                  Students with past-due library loans requiring immediate retrieval
                </Text>
              </View>

              {overdueAllIssues.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 size={48} color={theme.colors.muted} />}
                  title="Zero Overdue Loans"
                  sub="All library books are returned on time or within due date."
                />
              ) : (
                <View style={sharedStyles.issueList}>
                  {overdueAllIssues.map((issue: any) => {
                    const dDate = issue.dueDate || (issue as any).due_date;
                    const daysLate = Math.abs(daysUntil(dDate));
                    const fine = daysLate * 10;
                    const bTitle = issue.book?.title || (issue as any).book_title || 'Book';
                    const uName = issue.user?.name || (issue as any).student_name || 'Student';
                    const uId = issue.user?.student_id || (issue as any).student_id || 'ID';
                    const uContact = issue.user?.email || (issue as any).student_phone || 'N/A';
                    return (
                      <View key={issue._id} style={styles.overdueDefaulterCard}>
                        <View style={styles.overdueCardTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.overdueBookTitle}>{bTitle}</Text>
                            <Text style={styles.overdueStudentName}>
                              Student: {uName} ({uId})
                            </Text>
                            <Text style={styles.overdueContactText}>{uContact}</Text>
                          </View>
                          <View style={styles.fineBox}>
                            <Text style={styles.fineBoxAmt}>₹{fine}</Text>
                            <Text style={styles.fineBoxLbl}>{daysLate}d Overdue</Text>
                          </View>
                        </View>

                        <View style={styles.overdueCardActions}>
                          <Pressable
                            testID={`remind-btn-${issue._id}`}
                            onPress={() => handleSendReminder(issue)}
                            style={styles.remindBtn}
                           accessibilityLabel="Send Due Alert" accessibilityRole="button">
                            <Send size={13} color={theme.colors.white} />
                            <Text style={styles.remindBtnText}>Send Due Alert</Text>
                          </Pressable>

                          <Pressable
                            onPress={() => handleProcessReturn(issue, false)}
                            style={styles.quickReturnBtn}
                           accessibilityLabel="Return Now" accessibilityRole="button">
                            <RotateCcw size={13} color={theme.colors.emerald700} />
                            <Text style={styles.quickReturnBtnText}>Return Now</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
  );
}

const styles = StyleSheet.create({
  overdueDefaulterCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.red300,
    ...theme.shadow.xs,
  },
  overdueCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  overdueBookTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  overdueStudentName: { fontSize: 12, fontWeight: '600', color: theme.colors.red700, marginTop: 3 },
  overdueContactText: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  fineBox: { alignItems: 'center', backgroundColor: theme.colors.red50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.md },
  fineBoxAmt: { fontSize: 16, fontWeight: '900', color: theme.colors.red600 },
  fineBoxLbl: { fontSize: 9, color: theme.colors.red600, fontWeight: '700' },
  overdueCardActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  remindBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.red600, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  remindBtnText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  quickReturnBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  quickReturnBtnText: { color: theme.colors.emerald700, fontSize: 11, fontWeight: '700' }
});
