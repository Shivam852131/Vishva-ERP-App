import { DAYS, DAY_LABELS } from './constants';
import sharedStyles from './sharedStyles';
import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal, TextInput, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { theme } from '@/src/theme';
import type { Classroom } from '@/src/types';

export default function ScheduleModal({ onClose, onSubmit, courses, facultyList, classrooms }: any) {
  const [form, setForm] = useState({
    course_id: '',
    faculty_id: '',
    classroom_id: '',
    day: 'monday',
    start_time: '09:00',
    end_time: '10:00',
    attendance_method: 'auto',
    grace_period_minutes: '10',
    auto_notify_absent: true,
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!form.course_id || !form.faculty_id || !form.classroom_id) {
      return Alert.alert('Error', 'Please select Course, Faculty, and Classroom');
    }
    setLoading(true);
    try {
      await onSubmit({
        ...form,
        grace_period_minutes: parseInt(form.grace_period_minutes) || 10,
      });
      onClose();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to create schedule');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={sharedStyles.modalContainer}>
        <View style={sharedStyles.modalHeader}>
          <Text style={sharedStyles.modalTitle}>Add Class Schedule Slot</Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" hitSlop={8}>
            <X size={24} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
        <ScrollView style={sharedStyles.modalContent}>
          <Text style={sharedStyles.inputLabel}>Select Course *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroller}>
            {(courses || []).map((c: any) => (
              <TouchableOpacity
                key={c.id}
                style={[styles.chipBtn, form.course_id === c.id && styles.chipBtnActive]}
                onPress={() => setForm((p) => ({ ...p, course_id: c.id }))}
               accessibilityLabel={`c.code || c.name`} accessibilityRole="button">
                <Text style={[styles.chipBtnText, form.course_id === c.id && styles.chipBtnTextActive]}>
                  {c.code || c.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={sharedStyles.inputLabel}>Assign Faculty *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroller}>
            {(facultyList || []).map((f: any) => (
              <TouchableOpacity
                key={f.id}
                style={[styles.chipBtn, form.faculty_id === f.id && styles.chipBtnActive]}
                onPress={() => setForm((p) => ({ ...p, faculty_id: f.id }))}
               accessibilityLabel={`f.name`} accessibilityRole="button">
                <Text style={[styles.chipBtnText, form.faculty_id === f.id && styles.chipBtnTextActive]}>
                  {f.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={sharedStyles.inputLabel}>Select Classroom *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroller}>
            {(classrooms || []).map((r: any) => (
              <TouchableOpacity
                key={r.id}
                style={[styles.chipBtn, form.classroom_id === r.id && styles.chipBtnActive]}
                onPress={() => setForm((p) => ({ ...p, classroom_id: r.id }))}
               accessibilityLabel={`r.name`} accessibilityRole="button">
                <Text style={[styles.chipBtnText, form.classroom_id === r.id && styles.chipBtnTextActive]}>
                  {r.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={sharedStyles.inputLabel}>Day of Week *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroller}>
            {DAYS.map((d, i) => (
              <TouchableOpacity
                key={d}
                style={[styles.chipBtn, form.day === d && styles.chipBtnActive]}
                onPress={() => setForm((p) => ({ ...p, day: d }))}
               accessibilityLabel={`DAY_LABELS[i]`} accessibilityRole="button">
                <Text style={[styles.chipBtnText, form.day === d && styles.chipBtnTextActive]}>
                  {DAY_LABELS[i]}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={sharedStyles.row}>
            <View style={sharedStyles.halfInput}>
              <Text style={sharedStyles.inputLabel}>Start Time *</Text>
              <TextInput
                style={sharedStyles.input}
                value={form.start_time}
                onChangeText={(v) => setForm((p) => ({ ...p, start_time: v }))}
                placeholder="09:00"
              />
            </View>
            <View style={sharedStyles.halfInput}>
              <Text style={sharedStyles.inputLabel}>End Time *</Text>
              <TextInput
                style={sharedStyles.input}
                value={form.end_time}
                onChangeText={(v) => setForm((p) => ({ ...p, end_time: v }))}
                placeholder="10:00"
              />
            </View>
          </View>

          <Text style={sharedStyles.inputLabel}>Attendance Mode</Text>
          <View style={styles.methodRow}>
            {[
              { key: 'auto', label: '🤖 Auto Geofence', desc: 'GPS + WiFi APs' },
              { key: 'qr', label: '📱 Dynamic QR', desc: 'Rotating security QR' },
              { key: 'gps', label: '📍 GPS Radius', desc: 'Location radius check' },
            ].map((m) => (
              <TouchableOpacity
                key={m.key}
                style={[styles.methodOption, form.attendance_method === m.key && styles.methodOptionActive]}
                onPress={() => setForm((p) => ({ ...p, attendance_method: m.key }))}
               accessibilityLabel={`m.label`} accessibilityRole="button">
                <Text style={styles.methodOptionLabel}>{m.label}</Text>
                <Text style={styles.methodOptionDesc}>{m.desc}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={sharedStyles.inputLabel}>Grace Period (minutes)</Text>
          <TextInput
            style={sharedStyles.input}
            value={form.grace_period_minutes}
            onChangeText={(v) => setForm((p) => ({ ...p, grace_period_minutes: v }))}
            keyboardType="numeric"
          />

          <TouchableOpacity style={sharedStyles.submitBtn} onPress={handleSubmit} disabled={loading} accessibilityLabel="Create Schedule" accessibilityRole="button">
            {loading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={sharedStyles.submitBtnText}>Create Schedule</Text>}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chipScroller: {
    height: 44,
    maxHeight: 44,
    marginBottom: 6,
  },
  chipBtn: {
    paddingHorizontal: theme.screen.pad(12),
    height: 34,
    maxHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    marginRight: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipBtnActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  chipBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.text,
  },
  chipBtnTextActive: {
    color: theme.colors.white,
    fontWeight: '800',
  },
  methodRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  methodOption: {
    flex: 1,
    alignItems: 'center',
    padding: theme.screen.pad(10),
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  methodOptionActive: {
    borderColor: theme.colors.brandPrimary,
    backgroundColor: 'rgba(99, 102, 241, 0.08)',
  },
  methodOptionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.text,
  },
  methodOptionDesc: {
    fontSize: 10,
    color: theme.colors.muted,
    marginTop: 2,
    textAlign: 'center',
  }
});
