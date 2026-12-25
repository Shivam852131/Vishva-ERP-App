import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  RefreshControl,
  Modal,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from '@/src/components/LinearGradient';
import { theme } from '@/src/theme';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { useAuth } from '@/src/providers/AuthContext';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import type { LibraryBook, BookIssue, LibraryStats, ParentDashboardData } from '@/src/types';
import {
  BookOpen,
  Search,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  X,
  Plus,
  Pencil,
  Trash2,
  UserCheck,
  Send,
  RotateCcw,
  Sparkles,
  Layers,
  GraduationCap,
  ShieldCheck,
  Phone,
  Bookmark,
} from 'lucide-react-native';
import Animated, { FadeInUp, SlideInRight } from 'react-native-reanimated';
import { AsyncView, EmptyState, Card, PageHeader } from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';
import { DEPARTMENTS } from '@/src/screens/library/constants';
import { daysUntil } from '@/src/screens/library/helpers';
import sharedStyles from '@/src/screens/library/sharedStyles';
import AdminHero from '@/src/screens/library/AdminHero';
import ParentHero from '@/src/screens/library/ParentHero';
import SegmentedTabs from '@/src/screens/library/SegmentedTabs';
import CatalogTab from '@/src/screens/library/CatalogTab';
import CirculationTab from '@/src/screens/library/CirculationTab';
import OverdueTab from '@/src/screens/library/OverdueTab';
import MyBooksTab from '@/src/screens/library/MyBooksTab';
import HistoryTab from '@/src/screens/library/HistoryTab';
import BookFormModal from '@/src/screens/library/BookFormModal';
import IssueModal from '@/src/screens/library/IssueModal';

