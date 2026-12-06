import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { theme } from '@/src/theme';
import { Bus, MapPin, Phone, Radio } from 'lucide-react-native';

export default function TelemetryTab({
  myRoute, routesSafe, liveFleet = [],
}: any) {
  const fleetMap = new Map<string, any>();
  for (const item of Array.isArray(liveFleet) ? liveFleet : []) {
    const key = String(item?.routeId || item?.id || '');
    if (key) fleetMap.set(key, item);
  }

  return (
    <View>
      <View style={styles.sectionHeader}>
        <Text style={sharedStyles.sectionHeaderTitle}>Live GPS Telemetry & Arrival Radar</Text>
        <Text style={sharedStyles.sectionHeaderSub}>Fleet tracking feed (pull to refresh for latest coordinates)</Text>
      </View>

      {routesSafe.map((route: any) => {
        const isUserRoute = myRoute?.route_id === route.id;
        const liveEntry = fleetMap.get(String(route.id || route._id || ''));
        const loc = liveEntry?.location || route.currentLocation || null;
        const isLive = Boolean(loc?.isLive);
        const stopIdx = Math.max(0, Number(loc?.currentStopIndex ?? 0));
        const currentStop = route.stops?.[stopIdx] || route.stops?.[0];
        const nextStop = route.stops?.[stopIdx + 1] || route.stops?.[1] || route.stops?.[route.stops?.length - 1];
        const speedVal = typeof loc?.speed === 'number' ? Math.round(loc.speed) : null;
        const speedText = isLive && speedVal !== null ? `${speedVal} km/h` : isLive ? 'Active' : 'Standby';
        const statusLabel = route.status === 'delayed' ? 'Delayed' : route.status === 'maintenance' ? 'Maintenance' : isLive ? 'On-Time' : 'Scheduled';
        const hasCoords = isLive && typeof loc?.lat === 'number' && typeof loc?.lng === 'number' && (loc.lat !== 0 || loc.lng !== 0);
        const driverPhone = liveEntry?.driverPhone || route.driver_phone;

        return (
          <View key={route.id || route._id} style={[styles.telemetryCard, isUserRoute && styles.telemetryCardUser]}>
            <View style={styles.telemetryHeader}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.telemetryRouteTitle}>{route.route_name}</Text>
                  {isUserRoute && (
                    <View style={styles.userRoutePill}><Text style={styles.userRoutePillText}>YOUR BUS</Text></View>
                  )}
                </View>
                <Text style={styles.telemetryBusNo}>{route.vehicle_number} • Driver: {route.driver_name || 'Assigned Driver'}</Text>
              </View>

              <View style={isLive ? styles.telemetryStatusLive : styles.telemetryStatusStandby}>
                <Radio size={12} color={isLive ? theme.colors.success : theme.colors.muted} />
                <Text style={isLive ? styles.telemetryStatusLiveText : styles.telemetryStatusStandbyText}>
                  {isLive ? 'LIVE' : 'STANDBY'}
                </Text>
              </View>
            </View>

            {/* Telemetry Progress Bar */}
            <View style={styles.telemetryRadarBox}>
              <View style={styles.radarPoint}>
                <MapPin size={16} color={theme.colors.emerald700} />
                <Text style={styles.radarPointLabel}>Stop {stopIdx + 1}: {currentStop?.name || 'Depot'}</Text>
                <Text style={styles.radarPointTime}>{currentStop?.time || route.morning_time || '--:--'}</Text>
              </View>

              <View style={styles.radarConnector}>
                <View style={styles.radarLine} />
                <View style={styles.busMovingIndicator}>
                  <Bus size={18} color={theme.colors.emerald700} />
                  <Text style={styles.busEtaPill}>
                    {isLive ? (nextStop?.time || 'Active') : (route.morning_time || 'Scheduled')}
                  </Text>
                </View>
              </View>

              <View style={styles.radarPoint}>
                <MapPin size={16} color={theme.colors.amber600} />
                <Text style={styles.radarPointLabel}>Next: {nextStop?.name || 'Campus'}</Text>
                <Text style={styles.radarPointTime}>{nextStop?.time || route.evening_time || '--:--'}</Text>
              </View>
            </View>

            <View style={styles.telemetryFooter}>
              <Text style={styles.telemetrySpeedText}>
                {speedText}{hasCoords ? ` • ${loc.lat.toFixed(3)}, ${loc.lng.toFixed(3)}` : ''} • {statusLabel}
              </Text>
              {driverPhone ? (
                <Pressable
                  onPress={() => Linking.openURL(`tel:${driverPhone}`)}
                  style={styles.telemetryContactBtn}
                  accessibilityLabel="Call Driver"
                  accessibilityRole="button">
                  <Phone size={13} color={theme.colors.emerald700} />
                  <Text style={styles.telemetryContactText}>Call Driver</Text>
                </Pressable>
              ) : null}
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
  telemetryStatusStandby: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.surface, paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: theme.radius.pill, borderWidth: 1, borderColor: theme.colors.border },
  telemetryStatusStandbyText: { fontSize: 10, fontWeight: '800', color: theme.colors.muted },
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
