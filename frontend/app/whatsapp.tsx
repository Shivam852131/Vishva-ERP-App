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
  Modal,
  Alert,
  Linking,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, GradientButton, PageHeader, AsyncView } from '@/src/ui';
import { api } from '@/src/api';
import { useFetch } from '@/src/hooks/useFetch';
import { useAuth } from '@/src/providers/AuthContext';
import { router } from '@/src/navigation/router';
import { subscribeRealtime } from '@/src/realtime/socket';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  MessageCircle,
  Send,
  Check,
  CheckCheck,
  Phone,
  Video,
  Settings,
  Link,
  Unlink,
  Bell,
  Shield,
  Clock,
  ChevronRight,
  ExternalLink,
  QrCode,
  X,
  Radio,
} from 'lucide-react-native';

const QUICK_REPLIES = [
  'Confirm attendance',
  'View fee details',
  'Check exam schedule',
  'Contact admin',
  'Report issue',
];

const FEATURE_META = [
  { key: 'attendance', icon: Bell, label: 'Attendance Alerts', desc: 'Real-time attendance notifications', color: theme.colors.error, defaultEnabled: true },
  { key: 'fees', icon: Clock, label: 'Fee Reminders', desc: 'Payment due date alerts', color: theme.colors.warning, defaultEnabled: true },
  { key: 'exams', icon: Check, label: 'Exam Updates', desc: 'Results and schedule notifications', color: theme.colors.brand, defaultEnabled: true },
  { key: 'messages', icon: MessageCircle, label: 'PTM Notifications', desc: 'Parent-teacher meeting alerts', color: theme.colors.success, defaultEnabled: true },
  { key: 'notices', icon: Shield, label: 'Emergency Alerts', desc: 'Critical campus announcements', color: theme.colors.red600, defaultEnabled: true },
  { key: 'progressReport', icon: Send, label: 'Weekly Reports', desc: 'Weekly academic summary', color: theme.colors.violet500, defaultEnabled: false },
] as const;

type ChatEntry = {
  id: string;
  text: string;
  title?: string;
  time: string;
  createdAt?: string;
  type: 'sent' | 'received' | 'system';
  deliveryStatus?: string;
};

