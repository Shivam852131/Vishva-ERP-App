import { SCREEN_WIDTH } from './constants';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Shield, Check } from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { theme } from '@/src/theme';

export default function VerifyModal({
  accent, collegeName, displayId, setShowVerify, user,
}: any) {
  return (
          <Pressable style={styles.verifyOverlay} onPress={() => setShowVerify(false)} accessibilityLabel="Identity Verification" accessibilityRole="button">
            <Pressable style={styles.verifyModal} onPress={(e: any) => e.stopPropagation()} accessibilityLabel="Identity Verification" accessibilityRole="button">
              <View style={styles.verifyModalHeader}>
                <View style={[styles.verifyIconWrap, { backgroundColor: accent + '22' }]}>
                  <Shield size={28} color={accent} />
                </View>
                <Text style={styles.verifyModalTitle}>Identity Verification</Text>
                <Text style={styles.verifyModalSub}>Scan QR code to verify identity</Text>
              </View>

              <View style={[styles.verifyQrContainer, { borderColor: accent }]}>
                <View style={styles.verifyQrBorder}>
                  <QRCode
                    value={JSON.stringify({ v: user?.collegeCode || user?.collegeId || 'ID', id: user?.id, n: user?.name, styles: displayId, r: user?.role, c: collegeName })}
                    size={200}
                    backgroundColor={theme.colors.white}
                    color={accent}
                  />
                </View>
              </View>

              <Text style={styles.verifyUserName} numberOfLines={2}>{(user?.name || '').toUpperCase()}</Text>
              <Text style={[styles.verifyUserId, { color: accent }]} numberOfLines={1}>{displayId}</Text>

              <View style={styles.verifyBadgeRow}>
                <View style={[styles.verifiedBadge, { backgroundColor: accent }]}>
                  <Check size={14} color={theme.colors.white} />
                  <Text style={styles.verifiedBadgeText}>ID VERIFIED</Text>
                </View>
              </View>

              <Pressable style={({ pressed }: any) => [styles.verifyCloseBtn, pressed && { opacity: 0.7 }]} onPress={() => setShowVerify(false)} accessibilityLabel="Close" accessibilityRole="button">
                <Text style={styles.verifyCloseTxt}>Close</Text>
              </Pressable>
            </Pressable>
          </Pressable>
  );
}

const styles = StyleSheet.create({
  verifyOverlay: {
    ...StyleSheet.absoluteFillObject, backgroundColor: theme.colors.overlay,
    justifyContent: 'center', alignItems: 'center', zIndex: 999,
  },
  verifyModal: {
    width: SCREEN_WIDTH - 48, borderRadius: 24, overflow: 'hidden',
    backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border,
  },
  verifyModalHeader: { padding: theme.screen.pad(24), alignItems: 'center' },
  verifyIconWrap: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: theme.colors.teal100, alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  verifyModalTitle: { color: theme.colors.text, fontSize: 20, fontWeight: '900' },
  verifyModalSub: { color: theme.colors.muted, fontSize: 12, marginTop: 4 },
  verifyQrContainer: {
    alignSelf: 'center', padding: theme.screen.pad(16), backgroundColor: theme.colors.white,
    borderRadius: 16, marginVertical: 20, borderWidth: 3, borderColor: theme.colors.idCardTeal,
  },
  verifyQrBorder: { overflow: 'hidden' },
  verifyUserName: { color: theme.colors.text, fontSize: 18, fontWeight: '900', textAlign: 'center', letterSpacing: 1 },
  verifyUserId: { color: theme.colors.idCardTeal, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 4, letterSpacing: 2 },
  verifyBadgeRow: { alignItems: 'center', marginTop: 16 },
  verifiedBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: theme.colors.idCardTeal, paddingHorizontal: theme.screen.pad(16), paddingVertical: 8, borderRadius: 20,
  },
  verifiedBadgeText: { color: theme.colors.white, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  verifyCloseBtn: {
    margin: 20, paddingVertical: 12, borderRadius: 12,
    backgroundColor: theme.colors.surfaceTertiary, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center',
  },
  verifyCloseTxt: { color: theme.colors.muted, fontWeight: '700', fontSize: 14 }
});
