import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Animated, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, PageHeader, AsyncView } from '@/src/ui';
import { useFetch } from '@/src/hooks/useFetch';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  Smartphone, Bell, BellRing, Settings, Check, ChevronRight,
  Volume2, VolumeX, Vibrate, Moon, Shield, Clock, Zap,
  GraduationCap, CreditCard, Calendar, BookOpen, MessageCircle,
} from 'lucide-react-native';

const PUSH_CATEGORIES = [
  { key: 'attendance', label: 'Attendance Alerts', icon: GraduationCap, color: theme.colors.error, desc: 'Below 75% threshold notifications', enabled: true, sound: true },
  { key: 'fee', label: 'Fee Reminders', icon: CreditCard, color: theme.colors.warning, desc: 'Due date and payment confirmations', enabled: true, sound: true },
  { key: 'exam', label: 'Exam Updates', icon: BookOpen, color: theme.colors.brand, desc: 'Results, schedules, and hall tickets', enabled: true, sound: false },
  { key: 'event', label: 'Campus Events', icon: Calendar, color: theme.colors.success, desc: 'Events, fests, and activities', enabled: false, sound: false },
  { key: 'assignment', label: 'Assignments', icon: MessageCircle, color: theme.colors.violet500, desc: 'Deadlines and submissions', enabled: true, sound: true },
  { key: 'library', label: 'Library', icon: BookOpen, color: theme.colors.cyan500, desc: 'Due dates and availability', enabled: false, sound: false },
  { key: 'hostel', label: 'Hostel Updates', icon: Bell, color: theme.colors.pink500, desc: 'Maintenance and notices', enabled: true, sound: false },
];

const QUICK_SETTINGS = [
  { key: 'sound', label: 'Notification Sound', icon: Volume2, color: theme.colors.brand, value: 'Campus Chime' },
  { key: 'vibrate', label: 'Vibration', icon: Vibrate, color: theme.colors.emerald600, value: 'On' },
  { key: 'dnd', label: 'Do Not Disturb', icon: Moon, color: theme.colors.violet600, value: 'Off' },
  { key: 'priority', label: 'Priority Only', icon: Shield, color: theme.colors.red600, value: 'Off' },
  { key: 'quiet', label: 'Quiet Hours', icon: Clock, color: theme.colors.amber600, value: '10 PM - 7 AM' },
];

