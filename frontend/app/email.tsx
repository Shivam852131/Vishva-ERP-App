import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Animated,
  TextInput,
  Switch,
  Alert,
  Linking,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, GradientButton, PageHeader, AsyncView } from '@/src/ui';
import { api } from '@/src/api';
import { useFetch } from '@/src/hooks/useFetch';
import { router } from '@/src/navigation/router';
import { subscribeRealtime } from '@/src/realtime/socket';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  Mail,
  Send,
  Inbox,
  Star,
  Trash2,
  Archive,
  Search,
  Clock,
  Paperclip,
  Settings,
  Zap,
} from 'lucide-react-native';

const EMAIL_CATEGORIES: Record<string, { color: string; label: string }> = {
  exam: { color: theme.colors.brand, label: 'Exam' },
  fee: { color: theme.colors.warning, label: 'Finance' },
  event: { color: theme.colors.success, label: 'Event' },
  library: { color: theme.colors.cyan500, label: 'Library' },
  admin: { color: theme.colors.pink500, label: 'Admin' },
  info: { color: theme.colors.brand, label: 'Notice' },
};

export default function EmailIntegration() {
  const { data: rawEmails, loading, error, refresh } = useFetch<any>('/notifications');
  const { data: prefResp } = useFetch<any>('/notification-preferences/preferences');

  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [prefOverride, setPrefOverride] = useState<{ dailyDigest: boolean; instantAlerts: boolean; weeklyReport: boolean } | null>(null);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [archivedIds, setArchivedIds] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const listScrollRef = useRef<ScrollView>(null);

  const emailPrefs = useMemo(() => {
    if (prefOverride) return prefOverride;
    const p = prefResp?.prefs?.preferences;
    return {
      instantAlerts: p?.fees?.email ?? true,
      dailyDigest: p?.messages?.email ?? false,
      weeklyReport: p?.progressReport?.email ?? false,
    };
  }, [prefOverride, prefResp]);

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [fadeAnim]);

  useEffect(() => {
    const unsub = subscribeRealtime<any>('notification', () => refresh());
    return () => unsub();
  }, [refresh]);

  const normalizedList: any[] = (Array.isArray(rawEmails) ? rawEmails : (rawEmails?.notifications || rawEmails?.data || []))
    .map((e: any) => {
      const id = String(e.id || e._id || Math.random());
      const from = String(e.from || e.senderName || 'Vishva ERP');
      const subject = String(e.subject || e.title || 'Campus Update');
      const preview = String(e.preview || e.body || '');
      const created = e.created_at || e.createdAt;
      const time = e.time || (created ? new Date(created).toLocaleDateString() : 'Recent');
      const category = String(e.category || e.type || 'info');
      return {
        ...e,
        id,
        from,
        subject,
        preview,
        time,
        category,
        starred: starredIds.has(id) ? !e.starred : Boolean(e.starred),
        read: readIds.has(id) ? true : Boolean(e.read || e.isRead),
      };
    })
    .filter((e: any) => !archivedIds.has(e.id));

  const unreadCount = normalizedList.filter((e: any) => !e.read).length;
  const starredCount = normalizedList.filter((e: any) => e.starred).length;
  const EMAIL_FILTERS = [
    { key: 'all', label: 'All Mail', icon: Inbox, count: normalizedList.length },
    { key: 'unread', label: 'Unread', icon: Mail, count: unreadCount },
    { key: 'starred', label: 'Starred', icon: Star, count: starredCount },
  ];

  const filteredEmails = normalizedList
    .filter((e: any) => {
      if (filter === 'unread') return !e.read;
      if (filter === 'starred') return e.starred;
      return true;
    })
    .filter((e: any) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return e.subject.toLowerCase().includes(q) || e.from.toLowerCase().includes(q) || e.preview.toLowerCase().includes(q);
    });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refresh();
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
  }, [refresh]);

  const toggleStar = (id: string) => {
    setStarredIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const markRead = (id: string) => {
    setReadIds((prev) => new Set(prev).add(id));
    setSelectedEmail(id);
    api(`/notifications/read/${id}`, { method: 'POST' }).catch(() => {});
  };

  const handleArchiveSelected = (id: string) => {
    setArchivedIds((prev) => new Set(prev).add(id));
    setSelectedEmail(null);
    api(`/notifications/read/${id}`, { method: 'POST' }).catch(() => {});
  };

  const handleDeleteSelected = async (id: string) => {
    try {
      await api(`/notifications/${id}`, { method: 'DELETE' });
      setArchivedIds((prev) => new Set(prev).add(id));
      setSelectedEmail(null);
      refresh();
    } catch (e: any) {
      Alert.alert('Delete Failed', e?.message || 'Could not remove message.');
    }
  };

  const updatePref = async (key: 'instantAlerts' | 'dailyDigest' | 'weeklyReport', val: boolean) => {
    const prevOverride = prefOverride;
    const next = { ...emailPrefs, [key]: val };
    setPrefOverride(next);
    try {
      const basePrefs = prefResp?.prefs?.preferences || {};
      await api('/notification-preferences/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          channels: { email: true },
          preferences: {
            ...basePrefs,
            fees: { ...(basePrefs.fees || {}), email: next.instantAlerts },
            messages: { ...(basePrefs.messages || {}), email: next.dailyDigest },
            progressReport: { ...(basePrefs.progressReport || {}), email: next.weeklyReport },
          },
        }),
      });
    } catch (e: any) {
      setPrefOverride(prevOverride);
      Alert.alert('Save Failed', e?.message || 'Could not save email preferences.');
    }
  };

  const handleSendTestEmail = async () => {
    if (sendingTest) return;
    setSendingTest(true);
    try {
      const res: any = await api('/notification-preferences/test', {
        method: 'POST',
        body: JSON.stringify({ channel: 'email' }),
      });
      refresh();
      Alert.alert(
        'Test Email Triggered',
        res?.result?.success
          ? 'Live SMTP test email sent and logged to your inbox.'
          : 'Test alert synced to your real-time inbox (configure SMTP on backend for external relay).',
      );
    } catch (e: any) {
      Alert.alert('Test Failed', e?.message || 'Could not send test email.');
    } finally {
      setSendingTest(false);
    }
  };

  const selected = normalizedList.find((e: any) => e.id === selectedEmail);

  if (selected) {
    const cat = EMAIL_CATEGORIES[selected.category] || { color: theme.colors.muted, label: 'Other' };
    return (
      <ErrorBoundary>
        <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
          <SafeAreaView edges={['top']} style={{ flex: 1 }}>
            <View style={styles.detailHeader}>
              <Pressable onPress={() => setSelectedEmail(null)} style={styles.backBtn} accessibilityLabel="Go back to inbox" accessibilityRole="button" hitSlop={8}>
                <Text style={{ fontSize: 18, color: theme.colors.brand }}>←</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', fontSize: 14, color: theme.colors.text }} numberOfLines={1}>{selected.subject}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Pressable onPress={() => handleArchiveSelected(selected.id)} style={styles.headerIconBtn} accessibilityLabel="Archive" accessibilityRole="button" hitSlop={8}>
                  <Archive size={16} color={theme.colors.muted} />
                </Pressable>
                <Pressable onPress={() => handleDeleteSelected(selected.id)} style={styles.headerIconBtn} accessibilityLabel="Delete" accessibilityRole="button" hitSlop={8}>
                  <Trash2 size={16} color={theme.colors.muted} />
                </Pressable>
              </View>
            </View>

            <ScrollView contentContainerStyle={{ padding: theme.screen.pad(16), gap: 14 }}>
              <Card style={{ padding: theme.screen.pad(16), gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <View style={[styles.senderAvatar, { backgroundColor: cat.color + '15' }]}>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: cat.color }}>{(selected.from || 'V')[0]}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: theme.colors.text }}>{selected.from}</Text>
                      <Text style={{ fontSize: 11, color: theme.colors.muted }}>{selected.time}</Text>
                    </View>
                  </View>
                  <View style={[styles.catBadge, { backgroundColor: cat.color + '15' }]}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: cat.color }}>{cat.label}</Text>
                  </View>
                </View>
              </Card>

              <Card style={{ padding: theme.screen.pad(16), gap: 12 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: theme.colors.text }}>{selected.subject}</Text>
                <Text style={{ fontSize: 13, color: theme.colors.muted, lineHeight: 20 }}>
                  {selected.preview}
                </Text>
                {selected.hasAttachment && (
                  <View style={styles.attachment}>
                    <View style={styles.attachIcon}><Text style={{ fontSize: 14 }}>📄</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: theme.colors.text }}>attachment.pdf</Text>
                      <Text style={{ fontSize: 10, color: theme.colors.muted }}>245 KB</Text>
                    </View>
                  </View>
                )}
              </Card>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <GradientButton label="Reply in Messages" onPress={() => router.push('/chat' as any)} />
                </View>
                <View style={{ flex: 1 }}>
                  <GradientButton
                    label="Forward Mail"
                    onPress={() => Linking.openURL(`mailto:?subject=${encodeURIComponent(`Fwd: ${selected.subject}`)}&body=${encodeURIComponent(selected.preview)}`).catch(() => {})}
                    colors={[theme.colors.muted, theme.colors.borderStrong]}
                  />
                </View>
              </View>
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <PageHeader
            title="Email Integration"
            subtitle={`${unreadCount} unread messages`}
            tone="dark"
            gradient={[theme.colors.brand, theme.colors.violet600]}
            badge={<View style={styles.heroIcon}><Mail size={22} color={theme.colors.white} /></View>}
            rightAction={
              <Pressable
                onPress={() => listScrollRef.current?.scrollToEnd({ animated: true })}
                style={styles.settingsBtn}
                accessibilityLabel="Email settings"
                accessibilityRole="button"
                hitSlop={8}
              >
                <Settings size={18} color={theme.colors.white} />
              </Pressable>
            }
            style={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}
          />

          <View style={{ flex: 1, overflow: 'hidden', backgroundColor: theme.colors.surface }}>
          <View style={styles.searchBox}>
            <Search size={16} color={theme.colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search emails..."
              placeholderTextColor={theme.colors.muted}
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar} contentContainerStyle={styles.filterScroll}>
            {EMAIL_FILTERS.map((f) => {
              const Icon = f.icon;
              return (
                <Pressable
                  key={f.key}
                  onPress={() => setFilter(f.key)}
                  style={[styles.filterChip, filter === f.key && styles.filterActive]}
                  accessibilityLabel={f.label}
                  accessibilityRole="button"
                >
                  <Icon size={14} color={filter === f.key ? theme.colors.white : theme.colors.muted} />
                  <Text style={[styles.filterText, filter === f.key && { color: theme.colors.white }]}>{f.label}</Text>
                  <View style={[styles.filterBadge, filter === f.key && { backgroundColor: 'rgba(255,255,255,0.3)' }]}>
                    <Text style={[styles.filterBadgeText, filter === f.key && { color: theme.colors.white }]}>{f.count}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <ScrollView
            ref={listScrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: theme.screen.pad(16), gap: 8, paddingBottom: 100 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brand} />}
          >
            <AsyncView
              loading={loading && !rawEmails}
              error={error}
              onRetry={refresh}
              empty={!loading && !error && filteredEmails.length === 0}
              emptyNode={
                <View style={{ alignItems: 'center', marginTop: 28, marginBottom: 12, gap: 8 }}>
                  <Mail size={32} color={theme.colors.muted} />
                  <Text style={{ fontSize: 14, color: theme.colors.muted, fontWeight: '600' }}>No emails yet</Text>
                  <Text style={{ fontSize: 12, color: theme.colors.muted, textAlign: 'center' }}>
                    Send a test email below to verify live SMTP and real-time inbox sync.
                  </Text>
                </View>
              }
            >
              {filteredEmails.map((email) => {
                const cat = EMAIL_CATEGORIES[email.category] || { color: theme.colors.muted, label: 'Other' };
                return (
                  <Pressable key={email.id} onPress={() => markRead(email.id)} accessibilityLabel={`Open ${email.subject}`} accessibilityRole="button">
                    <Card style={[styles.emailCard, !email.read && styles.emailUnread]}>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                        <View style={[styles.senderAvatar, { backgroundColor: cat.color + '15' }]}>
                          <Text style={{ fontSize: 14, fontWeight: '800', color: cat.color }}>{(email.from || 'V')[0]}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text style={[styles.emailFrom, !email.read && { fontWeight: '800' }]} numberOfLines={1}>{email.from}</Text>
                            <Text style={styles.emailTime}>{email.time}</Text>
                          </View>
                          <Text style={[styles.emailSubject, !email.read && { fontWeight: '700', color: theme.colors.text }]} numberOfLines={1}>{email.subject}</Text>
                          <Text style={styles.emailPreview} numberOfLines={2}>{email.preview}</Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                            <View style={[styles.catBadge, { backgroundColor: cat.color + '15' }]}>
                              <Text style={{ fontSize: 9, fontWeight: '700', color: cat.color }}>{cat.label}</Text>
                            </View>
                            {email.hasAttachment && <Paperclip size={12} color={theme.colors.muted} />}
                          </View>
                        </View>
                        <Pressable onPress={() => toggleStar(email.id)} accessibilityLabel="Toggle star" accessibilityRole="button" hitSlop={8}>
                          <Star size={16} color={email.starred ? theme.colors.warning : theme.colors.slate200} fill={email.starred ? theme.colors.warning : 'transparent'} />
                        </Pressable>
                      </View>
                    </Card>
                  </Pressable>
                );
              })}
            </AsyncView>

            <SectionTitle>Email Preferences</SectionTitle>
            <Card style={{ padding: theme.screen.pad(16), gap: 10 }}>
              {[
                { key: 'instantAlerts', label: 'Instant Email Alerts', desc: 'Get notified immediately for important updates', icon: Zap, color: theme.colors.brand },
                { key: 'dailyDigest', label: 'Daily Digest', desc: 'Summary of all notifications at 6 PM', icon: Clock, color: theme.colors.emerald600 },
                { key: 'weeklyReport', label: 'Weekly Report', desc: 'Weekly academic progress report', icon: Send, color: theme.colors.violet600 },
              ].map((pref) => {
                const Icon = pref.icon;
                return (
                  <View key={pref.key} style={styles.prefRow}>
                    <View style={[styles.prefIcon, { backgroundColor: pref.color + '15' }]}><Icon size={16} color={pref.color} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: theme.colors.text }}>{pref.label}</Text>
                      <Text style={{ fontSize: 10, color: theme.colors.muted }}>{pref.desc}</Text>
                    </View>
                    <Switch
                      value={(emailPrefs as any)[pref.key]}
                      onValueChange={(v) => updatePref(pref.key as any, v)}
                      trackColor={{ false: theme.colors.border, true: pref.color + '60' }}
                      thumbColor={theme.colors.white}
                      accessibilityLabel={pref.label}
                      accessibilityRole="switch"
                    />
                  </View>
                );
              })}
              <GradientButton
                label={sendingTest ? 'Sending Test...' : 'Send Test Email'}
                onPress={handleSendTestEmail}
                disabled={sendingTest}
              />
            </Card>
          </ScrollView>
          </View>
        </SafeAreaView>
      </Animated.View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  heroIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  settingsBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 12, backgroundColor: theme.colors.surfaceSecondary, borderRadius: 12, paddingHorizontal: theme.screen.pad(14), paddingVertical: 10, borderWidth: 1, borderColor: theme.colors.border },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },
  filterBar: { flexGrow: 0, flexShrink: 0 },
  filterScroll: { paddingHorizontal: theme.screen.pad(16), paddingVertical: 8, gap: 8, alignItems: 'center' },
  filterChip: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: theme.screen.pad(12), height: 34, maxHeight: 34, borderRadius: 20, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  filterActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  filterText: { fontSize: 12, fontWeight: '600', color: theme.colors.muted },
  filterBadge: { backgroundColor: theme.colors.surfaceTertiary, borderRadius: 8, paddingHorizontal: theme.screen.pad(5), paddingVertical: 1 },
  filterBadgeText: { fontSize: 10, fontWeight: '700', color: theme.colors.muted },
  emailCard: { padding: theme.screen.pad(14), gap: 6 },
  emailUnread: { borderLeftWidth: 3, borderLeftColor: theme.colors.brand },
  senderAvatar: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  emailFrom: { fontSize: 12, fontWeight: '600', color: theme.colors.text, flex: 1 },
  emailTime: { fontSize: 10, color: theme.colors.muted },
  emailSubject: { fontSize: 13, fontWeight: '600', color: theme.colors.text, marginTop: 2 },
  emailPreview: { fontSize: 11, color: theme.colors.muted, lineHeight: 16, marginTop: 2 },
  catBadge: { borderRadius: 6, paddingHorizontal: theme.screen.pad(6), paddingVertical: 2 },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: theme.screen.pad(16), paddingTop: 48, paddingBottom: 12, backgroundColor: theme.colors.surfaceSecondary, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  headerIconBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: theme.colors.surfaceTertiary, alignItems: 'center', justifyContent: 'center' },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.colors.surfaceTertiary, borderRadius: 10, padding: theme.screen.pad(10), borderWidth: 1, borderColor: theme.colors.border },
  attachIcon: { width: 36, height: 36, borderRadius: 8, backgroundColor: theme.colors.red100, alignItems: 'center', justifyContent: 'center' },
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.divider },
  prefIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
