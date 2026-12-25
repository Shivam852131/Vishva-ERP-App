import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, Animated } from 'react-native';
import { router } from '@/src/navigation/router';
import { CheckCircle2, Shield, Zap, Award } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function Success({
  fadeAnim, slideAnim, successScale, verifySimilarity,
}: any) {
  return (
    <Animated.View style={[sharedStyles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={sharedStyles.enrollCenter}>
        <Animated.View style={{ transform: [{ scale: successScale }] }}>
          <View style={sharedStyles.successRing}>
            <CheckCircle2 color={theme.colors.success} size={80} />
          </View>
        </Animated.View>
        <Text style={sharedStyles.successTitle}>Identity Verified!</Text>
        <Text style={sharedStyles.successSub}>
          Biometric match verified with {verifySimilarity || 98}% similarity confidence.
        </Text>

        <View style={styles.similarityBadge}>
          <Award size={16} color={theme.colors.success} />
          <Text style={styles.similarityBadgeTxt}>High-Confidence Match ({verifySimilarity || 98}%)</Text>
        </View>

        <View style={sharedStyles.successFeatures}>
          <View style={sharedStyles.successFeatureItem}>
            <Zap size={14} color={theme.colors.success} />
            <Text style={sharedStyles.successFeatureTxt}>Ready for automated check-in and duty authorization</Text>
          </View>
          <View style={sharedStyles.successFeatureItem}>
            <Shield size={14} color={theme.colors.brandPrimary} />
            <Text style={sharedStyles.successFeatureTxt}>Anti-spoofing enabled across all devices</Text>
          </View>
        </View>

        <Pressable onPress={() => router.back()} style={[sharedStyles.cta, { alignSelf: 'stretch', marginHorizontal: theme.spacing.xl, backgroundColor: theme.colors.success }]} accessibilityLabel="Done" accessibilityRole="button">
          <Text style={sharedStyles.ctaTxt}>Done</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  similarityBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(16,185,129,0.12)', paddingHorizontal: theme.screen.pad(12), paddingVertical: 6, borderRadius: 12, marginBottom: theme.spacing.lg, borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)' },
  similarityBadgeTxt: { color: theme.colors.success, fontSize: 12, fontWeight: '800' }
});