export default function PushNotifications() {
  const { data: pushHistory, loading, error, refresh } = useFetch<any[]>('/notifications');
  const [categories, setCategories] = useState(PUSH_CATEGORIES);
  const [globalEnabled, setGlobalEnabled] = useState(true);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }).start();
  }, []);

  const toggleCategory = (key: string) => {
    setCategories(prev => prev.map(c => c.key === key ? { ...c, enabled: !c.enabled } : c));
  };

  const toggleSound = (key: string) => {
    setCategories(prev => prev.map(c => c.key === key ? { ...c, sound: !c.sound } : c));
  };

  return (
    <ErrorBoundary>
      <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <PageHeader
            title="Push Notifications"
            subtitle="Manage real-time alerts"
            tone="dark"
            gradient={[theme.colors.brand, theme.colors.violet600]}
            badge={<View style={styles.heroIcon}><Smartphone size={22} color={theme.colors.white} /></View>}
            rightAction={
              <Switch value={globalEnabled} onValueChange={setGlobalEnabled}
                trackColor={{ false: 'rgba(255,255,255,0.2)', true: theme.colors.white }}
                thumbColor={globalEnabled ? theme.colors.brand : theme.colors.muted}  accessibilityLabel="Enable all notifications" accessibilityRole="switch"/>
            }
            style={{
              borderBottomLeftRadius: 24,
              borderBottomRightRadius: 24,
              overflow: 'hidden',
            }}
          >
            <View style={{ paddingHorizontal: theme.screen.pad(16), paddingTop: 14, paddingBottom: 18 }}>
              <View style={styles.statusBar}>
                <View style={[styles.statusBadge, globalEnabled ? styles.statusOn : styles.statusOff]}>
                  {globalEnabled ? <BellRing size={12} color={theme.colors.white} /> : <Bell size={12} color={theme.colors.white} />}
                  <Text style={styles.statusText}>{globalEnabled ? 'Notifications ON' : 'Notifications OFF'}</Text>
                </View>
                <Text style={styles.statusCount}>{categories.filter(c => c.enabled).length} of {categories.length} enabled</Text>
              </View>
            </View>
          </PageHeader>

          <ScrollView contentContainerStyle={{ padding: theme.screen.pad(16), gap: 14 }}>
            <SectionTitle>Notification Categories</SectionTitle>
            {categories.map(cat => {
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
                    <Switch value={cat.enabled} onValueChange={() => toggleCategory(cat.key)}
                      trackColor={{ false: theme.colors.border, true: cat.color + '60' }} thumbColor={theme.colors.white} disabled={!globalEnabled}  accessibilityLabel={`${cat.label}`} accessibilityRole="switch"/>
                  </View>
                  {cat.enabled && (
                    <View style={{ flexDirection: 'row', gap: 8, marginLeft: 44 }}>
                      <Pressable onPress={() => toggleSound(cat.key)}
                        style={[styles.soundBtn, cat.sound && styles.soundActive]} accessibilityLabel={`(cat.sound) ? 'Sound On' : 'Silent'`} accessibilityRole="button">
                        {cat.sound ? <Volume2 size={12} color={cat.sound ? cat.color : theme.colors.muted} /> :
                          <VolumeX size={12} color={theme.colors.muted} />}
                        <Text style={{ fontSize: 10, fontWeight: '600', color: cat.sound ? cat.color : theme.colors.muted }}>{cat.sound ? 'Sound On' : 'Silent'}</Text>
                      </Pressable>
                    </View>
                  )}
                </Card>
              );
            })}

            <SectionTitle>Quick Settings</SectionTitle>
            {QUICK_SETTINGS.map(setting => {
              const Icon = setting.icon;
              return (
                <Pressable key={setting.key} accessibilityLabel={`setting.label`} accessibilityRole="button">
                  <Card style={{ padding: theme.screen.pad(14) }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={[styles.settingIcon, { backgroundColor: setting.color + '15' }]}>
                        <Icon size={18} color={setting.color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '700', color: theme.colors.text, fontSize: 13 }}>{setting.label}</Text>
                      </View>
                      <Text style={{ fontSize: 12, color: theme.colors.muted }}>{setting.value}</Text>
                      <ChevronRight size={14} color={theme.colors.muted} />
                    </View>
                  </Card>
                </Pressable>
              );
            })}

            <SectionTitle>Recent Push Notifications</SectionTitle>
            <AsyncView
              loading={loading && !pushHistory}
              error={error}
              onRetry={refresh}
              empty={!loading && !error && (!pushHistory || pushHistory.length === 0)}
              emptyNode={
                <View style={{ alignItems: 'center', marginTop: 20, gap: 8 }}>
                  <Bell size={32} color={theme.colors.muted} />
                  <Text style={{ fontSize: 14, color: theme.colors.muted, fontWeight: '600' }}>No push notifications sent yet</Text>
                </View>
              }
            >
              {(pushHistory || []).map((p: any) => (
                <Card key={p.id} style={{ padding: theme.screen.pad(12), gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={[styles.notifDot, p.read && { backgroundColor: theme.colors.slate500 }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: theme.colors.text }}>{p.title}</Text>
                      <Text style={{ fontSize: 10, color: theme.colors.muted }}>{p.time}</Text>
                    </View>
                  </View>
                </Card>
              ))}
            </AsyncView>
          </ScrollView>
        </SafeAreaView>
      </Animated.View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  heroIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  statusBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: 10 },
  statusOn: { backgroundColor: 'rgba(255,255,255,0.2)' },
  statusOff: { backgroundColor: 'rgba(255,255,255,0.1)' },
  statusText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  statusCount: { color: 'rgba(255,255,255,0.7)', fontSize: 11 },
  catIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  settingIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  soundBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: 6, backgroundColor: theme.colors.surfaceTertiary },
  soundActive: { borderWidth: 1, borderColor: theme.colors.brand + '30' },
  notifDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.brand },
});
