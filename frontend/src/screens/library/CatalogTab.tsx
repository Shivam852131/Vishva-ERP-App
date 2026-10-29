import { DEPARTMENTS } from './constants';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput } from 'react-native';
import { theme } from '@/src/theme';
import { BookOpen, Search, X, Pencil, Trash2, Sparkles, Bookmark } from 'lucide-react-native';
import Animated, { SlideInRight } from 'react-native-reanimated';
import { AsyncView } from '@/src/ui';

export default function CatalogTab({
  books, booksError, booksLoading, department, filteredBooks, handleDeleteBook,
  handleOpenEditBook, handleSelfReserve, isAdmin, refreshBooks, search, setDepartment,
  setIssueBookId, setIssueStudentQuery, setSearch, setShowIssueModal,
}: any) {
  return (
            <View>
              {/* Search and Dept Filter */}
              <View style={styles.searchBox}>
                <Search size={18} color={theme.colors.muted} />
                <TextInput
                  testID="search-input"
                  style={styles.searchInput}
                  placeholder="Search by title, author, or ISBN..."
                  placeholderTextColor={theme.colors.muted}
                  value={search}
                  onChangeText={setSearch}
                />
                {search.length > 0 && (
                  <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search" accessibilityRole="button" hitSlop={8}>
                    <X size={16} color={theme.colors.muted} />
                  </Pressable>
                )}
              </View>

              {/* Department Chips */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.deptScroll}>
                {DEPARTMENTS.map((dept: any) => (
                  <Pressable
                    key={dept}
                    onPress={() => setDepartment(dept)}
                    style={[styles.deptChip, department === dept && styles.deptChipActive]}
                   accessibilityLabel={`dept`} accessibilityRole="button">
                    <Text style={[styles.deptChipText, department === dept && styles.deptChipTextActive]}>{dept}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              {/* Quick Issue Bar for Admin */}
              {isAdmin && (
                <View style={styles.adminQuickBar}>
                  <Pressable
                    testID="admin-quick-issue-btn"
                    onPress={() => {
                      setIssueBookId('');
                      setIssueStudentQuery('');
                      setShowIssueModal(true);
                    }}
                    style={styles.adminIssueBtn}
                   accessibilityLabel="Issue Book to Student" accessibilityRole="button">
                    <Bookmark size={16} color={theme.colors.white} />
                    <Text style={styles.adminIssueBtnText}>Issue Book to Student</Text>
                  </Pressable>
                </View>
              )}

              {/* Catalog Book List */}
              <AsyncView
                loading={booksLoading && !books}
                error={booksError}
                onRetry={refreshBooks}
                empty={!booksLoading && !booksError && filteredBooks.length === 0}
                emptyTitle={search ? 'No Matching Books' : 'Catalog Empty'}
                emptySub="Try adjusting your department filter or search keywords."
                emptyIcon={<BookOpen size={48} color={theme.colors.muted} />}
              >
                <View style={styles.bookList}>
                  {filteredBooks.map((book: any, idx: any) => {
                    const isAvailable = (book.available || 0) > 0;
                    return (
                      <Animated.View key={book._id} entering={SlideInRight.delay(idx * 25)}>
                        <View style={styles.bookCard}>
                          <View style={styles.bookCardContent}>
                            <View style={styles.bookIconWrap}>
                              <BookOpen size={22} color={theme.colors.brand} />
                            </View>

                            <View style={{ flex: 1, marginRight: 8 }}>
                              <Text style={styles.bookTitle} numberOfLines={2}>
                                {book.title}
                              </Text>
                              <Text style={styles.bookAuthor}>by {book.author}</Text>
                              <View style={styles.bookMetaRow}>
                                <View style={styles.bookDeptBadge}>
                                  <Text style={styles.bookDeptText}>{book.department || 'General'}</Text>
                                </View>
                                {book.shelf ? (
                                  <Text style={styles.bookShelfText}>📍 {book.shelf}</Text>
                                ) : null}
                              </View>
                            </View>

                            {/* Stock Indicator */}
                            <View style={styles.stockBadgeColumn}>
                              <View
                                style={[
                                  styles.stockBadge,
                                  {
                                    backgroundColor: isAvailable ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.stockBadgeText,
                                    { color: isAvailable ? theme.colors.emerald600 : theme.colors.red600 },
                                  ]}
                                >
                                  {isAvailable ? `${book.available} in stock` : 'Checked Out'}
                                </Text>
                              </View>
                            </View>
                          </View>

                          {/* Action Footer */}
                          <View style={styles.bookCardFooter}>
                            {isAdmin ? (
                              <View style={styles.adminActionRow}>
                                <Pressable
                                  testID={`issue-book-${book._id}`}
                                  disabled={!isAvailable}
                                  onPress={() => {
                                    setIssueBookId(book._id || book.id || '');
                                    setIssueStudentQuery('');
                                    setShowIssueModal(true);
                                  }}
                                  style={[styles.actionBtnOutline, !isAvailable && { opacity: 0.5 }]}
                                 accessibilityLabel="Issue" accessibilityRole="button">
                                  <Bookmark size={14} color={theme.colors.brandPrimary} />
                                  <Text style={styles.actionBtnOutlineText}>Issue</Text>
                                </Pressable>

                                <Pressable
                                  onPress={() => handleOpenEditBook(book)}
                                  style={styles.actionBtnIcon}
                                 accessibilityLabel="Edit book" accessibilityRole="button" hitSlop={8}>
                                  <Pencil size={15} color={theme.colors.muted} />
                                </Pressable>

                                <Pressable
                                  onPress={() => handleDeleteBook(book)}
                                  style={styles.actionBtnIcon}
                                 accessibilityLabel="Delete book" accessibilityRole="button" hitSlop={8}>
                                  <Trash2 size={15} color={theme.colors.error} />
                                </Pressable>
                              </View>
                            ) : (
                              <View style={styles.studentActionRow}>
                                <Pressable
                                  testID={`reserve-btn-${book._id}`}
                                  disabled={!isAvailable}
                                  onPress={() => handleSelfReserve(book)}
                                  style={[
                                    styles.reserveBtn,
                                    !isAvailable && { backgroundColor: theme.colors.surfaceTertiary },
                                  ]}
                                 accessibilityLabel={`(isAvailable) ? 'Reserve Book' : 'Out of Stock'`} accessibilityRole="button">
                                  <Sparkles size={14} color={isAvailable ? theme.colors.white : theme.colors.muted} />
                                  <Text style={[styles.reserveBtnText, !isAvailable && { color: theme.colors.muted }]}>
                                    {isAvailable ? 'Reserve Book' : 'Out of Stock'}
                                  </Text>
                                </Pressable>
                              </View>
                            )}
                          </View>
                        </View>
                      </Animated.View>
                    );
                  })}
                </View>
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 9,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 13, color: theme.colors.onSurface, padding: 0 },
  deptScroll: { height: 38, maxHeight: 38, marginBottom: 14 },
  deptChip: { paddingHorizontal: theme.screen.pad(14), height: 32, maxHeight: 32, justifyContent: 'center', alignItems: 'center', borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border, marginRight: 8 },
  deptChipActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  deptChipText: { fontSize: 11, color: theme.colors.muted, fontWeight: '600' },
  deptChipTextActive: { color: theme.colors.white, fontWeight: '800' },
  adminQuickBar: { marginBottom: 14 },
  adminIssueBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.colors.brandPrimary, paddingVertical: 10, borderRadius: theme.radius.md },
  adminIssueBtnText: { color: theme.colors.white, fontSize: 13, fontWeight: '700' },
  bookList: { gap: 12 },
  bookCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  bookCardContent: { flexDirection: 'row', alignItems: 'flex-start' },
  bookIconWrap: { width: 42, height: 42, borderRadius: 10, backgroundColor: 'rgba(79, 70, 229, 0.08)', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  bookTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface, lineHeight: 18 },
  bookAuthor: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  bookMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  bookDeptBadge: { backgroundColor: theme.colors.surfaceTertiary, paddingHorizontal: theme.screen.pad(6), paddingVertical: 2, borderRadius: 4 },
  bookDeptText: { fontSize: 10, color: theme.colors.muted, fontWeight: '600' },
  bookShelfText: { fontSize: 10, color: theme.colors.muted },
  stockBadgeColumn: { alignItems: 'flex-end' },
  stockBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.pill },
  stockBadgeText: { fontSize: 10, fontWeight: '700' },
  bookCardFooter: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  adminActionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  actionBtnOutline: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: theme.colors.brandPrimary, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  actionBtnOutlineText: { color: theme.colors.brandPrimary, fontSize: 12, fontWeight: '700' },
  actionBtnIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.colors.surfaceTertiary, alignItems: 'center', justifyContent: 'center' },
  studentActionRow: { alignItems: 'flex-end' },
  reserveBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.brandPrimary, paddingHorizontal: theme.screen.pad(14), paddingVertical: 8, borderRadius: theme.radius.pill },
  reserveBtnText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' }
});
