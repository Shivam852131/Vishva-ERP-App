import React, { useState, useRef, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Animated, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, GradientButton, PageHeader, AsyncView } from '@/src/ui';
import { router } from '@/src/navigation/router';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  AlertTriangle, Clock, CheckCircle, ChevronRight, Plus,
  Wrench, Wifi, Droplets, Zap, Shield, MessageSquare, X,
} from 'lucide-react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';

const CATEGORIES = [
  { key: 'maintenance', label: 'Maintenance', icon: Wrench, color: theme.colors.warning },
  { key: 'network', label: 'Network', icon: Wifi, color: theme.colors.info },
  { key: 'plumbing', label: 'Plumbing', icon: Droplets, color: theme.colors.cyan500 },
  { key: 'electrical', label: 'Electrical', icon: Zap, color: theme.colors.violet500 },
  { key: 'security', label: 'Security', icon: Shield, color: theme.colors.error },
  { key: 'other', label: 'Other', icon: MessageSquare, color: theme.colors.muted },
];

export default function ComplaintManagement() {
  const [activeTab, setActiveTab] = useState<'list' | 'new' | 'detail'>('list');
  const [selectedComplaint, setSelectedComplaint] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [newComplaint, setNewComplaint] = useState({ title: '', category: 'maintenance', priority: 'medium', description: '' });
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const { data: complaints, loading, error, refresh, setData } = useFetch<any[]>('/grievances');
  const { mutate } = useMutate('/grievances');

  const stats = useMemo(() => {
    const items = complaints || [];
    return {
      total: items.length,
      pending: items.filter((c: any) => c.status === 'pending').length,
      inProgress: items.filter((c: any) => c.status === 'in_progress').length,
      resolved: items.filter((c: any) => c.status === 'resolved').length,
    };
  }, [complaints]);

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }).start();
  }, []);

  const handleSubmit = async () => {
    if (!newComplaint.title.trim()) return Alert.alert('Error', 'Enter complaint title');
    try {
      await mutate(newComplaint);
      Alert.alert('Complaint Filed', 'Your complaint has been submitted.');
      setNewComplaint({ title: '', category: 'maintenance', priority: 'medium', description: '' });
      setActiveTab('list');
      refresh();
    } catch {
      Alert.alert('Error', 'Failed to submit complaint.');
    }
  };

  const filteredComplaints = (complaints || []).filter((c: any) => {
    if (filter === 'all') return true;
    return c.status === filter;
  });

  const detail = (complaints || []).find((c: any) => c.id === selectedComplaint);

  return (
    <ErrorBoundary>
      <Animated.View style={{ flex: 1, backgroundColor: theme.colors.surface, opacity: fadeAnim }}>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <PageHeader
            title="Complaint Management"
            subtitle="Raise, track & resolve issues"
            tone="dark"
            gradient={[theme.colors.brand, theme.colors.violet600]}
            onBack={() => activeTab === 'detail' ? setActiveTab('list') : router.back()}
            badge={<View style={styles.heroIcon}><AlertTriangle size={22} color={theme.colors.white} /></View>}
            style={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}
          >
            <View style={{ paddingHorizontal: theme.screen.pad(16), paddingBottom: 18 }}>
              <View style={styles.heroStats}>
                <View style={styles.heroStat}><Text style={styles.heroStatVal}>{stats.total}</Text><Text style={styles.heroStatLabel}>Total</Text></View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}><Text style={[styles.heroStatVal, { color: theme.colors.warning }]}>{stats.pending}</Text><Text style={styles.heroStatLabel}>Pending</Text></View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}><Text style={[styles.heroStatVal, { color: theme.colors.info }]}>{stats.inProgress}</Text><Text style={styles.heroStatLabel}>In Progress</Text></View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}><Text style={[styles.heroStatVal, { color: theme.colors.success }]}>{stats.resolved}</Text><Text style={styles.heroStatLabel}>Resolved</Text></View>
              </View>
            </View>
          </PageHeader>

          {activeTab !== 'detail' && (
            <View style={styles.tabs}>
              {(['list', 'new'] as const).map(t => (
                <Pressable key={t} onPress={() => setActiveTab(t)} style={[styles.tabBtn, activeTab === t && styles.tabActive]} accessibilityLabel={`(t === 'list') ? 'My Complaints' : 'New Complaint'`} accessibilityRole="button">
                  <Text style={[styles.tabTxt, activeTab === t && { color: theme.colors.white }]}>{t === 'list' ? 'My Complaints' : 'New Complaint'}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <ScrollView contentContainerStyle={{ padding: theme.screen.pad(16), gap: 12 }}>
            {activeTab === 'list' && (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {['all', 'pending', 'in_progress', 'resolved'].map(f => (
                    <Pressable key={f} onPress={() => setFilter(f)}
                      style={[styles.filterChip, filter === f && styles.filterActive]} accessibilityLabel={`f === 'all' ? 'All' : f.replace('_', ' ')`} accessibilityRole="button">
                      <Text style={[styles.filterText, filter === f && { color: theme.colors.white }]}>{f === 'all' ? 'All' : f.replace('_', ' ')}</Text>
                    </Pressable>
                  ))}
                </ScrollView>

                <AsyncView
                  loading={loading && !complaints}
                  error={error}
                  onRetry={refresh}
                  empty={!loading && !error && filteredComplaints.length === 0}
                  emptyNode={
                    <Card style={{ padding: theme.screen.pad(40), alignItems: 'center' }}>
                      <AlertTriangle size={32} color={theme.colors.muted} />
                      <Text style={{ fontSize: 14, color: theme.colors.muted, marginTop: 12 }}>No complaints filed yet</Text>
                    </Card>
                  }
                >
                  {filteredComplaints.map((c: any) => {
                    const cat = CATEGORIES.find(ct => ct.key === c.category);
                    const Icon = cat?.icon || AlertTriangle;
                    return (
                      <Pressable key={c.id} onPress={() => { setSelectedComplaint(c.id); setActiveTab('detail'); }} accessibilityLabel={`c.title`} accessibilityRole="button">
                        <Card style={{ padding: theme.screen.pad(14), gap: 8 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <View style={[styles.catIcon, { backgroundColor: (cat?.color || theme.colors.slate500) + '15' }]}>
                              <Icon size={18} color={cat?.color || theme.colors.muted} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontWeight: '700', color: theme.colors.text, fontSize: 13 }}>{c.title}</Text>
                              <Text style={{ fontSize: 11, color: theme.colors.muted }}>{c.ticketId} · {c.date}</Text>
                            </View>
                            <View style={[styles.statusBadge, c.status === 'resolved' ? styles.statusResolved : c.status === 'in_progress' ? styles.statusProgress : styles.statusPending]}>
                              <Text style={{ fontSize: 10, fontWeight: '700', color: c.status === 'resolved' ? theme.colors.success : c.status === 'in_progress' ? theme.colors.info : theme.colors.warning }}>{c.status.replace('_', ' ')}</Text>
                            </View>
                          </View>
                          <View style={{ flexDirection: 'row', gap: 8, marginLeft: 44 }}>
                            <View style={[styles.priorityBadge, c.priority === 'high' ? styles.priHigh : c.priority === 'medium' ? styles.priMed : styles.priLow]}>
                              <Text style={{ fontSize: 9, fontWeight: '700', color: c.priority === 'high' ? theme.colors.error : c.priority === 'medium' ? theme.colors.warning : theme.colors.success }}>{c.priority}</Text>
                            </View>
                            <Text style={{ fontSize: 11, color: theme.colors.muted }}>{c.updates?.length || 0} updates</Text>
                          </View>
                        </Card>
                      </Pressable>
                    );
                  })}
                </AsyncView>
              </>
            )}

            {activeTab === 'new' && (
              <>
                <SectionTitle>Category</SectionTitle>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {CATEGORIES.map(cat => {
                    const Icon = cat.icon;
                    return (
                      <Pressable key={cat.key} onPress={() => setNewComplaint(p => ({ ...p, category: cat.key }))}
                        style={[styles.catCard, newComplaint.category === cat.key && { borderColor: cat.color, backgroundColor: cat.color + '08' }]} accessibilityLabel={`cat.label`} accessibilityRole="button">
                        <Icon size={18} color={cat.color} />
                        <Text style={{ fontSize: 11, fontWeight: '600', color: theme.colors.text }}>{cat.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <SectionTitle>Priority</SectionTitle>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {['low', 'medium', 'high'].map(p => (
                    <Pressable key={p} onPress={() => setNewComplaint(prev => ({ ...prev, priority: p }))}
                      style={[styles.priorityBtn, newComplaint.priority === p && (p === 'high' ? styles.priBtnHigh : p === 'medium' ? styles.priBtnMed : styles.priBtnLow)]} accessibilityLabel={`p`} accessibilityRole="button">
                      <Text style={{ fontSize: 12, fontWeight: '700', color: newComplaint.priority === p ? theme.colors.white : theme.colors.muted }}>{p}</Text>
                    </Pressable>
                  ))}
                </View>

                <Card style={{ padding: theme.screen.pad(16), gap: 10 }}>
                  <TextInput style={styles.input} value={newComplaint.title} onChangeText={v => setNewComplaint(p => ({ ...p, title: v }))}
                    placeholder="Complaint Title" placeholderTextColor={theme.colors.muted} />
                  <TextInput style={[styles.input, { height: 100, textAlignVertical: 'top' }]} value={newComplaint.description} onChangeText={v => setNewComplaint(p => ({ ...p, description: v }))}
                    placeholder="Describe the issue in detail..." placeholderTextColor={theme.colors.muted} multiline />
                  <GradientButton label="Submit Complaint" onPress={handleSubmit} />
                </Card>
              </>
            )}

            {activeTab === 'detail' && detail && (
              <>
                <Card style={{ padding: theme.screen.pad(16), gap: 10 }}>
                  <Text style={{ fontWeight: '800', fontSize: 16, color: theme.colors.text }}>{detail.title}</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Text style={{ fontSize: 12, color: theme.colors.muted }}>{detail.ticketId}</Text>
                    <View style={[styles.statusBadge, detail.status === 'resolved' ? styles.statusResolved : detail.status === 'in_progress' ? styles.statusProgress : styles.statusPending]}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: detail.status === 'resolved' ? theme.colors.success : detail.status === 'in_progress' ? theme.colors.info : theme.colors.warning }}>{detail.status.replace('_', ' ')}</Text>
                    </View>
                  </View>
                </Card>

                <SectionTitle>Updates Timeline</SectionTitle>
                {(detail.updates || []).map((u: any, i: number) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ width: 20, alignItems: 'center' }}>
                      <View style={[styles.timelineDot, u.type === 'success' ? { backgroundColor: theme.colors.success } : u.type === 'warning' ? { backgroundColor: theme.colors.warning } : { backgroundColor: theme.colors.brand }]} />
                      {i < (detail.updates || []).length - 1 && <View style={styles.timelineLine} />}
                    </View>
                    <Card style={{ flex: 1, padding: theme.screen.pad(12), gap: 4 }}>
                      <Text style={{ fontSize: 11, color: theme.colors.muted }}>{u.time}</Text>
                      <Text style={{ fontSize: 13, color: theme.colors.text }}>{u.text}</Text>
                    </Card>
                  </View>
                ))}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Animated.View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  heroIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  heroStats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: theme.screen.pad(12) },
  heroStat: { alignItems: 'center' },
  heroStatVal: { color: theme.colors.white, fontSize: 18, fontWeight: '800' },
  heroStatLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 10, marginTop: 2 },
  heroStatDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.2)' },
  tabs: { flexDirection: 'row', backgroundColor: theme.colors.surfaceTertiary, borderRadius: theme.radius.pill, padding: theme.screen.pad(3), marginHorizontal: 16, marginVertical: 12 },
  tabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: theme.radius.pill },
  tabActive: { backgroundColor: theme.colors.brand },
  tabTxt: { color: theme.colors.muted, fontWeight: '700', fontSize: 12 },
  filterChip: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 7, borderRadius: 20, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  filterActive: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  filterText: { fontSize: 12, fontWeight: '600', color: theme.colors.muted, textTransform: 'capitalize' },
  catIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  catCard: { width: '30%', alignItems: 'center', gap: 4, padding: theme.screen.pad(12), borderRadius: 12, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  statusBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: 8, backgroundColor: theme.colors.surfaceTertiary },
  statusResolved: { backgroundColor: theme.colors.successA15 },
  statusProgress: { backgroundColor: theme.colors.infoA15 },
  statusPending: { backgroundColor: theme.colors.warningA15 },
  priorityBadge: { paddingHorizontal: theme.screen.pad(6), paddingVertical: 2, borderRadius: 6, backgroundColor: theme.colors.surfaceTertiary },
  priHigh: { backgroundColor: theme.colors.errorA15 },
  priMed: { backgroundColor: theme.colors.warningA15 },
  priLow: { backgroundColor: theme.colors.successA15 },
  priorityBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border },
  priBtnHigh: { backgroundColor: theme.colors.error, borderColor: theme.colors.error },
  priBtnMed: { backgroundColor: theme.colors.warning, borderColor: theme.colors.warning },
  priBtnLow: { backgroundColor: theme.colors.success, borderColor: theme.colors.success },
  input: { backgroundColor: theme.colors.surface, borderRadius: 10, padding: theme.screen.pad(12), fontSize: 14, color: theme.colors.text, borderWidth: 1, borderColor: theme.colors.border },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  timelineLine: { width: 2, flex: 1, backgroundColor: theme.colors.border, marginTop: 4 },
});
