import { AMENITIES_LIST } from './constants';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, TextInput } from 'react-native';
import { theme } from '@/src/theme';
import type { Hostel } from '@/src/types';
import { Building2, CheckCircle2, Search, Pencil, Trash2 } from 'lucide-react-native';
import { AsyncView } from '@/src/ui';

export default function HostelsTab({
  expandedHostel, filteredHostels, handleDeleteHostel, handleOpenEditHostel, hostels, hostelsError,
  hostelsLoading, refreshHostels, search, setExpandedHostel, setSearch,
}: any) {
  return (
            <View>
              {/* Search Bar */}
              <View style={styles.searchBox}>
                <Search size={18} color={theme.colors.muted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search hostels by name, warden, or type..."
                  placeholderTextColor={theme.colors.muted}
                  value={search}
                  onChangeText={setSearch}
                />
              </View>

              <AsyncView
                loading={hostelsLoading && !hostels}
                error={hostelsError}
                onRetry={refreshHostels}
                empty={!hostelsLoading && !hostelsError && filteredHostels.length === 0}
                emptyTitle="No Hostels Configured"
                emptySub="Tap Add Hostel to create residential blocks."
                emptyIcon={<Building2 size={48} color={theme.colors.muted} />}
              >
                <View style={sharedStyles.cardList}>
                  {filteredHostels.map((h: any) => {
                    const isExpanded = expandedHostel === h.id;
                    const occupancy = h.occupied || 0;
                    const totalCap = (h.total_rooms || 0) * 2;
                    const pct = totalCap > 0 ? Math.min(100, Math.round((occupancy / totalCap) * 100)) : 0;
                    return (
                      <View key={h.id} style={styles.hostelCard}>
                        <Pressable onPress={() => setExpandedHostel(isExpanded ? null : h.id)} accessibilityLabel={`h.name`} accessibilityRole="button">
                          <View style={styles.hostelCardTop}>
                            <View style={styles.hostelIconWrap}>
                              <Building2 size={22} color={theme.colors.teal600} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.hostelName}>{h.name}</Text>
                              <Text style={styles.hostelWardenText}>Warden: {h.warden_name || 'Assigned Staff'} • {h.contact}</Text>
                              <View style={styles.hostelPillsRow}>
                                <View style={[styles.typeBadge, { backgroundColor: h.type === 'Boys' ? 'rgba(99,102,241,0.1)' : 'rgba(236,72,153,0.1)' }]}>
                                  <Text style={[styles.typeBadgeText, { color: h.type === 'Boys' ? theme.colors.brandPrimary : theme.colors.pink500 }]}>
                                    {h.type} Hostel
                                  </Text>
                                </View>
                                <Text style={styles.roomCountText}>{h.total_rooms} Rooms ({totalCap} Beds)</Text>
                              </View>
                            </View>

                            <View style={styles.hostelCardActions}>
                              <Pressable onPress={() => handleOpenEditHostel(h)} style={styles.iconActionBtn} accessibilityLabel="Edit hostel" accessibilityRole="button" hitSlop={8}>
                                <Pencil size={15} color={theme.colors.muted} />
                              </Pressable>
                              <Pressable onPress={() => handleDeleteHostel(h)} style={styles.iconActionBtn} accessibilityLabel="Delete hostel" accessibilityRole="button" hitSlop={8}>
                                <Trash2 size={15} color={theme.colors.error} />
                              </Pressable>
                            </View>
                          </View>

                          {/* Occupancy Progress Bar */}
                          <View style={styles.occupancyBarContainer}>
                            <View style={styles.occupancyBarHeader}>
                              <Text style={styles.occupancyLabel}>Occupancy Rate</Text>
                              <Text style={styles.occupancyPct}>{pct}% Filled</Text>
                            </View>
                            <View style={styles.occupancyTrack}>
                              <View style={[styles.occupancyFill, { width: `${pct}%` }]} />
                            </View>
                          </View>
                        </Pressable>

                        {isExpanded && (
                          <View style={styles.hostelAmenitiesBox}>
                            <Text style={styles.amenitiesTitle}>Amenities Provided:</Text>
                            <View style={styles.amenitiesGrid}>
                              {(h.amenities || AMENITIES_LIST.slice(0, 5)).map((item: any) => (
                                <View key={item} style={styles.amenityTag}>
                                  <CheckCircle2 size={12} color={theme.colors.emerald600} />
                                  <Text style={styles.amenityTagText}>{item}</Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        )}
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
  hostelCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  hostelCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  hostelIconWrap: { width: 42, height: 42, borderRadius: 10, backgroundColor: 'rgba(13, 148, 136, 0.08)', alignItems: 'center', justifyContent: 'center' },
  hostelName: { fontSize: 14, fontWeight: '800', color: theme.colors.onSurface },
  hostelWardenText: { fontSize: 11, color: theme.colors.muted, marginTop: 2 },
  hostelPillsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  typeBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 2, borderRadius: 4 },
  typeBadgeText: { fontSize: 10, fontWeight: '700' },
  roomCountText: { fontSize: 11, color: theme.colors.muted },
  hostelCardActions: { flexDirection: 'row', gap: 6 },
  iconActionBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: theme.colors.surfaceTertiary, alignItems: 'center', justifyContent: 'center' },
  occupancyBarContainer: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  occupancyBarHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  occupancyLabel: { fontSize: 10, color: theme.colors.muted },
  occupancyPct: { fontSize: 10, fontWeight: '700', color: theme.colors.teal600 },
  occupancyTrack: { height: 6, backgroundColor: theme.colors.surfaceTertiary, borderRadius: 3, overflow: 'hidden' },
  occupancyFill: { height: 6, backgroundColor: theme.colors.teal600, borderRadius: 3 },
  hostelAmenitiesBox: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  amenitiesTitle: { fontSize: 11, fontWeight: '700', color: theme.colors.onSurface, marginBottom: 6 },
  amenitiesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  amenityTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.surfaceTertiary, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: 4 },
  amenityTagText: { fontSize: 10, color: theme.colors.onSurface }
});
