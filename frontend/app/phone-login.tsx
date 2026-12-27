import React, { useState, useRef, useEffect, useCallback, useContext } from 'react';
import {
  View, Text, TextInput, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, Keyboard,
  Animated, StatusBar, useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { LinearGradient } from '@/src/components/LinearGradient';
import { AppImage as Image } from '@/src/components/AppImage';
import { router } from '@/src/navigation/router';
import { getDashboardRouteForRole } from '@/src/navigation/roleRoutes';
import {
  Smartphone, Shield, Check, ChevronRight, ArrowLeft,
  RefreshCw, KeyRound, Fingerprint,
  MessageSquare, Clock, AlertCircle,
} from 'lucide-react-native';
import { theme } from '@/src/theme';
import { useAuth } from '@/src/providers/AuthContext';
import { api, setAuth } from '@/src/api';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { AnimatedViLogo } from '@/src/components/AnimatedViLogo';

type Step = 'phone' | 'otp' | 'success';

const COUNTRY_CODE = '+91';
const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

export default function PhoneOTPLogin() {
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const { width: screenWidth } = useWindowDimensions();
  const otpBoxWidth = Math.min(44, Math.max(34, Math.floor((screenWidth - 72 - 30) / 6)));
  const { user, refresh } = useAuth();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resendTimer, setResendTimer] = useState(RESEND_SECONDS);
  const [canResend, setCanResend] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const otpInputRefs = useRef<Array<TextInput | null>>([]);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;
  const otpAnimRefs = useRef(Array(OTP_LENGTH).fill(null).map(() => new Animated.Value(0))).current;
  const successAnim = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const fullPhone = `${COUNTRY_CODE}${phone}`;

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
    return () => {
      pulse.stop();
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardHeight(event.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (step !== 'otp') return;
    if (resendTimer > 0) {
      const t = setTimeout(() => setResendTimer((prev) => prev - 1), 1000);
      return () => clearTimeout(t);
    }
    setCanResend(true);
  }, [step, resendTimer]);

  useEffect(() => {
    if (!user) return;
    const target = getDashboardRouteForRole(user.role);
    if (target === '/login') {
      setError(`Unsupported account role (${user.role || 'unknown'}). Please contact your administrator.`);
      return;
    }
    router.replace(target as any);
  }, [user]);

  const handleSendOTP = useCallback(async () => {
    if (loading) return;
    if (phone.length !== 10) {
      setError('Please enter a valid 10-digit phone number');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone: fullPhone }) });
      setLoading(false);
      setOtp(Array(OTP_LENGTH).fill(''));
      setResendTimer(RESEND_SECONDS);
      setCanResend(false);
      setStep('otp');
      otpAnimRefs.forEach((anim, i) => {
        anim.setValue(0);
        Animated.spring(anim, { toValue: 1, delay: i * 80, tension: 50, friction: 8, useNativeDriver: true }).start();
      });
      setTimeout(() => otpInputRefs.current[0]?.focus(), 150);
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Failed to send OTP. Please try again.');
    }
  }, [loading, phone, fullPhone, otpAnimRefs]);

  const handleVerifyOTP = useCallback(async () => {
    if (loading) return;
    const otpString = otp.join('');
    if (otpString.length !== OTP_LENGTH) {
      setError('Please enter the complete 6-digit OTP');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await api<{ token?: string; user?: any }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: fullPhone, otp: otpString }),
      });
      if (!result?.token || !result?.user) {
        setLoading(false);
        setError('Verification succeeded without a session token. Please try again.');
        return;
      }
      await setAuth(result.token, result.user);
      setLoading(false);
      setStep('success');
      Animated.spring(successAnim, { toValue: 1, tension: 40, friction: 7, useNativeDriver: true }).start();
      redirectTimerRef.current = setTimeout(() => {
        void refresh();
      }, 900);
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Verification failed. Please try again.');
    }
  }, [loading, otp, fullPhone, successAnim, refresh]);

  const handleResend = useCallback(async () => {
    if (!canResend || loading) return;
    setLoading(true);
    setError('');
    try {
      await api('/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone: fullPhone }) });
      setOtp(Array(OTP_LENGTH).fill(''));
      setResendTimer(RESEND_SECONDS);
      setCanResend(false);
      otpInputRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err?.message || 'Failed to resend OTP.');
    } finally {
      setLoading(false);
    }
  }, [canResend, loading, fullPhone]);

  const handleOTPChange = useCallback((rawText: string, index: number) => {
    const digits = rawText.replace(/\D/g, '');
    setError('');

    if (digits.length > 1) {
      // Support SMS autofill / pasting a full or partial OTP code
      setOtp((prev) => {
        const next = [...prev];
        for (let offset = 0; offset < digits.length && index + offset < OTP_LENGTH; offset += 1) {
          next[index + offset] = digits[offset];
        }
        return next;
      });
      const focusIdx = Math.min(OTP_LENGTH - 1, index + digits.length - 1);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    setOtp((prev) => {
      const next = [...prev];
      next[index] = digits;
      return next;
    });

    if (digits && index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  }, []);

  const handleKeyPress = useCallback((e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  }, [otp]);

  const maskedPhone = phone ? `${COUNTRY_CODE} ${phone.slice(0, 2)}****${phone.slice(-2)}` : '';

  if (step === 'success') {
    return (
      <ErrorBoundary>
        <StatusBar barStyle="light-content" backgroundColor={theme.colors.slate950} />
        <View style={[styles.container, { backgroundColor: theme.colors.darkForest }]}>
          <View style={[styles.hero, { flex: 1 }]}>
            <Image source={{ uri: 'https://images.unsplash.com/photo-1562774053-701939374585?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200' }}
              style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={[StyleSheet.absoluteFill, styles.successTint]} />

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
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.slate950} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.darkForest }}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: keyboardHeight + Math.max(insets.bottom, 16) }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Hero */}
          <View style={[styles.hero, { minHeight: 240 + insets.top }]}>
            <Image source={{ uri: 'https://images.unsplash.com/photo-1562774053-701939374585?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200' }}
              style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={[StyleSheet.absoluteFill, styles.heroTint]} />
            <View style={[StyleSheet.absoluteFill, styles.heroBottomFade]} />

            <Pressable
              onPress={() => router.back()}
              style={[styles.backBtn, { top: insets.top + 12 }]}
              accessibilityLabel="Back to sign in"
              accessibilityRole="button"
              hitSlop={8}
            >
              <ArrowLeft size={20} color={theme.colors.white} />
            </Pressable>

            <View style={[styles.heroContent, { paddingTop: insets.top + 36 }]}>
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
                {(['phone', 'otp'] as const).map((s, i) => (
                  <View key={s} style={styles.stepRow}>
                    <View style={[styles.stepDot, (step === 'phone' && i === 0) || step === 'otp' ? styles.stepDotActive : styles.stepDotInactive]}>
                      {step === 'otp' && i === 0 ?
                        <Check size={10} color={theme.colors.white} /> :
                        <Text style={[styles.stepNumber, ((step === 'phone' && i === 0) || step === 'otp') && styles.stepNumberActive]}>{i + 1}</Text>}
                    </View>
                    {i < 1 && <View style={[styles.stepLine, step === 'otp' ? styles.stepLineActive : styles.stepLineInactive]} />}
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
                        autoComplete="tel"
                        textContentType="telephoneNumber"
                        returnKeyType="send"
                        onSubmitEditing={() => void handleSendOTP()}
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

                  <Pressable
                    onPress={() => void handleSendOTP()}
                    disabled={loading || phone.length < 10}
                    style={({ pressed }) => [styles.submitBtn, pressed && styles.submitBtnPressed, phone.length < 10 && styles.submitBtnDisabled]}
                    accessibilityLabel="Send OTP"
                    accessibilityRole="button"
                  >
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
                          ref={(ref) => { otpInputRefs.current[i] = ref; }}
                          value={digit}
                          onChangeText={(t) => handleOTPChange(t, i)}
                          onKeyPress={(e) => handleKeyPress(e, i)}
                          keyboardType="number-pad"
                          autoComplete="sms-otp"
                          textContentType="oneTimeCode"
                          selectTextOnFocus
                          returnKeyType={i === OTP_LENGTH - 1 ? 'done' : 'next'}
                          onSubmitEditing={() => {
                            if (i === OTP_LENGTH - 1) void handleVerifyOTP();
                          }}
                          style={[styles.otpBox, { width: otpBoxWidth, height: Math.round(otpBoxWidth * 1.25) }, digit ? styles.otpBoxFilled : null, error ? styles.otpBoxError : null]}
                          placeholderTextColor={theme.colors.slate600}
                          testID={`otp-input-${i}`}
                        />
                      </Animated.View>
                    ))}
                  </View>

                  <View style={styles.otpHint}>
                    <Clock size={14} color={canResend ? theme.colors.success : theme.colors.muted} />
                    <Text style={[styles.otpHintText, canResend && { color: theme.colors.success }]}>
                      {canResend ? 'Didn’t receive it?' : `Resend in ${resendTimer}s`}
                    </Text>
                    {canResend && (
                      <Pressable onPress={() => void handleResend()} disabled={loading} style={styles.resendBtn} accessibilityLabel="Resend" accessibilityRole="button">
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

                  <Pressable
                    onPress={() => void handleVerifyOTP()}
                    disabled={loading || otp.join('').length !== OTP_LENGTH}
                    style={({ pressed }) => [styles.submitBtn, pressed && styles.submitBtnPressed, otp.join('').length !== OTP_LENGTH && styles.submitBtnDisabled]}
                    accessibilityLabel="Verify OTP"
                    accessibilityRole="button"
                  >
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

                  <Pressable onPress={() => { setStep('phone'); setOtp(Array(OTP_LENGTH).fill('')); setError(''); setResendTimer(RESEND_SECONDS); setCanResend(false); }} style={styles.changePhoneBtn} accessibilityLabel="Change phone number" accessibilityRole="button">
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
  hero: { minHeight: 240, overflow: 'hidden', justifyContent: 'flex-end' },
  heroTint: { backgroundColor: 'rgba(15,23,42,0.62)' },
  heroBottomFade: { top: '55%', backgroundColor: 'rgba(2,6,23,0.45)' },
  successTint: { backgroundColor: 'rgba(6,78,59,0.72)' },
  backBtn: {
    position: 'absolute',
    left: 16,
    zIndex: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15,23,42,0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroContent: { paddingHorizontal: theme.screen.pad(24), paddingBottom: 24, alignItems: 'center' },
  logoContainer: { marginBottom: 16 },
  brandName: { color: theme.colors.white, fontSize: 28, fontWeight: '900', textAlign: 'center', letterSpacing: 1 },
  brandSub: { color: 'rgba(255,255,255,0.75)', fontSize: 13, textAlign: 'center', marginTop: 4 },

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
  stepNumberActive: { color: theme.colors.white },
  stepLine: { width: 52, height: 2, borderRadius: 1 },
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

  otpHint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 16 },
  otpHintText: { color: theme.colors.muted, fontSize: 12 },
  resendBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  resendText: { color: theme.colors.brandSecondary, fontSize: 12, fontWeight: '700' },

  changePhoneBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 12 },
  changePhoneText: { color: theme.colors.brandSecondary, fontSize: 13, fontWeight: '600' },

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
  successSub: { color: 'rgba(255,255,255,0.75)', fontSize: 14 },

  // Footer
  footer: { paddingVertical: 16, alignItems: 'center' },
  footerText: { color: theme.colors.muted, fontSize: 10, textAlign: 'center', lineHeight: 14 },
});
