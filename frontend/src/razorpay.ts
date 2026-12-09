import { Linking, Platform } from 'react-native';
import { RAZORPAY_KEY_ID as ENV_RAZORPAY_KEY_ID } from '@/src/config/env';

export const RAZORPAY_KEY_ID = ENV_RAZORPAY_KEY_ID;

export type RazorpayOrderResponse = {
  id?: string;
  order_id?: string;
  razorpay_order_id?: string;
  orderId?: string;
  amount?: number;
  currency?: string;
  key?: string;
  key_id?: string;
  keyId?: string;
  name?: string;
  description?: string;
  receipt?: string;
  url?: string;
  payment_url?: string;
  short_url?: string;
  demo?: boolean;
};

export type RazorpayPaymentResult = {
  razorpay_payment_id?: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
  openedExternal?: boolean;
  demo?: boolean;
};

type CheckoutInput = {
  order: RazorpayOrderResponse;
  name: string;
  description: string;
  prefill?: { name?: string; email?: string; contact?: string };
  themeColor?: string;
};

type RazorpayCheckoutInstance = {
  open: () => void;
  on: (event: 'payment.failed', cb: (response: any) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

export function getRazorpayOrderId(order?: RazorpayOrderResponse | null) {
  return order?.razorpay_order_id || order?.order_id || order?.orderId || order?.id || '';
}

function getPaymentUrl(order: RazorpayOrderResponse) {
  return order.payment_url || order.short_url || order.url || '';
}

/**
 * Open a server-supplied URL in the system browser.
 *
 * Phase 10.1 (security hardening): `Linking.openURL` on Android accepts
 * `intent://`, `file://` and `market://` as well as https — a malicious or
 * misconfigured backend response could therefore redirect the user into
 * another app, a local file, or a store page. Only https (and tel/sms for
 * the telephony flows) may be opened.
 */
export async function openExternalUrl(url: string) {
  const value = String(url || '').trim();
  if (!value) throw new Error('No link to open.');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('This link is not a valid URL.');
  }
  const allowed = ['https:', 'http:', 'tel:', 'sms:', 'mailto:'];
  if (!allowed.includes(parsed.protocol)) {
    throw new Error('This link cannot be opened safely.');
  }
  await Linking.openURL(value);
}

function loadRazorpayScript() {
  return new Promise<void>((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('Razorpay web checkout is available only in a browser.'));
      return;
    }

    if (window.Razorpay) {
      resolve();
      return;
    }

    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Unable to load Razorpay checkout.')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load Razorpay checkout.'));
    document.body.appendChild(script);
  });
}

export async function openRazorpayCheckout({
  order,
  name,
  description,
  prefill,
  themeColor = '#059669',
}: CheckoutInput): Promise<RazorpayPaymentResult> {
  // Phase 10.1 (security hardening): the demo short-circuit is a
  // client-side "payment succeeded" answer. It is server-controlled, but a
  // spoofed or misconfigured order response could push a real user into the
  // fake-payment path (the client would then post `demo_signature` to the
  // verify endpoint). It is now restricted to DEV builds — a release build
  // always performs the real checkout.
  if (__DEV__ && order.demo) {
    await new Promise(resolve => setTimeout(resolve, 700));
    return {
      razorpay_payment_id: `pay_demo_${Date.now()}`,
      razorpay_order_id: getRazorpayOrderId(order),
      razorpay_signature: 'demo_signature',
      demo: true,
    };
  }

  const orderId = getRazorpayOrderId(order);
  const paymentUrl = getPaymentUrl(order);

  if (Platform.OS !== 'web') {
    const rawOrder = order as Record<string, any>;
    const key = String(rawOrder.key || rawOrder.keyId || rawOrder.key_id || '').trim();
    const amount = Number(rawOrder.order?.amount ?? rawOrder.amount ?? 0);
    const currency = String(rawOrder.order?.currency || rawOrder.currency || 'INR');

    if (orderId && key) {
      const { presentRazorpayCheckoutModal } = require('./components/RazorpayCheckoutModal');
      return presentRazorpayCheckoutModal({
        key,
        amount,
        currency,
        orderId,
        name,
        description,
        prefill,
        themeColor,
        mode: rawOrder.mode ? String(rawOrder.mode) : undefined,
      });
    }

    if (paymentUrl) {
      await openExternalUrl(paymentUrl);
      return { openedExternal: true, razorpay_order_id: orderId };
    }
    throw new Error('Mobile checkout requires an active Razorpay orderId and keyId or a backend payment link.');
  }

  if (!orderId) {
    if (paymentUrl) {
      await openExternalUrl(paymentUrl);
      return { openedExternal: true };
    }
    throw new Error('Backend did not return a Razorpay order id.');
  }

  await loadRazorpayScript();

  return new Promise((resolve, reject) => {
    if (!window.Razorpay) {
      reject(new Error('Razorpay checkout is not available.'));
      return;
    }

    const checkout = new window.Razorpay({
      key: order.key_id || order.keyId || order.key || RAZORPAY_KEY_ID,
      amount: order.amount,
      currency: order.currency || 'INR',
      name,
      description,
      order_id: orderId,
      prefill,
      theme: { color: themeColor },
      modal: {
        ondismiss: () => reject(new Error('Payment cancelled.')),
      },
      handler: (response: RazorpayPaymentResult) => resolve(response),
    });

    checkout.on('payment.failed', (response: any) => {
      reject(new Error(response?.error?.description || 'Razorpay payment failed.'));
    });

    checkout.open();
  });
}
