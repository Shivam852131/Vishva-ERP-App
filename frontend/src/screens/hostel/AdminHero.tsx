import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import type { Hostel } from '@/src/types';
import { Building2, Bed, Wrench, DoorOpen } from 'lucide-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

export default function AdminHero({
  occupiedBeds, openComplaints, pendingGatePasses, totalHostels, totalRooms, totalBeds,
}: any) {
  const bedCapacity = Number(totalBeds) > 0 ? Number(totalBeds) : totalRooms * 2;
  return (
            <Animated.View entering={FadeInUp.duration(350)}>
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiCard, { borderColor: 'rgba(99, 102, 241, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(99, 102, 241, 0.1)' }]}>
                    <Building2 size={18} color={theme.colors.brandPrimary} />
                  </View>
                  <Text style={styles.kpiValue}>{totalHostels}</Text>
                  <Text style={styles.kpiLabel}>Hostel Blocks</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(16, 185, 129, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}>
                    <Bed size={18} color={theme.colors.success} />
                  </View>
                  <Text style={styles.kpiValue}>{occupiedBeds} / {bedCapacity}</Text>
                  <Text style={styles.kpiLabel}>Occupied Beds</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(245, 158, 11, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(245, 158, 11, 0.1)' }]}>
                    <DoorOpen size={18} color={theme.colors.warning} />
                  </View>
                  <Text style={[styles.kpiValue, { color: theme.colors.amber600 }]}>{pendingGatePasses.length}</Text>
                  <Text style={styles.kpiLabel}>Pending Gate Passes</Text>
                </View>

                <View style={[styles.kpiCard, { borderColor: 'rgba(239, 68, 68, 0.2)' }]}>
                  <View style={[styles.kpiIconWrap, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}>
                    <Wrench size={18} color={theme.colors.error} />
                  </View>
                  <Text style={[styles.kpiValue, { color: theme.colors.error }]}>{openComplaints.length}</Text>
                  <Text style={styles.kpiLabel}>Open Repairs</Text>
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
