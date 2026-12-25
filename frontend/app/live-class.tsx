import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert, FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from '@/src/navigation/router';
import {
  Send, Hand, MessageCircle, HelpCircle, BarChart3,
  Users, ChevronUp, Radio, CheckCircle2, Plus, X, Video,
  Clock, CalendarDays,
} from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { useFetch } from '@/src/hooks/useFetch';
import { api } from '@/src/api';
import type { LiveSessionDetail, LiveMessage, LiveQuestion, LivePoll, LiveParticipant } from '@/src/types';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme } from '@/src/theme';
import { AsyncView, Button, EmptyState, PageHeader, ProgressBar } from '@/src/ui';
import { connectRealtime, subscribeRealtime } from '@/src/realtime/socket';
import {
  fetchMeetingInfo, requestMeetingPermissions, isGoogleMeetUrl, confirmOpenInBrowser,
} from '@/src/jitsi/meeting';
import type { MeetingInfo } from '@/src/jitsi/meeting';
import { JitsiMeetingModal } from '@/src/jitsi/JitsiMeetingModal';
import { confirmDestructive } from '@/src/utils/confirm';
import sharedStyles from '@/src/screens/live-class/sharedStyles';
import StatusPill from '@/src/screens/live-class/StatusPill';
import ChatPanel from '@/src/screens/live-class/ChatPanel';
import QAPanel from '@/src/screens/live-class/QAPanel';
import PollsPanel from '@/src/screens/live-class/PollsPanel';
import PeoplePanel from '@/src/screens/live-class/PeoplePanel';

const TABS = [
  { key: 'chat', label: 'Chat', icon: MessageCircle },
  { key: 'qa', label: 'Q&A', icon: HelpCircle },
  { key: 'polls', label: 'Polls', icon: BarChart3 },
  { key: 'people', label: 'People', icon: Users },
];

