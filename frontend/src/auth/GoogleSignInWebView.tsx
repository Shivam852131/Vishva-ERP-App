import React, { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Modal, View, StyleSheet, ActivityIndicator, Text, Pressable, Platform } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { BASE_URL } from '@/src/config/env';
import { theme } from '@/src/theme';

/**
 * Google Sign-In for the mobile app.
 *
 * We run Google's real OAuth 2.0 authorization-code flow inside a WebView
 * pointed at our central backend:
 *
 *   1. WebView opens  GET /api/auth/google/start?redirect=vishvaerp://auth
 *   2. Backend builds the Google consent URL (with signed HMAC `state`)
 *      and redirects the WebView to accounts.google.com
 *   3. The user picks an account / approves, Google redirects back to the
 *      backend, which exchanges the code for tokens, verifies the ID token,
 *      upserts the ERP user and issues a normal ERP JWT
 *   4. Backend redirects to vishvaerp://auth?token=<ERP JWT>
 *   5. We intercept that deep link, pull the token out and complete sign-in
 *
 * This keeps every Google secret on the server — nothing sensitive ships in
 * the app bundle — while still being the genuine Google consent screen.
 */

const APP_REDIRECT = 'vishvaerp://auth';
const APP_REDIRECT_URL = new URL(APP_REDIRECT);
const ALLOWED_GOOGLE_HOSTS = [
  'accounts.google.com',
  'oauth2.googleapis.com',
  'www.google.com',
  'accounts.google.co.in',
  'accounts.youtube.com',
  'myaccount.google.com',
  'consent.google.com',
  'ssl.gstatic.com',
  'apis.google.com',
];

