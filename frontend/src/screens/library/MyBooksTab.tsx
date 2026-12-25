import { formatDate, daysUntil } from './helpers';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import { BookOpen, Clock, AlertTriangle } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function MyBooksTab({
  activeMyIssues, books, isParent, myIssues, myIssuesError, myIssuesLoading,
  refreshMyIssues,
}: any) {
  return (
            <View>
              <View style={sharedStyles.sectionHeader}>
                <Text style={sharedStyles.sectionHeaderTitle}>
                  {isParent ? "Ward's Borrowed Books" : 'My Active Library Books'}
                </Text>
                <Text style={sharedStyles.sectionHeaderSub}>
                  {activeMyIssues.length === 0
                    ? 'No books currently issued'
                    : `Currently in possession of ${activeMyIssues.length} book(s)`}
                </Text>
              </View>

              <AsyncView
                loading={myIssuesLoading && !myIssues}
                error={myIssuesError}
                onRetry={refreshMyIssues}
                empty={!myIssuesLoading && !myIssuesError && activeMyIssues.length === 0}
                emptyTitle="No Active Loans"
                emptySub="Explore the book catalog and reserve titles for your coursework."
                emptyIcon={<BookOpen size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.issueList}>
                  {activeMyIssues.map((issue: any) => {
                    const dDate = issue.dueDate || (issue as any).due_date;
                    const iDate = issue.issueDate || (issue as any).issue_date;
                    const days = daysUntil(dDate);
                    const isLate = days < 0;
                    const bTitle = issue.book?.title || (issue as any).book_title || 'Book';
                    const bAuthor = issue.book?.author || (issue as any).book_author || 'Author';
                    const bShelf = issue.book?.shelf || (issue as any).shelf_location || 'Main Section';
                    return (
                      <View key={issue._id} style={styles.myBookCard}>
                        <View style={styles.myBookTop}>
                          <View style={styles.myBookIconWrap}>
                            <BookOpen size={20} color={theme.colors.brand} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.myBookTitle}>{bTitle}</Text>
                            <Text style={styles.myBookAuthor}>by {bAuthor}</Text>
                            <Text style={styles.myBookShelf}>Shelf: {bShelf}</Text>
                          </View>

                          <View style={[styles.dueCountdownBadge, { backgroundColor: isLate ? theme.colors.red50 : theme.colors.blue50 }]}>
                            <Clock size={12} color={isLate ? theme.colors.red600 : theme.colors.blue600} />
                            <Text style={[styles.dueCountdownText, { color: isLate ? theme.colors.red600 : theme.colors.blue600 }]}>
                              {isLate ? `${Math.abs(days)}d OVERDUE` : `${days} days left`}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.myBookDatesBar}>
                          <Text style={styles.dateLabel}>Issued: {formatDate(iDate)}</Text>
                          <Text style={styles.dateLabel}>Due: {formatDate(dDate)}</Text>
                        </View>

                        {/* Fine accrued pill */}
                        {isLate && (
                          <View style={styles.fineWarningPill}>
                            <AlertTriangle size={13} color={theme.colors.red600} />
                            <Text style={styles.fineWarningText}>
                              Late Penalty: ₹{Math.abs(days) * 10} accrued (₹10/day)
                            </Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  myBookCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  myBookTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  myBookIconWrap: { width: 38, height: 38, borderRadius: 10, backgroundColor: 'rgba(79, 70, 229, 0.08)', alignItems: 'center', justifyContent: 'center' },
  myBookTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  myBookAuthor: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  myBookShelf: { fontSize: 10, color: theme.colors.muted, marginTop: 2 },
  dueCountdownBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.pill },
  dueCountdownText: { fontSize: 10, fontWeight: '800' },
  myBookDatesBar: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  dateLabel: { fontSize: 11, color: theme.colors.muted },
  fineWarningPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.red50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.sm, marginTop: 8 },
  fineWarningText: { fontSize: 11, color: theme.colors.red600, fontWeight: '700' }
});
