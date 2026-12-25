import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { theme } from '@/src/theme';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming } from 'react-native-reanimated';

export default function AnimatedAttendanceRing({ percentage, size = 140, strokeWidth = 12 }: {
  percentage: number; size?: number; strokeWidth?: number;
}) {
  const animatedValue = useSharedValue(0);
  const scaleValue = useSharedValue(0.8);

  useEffect(() => {
    animatedValue.value = withTiming(percentage, { duration: 1500 });
    scaleValue.value = withSpring(1, { damping: 12, stiffness: 100 });
  }, [percentage]);

  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const fill = Math.max(0, Math.min(100, percentage));
  const offset = circumference - (fill / 100) * circumference;

  const getColor = (pct: number) => {
    if (pct >= 90) return theme.colors.success;
    if (pct >= 75) return theme.colors.brandPrimary;
    if (pct >= 60) return theme.colors.warning;
    return theme.colors.error;
  };

  const getGrade = (pct: number) => {
    if (pct >= 90) return 'Excellent';
    if (pct >= 75) return 'Good';
    if (pct >= 60) return 'Average';
    return 'At Risk';
  };

  const animatedRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scaleValue.value }],
  }));

  return (
    <Animated.View style={[styles.ringContainer, animatedRingStyle]}>
      <View style={[styles.ringOuter, { width: size, height: size, borderRadius: size / 2 }]}>
        <View style={[styles.ringBackground, {
          width: size, height: size, borderRadius: size / 2,
          borderWidth: strokeWidth, borderColor: theme.colors.surfaceTertiary
        }]} />
        <View style={[styles.ringProgress, {
          width: size, height: size, borderRadius: size / 2,
          borderWidth: strokeWidth, borderColor: getColor(fill),
          borderLeftColor: 'transparent', borderBottomColor: 'transparent',
          transform: [{ rotate: `${(fill / 100) * 360 - 90}deg` }],
        }]} />
        <View style={styles.ringCenter}>
          <Text style={[styles.ringPercentage, { color: getColor(fill) }]}>{fill}%</Text>
          <Text style={styles.ringGrade}>{getGrade(fill)}</Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ringContainer: { alignItems: 'center' },
  ringOuter: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  ringBackground: { position: 'absolute' },
  ringProgress: { position: 'absolute', borderTopColor: 'transparent', borderRightColor: 'transparent' },
  ringCenter: { alignItems: 'center', justifyContent: 'center' },
  ringPercentage: { fontSize: 28, fontWeight: '800' },
  ringGrade: { fontSize: 11, color: 'rgba(255,255,255,0.7)', fontWeight: '600' }
});
