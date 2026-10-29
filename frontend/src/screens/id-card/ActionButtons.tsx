import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { Download, Share2, Fingerprint } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function ActionButtons({
  accent, downloading, setShowDownloadModal, setShowVerify, shareCard, sharing,
}: any) {
  return (
          <View style={styles.actions}>
            <Pressable
              style={({ pressed }: any) => [styles.actionBtn, styles.shareBtn, pressed && sharedStyles.btnPressed]}
              onPress={shareCard}
              disabled={sharing}
              accessibilityLabel="Share digital ID card"
             accessibilityRole="button">
              {sharing ? (
                <ActivityIndicator size="small" color={accent} />
              ) : (
                <Share2 size={16} color={accent} />
              )}
              <Text style={[styles.shareBtnText, { color: accent }]} numberOfLines={1}>
                {sharing ? 'Sharing...' : 'Share'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }: any) => [
                styles.actionBtn,
                styles.downloadBtn,
                { backgroundColor: accent, borderColor: accent },
                pressed && sharedStyles.btnPressed,
              ]}
              onPress={() => setShowDownloadModal(true)}
              disabled={downloading}
              accessibilityLabel="Download ID card"
             accessibilityRole="button">
              {downloading ? (
                <ActivityIndicator size="small" color={theme.colors.white} />
              ) : (
                <Download size={16} color={theme.colors.white} />
              )}
              <Text style={styles.downloadBtnText} numberOfLines={1}>
                {downloading ? 'Saving...' : 'Download'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }: any) => [styles.actionBtn, styles.verifyBtn, pressed && sharedStyles.btnPressed]}
              onPress={() => setShowVerify(true)}
              accessibilityLabel="Verify ID card"
             accessibilityRole="button">
              <Fingerprint size={16} color={accent} />
              <Text style={[styles.verifyBtnText, { color: accent }]} numberOfLines={1}>Verify</Text>
            </Pressable>
          </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingVertical: 14, borderRadius: 14, borderWidth: 1,
  },
  shareBtn: { backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.border },
  shareBtnText: { color: theme.colors.idCardTeal, fontWeight: '700', fontSize: 12 },
  downloadBtn: { backgroundColor: theme.colors.idCardTeal, borderColor: theme.colors.idCardTeal },
  downloadBtnText: { color: theme.colors.white, fontWeight: '700', fontSize: 12 },
  verifyBtn: { backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.border },
  verifyBtnText: { color: theme.colors.idCardTeal, fontWeight: '700', fontSize: 12 }
});
