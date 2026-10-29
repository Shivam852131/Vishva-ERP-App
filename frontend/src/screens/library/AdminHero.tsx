import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import { BookOpen, AlertTriangle, UserCheck, Layers } from 'lucide-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

export default function AdminHero({
  activeAllIssues, booksSafe, overdueAllIssues, stats,
}: any) {
  return (
            <Animated.View entering={FadeInUp.duration(350)}>
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiCard, { borderColor: 'rgba(99, 102, 241, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(99, 102, 241, 0.1)' }]}>
                    <BookOpen size={18} color={theme.colors.brandPrimary} />
                  </View>
                  <Text style={styles.kpiValue}>{stats?.total_titles ?? booksSafe.length}</Text>
                  <Text style={styles.kpiLabel}>Book Titles</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(16, 185, 129, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
                    <Layers size={18} color={theme.colors.success} />
                  </View>
                  <Text style={styles.kpiValue}>{stats?.available_copies ?? booksSafe.reduce((s: any, b: any) => s + (b.available ?? b.available_copies ?? 0), 0)}</Text>
                  <Text style={styles.kpiLabel}>Available Copies</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(59, 130, 246, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}>
                    <UserCheck size={18} color={theme.colors.info} />
                  </View>
                  <Text style={styles.kpiValue}>{stats?.issued_count ?? activeAllIssues.length}</Text>
                  <Text style={styles.kpiLabel}>Active Loans</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(239, 68, 68, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}>
                    <AlertTriangle size={18} color={theme.colors.error} />
                  </View>
                  <Text style={[styles.kpiValue, { color: theme.colors.error }]}>{stats?.overdue_count ?? overdueAllIssues.length}</Text>
                  <Text style={styles.kpiLabel}>Overdue Defaulters</Text>
                </View>
              </View>
            </Animated.View>
  );
}

const styles = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  kpiCard: {
    width: '48%',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    ...theme.shadow.xs,
  },
  kpiIconWrap: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  kpiValue: { fontSize: 20, fontWeight: '900', color: theme.colors.onSurface },
  kpiLabel: { fontSize: 11, color: theme.colors.muted, marginTop: 2 }
});
