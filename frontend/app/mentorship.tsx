import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, RefreshControl,
  Modal, TextInput, Alert, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Users, Star, Calendar, Clock, Target,
  X, CheckCircle2, Plus, MessageSquare, Search, Globe, Award,
} from 'lucide-react-native';
import { useFetch } from '@/src/hooks/useFetch';
import { api } from '@/src/api';
import { subscribeRealtime } from '@/src/realtime/socket';
import type {
  Mentor, MentorshipOverview, MentorshipSession, MentorshipGoal, MentorshipConnection,
} from '@/src/types';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme } from '@/src/theme';
import {
  Card, AsyncView, ChipBtn, Button, ProgressBar, EmptyState, Input, PageHeader,
} from '@/src/ui';
import { confirmDestructive } from '@/src/utils/confirm';
import { STATUS_COLORS } from '@/src/screens/mentorship/constants';
import sharedStyles from '@/src/screens/mentorship/sharedStyles';
import Avatar from '@/src/screens/mentorship/Avatar';
import Stars from '@/src/screens/mentorship/Stars';
import StatusBadge from '@/src/screens/mentorship/StatusBadge';
import MentorModal from '@/src/screens/mentorship/MentorModal';
import BookSessionModal from '@/src/screens/mentorship/BookSessionModal';
import GoalModal from '@/src/screens/mentorship/GoalModal';
import CancelSessionModal from '@/src/screens/mentorship/CancelSessionModal';

const POLL_MS = 30_000;

const TABS = [
  { key: 'discover', label: 'Find Mentors' },
  { key: 'mine', label: 'My Mentors' },
  { key: 'sessions', label: 'Sessions' },
  { key: 'goals', label: 'Goals' },
];

const SORTS = [
  { key: 'relevance', label: 'Best match' },
  { key: 'rating', label: 'Top rated' },
  { key: 'experience', label: 'Most experienced' },
];

// ─── Shared hooks ──────────────────────────────────────────────
function usePollingRefresh(...refreshers: (() => void)[]) {
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const refreshersRef = useRef(refreshers);
  refreshersRef.current = refreshers;

  useEffect(() => {
    interval.current = setInterval(() => {
      refreshersRef.current.forEach(r => r());
    }, POLL_MS);
    return () => {
      if (interval.current) clearInterval(interval.current);
    };
  }, []);
}

