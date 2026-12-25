import { SCREEN_WIDTH } from './constants';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { Download, QrCode, CreditCard, FileText } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { Card } from '@/src/ui';

export default function DownloadModal({
  accent, downloadCardImage, downloadPrintablePDF, downloadProgressText, downloading, setShowDownloadModal,
}: any) {
  return (
          <Pressable
            style={styles.modalOverlay}
            onPress={() => !downloading && setShowDownloadModal(false)}
           accessibilityLabel="Download ID Card" accessibilityRole="button">
            <Pressable style={styles.downloadModal} onPress={(e: any) => e.stopPropagation()} accessibilityLabel="Download ID Card" accessibilityRole="button">
              <View style={styles.downloadModalHeader}>
                <View style={[styles.downloadIconWrap, { backgroundColor: accent + '18' }]}>
                  <Download size={24} color={accent} />
                </View>
                <Text style={styles.downloadModalTitle}>Download ID Card</Text>
                <Text style={styles.downloadModalSub}>Choose format to save to your device storage</Text>
              </View>

              {downloading ? (
                <View style={styles.downloadLoadingWrap}>
                  <ActivityIndicator size="large" color={accent} />
                  <Text style={styles.downloadLoadingText}>
                    {downloadProgressText || 'Saving to Downloads...'}
                  </Text>
                </View>
              ) : (
                <View style={styles.downloadOptionsList}>
                  <Pressable
                    style={({ pressed }: any) => [styles.downloadOptionItem, pressed && sharedStyles.btnPressed]}
                    onPress={() => downloadCardImage('front')}
                   accessibilityLabel="Front Card (PNG)" accessibilityRole="button">
                    <View style={[styles.optionIconBox, { backgroundColor: accent + '15' }]}>
                      <CreditCard size={20} color={accent} />
                    </View>
                    <View style={styles.optionTextBox}>
                      <Text style={styles.optionTitle}>Front Card (PNG)</Text>
                      <Text style={styles.optionDesc}>High-resolution front ID badge image</Text>
                    </View>
                    <Download size={16} color={theme.colors.muted} />
                  </Pressable>

                  <Pressable
                    style={({ pressed }: any) => [styles.downloadOptionItem, pressed && sharedStyles.btnPressed]}
                    onPress={() => downloadCardImage('back')}
                   accessibilityLabel="Back Card (PNG)" accessibilityRole="button">
                    <View style={[styles.optionIconBox, { backgroundColor: accent + '15' }]}>
                      <QrCode size={20} color={accent} />
                    </View>
                    <View style={styles.optionTextBox}>
                      <Text style={styles.optionTitle}>Back Card (PNG)</Text>
                      <Text style={styles.optionDesc}>Back badge with QR code and contact details</Text>
                    </View>
                    <Download size={16} color={theme.colors.muted} />
                  </Pressable>

                  <Pressable
                    style={({ pressed }: any) => [styles.downloadOptionItem, pressed && sharedStyles.btnPressed]}
                    onPress={downloadPrintablePDF}
                   accessibilityLabel="Printable Document (PDF / HTML)" accessibilityRole="button">
                    <View style={[styles.optionIconBox, { backgroundColor: accent + '15' }]}>
                      <FileText size={20} color={accent} />
                    </View>
                    <View style={styles.optionTextBox}>
                      <Text style={styles.optionTitle}>Printable Document (PDF / HTML)</Text>
                      <Text style={styles.optionDesc}>Front & Back combined on A4 for printing</Text>
                    </View>
                    <Download size={16} color={theme.colors.muted} />
                  </Pressable>
                </View>
              )}

              <Pressable
                style={({ pressed }: any) => [styles.downloadCancelBtn, pressed && { opacity: 0.7 }]}
                onPress={() => setShowDownloadModal(false)}
                disabled={downloading}
               accessibilityLabel="Cancel" accessibilityRole="button">
                <Text style={styles.downloadCancelTxt}>Cancel</Text>
              </Pressable>
            </Pressable>
          </Pressable>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: theme.colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  downloadModal: {
    width: SCREEN_WIDTH - 40,
    maxWidth: 420,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.screen.pad(20),
  },
  downloadModalHeader: {
    alignItems: 'center',
    marginBottom: 16,
  },
  downloadIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  downloadModalTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  downloadModalSub: {
    color: theme.colors.muted,
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  downloadLoadingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  downloadLoadingText: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  downloadOptionsList: {
    gap: 10,
    marginVertical: 6,
  },
  downloadOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceTertiary,
    borderRadius: 14,
    padding: theme.screen.pad(12),
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 12,
  },
  optionIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTextBox: {
    flex: 1,
  },
  optionTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  optionDesc: {
    color: theme.colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  downloadCancelBtn: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.surfaceTertiary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  downloadCancelTxt: {
    color: theme.colors.muted,
    fontWeight: '700',
    fontSize: 13,
  }
});