// Google rejects default Android WebView user agents (containing "; wv") with
// 403 disallowed_useragent. Present a standard mobile Chrome UA on Android.
const ANDROID_CHROME_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function isExactAppRedirect(url: string): boolean {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== APP_REDIRECT_URL.protocol || parsed.host !== APP_REDIRECT_URL.host) {
    return false;
  }
  // React Native's built-in URL.host returns '' for custom schemes (non-http/s),
  // so verify the raw authority segment explicitly to reject host spoofing such
  // as vishvaerp://auth.evil.example or vishvaerp://auth@evil.example.
  const match = url.match(/^([a-zA-Z][a-zA-Z\d+.-]*):\/\/([^/?#]+)/);
  if (!match) return false;
  return `${match[1].toLowerCase()}:` === APP_REDIRECT_URL.protocol && match[2].toLowerCase() === 'auth';
}

interface GoogleSignInProps {
  onSuccess: (erpToken: string) => void | Promise<void>;
  onError?: (message: string) => void;
  children?: React.ReactNode;
}

export function GoogleSignInWebView({ onSuccess, onError, children }: GoogleSignInProps) {
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const handledRef = useRef(false);

  const startUrl = BASE_URL
    ? `${BASE_URL}/api/auth/google/start?redirect=${encodeURIComponent(APP_REDIRECT)}`
    : '';

  const originWhitelist = useMemo(() => {
    const base = ['https://*', 'vishvaerp://*'];
    if (__DEV__ && BASE_URL.startsWith('http://')) {
      return [...base, `${BASE_URL}*`];
    }
    return base;
  }, []);

  const closeModal = useCallback(() => {
    setVisible(false);
    setBusy(false);
  }, []);

  const handleDeepLink = useCallback(
    (url: string): boolean => {
      // Phase 10.1 (security hardening): match the scheme AND exact host
      // (never a bare string prefix that would accept auth.evil.example).
      if (!isExactAppRedirect(url)) return false;
      if (handledRef.current) return true;
      handledRef.current = true;
      try {
        const qIndex = url.indexOf('?');
        const query = qIndex >= 0 ? url.slice(qIndex + 1).split('#')[0] : '';
        const params = new URLSearchParams(query);
        const token = params.get('token');
        const errMsg = params.get('error');
        setVisible(false);
        setBusy(false);
        if (errMsg) {
          setError(errMsg);
          onError?.(errMsg);
        } else if (token) {
          setError(null);
          onSuccess(token);
        } else {
          const msg = 'Google sign-in did not return a session token.';
          setError(msg);
          onError?.(msg);
        }
      } catch (e: any) {
        setVisible(false);
        setBusy(false);
        const msg = e?.message || 'Could not complete Google sign-in.';
        setError(msg);
        onError?.(msg);
      }
      return true;
    },
    [onError, onSuccess],
  );

  const onShouldStartLoadWithRequest = useCallback(
    (req: ShouldStartLoadRequest) => {
      // Intercept our own deep link the backend redirects to at the end.
      if (isExactAppRedirect(req.url)) {
        handleDeepLink(req.url);
        return false;
      }
      // Phase 10.1 (security hardening): the flow may only visit the ERP
      // backend and Google's own hosts. Any other origin (an attacker page
      // that the flow was steered onto) is refused — the ERP token must
      // never be handed to a page we do not control.
      if (!BASE_URL) return false;
      try {
        const host = new URL(req.url).host.toLowerCase();
        const allowed = [new URL(BASE_URL).host.toLowerCase(), ...ALLOWED_GOOGLE_HOSTS];
        return allowed.includes(host);
      } catch {
        return false;
      }
    },
    [handleDeepLink],
  );

  const onNavigationStateChange = useCallback(
    (navState: { url: string }) => {
      // Fallback for WebViews that don't fire shouldStartLoad for custom schemes.
      if (navState?.url && isExactAppRedirect(navState.url)) handleDeepLink(navState.url);
    },
    [handleDeepLink],
  );

  const openModal = () => {
    if (!startUrl) {
      const msg = 'Backend URL is not configured. Please check APP_BACKEND_URL and rebuild the app.';
      setError(msg);
      onError?.(msg);
      return;
    }
    handledRef.current = false;
    setError(null);
    setVisible(true);
  };

  return (
    <>
      <Pressable
        onPress={openModal}
        testID="google-signin-button"
        accessibilityLabel="Sign in with Google"
        accessibilityRole="button"
      >
        {children}
      </Pressable>

      <Modal visible={visible} animationType="slide" onRequestClose={closeModal}>
        <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.header}>
            <Pressable
              onPress={closeModal}
              style={styles.closeBtn}
              accessibilityLabel="Close Google sign-in"
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={styles.closeTxt}>✕</Text>
            </Pressable>
            <Text style={styles.headerTitle}>Sign in with Google</Text>
            <View style={{ width: 32, alignItems: 'flex-end' }}>
              {busy ? (
                <ActivityIndicator size="small" color={theme.colors.brandPrimary} />
              ) : null}
            </View>
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable
                onPress={() => {
                  handledRef.current = false;
                  setError(null);
                  setReloadKey((k) => k + 1);
                }}
                style={styles.retryBtn}
                accessibilityLabel="Retry Google sign-in"
                accessibilityRole="button"
              >
                <Text style={styles.retryTxt}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <WebView
            key={reloadKey}
            source={{ uri: startUrl }}
            // Phase 10.1 (security hardening): an EXPLICIT allowlist — the
            // library default is `['http://*', 'https://*']`, which would let
            // the flow load a PLAIN-HTTP origin. Only https (plus the app's
            // own redirect scheme) may load in release builds.
            originWhitelist={originWhitelist}
            userAgent={Platform.OS === 'android' ? ANDROID_CHROME_USER_AGENT : undefined}
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            sharedCookiesEnabled
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
            onNavigationStateChange={onNavigationStateChange}
            onLoadStart={() => setBusy(true)}
            onLoadEnd={() => setBusy(false)}
            onError={(event) => {
              setBusy(false);
              setError(event?.nativeEvent?.description || 'Could not load Google sign-in.');
            }}
            onHttpError={(event) => {
              const code = event?.nativeEvent?.statusCode;
              if (code && code >= 400) {
                setBusy(false);
                setError(`Google sign-in server returned HTTP ${code}.`);
              }
            }}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color={theme.colors.brandPrimary} />
                <Text style={styles.loadingTxt}>Contacting Google…</Text>
              </View>
            )}
            style={{ flex: 1 }}
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.slate200,
    backgroundColor: theme.colors.white,
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.surfaceTertiary,
  },
  closeTxt: { fontSize: 14, color: theme.colors.slate600, fontWeight: '700' },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.white,
    gap: 10,
  },
  loadingTxt: { color: theme.colors.slate500, fontSize: 13, fontWeight: '600' },
  errorBanner: {
    backgroundColor: theme.colors.red50,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.red200,
    alignItems: 'center',
    gap: 8,
  },
  errorText: { color: theme.colors.red600, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  retryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.red600,
  },
  retryTxt: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
});
