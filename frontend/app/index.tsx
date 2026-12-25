import { theme } from '@/src/theme';
import { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Animated } from 'react-native';
import { router } from '@/src/navigation/router';
import { getDashboardRouteForRole } from '@/src/navigation/roleRoutes';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/src/providers/AuthContext';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import { ViLogo } from '@/src/components/ViLogo';

const ONBOARDING_KEY = 'vishva_onboarding_done';

export default function Index() {
  const { user, token, loading } = useAuth();
  const [routeDone, setRouteDone] = useState(false);
  const navigatedRef = useRef(false);
  const fadeAnim = useState(new Animated.Value(0))[0];
  const scaleAnim = useState(new Animated.Value(0.8))[0];

  useEffect(() => {
    // Animate logo on splash
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, tension: 40, friction: 7, useNativeDriver: true }),
    ]).start();
  }, []);

  useEffect(() => {
    if (loading || routeDone || navigatedRef.current) return;

    const navigate = async () => {
      if (navigatedRef.current) return;
      navigatedRef.current = true;
      try {
        const onboardingDone = await AsyncStorage.getItem(ONBOARDING_KEY);

        if (!onboardingDone) {
          // First time → landing page
          router.replace('/landing');
        } else if (token && user) {
          // Authenticated → role dashboard
          router.replace(getDashboardRouteForRole(user.role) as any);
        } else {
          // Not authenticated → login
          router.replace('/login');
        }
      } catch {
        // Fallback to login on any error
        router.replace('/login');
      } finally {
        setRouteDone(true);
      }
    };

    // Short launch pause so navigation container mounts cleanly
    const timer = setTimeout(navigate, 450);
    return () => clearTimeout(timer);
  }, [loading, routeDone, token, user]);

  return (
    <ErrorBoundary>
      <View style={styles.container}>
        <Animated.View
          style={[
            styles.logoWrap,
            { opacity: fadeAnim, transform: [{ scale: scaleAnim }] },
          ]}
        >
          <ViLogo size={100} animate={false} />
        </Animated.View>
        <Animated.Text style={[styles.appName, { opacity: fadeAnim }]}>
          Vishva ERP
        </Animated.Text>
        <ActivityIndicator color={theme.colors.sky500} size="small" style={styles.spinner} />
      </View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.slate950,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoWrap: {
    marginBottom: 20,
  },
  appName: {
    color: theme.colors.white,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  spinner: {
    marginTop: 24,
  },
});
