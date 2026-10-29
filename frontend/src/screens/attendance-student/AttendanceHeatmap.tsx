import { DAYS } from './constants';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

export default function AttendanceHeatmap({ records, month, year }: {
  records: any[]; month: number; year: number;
}) {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();

  const getAttendanceForDate = (day: number) => {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayRecords = records.filter(r => r.date === dateStr);
    if (dayRecords.length === 0) return null;
    const present = dayRecords.filter(r => r.status === 'present' || r.status === 'late').length;
    return present / dayRecords.length;
  };

  const getColor = (ratio: number | null) => {
    if (ratio === null) return theme.colors.surfaceTertiary;
    if (ratio >= 0.9) return theme.colors.success;
    if (ratio >= 0.75) return theme.colors.emerald400;
    if (ratio >= 0.5) return theme.colors.amber300;
    if (ratio >= 0.25) return theme.colors.amber400;
    return theme.colors.error;
  };

  return (
    <View style={styles.heatmapContainer}>
      <View style={styles.heatmapHeader}>
        <Text style={styles.heatmapTitle}>Attendance Calendar</Text>
        <View style={styles.legendRow}>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.error }]} />
          <Text style={styles.legendText}>Poor</Text>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.amber300 }]} />
          <Text style={styles.legendText}>Fair</Text>
          <View style={[styles.legendDot, { backgroundColor: theme.colors.success }]} />
          <Text style={styles.legendText}>Good</Text>
        </View>
      </View>
      <View style={styles.heatmapGrid}>
        {DAYS.map(day => (
          <Text key={day} style={styles.dayLabel}>{day}</Text>
        ))}
        {Array.from({ length: firstDay }).map((_, i) => (
          <View key={`empty-${i}`} style={styles.heatmapCell} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const ratio = getAttendanceForDate(day);
          const isToday = today.getDate() === day && today.getMonth() === month && today.getFullYear() === year;
          const isFuture = new Date(year, month, day) > today;

          return (
            <View
              key={day}
              style={[
                styles.heatmapCell,
                styles.heatmapDay,
                { backgroundColor: isFuture ? theme.colors.surfaceTertiary : getColor(ratio) },
                isToday && styles.heatmapToday,
              ]}
            >
              <Text style={[
                styles.heatmapDayText,
                isToday && styles.heatmapTodayText,
                ratio !== null && ratio >= 0.5 && !isToday && { color: theme.colors.white }
              ]}>
                {day}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heatmapContainer: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, padding: theme.screen.pad(theme.spacing.lg) },
  heatmapHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  heatmapTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 10, color: theme.colors.muted, marginLeft: 2 },
  heatmapGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayLabel: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 10, fontWeight: '600', color: theme.colors.muted, marginBottom: 8 },
  heatmapCell: { width: `${100 / 7}%`, aspectRatio: 1, padding: theme.screen.pad(2) },
  heatmapDay: { flex: 1, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  heatmapToday: { borderWidth: 2, borderColor: theme.colors.brandPrimary },
  heatmapDayText: { fontSize: 11, fontWeight: '600', color: theme.colors.onSurface },
  heatmapTodayText: { fontWeight: '800' }
});
