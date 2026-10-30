import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { theme } from '@/src/theme';
import { Bus, QrCode } from 'lucide-react-native';
import { EmptyState } from '@/src/ui';

export default function MyBusTab({
  deEnrolling, handleDeEnroll, isParent, myRoute, tab,
}: any) {
  return (
            <View>
              {myRoute ? (
                <View style={styles.myBusContainer}>
                  <View style={styles.qrCodeBox}>
                    <QrCode size={48} color={theme.colors.emerald700} />
                    <Text style={styles.qrCodeTitle}>Security Boarding Code</Text>
                    <Text style={styles.qrCodeSub}>Scan upon boarding morning & evening bus</Text>
                  </View>

                  <View style={styles.busDetailsList}>
                    <View style={styles.busDetailRow}>
                      <Text style={styles.busDetailLabel}>Assigned Bus</Text>
                      <Text style={styles.busDetailVal}>{myRoute.vehicle_number}</Text>
                    </View>
                    <View style={styles.busDetailRow}>
                      <Text style={styles.busDetailLabel}>Route Name</Text>
                      <Text style={styles.busDetailVal}>{myRoute.route_name}</Text>
                    </View>
                    <View style={styles.busDetailRow}>
                      <Text style={styles.busDetailLabel}>Pickup Stop</Text>
                      <Text style={styles.busDetailVal}>{myRoute.pickup_stop || myRoute.stops?.[0]?.name}</Text>
                    </View>
                    <View style={styles.busDetailRow}>
                      <Text style={styles.busDetailLabel}>Pickup Timing</Text>
                      <Text style={styles.busDetailVal}>{myRoute.morning_time || '07:30 AM'}</Text>
                    </View>
                  </View>

                  {!isParent && (
                    <Pressable
                      testID="cancel-bus-pass-btn"
                      disabled={deEnrolling}
                      onPress={handleDeEnroll}
                      style={styles.cancelPassBtn}
                     accessibilityLabel="Cancel Transport Pass" accessibilityRole="button">
                      {deEnrolling ? <ActivityIndicator color={theme.colors.red600} /> : <Text style={styles.cancelPassBtnText}>Cancel Transport Pass</Text>}
                    </Pressable>
                  )}
                </View>
              ) : (
                <EmptyState icon={<Bus size={48} color={theme.colors.muted} />} title="No Bus Pass" sub="Go to the Route Network tab to select and enroll in a route." />
              )}
            </View>
  );
}

const styles = StyleSheet.create({
  myBusContainer: { gap: 12 },
  qrCodeBox: {
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  qrCodeTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface, marginTop: 8 },
  qrCodeSub: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  busDetailsList: { backgroundColor: theme.colors.surfaceSecondary, borderRadius: theme.radius.lg, padding: theme.screen.pad(theme.spacing.lg), borderWidth: 1, borderColor: theme.colors.border },
  busDetailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  busDetailLabel: { fontSize: 12, color: theme.colors.muted },
  busDetailVal: { fontSize: 12, fontWeight: '800', color: theme.colors.onSurface },
  cancelPassBtn: { alignItems: 'center', paddingVertical: 12, backgroundColor: theme.colors.red50, borderRadius: theme.radius.pill },
  cancelPassBtnText: { color: theme.colors.red600, fontSize: 13, fontWeight: '700' }
});
