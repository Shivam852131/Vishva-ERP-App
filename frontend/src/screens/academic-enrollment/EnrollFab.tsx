import { StyleSheet, Pressable } from 'react-native';
import { Plus } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function EnrollFab({
  assignments, faculty, openAssignment, openEnroll, tab,
}: any) {
  return (
        <Pressable
          testID="enrollment-fab"
          accessibilityLabel={tab === 'assignments' ? 'Assign faculty' : 'Enroll students'}
          onPress={() => (tab === 'assignments' ? openAssignment(null) : openEnroll())}
          style={styles.fab}
         accessibilityRole="button" hitSlop={8}>
          <Plus color={theme.colors.onBrandPrimary} size={26} />
        </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute', bottom: 24, right: 20, width: 56, height: 56, borderRadius: 28,
    backgroundColor: theme.colors.brandPrimary, alignItems: 'center', justifyContent: 'center',
    ...theme.shadow.md,
  }
});
