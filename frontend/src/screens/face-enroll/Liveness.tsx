import type { Step, LivenessChallenge } from './constants';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Linking, Animated } from 'react-native';
import { CameraView } from '@/src/native/camera';
import { ArrowLeft, ScanFace, CheckCircle2, Settings, RefreshCcw, Eye, Camera, AlertTriangle, Zap, Sun, Target, Check } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function Liveness({
  camRef, capturePhoto, enroll, facing, fadeAnim, liveness,
  permission, pulseAnim, requestPermission, result, roleConfig, scanLineAnim,
  setStep, slideAnim, status,
}: any) {
    const challenges: { key: LivenessChallenge; title: string; hint: string; icon: any }[] = [
      { key: 'align', title: 'Position Your Face', hint: 'Center your face in the oval frame', icon: Target },
      { key: 'blink', title: 'Blink Naturally', hint: 'Blink your eyes 2 times', icon: Eye },
      { key: 'turn', title: 'Slight Head Turn', hint: 'Gently turn head slightly to the left or right', icon: RefreshCcw },
      { key: 'smile', title: 'Smile or Move', hint: 'Subtle smile or mouth movement', icon: Zap },
    ];
    const currentChallenge = challenges[liveness.challengeIndex] || challenges[0];
    const ChallengeIcon = currentChallenge.icon;

    return (
      <Animated.View style={[sharedStyles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
        {/* Challenge Step Progress Tracker */}
        <View style={styles.challengeBar}>
          {challenges.map((c: any, i: any) => {
            const isDone = i < liveness.challengeIndex;
            const isActive = i === liveness.challengeIndex;
            return (
              <View key={c.key} style={styles.challengeStep}>
                <View style={[
                  styles.challengeDot,
                  isDone && styles.challengeDotDone,
                  isActive && styles.challengeDotActive,
                ]}>
                  {isDone ? (
                    <Check color={theme.colors.white} size={12} />
                  ) : (
                    <Text style={[styles.challengeDotNum, isActive && { color: theme.colors.white }]}>{i + 1}</Text>
                  )}
                </View>
                {i < challenges.length - 1 && (
                  <View style={[styles.challengeLine, isDone && styles.challengeLineDone]} />
                )}
              </View>
            );
          })}
        </View>

        {/* Camera Viewport */}
        <View style={sharedStyles.camWrap}>
          {!permission ? (
            <ActivityIndicator color={theme.colors.brandPrimary} />
          ) : !permission.granted ? (
            <View style={sharedStyles.permBox}>
              <ScanFace color={theme.colors.brandSecondary} size={52} />
              <Text style={sharedStyles.permTitle}>Camera Access Required</Text>
              <Text style={sharedStyles.permSub}>Vishva ERP requires camera access for secure biometric liveness detection.</Text>
              {permission.canAskAgain ? (
                <Pressable onPress={requestPermission} style={sharedStyles.cta} accessibilityLabel="Enable Camera" accessibilityRole="button">
                  <Camera color={theme.colors.white} size={16} />
                  <Text style={sharedStyles.ctaTxt}>Enable Camera</Text>
                </Pressable>
              ) : (
                <Pressable onPress={() => Linking.openSettings()} style={sharedStyles.cta} accessibilityLabel="Open App Settings" accessibilityRole="button">
                  <Settings color={theme.colors.white} size={16} />
                  <Text style={sharedStyles.ctaTxt}>Open App Settings</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <>
              <CameraView ref={camRef} style={StyleSheet.absoluteFill} facing={facing} />

              {/* Sci-fi Biometric HUD Frame */}
              <Animated.View style={[sharedStyles.faceFrame, { transform: [{ scale: pulseAnim }] }]} />
              <View style={[sharedStyles.corner, sharedStyles.cornerTL]} />
              <View style={[sharedStyles.corner, sharedStyles.cornerTR]} />
              <View style={[sharedStyles.corner, sharedStyles.cornerBL]} />
              <View style={[sharedStyles.corner, sharedStyles.cornerBR]} />

              {/* Laser Scan Line */}
              {(status === 'capturing' || status === 'analyzing') && (
                <Animated.View style={[
                  styles.laserLine,
                  { transform: [{ translateY: scanLineAnim.interpolate({ inputRange: [0, 1], outputRange: [40, 280] }) }] }
                ]} />
              )}

              {/* Challenge Floating HUD Overlay */}
              <View style={styles.challengeOverlay}>
                <View style={styles.challengeCard}>
                  <ChallengeIcon size={20} color={theme.colors.success} />
                  <View>
                    <Text style={styles.challengeTitle}>{currentChallenge.title}</Text>
                    <Text style={styles.challengeHint}>{currentChallenge.hint}</Text>
                  </View>
                </View>
              </View>

              {/* Real-time feedback indicators */}
              <View style={styles.cameraBottomHud}>
                {currentChallenge.key === 'blink' && (
                  <View style={styles.hudPill}>
                    <Eye size={12} color={theme.colors.success} />
                    <Text style={styles.hudPillTxt}>Blinks: {liveness.blinkCount}/2</Text>
                  </View>
                )}
                {currentChallenge.key === 'turn' && (
                  <View style={styles.hudPill}>
                    <Target size={12} color={theme.colors.brandPrimary} />
                    <Text style={styles.hudPillTxt}>{liveness.headTurnDetected ? 'Turn Detected!' : 'Turn gently...'}</Text>
                  </View>
                )}
                {currentChallenge.key === 'smile' && (
                  <View style={styles.hudPill}>
                    <Zap size={12} color={theme.colors.warning} />
                    <Text style={styles.hudPillTxt}>{liveness.smileDetected ? 'Movement Verified' : 'Smile now...'}</Text>
                  </View>
                )}
                <View style={styles.hudPill}>
                  <Sun size={12} color={theme.colors.success} />
                  <Text style={styles.hudPillTxt}>Lighting: Optimal</Text>
                </View>
              </View>
            </>
          )}

          {(status === 'capturing' || status === 'analyzing') && (
            <View style={sharedStyles.processingOverlay}>
              <ActivityIndicator color={theme.colors.success} size="large" />
              <Text style={sharedStyles.processingTxt}>
                {status === 'capturing' ? 'Acquiring Facial Frame...' : 'Analyzing Liveness & Texture...'}
              </Text>
            </View>
          )}
        </View>

        {/* Error bar */}
        {result && !result.ok && (
          <View style={sharedStyles.errorBar}>
            <AlertTriangle color={theme.colors.error} size={14} />
            <Text style={sharedStyles.errTxt}>{result.msg}</Text>
          </View>
        )}

        {/* Action Controls */}
        <View style={sharedStyles.actions}>
          <Pressable onPress={() => setStep('welcome')} style={sharedStyles.secondaryBtn} accessibilityLabel="Back" accessibilityRole="button">
            <ArrowLeft color={theme.colors.slate400} size={16} />
            <Text style={sharedStyles.secondaryTxt}>Back</Text>
          </Pressable>

          <Pressable
            onPress={status === 'ready' ? () => setStep('enroll') : capturePhoto}
            disabled={status === 'capturing' || status === 'analyzing'}
            style={[sharedStyles.cta, { flex: 1, backgroundColor: status === 'ready' ? theme.colors.success : roleConfig.accentColor }]}
           accessibilityLabel={`(status === 'ready') ? 'Liveness Confirmed — Continue' : 'Verify Challenge Frame'`} accessibilityRole="button">
            {status === 'capturing' || status === 'analyzing' ? (
              <ActivityIndicator color={theme.colors.white} size="small" />
            ) : status === 'ready' ? (
              <CheckCircle2 color={theme.colors.white} size={18} />
            ) : (
              <ScanFace color={theme.colors.white} size={18} />
            )}
            <Text style={sharedStyles.ctaTxt}>
              {status === 'ready' ? 'Liveness Confirmed — Continue' : 'Verify Challenge Frame'}
            </Text>
          </Pressable>
        </View>
      </Animated.View>
    );
}

const styles = StyleSheet.create({
  challengeBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, backgroundColor: theme.colors.darkNavy },
  challengeStep: { flexDirection: 'row', alignItems: 'center' },
  challengeDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)' },
  challengeDotDone: { borderColor: theme.colors.success, backgroundColor: theme.colors.success },
  challengeDotActive: { borderColor: theme.colors.success, backgroundColor: 'rgba(16,185,129,0.2)' },
  challengeDotNum: { color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: '700' },
  challengeLine: { width: 36, height: 2, backgroundColor: 'rgba(255,255,255,0.1)' },
  challengeLineDone: { backgroundColor: theme.colors.success },
  laserLine: { position: 'absolute', width: 220, height: 2, backgroundColor: theme.colors.success, shadowColor: theme.colors.success, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.9, shadowRadius: 6, elevation: 5 },
  challengeOverlay: { position: 'absolute', top: 16, alignSelf: 'center', zIndex: 10 },
  challengeCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(11,15,25,0.85)', paddingHorizontal: theme.screen.pad(16), paddingVertical: 10, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  challengeTitle: { color: theme.colors.white, fontSize: 13, fontWeight: '800' },
  challengeHint: { color: 'rgba(255,255,255,0.6)', fontSize: 10 },
  cameraBottomHud: { position: 'absolute', bottom: 12, flexDirection: 'row', gap: 8, zIndex: 10 },
  hudPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(11,15,25,0.8)', paddingHorizontal: theme.screen.pad(10), paddingVertical: 5, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  hudPillTxt: { color: theme.colors.white, fontSize: 11, fontWeight: '700' }
});
