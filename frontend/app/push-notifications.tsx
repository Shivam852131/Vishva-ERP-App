import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Animated,
  Switch,
  Modal,
  TextInput,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, PageHeader, AsyncView, GradientButton } from '@/src/ui';
import { api } from '@/src/api';
import { useFetch } from '@/src/hooks/useFetch';
import { useAuth } from '@/src/providers/AuthContext';
import { subscribeRealtime } from '@/src/realtime/socket';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  Smartphone,
  Bell,
  BellRing,
  ChevronRight,
  Volume2,
  VolumeX,
  Vibrate,
  Moon,
  Shield,
  Clock,
  GraduationCap,
  CreditCard,
  Calendar,
  BookOpen,
  MessageCircle,
  Radio,
  CheckCheck,
  X,
} from 'lucide-react-native';

const SOUND_OPTIONS = ['Campus Chime', 'Soft Bell', 'Urgent Tone', 'Silent'] as const;

const DEFAULT_CATEGORIES = [
  { key: 'attendance', prefKey: 'attendance', label: 'Attendance Alerts', icon: GraduationCap, color: theme.colors.error, desc: 'Below 75% threshold notifications', defaultEnabled: true, defaultSound: true },
  { key: 'fee', prefKey: 'fees', label: 'Fee Reminders', icon: CreditCard, color: theme.colors.warning, desc: 'Due date and payment confirmations', defaultEnabled: true, defaultSound: true },
  { key: 'exam', prefKey: 'exams', label: 'Exam Updates', icon: BookOpen, color: theme.colors.brand, desc: 'Results, schedules, and hall tickets', defaultEnabled: true, defaultSound: false },
  { key: 'event', prefKey: 'notices', label: 'Campus Events', icon: Calendar, color: theme.colors.success, desc: 'Events, fests, and activities', defaultEnabled: false, defaultSound: false },
  { key: 'assignment', prefKey: 'assignments', label: 'Assignments', icon: MessageCircle, color: theme.colors.violet500, desc: 'Deadlines and submissions', defaultEnabled: true, defaultSound: true },
  { key: 'library', prefKey: 'notices', label: 'Library', icon: BookOpen, color: theme.colors.cyan500, desc: 'Due dates and availability', defaultEnabled: false, defaultSound: false },
  { key: 'hostel', prefKey: 'messages', label: 'Hostel Updates', icon: Bell, color: theme.colors.pink500, desc: 'Maintenance and notices', defaultEnabled: true, defaultSound: false },
] as const;

