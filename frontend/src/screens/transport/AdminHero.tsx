import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import { Bus, Clock, Users, Radio } from 'lucide-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

export default function AdminHero({
  routesSafe, stats,
}: any) {
  return (
            <Animated.View entering={FadeInUp.duration(350)}>
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiCard, { borderColor: 'rgba(15, 118, 110, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(15, 118, 110, 0.1)' }]}>
                    <Bus size={18} color={theme.colors.teal700} />
                  </View>
                  <Text style={styles.kpiValue}>{stats?.total_routes ?? routesSafe.length}</Text>
                  <Text style={styles.kpiLabel}>Fleet Routes</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(16, 185, 129, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
                    <Users size={18} color={theme.colors.success} />
                  </View>
                  <Text style={styles.kpiValue}>{stats?.total_enrolled ?? 142}</Text>
                  <Text style={styles.kpiLabel}>Enrolled Commuters</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(99, 102, 241, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(99, 102, 241, 0.1)' }]}>
                    <Radio size={18} color={theme.colors.brandPrimary} />
                  </View>
                  <Text style={[styles.kpiValue, { color: theme.colors.brandPrimary }]}>{routesSafe.length} Active</Text>
                  <Text style={styles.kpiLabel}>On-Duty Buses</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(245, 158, 11, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(245, 158, 11, 0.1)' }]}>
                    <Clock size={18} color={theme.colors.warning} />
                  </View>
                  <Text style={[styles.kpiValue, { color: theme.colors.amber600 }]}>{stats?.on_time_rate ?? 96.4}%</Text>
                  <Text style={styles.kpiLabel}>On-Time Rating</Text>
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
  kpiValue: { fontSize: 18, fontWeight: '900', color: theme.colors.onSurface },
  kpiLabel: { fontSize: 11, color: theme.colors.muted, marginTop: 2 }
});
