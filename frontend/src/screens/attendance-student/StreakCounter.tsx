import { View, Text, StyleSheet } from 'react-native';
import { Flame, Award } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function StreakCounter({ streak, maxStreak }: { streak: number; maxStreak: number }) {
  return (
    <View style={styles.streakContainer}>
      <View style={styles.streakHeader}>
        <Flame size={20} color={theme.colors.warning} />
        <Text style={styles.streakTitle}>Attendance Streak</Text>
      </View>
      <View style={styles.streakContent}>
        <View style={styles.streakNumber}>
          <Text style={styles.streakValue}>{streak}</Text>
          <Text style={styles.streakLabel}>days</Text>
        </View>
        <View style={styles.streakDivider} />
        <View style={styles.streakStats}>
          <View style={styles.streakStat}>
            <Text style={styles.streakStatValue}>{maxStreak}</Text>
            <Text style={styles.streakStatLabel}>Best Streak</Text>
          </View>
          <View style={styles.streakStat}>
            <Text style={styles.streakStatValue}>{Math.round((streak / Math.max(maxStreak, 1)) * 100)}%</Text>
            <Text style={styles.streakStatLabel}>of Best</Text>
          </View>
        </View>
      </View>
      {streak >= 5 && (
        <View style={styles.streakBadge}>
          <Award size={14} color={theme.colors.warning} />
          <Text style={styles.streakBadgeText} numberOfLines={1} ellipsizeMode="tail">Keep it up! You're on fire!</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  streakContainer: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, padding: theme.screen.pad(theme.spacing.lg), marginTop: theme.spacing.xl },
  streakHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  streakTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.onSurface },
  streakContent: { flexDirection: 'row', alignItems: 'center' },
  streakNumber: { alignItems: 'center', flex: 1 },
  streakValue: { fontSize: 32, fontWeight: '800', color: theme.colors.warning },
  streakLabel: { fontSize: 12, color: theme.colors.muted },
  streakDivider: { width: 1, height: 40, backgroundColor: theme.colors.border },
  streakStats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  streakStat: { alignItems: 'center' },
  streakStatValue: { fontSize: 16, fontWeight: '700', color: theme.colors.onSurface },
  streakStatLabel: { fontSize: 10, color: theme.colors.muted, marginTop: 2 },
  streakBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.amber100, padding: theme.screen.pad(8), borderRadius: theme.radius.sm, marginTop: 12 },
  streakBadgeText: { fontSize: 12, fontWeight: '600', color: theme.colors.amber800 }
});
