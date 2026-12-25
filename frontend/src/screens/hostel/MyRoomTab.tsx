import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { theme } from '@/src/theme';
import type { Hostel } from '@/src/types';
import { Bed, Phone, Users } from 'lucide-react-native';

export default function MyRoomTab({
  myAlloc, user,
}: any) {
  return (
            <View>
              <View style={sharedStyles.sectionHeader}>
                <Text style={sharedStyles.sectionHeaderTitle}>Room & Residence Details</Text>
                <Text style={sharedStyles.sectionHeaderSub}>Hostel amenities, roommates and safety protocol</Text>
              </View>

              <View style={styles.roommateCard}>
                <View style={styles.roommateCardHeader}>
                  <Users size={18} color={theme.colors.teal600} />
                  <Text style={styles.roommateCardTitle}>Roommates & Peers (Room {myAlloc?.room_number || '304'})</Text>
                </View>
                <View style={styles.roommateItem}>
                  <View style={styles.roommateAvatar}><Text style={styles.roommateAvatarText}>A</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.roommateName}>{user?.name || 'Primary Resident'} (You)</Text>
                    <Text style={styles.roommateRole}>Bed A • {user?.department || 'Computer Science'}</Text>
                  </View>
                </View>
                <View style={styles.roommateItem}>
                  <View style={[styles.roommateAvatar, { backgroundColor: theme.colors.brandTertiary }]}><Text style={[styles.roommateAvatarText, { color: theme.colors.brandPrimary }]}>R</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.roommateName}>Rahul Mehta</Text>
                    <Text style={styles.roommateRole}>Bed B • Electronics & Comm.</Text>
                  </View>
                </View>
              </View>

              {/* Quick SOS Contacts */}
              <View style={styles.sosCard}>
                <Text style={styles.sosTitle}>Campus Emergency Contacts</Text>
                <View style={styles.sosRow}>
                  <Pressable onPress={() => Linking.openURL('tel:100')} style={styles.sosBtn} accessibilityLabel="Campus Security" accessibilityRole="button">
                    <Phone size={14} color={theme.colors.red600} />
                    <Text style={styles.sosBtnText}>Campus Security</Text>
                  </Pressable>
                  <Pressable onPress={() => Linking.openURL('tel:108')} style={styles.sosBtn} accessibilityLabel="Health Clinic" accessibilityRole="button">
                    <Phone size={14} color={theme.colors.emerald700} />
                    <Text style={styles.sosBtnText}>Health Clinic</Text>
                  </Pressable>
                </View>
              </View>
            </View>
  );
}

const styles = StyleSheet.create({
  roommateCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 14,
  },
  roommateCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  roommateCardTitle: { fontSize: 13, fontWeight: '800', color: theme.colors.onSurface },
  roommateItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  roommateAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.colors.teal100, alignItems: 'center', justifyContent: 'center' },
  roommateAvatarText: { color: theme.colors.teal700, fontSize: 12, fontWeight: '800' },
  roommateName: { fontSize: 12, fontWeight: '700', color: theme.colors.onSurface },
  roommateRole: { fontSize: 10, color: theme.colors.muted },
  sosCard: { backgroundColor: theme.colors.red50, borderRadius: theme.radius.lg, padding: theme.screen.pad(theme.spacing.lg), borderWidth: 1, borderColor: theme.colors.red300 },
  sosTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.red800, marginBottom: 8 },
  sosRow: { flexDirection: 'row', gap: 10 },
  sosBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.colors.white, paddingVertical: 8, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.red300 },
  sosBtnText: { fontSize: 11, fontWeight: '700', color: theme.colors.red800 }
});
