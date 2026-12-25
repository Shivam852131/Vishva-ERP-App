import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { LinearGradient } from '@/src/components/LinearGradient';
import { theme } from '@/src/theme';
import { Bus, Phone, ShieldCheck } from 'lucide-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

export default function StudentHero({
  isParent, myRoute,
}: any) {
  return (
            <Animated.View entering={FadeInUp.duration(350)}>
              {myRoute ? (
                <LinearGradient
                  colors={[theme.colors.emerald900, theme.colors.emerald700, theme.colors.emerald600]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.busPassHeroCard}
                >
                  <View style={styles.busPassBadgePill}>
                    <ShieldCheck size={14} color={theme.colors.emerald200} />
                    <Text style={styles.busPassBadgeText}>
                      {isParent ? "WARD'S TRANSPORT PASS" : 'OFFICIAL TRANSIT PASS'}
                    </Text>
                  </View>

                  <Text style={styles.busPassRouteName}>{myRoute.route_name}</Text>
                  <Text style={styles.busPassVehicleSub}>
                    Vehicle: {myRoute.vehicle_number} • Morning Departure: {myRoute.morning_time || '07:30 AM'}
                  </Text>

                  <View style={styles.busPassFooterRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.driverNameText}>
                        Driver: {myRoute.driver_name || 'Shri Ramesh Kumar'}
                      </Text>
                      <Text style={styles.driverPhoneText}>
                        Designated Stop: {myRoute.pickup_stop || myRoute.stops?.[0]?.name || 'City Center'}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => Linking.openURL(`tel:${myRoute.driver_phone || '9876543210'}`)}
                      style={styles.callDriverBtn}
                     accessibilityLabel="Call Driver" accessibilityRole="button">
                      <Phone size={14} color={theme.colors.emerald700} />
                      <Text style={styles.callDriverBtnText}>Call Driver</Text>
                    </Pressable>
                  </View>
                </LinearGradient>
              ) : (
                <View style={styles.noPassCard}>
                  <Bus size={28} color={theme.colors.muted} />
                  <Text style={styles.noPassTitle}>No Active Bus Pass</Text>
                  <Text style={styles.noPassSub}>Explore the available route network below and enroll for campus transit.</Text>
                </View>
              )}
            </Animated.View>
  );
}

const styles = StyleSheet.create({
  busPassHeroCard: {
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    marginBottom: 16,
    ...theme.shadow.md,
  },
  busPassBadgePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.18)', alignSelf: 'flex-start', paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: theme.radius.pill, marginBottom: 10 },
  busPassBadgeText: { color: theme.colors.emerald100, fontSize: 10, fontWeight: '800' },
  busPassRouteName: { fontSize: 20, fontWeight: '900', color: theme.colors.white },
  busPassVehicleSub: { fontSize: 13, color: theme.colors.emerald200, marginTop: 2, fontWeight: '600' },
  busPassFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)' },
  driverNameText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  driverPhoneText: { color: theme.colors.emerald200, fontSize: 11, marginTop: 1 },
  callDriverBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.white, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.pill },
  callDriverBtnText: { color: theme.colors.emerald700, fontSize: 11, fontWeight: '800' },
  noPassCard: {
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  noPassTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface, marginTop: 8 },
  noPassSub: { fontSize: 12, color: theme.colors.muted, textAlign: 'center', marginTop: 4 }
});
