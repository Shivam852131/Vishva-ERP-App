import { View, Text, StyleSheet } from 'react-native';
import { Star } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function Stars({ rating }: { rating: number }) {
  if (!rating) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Star size={12} color={theme.colors.warning} fill={theme.colors.warning} />
      <Text style={styles.ratingText}>{rating.toFixed(1)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  ratingText: { fontSize: 11, fontWeight: '800', color: theme.colors.onSurface }
});
