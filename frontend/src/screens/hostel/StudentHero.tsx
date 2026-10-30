import { View, Text, StyleSheet, Pressable, Linking } from 'react-native';
import { LinearGradient } from '@/src/components/LinearGradient';
import { theme } from '@/src/theme';
import { Bed, Phone, Shield } from 'lucide-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

export default function StudentHero({
  allocatedHostel, isParent, myAlloc,
}: any) {
  return (
            <Animated.View entering={FadeInUp.duration(350)}>
              <LinearGradient
                colors={[theme.colors.teal700, theme.colors.teal600, theme.colors.teal500]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.residenceHeroCard}
              >
                <View style={styles.residenceBadgePill}>
                  <Shield size={14} color={theme.colors.teal100} />
                  <Text style={styles.residenceBadgeText}>
                    {isParent ? "WARD'S RESIDENTIAL QUARTERS" : 'ACTIVE ALLOCATION'}
                  </Text>
                </View>

                <Text style={styles.residenceHostelName}>
                  {allocatedHostel?.name || myAlloc?.hostel_name || 'Campus Residence Block A'}
                </Text>
                <Text style={styles.residenceRoomSub}>
                  Room {myAlloc?.room_number || 'Room 304'} • Bed {myAlloc?.student_id?.slice(-1) || 'A'}
                </Text>

                <View style={styles.residenceFooterRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.wardenNameText}>
                      Warden: {allocatedHostel?.warden_name || 'Dr. R. Sharma'}
                    </Text>
                    <Text style={styles.wardenContactText}>
                      Contact: {allocatedHostel?.contact || '+91 98765 43210'}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => Linking.openURL(`tel:${allocatedHostel?.contact || '9876543210'}`)}
                    style={styles.callWardenBtn}
                   accessibilityLabel="Call Warden" accessibilityRole="button">
                    <Phone size={14} color={theme.colors.teal600} />
                    <Text style={styles.callWardenBtnText}>Call Warden</Text>
                  </Pressable>
                </View>
              </LinearGradient>
            </Animated.View>
  );
}

const styles = StyleSheet.create({
  residenceHeroCard: {
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    marginBottom: 16,
    ...theme.shadow.md,
  },
  residenceBadgePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.18)', alignSelf: 'flex-start', paddingHorizontal: theme.screen.pad(10), paddingVertical: 4, borderRadius: theme.radius.pill, marginBottom: 10 },
  residenceBadgeText: { color: theme.colors.teal50, fontSize: 10, fontWeight: '800' },
  residenceHostelName: { fontSize: 20, fontWeight: '900', color: theme.colors.white },
  residenceRoomSub: { fontSize: 13, color: theme.colors.teal100, marginTop: 2, fontWeight: '600' },
  residenceFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)' },
  wardenNameText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  wardenContactText: { color: theme.colors.teal100, fontSize: 11, marginTop: 1 },
  callWardenBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.colors.white, paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: theme.radius.pill },
  callWardenBtnText: { color: theme.colors.teal600, fontSize: 11, fontWeight: '800' }
});
