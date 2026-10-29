import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet } from 'react-native';
import { Clock } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function StatusPill({ status }: { status?: string }) {
  if (status === 'live') {
    return (
      <View style={sharedStyles.pillLive} accessibilityLabel="Live now">
        <View style={sharedStyles.pillLiveDot} />
        <Text style={sharedStyles.pillLiveText}>LIVE</Text>
      </View>
    );
  }
  if (status === 'ended') {
    return (
      <View style={styles.pillNeutral}>
        <Text style={styles.pillNeutralText}>ENDED</Text>
      </View>
    );
  }
  return (
    <View style={styles.pillScheduled}>
      <Clock size={10} color={theme.colors.onBrandTertiary} />
      <Text style={styles.pillScheduledText}>SCHEDULED</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pillNeutral: { paddingHorizontal: theme.screen.pad(7), paddingVertical: 2, borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceTertiary, borderWidth: 1, borderColor: theme.colors.border },
  pillNeutralText: { fontSize: 9, fontWeight: '800', color: theme.colors.muted, letterSpacing: 0.6 },
  pillScheduled: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(7), paddingVertical: 2, borderRadius: theme.radius.pill, backgroundColor: theme.colors.brandTertiary },
  pillScheduledText: { fontSize: 9, fontWeight: '800', color: theme.colors.onBrandTertiary, letterSpacing: 0.6 }
});
