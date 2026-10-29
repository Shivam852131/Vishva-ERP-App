import { View, Text, StyleSheet } from 'react-native';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function TrendIndicator({ value, label }: { value: number; label: string }) {
  const isPositive = value > 0;
  const isNeutral = value === 0;

  return (
    <View style={styles.trendContainer}>
      <View style={[styles.trendBadge, {
        backgroundColor: isNeutral ? theme.colors.gray100 : isPositive ? theme.colors.green100 : theme.colors.red100
      }]}>
        {isPositive ? <TrendingUp size={12} color={theme.colors.success} /> :
         isNeutral ? <Minus size={12} color={theme.colors.gray500} /> :
         <TrendingDown size={12} color={theme.colors.error} />}
        <Text style={[styles.trendValue, {
          color: isNeutral ? theme.colors.gray500 : isPositive ? theme.colors.success : theme.colors.error
        }]}>
          {isPositive ? '+' : ''}{value}%
        </Text>
      </View>
      <Text style={styles.trendLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  trendContainer: { alignItems: 'center' },
  trendBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.sm },
  trendValue: { fontSize: 12, fontWeight: '700' },
  trendLabel: { fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 4 }
});
