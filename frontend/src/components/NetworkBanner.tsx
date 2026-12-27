import React, { useState, useEffect, useRef } from 'react';
import { Text, StyleSheet, Animated, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { WifiOff, Wifi } from 'lucide-react-native';
import { theme } from '@/src/theme';

export function NetworkBanner() {
  const [isOffline, setIsOffline] = useState(false);
  const [showRestored, setShowRestored] = useState(false);
  const wasOfflineRef = useRef(false);
  const slideAnim = useRef(new Animated.Value(-40)).current;
  const restoredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const applyState = (offline: boolean) => {
      if (offline) {
        if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
        wasOfflineRef.current = true;
        setIsOffline(true);
        setShowRestored(false);
      } else if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setIsOffline(false);
        setShowRestored(true);
        if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
        restoredTimerRef.current = setTimeout(() => setShowRestored(false), 3000);
      } else {
        setIsOffline(false);
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.addEventListener) {
      const handleOnline = () => applyState(false);
      const handleOffline = () => applyState(true);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
      };
    }

    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline = state.isConnected === false || state.isInternetReachable === false;
      applyState(offline);
    });
    return () => {
      unsubscribe();
      if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isOffline || showRestored) {
      Animated.timing(slideAnim, { toValue: 0, duration: 300, useNativeDriver: true }).start();
    } else {
      Animated.timing(slideAnim, { toValue: -40, duration: 250, useNativeDriver: true }).start();
    }
  }, [isOffline, showRestored, slideAnim]);

  if (!isOffline && !showRestored) return null;

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        {
          backgroundColor: isOffline ? theme.colors.error : theme.colors.success,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      {isOffline ? (
        <>
          <WifiOff size={14} color={theme.colors.white} />
          <Text style={styles.text}>You are currently offline. Showing cached ERP data.</Text>
        </>
      ) : (
        <>
          <Wifi size={14} color={theme.colors.white} />
          <Text style={styles.text}>Internet connection restored.</Text>
        </>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  text: {
    color: theme.colors.white,
    fontSize: 11,
    fontWeight: '700',
  },
});
