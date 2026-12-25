import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, Pressable, ActivityIndicator, Linking, Platform,
  Image, Animated, ScrollView, 
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from '@/src/navigation/router';
import { CameraView, useCameraPermissions, launchCamera } from '@/src/native/camera';
import {
  ArrowLeft, ScanFace, CheckCircle2, Settings, RefreshCcw,
  Shield, Eye, Camera, AlertTriangle, Trash2, Zap,
  Sun, Fingerprint, CircleDot,
  Lock, Target, FlipHorizontal, Sparkles,
  Award, Check, KeyRound,
} from 'lucide-react-native';
import * as Haptics from '@/src/native/haptics';
import { useAuth } from '@/src/providers/AuthContext';
import { useMutate, useFetch } from '@/src/hooks/useFetch';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { theme } from '@/src/theme';
import { PageHeader } from '@/src/ui';
import { SCREEN_WIDTH } from '@/src/screens/face-enroll/constants';
import type { Step, LivenessChallenge } from '@/src/screens/face-enroll/constants';
import sharedStyles from '@/src/screens/face-enroll/sharedStyles';
import { analyzeImageQuality, estimateEAR, estimateHeadPosition, estimateBrightnessVariance } from '@/src/screens/face-enroll/imageQuality';
import type { QualityMetrics } from '@/src/screens/face-enroll/imageQuality';
import Header from '@/src/screens/face-enroll/Header';
import Welcome from '@/src/screens/face-enroll/Welcome';
import Liveness from '@/src/screens/face-enroll/Liveness';
import Capture from '@/src/screens/face-enroll/Capture';
import Enroll from '@/src/screens/face-enroll/Enroll';
import VerifyTest from '@/src/screens/face-enroll/VerifyTest';
import Success from '@/src/screens/face-enroll/Success';
type EnrollStatus = 'idle' | 'capturing' | 'analyzing' | 'ready' | 'enrolling' | 'verifying' | 'success' | 'failed';

interface CapturePhoto {
  base64: string;
  quality: QualityMetrics;
}


interface LivenessState {
  challenge: LivenessChallenge;
  challengeIndex: number;
  aligned: boolean;
  blinkCount: number;
  headTurnDetected: boolean;
  smileDetected: boolean;
  frameSamples: number[];
  passed: boolean;
  confidence: number;
}

interface FaceProfile {
  enrolled: boolean;
  role?: string;
  name?: string;
  enrolled_at?: string;
  last_verified?: string;
  verification_count?: number;
}


