import React, { useState, useRef, useEffect, useCallback, useContext } from 'react';
import {
  View, Text, TextInput, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, Keyboard, Modal,
  ActivityIndicator, Animated, StatusBar,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { LinearGradient } from '@/src/components/LinearGradient';
import { AppImage as Image } from '@/src/components/AppImage';
import { router } from '@/src/navigation/router';
import { getDashboardRouteForRole } from '@/src/navigation/roleRoutes';
import {
  LogIn, UserPlus, Sparkles,
  Mail, Lock, User, ChevronRight, Shield, Eye, EyeOff,
  Smartphone, AlertCircle, X, CheckCircle,
} from 'lucide-react-native';
import { theme } from '@/src/theme';
import Svg, { Path } from 'react-native-svg';
import { api } from '@/src/api';
import { useAuth } from '@/src/providers/AuthContext';
import { GoogleSignInWebView } from '@/src/auth/GoogleSignInWebView';
import type { UserRole } from '@/src/types';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { AnimatedViLogo } from '@/src/components/AnimatedViLogo';
import { LOGIN, REGISTER } from '@/constants/testIds';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN = 8;
const PASSWORD_POLICY_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
const REGISTER_ROLES: ReadonlyArray<{ value: UserRole; label: string }> = [
  { value: 'student', label: 'Student' },
  { value: 'college_admin', label: 'College Admin' },
];

/** Google's 4-color "G" logo, drawn inline so no extra asset is needed. */
function GoogleGIcon({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path
        fill={theme.colors.googleRed}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill={theme.colors.googleBlue}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill={theme.colors.googleYellow}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill={theme.colors.googleGreen}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

export default function Login() {
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const { user, login, register, loginWithToken, loading: authLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [err, setErr] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; password?: string; confirmPassword?: string }>({});
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Forgot password modal state
  const [forgotVisible, setForgotVisible] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const validate = useCallback((): boolean => {
    const errors: typeof fieldErrors = {};
    if (mode === 'register') {
      if (!name.trim()) errors.name = 'Name is required';
      else if (name.trim().length < 2) errors.name = 'Name must be at least 2 characters';
    }
    if (!email.trim()) errors.email = 'Email is required';
    else if (!EMAIL_RE.test(email.trim())) errors.email = 'Enter a valid email address';
    if (!password) {
      errors.password = 'Password is required';
    } else if (mode === 'register') {
      if (password.length < PASSWORD_MIN) {
        errors.password = `Password must be at least ${PASSWORD_MIN} characters`;
      } else if (!PASSWORD_POLICY_RE.test(password)) {
        errors.password = 'Include uppercase, lowercase, a number, and a special character (@$!%*?&)';
      }
    }
    if (mode === 'register') {
      if (!confirmPassword) errors.confirmPassword = 'Please confirm your password';
      else if (confirmPassword !== password) errors.confirmPassword = 'Passwords do not match';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }, [mode, name, email, password, confirmPassword]);

  useEffect(() => {
    if (!authLoading && user) {
      const target = getDashboardRouteForRole(user.role);
      if (target === '/login') {
        setErr(`Unsupported account role (${user.role || 'unknown'}). Please contact your administrator.`);
        return;
      }
      router.replace(target as any);
    }
  }, [user, authLoading]);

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
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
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

  const submit = useCallback(async () => {
    if (loading || googleLoading) return;
    if (!validate()) return;
    setLoading(true);
    setErr('');
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password, role);
      }
    } catch (e: any) {
      setErr(e?.message || 'Something went wrong. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [mode, email, password, name, role, loading, googleLoading, login, register, validate]);

  const openForgotPassword = useCallback(() => {
    setResetEmail(email.trim());
    setResetError('');
    setResetSuccess('');
    setForgotVisible(true);
  }, [email]);

  const handleForgotSubmit = useCallback(async () => {
    const trimmed = resetEmail.trim();
    if (!trimmed) {
      setResetError('Enter your email address');
      return;
    }
    if (!EMAIL_RE.test(trimmed)) {
      setResetError('Enter a valid email address');
      return;
    }
    setResetLoading(true);
    setResetError('');
    setResetSuccess('');
    try {
      const res = await api<{ message?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: trimmed }),
      });
      setResetSuccess(res?.message || 'If an account with that email exists, a password reset link has been sent.');
    } catch (e: any) {
      setResetError(e?.message || 'Could not send password reset request. Please try again.');
    } finally {
      setResetLoading(false);
    }
  }, [resetEmail]);

  const isBusy = loading || googleLoading;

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
          {/* ── Hero Section ── */}
          <View style={[styles.hero, { minHeight: 330 + insets.top }]}>
            <Image
              source={{ uri: 'https://images.unsplash.com/photo-1562774053-701939374585?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200' }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
            <View style={[StyleSheet.absoluteFill, styles.heroTint]} />
            <View style={[StyleSheet.absoluteFill, styles.heroBottomFade]} />

            <View style={[styles.heroContent, { paddingTop: insets.top + theme.spacing.lg }]}>
              <Animated.View
                style={[
                  styles.logoContainer,
                  {
                    opacity: fadeAnim,
                    transform: [{ scale: Animated.multiply(logoScale, pulseAnim) }],
                  },
                ]}
              >
                <AnimatedViLogo size={72} />
              </Animated.View>

              <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                <Text style={styles.brandName} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>Vishva ERP</Text>
                <Text style={styles.brandSub} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>Smart Campus Platform</Text>
              </Animated.View>

              <Animated.Text
                style={[
                  styles.tagline,
                  { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
                ]}
              >
                Smart Campus Management System
              </Animated.Text>

              <Animated.View
                style={[
                  styles.featurePills,
                  { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
                ]}
              >
                {['AI-Powered', 'Real-time', 'Secure'].map((f) => (
                  <View key={f} style={styles.featurePill}>
                    <Sparkles size={10} color={theme.colors.sky500} />
                    <Text style={styles.featurePillText}>{f}</Text>
                  </View>
                ))}
              </Animated.View>
            </View>
          </View>

          {/* ── Login Card ── */}
          <View style={styles.cardSection}>
            <View style={styles.card}>
              {/* Mode Tabs */}
              <View style={styles.tabBar}>
                <Pressable
                  onPress={() => { setMode('login'); setErr(''); setFieldErrors({}); }}
                  style={[styles.tab, mode === 'login' && styles.tabActive]}
                  testID={LOGIN.registerLink}
                  accessibilityLabel="Sign In tab"
                  accessibilityRole="button"
                >
                  <LogIn size={16} color={mode === 'login' ? theme.colors.sky500 : theme.colors.muted} />
                  <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>
                    Sign In
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => { setMode('register'); setErr(''); setFieldErrors({}); }}
                  style={[styles.tab, mode === 'register' && styles.tabActive]}
                  testID={REGISTER.loginLink}
                  accessibilityLabel="Register tab"
                  accessibilityRole="button"
                >
                  <UserPlus size={16} color={mode === 'register' ? theme.colors.sky500 : theme.colors.muted} />
                  <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>
                    Register
                  </Text>
                </Pressable>
              </View>

              {/* Form Fields */}
              <View style={styles.form}>
                {mode === 'register' && (
                  <>
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Full Name</Text>
                      <View style={[styles.inputRow, fieldErrors.name && styles.inputRowError]}>
                        <User size={18} color={fieldErrors.name ? theme.colors.error : theme.colors.muted} style={styles.inputIcon} />
                        <TextInput
                          value={name}
                          onChangeText={(t) => { setName(t); if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined })); }}
                          placeholder="Enter your full name"
                          autoComplete="name"
                          textContentType="name"
                          returnKeyType="next"
                          onSubmitEditing={() => emailRef.current?.focus()}
                          style={styles.input}
                          placeholderTextColor={theme.colors.slate600}
                          testID={REGISTER.nameInput}
                        />
                      </View>
                      {fieldErrors.name ? (
                        <View style={styles.fieldError}>
                          <AlertCircle size={12} color={theme.colors.error} />
                          <Text style={styles.fieldErrorText}>{fieldErrors.name}</Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Role</Text>
                      <View style={styles.roleGrid}>
                        {REGISTER_ROLES.map((item) => (
                          <Pressable
                            key={item.value}
                            onPress={() => setRole(item.value)}
                            style={[styles.roleCard, role === item.value && styles.roleCardActive]}
                            testID={`role-${item.value}`}
                            accessibilityLabel={`Select role ${item.label}`}
                            accessibilityRole="button"
                          >
                            <Text style={[styles.roleText, role === item.value && styles.roleTextActive]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
                              {item.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  </>
                )}

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Email Address</Text>
                  <View style={[styles.inputRow, fieldErrors.email && styles.inputRowError]}>
                    <Mail size={18} color={fieldErrors.email ? theme.colors.error : theme.colors.muted} style={styles.inputIcon} />
                    <TextInput
                      ref={emailRef}
                      value={email}
                      onChangeText={(t) => { setEmail(t); if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined })); }}
                      placeholder="you@campus.edu"
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="email"
                      textContentType="emailAddress"
                      keyboardType="email-address"
                      returnKeyType="next"
                      onSubmitEditing={() => passwordRef.current?.focus()}
                      style={styles.input}
                      placeholderTextColor={theme.colors.slate600}
                      testID={mode === 'login' ? LOGIN.emailInput : REGISTER.emailInput}
                    />
                  </View>
                  {fieldErrors.email ? (
                    <View style={styles.fieldError}>
                      <AlertCircle size={12} color={theme.colors.error} />
                      <Text style={styles.fieldErrorText}>{fieldErrors.email}</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Password</Text>
                  <View style={[styles.inputRow, fieldErrors.password && styles.inputRowError]}>
                    <Lock size={18} color={fieldErrors.password ? theme.colors.error : theme.colors.muted} style={styles.inputIcon} />
                    <TextInput
                      ref={passwordRef}
                      value={password}
                      onChangeText={(t) => { setPassword(t); if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined })); }}
                      placeholder={mode === 'login' ? 'Enter your password' : `Min ${PASSWORD_MIN} chars, upper/lower/number/@$!%*?&`}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={mode === 'login' ? 'password' : 'new-password'}
                      textContentType={mode === 'login' ? 'password' : 'newPassword'}
                      returnKeyType={mode === 'login' ? 'go' : 'next'}
                      onSubmitEditing={() => {
                        if (mode === 'login') {
                          void submit();
                        } else {
                          confirmPasswordRef.current?.focus();
                        }
                      }}
                      style={[styles.input, { flex: 1 }]}
                      placeholderTextColor={theme.colors.slate600}
                      testID={mode === 'login' ? LOGIN.passwordInput : REGISTER.passwordInput}
                    />
                    <Pressable
                      onPress={() => setShowPassword(!showPassword)}
                      style={styles.eyeBtn}
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      accessibilityRole="button"
                      hitSlop={8}
                    >
                      {showPassword ? (
                        <EyeOff size={18} color={theme.colors.muted} />
                      ) : (
                        <Eye size={18} color={theme.colors.muted} />
                      )}
                    </Pressable>
                  </View>
                  {fieldErrors.password ? (
                    <View style={styles.fieldError}>
                      <AlertCircle size={12} color={theme.colors.error} />
                      <Text style={styles.fieldErrorText}>{fieldErrors.password}</Text>
                    </View>
                  ) : null}
                </View>

                {mode === 'register' && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Confirm Password</Text>
                    <View style={[styles.inputRow, fieldErrors.confirmPassword && styles.inputRowError]}>
                      <Lock size={18} color={fieldErrors.confirmPassword ? theme.colors.error : theme.colors.muted} style={styles.inputIcon} />
                      <TextInput
                        ref={confirmPasswordRef}
                        value={confirmPassword}
                        onChangeText={(t) => { setConfirmPassword(t); if (fieldErrors.confirmPassword) setFieldErrors((p) => ({ ...p, confirmPassword: undefined })); }}
                        placeholder="Re-enter your password"
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="go"
                        onSubmitEditing={() => void submit()}
                        style={[styles.input, { flex: 1 }]}
                        placeholderTextColor={theme.colors.slate600}
                        testID={REGISTER.passwordConfirmInput}
                      />
                    </View>
                    {fieldErrors.confirmPassword ? (
                      <View style={styles.fieldError}>
                        <AlertCircle size={12} color={theme.colors.error} />
                        <Text style={styles.fieldErrorText}>{fieldErrors.confirmPassword}</Text>
                      </View>
                    ) : null}
                  </View>
                )}

                {err ? (
                  <View style={styles.errorBox}>
                    <Shield size={14} color={theme.colors.error} />
                    <Text style={styles.errorText} testID="error-text">{err}</Text>
                  </View>
                ) : null}

                {/* Forgot Password (login only) */}
                {mode === 'login' && (
                  <Pressable
                    onPress={openForgotPassword}
                    style={styles.forgotRow}
                    testID={LOGIN.forgotPasswordLink}
                    accessibilityLabel="Forgot password"
                    accessibilityRole="button"
                  >
                    <Text style={styles.forgotText}>Forgot password?</Text>
                  </Pressable>
                )}

                {/* Submit Button */}
                <Pressable
                  onPress={submit}
                  disabled={isBusy}
                  style={({ pressed }) => [
                    styles.submitBtn,
                    pressed && !isBusy && styles.submitBtnPressed,
                    isBusy && styles.submitBtnDisabled,
                  ]}
                  testID={mode === 'login' ? LOGIN.submitButton : REGISTER.submitButton}
                  accessibilityLabel={mode === 'login' ? 'Sign In' : 'Create Account'}
                  accessibilityRole="button"
                >
                  <LinearGradient
                    colors={loading ? [theme.colors.slate600, theme.colors.muted] : [theme.colors.blue600, theme.colors.sky500, theme.colors.cyan500]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.submitGradient}
                  >
                    {loading ? (
                      <ActivityIndicator color={theme.colors.white} size="small" />
                    ) : (
                      <>
                        <Text style={styles.submitText}>
                          {mode === 'login' ? 'Sign In' : 'Create Account'}
                        </Text>
                        <ChevronRight size={20} color={theme.colors.white} />
                      </>
                    )}
                  </LinearGradient>
                </Pressable>

                {/* Phone OTP Sign-in */}
                {mode === 'login' && (
                  <Pressable
                    onPress={() => router.push('/phone-login')}
                    disabled={isBusy}
                    style={({ pressed }) => [styles.phoneBtn, pressed && !isBusy && styles.phoneBtnPressed]}
                    accessibilityLabel="Sign in with Phone Number"
                    accessibilityRole="button"
                  >
                    <Smartphone size={18} color={theme.colors.brand} />
                    <Text style={styles.phoneBtnText}>Sign in with Phone & OTP</Text>
                  </Pressable>
                )}

                {/* Divider */}
                <View style={styles.dividerRow}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>or</Text>
                  <View style={styles.dividerLine} />
                </View>

                {/* Google Sign-In */}
                <GoogleSignInWebView
                  onSuccess={async (erpToken) => {
                    setGoogleLoading(true);
                    setErr('');
                    try {
                      await loginWithToken(erpToken);
                    } catch (e: any) {
                      setErr(e?.message || 'Google sign-in failed. Please try again.');
                    } finally {
                      setGoogleLoading(false);
                    }
                  }}
                  onError={(message) => setErr(message)}
                >
                  <View style={[styles.googleBtn, googleLoading && { opacity: 0.6 }]}>
                    {googleLoading ? (
                      <ActivityIndicator color={theme.colors.slate50} size="small" />
                    ) : (
                      <GoogleGIcon size={18} />
                    )}
                    <Text style={styles.googleBtnText}>
                      {googleLoading ? 'Signing in…' : 'Continue with Google'}
                    </Text>
                  </View>
                </GoogleSignInWebView>
              </View>
            </View>
          </View>

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Powered by Vishva Technologies
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Forgot Password Modal */}
      <Modal
        visible={forgotVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setForgotVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reset Password</Text>
              <Pressable
                onPress={() => setForgotVisible(false)}
                style={styles.modalCloseBtn}
                accessibilityLabel="Close reset password dialog"
                accessibilityRole="button"
                hitSlop={8}
              >
                <X size={18} color={theme.colors.slate400} />
              </Pressable>
            </View>
            <Text style={styles.modalSub}>
              Enter the email linked to your account and we will send a password reset link.
            </Text>

            <View style={styles.inputRow}>
              <Mail size={18} color={theme.colors.muted} style={styles.inputIcon} />
              <TextInput
                value={resetEmail}
                onChangeText={(t) => { setResetEmail(t); setResetError(''); setResetSuccess(''); }}
                placeholder="you@campus.edu"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                returnKeyType="send"
                onSubmitEditing={() => void handleForgotSubmit()}
                style={styles.input}
                placeholderTextColor={theme.colors.slate600}
                testID="forgot-password-email-input"
              />
            </View>

            {resetError ? (
              <View style={styles.errorBox}>
                <AlertCircle size={14} color={theme.colors.error} />
                <Text style={styles.errorText}>{resetError}</Text>
              </View>
            ) : null}

            {resetSuccess ? (
              <View style={styles.successBox}>
                <CheckCircle size={14} color={theme.colors.success} />
                <Text style={styles.successText}>{resetSuccess}</Text>
              </View>
            ) : null}

            <Pressable
              onPress={() => void handleForgotSubmit()}
              disabled={resetLoading}
              style={({ pressed }) => [
                styles.submitBtn,
                pressed && !resetLoading && styles.submitBtnPressed,
                resetLoading && styles.submitBtnDisabled,
              ]}
              testID="forgot-password-submit-button"
              accessibilityLabel="Send password reset link"
              accessibilityRole="button"
            >
              <LinearGradient
                colors={resetLoading ? [theme.colors.slate600, theme.colors.muted] : [theme.colors.blue600, theme.colors.sky500]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.submitGradient}
              >
                {resetLoading ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <Text style={styles.submitText}>Send Reset Link</Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  hero: {
    minHeight: 330,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  heroTint: {
    backgroundColor: 'rgba(15,23,42,0.62)',
  },
  heroBottomFade: {
    top: '55%',
    backgroundColor: 'rgba(2,6,23,0.45)',
  },
  heroContent: {
    padding: theme.screen.pad(theme.spacing.xl),
    paddingBottom: theme.spacing.xxxl,
    alignItems: 'center',
  },
  logoContainer: {
    width: 72,
    height: 72,
    marginBottom: 20,
  },
  brandName: {
    color: theme.colors.white,
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: -1,
    textAlign: 'center',
  },
  brandSub: {
    color: theme.colors.brandSecondary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
    marginTop: -4,
  },
  tagline: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 10,
    textAlign: 'center',
  },
  featurePills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
    paddingHorizontal: theme.screen.pad(16),
  },
  featurePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    backgroundColor: 'rgba(129,140,248,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(129,140,248,0.28)',
  },
  featurePillText: {
    color: theme.colors.brandSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  cardSection: {
    paddingHorizontal: theme.screen.pad(theme.spacing.lg),
    marginTop: -30,
  },
  card: {
    backgroundColor: theme.colors.dark.surfaceSecondary,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    overflow: 'hidden',
    ...theme.shadow.xl,
  },
  tabBar: {
    flexDirection: 'row',
    margin: theme.spacing.md,
    marginBottom: 0,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 16,
    padding: theme.screen.pad(4),
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  tabActive: {
    backgroundColor: 'rgba(14,165,233,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(14,165,233,0.3)',
  },
  tabText: {
    color: theme.colors.muted,
    fontWeight: '700',
    fontSize: 14,
  },
  tabTextActive: {
    color: theme.colors.sky500,
  },
  form: {
    padding: theme.screen.pad(theme.spacing.xl),
    paddingTop: theme.spacing.lg,
    gap: 4,
  },
  fieldGroup: {
    marginBottom: theme.spacing.md,
  },
  fieldLabel: {
    color: theme.colors.slate400,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: theme.screen.pad(14),
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
    color: theme.colors.slate50,
  },
  inputRowError: {
    borderColor: 'rgba(239,68,68,0.5)',
    backgroundColor: 'rgba(239,68,68,0.05)',
  },
  fieldError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    paddingHorizontal: theme.screen.pad(4),
  },
  fieldErrorText: {
    color: theme.colors.red300,
    fontSize: 12,
    fontWeight: '500',
  },
  eyeBtn: {
    padding: theme.screen.pad(4),
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: 4,
  },
  forgotText: {
    color: theme.colors.sky500,
    fontSize: 13,
    fontWeight: '600',
  },
  roleGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  roleCard: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
    alignItems: 'center',
  },
  roleCardActive: {
    backgroundColor: 'rgba(14,165,233,0.15)',
    borderColor: 'rgba(14,165,233,0.4)',
  },
  roleText: {
    fontSize: 12,
    color: theme.colors.muted,
    fontWeight: '700',
  },
  roleTextActive: {
    color: theme.colors.sky500,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    padding: theme.screen.pad(12),
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
  },
  errorText: {
    color: theme.colors.red300,
    fontSize: 13,
    flex: 1,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    padding: theme.screen.pad(12),
    borderRadius: 12,
    backgroundColor: theme.colors.successA15,
    borderWidth: 1,
    borderColor: theme.colors.successA30,
  },
  successText: {
    color: theme.colors.emerald300,
    fontSize: 13,
    flex: 1,
  },
  submitBtn: {
    marginTop: theme.spacing.md,
    borderRadius: 16,
    overflow: 'hidden',
  },
  submitBtnPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  submitBtnDisabled: {
    opacity: 0.65,
  },
  submitGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
  },
  submitText: {
    color: theme.colors.white,
    fontWeight: '800',
    fontSize: 16,
  },
  phoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: theme.colors.brandA30,
    backgroundColor: theme.colors.brandA08,
  },
  phoneBtnPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  phoneBtnText: { color: theme.colors.brandSecondary, fontSize: 14, fontWeight: '700' },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  dividerText: {
    color: theme.colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  googleBtnText: {
    color: theme.colors.slate50,
    fontSize: 14,
    fontWeight: '700',
  },
  footer: {
    paddingVertical: theme.spacing.xl,
    alignItems: 'center',
  },
  footerText: {
    color: theme.colors.onSurfaceTertiary,
    fontSize: 11,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: theme.colors.overlay,
    justifyContent: 'center',
    paddingHorizontal: theme.screen.pad(theme.spacing.xl),
  },
  modalCard: {
    backgroundColor: theme.colors.dark.surfaceSecondary,
    borderRadius: theme.radius.xl,
    padding: theme.screen.pad(theme.spacing.xl),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: {
    color: theme.colors.white,
    fontSize: 20,
    fontWeight: '800',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSub: {
    color: theme.colors.slate400,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: theme.spacing.lg,
  },
});
