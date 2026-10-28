import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, TextInput, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView,
  Animated, StatusBar, useWindowDimensions,
} from 'react-native';
import { LinearGradient } from '@/src/components/LinearGradient';
import { AppImage as Image } from '@/src/components/AppImage';
import { router } from '@/src/navigation/router';
import {
  Smartphone, Shield, Check, ChevronRight, ArrowLeft,
  RefreshCw, Lock, KeyRound, Fingerprint, Eye, EyeOff,
  Phone, MessageSquare, Clock, AlertCircle,
} from 'lucide-react-native';
import { theme } from '@/src/theme';
import { useAuth } from '@/src/providers/AuthContext';
import { api } from '@/src/api';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { AnimatedViLogo } from '@/src/components/AnimatedViLogo';

const { width: SCREEN_WIDTH } = theme.screen;

type Step = 'phone' | 'otp' | 'role' | 'success';

const COUNTRY_CODE = '+91';

export default function PhoneOTPLogin() {
  const { width: screenWidth } = useWindowDimensions();
  const otpBoxWidth = Math.min(44, Math.max(34, Math.floor((screenWidth - 72 - 30) / 6)));
  const { login, register, user, refresh } = useAuth();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [name, setName] = useState('');
  const [role, setRole] = useState<'student' | 'faculty' | 'parent'>('student');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resendTimer, setResendTimer] = useState(30);
  const [canResend, setCanResend] = useState(false);
  const [otpSent, setOtpSent] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;
  const otpAnimRefs = useRef(Array(6).fill(null).map(() => new Animated.Value(0))).current;
  const successAnim = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 50, friction: 8, useNativeDriver: true }),
      Animated.spring(logoScale, { toValue: 1, tension: 40, friction: 7, useNativeDriver: true }),
    ]).start();

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.05, duration: 2000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 2000, useNativeDriver: true }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, []);

  useEffect(() => {
    if (resendTimer > 0) {
      const t = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
      return () => clearTimeout(t);
    } else {
      setCanResend(true);
    }
  }, [resendTimer]);

  useEffect(() => {
    if (!user) return;
    const roleRouteMap: Record<string, string> = {
      student: '/(student)/dashboard',
      faculty: '/(faculty)/dashboard',
      college_admin: '/(college_admin)/dashboard',
      super_admin: '/(super_admin)/dashboard',
      parent: '/(parent)/dashboard',
    };
    router.replace((roleRouteMap[user.role] || '/login') as any);
  }, [user]);

  const handleSendOTP = async () => {
    if (phone.length < 10) {
      setError('Please enter a valid 10-digit phone number');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
      setLoading(false);
      setOtpSent(true);
      setResendTimer(30);
      setCanResend(false);
      setStep('otp');
      otpAnimRefs.forEach((anim, i) => {
        Animated.spring(anim, { toValue: 1, delay: i * 80, tension: 50, friction: 8, useNativeDriver: true }).start();
      });
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Failed to send OTP. Please try again.');
    }
  };

  const handleVerifyOTP = async () => {
    const otpString = otp.join('');
    if (otpString.length !== 6) {
      setError('Please enter the complete 6-digit OTP');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await api('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone, otp: otpString }),
      });
      setLoading(false);
      setStep('success');
      Animated.spring(successAnim, { toValue: 1, tension: 40, friction: 7, useNativeDriver: true }).start();
      setTimeout(async () => {
        if (result?.token && result?.user) {
          const { setAuth } = await import('@/src/api');
          await setAuth(result.token, result.user);
          await refresh();
        }
      }, 1500);
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Verification failed. Please try again.');
    }
  };

  const handleResend = async () => {
    if (!canResend) return;
    setResendTimer(30);
    setCanResend(false);
    setError('');
    try {
      await api('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
      setOtpSent(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to resend OTP.');
    }
  };

  const handleOTPChange = (text: string, index: number) => {
    if (text.length > 1) text = text.slice(-1);
    const newOtp = [...otp];
    newOtp[index] = text;
    setOtp(newOtp);
    setError('');
    // Auto-focus next
    if (text && index < 5) {
      // Focus next input would go here
    }
  };

  const handleKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      // Focus previous
    }
  };

  const maskedPhone = phone ? `${COUNTRY_CODE} ${phone.slice(0, 2)}****${phone.slice(-2)}` : '';

  if (step === 'success') {
    return (
      <ErrorBoundary>
        <StatusBar barStyle="light-content" />
        <View style={[styles.container, { backgroundColor: theme.colors.darkForest }]}>
          <View style={styles.hero}>
            <Image source={{ uri: 'https://images.unsplash.com/photo-1562774053-701939374585?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200' }}
              style={StyleSheet.absoluteFill} contentFit="cover" />
            <LinearGradient colors={['rgba(16,185,129,0.35)', 'rgba(2,6,23,0.95)']} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={['transparent', 'rgba(2,6,23,1)']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />

            <View style={styles.successContent}>
              <Animated.View style={[styles.successCircle, { transform: [{ scale: successAnim }] }]}>
                <Check size={48} color={theme.colors.white} />
              </Animated.View>
              <Animated.Text style={[styles.successTitle, { opacity: successAnim }]}>Verified!</Animated.Text>
              <Animated.Text style={[styles.successSub, { opacity: successAnim }]}>Phone number verified successfully</Animated.Text>
              <Animated.View style={[styles.loadingDots, { opacity: successAnim }]}>
                <View style={styles.loadingDot} />
                <View style={[styles.loadingDot, { opacity: 0.6 }]} />
                <View style={[styles.loadingDot, { opacity: 0.3 }]} />
              </Animated.View>
            </View>
          </View>
        </View>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.darkForest }}
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Hero */}
          <View style={styles.hero}>
            <Image source={{ uri: 'https://images.unsplash.com/photo-1562774053-701939374585?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200' }}
              style={StyleSheet.absoluteFill} contentFit="cover" />
            <LinearGradient colors={['rgba(79,70,229,0.35)', 'rgba(2,6,23,0.95)']} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={['transparent', 'rgba(2,6,23,1)']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />

            <View style={styles.heroContent}>
              <Animated.View style={[styles.logoContainer, {
                opacity: fadeAnim,
                transform: [{ scale: Animated.multiply(logoScale, pulseAnim) }],
              }]}>
                <AnimatedViLogo size={72} />
              </Animated.View>
              <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                <Text style={styles.brandName} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>Vishva ERP</Text>
                <Text style={styles.brandSub} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>Smart Campus Platform</Text>
              </Animated.View>
            </View>
          </View>

          {/* Card */}
          <View style={styles.cardSection}>
            <View style={styles.card}>
              {/* Step Indicator */}
              <View style={styles.stepIndicator}>
                {['phone', 'otp', 'role'].map((s, i) => (
                  <View key={s} style={styles.stepRow}>
                    <View style={[styles.stepDot, (step === 'phone' && i === 0) || (step === 'otp' && i <= 1) || (step === 'role' && i <= 2) ? styles.stepDotActive : styles.stepDotInactive]}>
                      {((step === 'otp' && i === 0) || (step === 'role' && i <= 1)) ?
                        <Check size={10} color={theme.colors.white} /> :
                        <Text style={styles.stepNumber}>{i + 1}</Text>}
                    </View>
                    {i < 2 && <View style={[styles.stepLine, (step === 'otp' && i === 0) || step === 'role' ? styles.stepLineActive : styles.stepLineInactive]} />}
                  </View>
                ))}
              </View>

              {step === 'phone' && (
                <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                  <View style={styles.stepHeader}>
                    <View style={styles.stepIconWrap}>
                      <Smartphone size={24} color={theme.colors.brand} />
                    </View>
                    <Text style={styles.stepTitle}>Sign in with Phone</Text>
                    <Text style={styles.stepSub}>Enter your registered phone number to receive a one-time password</Text>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Phone Number</Text>
                    <View style={styles.phoneInputRow}>
                      <View style={styles.countryCode}>
                        <Text style={styles.countryFlag}>🇮🇳</Text>
                        <Text style={styles.countryCodeText}>{COUNTRY_CODE}</Text>
                      </View>
                      <TextInput
                        value={phone}
                        onChangeText={(t) => { setPhone(t.replace(/[^0-9]/g, '').slice(0, 10)); setError(''); }}
                        placeholder="Enter 10-digit number"
                        keyboardType="phone-pad"
                        maxLength={10}
                        style={styles.phoneInput}
                        placeholderTextColor={theme.colors.slate600}
                      />
                    </View>
                    {phone.length > 0 && phone.length < 10 && (
                      <View style={styles.phoneHint}>
                        <AlertCircle size={12} color={theme.colors.warning} />
                        <Text style={styles.phoneHintText}>{10 - phone.length} more digits needed</Text>
                      </View>
                    )}
                  </View>

                  {error ? (
                    <View style={styles.errorBox}>
                      <AlertCircle size={14} color={theme.colors.error} />
                      <Text style={styles.errorText}>{error}</Text>
                    </View>
                  ) : null}

                  <Pressable onPress={handleSendOTP} disabled={loading || phone.length < 10}
                    style={({ pressed }) => [styles.submitBtn, pressed && styles.submitBtnPressed, phone.length < 10 && styles.submitBtnDisabled]} accessibilityLabel="Send OTP" accessibilityRole="button">
                    <LinearGradient
                      colors={loading ? [theme.colors.slate600, theme.colors.muted] : [theme.colors.blue600, theme.colors.sky500, theme.colors.cyan500]}
                      start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                      style={styles.submitGradient}>
                      {loading ? (
                        <View style={styles.loadingDots}><View style={styles.loadingDot} /><View style={[styles.loadingDot, { opacity: 0.6 }]} /><View style={[styles.loadingDot, { opacity: 0.3 }]} /></View>
                      ) : (
                        <>
                          <MessageSquare size={18} color={theme.colors.white} />
                          <Text style={styles.submitText}>Send OTP</Text>
                          <ChevronRight size={18} color={theme.colors.white} />
                        </>
                      )}
                    </LinearGradient>
                  </Pressable>

                  <View style={styles.securityNote}>
                    <Shield size={14} color={theme.colors.success} />
                    <Text style={styles.securityText}>Your phone number is secure and encrypted. We never share it with third parties.</Text>
                  </View>
                </Animated.View>
              )}

              {step === 'otp' && (
                <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                  <View style={styles.stepHeader}>
                    <View style={styles.stepIconWrap}>
                      <KeyRound size={24} color={theme.colors.brand} />
                    </View>
                    <Text style={styles.stepTitle}>Enter OTP</Text>
                    <Text style={styles.stepSub}>We've sent a 6-digit code to {maskedPhone}</Text>
                  </View>

                  <View style={styles.otpContainer}>
                    {otp.map((digit, i) => (
                      <Animated.View key={i} style={[styles.otpBoxWrapper, { transform: [{ scale: otpAnimRefs[i] }] }]}>
                        <TextInput
                          value={digit}
                          onChangeText={(t) => handleOTPChange(t, i)}
                          onKeyPress={(e) => handleKeyPress(e, i)}
                          keyboardType="number-pad"
                          maxLength={1}
                          secureTextEntry={false}
                          style={[styles.otpBox, { width: otpBoxWidth, height: Math.round(otpBoxWidth * 1.25) }, digit ? styles.otpBoxFilled : null, error ? styles.otpBoxError : null]}
                          placeholderTextColor={theme.colors.slate600}
                        />
                        {digit ? <View style={styles.otpDot} /> : null}
                      </Animated.View>
                    ))}
                  </View>

                  <View style={styles.otpHint}>
                    <Clock size={14} color={canResend ? theme.colors.success : theme.colors.muted} />
                    <Text style={[styles.otpHintText, canResend && { color: theme.colors.success }]}>
                      {canResend ? 'Resend OTP' : `Resend in ${resendTimer}s`}
                    </Text>
                    {canResend && (
                      <Pressable onPress={handleResend} style={styles.resendBtn} accessibilityLabel="Resend" accessibilityRole="button">
                        <RefreshCw size={14} color={theme.colors.brand} />
                        <Text style={styles.resendText}>Resend</Text>
                      </Pressable>
                    )}
                  </View>

                  {error ? (
                    <View style={styles.errorBox}>
                      <AlertCircle size={14} color={theme.colors.error} />
                      <Text style={styles.errorText}>{error}</Text>
                    </View>
                  ) : null}

                  <Pressable onPress={handleVerifyOTP} disabled={loading || otp.join('').length !== 6}
                    style={({ pressed }) => [styles.submitBtn, pressed && styles.submitBtnPressed, otp.join('').length !== 6 && styles.submitBtnDisabled]} accessibilityLabel="Verify OTP" accessibilityRole="button">
                    <LinearGradient
                      colors={loading ? [theme.colors.slate600, theme.colors.muted] : [theme.colors.blue600, theme.colors.sky500, theme.colors.cyan500]}
                      start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                      style={styles.submitGradient}>
                      {loading ? (
                        <View style={styles.loadingDots}><View style={styles.loadingDot} /><View style={[styles.loadingDot, { opacity: 0.6 }]} /><View style={[styles.loadingDot, { opacity: 0.3 }]} /></View>
                      ) : (
                        <>
                          <Fingerprint size={18} color={theme.colors.white} />
                          <Text style={styles.submitText}>Verify OTP</Text>
                          <Check size={18} color={theme.colors.white} />
                        </>
                      )}
                    </LinearGradient>
                  </Pressable>

                  <Pressable onPress={() => { setStep('phone'); setOtp(['', '', '', '', '', '']); setError(''); }} style={styles.changePhoneBtn} accessibilityLabel="Change phone number" accessibilityRole="button">
                    <ArrowLeft size={14} color={theme.colors.brand} />
                    <Text style={styles.changePhoneText}>Change phone number</Text>
                  </Pressable>
                </Animated.View>
              )}
            </View>

            {/* Footer */}
            <View style={styles.footer}>
              <Text style={styles.footerText}>By continuing, you agree to our Terms of Service and Privacy Policy</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  hero: { height: 280, overflow: 'hidden', justifyContent: 'flex-end' },
  heroContent: { paddingHorizontal: theme.screen.pad(24), paddingBottom: 20, alignItems: 'center' },
  logoContainer: { marginBottom: 16 },
  brandName: { color: theme.colors.white, fontSize: 28, fontWeight: '900', textAlign: 'center', letterSpacing: 1 },
  brandSub: { color: 'rgba(255,255,255,0.7)', fontSize: 13, textAlign: 'center', marginTop: 4 },

  cardSection: { flex: 1, marginTop: -20, paddingHorizontal: theme.screen.pad(20) },
  card: {
    backgroundColor: theme.colors.slate800, borderRadius: 24, paddingHorizontal: theme.screen.pad(16), paddingVertical: 24,
    borderWidth: 1, borderColor: theme.colors.slate700,
  },

  // Step Indicator
  stepIndicator: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 24, gap: 0 },
  stepRow: { flexDirection: 'row', alignItems: 'center' },
  stepDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepDotActive: { backgroundColor: theme.colors.brand },
  stepDotInactive: { backgroundColor: theme.colors.slate700 },
  stepNumber: { color: theme.colors.muted, fontSize: 11, fontWeight: '700' },
  stepLine: { width: 40, height: 2, borderRadius: 1 },
  stepLineActive: { backgroundColor: theme.colors.brand },
  stepLineInactive: { backgroundColor: theme.colors.slate700 },

  // Step Header
  stepHeader: { alignItems: 'center', marginBottom: 24, gap: 8 },
  stepIconWrap: { width: 56, height: 56, borderRadius: 28, backgroundColor: theme.colors.brandA15, borderWidth: 1, borderColor: theme.colors.brandA30, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  stepTitle: { color: theme.colors.white, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  stepSub: { color: theme.colors.slate400, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  // Phone Input
  fieldGroup: { marginBottom: 16 },
  fieldLabel: { color: theme.colors.slate400, fontSize: 12, fontWeight: '700', letterSpacing: 0.5, marginBottom: 8 },
  phoneInputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surfaceInverse, borderRadius: 14, borderWidth: 1.5, borderColor: theme.colors.slate700, overflow: 'hidden' },
  countryCode: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: theme.screen.pad(12), paddingVertical: 14, backgroundColor: theme.colors.slate800, borderRightWidth: 1, borderRightColor: theme.colors.slate700 },
  countryFlag: { fontSize: 16 },
  countryCodeText: { color: theme.colors.white, fontSize: 14, fontWeight: '700' },
  phoneInput: { flex: 1, paddingHorizontal: theme.screen.pad(14), paddingVertical: 14, color: theme.colors.white, fontSize: 16, fontWeight: '600', letterSpacing: 2 },
  phoneHint: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  phoneHintText: { color: theme.colors.warning, fontSize: 11, fontWeight: '500' },

  // OTP Input
  otpContainer: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: 16 },
  otpBoxWrapper: { position: 'relative' },
  otpBox: {
    width: 42, height: 52, borderRadius: 12, borderWidth: 2, borderColor: theme.colors.slate700,
    backgroundColor: theme.colors.surfaceInverse, color: theme.colors.white, fontSize: 20, fontWeight: '800',
    textAlign: 'center', textAlignVertical: 'center',
  },
  otpBoxFilled: { borderColor: theme.colors.brand, backgroundColor: theme.colors.brandA10 },
  otpBoxError: { borderColor: theme.colors.error },
  otpDot: { position: 'absolute', bottom: 12, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.brand },

  otpHint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 16 },
  otpHintText: { color: theme.colors.muted, fontSize: 12 },
  resendBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  resendText: { color: theme.colors.brand, fontSize: 12, fontWeight: '700' },

  changePhoneBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 12 },
  changePhoneText: { color: theme.colors.brand, fontSize: 13, fontWeight: '600' },

  // Error
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.errorA15, borderRadius: 10, padding: theme.screen.pad(10), marginBottom: 12, borderWidth: 1, borderColor: theme.colors.errorA30 },
  errorText: { color: theme.colors.error, fontSize: 12, fontWeight: '600', flex: 1 },

  // Submit Button
  submitBtn: { borderRadius: 14, overflow: 'hidden', marginBottom: 16 },
  submitBtnPressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  submitBtnDisabled: { opacity: 0.5 },
  submitGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  submitText: { color: theme.colors.white, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },

  // Loading
  loadingDots: { flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  loadingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.white },

  // Security
  securityNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: theme.colors.successA10, borderRadius: 10, padding: theme.screen.pad(10), borderWidth: 1, borderColor: theme.colors.successA20 },
  securityText: { color: theme.colors.slate400, fontSize: 11, flex: 1, lineHeight: 16 },

  // Success
  successContent: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: theme.screen.pad(24) },
  successCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: theme.colors.success, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  successTitle: { color: theme.colors.white, fontSize: 28, fontWeight: '900', marginBottom: 8 },
  successSub: { color: 'rgba(255,255,255,0.7)', fontSize: 14 },

  // Footer
  footer: { paddingVertical: 16, alignItems: 'center' },
  footerText: { color: theme.colors.muted, fontSize: 10, textAlign: 'center', lineHeight: 14 },
});
