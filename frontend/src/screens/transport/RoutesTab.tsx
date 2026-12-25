import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, TextInput, Alert } from 'react-native';
import { theme } from '@/src/theme';
import { Bus, MapPin, CheckCircle2, Search, Plus, Pencil, Trash2, Radio } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function RoutesTab({
  filteredRoutes, handleDeleteRoute, handleOpenEditRoute, isAdmin, myRoute, refreshRoutes,
  routes, routesError, routesLoading, search, setBroadcastDelay, setBroadcastMsg,
  setBroadcastRouteId, setEnrollRoute, setSearch, setSelectedStop, setShowBroadcastModal, setShowEnrollModal,
}: any) {
  return (
            <View>
              {/* Search Bar */}
              <View style={styles.searchBox}>
                <Search size={18} color={theme.colors.muted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search routes by destination, vehicle or stop..."
                  placeholderTextColor={theme.colors.muted}
                  value={search}
                  onChangeText={setSearch}
                />
              </View>

              <AsyncView
                loading={routesLoading && !routes}
                error={routesError}
                onRetry={refreshRoutes}
                empty={!routesLoading && !routesError && filteredRoutes.length === 0}
                emptyTitle="No Routes Found"
                emptySub="Campus transit routes will be configured here."
                emptyIcon={<Bus size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.cardList}>
                  {filteredRoutes.map((r: any) => {
                    const isMyCurrentRoute = myRoute?.route_id === r.id;
                    return (
                      <View key={r.id} style={styles.routeCard}>
                        <View style={styles.routeCardTop}>
                          <View style={styles.routeIconWrap}>
                            <Bus size={22} color={theme.colors.emerald700} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.routeName}>{r.route_name}</Text>
                            <Text style={styles.routeVehicle}>
                              Vehicle No: {r.vehicle_number} • Cap: {r.capacity || 45} seats
                            </Text>
                            <Text style={styles.routeDriver}>
                              Driver: {r.driver_name || 'Staff'} • {r.driver_phone}
                            </Text>
                          </View>

                          {isAdmin && (
                            <View style={styles.routeActionIcons}>
                              <Pressable onPress={() => handleOpenEditRoute(r)} style={styles.iconActionBtn} accessibilityLabel="Edit route" accessibilityRole="button" hitSlop={8}>
                                <Pencil size={15} color={theme.colors.muted} />
                              </Pressable>
                              <Pressable onPress={() => handleDeleteRoute(r)} style={styles.iconActionBtn} accessibilityLabel="Delete route" accessibilityRole="button" hitSlop={8}>
                                <Trash2 size={15} color={theme.colors.error} />
                              </Pressable>
                            </View>
                          )}
                        </View>

                        {/* Stops Timeline preview */}
                        <View style={styles.stopsTimelineContainer}>
                          <Text style={styles.stopsTimelineTitle}>Scheduled Stops ({r.stops?.length || 0}):</Text>
                          <View style={styles.stopsChipsRow}>
                            {(r.stops || []).map((stop: any, i: any) => (
                              <View key={i} style={styles.stopPill}>
                                <MapPin size={11} color={theme.colors.emerald700} />
                                <Text style={styles.stopPillText}>{stop.name} ({stop.time})</Text>
                              </View>
                            ))}
                          </View>
                        </View>

                        {/* Footer Action */}
                        <View style={styles.routeCardFooter}>
                          {isAdmin ? (
                            <Pressable
                              testID={`broadcast-delay-btn-${r.id}`}
                              onPress={() => {
                                setBroadcastRouteId(r.id);
                                setBroadcastDelay('15');
                                setBroadcastMsg('');
                                setShowBroadcastModal(true);
                              }}
                              style={styles.broadcastDelayBtn}
                             accessibilityLabel="Broadcast Delay Alert" accessibilityRole="button">
                              <Radio size={14} color={theme.colors.amber600} />
                              <Text style={styles.broadcastDelayBtnText}>Broadcast Delay Alert</Text>
                            </Pressable>
                          ) : isMyCurrentRoute ? (
                            <View style={styles.enrolledBadge}>
                              <CheckCircle2 size={14} color={theme.colors.emerald700} />
                              <Text style={styles.enrolledBadgeText}>Enrolled Route</Text>
                            </View>
                          ) : (
                            <Pressable
                              testID={`enroll-route-${r.id}`}
                              onPress={() => {
                                setEnrollRoute(r);
                                setSelectedStop(r.stops?.[0]?.name || 'City Center');
                                setShowEnrollModal(true);
                              }}
                              style={styles.enrollBtn}
                             accessibilityLabel="Enroll for Bus Pass" accessibilityRole="button">
                              <Plus size={14} color={theme.colors.white} />
                              <Text style={styles.enrollBtnText}>Enroll for Bus Pass</Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </AsyncView>
            </View>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 9,
    gap: 8,
    marginBottom: 14,
  },
  searchInput: { flex: 1, fontSize: 13, color: theme.colors.onSurface, padding: 0 },
  routeCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  routeCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  routeIconWrap: { width: 42, height: 42, borderRadius: 10, backgroundColor: 'rgba(4, 120, 87, 0.08)', alignItems: 'center', justifyContent: 'center' },
  routeName: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  routeVehicle: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  routeDriver: { fontSize: 11, color: theme.colors.muted, marginTop: 1 },
  routeActionIcons: { flexDirection: 'row', gap: 6 },
  iconActionBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: theme.colors.surfaceTertiary, alignItems: 'center', justifyContent: 'center' },
  stopsTimelineContainer: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  stopsTimelineTitle: { fontSize: 11, fontWeight: '700', color: theme.colors.onSurface, marginBottom: 6 },
  stopsChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stopPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.surfaceTertiary, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: 4 },
  stopPillText: { fontSize: 10, color: theme.colors.onSurface },
  routeCardFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  broadcastDelayBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.amber100, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  broadcastDelayBtnText: { color: theme.colors.amber700, fontSize: 11, fontWeight: '700' },
  enrolledBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.emerald50, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.sm },
  enrolledBadgeText: { color: theme.colors.emerald700, fontSize: 11, fontWeight: '700' },
  enrollBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.emerald700, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.sm },
  enrollBtnText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' }
});