function elapsed(startIso: string) {
  const ms = Date.now() - new Date(startIso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** "Tue, 22 Oct · 6:57 PM" — readable schedule time (empty for bad input). */
function formatWhen(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Friendly countdown: "in 5 min" / "in 2h 10m" / "starting soon". */
function untilText(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (isNaN(ms)) return '';
  if (ms <= 0) return 'starting soon';
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'in under a min';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `in ${d}d ${h % 24}h`;
}

// ─── Screen ─────────────────────────────────────────────────────
export default function LiveClassRoom() {
  const params = useLocalSearchParams<{ id: string }>();
  const sessionId = String(params.id || '');
  const { user } = useAuth();
  const { data, loading, error, refresh } = useFetch<LiveSessionDetail>(sessionId ? `/live-classes/${sessionId}` : null);
  const { data: messages } = useFetch<LiveMessage[]>(sessionId ? `/live-classes/${sessionId}/messages` : null);

  const [tab, setTab] = useState('chat');
  const [joined, setJoined] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [busy, setBusy] = useState(false);
  const joinedRef = useRef(false);

  const isHost = !!data?.is_host;

  // Socket room subscription — subscribe on mount, unsubscribe on unmount
  useEffect(() => {
    if (!sessionId) return;
    let socketRef: any = null;
    let active = true;
    connectRealtime().then(socket => {
      if (!active || !socket) return;
      socketRef = socket;
      socket.emit('live:subscribe', sessionId);
    });
    return () => {
      active = false;
      if (socketRef) {
        try { socketRef.emit('live:unsubscribe', sessionId); } catch {}
      }
    };
  }, [sessionId]);

  // Sync joined state from server
  useEffect(() => {
    if (data?.joined) {
      setJoined(true);
      joinedRef.current = true;
    }
  }, [data?.joined]);

  // Listen for status changes (started/ended)
  useEffect(() => subscribeRealtime<{ sessionId: string; status: string }>('live:status', () => refresh()), [refresh]);

  // Refresh the countdown ("in 5 min") and elapsed labels every 30s instead
  // of only when a socket event happens to arrive.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!data || data.status === 'ended') return;
    const timer = setInterval(() => tick(v => v + 1), 30000);
    return () => clearInterval(timer);
  }, [data]);

  // ── In-app meeting (Jitsi) ──────────────────────────────────────────────
  const [creatingMeet, setCreatingMeet] = useState(false);
  const [meetingLoading, setMeetingLoading] = useState(false);
  const [activeMeeting, setActiveMeeting] = useState<MeetingInfo | null>(null);
  const meetingBusyRef = useRef(false);
  const meetingUrl: string | null = data?.meeting_url || null;
  const isGoogleMeeting = isGoogleMeetUrl(meetingUrl);
  // Exactly one primary CTA per state: Start/Join own it before the class is
  // running; "Open meeting" owns it once the host is live or the student has
  // joined (before that, joining is what records attendance, so it leads).
  const meetIsPrimary = (isHost && data?.status === 'live') || (!isHost && !!joined);

  /**
   * Open this class's meeting *inside* the app.
   *
   * The Jitsi room renders on a full-screen in-app surface — the native SDK
   * when its runtime is linked, an in-app WebView otherwise — so the meeting
   * never leaves the app. Only a provider that genuinely cannot be embedded
   * (Google Meet) falls through to the explicit confirmation dialog; nothing
   * here silently redirects to Chrome like the old `Linking.openURL` flow did.
   */
  const openMeeting = useCallback(async () => {
    if (meetingBusyRef.current) return;
    meetingBusyRef.current = true;
    setMeetingLoading(true);
    try {
      const info = await fetchMeetingInfo(sessionId);
      if (isGoogleMeetUrl(info.room_url)) {
        confirmOpenInBrowser(info.room_url, {
          title: 'Open meeting',
          message: 'Google Meet can only open in your browser. Continue?',
        });
      } else {
        // Ask before the in-app surface triggers its own permission prompts.
        await requestMeetingPermissions();
        setActiveMeeting(info);
      }
    } catch (e: any) {
      Alert.alert('Could not open meeting', e?.message || 'Please try again.');
    } finally {
      meetingBusyRef.current = false;
      setMeetingLoading(false);
    }
  }, [sessionId]);

  const openGoogleMeet = useCallback(() => {
    if (!meetingUrl) return;
    // Google Meet can never be embedded in-app, so this stays a clearly
    // labeled, consented browser open — never the default meeting flow.
    confirmOpenInBrowser(meetingUrl, {
      title: 'Open Google Meet',
      message: 'Google Meet can only open in your browser. Continue?',
    });
  }, [meetingUrl]);

  const createMeetLink = useCallback(async () => {
    if (creatingMeet) return;
    setCreatingMeet(true);
    try {
      const res = await api<{ meeting_url: string }>('/google/meet/link', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'live_class', targetId: sessionId }),
      });
      if (res?.meeting_url) {
        refresh();
        Alert.alert('Google Meet ready', 'A Meet link was created for this class and shared with everyone.');
      }
    } catch (e: any) {
      Alert.alert('Could not create link', e?.message || 'Please try again.');
    } finally {
      setCreatingMeet(false);
    }
  }, [sessionId, creatingMeet, refresh]);

  const join = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api(`/live-classes/${sessionId}/join`, { method: 'POST' });
      setJoined(true);
      joinedRef.current = true;
      refresh();
      // Student join opens the meeting in-app (requirement 4).
      await openMeeting();
    } catch (e: any) {
      Alert.alert('Could not join', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  }, [sessionId, busy, refresh, openMeeting]);

  const leave = useCallback(async () => {
    try {
      await api(`/live-classes/${sessionId}/leave`, { method: 'POST', body: JSON.stringify({}) });
    } catch {}
    joinedRef.current = false;
    setJoined(false);
    refresh();
  }, [sessionId, refresh]);

  // Cleanup: leave on unmount
  useEffect(() => () => {
    if (joinedRef.current) {
      api(`/live-classes/${sessionId}/leave`, { method: 'POST', body: JSON.stringify({}) }).catch(() => {});
    }
  }, [sessionId]);

  const toggleHand = async () => {
    const next = !handRaised;
    setHandRaised(next);
    try {
      await api(`/live-classes/${sessionId}/hand`, { method: 'POST', body: JSON.stringify({ raised: next }) });
    } catch (e: any) {
      setHandRaised(!next);
      Alert.alert('Could not update', e?.message || 'Please try again.');
    }
  };

  const startClass = async () => {
    try {
      await api(`/live-classes/${sessionId}/start`, { method: 'POST' });
      refresh();
      // Teacher start opens the meeting in-app (requirement 3).
      await openMeeting();
    } catch (e: any) {
      Alert.alert('Could not start', e?.message || 'Please try again.');
    }
  };

  const endClass = async () => {
    confirmDestructive({
      title: 'End this class?',
      message: 'Participants will be disconnected and attendance finalised.',
      confirmLabel: 'End class',
      onConfirm: async () => {
        try {
          await api(`/live-classes/${sessionId}/end`, { method: 'POST', body: JSON.stringify({}) });
          refresh();
        } catch (e: any) {
          Alert.alert('Could not end', e?.message || 'Please try again.');
        }
      },
    });
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        {/* Header */}
        <PageHeader
          title={data?.title || 'Live class'}
          badge={data ? <StatusPill status={data.status} /> : undefined}
          testID="back-btn"
          rightAction={
            joined && data?.status === 'live' && !isHost ? (
              <Pressable
                onPress={toggleHand}
                style={[styles.handBtn, handRaised && styles.handBtnActive]}
                accessibilityLabel={handRaised ? 'Lower hand' : 'Raise hand'}
               accessibilityRole="button" hitSlop={8}>
                <Hand size={16} color={handRaised ? theme.colors.white : theme.colors.warning} />
              </Pressable>
            ) : undefined
          }
        />

        <AsyncView loading={loading && !data} error={error} onRetry={refresh} empty={false}>
          {data && (
            <View style={styles.roomBody}>
              {/* Class stage: status → live stats → actions → meeting entry,
                  in one card so the room reads top-to-bottom as "what is
                  happening, then what to do about it". */}
              <View style={styles.stageCard}>
                {/* Status strip */}
                <View style={[styles.stageStatus, data.status === 'ended' && styles.stageStatusSolo]}>
                  {data.status === 'live' ? (
                    <>
                      <View style={sharedStyles.pillLive} accessibilityLabel="Live now">
                        <View style={sharedStyles.pillLiveDot} />
                        <Text style={sharedStyles.pillLiveText}>LIVE</Text>
                      </View>
                      <Text style={styles.stageStatusText}>Class in session</Text>
                    </>
                  ) : data.status === 'ended' ? (
                    <>
                      <CheckCircle2 size={14} color={theme.colors.muted} />
                      <Text style={[styles.stageStatusText, styles.stageStatusMuted]}>
                        This class has ended. You can still read the chat and Q&A.
                      </Text>
                    </>
                  ) : (
                    <>
                      <CalendarDays size={14} color={theme.colors.brandPrimary} />
                      <Text style={styles.stageStatusText}>Starts {formatWhen(data.scheduled_at)}</Text>
                      {untilText(data.scheduled_at) ? (
                        <View style={styles.countChip}>
                          <Text style={styles.countChipText}>{untilText(data.scheduled_at)}</Text>
                        </View>
                      ) : null}
                    </>
                  )}
                </View>

                {/* Live stats */}
                {data.status === 'live' && (
                  <View style={styles.statsRow}>
                    <View style={styles.statChip}>
                      <Users size={12} color={theme.colors.brandPrimary} />
                      <Text style={styles.statText}>{data.active_count || 0} watching</Text>
                    </View>
                    {data.started_at ? (
                      <View style={styles.statChip}>
                        <Clock size={12} color={theme.colors.brandPrimary} />
                        <Text style={styles.statText}>{elapsed(data.started_at)} elapsed</Text>
                      </View>
                    ) : null}
                    <View style={styles.statChip}>
                      <Radio size={12} color={theme.colors.brandPrimary} />
                      <Text style={styles.statText}>{isHost ? 'Host' : joined ? 'Joined' : 'Not joined'}</Text>
                    </View>
                  </View>
                )}

                {/* Action Bar */}
                {isHost && data.status === 'scheduled' && (
                  <View style={styles.stageActions}>
                    <Button label="Start class" icon={<Radio size={14} color={theme.colors.white} />} onPress={startClass} style={{ flex: 1 }} />
                  </View>
                )}
                {isHost && data.status === 'live' && (
                  <View style={styles.stageActions}>
                    <Button label="End class" variant="secondary" onPress={endClass} style={{ flex: 1 }} />
                  </View>
                )}
                {!isHost && data.status !== 'ended' && (
                  <View style={styles.stageActions}>
                    {joined ? (
                      <Button label="Leave class" variant="secondary" onPress={leave} style={{ flex: 1 }} />
                    ) : (
                      <Button label="Join class" loading={busy} onPress={join} style={{ flex: 1 }} />
                    )}
                  </View>
                )}

                {/* In-app meeting (Jitsi) + optional Google Meet management */}
                {data.status !== 'ended' && (
                  <View testID="meet-row" style={styles.meetRow}>
                    {/* Always available: the server derives a stable, embeddable
                        Jitsi room for this session, so teacher and students all
                        open the same meeting in-app. */}
                    <Button
                      label="Open meeting"
                      variant={meetIsPrimary ? 'primary' : 'secondary'}
                      icon={<Video size={14} color={meetIsPrimary ? theme.colors.white : theme.colors.brandPrimary} />}
                      loading={meetingLoading}
                      onPress={openMeeting}
                      style={{ flex: 1 }}
                    />
                    {/* Preserve Google Meet: a host can still mint a link when
                        there is none (Google Meet can never be embedded in-app). */}
                    {isHost && !meetingUrl && (
                      <Button
                        label={creatingMeet ? 'Creating Meet link…' : 'Create Google Meet link'}
                        variant="secondary"
                        loading={creatingMeet}
                        onPress={createMeetLink}
                        style={{ flex: 1 }}
                      />
                    )}
                    {/* …or explicitly open an existing Google link in a browser. */}
                    {isHost && isGoogleMeeting && (
                      <Button label="Google Meet" variant="secondary" onPress={openGoogleMeet} style={{ flex: 1 }} />
                    )}
                  </View>
                )}
              </View>

              {/* Tab Bar */}
              <View style={styles.tabBar}>
                {TABS.map(t => {
                  const Icon = t.icon;
                  const active = tab === t.key;
                  return (
                    <Pressable key={t.key} onPress={() => setTab(t.key)} style={[styles.tab, active && styles.tabActive]} accessibilityLabel={`t.label`} accessibilityRole="button">
                      <Icon size={14} color={active ? theme.colors.brandPrimary : theme.colors.muted} />
                      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Panel */}
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={styles.panelContainer}
                keyboardVerticalOffset={0}
              >
                {tab === 'chat' && (
                  <ChatPanel
                    sessionId={sessionId}
                    initial={messages || []}
                    canPost={data.allow_chat !== false && data.status !== 'ended'}
                  />
                )}
                {tab === 'qa' && (
                  <QAPanel
                    sessionId={sessionId}
                    initial={data.questions || []}
                    isHost={isHost}
                    enabled={data.allow_questions !== false && data.status !== 'ended'}
                  />
                )}
                {tab === 'polls' && (
                  <PollsPanel sessionId={sessionId} initial={data.polls || []} isHost={isHost} />
                )}
                {tab === 'people' && (
                  <PeoplePanel participants={data.participants || []} />
                )}
              </KeyboardAvoidingView>
            </View>
          )}
        </AsyncView>

        {/* In-app meeting: native SDK when linked, in-app WebView otherwise. */}
        <JitsiMeetingModal
          visible={!!activeMeeting}
          meeting={activeMeeting}
          onClose={() => setActiveMeeting(null)}
        />
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.surface },
  handBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.amber100, borderWidth: 1, borderColor: theme.colors.amber200 },
  handBtnActive: { backgroundColor: theme.colors.warning, borderColor: theme.colors.warning },
  roomBody: { flex: 1 },
  stageCard: { marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md, marginBottom: theme.spacing.sm, backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden', ...theme.shadow.sm },
  stageStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingTop: theme.spacing.lg, paddingBottom: theme.spacing.md },
  stageStatusSolo: { paddingBottom: theme.spacing.lg },
  stageStatusText: { flex: 1, fontSize: 12, color: theme.colors.onSurface, fontWeight: '600' },
  stageStatusMuted: { color: theme.colors.muted, fontWeight: '500' },
  countChip: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandTertiary },
  countChipText: { fontSize: 10, fontWeight: '800', color: theme.colors.onBrandTertiary },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingBottom: theme.spacing.md },
  statChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandTertiary },
  statText: { fontSize: 11, fontWeight: '700', color: theme.colors.onBrandTertiary },
  stageActions: { flexDirection: 'row', gap: theme.spacing.sm, paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingBottom: theme.spacing.sm },
  meetRow: { flexDirection: 'row', gap: theme.spacing.sm, paddingHorizontal: theme.screen.pad(theme.spacing.lg), paddingBottom: theme.spacing.lg },
  tabBar: { flexDirection: 'row', gap: theme.spacing.xs, marginHorizontal: theme.spacing.lg, marginVertical: theme.spacing.sm, padding: theme.screen.pad(4), backgroundColor: theme.colors.surfaceTertiary, borderRadius: theme.radius.pill },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8, borderRadius: theme.radius.pill },
  tabActive: { backgroundColor: theme.colors.surfaceSecondary, ...theme.shadow.xs },
  tabLabel: { fontSize: 12, color: theme.colors.muted, fontWeight: '600' },
  tabLabelActive: { color: theme.colors.brandPrimary, fontWeight: '700' },
  panelContainer: { flex: 1 }
});
