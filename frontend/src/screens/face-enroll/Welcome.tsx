import { SCREEN_WIDTH } from './constants';
import Liveness from './Liveness';
import sharedStyles from './sharedStyles';
import { View, Text, StyleSheet, Pressable, Animated, ScrollView } from 'react-native';
import { ScanFace, CheckCircle2, RefreshCcw, Shield, Eye, Camera, AlertTriangle, Trash2, Zap, Fingerprint, CircleDot, Lock, Sparkles, KeyRound } from 'lucide-react-native';
import { theme } from '@/src/theme';

export default function Welcome({
  doDelete, enroll, fadeAnim, isEnrolled, profile, radarAnim,
  role, roleConfig, setShowDeleteConfirm, showDeleteConfirm, slideAnim, startEnrollFlow,
  startVerifyFlow,
}: any) {
  return (
    <Animated.View style={[sharedStyles.stepContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Role contextual badge */}
        <View style={styles.roleBanner}>
          <View style={[styles.roleBadgeIcon, { backgroundColor: roleConfig.accentColor + '20' }]}>
            <Shield size={14} color={roleConfig.accentColor} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.roleBadgeTxt, { color: roleConfig.accentColor }]}>{roleConfig.badgeText}</Text>
            <Text style={styles.roleSubTxt}>{roleConfig.primaryUse}</Text>
          </View>
        </View>

        <View style={styles.welcomeHero}>
          <View style={styles.heroIconWrap}>
            <Animated.View style={[styles.radarRing, { transform: [{ rotate: radarAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]} />
            <Fingerprint size={64} color={roleConfig.accentColor} />
          </View>
          <Text style={styles.heroTitle}>{roleConfig.title}</Text>
          <Text style={styles.heroSub}>{roleConfig.description}</Text>
        </View>

        {isEnrolled ? (
          <View style={styles.profileCard}>
            <View style={styles.profileHeader}>
              <View style={styles.profileHeaderBadge}>
                <CheckCircle2 color={theme.colors.success} size={18} />
                <Text style={styles.profileTitle}>Biometric Profile Active</Text>
              </View>
              <View style={styles.securityTierPill}>
                <Lock size={10} color={theme.colors.success} />
                <Text style={styles.securityTierTxt}>128-D Vector</Text>
              </View>
            </View>

            <View style={styles.profileGrid}>
              <View style={styles.profileItem}>
                <Text style={styles.profileLabel}>Registered Role</Text>
                <Text style={styles.profileValue}>{profile?.role ? profile.role.toUpperCase() : role.toUpperCase()}</Text>
              </View>
              <View style={styles.profileItem}>
                <Text style={styles.profileLabel}>Enrolled On</Text>
                <Text style={styles.profileValue}>
                  {profile?.enrolled_at ? new Date(profile.enrolled_at).toLocaleDateString() : 'Active'}
                </Text>
              </View>
              <View style={styles.profileItem}>
                <Text style={styles.profileLabel}>Verifications</Text>
                <Text style={styles.profileValue}>{profile?.verification_count || 0}</Text>
              </View>
            </View>

            <View style={styles.enrolledActions}>
              <Pressable onPress={startVerifyFlow} style={styles.testVerifyBtn} accessibilityLabel="Test Face ID Match" accessibilityRole="button">
                <ScanFace color={theme.colors.white} size={16} />
                <Text style={styles.testVerifyTxt}>Test Face ID Match</Text>
              </Pressable>
              <Pressable onPress={startEnrollFlow} style={styles.reenrollBtn} accessibilityLabel="Re-enroll" accessibilityRole="button">
                <RefreshCcw color={theme.colors.slate400} size={14} />
                <Text style={styles.reenrollTxt}>Re-enroll</Text>
              </Pressable>
              <Pressable onPress={() => setShowDeleteConfirm(true)} style={styles.deleteMiniBtn} accessibilityLabel="Delete face" accessibilityRole="button" hitSlop={8}>
                <Trash2 color={theme.colors.error} size={14} />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Security & Specs Grid */}
        <View style={styles.featuresGrid}>
          {[
            { icon: <Lock size={18} color={theme.colors.success} />, title: 'AES-256 Encrypted', desc: '128-dimension vector descriptor, zero raw photo storage' },
            { icon: <Eye size={18} color={theme.colors.brandPrimary} />, title: 'Anti-Spoofing AI', desc: 'Real-time eye-open tracking & texture anti-print check' },
            { icon: <Zap size={18} color={theme.colors.warning} />, title: 'Instant Verification', desc: 'High-speed cosine similarity matching < 100ms' },
            { icon: <KeyRound size={18} color={theme.colors.pink500} />, title: 'Cross-Campus Access', desc: roleConfig.tip },
          ].map((f: any, i: any) => (
            <View key={i} style={styles.featureItem}>
              <View style={styles.featureIcon}>{f.icon}</View>
              <Text style={styles.featureTitle}>{f.title}</Text>
              <Text style={styles.featureDesc}>{f.desc}</Text>
            </View>
          ))}
        </View>

        {/* Liveness Tips Card */}
        <View style={styles.tipsCard}>
          <View style={styles.tipsHeader}>
            <Sparkles size={16} color={theme.colors.warning} />
            <Text style={styles.tipsTitle}>Interactive Liveness Verification</Text>
          </View>
          {[
            'Center face in the biometric oval viewfinder',
            'Blink naturally 2 times when prompted',
            'Slightly tilt your head or smile to confirm micro-movement',
            'Avoid extreme backlight or dark shadows',
          ].map((tip: any, i: any) => (
            <View key={i} style={styles.tipRow}>
              <CircleDot size={8} color={theme.colors.muted} />
              <Text style={styles.tipTxt}>{tip}</Text>
            </View>
          ))}
        </View>

        {!isEnrolled ? (
          <View style={styles.welcomeActions}>
            <Pressable
              onPress={startEnrollFlow}
              style={[sharedStyles.cta, { backgroundColor: roleConfig.accentColor }]}
              accessibilityLabel="Start face enrollment"
             accessibilityRole="button">
              <Camera color={theme.colors.white} size={18} />
              <Text style={sharedStyles.ctaTxt}>Start Face ID Enrollment</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Delete Confirmation Modal */}
        {showDeleteConfirm && (
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <AlertTriangle color={theme.colors.error} size={32} />
              <Text style={styles.modalTitle}>Delete Face Biometric?</Text>
              <Text style={styles.modalSub}>
                This permanently deletes your 128-D facial vector. You will need to re-enroll to use touchless check-in.
              </Text>
              <View style={styles.modalActions}>
                <Pressable onPress={() => setShowDeleteConfirm(false)} style={styles.modalCancel} accessibilityLabel="Cancel" accessibilityRole="button">
                  <Text style={styles.modalCancelTxt}>Cancel</Text>
                </Pressable>
                <Pressable onPress={doDelete} style={styles.modalDelete} accessibilityLabel="Delete" accessibilityRole="button">
                  <Trash2 color={theme.colors.white} size={14} />
                  <Text style={styles.modalDeleteTxt}>Delete</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 40 },
  roleBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: theme.spacing.lg, marginTop: theme.spacing.md, padding: theme.screen.pad(12), backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: theme.radius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  roleBadgeIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  roleBadgeTxt: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  roleSubTxt: { fontSize: 12, color: 'rgba(255,255,255,0.7)', fontWeight: '600', marginTop: 1 },
  welcomeHero: { alignItems: 'center', paddingVertical: theme.spacing.xl, paddingHorizontal: theme.screen.pad(theme.spacing.xl) },
  heroIconWrap: { width: 104, height: 104, borderRadius: 52, backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center', marginBottom: theme.spacing.lg, borderWidth: 2, borderColor: 'rgba(255,255,255,0.1)', position: 'relative' },
  radarRing: { position: 'absolute', width: 116, height: 116, borderRadius: 58, borderWidth: 1.5, borderColor: 'rgba(99,102,241,0.4)', borderStyle: 'dashed' },
  heroTitle: { color: theme.colors.white, fontSize: 22, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  heroSub: { color: 'rgba(255,255,255,0.6)', fontSize: 13, textAlign: 'center', lineHeight: 20, paddingHorizontal: theme.screen.pad(theme.spacing.md) },
  profileCard: { marginHorizontal: theme.spacing.lg, marginBottom: theme.spacing.lg, padding: theme.screen.pad(theme.spacing.lg), backgroundColor: 'rgba(16,185,129,0.06)', borderRadius: theme.radius.lg, borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)' },
  profileHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  profileHeaderBadge: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  profileTitle: { color: theme.colors.success, fontSize: 14, fontWeight: '800' },
  securityTierPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(16,185,129,0.15)', paddingHorizontal: theme.screen.pad(8), paddingVertical: 3, borderRadius: 10 },
  securityTierTxt: { color: theme.colors.success, fontSize: 10, fontWeight: '700' },
  profileGrid: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  profileItem: { alignItems: 'flex-start' },
  profileLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10, marginBottom: 2, textTransform: 'uppercase', letterSpacing: 0.4 },
  profileValue: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  enrolledActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  testVerifyBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme.colors.success, paddingVertical: 10, borderRadius: theme.radius.pill },
  testVerifyTxt: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  reenrollBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: theme.screen.pad(12), paddingVertical: 10, borderRadius: theme.radius.pill },
  reenrollTxt: { color: theme.colors.slate400, fontSize: 12, fontWeight: '600' },
  deleteMiniBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(239,68,68,0.12)', alignItems: 'center', justifyContent: 'center' },
  featuresGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: theme.screen.pad(theme.spacing.lg), marginBottom: theme.spacing.lg },
  featureItem: { width: (SCREEN_WIDTH - theme.spacing.lg * 2 - 8) / 2, padding: theme.screen.pad(theme.spacing.md), backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: theme.radius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  featureIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  featureTitle: { color: theme.colors.white, fontSize: 12, fontWeight: '700', marginBottom: 3 },
  featureDesc: { color: 'rgba(255,255,255,0.5)', fontSize: 10, lineHeight: 14 },
  tipsCard: { marginHorizontal: theme.spacing.lg, marginBottom: theme.spacing.lg, padding: theme.screen.pad(theme.spacing.md), backgroundColor: 'rgba(245,158,11,0.06)', borderRadius: theme.radius.md, borderWidth: 1, borderColor: 'rgba(245,158,11,0.15)' },
  tipsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  tipsTitle: { color: theme.colors.warning, fontSize: 13, fontWeight: '700' },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  tipTxt: { color: 'rgba(255,255,255,0.6)', fontSize: 11 },
  welcomeActions: { paddingHorizontal: theme.screen.pad(theme.spacing.lg), marginTop: 4 },
  modalOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modalCard: { width: 300, padding: theme.screen.pad(theme.spacing.xl), backgroundColor: theme.colors.darkNavy, borderRadius: theme.radius.xl, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  modalTitle: { color: theme.colors.white, fontSize: 16, fontWeight: '800' },
  modalSub: { color: 'rgba(255,255,255,0.6)', fontSize: 12, textAlign: 'center', lineHeight: 18 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  modalCancel: { flex: 1, paddingVertical: 12, borderRadius: theme.radius.pill, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center' },
  modalCancelTxt: { color: 'rgba(255,255,255,0.7)', fontWeight: '700', fontSize: 13 },
  modalDelete: { flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 12, borderRadius: theme.radius.pill, backgroundColor: theme.colors.error, alignItems: 'center', justifyContent: 'center' },
  modalDeleteTxt: { color: theme.colors.white, fontWeight: '700', fontSize: 13 }
});
