import { statusStyle } from './helpers';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';

export default function StatusBadge({ status }: { status: string }) {
  const c = statusStyle(status);
  return (
    <View style={[styles.statusBadge, { backgroundColor: c.bg }]}>
      <Text style={[styles.statusText, { color: c.fg }]}>{status.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statusBadge: { paddingHorizontal: theme.screen.pad(8), paddingVertical: 4, borderRadius: theme.radius.sm },
  statusText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 }
});