export default function PushNotifications() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'college_admin' || user?.role === 'super_admin';

  const { data: rawHistory, loading, error, refresh } = useFetch<any>('/notifications');
  const { data: statusResp, refresh: refreshStatus } = useFetch<any>('/notifications/status');
  const { data: prefResp, refresh: refreshPrefs } = useFetch<any>('/notification-preferences/preferences');

  const [prefsOverride, setPrefsOverride] = useState<any | null>(null);
  const [liveNotifications, setLiveNotifications] = useState<any[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  // Quiet Hours Modal
  const [quietModalOpen, setQuietModalOpen] = useState(false);
  const [quietEnabledDraft, setQuietEnabledDraft] = useState(false);
  const [quietStartDraft, setQuietStartDraft] = useState('22:00');
  const [quietEndDraft, setQuietEndDraft] = useState('07:00');
  const [savingQuiet, setSavingQuiet] = useState(false);

  // Sound Modal
  const [soundModalOpen, setSoundModalOpen] = useState(false);

  // Admin / Super Admin Broadcast
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastTarget, setBroadcastTarget] = useState<'all' | 'student' | 'parent' | 'faculty' | 'staff'>('all');
  const [broadcasting, setBroadcasting] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [fadeAnim]);

  useEffect(() => {
    const unsubNotif = subscribeRealtime<any>('notification', (incoming) => {
      if (!incoming) return;
      const id = String(incoming.id || incoming._id || Date.now());
      setLiveNotifications((prev) => {
        if (prev.some((n) => String(n.id || n._id) === id)) return prev;
        return [incoming, ...prev];
      });
    });
    const unsubPrefs = subscribeRealtime<any>('notifications:prefs-updated', (updated) => {
      if (updated && typeof updated === 'object') {
        setPrefsOverride(updated);
      }
    });
    return () => {
      unsubNotif();
      unsubPrefs();
    };
  }, []);

  const effectivePrefs = useMemo(
    () => (prefsOverride !== null ? prefsOverride : (prefResp?.prefs || {})),
    [prefsOverride, prefResp],
  );

  const globalEnabled = effectivePrefs?.channels?.push ?? true;
  const pushSettings = useMemo(() => effectivePrefs?.pushSettings || {}, [effectivePrefs]);
  const quietHours = useMemo(() => effectivePrefs?.quietHours || {}, [effectivePrefs]);
  const categoryState = useMemo(() => pushSettings?.categories || {}, [pushSettings]);

  const categories = useMemo(
    () =>
      DEFAULT_CATEGORIES.map((c) => {
        const stored = categoryState?.[c.key];
        const prefBranch = effectivePrefs?.preferences?.[c.prefKey];
        const enabled =
          typeof stored?.enabled === 'boolean'
            ? stored.enabled
            : typeof prefBranch?.push === 'boolean'
              ? prefBranch.push
              : c.defaultEnabled;
        const sound = typeof stored?.sound === 'boolean' ? stored.sound : c.defaultSound;
        return { ...c, enabled, sound };
      }),
    [categoryState, effectivePrefs],
  );

  const notificationsList = useMemo(() => {
    const fetched = Array.isArray(rawHistory)
      ? rawHistory
      : Array.isArray(rawHistory?.notifications)
        ? rawHistory.notifications
        : Array.isArray(rawHistory?.data)
          ? rawHistory.data
          : [];
    const seen = new Set<string>();
    return [...liveNotifications, ...fetched]
      .map((item: any) => {
        const id = String(item.id || item._id || Math.random());
        const created = item.created_at || item.createdAt;
        return {
          ...item,
          id,
          title: item.title || 'Notification',
          body: item.body || '',
          time: item.time || (created ? new Date(created).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent'),
          read: readIds.has(id) ? true : Boolean(item.read || item.isRead),
        };
      })
      .filter((n) => {
        if (seen.has(n.id)) return false;
        seen.add(n.id);
        return true;
      });
  }, [rawHistory, liveNotifications, readIds]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refresh();
    refreshStatus();
    refreshPrefs();
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
  }, [refresh, refreshStatus, refreshPrefs]);

  const persistPreferences = async (patch: Record<string, any>) => {
    const prev = prefsOverride;
    const optimistic = {
      ...effectivePrefs,
      ...patch,
      channels: { ...(effectivePrefs?.channels || {}), ...(patch.channels || {}) },
      pushSettings: { ...(effectivePrefs?.pushSettings || {}), ...(patch.pushSettings || {}) },
      quietHours: { ...(effectivePrefs?.quietHours || {}), ...(patch.quietHours || {}) },
      preferences: { ...(effectivePrefs?.preferences || {}), ...(patch.preferences || {}) },
    };
    setPrefsOverride(optimistic);
    try {
      const res: any = await api('/notification-preferences/preferences', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (res?.prefs) setPrefsOverride(res.prefs);
    } catch (e: any) {
      setPrefsOverride(prev);
      Alert.alert('Save Failed', e?.message || 'Could not update push notification settings.');
    }
  };

  const handleToggleGlobal = (val: boolean) => {
    persistPreferences({
      channels: { ...(effectivePrefs?.channels || {}), push: val },
    });
  };

  const handleToggleCategory = (cat: (typeof categories)[number]) => {
    const nextEnabled = !cat.enabled;
    const nextCategories = {
      ...categoryState,
      [cat.key]: { enabled: nextEnabled, sound: cat.sound },
    };
    persistPreferences({
      pushSettings: { ...pushSettings, categories: nextCategories },
      preferences: {
        ...(effectivePrefs?.preferences || {}),
        [cat.prefKey]: {
          ...(effectivePrefs?.preferences?.[cat.prefKey] || {}),
          push: nextEnabled,
        },
      },
    });
  };

  const handleToggleSoundChip = (cat: (typeof categories)[number]) => {
    const nextSound = !cat.sound;
    const nextCategories = {
      ...categoryState,
      [cat.key]: { enabled: cat.enabled, sound: nextSound },
    };
    persistPreferences({
      pushSettings: { ...pushSettings, categories: nextCategories },
    });
  };

  const handleQuickSettingPress = (key: string) => {
    if (key === 'sound') {
      setSoundModalOpen(true);
      return;
    }
    if (key === 'vibrate') {
      const next = !(pushSettings?.vibrate ?? true);
      persistPreferences({ pushSettings: { ...pushSettings, vibrate: next } });
      return;
    }
    if (key === 'dnd') {
      const next = !pushSettings?.dnd;
      persistPreferences({ pushSettings: { ...pushSettings, dnd: next } });
      return;
    }
    if (key === 'priority') {
      const next = !pushSettings?.priorityOnly;
      persistPreferences({ pushSettings: { ...pushSettings, priorityOnly: next } });
      return;
    }
    if (key === 'quiet') {
      setQuietEnabledDraft(Boolean(quietHours?.enabled));
      setQuietStartDraft(quietHours?.start || '22:00');
      setQuietEndDraft(quietHours?.end || '07:00');
      setQuietModalOpen(true);
    }
  };

  const handleSaveQuietHours = async () => {
    const start = quietStartDraft.trim() || '22:00';
    const end = quietEndDraft.trim() || '07:00';
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
      Alert.alert('Invalid Format', 'Use 24-hour HH:MM format (e.g. 22:00 and 07:00).');
      return;
    }
    setSavingQuiet(true);
    try {
      await persistPreferences({
        quietHours: { ...quietHours, enabled: quietEnabledDraft, start, end },
      });
      setQuietModalOpen(false);
    } finally {
      setSavingQuiet(false);
    }
  };

  const handleSendTestPush = async () => {
    if (sendingTest) return;
    setSendingTest(true);
    try {
      const res: any = await api('/notifications/test-self', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Vishva ERP Live Test',
          body: 'Real-time push and Socket.IO alerts are active on your device.',
        }),
      });
      if (res?.notification) {
        setLiveNotifications((prev) => [res.notification, ...prev]);
      }
      refresh();
      Alert.alert('Test Dispatched', res?.message || 'Live test notification delivered.');
    } catch (e: any) {
      Alert.alert('Test Failed', e?.message || 'Could not dispatch test notification.');
    } finally {
      setSendingTest(false);
    }
  };

  const handleBroadcast = async () => {
    const title = broadcastTitle.trim();
    const body = broadcastBody.trim();
    if (!title || !body || broadcasting) {
      Alert.alert('Missing Details', 'Enter both a broadcast title and message.');
      return;
    }
    setBroadcasting(true);
    try {
      const res: any = await api('/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({ title, body, targetRole: broadcastTarget }),
      });
      setBroadcastTitle('');
      setBroadcastBody('');
      refresh();
      Alert.alert('Broadcast Sent', res?.message || 'Alert delivered in real time.');
    } catch (e: any) {
      Alert.alert('Broadcast Failed', e?.message || 'Could not dispatch campus broadcast.');
    } finally {
      setBroadcasting(false);
    }
  };

  const handleMarkRead = (id: string) => {
    setReadIds((prev) => new Set(prev).add(id));
    api(`/notifications/read/${id}`, { method: 'POST' }).catch(() => {});
  };

  const handleMarkAllRead = async () => {
    const ids = notificationsList.map((n) => n.id);
    setReadIds(new Set(ids));
    try {
      await api('/notifications/read-all', { method: 'POST' });
      refresh();
    } catch {
      // handled cleanly
    }
  };

  const soundValue = pushSettings?.soundName || 'Campus Chime';
  const vibrateOn = pushSettings?.vibrate ?? true;
  const dndOn = Boolean(pushSettings?.dnd);
  const priorityOn = Boolean(pushSettings?.priorityOnly);
  const quietLabel = quietHours?.enabled ? `${quietHours?.start || '22:00'} - ${quietHours?.end || '07:00'}` : 'Off';

  const quickSettings = [
    { key: 'sound', label: 'Notification Sound', icon: Volume2, color: theme.colors.brand, value: soundValue },
    { key: 'vibrate', label: 'Vibration', icon: Vibrate, color: theme.colors.emerald600, value: vibrateOn ? 'On' : 'Off' },
    { key: 'dnd', label: 'Do Not Disturb', icon: Moon, color: theme.colors.violet600, value: dndOn ? 'On' : 'Off' },
    { key: 'priority', label: 'Priority Only', icon: Shield, color: theme.colors.red600, value: priorityOn ? 'On' : 'Off' },
    { key: 'quiet', label: 'Quiet Hours', icon: Clock, color: theme.colors.amber600, value: quietLabel },
  ];

  const enabledCount = categories.filter((c) => c.enabled).length;

  return (
    <ErrorBoundary>
      <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
        <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
          <PageHeader
            title="Push Notifications"
            subtitle="Manage real-time alerts"
            tone="dark"
            gradient={[theme.colors.brand, theme.colors.violet600]}
            badge={<View style={styles.heroIcon}><Smartphone size={20} color={theme.colors.white} /></View>}
            rightAction={
              <Switch
                value={globalEnabled}
                onValueChange={handleToggleGlobal}
                trackColor={{ false: 'rgba(255,255,255,0.2)', true: theme.colors.white }}
                thumbColor={globalEnabled ? theme.colors.brand : theme.colors.muted}
                accessibilityLabel="Enable all notifications"
                accessibilityRole="switch"
              />
            }
            style={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}
          >
            <View style={{ paddingHorizontal: theme.screen.pad(16), paddingTop: 10, paddingBottom: 16 }}>
              <View style={styles.statusBar}>
                <View style={[styles.statusBadge, globalEnabled ? styles.statusOn : styles.statusOff]}>
                  {globalEnabled ? <BellRing size={12} color={theme.colors.white} /> : <Bell size={12} color={theme.colors.white} />}
                  <Text style={styles.statusText}>{globalEnabled ? 'Notifications ON' : 'Notifications OFF'}</Text>
                </View>
                <Text style={styles.statusCount}>
                  {enabledCount} of {categories.length} enabled • {statusResp?.deviceCount ?? 0} device(s)
                </Text>
              </View>
            </View>
          </PageHeader>

          <View style={styles.bodyClip}>
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: theme.screen.pad(16), gap: 14, paddingBottom: 100 }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.brand} />}
            >
              <Card style={{ padding: theme.screen.pad(14), gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: theme.colors.text, fontSize: 14 }}>Real-Time Delivery Test</Text>
                    <Text style={{ fontSize: 11, color: theme.colors.muted }}>
                      {statusResp?.pushEnabled ? 'FCM + Socket.IO stream connected' : 'In-app Socket.IO real-time stream active'}
                    </Text>
                  </View>
                </View>
                <GradientButton
                  label={sendingTest ? 'Dispatching...' : 'Send Test Push'}
                  onPress={handleSendTestPush}
                  disabled={sendingTest}
                />
              </Card>

              {isAdmin && (
                <Card style={{ padding: theme.screen.pad(14), gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Radio size={16} color={theme.colors.brand} />
                    <Text style={{ fontWeight: '800', color: theme.colors.text, fontSize: 14 }}>Broadcast Notification</Text>
                  </View>
                  <View style={styles.roleChips}>
                    {(['all', 'student', 'parent', 'faculty', 'staff'] as const).map((r) => (
                      <Pressable
                        key={r}
                        onPress={() => setBroadcastTarget(r)}
                        style={[styles.rolePill, broadcastTarget === r && styles.rolePillActive]}
                        accessibilityLabel={`Broadcast target ${r}`}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.rolePillTxt, broadcastTarget === r && { color: theme.colors.white }]}>
                          {r.charAt(0).toUpperCase() + r.slice(1)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    style={styles.input}
                    value={broadcastTitle}
                    onChangeText={setBroadcastTitle}
                    placeholder="Announcement title..."
                    placeholderTextColor={theme.colors.muted}
                  />
                  <TextInput
                    style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
                    value={broadcastBody}
                    onChangeText={setBroadcastBody}
                    placeholder="Broadcast alert message..."
                    placeholderTextColor={theme.colors.muted}
                    multiline
                  />
                  <GradientButton
                    label={broadcasting ? 'Broadcasting...' : 'Broadcast Live Alert'}
                    onPress={handleBroadcast}
                    disabled={broadcasting}
                  />
                </Card>
              )}

              <SectionTitle>Notification Categories</SectionTitle>
              {categories.map((cat) => {
                const Icon = cat.icon;
                return (
                  <Card key={cat.key} style={{ padding: theme.screen.pad(14), gap: 8, opacity: globalEnabled ? 1 : 0.5 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={[styles.catIcon, { backgroundColor: cat.color + '15' }]}>
                        <Icon size={18} color={cat.color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', color: theme.colors.text, fontSize: 13 }}>{cat.label}</Text>
                        <Text style={{ fontSize: 11, color: theme.colors.muted }}>{cat.desc}</Text>
                      </View>
                      <Switch
                        value={cat.enabled}
                        onValueChange={() => handleToggleCategory(cat)}
                        trackColor={{ false: theme.colors.border, true: cat.color + '60' }}
                        thumbColor={theme.colors.white}
                        disabled={!globalEnabled}
                        accessibilityLabel={cat.label}
                        accessibilityRole="switch"
                      />
                    </View>
                    {cat.enabled && (
                      <View style={{ flexDirection: 'row', gap: 8, marginLeft: 44 }}>
                        <Pressable
                          onPress={() => handleToggleSoundChip(cat)}
                          style={[styles.soundBtn, cat.sound && styles.soundActive]}
                          accessibilityLabel={`${cat.label} sound ${cat.sound ? 'on' : 'silent'}`}
                          accessibilityRole="button"
                        >
                          {cat.sound ? <Volume2 size={12} color={cat.color} /> : <VolumeX size={12} color={theme.colors.muted} />}
                          <Text style={{ fontSize: 10, fontWeight: '600', color: cat.sound ? cat.color : theme.colors.muted }}>
                            {cat.sound ? 'Sound On' : 'Silent'}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </Card>
                );
              })}

              <SectionTitle>Quick Settings</SectionTitle>
              {quickSettings.map((setting) => {
                const Icon = setting.icon;
                return (
                  <Pressable
                    key={setting.key}
                    onPress={() => handleQuickSettingPress(setting.key)}
                    accessibilityLabel={`${setting.label}: ${setting.value}`}
                    accessibilityRole="button"
                  >
                    <Card style={{ padding: theme.screen.pad(14) }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={[styles.settingIcon, { backgroundColor: setting.color + '15' }]}>
                          <Icon size={18} color={setting.color} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '700', color: theme.colors.text, fontSize: 13 }}>{setting.label}</Text>
                        </View>
                        <Text style={{ fontSize: 12, color: theme.colors.brand, fontWeight: '700' }}>{setting.value}</Text>
                        <ChevronRight size={14} color={theme.colors.muted} />
                      </View>
                    </Card>
                  </Pressable>
                );
              })}

              <View style={styles.recentHeader}>
                <SectionTitle>Recent Push Notifications</SectionTitle>
                {notificationsList.some((n) => !n.read) && (
                  <Pressable
                    onPress={handleMarkAllRead}
                    style={styles.markAllBtn}
                    accessibilityLabel="Mark all notifications read"
                    accessibilityRole="button"
                  >
                    <CheckCheck size={14} color={theme.colors.brand} />
                    <Text style={styles.markAllTxt}>Mark all read</Text>
                  </Pressable>
                )}
              </View>

              <AsyncView
                loading={loading && !rawHistory}
                error={error}
                onRetry={onRefresh}
                empty={!loading && !error && notificationsList.length === 0}
                emptyNode={
                  <View style={{ alignItems: 'center', marginTop: 12, gap: 8 }}>
                    <Bell size={32} color={theme.colors.muted} />
                    <Text style={{ fontSize: 14, color: theme.colors.muted, fontWeight: '600' }}>No push notifications sent yet</Text>
                  </View>
                }
              >
                {notificationsList.slice(0, 25).map((p: any) => (
                  <Pressable
                    key={p.id}
                    onPress={() => handleMarkRead(p.id)}
                    accessibilityLabel={`Mark ${p.title} read`}
                    accessibilityRole="button"
                  >
                    <Card style={{ padding: theme.screen.pad(12), gap: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={[styles.notifDot, p.read && { backgroundColor: theme.colors.slate400 }]} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: p.read ? '600' : '800', color: theme.colors.text }}>{p.title}</Text>
                          {p.body ? <Text style={{ fontSize: 12, color: theme.colors.muted, marginTop: 2 }}>{p.body}</Text> : null}
                          <Text style={{ fontSize: 10, color: theme.colors.muted, marginTop: 4 }}>{p.time}</Text>
                        </View>
                      </View>
                    </Card>
                  </Pressable>
                ))}
              </AsyncView>
            </ScrollView>
          </View>

          <Modal visible={soundModalOpen} transparent animationType="slide" onRequestClose={() => setSoundModalOpen(false)}>
            <View style={styles.modalBackdrop}>
              <View style={styles.modalSheet}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Notification Sound</Text>
                  <Pressable onPress={() => setSoundModalOpen(false)} accessibilityLabel="Close sound selector" accessibilityRole="button" hitSlop={8}>
                    <X size={20} color={theme.colors.muted} />
                  </Pressable>
                </View>
                {SOUND_OPTIONS.map((opt) => {
                  const selected = soundValue === opt;
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => {
                        persistPreferences({ pushSettings: { ...pushSettings, soundName: opt } });
                        setSoundModalOpen(false);
                      }}
                      style={[styles.soundOptRow, selected && styles.soundOptSelected]}
                      accessibilityLabel={`Select sound ${opt}`}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.soundOptTxt, selected && { color: theme.colors.brand, fontWeight: '800' }]}>{opt}</Text>
                      {selected && <BellRing size={16} color={theme.colors.brand} />}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </Modal>

          <Modal visible={quietModalOpen} transparent animationType="slide" onRequestClose={() => setQuietModalOpen(false)}>
            <View style={styles.modalBackdrop}>
              <View style={styles.modalSheet}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Quiet Hours Schedule</Text>
                  <Pressable onPress={() => setQuietModalOpen(false)} accessibilityLabel="Close quiet hours modal" accessibilityRole="button" hitSlop={8}>
                    <X size={20} color={theme.colors.muted} />
                  </Pressable>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: theme.colors.text }}>Enable Quiet Hours</Text>
                  <Switch
                    value={quietEnabledDraft}
                    onValueChange={setQuietEnabledDraft}
                    trackColor={{ false: theme.colors.border, true: theme.colors.brand + '60' }}
                    thumbColor={theme.colors.white}
                    accessibilityLabel="Toggle quiet hours schedule"
                    accessibilityRole="switch"
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalLabel}>Start (24h HH:MM)</Text>
                    <TextInput
                      style={styles.input}
                      value={quietStartDraft}
                      onChangeText={setQuietStartDraft}
                      placeholder="22:00"
                      placeholderTextColor={theme.colors.muted}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalLabel}>End (24h HH:MM)</Text>
                    <TextInput
                      style={styles.input}
                      value={quietEndDraft}
                      onChangeText={setQuietEndDraft}
                      placeholder="07:00"
                      placeholderTextColor={theme.colors.muted}
                    />
                  </View>
                </View>
                <GradientButton
                  label={savingQuiet ? 'Saving...' : 'Save Quiet Hours'}
                  onPress={handleSaveQuietHours}
                  disabled={savingQuiet}
                />
              </View>
            </View>
          </Modal>
        </SafeAreaView>
      </Animated.View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  bodyClip: { flex: 1, overflow: 'hidden', backgroundColor: theme.colors.surface },
  heroIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  statusBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: 10 },
  statusOn: { backgroundColor: 'rgba(255,255,255,0.2)' },
  statusOff: { backgroundColor: 'rgba(255,255,255,0.1)' },
  statusText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  statusCount: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600' },
  catIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  settingIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  soundBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: 6, backgroundColor: theme.colors.surfaceTertiary },
  soundActive: { borderWidth: 1, borderColor: theme.colors.brand + '30' },
  notifDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.brand },
  roleChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rolePill: { paddingHorizontal: theme.screen.pad(10), paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
  rolePillActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  rolePillTxt: { fontSize: 11, fontWeight: '700', color: theme.colors.muted },
  input: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: theme.screen.pad(12), paddingVertical: 10, fontSize: 13, color: theme.colors.text },
  recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  markAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4 },
  markAllTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.brand },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: theme.colors.surfaceSecondary, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: theme.screen.pad(20), paddingBottom: 32, gap: 12 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  modalLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.muted, marginBottom: 4 },
  soundOptRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: theme.screen.pad(12), borderRadius: 10, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  soundOptSelected: { borderColor: theme.colors.brand },
  soundOptTxt: { fontSize: 14, color: theme.colors.text, fontWeight: '600' },
});
