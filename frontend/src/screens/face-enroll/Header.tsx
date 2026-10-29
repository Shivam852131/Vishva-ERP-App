import { View, StyleSheet, Pressable } from 'react-native';
import { FlipHorizontal } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { PageHeader } from '@/src/ui';

export default function Header({
  getStatusColor, liveness, step, toggleCameraFacing,
}: any) {
  return (
    <PageHeader
      title="Face ID Biometrics"
      tone="dark"
      backgroundColor={theme.colors.darkNavy}
      badge={<View style={[styles.statusDot, { backgroundColor: getStatusColor }]} />}
      rightAction={
        (step === 'liveness' || step === 'capture') ? (
          <Pressable onPress={toggleCameraFacing} hitSlop={10} style={styles.headerFlipBtn} accessibilityLabel="Flip camera" accessibilityRole="button">
            <FlipHorizontal color={theme.colors.white} size={18} />
          </Pressable>
        ) : (
          <View style={{ width: 36 }} />
        )
      }
      style={{ borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' }}
    />
  );
}

const styles = StyleSheet.create({
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  headerFlipBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }
});
