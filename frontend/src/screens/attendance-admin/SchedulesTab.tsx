import sharedStyles from './sharedStyles';
import React, { useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Calendar, Plus, Clock } from 'lucide-react-native';
import { theme } from '@/src/theme';
import type { ClassSchedule } from '@/src/types';
import { AsyncView } from '@/src/ui';

export default function SchedulesTab({ schedules, loading, error, onRetry, days, dayLabels, selectedDay, onSelectDay, onAdd }: any) {
  const list = useMemo(() => (Array.isArray(schedules) ? schedules : []), [schedules]);
  const filtered = list.filter((s: ClassSchedule) => s.day === days[selectedDay]);

  return (
    <View style={sharedStyles.section}>
      <View style={sharedStyles.sectionHeaderRow}>
        <View>
          <Text style={sharedStyles.sectionTitle}>Master Class Timetable</Text>
          <Text style={sharedStyles.sectionSub}>Automated attendance schedules & rules</Text>
        </View>
        <TouchableOpacity style={sharedStyles.addBtn} onPress={onAdd} accessibilityLabel="Add Slot" accessibilityRole="button">
          <Plus size={16} color={theme.colors.white} />
          <Text style={sharedStyles.addBtnText}>Add Slot</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayScroller}>
        {dayLabels.map((d: string, i: number) => {
          const active = selectedDay === i;
          return (
            <TouchableOpacity
              key={i}
              style={[styles.dayChip, active && styles.dayChipActive]}
              onPress={() => onSelectDay(i)}
             accessibilityLabel={`d`} accessibilityRole="button">
              <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>{d}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <AsyncView
        loading={loading && !list.length}
        error={error}
        onRetry={onRetry}
        empty={!loading && !error && filtered.length === 0}
        emptyNode={
          <View style={sharedStyles.emptyCard}>
            <Calendar size={32} color={theme.colors.muted} />
            <Text style={sharedStyles.emptyText}>No classes scheduled for {dayLabels[selectedDay]}</Text>
            <Text style={sharedStyles.emptySubtext}>Use the Add Slot button to create automated class schedules.</Text>
          </View>
        }
      >
        {filtered.map((sched: ClassSchedule) => (
          <View key={sched.id} style={styles.scheduleCard}>
            <View style={styles.scheduleTime}>
              <Text style={styles.timeText}>{sched.start_time}</Text>
              <View style={styles.timeLine} />
              <Text style={styles.timeText}>{sched.end_time}</Text>
            </View>
            <View style={styles.scheduleInfo}>
              <Text style={styles.scheduleCourse}>
                {sched.course_code ? `${sched.course_code} - ` : ''}{sched.course_name}
              </Text>
              <Text style={styles.scheduleSub}>{sched.faculty_name} • 📍 {sched.classroom_name}</Text>
              <View style={styles.scheduleTags}>
                <View style={[styles.methodTag, sched.attendance_method === 'auto' && styles.methodTagAuto]}>
                  <Text style={styles.methodTagText}>
                    {sched.attendance_method === 'auto' ? '🤖 Auto Geofence' : sched.attendance_method === 'qr' ? '📱 Dynamic QR' : '📍 GPS Radius'}
                  </Text>
                </View>
                <View style={styles.graceTag}>
                  <Clock size={11} color={theme.colors.muted} />
                  <Text style={styles.graceText}>Grace: {sched.grace_period_minutes || 10}m</Text>
                </View>
              </View>
            </View>
          </View>
        ))}
      </AsyncView>
    </View>
  );
}

const styles = StyleSheet.create({
  dayScroller: {
    marginBottom: 12,
  },
  dayChip: {
    paddingHorizontal: theme.screen.pad(14),
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceSecondary,
    marginRight: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  dayChipActive: {
    backgroundColor: theme.colors.brandPrimary,
    borderColor: theme.colors.brandPrimary,
  },
  dayChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  dayChipTextActive: {
    color: theme.colors.white,
    fontWeight: '800',
  },
  scheduleCard: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  scheduleTime: {
    alignItems: 'center',
    marginRight: 12,
    width: 45,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.brandPrimary,
  },
  timeLine: {
    flex: 1,
    width: 2,
    backgroundColor: theme.colors.border,
    marginVertical: 4,
  },
  scheduleInfo: {
    flex: 1,
  },
  scheduleCourse: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.text,
  },
  scheduleSub: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 2,
  },
  scheduleTags: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  methodTag: {
    paddingHorizontal: theme.screen.pad(8),
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: theme.colors.surfaceTertiary,
  },
  methodTagAuto: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  methodTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  graceTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  graceText: {
    fontSize: 11,
    color: theme.colors.muted,
  }
});
