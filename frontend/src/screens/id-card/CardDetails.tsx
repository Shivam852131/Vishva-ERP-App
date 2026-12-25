import { View, Text, StyleSheet } from 'react-native';
import { Star } from 'lucide-react-native';
import { theme } from '@/src/theme';
import { Card } from '@/src/ui';

export default function CardDetails({
  accent, detailItems,
}: any) {
  return (
          <Card style={styles.detailsCard}>
            <View style={styles.detailsHeader}>
              <Star size={14} color={accent} />
              <Text style={styles.detailsTitle}>Card Details</Text>
            </View>
            {detailItems.map((item: any, idx: any, arr: any) => (
              <View key={item.label} style={[styles.detailInfoRow, idx === arr.length - 1 && { borderBottomWidth: 0 }]}>
                <Text style={styles.detailInfoLabel}>{item.label}</Text>
                <Text style={styles.detailInfoValue} numberOfLines={2}>{item.value}</Text>
              </View>
            ))}
          </Card>
  );
}

const styles = StyleSheet.create({
  detailsCard: { marginTop: 20 },
  detailsHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  detailsTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '800' },
  detailInfoRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  detailInfoLabel: { color: theme.colors.muted, fontSize: 12, fontWeight: '500' },
  detailInfoValue: { color: theme.colors.text, fontSize: 12, fontWeight: '700', textTransform: 'capitalize', flex: 1, textAlign: 'right', marginLeft: 12 }
});
