import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import { GraduationCap } from 'lucide-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

export default function ParentHero({
  activeMyIssues, parentData,
}: any) {
  return (
            <Animated.View entering={FadeInUp.duration(350)}>
              <View style={styles.parentWardCard}>
                <View style={styles.parentWardAvatar}>
                  <GraduationCap size={24} color={theme.colors.brandPrimary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.parentWardLabel}>Ward Library Profile</Text>
                  <Text style={styles.parentWardName}>{parentData?.child?.name || 'Student Ward'}</Text>
                  <Text style={styles.parentWardMeta}>
                    Roll: {parentData?.child?.roll_number || 'N/A'} • {parentData?.child?.department || 'Department'}
                  </Text>
                </View>
                <View style={styles.parentActiveLoansPill}>
                  <Text style={styles.parentActiveLoansVal}>{activeMyIssues.length}</Text>
                  <Text style={styles.parentActiveLoansTxt}>Books Issued</Text>
                </View>
              </View>
            </Animated.View>
  );
}

const styles = StyleSheet.create({
  parentWardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.screen.pad(theme.spacing.lg),
    gap: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.xs,
  },
  parentWardAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(99,102,241,0.1)', alignItems: 'center', justifyContent: 'center' },
  parentWardLabel: { fontSize: 10, color: theme.colors.muted, textTransform: 'uppercase', fontWeight: '700' },
  parentWardName: { fontSize: 15, fontWeight: '800', color: theme.colors.onSurface },
  parentWardMeta: { fontSize: 12, color: theme.colors.muted, marginTop: 1 },
  parentActiveLoansPill: { alignItems: 'center', backgroundColor: theme.colors.brandTertiary, paddingHorizontal: theme.screen.pad(10), paddingVertical: 6, borderRadius: theme.radius.md },
  parentActiveLoansVal: { fontSize: 16, fontWeight: '900', color: theme.colors.brand },
  parentActiveLoansTxt: { fontSize: 9, color: theme.colors.brand, fontWeight: '700' }
});