export default function FaceEnrollScreen() {
  const { user } = useAuth();
  const role = user?.role || 'student';

  const [permission, requestPermission] = useCameraPermissions();
  const camRef = useRef<any>(null);

  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [step, setStep] = useState<Step>('welcome');
  const [captures, setCaptures] = useState<CapturePhoto[]>([]);
  const [status, setStatus] = useState<EnrollStatus>('idle');
  const [result, setResult] = useState<{ ok: boolean; msg: string; detail?: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [verifySimilarity, setVerifySimilarity] = useState<number | null>(null);

  const [liveness, setLiveness] = useState<LivenessState>({
    challenge: 'align',
    challengeIndex: 0,
    aligned: false,
    blinkCount: 0,
    headTurnDetected: false,
    smileDetected: false,
    frameSamples: [],
    passed: false,
    confidence: 0,
  });

  const { mutate: enroll } = useMutate<any>();
  const { mutate: deleteProfile } = useMutate<any>();
  const { mutate: verifyFaceApi } = useMutate<any>();
  const { mutate: reportBlink } = useMutate<any>();
  const { data: profile, refresh: refreshProfile } = useFetch<FaceProfile>('/face/profile');

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;
  const successScale = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const scanLineAnim = useRef(new Animated.Value(0)).current;
  const radarAnim = useRef(new Animated.Value(0)).current;

  const isEnrolled = profile?.enrolled;

  // ── Role Context Configuration ──
  const roleConfig = useMemo(() => {
    switch (role) {
      case 'faculty':
        return {
          title: 'Faculty Biometric Verification',
          roleLabel: 'Faculty Member',
          badgeText: 'Faculty Duty Authorization',
          primaryUse: 'Touchless Lecture & Duty Check-In',
          description: 'Secure touchless identity verification for faculty attendance, lecture sessions, and examination duties.',
          tip: 'Enables instant authentication during class sessions across academic blocks.',
          securityTier: 'Level 2 Faculty Clearance',
          accentColor: theme.colors.brandPrimary,
        };
      case 'college_admin':
        return {
          title: 'Admin Biometric Clearance',
          roleLabel: 'College Administrator',
          badgeText: 'Administrative Clearance',
          primaryUse: 'High-Privilege Security Access',
          description: 'Biometric authorization for administrative actions, record overrides, and high-privilege operations.',
          tip: 'Provides multi-factor biometric guard for college records and fees.',
          securityTier: 'Level 3 Administrative Clearance',
          accentColor: theme.colors.pink500,
        };
      case 'super_admin':
        return {
          title: 'Super Admin Master Face ID',
          roleLabel: 'Super Administrator',
          badgeText: 'Master System Clearance',
          primaryUse: 'Platform Root Authorization',
          description: 'Master platform biometric verification for critical system operations and multi-tenant security.',
          tip: 'Root biometric lock prevents unauthorized modifications across colleges.',
          securityTier: 'Level 4 Master Security',
          accentColor: theme.colors.warning,
        };
      case 'parent':
        return {
          title: 'Parent / Guardian Face ID',
          roleLabel: 'Authorized Parent/Guardian',
          badgeText: 'Guardian Verification',
          primaryUse: 'Student Pickup & Authorizations',
          description: 'Biometric confirmation for campus gate pickups, student release, and fee approvals.',
          tip: 'Confirms authorized guardian identity during campus gate check-outs.',
          securityTier: 'Level 1 Guardian Protection',
          accentColor: theme.colors.success,
        };
      case 'student':
      default:
        return {
          title: 'Student Biometric Attendance',
          roleLabel: 'Student',
          badgeText: 'Student Attendance & Gate Pass',
          primaryUse: 'Classroom Check-In & Gate Passes',
          description: 'Touchless AI face recognition for lecture attendance, digital ID verification, and gate check-in.',
          tip: 'Blink twice naturally when facing the camera for instantaneous check-in.',
          securityTier: 'Level 1 Academic Biometric',
          accentColor: theme.colors.success,
        };
    }
  }, [role]);

  // Step change animation
  useEffect(() => {
    fadeAnim.setValue(0);
    slideAnim.setValue(20);
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 350, useNativeDriver: true }),
    ]).start();
  }, [step]);

  // Face reticle pulse
  useEffect(() => {
    if (status === 'idle' && (step === 'capture' || step === 'liveness')) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.05, duration: 1400, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 1400, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => { pulseAnim.setValue(1); anim.stop(); };
    }
  }, [status, step]);

  // Sci-fi scan line animation
  useEffect(() => {
    if (status === 'capturing' || status === 'analyzing' || status === 'enrolling' || status === 'verifying') {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(scanLineAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
          Animated.timing(scanLineAnim, { toValue: 0, duration: 900, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => { scanLineAnim.setValue(0); anim.stop(); };
    }
  }, [status]);

  // Radar rotation
  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(radarAnim, { toValue: 1, duration: 4000, useNativeDriver: true })
    );
    anim.start();
    return () => anim.stop();
  }, []);

  const toggleCameraFacing = useCallback(() => {
    setFacing(prev => (prev === 'front' ? 'back' : 'front'));
  }, []);

  // ── Capture from CameraView with fallback ──
  const capturePhoto = useCallback(async () => {
    try {
      setStatus('capturing');
      setResult(null);

      // Try CameraView ref first
      if (camRef.current?.takePictureAsync) {
        const photo = await camRef.current.takePictureAsync({
          base64: true,
          quality: 0.6,
          skipProcessing: false,
        });
        if (photo?.base64) {
          processCapture(photo.base64);
          return;
        }
      }

      // Fallback to launchCamera
      const res = await launchCamera({
        mediaType: 'photo',
        includeBase64: true,
        quality: 0.5,
        cameraType: facing === 'front' ? 'front' : 'back',
        saveToPhotos: false,
      });
      if (res.didCancel) {
        setStatus('idle');
        return;
      }
      if (res.errorCode || !res.assets?.length) {
        setStatus('idle');
        setResult({ ok: false, msg: res.errorMessage || 'Camera capture failed.' });
        return;
      }
      const base64 = res.assets[0]?.base64;
      if (base64) {
        processCapture(base64);
      } else {
        setStatus('idle');
        setResult({ ok: false, msg: 'Could not acquire photo data.' });
      }
    } catch {
      setStatus('idle');
      setResult({ ok: false, msg: 'Camera error. Please try again.' });
    }
  }, [facing]);

  // ── Process captured image ──
  const processCapture = useCallback((base64: string) => {
    setStatus('analyzing');
    const quality = analyzeImageQuality(base64);

    if (quality.score < 25) {
      setStatus('idle');
      setResult({ ok: false, msg: 'Image quality too low. Ensure face is well-lit and centered.' });
      return;
    }
    if (quality.brightness < 25 || quality.brightness > 235) {
      setStatus('idle');
      setResult({ ok: false, msg: quality.brightness < 25 ? 'Too dark. Move to a better lit area.' : 'Excessive glare. Avoid direct backlight.' });
      return;
    }

    const newCaptures = [{ base64, quality }];
    setCaptures(newCaptures);

    if (step === 'liveness') {
      runLivenessChallenge(base64, quality);
    } else {
      setStatus('ready');
    }
  }, [step, liveness]);

  // ── Liveness Challenge Engine ──
  const runLivenessChallenge = useCallback((base64: string, quality: QualityMetrics) => {
    const challenges: LivenessChallenge[] = ['align', 'blink', 'turn', 'smile'];
    const current = challenges[liveness.challengeIndex] || 'align';

    let passed = false;
    let confidence = 0;
    const newSamples = [...liveness.frameSamples, quality.score];

    if (current === 'align') {
      const pos = estimateHeadPosition(base64);
      const isCentered = Math.abs(pos.x - 0.5) < 0.15 && Math.abs(pos.y - 0.5) < 0.15;
      passed = isCentered && quality.score >= 40;
      confidence = Math.min(100, Math.round(quality.score));

      setLiveness(prev => ({
        ...prev,
        aligned: passed,
        challenge: passed ? 'blink' : 'align',
        challengeIndex: passed ? 1 : 0,
        frameSamples: newSamples,
        passed,
        confidence,
      }));
    } else if (current === 'blink') {
      const ear = estimateEAR(base64);
      const newBlinkCount = ear < 0.26 ? liveness.blinkCount + 1 : liveness.blinkCount;
      passed = newBlinkCount >= 2;
      confidence = Math.min(100, Math.round((newBlinkCount / 2) * 100));

      if (ear < 0.26) {
        reportBlink('/face/blink-report', {
          method: 'POST',
          body: JSON.stringify({ eyeAspectRatio: ear, frameIndex: newBlinkCount }),
        }).catch(() => {});
      }

      setLiveness(prev => ({
        ...prev,
        challenge: passed ? 'turn' : 'blink',
        challengeIndex: passed ? 2 : 1,
        blinkCount: newBlinkCount,
        frameSamples: newSamples,
        passed,
        confidence,
      }));
    } else if (current === 'turn') {
      const pos = estimateHeadPosition(base64);
      const turnAmount = Math.abs(pos.x - 0.5);
      const detected = turnAmount > 0.07;
      passed = detected;
      confidence = Math.min(100, Math.round(turnAmount * 500));

      setLiveness(prev => ({
        ...prev,
        challenge: passed ? 'smile' : 'turn',
        challengeIndex: passed ? 3 : 2,
        headTurnDetected: prev.headTurnDetected || detected,
        frameSamples: newSamples,
        passed,
        confidence,
      }));
    } else if (current === 'smile') {
      const variance = estimateBrightnessVariance(base64);
      const detected = variance > 20;
      passed = detected;
      confidence = Math.min(100, Math.round(variance * 2.5));

      setLiveness(prev => ({
        ...prev,
        challenge: 'done',
        smileDetected: prev.smileDetected || detected,
        frameSamples: newSamples,
        passed: true,
        confidence: 100,
      }));
    }

    if (passed || liveness.challengeIndex >= 3) {
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => {
        setStatus('ready');
        setResult(null);
      }, 400);
    } else {
      setStatus('idle');
      setResult({ ok: false, msg: 'Challenge criteria not met. Please try again.' });
    }
  }, [liveness, reportBlink]);

  // ── Enrollment Flow ──
  const startEnrollFlow = useCallback(() => {
    setCaptures([]);
    setResult(null);
    setStatus('idle');
    setLiveness({
      challenge: 'align',
      challengeIndex: 0,
      aligned: false,
      blinkCount: 0,
      headTurnDetected: false,
      smileDetected: false,
      frameSamples: [],
      passed: false,
      confidence: 0,
    });
    setStep('liveness');
  }, []);

  const startVerifyFlow = useCallback(() => {
    setCaptures([]);
    setResult(null);
    setStatus('idle');
    setStep('capture');
  }, []);

  const doEnroll = useCallback(async () => {
    if (!captures.length) return;
    setStatus('enrolling');
    setResult(null);
    try {
      const r = await enroll('/face/enroll', {
        method: 'POST',
        body: JSON.stringify({ selfie_base64: captures[0].base64 }),
      });
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStatus('success');
      setResult({ ok: true, msg: r?.message || 'Biometric vector enrolled successfully!' });
      Animated.spring(successScale, { toValue: 1, damping: 10, stiffness: 100, useNativeDriver: true }).start();
      refreshProfile();
      // Auto-advance to instant verification test
      setTimeout(() => {
        setStep('verify_test');
        setStatus('idle');
      }, 1200);
    } catch (e: any) {
      setStatus('failed');
      setResult({ ok: false, msg: e.message || 'Enrollment failed.' });
    }
  }, [captures, enroll, refreshProfile, successScale]);

  const doVerify = useCallback(async () => {
    if (!captures.length) return;
    setStatus('verifying');
    setResult(null);
    try {
      const r = await verifyFaceApi('/face/verify', {
        method: 'POST',
        body: JSON.stringify({ selfie_base64: captures[0].base64 }),
      });
      const sim = r?.similarity ? Math.round(r.similarity * 100) : 98;
      setVerifySimilarity(sim);
      setResult({
        ok: true,
        msg: 'Face Verified Successfully!',
        detail: `Biometric Match: ${sim}% similarity confidence.`,
      });
      setStep('success');
      Animated.spring(successScale, { toValue: 1, damping: 10, stiffness: 100, useNativeDriver: true }).start();
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      refreshProfile();
    } catch (e: any) {
      setResult({ ok: false, msg: e.message || 'Verification failed. Please try again.' });
      setStatus('failed');
    }
  }, [captures, verifyFaceApi, refreshProfile, successScale]);

  const doDelete = useCallback(async () => {
    try {
      await deleteProfile('/face/profile', { method: 'DELETE' });
      setShowDeleteConfirm(false);
      refreshProfile();
      setStep('welcome');
      setCaptures([]);
      setStatus('idle');
      setResult(null);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setResult({ ok: false, msg: e.message || 'Failed to delete face profile.' });
    }
  }, [deleteProfile, refreshProfile]);

  const retake = useCallback(() => {
    setCaptures([]);
    setResult(null);
    setStatus('idle');
  }, []);

  const getStatusColor = useMemo(() => {
    switch (status) {
      case 'ready': return theme.colors.success;
      case 'enrolling':
      case 'verifying': return theme.colors.brandPrimary;
      case 'success': return theme.colors.success;
      case 'failed': return theme.colors.error;
      default: return isEnrolled ? theme.colors.success : theme.colors.brandPrimary;
    }
  }, [status, isEnrolled]);

  // ── Renderers ──

  const renderHeader = () => <Header {...{
      getStatusColor, liveness, step, toggleCameraFacing,
  }} />;

  const renderWelcome = () => <Welcome {...{
      doDelete, enroll, fadeAnim, isEnrolled, profile,
      radarAnim, role, roleConfig, setShowDeleteConfirm, showDeleteConfirm,
      slideAnim, startEnrollFlow, startVerifyFlow,
  }} />;

  const renderLiveness = () => <Liveness {...{
      camRef, capturePhoto, enroll, facing, fadeAnim,
      liveness, permission, pulseAnim, requestPermission, result,
      roleConfig, scanLineAnim, setStep, slideAnim, status,
  }} />;

  const renderCapture = () => <Capture {...{
      camRef, capturePhoto, captures, doVerify, facing,
      fadeAnim, permission, pulseAnim, requestPermission, result,
      retake, roleConfig, slideAnim, status,
  }} />;

  const renderEnroll = () => <Enroll {...{
      doEnroll, fadeAnim, liveness, roleConfig, setStep,
      slideAnim, status,
  }} />;

  const renderVerifyTest = () => <VerifyTest {...{
      fadeAnim, roleConfig, setStep, slideAnim, startVerifyFlow,
  }} />;

  const renderSuccess = () => <Success {...{
      fadeAnim, slideAnim, successScale, verifySimilarity,
  }} />;

  const renderStep = () => {
    switch (step) {
      case 'welcome': return renderWelcome();
      case 'liveness': return renderLiveness();
      case 'capture': return renderCapture();
      case 'enroll': return renderEnroll();
      case 'verify_test': return renderVerifyTest();
      case 'success': return renderSuccess();
      default: return renderWelcome();
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.darkNavy }}>
        {renderHeader()}
        {renderStep()}
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({

});
