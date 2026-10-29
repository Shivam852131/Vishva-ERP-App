import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Plus } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function SectionHeader({ title, actionLabel, onAction }: { title: string; actionLabel: string; onAction: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Pressable onPress={onAction} hitSlop={8} style={styles.sectionAction} accessibilityRole="button" accessibilityLabel={`actionLabel`}>
        <Plus size={14} color={theme.colors.brandPrimary} />
        <Text style={styles.sectionActionTxt}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionActionTxt: { fontSize: 12, fontWeight: '700', color: theme.colors.brandPrimary }
});
