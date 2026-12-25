import { formatDate } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import { Clock, CheckCircle2 } from 'lucide-react-native';
import { EmptyState } from '@/src/ui';

export default function HistoryTab({
  allIssuesSafe, isAdmin, returnedMyIssues,
}: any) {
  return (
            <View>
              <View style={sharedStyles.sectionHeader}>
                <Text style={sharedStyles.sectionHeaderTitle}>Circulation History</Text>
                <Text style={sharedStyles.sectionHeaderSub}>Past completed returns and records</Text>
              </View>

              {isAdmin ? (
                allIssuesSafe.filter((i: any) => i.status === 'returned').length === 0 ? (
                  <EmptyState icon={<Clock size={48} color={theme.colors.muted} />} title="No History Records" sub="Returned book records will appear here." />
                ) : (
                  <View style={sharedStyles.issueList}>
                    {allIssuesSafe
                      .filter((i: any) => i.status === 'returned')
                      .map((item: any) => (
                        <View key={item._id} style={styles.historyCard}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.historyBookTitle}>{item.book?.title || 'Book'}</Text>
                            <Text style={styles.historyBorrower}>Borrower: {item.user?.name || 'Student'}</Text>
                            <Text style={styles.historyDateText}>
                              Returned: {formatDate(item.returnDate || item.issueDate)}
                            </Text>
                          </View>
                          <View style={styles.historyStatusPill}>
                            <CheckCircle2 size={13} color={theme.colors.emerald600} />
                            <Text style={styles.historyStatusText}>Returned</Text>
                          </View>
                        </View>
                      ))}
                  </View>
                )
              ) : (
                returnedMyIssues.length === 0 ? (
                  <EmptyState icon={<Clock size={48} color={theme.colors.muted} />} title="No Reading History" sub="Books you return will be logged here." />
                ) : (
                  <View style={sharedStyles.issueList}>
                    {returnedMyIssues.map((item: any) => (
                      <View key={item._id} style={styles.historyCard}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.historyBookTitle}>{item.book?.title || 'Book'}</Text>
                          <Text style={styles.historyBorrower}>Author: {item.book?.author || 'Unknown'}</Text>
                          <Text style={styles.historyDateText}>
                            Returned on {formatDate(item.returnDate || item.issueDate)}
                          </Text>
                        </View>
                        <View style={styles.historyStatusPill}>
                          <CheckCircle2 size={13} color={theme.colors.emerald600} />
                          <Text style={styles.historyStatusText}>Completed</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )
              )}
            </View>
  );
}

const styles = StyleSheet.create({
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  historyBookTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.onSurface },
  historyBorrower: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  historyDateText: { fontSize: 10, color: theme.colors.muted, marginTop: 2 },
  historyStatusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.pill },
  historyStatusText: { fontSize: 10, color: theme.colors.emerald600, fontWeight: '700' }
});