export default function WhatsAppIntegration() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'college_admin' || user?.role === 'super_admin';

  const {
    data: statusResp,
    refresh: refreshStatus,
  } = useFetch<any>('/twilio/whatsapp/status');
  const {
    data: messagesResp,
    loading,
    error,
    refresh: refreshMessages,
  } = useFetch<any>('/twilio/whatsapp/messages');

  const [linkedOverride, setLinkedOverride] = useState<boolean | null>(null);
  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const [prefsOverride, setPrefsOverride] = useState<Record<string, any> | null>(null);
  const [realtimeMessages, setRealtimeMessages] = useState<ChatEntry[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [activeTab, setActiveTab] = useState<'chat' | 'settings'>('chat');
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Link Number Modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  // Admin Broadcast State
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastRole, setBroadcastRole] = useState<'student' | 'parent' | 'faculty'>('parent');
  const [broadcasting, setBroadcasting] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const chatScrollRef = useRef<ScrollView>(null);

  const whatsappPhone = phoneOverride !== null ? phoneOverride : (statusResp?.whatsappPhone || user?.phone || '');
  const linked = linkedOverride !== null ? linkedOverride : Boolean(statusResp?.linked);
  const prefsMap = useMemo(
    () => (prefsOverride !== null ? prefsOverride : (statusResp?.preferences && typeof statusResp.preferences === 'object' ? statusResp.preferences : {})),
    [prefsOverride, statusResp],
  );

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [fadeAnim]);

  // Real-time Socket.IO subscription for live incoming/outgoing messages & preference sync
  useEffect(() => {
    const unsubMsg = subscribeRealtime<ChatEntry>('whatsapp:message', (incoming) => {
      if (!incoming?.id) return;
      setRealtimeMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [...prev, incoming];
      });
    });
    const unsubUpd = subscribeRealtime<any>('whatsapp:updated', (upd) => {
      if (!upd) return;
      if (typeof upd.linked === 'boolean') setLinkedOverride(upd.linked);
      if (typeof upd.whatsappPhone === 'string') {
        setPhoneOverride(upd.whatsappPhone);
        setPhoneDraft(upd.whatsappPhone);
      }
      if (upd.preferences && typeof upd.preferences === 'object') {
        setPrefsOverride(upd.preferences);
      }
    });
    const unsubReady = subscribeRealtime('socket:ready', () => {
      refreshStatus();
      refreshMessages();
    });
    return () => {
      unsubMsg();
      unsubUpd();
      unsubReady();
    };
  }, [refreshStatus, refreshMessages]);

  const allMessages = useMemo(() => {
    const serverMsgs: ChatEntry[] = Array.isArray(messagesResp?.messages)
      ? messagesResp.messages
      : Array.isArray(messagesResp)
        ? messagesResp
        : [];
    const seen = new Set<string>();
    return [...serverMsgs, ...realtimeMessages].filter((m) => {
      if (!m?.id || seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [messagesResp, realtimeMessages]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refreshStatus();
    refreshMessages();
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
  }, [refreshStatus, refreshMessages]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    const tempId = `tmp-${Date.now()}`;
    const optimistic: ChatEntry = {
      id: tempId,
      text: trimmed,
      time: 'Sending...',
      type: 'sent',
      deliveryStatus: 'pending',
    };
    setRealtimeMessages((prev) => [...prev, optimistic]);
    setChatInput('');
    setSending(true);
    try {
      const res: any = await api('/twilio/whatsapp/send', {
        method: 'POST',
        body: JSON.stringify({ to: whatsappPhone || user?.phone || '', message: trimmed }),
      });
      setRealtimeMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempId);
        const appended: ChatEntry[] = [];
        if (res?.messageRecord) appended.push(res.messageRecord);
        else appended.push({ ...optimistic, id: `sent-${Date.now()}`, time: 'Just now', deliveryStatus: res?.sent ? 'sent' : 'pending' });
        if (res?.replyRecord) appended.push(res.replyRecord);
        const existingIds = new Set(filtered.map((m) => m.id));
        return [...filtered, ...appended.filter((a) => !existingIds.has(a.id))];
      });
    } catch (e: any) {
      setRealtimeMessages((prev) => prev.filter((m) => m.id !== tempId));
      setChatInput(trimmed);
      Alert.alert('Message Not Sent', e?.message || 'Unable to send WhatsApp message right now.');
    } finally {
      setSending(false);
    }
  };

  const toggleFeature = async (key: string, currentVal: boolean) => {
    const prevOverride = prefsOverride;
    const nextPrefs = {
      ...prefsMap,
      [key]: {
        ...(prefsMap[key] || {}),
        whatsapp: !currentVal,
      },
    };
    setPrefsOverride(nextPrefs);
    try {
      const res: any = await api('/twilio/whatsapp/link', {
        method: 'PUT',
        body: JSON.stringify({ preferences: nextPrefs }),
      });
      if (res?.preferences && typeof res.preferences === 'object') {
        setPrefsOverride(res.preferences);
      }
      refreshStatus();
    } catch (e: any) {
      setPrefsOverride(prevOverride);
      Alert.alert('Save Failed', e?.message || 'Could not update notification preference.');
    }
  };

  const handleSaveLink = async (targetLinked: boolean) => {
    const rawInput = linkModalOpen ? phoneDraft : (phoneDraft || whatsappPhone);
    const cleaned = rawInput.trim();
    if (targetLinked) {
      const digitsOnly = cleaned.replace(/[\s()-]/g, '').replace(/^\+/, '');
      if (!digitsOnly || !/^\d{8,15}$/.test(digitsOnly)) {
        Alert.alert('Invalid Phone Number', 'Enter a valid WhatsApp mobile number (8–15 digits with country code, e.g. +919876543210).');
        return;
      }
    }
    setSavingLink(true);
    try {
      const payload: Record<string, any> = { linked: targetLinked };
      if (cleaned || targetLinked) {
        payload.whatsappPhone = cleaned;
      }
      const res: any = await api('/twilio/whatsapp/link', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setLinkedOverride(Boolean(res?.linked));
      setPhoneOverride(res?.whatsappPhone !== undefined ? res.whatsappPhone : cleaned);
      if (res?.preferences && typeof res.preferences === 'object') {
        setPrefsOverride(res.preferences);
      }
      refreshStatus();
      setLinkModalOpen(false);
      Alert.alert(
        res?.linked ? 'WhatsApp Linked' : 'WhatsApp Paused',
        res?.linked
          ? `Alerts synced to ${res.whatsappPhone || cleaned}.`
          : 'WhatsApp notifications have been paused.',
      );
    } catch (e: any) {
      Alert.alert('Update Failed', e?.message || 'Could not update WhatsApp link.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleSendTestAlert = async () => {
    try {
      const res: any = await api('/twilio/whatsapp/test', { method: 'POST', body: JSON.stringify({}) });
      if (res?.messageRecord) {
        setRealtimeMessages((prev) => (prev.some((m) => m.id === res.messageRecord.id) ? prev : [...prev, res.messageRecord]));
      }
      refreshMessages();
      setActiveTab('chat');
      Alert.alert(
        res?.deliveryError ? 'Delivered In-App (Carrier Error)' : 'Test Dispatched',
        res?.sent
          ? 'Live WhatsApp test alert sent to your linked number.'
          : res?.deliveryError
            ? `Logged to your real-time WhatsApp Chat, but Twilio returned: ${res.deliveryError}`
            : 'Real-time alert delivered to your WhatsApp Chat stream (external Twilio carrier is optional).',
      );
    } catch (e: any) {
      Alert.alert('Test Failed', e?.message || 'Could not send test alert.');
    }
  };

  const handleQuickAction = async (actionKey: string) => {
    if (actionKey === 'test') {
      await handleSendTestAlert();
      return;
    }
    if (actionKey === 'call') {
      const supportPhone = statusResp?.supportPhone;
      if (supportPhone) {
        const supported = await Linking.canOpenURL(`tel:${supportPhone}`).catch(() => false);
        if (supported) {
          await Linking.openURL(`tel:${supportPhone}`);
          return;
        }
      }
      Alert.alert(
        'Campus Helpdesk',
        `${statusResp?.collegeName || 'Campus'} direct phone is not configured yet. Open Messages or raise a Grievance ticket?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Messages', onPress: () => router.push('/chat' as any) },
          { text: 'Raise Ticket', onPress: () => router.push('/grievances' as any) },
        ],
      );
      return;
    }
    if (actionKey === 'video') {
      router.push('/live-classes' as any);
      return;
    }
    if (actionKey === 'qr') {
      Alert.alert(
        'Link Device / Scan QR',
        'Link your WhatsApp number below or launch the campus QR Scanner.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Edit WhatsApp Number', onPress: () => setLinkModalOpen(true) },
          { text: 'Open QR Scanner', onPress: () => router.push('/scan' as any) },
        ],
      );
      return;
    }
    if (actionKey === 'web') {
      const digits = whatsappPhone.replace(/[^\d]/g, '');
      const url = digits
        ? `https://wa.me/${digits}?text=${encodeURIComponent(`Hello ${statusResp?.collegeName || 'Vishva ERP'} Desk`)}`
        : 'https://web.whatsapp.com';
      Linking.openURL(url).catch(() => {
        Alert.alert('Unavailable', 'Could not open WhatsApp on this device.');
      });
    }
  };

  const handleBroadcast = async () => {
    const clean = broadcastMsg.trim();
    if (!clean || broadcasting) {
      Alert.alert('Message Required', 'Enter a broadcast announcement before sending.');
      return;
    }
    setBroadcasting(true);
    try {
      const res: any = await api('/twilio/whatsapp/broadcast', {
        method: 'POST',
        body: JSON.stringify({ message: clean, role: broadcastRole }),
      });
      setBroadcastMsg('');
      Alert.alert(
        'Broadcast Queued',
        `Targeted ${res?.targetCount || 0} ${broadcastRole}(s).${res?.providerConfigured ? ` Dispatched ${res?.sent || 0} live.` : ' Logged for in-app sync.'}`,
      );
    } catch (e: any) {
      Alert.alert('Broadcast Failed', e?.message || 'Could not dispatch broadcast.');
    } finally {
      setBroadcasting(false);
    }
  };

  const displayPhone = whatsappPhone || 'Not set';

  return (
    <ErrorBoundary>
      <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
        <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
          <PageHeader
            title="WhatsApp Integration"
            subtitle={linked ? `Connected • ${displayPhone}` : whatsappPhone ? `Paused • ${displayPhone}` : 'Tap Link to add number'}
            tone="dark"
            gradient={[theme.colors.whatsapp, theme.colors.whatsappDark]}
            testID="back-btn"
            rightAction={
              <Pressable
                onPress={() => {
                  setPhoneDraft(whatsappPhone);
                  setLinkModalOpen(true);
                }}
                style={[styles.linkBtn, linked ? styles.linkedBtn : styles.unlinkedBtn]}
                accessibilityLabel={linked ? 'Manage linked WhatsApp number' : 'Link WhatsApp number'}
                accessibilityRole="button"
                hitSlop={8}
              >
                {linked ? <Link size={14} color={theme.colors.white} /> : <Unlink size={14} color={theme.colors.white} />}
                <Text style={styles.linkText}>{linked ? 'Linked' : 'Link'}</Text>
              </Pressable>
            }
            style={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}
          >
            <View style={{ paddingHorizontal: theme.screen.pad(16), paddingBottom: 16 }}>
              <View style={styles.tabRow}>
                <Pressable
                  onPress={() => setActiveTab('chat')}
                  style={[styles.tabBtn, activeTab === 'chat' && styles.tabActive]}
                  accessibilityLabel="Chat tab"
                  accessibilityRole="button"
                >
                  <MessageCircle size={14} color={activeTab === 'chat' ? theme.colors.white : 'rgba(255,255,255,0.65)'} />
                  <Text style={[styles.tabText, activeTab === 'chat' && { color: theme.colors.white }]}>Chat</Text>
                </Pressable>
                <Pressable
                  onPress={() => setActiveTab('settings')}
                  style={[styles.tabBtn, activeTab === 'settings' && styles.tabActive]}
                  accessibilityLabel="Settings tab"
                  accessibilityRole="button"
                >
                  <Settings size={14} color={activeTab === 'settings' ? theme.colors.white : 'rgba(255,255,255,0.65)'} />
                  <Text style={[styles.tabText, activeTab === 'settings' && { color: theme.colors.white }]}>Settings</Text>
                </Pressable>
              </View>
            </View>
          </PageHeader>

          <KeyboardAvoidingView style={styles.bodyClip} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {activeTab === 'chat' ? (
              <>
                <ScrollView
                  ref={chatScrollRef}
                  style={{ flex: 1 }}
                  contentContainerStyle={{ padding: theme.screen.pad(16), gap: 10, paddingBottom: 20 }}
                  refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.whatsapp} />}
                  onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
                >
                  <AsyncView
                    loading={loading && !messagesResp && allMessages.length === 0}
                    error={error}
                    onRetry={onRefresh}
                    empty={!loading && !error && allMessages.length === 0}
                    emptyNode={
                      <View style={{ alignItems: 'center', marginTop: 40, gap: 8 }}>
                        <MessageCircle size={32} color={theme.colors.muted} />
                        <Text style={{ fontSize: 14, color: theme.colors.muted, fontWeight: '600' }}>No WhatsApp messages yet</Text>
                        <Text style={{ fontSize: 12, color: theme.colors.muted, textAlign: 'center' }}>
                          Tap a quick reply or send a message to start a real-time thread with {statusResp?.collegeName || 'Campus Desk'}.
                        </Text>
                      </View>
                    }
                  >
                    {allMessages.map((msg) => (
                      <View
                        key={msg.id}
                        style={[
                          styles.msgBubble,
                          msg.type === 'sent' ? styles.msgSent : msg.type === 'system' ? styles.msgSystem : styles.msgReceived,
                        ]}
                      >
                        <Text style={[styles.msgText, msg.type === 'sent' ? { color: theme.colors.white } : { color: theme.colors.text }]}>
                          {msg.text}
                        </Text>
                        <View style={styles.msgMetaRow}>
                          <Text style={[styles.msgTime, msg.type === 'sent' && { color: 'rgba(255,255,255,0.75)' }]}>
                            {msg.time}
                            {msg.type === 'sent' && msg.deliveryStatus
                              ? ` • ${msg.deliveryStatus === 'sent' ? 'Twilio Sent' : msg.deliveryStatus === 'failed' ? 'Carrier Failed' : 'Synced'}`
                              : ''}
                          </Text>
                          {msg.type === 'sent' && (
                            <CheckCheck size={13} color={msg.deliveryStatus === 'sent' ? theme.colors.white : 'rgba(255,255,255,0.7)'} />
                          )}
                        </View>
                      </View>
                    ))}
                  </AsyncView>
                </ScrollView>

                <View style={styles.quickReplyRow}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ flexGrow: 0, flexShrink: 0 }}
                    contentContainerStyle={{ gap: 6, alignItems: 'center' }}
                  >
                    {QUICK_REPLIES.map((reply, i) => (
                      <Pressable
                        key={i}
                        style={styles.quickReplyChip}
                        onPress={() => sendMessage(reply)}
                        accessibilityLabel={`Send quick reply ${reply}`}
                        accessibilityRole="button"
                      >
                        <Text style={{ fontSize: 11, color: theme.colors.whatsapp, fontWeight: '600' }}>{reply}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>

                <View style={styles.inputRow}>
                  <TextInput
                    style={styles.chatInput}
                    value={chatInput}
                    onChangeText={setChatInput}
                    placeholder="Type a message..."
                    placeholderTextColor={theme.colors.muted}
                    onSubmitEditing={() => sendMessage(chatInput)}
                    returnKeyType="send"
                  />
                  <Pressable
                    style={[styles.sendBtn, sending && { opacity: 0.5 }]}
                    onPress={() => sendMessage(chatInput)}
                    disabled={sending}
                    accessibilityLabel="Send message"
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Send size={18} color={theme.colors.white} />
                  </Pressable>
                </View>
              </>
            ) : (
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ padding: theme.screen.pad(16), gap: 14, paddingBottom: 100 }}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.whatsapp} />}
              >
                <Card style={{ padding: theme.screen.pad(16), gap: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={[styles.connectionIcon, linked ? styles.connectedIcon : styles.disconnectedIcon]}>
                      {linked ? <Link size={20} color={theme.colors.white} /> : <Unlink size={20} color={theme.colors.white} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: theme.colors.text }}>
                        {linked ? 'WhatsApp Connected' : 'WhatsApp Not Linked'}
                      </Text>
                      <Text style={{ fontSize: 12, color: theme.colors.muted }}>
                        {whatsappPhone ? `${whatsappPhone} • ${linked ? 'Real-time Alerts On' : 'Paused'}` : 'Add a mobile number to receive alerts'}
                      </Text>
                    </View>
                  </View>
                  <GradientButton
                    label={linked ? 'Update / Unlink Number' : 'Link WhatsApp Number'}
                    onPress={() => {
                      setPhoneDraft(whatsappPhone);
                      setLinkModalOpen(true);
                    }}
                    colors={[theme.colors.whatsapp, theme.colors.whatsappDark]}
                  />
                </Card>

                {isAdmin && (
                  <Card style={{ padding: theme.screen.pad(16), gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Radio size={16} color={theme.colors.whatsapp} />
                      <Text style={{ fontWeight: '800', color: theme.colors.text, fontSize: 14 }}>Campus Broadcast</Text>
                    </View>
                    <View style={styles.roleChips}>
                      {(['parent', 'student', 'faculty'] as const).map((r) => (
                        <Pressable
                          key={r}
                          onPress={() => setBroadcastRole(r)}
                          style={[styles.rolePill, broadcastRole === r && styles.rolePillActive]}
                          accessibilityLabel={`Target ${r}s`}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.rolePillTxt, broadcastRole === r && { color: theme.colors.white }]}>
                            {r.charAt(0).toUpperCase() + r.slice(1)}s
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      style={styles.broadcastInput}
                      value={broadcastMsg}
                      onChangeText={setBroadcastMsg}
                      placeholder="Write campus-wide WhatsApp announcement..."
                      placeholderTextColor={theme.colors.muted}
                      multiline
                    />
                    <GradientButton
                      label={broadcasting ? 'Sending...' : 'Send Campus Broadcast'}
                      onPress={handleBroadcast}
                      disabled={broadcasting}
                      colors={[theme.colors.whatsapp, theme.colors.whatsappDark]}
                    />
                  </Card>
                )}

                <SectionTitle>Notification Features</SectionTitle>
                {FEATURE_META.map((feat) => {
                  const Icon = feat.icon;
                  const prefEntry = prefsMap[feat.key];
                  const enabled = typeof prefEntry?.whatsapp === 'boolean' ? prefEntry.whatsapp : feat.defaultEnabled;
                  return (
                    <Card key={feat.key} style={{ padding: theme.screen.pad(14), gap: 6 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={[styles.featIcon, { backgroundColor: feat.color + '15' }]}>
                          <Icon size={18} color={feat.color} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '700', color: theme.colors.text, fontSize: 13 }}>{feat.label}</Text>
                          <Text style={{ fontSize: 11, color: theme.colors.muted }}>{feat.desc}</Text>
                        </View>
                        <Switch
                          value={enabled}
                          onValueChange={() => toggleFeature(feat.key, enabled)}
                          trackColor={{ false: theme.colors.border, true: feat.color + '60' }}
                          thumbColor={theme.colors.white}
                          accessibilityLabel={feat.label}
                          accessibilityRole="switch"
                        />
                      </View>
                    </Card>
                  );
                })}

                <SectionTitle>Quick Actions</SectionTitle>
                {[
                  { key: 'test', icon: Bell, label: 'Send Test Alert', desc: 'Verify real-time notification delivery', color: theme.colors.whatsapp },
                  { key: 'call', icon: Phone, label: 'Call Support', desc: statusResp?.supportPhone ? `Call ${statusResp.supportPhone}` : 'Connect with campus helpdesk', color: theme.colors.brand },
                  { key: 'video', icon: Video, label: 'Video Call', desc: 'Open live meetings & sessions', color: theme.colors.violet600 },
                  { key: 'qr', icon: QrCode, label: 'Scan QR Code', desc: 'Link phone or open campus QR scanner', color: theme.colors.emerald600 },
                  { key: 'web', icon: ExternalLink, label: 'Open WhatsApp Web', desc: 'Launch WhatsApp with campus text', color: theme.colors.whatsapp },
                ].map((action) => {
                  const Icon = action.icon;
                  return (
                    <Pressable
                      key={action.key}
                      onPress={() => handleQuickAction(action.key)}
                      accessibilityLabel={action.label}
                      accessibilityRole="button"
                    >
                      <Card style={{ padding: theme.screen.pad(14) }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View style={[styles.actionIcon, { backgroundColor: action.color + '15' }]}>
                            <Icon size={18} color={action.color} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontWeight: '700', color: theme.colors.text, fontSize: 13 }}>{action.label}</Text>
                            <Text style={{ fontSize: 11, color: theme.colors.muted }}>{action.desc}</Text>
                          </View>
                          <ChevronRight size={14} color={theme.colors.muted} />
                        </View>
                      </Card>
                    </Pressable>
                  );
                })}

                <Card style={{ padding: theme.screen.pad(14), backgroundColor: theme.colors.green50, borderColor: theme.colors.whatsappA30 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                    <Shield size={16} color={theme.colors.whatsapp} />
                    <Text style={{ fontSize: 12, color: theme.colors.text, flex: 1, lineHeight: 16 }}>
                      Messages sync in real time with your Vishva ERP Campus Desk and verified notification preferences.
                    </Text>
                  </View>
                </Card>
              </ScrollView>
            )}
          </KeyboardAvoidingView>

          <Modal visible={linkModalOpen} transparent animationType="slide" onRequestClose={() => setLinkModalOpen(false)}>
            <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View style={styles.modalSheet}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Link WhatsApp Number</Text>
                  <Pressable
                    onPress={() => setLinkModalOpen(false)}
                    accessibilityLabel="Close link modal"
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <X size={20} color={theme.colors.muted} />
                  </Pressable>
                </View>
                <Text style={styles.modalLabel}>WhatsApp Mobile Number (with country code)</Text>
                <TextInput
                  style={styles.modalInput}
                  value={phoneDraft}
                  onChangeText={setPhoneDraft}
                  placeholder="+91 9876543210"
                  placeholderTextColor={theme.colors.muted}
                  keyboardType="phone-pad"
                />
                <View style={styles.modalBtnRow}>
                  {linked && (
                    <Pressable
                      onPress={() => handleSaveLink(false)}
                      disabled={savingLink}
                      style={styles.unlinkActionBtn}
                      accessibilityLabel="Pause WhatsApp notifications"
                      accessibilityRole="button"
                    >
                      <Text style={styles.unlinkActionTxt}>Pause Link</Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => handleSaveLink(true)}
                    disabled={savingLink}
                    style={styles.saveLinkBtn}
                    accessibilityLabel="Save and link WhatsApp number"
                    accessibilityRole="button"
                  >
                    <Text style={styles.saveLinkTxt}>{savingLink ? 'Saving...' : 'Save & Link'}</Text>
                  </Pressable>
                </View>
              </View>
            </KeyboardAvoidingView>
          </Modal>
        </SafeAreaView>
      </Animated.View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  bodyClip: { flex: 1, overflow: 'hidden', backgroundColor: theme.colors.surface },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(10), paddingVertical: 5, borderRadius: 12 },
  linkedBtn: { backgroundColor: 'rgba(255,255,255,0.22)' },
  unlinkedBtn: { backgroundColor: 'rgba(255,255,255,0.12)' },
  linkText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  tabRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)' },
  tabActive: { backgroundColor: 'rgba(255,255,255,0.26)' },
  tabText: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.65)' },
  msgBubble: { maxWidth: '85%', borderRadius: 16, padding: theme.screen.pad(12), position: 'relative' },
  msgSent: { backgroundColor: theme.colors.whatsapp, alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  msgReceived: { backgroundColor: theme.colors.surfaceSecondary, alignSelf: 'flex-start', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: theme.colors.border },
  msgSystem: { backgroundColor: theme.colors.brandTertiary, alignSelf: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.brand + '20' },
  msgText: { fontSize: 13, lineHeight: 18 },
  msgMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 4 },
  msgTime: { fontSize: 9, color: theme.colors.muted },
  quickReplyRow: { paddingHorizontal: theme.screen.pad(16), paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  quickReplyChip: { alignSelf: 'center', paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: 14, backgroundColor: theme.colors.green50, borderWidth: 1, borderColor: theme.colors.whatsappA30 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: theme.screen.pad(12), backgroundColor: theme.colors.surfaceSecondary, borderTopWidth: 1, borderTopColor: theme.colors.border },
  chatInput: { flex: 1, height: 42, borderRadius: 21, backgroundColor: theme.colors.surface, paddingHorizontal: theme.screen.pad(16), fontSize: 14, color: theme.colors.text, borderWidth: 1, borderColor: theme.colors.border },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: theme.colors.whatsapp, alignItems: 'center', justifyContent: 'center' },
  connectionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  connectedIcon: { backgroundColor: theme.colors.whatsapp },
  disconnectedIcon: { backgroundColor: theme.colors.slate500 },
  featIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  actionIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  roleChips: { flexDirection: 'row', gap: 8 },
  rolePill: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
  rolePillActive: { backgroundColor: theme.colors.whatsapp, borderColor: theme.colors.whatsapp },
  rolePillTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.muted },
  broadcastInput: { minHeight: 72, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, padding: theme.screen.pad(12), fontSize: 13, color: theme.colors.text, textAlignVertical: 'top' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: theme.colors.surfaceSecondary, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: theme.screen.pad(20), paddingBottom: 32, gap: 12 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  modalLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.muted },
  modalInput: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, paddingHorizontal: theme.screen.pad(14), paddingVertical: 12, fontSize: 15, color: theme.colors.text },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  unlinkActionBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.error, alignItems: 'center' },
  unlinkActionTxt: { color: theme.colors.error, fontWeight: '700', fontSize: 13 },
  saveLinkBtn: { flex: 2, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.whatsapp, alignItems: 'center' },
  saveLinkTxt: { color: theme.colors.white, fontWeight: '700', fontSize: 13 },
});