// ─── Main screen ──────────────────────────────────────────────
export default function Mentorship() {
  const [tab, setTab] = useState('discover');
  const [sort, setSort] = useState('relevance');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Mentor | null>(null);
  const [showBook, setShowBook] = useState(false);
  const [showGoal, setShowGoal] = useState(false);
  const [cancelSession, setCancelSession] = useState<MentorshipSession | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const {
    data: mentors, loading: mentorsLoading, error: mentorsError, refresh: refreshMentors,
  } = useFetch<Mentor[]>(`/mentorship/mentors?sort=${sort}`);

  const {
    data: overview, loading: overviewLoading, refresh: refreshOverview,
  } = useFetch<MentorshipOverview>('/mentorship/overview');

  const {
    data: sessions, loading: sessionsLoading, refresh: refreshSessions,
  } = useFetch<MentorshipSession[]>('/mentorship/sessions');

  const {
    data: goals, loading: goalsLoading, refresh: refreshGoals,
  } = useFetch<MentorshipGoal[]>('/mentorship/goals');

  const refreshAll = useCallback(() => {
    refreshMentors();
    refreshOverview();
    refreshSessions();
    refreshGoals();
  }, [refreshMentors, refreshOverview, refreshSessions, refreshGoals]);

  // Auto-refresh polling
  usePollingRefresh(refreshMentors, refreshOverview, refreshSessions, refreshGoals);

  // Real-time socket events
  useEffect(() => {
    const unsubs = [
      subscribeRealtime('mentorship:request-accepted', () => refreshAll()),
      subscribeRealtime('mentorship:session-booked', () => refreshAll()),
    ];
    return () => unsubs.forEach(u => u());
  }, [refreshAll]);

  // Pull-to-refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refreshAll();
    // Give hooks time to re-fetch
    await new Promise(r => setTimeout(r, 600));
    setRefreshing(false);
  }, [refreshAll]);

  const visibleMentors = useMemo(() => {
    const list = mentors || [];
    const query = search.trim().toLowerCase();
    if (!query) return list;
    return list.filter(m =>
      m.name.toLowerCase().includes(query) ||
      m.company.toLowerCase().includes(query) ||
      m.expertise.some(e => e.name.toLowerCase().includes(query)));
  }, [mentors, search]);

  const openMentor = async (mentor: Mentor) => {
    try {
      const full = await api<Mentor>(`/mentorship/mentors/${mentor.id}`);
      setSelected(full);
    } catch {
      setSelected(mentor);
    }
  };

  const completeSession = async (session: MentorshipSession) => {
    Alert.alert(
      'Mark as completed',
      'Confirm this session has finished.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Complete',
          onPress: async () => {
            try {
              await api(`/mentorship/sessions/${session.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ status: 'completed' }),
              });
              refreshAll();
            } catch (e: any) {
              Alert.alert('Could not update', e?.message || 'Please try again.');
            }
          },
        },
      ],
    );
  };

  const rateSession = (session: MentorshipSession) => {
    Alert.alert('Rate this session', 'How useful was it?', [
      ...[5, 4, 3, 2, 1].map(rating => ({
        text: `${rating} star${rating > 1 ? 's' : ''}`,
        onPress: async () => {
          try {
            await api(`/mentorship/sessions/${session.id}/feedback`, {
              method: 'POST',
              body: JSON.stringify({ rating }),
            });
            Alert.alert('Thanks for rating!');
            refreshAll();
          } catch (e: any) {
            Alert.alert('Could not rate', e?.message || 'Please try again.');
          }
        },
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  const toggleMilestone = async (goal: MentorshipGoal, index: number) => {
    try {
      await api(`/mentorship/goals/${goal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ milestoneIndex: index }),
      });
      refreshGoals();
      refreshOverview();
    } catch (e: any) {
      Alert.alert('Could not update', e?.message || 'Please try again.');
    }
  };

  const deleteGoal = async (goal: MentorshipGoal) => {
    confirmDestructive({
      title: 'Delete goal',
      message: `Delete "${goal.title}"?`,
      cancelLabel: 'Keep',
      onConfirm: async () => {
        try {
          await api(`/mentorship/goals/${goal.id}`, { method: 'DELETE' });
          refreshGoals();
          refreshOverview();
        } catch (e: any) {
          Alert.alert('Could not delete', e?.message || 'Please try again.');
        }
      },
    });
  };

  const stats = overview?.stats;

  const renderRefreshControl = () => (
    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brandPrimary} />
  );

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        {/* Hero */}
        <PageHeader
          title="Mentorship"
          tone="dark"
          gradient={[theme.colors.cyan600, theme.colors.brand]}
          testID="back-btn"
        >
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{stats?.active_mentors ?? 0}</Text>
              <Text style={styles.heroStatLabel}>Mentors</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{stats?.completed_sessions ?? 0}</Text>
              <Text style={styles.heroStatLabel}>Sessions</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{stats?.total_hours ?? 0}h</Text>
              <Text style={styles.heroStatLabel}>Coached</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatValue}>{stats?.active_goals ?? 0}</Text>
              <Text style={styles.heroStatLabel}>Goals</Text>
            </View>
          </View>
        </PageHeader>

        {/* Tabs */}
        <View style={styles.tabBar}>
          {TABS.map(t => (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={[styles.tab, tab === t.key && styles.tabActive]} accessibilityLabel={`t.label`} accessibilityRole="button">
              <Text style={[styles.tabLabel, tab === t.key && { color: theme.colors.brandPrimary, fontWeight: '700' }]}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* ── Find Mentors tab ── */}
        {tab === 'discover' && (
          <>
            <View style={styles.searchRow}>
              <Search size={16} color={theme.colors.muted} />
              <TextInput
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search by name, company or skill"
                placeholderTextColor={theme.colors.muted}
              />
              {search.length > 0 && (
                <Pressable onPress={() => setSearch('')} hitSlop={12} accessibilityLabel="Clear search" accessibilityRole="button">
                  <X size={14} color={theme.colors.muted} />
                </Pressable>
              )}
            </View>
            <View style={styles.filterRow}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: theme.screen.pad(theme.spacing.lg) }}>
                {SORTS.map(s => (
                  <ChipBtn key={s.key} label={s.label} active={sort === s.key} onPress={() => setSort(s.key)} />
                ))}
              </ScrollView>
            </View>

            <ScrollView
              contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100, gap: 12 }}
              refreshControl={renderRefreshControl()}
            >
              <AsyncView
                loading={mentorsLoading && !mentors}
                error={mentorsError}
                onRetry={refreshMentors}
                empty={!mentorsLoading && visibleMentors.length === 0}
                emptyTitle="No mentors found"
                emptySub="Try a different search or sort option."
                emptyIcon={<Users size={48} color={theme.colors.muted} />}
              >
                {visibleMentors.map(mentor => (
                  <Card key={mentor.id} onPress={() => openMentor(mentor)} style={{ gap: 10 }}>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <Avatar name={mentor.name} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{mentor.name}</Text>
                        <Text style={styles.cardSub} numberOfLines={1}>{mentor.headline}</Text>
                        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                          <Stars rating={mentor.rating} />
                          <Text style={sharedStyles.metaText}>{mentor.experience_years} yrs</Text>
                          <Text style={sharedStyles.metaText}>{mentor.sessions_completed} sessions</Text>
                        </View>
                      </View>
                      {mentor.connection_status === 'active' && <CheckCircle2 size={18} color={theme.colors.success} />}
                      {mentor.connection_status === 'pending' && <Clock size={18} color={theme.colors.warning} />}
                    </View>

                    <View style={sharedStyles.chipWrap}>
                      {mentor.expertise.slice(0, 4).map(skill => (
                        <View key={skill.skill_key} style={sharedStyles.chip}>
                          <Text style={sharedStyles.chipText}>{skill.name}</Text>
                        </View>
                      ))}
                      {mentor.expertise.length > 4 && (
                        <View style={sharedStyles.chip}>
                          <Text style={sharedStyles.chipText}>+{mentor.expertise.length - 4}</Text>
                        </View>
                      )}
                    </View>
                  </Card>
                ))}
              </AsyncView>
            </ScrollView>
          </>
        )}

        {/* ── My Mentors tab ── */}
        {tab === 'mine' && (
          <ScrollView
            contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100, gap: 12 }}
            refreshControl={renderRefreshControl()}
          >
            <AsyncView
              loading={overviewLoading && !overview}
              error={null}
              onRetry={refreshOverview}
              empty={!overviewLoading && (overview?.connections || []).length === 0}
              emptyTitle="No mentors yet"
              emptySub="Find a mentor whose expertise matches your skill gaps."
              emptyIcon={<Users size={48} color={theme.colors.muted} />}
            >
              {(overview?.connections || []).map(connection => (
                <Card key={connection.id} style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Avatar name={connection.mentor_name} size={42} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={1}>{connection.mentor_name}</Text>
                      <Text style={styles.cardSub} numberOfLines={1}>{connection.mentor_headline}</Text>
                    </View>
                    <StatusBadge status={connection.status} />
                  </View>
                  <View style={styles.goalBox}>
                    <Target size={13} color={theme.colors.brandPrimary} />
                    <Text style={styles.goalBoxText}>{connection.goal}</Text>
                  </View>
                  <Text style={sharedStyles.metaText}>
                    {connection.sessions_count} session{connection.sessions_count === 1 ? '' : 's'} completed
                  </Text>
                </Card>
              ))}
            </AsyncView>
          </ScrollView>
        )}

        {/* ── Sessions tab ── */}
        {tab === 'sessions' && (
          <ScrollView
            contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100, gap: 12 }}
            refreshControl={renderRefreshControl()}
          >
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="Book a session"
                  icon={<Plus size={16} color={theme.colors.white} />}
                  onPress={() => setShowBook(true)}
                />
              </View>
            </View>

            <AsyncView
              loading={sessionsLoading && !sessions}
              error={null}
              onRetry={refreshSessions}
              empty={!sessionsLoading && (sessions || []).length === 0}
              emptyTitle="No sessions booked"
              emptySub="Schedule time with an active mentor."
              emptyIcon={<Calendar size={48} color={theme.colors.muted} />}
            >
              {(sessions || []).map(session => (
                <Card key={session.id} style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                    <View style={styles.sessionIcon}>
                      <MessageSquare size={17} color={theme.colors.brandPrimary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={1}>{session.topic}</Text>
                      <Text style={styles.cardSub} numberOfLines={1}>with {session.mentor_name}</Text>
                    </View>
                    <StatusBadge status={session.status} />
                  </View>

                  <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                      <Calendar size={12} color={theme.colors.muted} />
                      <Text style={sharedStyles.metaText}>{new Date(session.scheduled_at).toLocaleString()}</Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Clock size={12} color={theme.colors.muted} />
                      <Text style={sharedStyles.metaText}>{session.duration_minutes} min</Text>
                    </View>
                  </View>

                  {session.agenda ? <Text style={sharedStyles.bodyText}>{session.agenda}</Text> : null}

                  {/* Google Meet join */}
                  {session.meeting_url && session.status === 'scheduled' && (
                    <Button
                      label="Join Google Meet"
                      onPress={() =>
                        Linking.openURL(session.meeting_url!).catch(() =>
                          Alert.alert('Could not open meeting', 'No app can handle this link.'),
                        )
                      }
                    />
                  )}
                  {!session.meeting_url && session.status === 'scheduled' && (
                    <Button
                      label="Create Google Meet link"
                      variant="secondary"
                      onPress={async () => {
                        try {
                          const res = await api<{ meeting_url: string }>('/google/meet/link', {
                            method: 'POST',
                            body: JSON.stringify({ targetType: 'mentorship_session', targetId: session.id }),
                          });
                          if (res?.meeting_url) {
                            refreshSessions();
                            Alert.alert('Google Meet ready', 'A Meet link was created for this session.');
                          }
                        } catch (e: any) {
                          Alert.alert('Could not create link', e?.message || 'Please try again.');
                        }
                      }}
                    />
                  )}

                  {session.action_items?.length > 0 && (
                    <View style={{ gap: 4 }}>
                      <Text style={sharedStyles.sectionLabel}>Action items</Text>
                      {session.action_items.map((item, index) => (
                        <Text key={index} style={sharedStyles.bodyText}>• {item}</Text>
                      ))}
                    </View>
                  )}

                  {session.status === 'scheduled' && (
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Button label="Mark completed" variant="secondary" onPress={() => completeSession(session)} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          label="Cancel"
                          variant="ghost"
                          onPress={() => setCancelSession(session)}
                        />
                      </View>
                    </View>
                  )}
                  {session.status === 'completed' && session.rating == null && (
                    <Button label="Rate this session" variant="secondary" onPress={() => rateSession(session)} />
                  )}
                  {session.rating != null && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Award size={14} color={theme.colors.warning} />
                      <Text style={sharedStyles.metaText}>You rated this {session.rating}/5</Text>
                    </View>
                  )}
                </Card>
              ))}
            </AsyncView>
          </ScrollView>
        )}

        {/* ── Goals tab ── */}
        {tab === 'goals' && (
          <ScrollView
            contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), paddingBottom: 100, gap: 12 }}
            refreshControl={renderRefreshControl()}
          >
            <Button label="New goal" icon={<Plus size={16} color={theme.colors.white} />} onPress={() => setShowGoal(true)} />

            <AsyncView
              loading={goalsLoading && !goals}
              error={null}
              onRetry={refreshGoals}
              empty={!goalsLoading && (goals || []).length === 0}
              emptyTitle="No goals yet"
              emptySub="Break a career target into milestones you can tick off."
              emptyIcon={<Target size={48} color={theme.colors.muted} />}
            >
              {(goals || []).map(goal => (
                <Card key={goal.id} style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <Text style={[styles.cardTitle, { flex: 1 }]}>{goal.title}</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {goal.status === 'completed' && <CheckCircle2 size={18} color={theme.colors.success} />}
                      <Pressable onPress={() => deleteGoal(goal)} hitSlop={8} accessibilityLabel="Delete goal" accessibilityRole="button">
                        <X size={16} color={theme.colors.muted} />
                      </Pressable>
                    </View>
                  </View>

                  {goal.description ? <Text style={sharedStyles.bodyText}>{goal.description}</Text> : null}

                  <ProgressBar value={goal.progress} max={100} height={7} showPct label="Progress" />

                  {goal.milestones.map((milestone, index) => (
                    <Pressable
                      key={index}
                      onPress={() => toggleMilestone(goal, index)}
                      style={styles.milestoneRow}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: milestone.done }}
                     accessibilityLabel="✓">
                      <View style={[styles.checkbox, milestone.done && styles.checkboxOn]}>
                        {milestone.done && <Text style={styles.checkMark}>✓</Text>}
                      </View>
                      <Text style={[styles.milestoneText, milestone.done && styles.milestoneDone]}>
                        {milestone.title}
                      </Text>
                    </Pressable>
                  ))}

                  {goal.status === 'completed' && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}>
                      <CheckCircle2 size={13} color={theme.colors.success} />
                      <Text style={[sharedStyles.metaText, { color: theme.colors.success }]}>Goal completed</Text>
                    </View>
                  )}
                </Card>
              ))}
            </AsyncView>
          </ScrollView>
        )}

        {/* Modals */}
        <MentorModal mentor={selected} visible={!!selected} onClose={() => setSelected(null)} onRequested={refreshAll} />
        <BookSessionModal
          visible={showBook}
          connections={overview?.connections || []}
          onClose={() => setShowBook(false)}
          onBooked={refreshAll}
        />
        <GoalModal visible={showGoal} onClose={() => setShowGoal(false)} onCreated={refreshAll} />
        <CancelSessionModal
          visible={!!cancelSession}
          session={cancelSession}
          onClose={() => setCancelSession(null)}
          onCancelled={refreshAll}
        />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

