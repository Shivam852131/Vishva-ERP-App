import Liveness from './Liveness';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Animated } from 'react-native';
import { ArrowLeft, CheckCircle2, Shield, Eye, Zap, Fingerprint, Lock } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function Enroll({
  doEnroll, fadeAnim, liveness, roleConfig, setStep, slideAnim,
  status,
}: any) {
  return (
    <Animated.View style={[sharedStyles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={sharedStyles.enrollCenter}>
        {status === 'enrolling' ? (
          <>
            <View style={styles.enrollSpinnerWrap}>
              <ActivityIndicator color={theme.colors.success} size="large" />
            </View>
            <Text style={styles.enrollTitle}>Encoding Biometric Features</Text>
            <Text style={styles.enrollSub}>Generating mathematical 128-D vector descriptor...</Text>
            <View style={styles.enrollSteps}>
              {[
                'Extracting 68 Facial Landmark Points',
                'Generating 128-Dimension Feature Vector',
                'Verifying Anti-Spoofing & Liveness',
                'Encrypting Biometric Profile (AES-256)',
              ].map((s: any, i: any) => (
                <View key={s} style={styles.enrollStep}>
                  <CheckCircle2 color={theme.colors.success} size={14} />
                  <Text style={styles.enrollStepTxt}>{s}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <View style={styles.enrollReadyHero}>
              <Shield size={64} color={roleConfig.accentColor} />
            </View>
            <Text style={styles.enrollTitle}>Ready to Enroll Face ID</Text>
            <Text style={styles.enrollSub}>
              Your facial features will be converted into an encrypted 128-D vector for {roleConfig.roleLabel}.
            </Text>

            <View style={styles.enrollInfo}>
              <View style={styles.enrollInfoItem}>
                <Lock size={14} color={theme.colors.success} />
                <Text style={styles.enrollInfoTxt}>Zero raw image storage (only mathematical vector)</Text>
              </View>
              <View style={styles.enrollInfoItem}>
                <Eye size={14} color={theme.colors.brandPrimary} />
                <Text style={styles.enrollInfoTxt}>Active anti-spoofing & liveness verified</Text>
              </View>
              <View style={styles.enrollInfoItem}>
                <Zap size={14} color={theme.colors.warning} />
                <Text style={styles.enrollInfoTxt}>{roleConfig.primaryUse}</Text>
              </View>
            </View>

            <View style={sharedStyles.reviewActions}>
              <Pressable onPress={() => setStep('liveness')} style={sharedStyles.secondaryBtn} accessibilityLabel="Back" accessibilityRole="button">
                <ArrowLeft color={theme.colors.slate400} size={16} />
                <Text style={sharedStyles.secondaryTxt}>Back</Text>
              </Pressable>
              <Pressable onPress={doEnroll} style={[sharedStyles.cta, { flex: 1, backgroundColor: roleConfig.accentColor }]} accessibilityLabel="Enroll Biometric Profile" accessibilityRole="button">
                <Fingerprint color={theme.colors.white} size={18} />
                <Text style={sharedStyles.ctaTxt}>Enroll Biometric Profile</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  enrollSpinnerWrap: { width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(16,185,129,0.1)', alignItems: 'center', justifyContent: 'center', marginBottom: theme.spacing.lg, borderWidth: 2, borderColor: 'rgba(16,185,129,0.3)' },
  enrollTitle: { color: theme.colors.white, fontSize: 20, fontWeight: '800', marginTop: 8, marginBottom: 4, textAlign: 'center' },
  enrollSub: { color: 'rgba(255,255,255,0.6)', fontSize: 12, textAlign: 'center', lineHeight: 19, marginBottom: theme.spacing.lg, paddingHorizontal: theme.screen.pad(theme.spacing.md) },
  enrollSteps: { gap: 8, alignSelf: 'stretch', paddingHorizontal: theme.screen.pad(theme.spacing.md) },
  enrollStep: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: theme.screen.pad(10), backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 8 },
  enrollStepTxt: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' },
  enrollReadyHero: { width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center', marginBottom: theme.spacing.lg, borderWidth: 2, borderColor: 'rgba(255,255,255,0.1)' },
  enrollInfo: { gap: 8, alignSelf: 'stretch', paddingHorizontal: theme.screen.pad(theme.spacing.md), marginBottom: theme.spacing.lg },
  enrollInfoItem: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: theme.screen.pad(10), backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 8 },
  enrollInfoTxt: { color: 'rgba(255,255,255,0.7)', fontSize: 11 }
});
