import sharedStyles from './sharedStyles';
import { View, Text, Pressable, Animated } from 'react-native';
import { ScanFace, CheckCircle2, Shield, Zap } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function VerifyTest({
  fadeAnim, roleConfig, setStep, slideAnim, startVerifyFlow,
}: any) {
  return (
    <Animated.View style={[sharedStyles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={sharedStyles.enrollCenter}>
        <View style={sharedStyles.successRing}>
          <CheckCircle2 color={theme.colors.success} size={72} />
        </View>
        <Text style={sharedStyles.successTitle}>Biometric Enrolled!</Text>
        <Text style={sharedStyles.successSub}>
          Your face is now registered in the system. Run an instant test to confirm 100% operational matching.
        </Text>

        <View style={sharedStyles.successFeatures}>
          <View style={sharedStyles.successFeatureItem}>
            <Shield size={14} color={theme.colors.success} />
            <Text style={sharedStyles.successFeatureTxt}>Encrypted 128-D Vector Saved</Text>
          </View>
          <View style={sharedStyles.successFeatureItem}>
            <Zap size={14} color={theme.colors.brandPrimary} />
            <Text style={sharedStyles.successFeatureTxt}>{roleConfig.primaryUse}</Text>
          </View>
        </View>

        <View style={sharedStyles.reviewActions}>
          <Pressable onPress={() => setStep('welcome')} style={sharedStyles.secondaryBtn} accessibilityLabel="Skip" accessibilityRole="button">
            <Text style={sharedStyles.secondaryTxt}>Skip</Text>
          </Pressable>
          <Pressable onPress={startVerifyFlow} style={[sharedStyles.cta, { flex: 1, backgroundColor: theme.colors.success }]} accessibilityLabel="Run Instant Match Test" accessibilityRole="button">
            <ScanFace color={theme.colors.white} size={18} />
            <Text style={sharedStyles.ctaTxt}>Run Instant Match Test</Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}