export default function LibraryScreen() {
  const { user } = useAuth();
  const isAdmin = ['college_admin', 'super_admin', 'librarian'].includes(user?.role || '');
  const isParent = user?.role === 'parent';
  const isFaculty = user?.role === 'faculty';

  // Tabs
  // Admin: 'catalog' | 'circulation' | 'overdue' | 'history'
  // Student/Faculty: 'catalog' | 'mybooks' | 'history'
  // Parent: 'mybooks' | 'history'
  const defaultTab = isParent ? 'mybooks' : 'catalog';
  const [tab, setTab] = useState<string>(defaultTab);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('All');
  const [refreshing, setRefreshing] = useState(false);

  // Modals
  const [showDetail, setShowDetail] = useState(false);
  const [selectedBook, setSelectedBook] = useState<LibraryBook | null>(null);

  // Admin Book Create/Edit Modal
  const [showBookForm, setShowBookForm] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formAuthor, setFormAuthor] = useState('');
  const [formDept, setFormDept] = useState('Computer Science');
  const [formIsbn, setFormIsbn] = useState('');
  const [formShelf, setFormShelf] = useState('');
  const [formTotal, setFormTotal] = useState('5');

  // Admin Issue Modal
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueBookId, setIssueBookId] = useState('');
  const [issueStudentQuery, setIssueStudentQuery] = useState('');
  const [issueDays, setIssueDays] = useState('14');

  // API Data
  const { data: stats, refresh: refreshStats } = useFetch<LibraryStats>(isAdmin ? '/library/stats' : null);
  const { data: books, loading: booksLoading, error: booksError, refresh: refreshBooks } = useFetch<LibraryBook[]>('/library/books');
  const { data: myIssues, loading: myIssuesLoading, error: myIssuesError, refresh: refreshMyIssues } = useFetch<BookIssue[]>('/library/my-issues');
  const { data: allIssues, loading: allIssuesLoading, error: allIssuesError, refresh: refreshAllIssues } = useFetch<BookIssue[]>(isAdmin ? '/library/all-issues' : null);
  const { data: parentData, refresh: refreshParent } = useFetch<ParentDashboardData>(isParent ? '/parent/dashboard' : null);

  const { mutate: saveBookApi, loading: savingBook } = useMutate<any>();
  const { mutate: deleteBookApi, loading: deletingBook } = useMutate<any>();
  const { mutate: adminIssueApi, loading: issuingBook } = useMutate<any>();
  const { mutate: reserveApi, loading: reservingBook } = useMutate<any>();
  const { mutate: returnApi, loading: returningBook } = useMutate<any>();

  const booksSafe = useMemo(() => (Array.isArray(books) ? books : []), [books]);
  const myIssuesSafe = useMemo(() => (Array.isArray(myIssues) ? myIssues : []), [myIssues]);
  const allIssuesSafe = useMemo(() => (Array.isArray(allIssues) ? allIssues : []), [allIssues]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refreshBooks(),
      refreshMyIssues(),
      isAdmin && refreshStats ? refreshStats() : Promise.resolve(),
      isAdmin && refreshAllIssues ? refreshAllIssues() : Promise.resolve(),
      isParent && refreshParent ? refreshParent() : Promise.resolve(),
    ]);
    setRefreshing(false);
  }, [refreshBooks, refreshMyIssues, refreshStats, refreshAllIssues, refreshParent, isAdmin, isParent]);

  // Derived Stats
  const activeMyIssues = useMemo(() => myIssuesSafe.filter((i) => i.status === 'issued' || i.status === 'overdue'), [myIssuesSafe]);
  const returnedMyIssues = useMemo(() => myIssuesSafe.filter((i) => i.status === 'returned'), [myIssuesSafe]);
  const overdueMyIssues = useMemo(() => activeMyIssues.filter((i) => i.status === 'overdue' || i.isOverdue || daysUntil(i.dueDate || (i as any).due_date) < 0), [activeMyIssues]);
  const totalMyFines = useMemo(() => myIssuesSafe.reduce((sum, i) => sum + (Number(i.fine) || 0), 0), [myIssuesSafe]);

  const activeAllIssues = useMemo(() => allIssuesSafe.filter((i) => i.status === 'issued' || i.status === 'overdue'), [allIssuesSafe]);
  const overdueAllIssues = useMemo(() => allIssuesSafe.filter((i) => i.status === 'overdue' || i.isOverdue || daysUntil(i.dueDate || (i as any).due_date) < 0), [allIssuesSafe]);

  // Filtered books
  const filteredBooks = useMemo(() => {
    return booksSafe.filter((b) => {
      if (department !== 'All' && b.department !== department) return false;
      if (search) {
        const q = search.toLowerCase();
        return (
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          (b.isbn && b.isbn.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [booksSafe, department, search]);

  // Handlers
  const handleOpenAddBook = () => {
    setEditingBookId(null);
    setFormTitle('');
    setFormAuthor('');
    setFormDept('Computer Science');
    setFormIsbn('');
    setFormShelf('Rack A-12');
    setFormTotal('5');
    setShowBookForm(true);
  };

  const handleOpenEditBook = (book: LibraryBook) => {
    setEditingBookId(book._id || book.id || null);
    setFormTitle(book.title);
    setFormAuthor(book.author);
    setFormDept(book.department || 'General');
    setFormIsbn(book.isbn || '');
    setFormShelf(book.shelf || book.shelf_location || '');
    setFormTotal(String(book.total || book.total_copies || book.available || book.available_copies || 1));
    setShowBookForm(true);
  };

  const handleSaveBook = async () => {
    if (!formTitle.trim() || !formAuthor.trim()) {
      Alert.alert('Missing Info', 'Title and Author are mandatory fields.');
      return;
    }
    const copies = parseInt(formTotal, 10) || 1;
    try {
      if (editingBookId) {
        await saveBookApi(`/library/books/${editingBookId}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: formTitle.trim(),
            author: formAuthor.trim(),
            department: formDept,
            isbn: formIsbn.trim(),
            shelf: formShelf.trim(),
            total: copies,
            available: copies,
          }),
        });
        Alert.alert('Success', 'Book updated successfully.');
      } else {
        await saveBookApi('/library/books', {
          method: 'POST',
          body: JSON.stringify({
            title: formTitle.trim(),
            author: formAuthor.trim(),
            department: formDept,
            isbn: formIsbn.trim(),
            shelf: formShelf.trim(),
            total: copies,
            available: copies,
          }),
        });
        Alert.alert('Success', 'New book added to library catalog.');
      }
      setShowBookForm(false);
      onRefresh();
    } catch (e: any) {
      Alert.alert('Save Failed', e?.message || 'Could not save book record.');
    }
  };

  const handleDeleteBook = (book: LibraryBook) => {
    confirmDestructive({
      title: 'Delete Book',
      message: `Are you sure you want to remove "${book.title}" from the catalog?`,
      onConfirm: async () => {
        try {
          await deleteBookApi(`/library/books/${book._id}`, { method: 'DELETE' });
          Alert.alert('Deleted', 'Book removed from library.');
          onRefresh();
        } catch (e: any) {
          Alert.alert('Delete Failed', e?.message || 'Could not delete book.');
        }
      },
    });
  };

  const handleAdminIssueBook = async () => {
    if (!issueBookId || !issueStudentQuery.trim()) {
      Alert.alert('Missing Fields', 'Please select a book and enter a student roll number or ID.');
      return;
    }
    const days = parseInt(issueDays, 10) || 14;
    const due = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    try {
      await adminIssueApi('/library/admin-issue', {
        method: 'POST',
        body: JSON.stringify({
          bookId: issueBookId,
          student_id: issueStudentQuery.trim(),
          dueDate: due,
        }),
      });
      setShowIssueModal(false);
      setIssueBookId('');
      setIssueStudentQuery('');
      Alert.alert('Success', 'Book successfully issued to student.');
      onRefresh();
    } catch (e: any) {
      Alert.alert('Issue Failed', e?.message || 'Could not issue book.');
    }
  };

  const handleProcessReturn = (issue: BookIssue, waiveFine: boolean = false) => {
    const isLate = daysUntil(issue.dueDate) < 0;
    const fineText = isLate && !waiveFine ? `\nCalculated Fine: ₹${Math.abs(daysUntil(issue.dueDate)) * 10}` : '';

    Alert.alert(
      'Process Book Return',
      `Confirm return of "${issue.book?.title || 'Book'}"?${fineText}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Return',
          onPress: async () => {
            try {
              await returnApi(`/library/return/${issue._id}`, {
                method: 'POST',
                body: JSON.stringify({ waiveFine }),
              });
              Alert.alert('Returned', 'Book returned and stock replenished.');
              onRefresh();
            } catch (e: any) {
              Alert.alert('Return Failed', e?.message || 'Could not process return.');
            }
          },
        },
      ]
    );
  };

  const handleSelfReserve = async (book: LibraryBook) => {
    try {
      await reserveApi('/library/reserve', {
        method: 'POST',
        body: JSON.stringify({ bookId: book._id }),
      });
      Alert.alert('Reserved', `"${book.title}" is reserved for you. Please collect it from ${book.shelf || 'Library Desk'}.`);
      onRefresh();
    } catch (e: any) {
      Alert.alert('Reservation Failed', e?.message || 'Could not reserve book.');
    }
  };

  const handleSendReminder = (issue: BookIssue) => {
    Alert.alert(
      'Send Due Reminder',
      `Broadcast notification to ${issue.user?.name || 'Student'} for overdue book "${issue.book?.title || 'Book'}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Alert',
          onPress: async () => {
            try {
              const res: any = await returnApi('/library/remind-overdue', {
                method: 'POST',
                body: JSON.stringify({ recordIds: [issue._id] }),
              });
              Alert.alert('Alert Dispatched', res?.message || `Reminder sent to ${issue.user?.name || 'student'}.`);
            } catch (e: any) {
              Alert.alert('Reminder Failed', e?.message || 'Could not dispatch overdue reminder.');
            }
          },
        },
      ]
    );
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        {/* TOP HEADER */}
        <PageHeader
          title={
            isAdmin ? 'Library Command Center' : isParent ? 'Ward Library Records' : 'Digital Library Hub'
          }
          subtitle={
            isAdmin
              ? 'Catalog circulation, book inventory & overdue audits'
              : isParent
              ? 'Track borrowed books, due dates & fines'
              : 'Browse books, active loans & borrowing history'
          }
          backgroundColor={theme.colors.surfaceSecondary}
          style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.border }}
          testID="back-btn"
          rightAction={
            isAdmin ? (
              <Pressable
                testID="admin-add-book-btn"
                onPress={handleOpenAddBook}
                style={styles.headerActionBtn}
               accessibilityLabel="Add Book" accessibilityRole="button">
                <Plus size={18} color={theme.colors.white} />
                <Text style={styles.headerActionText}>Add Book</Text>
              </Pressable>
            ) : null
          }
        />

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />}
        >
          {/* 1. ADMIN HERO KPI GRID */}
          {isAdmin && (
            <AdminHero {...{
                activeAllIssues, booksSafe, overdueAllIssues, stats,
            }} />
          )}

          {/* 2. STUDENT / FACULTY HERO DIGITAL CARD */}
          {!isAdmin && !isParent && (
            <Animated.View entering={FadeInUp.duration(350)}>
              <LinearGradient
                colors={[theme.colors.onBrandSecondary, theme.colors.indigo900, theme.colors.indigo700]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.heroDigitalCard}
              >
                <View style={styles.heroCardHeader}>
                  <View style={styles.libraryBadgePill}>
                    <ShieldCheck size={14} color={theme.colors.indigo300} />
                    <Text style={styles.libraryBadgeText}>{isFaculty ? 'FACULTY PRIVILEGE' : 'STUDENT CARD'}</Text>
                  </View>
                  <Text style={styles.libraryCardId}>ID: {user?.student_id || user?.id?.slice(-6).toUpperCase() || 'LIB-2026'}</Text>
                </View>

                <Text style={styles.heroCardName}>{user?.name || 'Authorized Member'}</Text>
                <Text style={styles.heroCardDept}>{user?.department || 'General Academics'}</Text>

                <View style={styles.heroCardMetricsRow}>
                  <View style={styles.heroCardMetricItem}>
                    <Text style={styles.heroMetricVal}>{activeMyIssues.length}</Text>
                    <Text style={styles.heroMetricLbl}>Currently Borrowed</Text>
                  </View>
                  <View style={styles.heroCardMetricDivider} />
                  <View style={styles.heroCardMetricItem}>
                    <Text style={styles.heroMetricVal}>{isFaculty ? 8 : 4}</Text>
                    <Text style={styles.heroMetricLbl}>Max Loan Limit</Text>
                  </View>
                  <View style={styles.heroCardMetricDivider} />
                  <View style={styles.heroCardMetricItem}>
                    <Text style={[styles.heroMetricVal, { color: overdueMyIssues.length > 0 ? theme.colors.red300 : theme.colors.green300 }]}>
                      {overdueMyIssues.length > 0 ? `${overdueMyIssues.length} Overdue` : 'Clear Standing'}
                    </Text>
                    <Text style={styles.heroMetricLbl}>Account Status</Text>
                  </View>
                </View>
              </LinearGradient>
            </Animated.View>
          )}

          {/* 3. PARENT WARD HERO CARD */}
          {isParent && (
            <ParentHero {...{
                activeMyIssues, parentData,
            }} />
          )}

          {/* 4. OVERDUE FINE BANNER (IF ANY) */}
          {(overdueMyIssues.length > 0 || totalMyFines > 0) && (
            <View style={styles.overdueBanner}>
              <AlertTriangle size={18} color={theme.colors.red600} />
              <View style={{ flex: 1 }}>
                <Text style={styles.overdueBannerTitle}>
                  {overdueMyIssues.length} Overdue Book(s) • Fine Due: ₹{totalMyFines}
                </Text>
                <Text style={styles.overdueBannerSub}>
                  Please return books to the library circulation desk to avoid suspension of borrowing privileges.
                </Text>
              </View>
            </View>
          )}

          {/* 5. SEGMENTED TABS */}
          <SegmentedTabs {...{
              activeMyIssues, isAdmin, isParent, overdueAllIssues, setTab,
              tab,
          }} />

          {/* ════════════════════════════════════════════════════════════
              TAB: CATALOG
             ════════════════════════════════════════════════════════════ */}
          {tab === 'catalog' && (
            <CatalogTab {...{
                books, booksError, booksLoading, department, filteredBooks,
                handleDeleteBook, handleOpenEditBook, handleSelfReserve, isAdmin, refreshBooks,
                search, setDepartment, setIssueBookId, setIssueStudentQuery, setSearch,
                setShowIssueModal,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: CIRCULATION DESK (ADMIN)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'circulation' && isAdmin && (
            <CirculationTab {...{
                activeAllIssues, allIssues, allIssuesError, allIssuesLoading, books,
                handleProcessReturn, refreshAllIssues, setIssueBookId, setIssueStudentQuery, setShowIssueModal,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: OVERDUE WATCHLIST (ADMIN)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'overdue' && isAdmin && (
            <OverdueTab {...{
                books, handleProcessReturn, handleSendReminder, overdueAllIssues,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: MY BOOKS (STUDENT / PARENT)
             ════════════════════════════════════════════════════════════ */}
          {tab === 'mybooks' && (
            <MyBooksTab {...{
                activeMyIssues, books, isParent, myIssues, myIssuesError,
                myIssuesLoading, refreshMyIssues,
            }} />
          )}

          {/* ════════════════════════════════════════════════════════════
              TAB: HISTORY
             ════════════════════════════════════════════════════════════ */}
          {tab === 'history' && (
            <HistoryTab {...{
                allIssuesSafe, isAdmin, returnedMyIssues,
            }} />
          )}
        </ScrollView>

        {/* ════════════════════════════════════════════════════════════
            ADMIN: ADD / EDIT BOOK MODAL
           ════════════════════════════════════════════════════════════ */}
        <BookFormModal {...{
            editingBookId, formAuthor, formDept, formIsbn, formShelf,
            formTitle, formTotal, handleSaveBook, savingBook, setFormAuthor,
            setFormDept, setFormIsbn, setFormShelf, setFormTitle, setFormTotal,
            setShowBookForm, showBookForm,
        }} />

        {/* ════════════════════════════════════════════════════════════
            ADMIN: QUICK ISSUE MODAL
           ════════════════════════════════════════════════════════════ */}
        <IssueModal {...{
            booksSafe, handleAdminIssueBook, issueBookId, issueDays, issueStudentQuery,
            issuingBook, setIssueBookId, setIssueDays, setIssueStudentQuery, setShowIssueModal,
            showIssueModal,
        }} />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.surface },
  headerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  headerActionText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  scrollContent: { padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 48 },
  heroDigitalCard: {
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    marginBottom: 16,
    ...theme.shadow.md,
  },
  heroCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  libraryBadgePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.15)', paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: theme.radius.pill },
  libraryBadgeText: { color: theme.colors.indigo200, fontSize: 10, fontWeight: '800' },
  libraryCardId: { color: theme.colors.indigo300, fontSize: 12, fontWeight: '700' },
  heroCardName: { fontSize: 20, fontWeight: '900', color: theme.colors.white, letterSpacing: 0.2 },
  heroCardDept: { fontSize: 12, color: theme.colors.indigo200, marginTop: 2 },
  heroCardMetricsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)' },
  heroCardMetricItem: { alignItems: 'center', flex: 1 },
  heroMetricVal: { fontSize: 15, fontWeight: '800', color: theme.colors.white },
  heroMetricLbl: { fontSize: 10, color: theme.colors.indigo200, marginTop: 2 },
  heroCardMetricDivider: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.15)' },
  overdueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.red50,
    borderWidth: 1,
    borderColor: theme.colors.red300,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 16,
  },
  overdueBannerTitle: { fontSize: 13, fontWeight: '800', color: theme.colors.red800 },
  overdueBannerSub: { fontSize: 11, color: theme.colors.red700, marginTop: 1 }
});
