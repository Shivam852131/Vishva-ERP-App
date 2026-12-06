import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Modal, RefreshControl, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, X, CheckCircle2, Clock, AlertTriangle } from 'lucide-react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { useAuth } from '@/src/providers/AuthContext';
import type { Grievance } from '@/src/types';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme } from '@/src/theme';
import { Card, AsyncView, Badge, GradientButton, PageHeader } from '@/src/ui';

const CATEGORIES = ['academic', 'fee', 'hostel', 'transport', 'library', 'other'];

export default function Grievances() {
  const { user } = useAuth();
  const canTriage = ['college_admin', 'super_admin', 'accountant', 'librarian', 'warden', 'transport'].includes(user?.role || '');
  const { data: grievances, loading, error, refresh } = useFetch<Grievance[]>('/grievances');
  const { mutate: submitGrievance, loading: submitting } = useMutate();
  const { mutate: updateGrievance, loading: updating } = useMutate();
  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState('academic');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [anonymous, setAnonymous] = useState(false);

  const itemsSafe: any[] = Array.isArray(grievances)
    ? grievances
    : (Array.isArray((grievances as any)?.grievances) ? (grievances as any).grievances : []);

  const submit = async () => {
    if (!subject.trim() || !description.trim()) return;
    try {
      await submitGrievance('/grievances', {
        method: 'POST',
        body: JSON.stringify({
          category,
          subject: subject.trim(),
          description: description.trim(),
          is_anonymous: anonymous,
        }),
      });
      setShowForm(false);
      setSubject('');
      setDescription('');
      setAnonymous(false);
      refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleStatusUpdate = async (item: any, nextStatus: 'in-progress' | 'resolved') => {
    const id = item?.id || item?._id;
    if (!id) return;
    try {
      await updateGrievance(`/grievances/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: nextStatus,
          ...(nextStatus === 'resolved' ? { resolution: 'Marked resolved by department manager.' } : {}),
        }),
      });
      refresh();
    } catch (e: any) {
      Alert.alert('Update Failed', e?.message || 'Could not update grievance.');
    }
  };

  const statusColor = (s: string) => {
    switch (s) {
      case 'open': return theme.colors.warning;
      case 'in_progress':
      case 'in-progress':
        return theme.colors.info;
      case 'resolved': return theme.colors.success;
      case 'rejected': return theme.colors.error;
      default: return theme.colors.muted;
    }
  };

  const statusIcon = (s: string) => {
    switch (s) {
      case 'open': return <Clock size={14} color={theme.colors.warning} />;
      case 'in_progress':
      case 'in-progress':
        return <AlertTriangle size={14} color={theme.colors.info} />;
      case 'resolved': return <CheckCircle2 size={14} color={theme.colors.success} />;
      default: return <X size={14} color={theme.colors.error} />;
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <PageHeader
          title="Grievances"
          testID="back-btn"
          rightAction={
            <Pressable
              onPress={() => setShowForm(true)}
              style={styles.addBtn}
              testID="add-grievance"
              accessibilityRole="button"
              accessibilityLabel="Raise a grievance"
             hitSlop={8}>
              <Plus color={theme.colors.white} size={18} />
            </Pressable>
          }
        />

        <AsyncView
          loading={loading && !grievances}
          error={error}
          onRetry={refresh}
          empty={!loading && !error && itemsSafe.length === 0}
          emptyTitle="No grievances"
          emptySub="Raise a complaint or request — it will be handled by the admin"
        >
          <ScrollView
            contentContainerStyle={{ padding: theme.screen.pad(theme.spacing.lg), gap: 10, paddingBottom: 100 }}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={theme.colors.brandPrimary} />}
          >
            {itemsSafe.map((g: any) => {
              const gId = g.id || g._id;
              const gIsAnon = Boolean(g.is_anonymous ?? g.isAnonymous);
              const gAuthor = g.student_name || g.raisedBy?.name || 'User';
              const gDate = g.created_at || g.createdAt;
              const gResponse = g.response || g.resolution || g.responses?.[g.responses.length - 1]?.message;
              const isClosed = g.status === 'resolved' || g.status === 'closed';
              return (
                <Card key={gId} style={{ marginBottom: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Badge count={g.category} color={theme.colors.brandPrimary} />
                    <View style={[styles.statusPill, { backgroundColor: statusColor(g.status) + '20' }]}>
                      {statusIcon(g.status)}
                      <Text style={[styles.statusTxt, { color: statusColor(g.status) }]}>
                        {String(g.status || 'open').replace(/[_-]/g, ' ')}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.gSubject}>{g.subject || g.title}</Text>
                  <Text style={styles.gDesc}>{g.description}</Text>
                  <View style={styles.gMeta}>
                    <Text style={[styles.gMetaTxt, { flex: 1 }]} numberOfLines={1}>{gIsAnon ? 'Anonymous' : gAuthor}</Text>
                    <Text style={styles.gMetaTxt}>{gDate ? new Date(gDate).toLocaleDateString() : ''}</Text>
                  </View>
                  {gResponse && (
                    <View style={styles.responseBox}>
                      <Text style={styles.responseLabel}>Resolution / Response:</Text>
                      <Text style={styles.responseTxt}>{gResponse}</Text>
                    </View>
                  )}
                  {canTriage && !isClosed && (
                    <View style={styles.triageRow}>
                      {g.status !== 'in-progress' && g.status !== 'in_progress' && (
                        <Pressable
                          onPress={() => handleStatusUpdate(g, 'in-progress')}
                          disabled={updating}
                          style={styles.triageBtn}
                          accessibilityLabel={`Mark ${g.subject || g.title || 'grievance'} in progress`}
                          accessibilityRole="button">
                          <Text style={styles.triageTxt}>Mark In Progress</Text>
                        </Pressable>
                      )}
                      <Pressable
                        onPress={() => handleStatusUpdate(g, 'resolved')}
                        disabled={updating}
                        style={styles.triageBtnPrimary}
                        accessibilityLabel={`Resolve ${g.subject || g.title || 'grievance'}`}
                        accessibilityRole="button">
                        <Text style={styles.triageTxtPrimary}>Resolve Ticket</Text>
                      </Pressable>
                    </View>
                  )}
                </Card>
              );
            })}
          </ScrollView>
        </AsyncView>

        <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
          <View style={styles.backdrop}>
            <View style={styles.sheet}>
              <View style={styles.sheetHead}>
                <Text style={styles.sheetTitle}>Raise a Grievance</Text>
                <Pressable onPress={() => setShowForm(false)} accessibilityLabel="Close form" accessibilityRole="button" hitSlop={8}>
                  <X color={theme.colors.muted} size={22} />
                </Pressable>
              </View>

              <Text style={styles.label}>Category</Text>
              <View style={styles.catRow}>
                {CATEGORIES.map(c => (
                  <Pressable
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[styles.catChip, category === c && styles.catActive]}
                    testID={`cat-${c}`}
                    accessibilityLabel={`Category ${c}`}
                   accessibilityRole="button">
                    <Text style={[styles.catTxt, category === c && styles.catTxtActive]}>{c}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Subject</Text>
              <TextInput
                value={subject}
                onChangeText={setSubject}
                placeholder="Brief subject line"
                style={styles.input}
                placeholderTextColor={theme.colors.muted}
                testID="grievance-subject"
              />

              <Text style={styles.label}>Description</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Describe your issue in detail..."
                style={[styles.input, styles.inputMultiline]}
                multiline
                placeholderTextColor={theme.colors.muted}
                testID="grievance-desc"
              />

              <Pressable
                onPress={() => setAnonymous(!anonymous)}
                style={styles.anonRow}
                testID="grievance-anon"
                accessibilityLabel="Toggle anonymous submission"
               accessibilityRole="button">
                <View style={[styles.checkbox, anonymous && styles.checkboxActive]}>
                  {anonymous && <CheckCircle2 size={14} color={theme.colors.white} />}
                </View>
                <Text style={styles.anonTxt}>Submit anonymously</Text>
              </Pressable>

              <GradientButton
                label="Submit Grievance"
                onPress={submit}
                loading={submitting}
                style={{ marginTop: theme.spacing.md }}
              />
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  addBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: theme.radius.pill },
  statusTxt: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  gSubject: { fontSize: 15, fontWeight: '700', color: theme.colors.onSurface, marginTop: 8 },
  gDesc: { fontSize: 13, color: theme.colors.onSurfaceTertiary, marginTop: 6, lineHeight: 19 },
  gMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderColor: theme.colors.divider },
  gMetaTxt: { fontSize: 11, color: theme.colors.muted },
  responseBox: { backgroundColor: theme.colors.brandTertiary, padding: theme.screen.pad(theme.spacing.md), borderRadius: theme.radius.md, marginTop: 10 },
  responseLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.brand },
  responseTxt: { fontSize: 12, color: theme.colors.onBrandTertiary, marginTop: 4, lineHeight: 18 },
  triageRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  triageBtn: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 7, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.info, backgroundColor: theme.colors.surface },
  triageBtnPrimary: { paddingHorizontal: theme.screen.pad(12), paddingVertical: 7, borderRadius: theme.radius.md, backgroundColor: theme.colors.brandPrimary },
  triageTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.info },
  triageTxtPrimary: { fontSize: 12, fontWeight: '700', color: theme.colors.white },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: theme.colors.surfaceSecondary, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg, padding: theme.screen.pad(theme.spacing.xl), paddingBottom: 40, maxHeight: '90%' },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: theme.spacing.md },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.onSurface },
  label: { color: theme.colors.onSurfaceTertiary, fontSize: 13, fontWeight: '600', marginTop: theme.spacing.md, marginBottom: 6 },
  input: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.md, padding: theme.screen.pad(14), fontSize: 15, color: theme.colors.onSurface },
  inputMultiline: { height: 100, textAlignVertical: 'top' },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catChip: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 8, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
  catActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  catTxt: { fontSize: 12, color: theme.colors.muted, fontWeight: '600', textTransform: 'capitalize' },
  catTxtActive: { color: theme.colors.white },
  anonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: theme.spacing.md },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: theme.colors.brandPrimary, borderColor: theme.colors.brandPrimary },
  anonTxt: { color: theme.colors.onSurface, fontSize: 13, fontWeight: '600' },
});
