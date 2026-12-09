import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lock, X } from 'lucide-react-native';
import { theme } from '@/src/theme';

export interface InAppCheckoutParams {
  key: string;
  amount: number;
  currency: string;
  orderId: string;
  name: string;
  description: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  themeColor?: string;
  mode?: string;
}

export interface InAppCheckoutResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

type PendingSession = {
  params: InAppCheckoutParams;
  resolve: (result: InAppCheckoutResult) => void;
  abort: (err: Error) => void;
};

type PresenterFn = (params: InAppCheckoutParams) => Promise<InAppCheckoutResult>;

let activePresenter: PresenterFn | null = null;

const ALLOWED_UPI_SCHEMES = new Set([
  'upi:',
  'tez:',
  'phonepe:',
  'paytmmp:',
  'gpay:',
  'bhim:',
  'credpay:',
]);

function escapeHtmlJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildRazorpayCheckoutHtml(params: InAppCheckoutParams): string {
  const safeOptions = escapeHtmlJson({
    key: params.key,
    amount: params.amount,
    currency: params.currency || 'INR',
    order_id: params.orderId,
    name: params.name || 'Vishva ERP',
    description: params.description || 'Payment',
    prefill: params.prefill || {},
    theme: { color: params.themeColor || '#4F46E5' },
    retry: { enabled: true, max_count: 3 },
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Razorpay Secure Checkout</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    html, body { margin: 0; padding: 0; height: 100%; background: #F8FAFC; color: #0F172A; }
    .center {
      min-height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      text-align: center;
    }
    .spinner {
      width: 40px; height: 40px; border-radius: 50%;
      border: 3px solid #E2E8F0; border-top-color: #4F46E5;
      animation: spin 0.8s linear infinite; margin-bottom: 16px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .title { font-size: 16px; font-weight: 700; margin: 0 0 6px; }
    .sub { font-size: 13px; color: #64748B; margin: 0 0 18px; max-width: 300px; line-height: 1.4; }
    .btn {
      display: none; background: #4F46E5; color: #FFFFFF; border: none; border-radius: 10px;
      padding: 12px 20px; font-size: 14px; font-weight: 700; cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="center">
    <div class="spinner" id="loader"></div>
    <p class="title" id="statusTitle">Connecting to Razorpay...</p>
    <p class="sub" id="statusSub">Please do not press Back while checkout initializes.</p>
    <button class="btn" id="retryBtn" onclick="openCheckout()">Retry Razorpay Checkout</button>
  </div>
  <script>
    var CFG = ${safeOptions};
    var sentFinal = false;

    function postMsg(type, payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, payload: payload || {} }));
      }
    }

    function onScriptError() {
      document.getElementById('loader').style.display = 'none';
      document.getElementById('statusTitle').textContent = 'Unable to load Razorpay';
      document.getElementById('statusSub').textContent = 'Check your internet connection and tap Retry.';
      document.getElementById('retryBtn').style.display = 'inline-block';
      postMsg('script_error', { message: 'Failed to load Razorpay Checkout script.' });
    }

    function openCheckout() {
      if (typeof window.Razorpay !== 'function') {
        onScriptError();
        return;
      }
      try {
        var opts = Object.assign({}, CFG, {
          handler: function (response) {
            if (sentFinal) return;
            sentFinal = true;
            postMsg('success', {
              razorpay_payment_id: response.razorpay_payment_id || '',
              razorpay_order_id: response.razorpay_order_id || CFG.order_id || '',
              razorpay_signature: response.razorpay_signature || '',
            });
          },
          modal: {
            confirm_close: false,
            ondismiss: function () {
              if (sentFinal) return;
              sentFinal = true;
              postMsg('cancelled', {});
            },
          },
        });
        var rzp = new window.Razorpay(opts);
        rzp.on('payment.failed', function (resp) {
          if (sentFinal) return;
          sentFinal = true;
          var err = (resp && resp.error) || {};
          postMsg('failed', {
            description: err.description || err.reason || 'Payment failed at Razorpay.',
            code: err.code || '',
          });
        });
        postMsg('opened', {});
        rzp.open();
      } catch (e) {
        postMsg('failed', { description: (e && e.message) || 'Failed to launch Razorpay checkout.' });
      }
    }
  </script>
  <script src="https://checkout.razorpay.com/v1/checkout.js" onload="openCheckout()" onerror="onScriptError()"></script>
</body>
</html>`;
}

function handleSafeUpiIntentUrl(url: string): boolean {
  try {
    if (url.startsWith('intent://')) {
      const schemeMatch = url.match(/#Intent;[^#]*scheme=([a-z0-9+.-]+);/i);
      const scheme = schemeMatch ? `${schemeMatch[1].toLowerCase()}:` : '';
      if (scheme && ALLOWED_UPI_SCHEMES.has(scheme)) {
        const stripped = `${scheme}//${url.slice('intent://'.length).split('#Intent;')[0]}`;
        Linking.openURL(stripped).catch(() => {});
        return true;
      }
      return false;
    }
    const parsed = new URL(url);
    if (ALLOWED_UPI_SCHEMES.has(parsed.protocol.toLowerCase())) {
      Linking.openURL(url).catch(() => {});
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function presentRazorpayCheckoutModal(params: InAppCheckoutParams): Promise<InAppCheckoutResult> {
  if (!activePresenter) {
    return Promise.reject(
      new Error('In-app Razorpay checkout modal is not mounted yet. Please try again.'),
    );
  }
  return activePresenter(params);
}

export function RazorpayCheckoutHost() {
  const [session, setSession] = useState<PendingSession | null>(null);
  const [loading, setLoading] = useState(true);
  const settledRef = useRef(false);

  useEffect(() => {
    activePresenter = (params: InAppCheckoutParams) => {
      return new Promise<InAppCheckoutResult>((resolve, abort) => {
        settledRef.current = false;
        setLoading(true);
        setSession({ params, resolve, abort });
      });
    };
    return () => {
      activePresenter = null;
    };
  }, []);

  const checkoutHtml = useMemo(() => {
    if (!session) return '';
    return buildRazorpayCheckoutHtml(session.params);
  }, [session]);

  const finishSuccess = (result: InAppCheckoutResult) => {
    if (!session || settledRef.current) return;
    settledRef.current = true;
    const { resolve } = session;
    setSession(null);
    resolve(result);
  };

  const dismissWithError = (message: string) => {
    if (!session || settledRef.current) return;
    settledRef.current = true;
    const { abort } = session;
    setSession(null);
    abort(new Error(message));
  };

  if (!session) return null;

  const { WebView } = require('react-native-webview');
  const modeLabel = session.params.mode
    ? session.params.mode.toUpperCase()
    : session.params.key.startsWith('rzp_live_')
      ? 'LIVE'
      : 'TEST';

  return (
    <Modal
      visible
      animationType="slide"
      transparent={false}
      onRequestClose={() => dismissWithError('Payment cancelled')}
    >
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.lockIcon}>
              <Lock size={15} color={theme.colors.success} />
            </View>
            <View>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {session.params.name || 'Razorpay Checkout'}
              </Text>
              <View style={styles.headerMetaRow}>
                <Text style={styles.headerSub} numberOfLines={1}>
                  Secured by Razorpay
                </Text>
                <View style={styles.modeBadge}>
                  <Text style={styles.modeText}>{modeLabel}</Text>
                </View>
              </View>
            </View>
          </View>

          <Pressable
            onPress={() => dismissWithError('Payment cancelled')}
            style={styles.closeBtn}
            accessibilityLabel="Close Razorpay checkout"
            accessibilityRole="button"
            hitSlop={8}
          >
            <X size={20} color={theme.colors.onSurface} />
          </Pressable>
        </View>

        <View style={styles.webviewWrap}>
          <WebView
            testID="razorpay-checkout-webview"
            source={{ html: checkoutHtml, baseUrl: 'https://checkout.razorpay.com' }}
            originWhitelist={['https://*', 'about:blank']}
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            sharedCookiesEnabled
            mixedContentMode="never"
            allowFileAccess={false}
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            setSupportMultipleWindows={false}
            onLoadEnd={() => setLoading(false)}
            onShouldStartLoadWithRequest={(req: { url?: string }) => {
              const url = String(req?.url || '');
              if (!url || url === 'about:blank') return true;
              if (handleSafeUpiIntentUrl(url)) return false;
              try {
                const parsed = new URL(url);
                return parsed.protocol === 'https:';
              } catch {
                return false;
              }
            }}
            onMessage={(event: { nativeEvent: { data?: string } }) => {
              try {
                const msg = JSON.parse(String(event?.nativeEvent?.data || '{}'));
                if (msg.type === 'opened') {
                  setLoading(false);
                  return;
                }
                if (msg.type === 'success' && msg.payload?.razorpay_payment_id) {
                  finishSuccess({
                    razorpay_payment_id: String(msg.payload.razorpay_payment_id),
                    razorpay_order_id: String(msg.payload.razorpay_order_id || session.params.orderId),
                    razorpay_signature: String(msg.payload.razorpay_signature || ''),
                  });
                  return;
                }
                if (msg.type === 'cancelled') {
                  dismissWithError('Payment cancelled');
                  return;
                }
                if (msg.type === 'failed') {
                  dismissWithError(msg.payload?.description || 'Payment failed');
                  return;
                }
              } catch {
                // ignore malformed bridge message
              }
            }}
          />
          {loading ? (
            <View style={styles.loadingOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color={theme.colors.brandPrimary} />
              <Text style={styles.loadingTxt}>Opening Razorpay Checkout...</Text>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.screen.pad(theme.spacing.md),
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 12 },
  lockIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: theme.colors.emerald50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.onSurface },
  headerMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  headerSub: { fontSize: 11, color: theme.colors.muted },
  modeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: theme.colors.brandTertiary,
  },
  modeText: { fontSize: 10, fontWeight: '800', color: theme.colors.brandPrimary },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webviewWrap: { flex: 1, position: 'relative' },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingTxt: { fontSize: 13, fontWeight: '600', color: theme.colors.muted },
});
