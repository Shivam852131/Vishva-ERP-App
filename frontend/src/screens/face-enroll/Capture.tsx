import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Image, Animated } from 'react-native';
import { CameraView } from '@/src/native/camera';
import { ScanFace, RefreshCcw, Shield, Camera, AlertTriangle, Sun, Target, Check } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function Capture({
  camRef, capturePhoto, captures, doVerify, facing, fadeAnim,
  permission, pulseAnim, requestPermission, result, retake, roleConfig,
  slideAnim, status,
}: any) {
  return (
    <Animated.View style={[sharedStyles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={styles.angleIndicator}>
        <Target size={18} color={theme.colors.success} />
        <View style={styles.angleTextWrap}>
          <Text style={styles.angleLabel}>Verification Selfie Check</Text>
          <Text style={styles.angleHint}>Position your face inside the targeting reticle</Text>
        </View>
      </View>

      <View style={sharedStyles.camWrap}>
        {!permission ? (
          <ActivityIndicator color={theme.colors.brandPrimary} />
        ) : !permission.granted ? (
          <View style={sharedStyles.permBox}>
            <ScanFace color={theme.colors.brandSecondary} size={48} />
            <Text style={sharedStyles.permTitle}>Camera Access Required</Text>
            <Text style={sharedStyles.permSub}>We need camera access for face verification.</Text>
            <Pressable onPress={requestPermission} style={sharedStyles.cta} accessibilityLabel="Allow Camera" accessibilityRole="button">
              <Camera color={theme.colors.white} size={16} />
              <Text style={sharedStyles.ctaTxt}>Allow Camera</Text>
            </Pressable>
          </View>
        ) : captures.length > 0 ? (
          <>
            <Image source={{ uri: `data:image/jpeg;base64,${captures[0].base64}` }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            {status === 'analyzing' && (
              <View style={sharedStyles.processingOverlay}>
                <ActivityIndicator color={theme.colors.success} size="large" />
                <Text style={sharedStyles.processingTxt}>Analyzing Vector Quality...</Text>
              </View>
            )}
          </>
        ) : (
          <>
            <CameraView ref={camRef} style={StyleSheet.absoluteFill} facing={facing} />
            <Animated.View style={[sharedStyles.faceFrame, { transform: [{ scale: pulseAnim }] }]} />
            <View style={[sharedStyles.corner, sharedStyles.cornerTL]} />
            <View style={[sharedStyles.corner, sharedStyles.cornerTR]} />
            <View style={[sharedStyles.corner, sharedStyles.cornerBL]} />
            <View style={[sharedStyles.corner, sharedStyles.cornerBR]} />
            <View style={styles.guideOverlay}>
              <Text style={styles.guideTxt}>Center face in the reticle</Text>
            </View>
          </>
        )}

        {status === 'verifying' && (
          <View style={sharedStyles.processingOverlay}>
            <ActivityIndicator color={theme.colors.success} size="large" />
            <Text style={sharedStyles.processingTxt}>Matching Against Enrolled Vector...</Text>
          </View>
        )}
      </View>

      {captures.length > 0 && status === 'ready' && (
        <View style={styles.qualityBar}>
          <View style={[styles.qualityPill, { backgroundColor: captures[0].quality.score >= 70 ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)' }]}>
            <Sun size={12} color={captures[0].quality.score >= 70 ? theme.colors.success : theme.colors.warning} />
            <Text style={[styles.qualityPillTxt, { color: captures[0].quality.score >= 70 ? theme.colors.success : theme.colors.warning }]}>
              Image Quality: {captures[0].quality.score}% Optimal
            </Text>
          </View>
        </View>
      )}

      {result && !result.ok && (
        <View style={sharedStyles.errorBar}>
          <AlertTriangle color={theme.colors.error} size={14} />
          <Text style={sharedStyles.errTxt}>{result.msg}</Text>
        </View>
      )}

      <View style={sharedStyles.actions}>
        {captures.length > 0 ? (
          <>
            <Pressable onPress={retake} style={sharedStyles.secondaryBtn} disabled={status === 'verifying'} accessibilityLabel="Retake" accessibilityRole="button">
              <RefreshCcw color={theme.colors.slate400} size={16} />
              <Text style={sharedStyles.secondaryTxt}>Retake</Text>
            </Pressable>
            <Pressable
              onPress={doVerify}
              disabled={status !== 'ready'}
              style={[sharedStyles.cta, { flex: 1, backgroundColor: roleConfig.accentColor, opacity: status !== 'ready' ? 0.5 : 1 }]}
             accessibilityLabel="Verify Identity" accessibilityRole="button">
              <Shield color={theme.colors.white} size={16} />
              <Text style={sharedStyles.ctaTxt}>Verify Identity</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            onPress={capturePhoto}
            style={[sharedStyles.cta, { flex: 1, backgroundColor: roleConfig.accentColor }]}
            disabled={status === 'capturing' || status === 'analyzing'}
           accessibilityLabel="Take Verification Photo" accessibilityRole="button">
            <Camera color={theme.colors.white} size={18} />
            <Text style={sharedStyles.ctaTxt}>Take Verification Photo</Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  angleIndicator: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: theme.spacing.lg, marginBottom: 8, padding: theme.screen.pad(10), backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: theme.radius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  angleTextWrap: { flex: 1 },
  angleLabel: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  angleHint: { color: 'rgba(255,255,255,0.5)', fontSize: 10 },
  guideOverlay: { position: 'absolute', bottom: 16, alignSelf: 'center' },
  guideTxt: { color: 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: '600', backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: theme.screen.pad(14), paddingVertical: 6, borderRadius: 14 },
  qualityBar: { flexDirection: 'row', justifyContent: 'center', paddingBottom: 6 },
  qualityPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: theme.screen.pad(12), paddingVertical: 5, borderRadius: 12 },
  qualityPillTxt: { fontSize: 11, fontWeight: '800' }
});
