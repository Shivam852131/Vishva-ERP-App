import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Plus } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function HeaderBar({
  setShowLeaveModal,
}: any) {
  return (
        <View style={styles.headerBar}>
          <View>
            <Text style={styles.headerSubtitle}>Parental Oversight</Text>
            <Text style={styles.headerTitle}>Ward Attendance</Text>
          </View>
          <Pressable
            onPress={() => setShowLeaveModal(true)}
            style={styles.applyLeaveBtn}
            accessibilityLabel="Apply Leave for Ward"
           accessibilityRole="button">
            <Plus size={16} color={theme.colors.white} />
            <Text style={styles.applyLeaveBtnText}>Apply Leave</Text>
          </Pressable>
        </View>
  );
}

const styles = StyleSheet.create({
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.screen.pad(theme.spacing.lg),
    paddingVertical: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.text,
  },
  applyLeaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.brandPrimary,
    paddingHorizontal: theme.screen.pad(14),
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    ...theme.shadow.sm,
  },
  applyLeaveBtnText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: '700',
  }
});
