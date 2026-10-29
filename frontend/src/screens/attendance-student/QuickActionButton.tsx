import { SCREEN_WIDTH } from './constants';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '@/src/theme';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';

export default function QuickActionButton({ icon, label, onPress, color, badge }: {
  icon: any; label: string; onPress: () => void; color: string; badge?: number;
}) {
  const scaleValue = useSharedValue(1);

  const onPressIn = () => { scaleValue.value = withSpring(0.92); };
  const onPressOut = () => { scaleValue.value = withSpring(1); };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scaleValue.value }],
  }));

  return (
    <Animated.View style={[animatedStyle, styles.quickActionContainer]}>
      <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} style={styles.quickAction} accessibilityLabel={label} accessibilityRole="button">
        <View style={[styles.quickActionIcon, { backgroundColor: color + '20' }]}>
          {icon}
        </View>
        <Text style={styles.quickActionLabel}>{label}</Text>
        {badge !== undefined && badge > 0 && (
          <View style={styles.quickActionBadge}>
            <Text style={styles.quickActionBadgeText}>{badge}</Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  quickActionContainer: { width: (SCREEN_WIDTH - 48) / 4 },
  quickAction: { alignItems: 'center', backgroundColor: theme.colors.surfaceSecondary, padding: theme.screen.pad(12), borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border },
  quickActionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  quickActionLabel: { fontSize: 11, fontWeight: '600', color: theme.colors.onSurface, textAlign: 'center' },
  quickActionBadge: { position: 'absolute', top: 4, right: 4, backgroundColor: theme.colors.error, borderRadius: 10, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  quickActionBadgeText: { color: theme.colors.white, fontSize: 10, fontWeight: '700' }
});