// ─── Styles ───────────────────────────────────────────────────
const styles = StyleSheet.create({
  heroStats: {
    flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md), marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.lg, marginBottom: theme.spacing.lg,
  },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatValue: { fontSize: 19, fontWeight: '800', color: theme.colors.white },
  heroStatLabel: { fontSize: 10, color: 'rgba(255,255,255,0.75)', marginTop: 2, fontWeight: '600' },
  tabBar: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.colors.slate200 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: theme.colors.brandPrimary },
  tabLabel: { fontSize: 12, color: theme.colors.muted, fontWeight: '600' },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md,
    paddingHorizontal: theme.screen.pad(12), borderRadius: theme.radius.lg,
    borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceSecondary,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: theme.colors.onSurface },
  filterRow: { paddingVertical: theme.spacing.md },
  cardTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.onSurface },
  cardSub: { fontSize: 12, color: theme.colors.muted, marginTop: 2 },
  goalBox: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.surface, borderRadius: theme.radius.md, padding: theme.screen.pad(10) },
  goalBoxText: { flex: 1, fontSize: 12, color: theme.colors.onSurface, fontWeight: '600' },
  sessionIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: theme.colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  milestoneRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  checkbox: { width: 19, height: 19, borderRadius: 5, borderWidth: 1.5, borderColor: theme.colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: theme.colors.success, borderColor: theme.colors.success },
  checkMark: { color: theme.colors.white, fontSize: 11, fontWeight: '900' },
  milestoneText: { flex: 1, fontSize: 13, color: theme.colors.onSurface },
  milestoneDone: { textDecorationLine: 'line-through', color: theme.colors.muted }
});
