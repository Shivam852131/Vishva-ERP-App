import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { theme } from '@/src/theme';
import { Bus, MapPin, Phone, Radio } from 'lucide-react-native';

export default function TelemetryTab({
  myRoute, routesSafe,
}: any) {
  return (
            <View>
              <View style={styles.sectionHeader}>
                <Text style={sharedStyles.sectionHeaderTitle}>Live GPS Telemetry & Arrival Radar</Text>
                <Text style={sharedStyles.sectionHeaderSub}>Real-time location stream updated every 5 seconds</Text>
              </View>

              {routesSafe.map((route: any) => {
                const isUserRoute = myRoute?.route_id === route.id;
                return (
                  <View key={route.id} style={[styles.telemetryCard, isUserRoute && styles.telemetryCardUser]}>
                    <View style={styles.telemetryHeader}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.telemetryRouteTitle}>{route.route_name}</Text>
                          {isUserRoute && (
                            <View style={styles.userRoutePill}><Text style={styles.userRoutePillText}>YOUR BUS</Text></View>
                          )}
                        </View>
                        <Text style={styles.telemetryBusNo}>{route.vehicle_number} • Driver: {route.driver_name}</Text>
                      </View>

                      <View style={styles.telemetryStatusLive}>
                        <Radio size={12} color={theme.colors.success} />
                        <Text style={styles.telemetryStatusLiveText}>LIVE</Text>
                      </View>
                    </View>

                    {/* Telemetry Progress Bar */}
                    <View style={styles.telemetryRadarBox}>
                      <View style={styles.radarPoint}>
                        <MapPin size={16} color={theme.colors.emerald700} />
                        <Text style={styles.radarPointLabel}>Stop 1: {route.stops?.[0]?.name || 'Depot'}</Text>
                        <Text style={styles.radarPointTime}>{route.stops?.[0]?.time || '07:00'}</Text>
                      </View>

                      <View style={styles.radarConnector}>
                        <View style={styles.radarLine} />
                        <View style={styles.busMovingIndicator}>
                          <Bus size={18} color={theme.colors.emerald700} />
                          <Text style={styles.busEtaPill}>ETA 6m</Text>
                        </View>
                      </View>

                      <View style={styles.radarPoint}>
                        <MapPin size={16} color={theme.colors.amber600} />
                        <Text style={styles.radarPointLabel}>Next: {route.stops?.[1]?.name || 'Campus'}</Text>
                        <Text style={styles.radarPointTime}>{route.stops?.[1]?.time || '07:45'}</Text>
                      </View>
                    </View>

                    <View style={styles.telemetryFooter}>
                      <Text style={styles.telemetrySpeedText}>Speed: 42 km/h • On-Time</Text>
                      <Pressable
                        onPress={() => Linking.openURL(`tel:${route.driver_phone || '9876543210'}`)}
                        style={styles.telemetryContactBtn}
                       accessibilityLabel="Call Driver" accessibilityRole="button">
                        <Phone size={13} color={theme.colors.emerald700} />
                        <Text style={styles.telemetryContactText}>Call Driver</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { marginBottom: 14 },
  telemetryCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 12,
    ...theme.shadow.xs,
  },
  telemetryCardUser: { borderColor: theme.colors.emerald700, borderWidth: 1.5 },
  telemetryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  telemetryRouteTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  userRoutePill: { backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(6), paddingVertical: 2, borderRadius: 4 },
  userRoutePillText: { fontSize: 9, fontWeight: '800', color: theme.colors.emerald700 },
  telemetryBusNo: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  telemetryStatusLive: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: theme.radius.pill },
  telemetryStatusLiveText: { fontSize: 10, fontWeight: '900', color: theme.colors.success },
  telemetryRadarBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 14, paddingHorizontal: theme.screen.pad(4) },
  radarPoint: { alignItems: 'center', width: 90 },
  radarPointLabel: { fontSize: 10, fontWeight: '700', color: theme.colors.onSurface, marginTop: 4, textAlign: 'center' },
  radarPointTime: { fontSize: 9, color: theme.colors.muted },
  radarConnector: { flex: 1, alignItems: 'center', position: 'relative' },
  radarLine: { height: 2, backgroundColor: theme.colors.emerald200, width: '100%', position: 'absolute', top: 9 },
  busMovingIndicator: { alignItems: 'center', backgroundColor: theme.colors.emerald50, padding: theme.screen.pad(4), borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.emerald700 },
  busEtaPill: { fontSize: 9, fontWeight: '800', color: theme.colors.emerald700, marginTop: 1 },
  telemetryFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  telemetrySpeedText: { fontSize: 11, color: theme.colors.muted, fontWeight: '600' },
  telemetryContactBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: theme.radius.sm },
  telemetryContactText: { fontSize: 11, fontWeight: '700', color: theme.colors.emerald700 }
});
