import { View, Text, StyleSheet } from 'react-native';
import { QrCode, Shield, Fingerprint, Wifi, BadgeCheck } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { Card } from '@/src/ui';

export default function SecurityFeatures({
  accent,
}: any) {
  return (
          <Card style={styles.securityCard}>
            <View style={styles.securityHeader}>
              <Shield size={14} color={accent} />
              <Text style={styles.securityTitle}>Security Features</Text>
            </View>
            <View style={styles.securityGrid}>
              {[
                { icon: <QrCode size={16} color={accent} />, label: 'QR Verification' },
                { icon: <Fingerprint size={16} color={accent} />, label: 'Unique Identity' },
                { icon: <BadgeCheck size={16} color={accent} />, label: 'University Seal' },
                { icon: <Wifi size={16} color={accent} />, label: 'NFC Ready' },
              ].map((f: any) => (
                <View key={f.label} style={styles.securityItem}>
                  {f.icon}
                  <Text style={styles.securityLabel}>{f.label}</Text>
                </View>
              ))}
            </View>
          </Card>
  );
}

const styles = StyleSheet.create({
  securityCard: { marginTop: 12, borderColor: theme.colors.teal100, backgroundColor: theme.colors.teal50 },
  securityHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  securityTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '800' },
  securityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  securityItem: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: theme.colors.surfaceSecondary,
    paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: 8,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  securityLabel: { color: theme.colors.text, fontSize: 10, fontWeight: '700' }
});
