import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, ScrollView, Pressable, Linking } from 'react-native';
import { theme } from '@/src/theme';
import { Phone, Users } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function ManifestTab({
  passError, passLoading, passengers, passengersSafe, refreshPassengers, routesSafe,
  selectedRouteId, setSelectedRouteId,
}: any) {
  return (
            <View>
              <View style={styles.circulationHeaderBar}>
                <View>
                  <Text style={sharedStyles.sectionHeaderTitle}>Commuter Manifest Roster</Text>
                  <Text style={sharedStyles.sectionHeaderSub}>Passengers enrolled by designated route</Text>
                </View>
              </View>

              {/* Route Picker Chips */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                {routesSafe.map((r: any) => (
                  <Pressable
                    key={r.id}
                    onPress={() => setSelectedRouteId(r.id)}
                    style={[styles.routeSelectorChip, selectedRouteId === r.id && styles.routeSelectorChipActive]}
                   accessibilityLabel={`r.route_name`} accessibilityRole="button">
                    <Text style={[styles.routeSelectorText, selectedRouteId === r.id && styles.routeSelectorTextActive]}>
                      {r.route_name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <AsyncView
                loading={passLoading && !passengers}
                error={passError}
                onRetry={refreshPassengers}
                empty={!passLoading && !passError && passengersSafe.length === 0}
                emptyTitle="No Enrolled Commuters"
                emptySub="No students currently assigned to this route."
                emptyIcon={<Users size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.cardList}>
                  {passengersSafe.map((p: any) => (
                    <View key={p.id} style={styles.passengerCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.passengerName}>{p.name}</Text>
                        <Text style={styles.passengerMeta}>
                          Roll: {p.roll_number} • Dept: {p.department || 'N/A'}
                        </Text>
                        <Text style={styles.passengerStop}>📍 Boarding: {p.pickup_stop}</Text>
                      </View>

                      {p.phone ? (
                        <Pressable onPress={() => Linking.openURL(`tel:${p.phone}`)} style={styles.phoneIconBtn} accessibilityLabel="Call contact" accessibilityRole="button" hitSlop={8}>
                          <Phone size={14} color={theme.colors.emerald700} />
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                </View>
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  circulationHeaderBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  routeSelectorChip: { paddingHorizontal: theme.screen.pad(14), paddingVertical: 7, borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border, marginRight: 8 },
  routeSelectorChipActive: { backgroundColor: theme.colors.emerald700, borderColor: theme.colors.emerald700 },
  routeSelectorText: { fontSize: 11, color: theme.colors.muted, fontWeight: '600' },
  routeSelectorTextActive: { color: theme.colors.white, fontWeight: '800' },
  passengerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.screen.pad(theme.spacing.md),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  passengerName: { fontSize: 13, fontWeight: '800', color: theme.colors.onSurface },
  passengerMeta: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  passengerStop: { fontSize: 10, color: theme.colors.emerald700, fontWeight: '700', marginTop: 2 },
  phoneIconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.colors.emerald50, alignItems: 'center', justifyContent: 'center' }
});
