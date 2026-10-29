import { View, Text, StyleSheet } from 'react-native';
import { ThumbsUp, BarChart3, Target, Shield } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function StatGrid({ summary }: { summary: any }) {
  const stats = [
    { label: 'AVG SCORE', value: `${summary?.average_score ?? 0}%`, color: theme.colors.brandPrimary, icon: Target },
    { label: 'SKILLS', value: summary?.total_skills ?? 0, color: theme.colors.success, icon: BarChart3 },
    { label: 'VERIFIED', value: summary?.verified_skills ?? 0, color: theme.colors.info, icon: Shield },
    { label: 'ENDORSED', value: summary?.endorsements ?? 0, color: theme.colors.warning, icon: ThumbsUp },
  ];

  return (
    <View style={styles.statGrid}>
      {stats.map((stat, i) => (
        <View key={i} style={[styles.statCard, { borderLeftColor: stat.color }]}>
          <View style={[styles.statIconWrap, { backgroundColor: stat.color + '12' }]}>
            <stat.icon size={16} color={stat.color} />
          </View>
          <View style={styles.statContent}>
            <Text style={styles.statLabel}>{stat.label}</Text>
            <Text style={[styles.statValue, { color: stat.color }]}>{stat.value}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderLeftWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    ...theme.shadow.xs,
  },
  statIconWrap: {
    width: 32,
    height: 32,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statContent: { flex: 1 },
  statLabel: { fontSize: 9, fontWeight: '700', color: theme.colors.muted, letterSpacing: 0.6, textTransform: 'uppercase' },
  statValue: { fontSize: 20, fontWeight: '800', marginTop: 2 }
});
