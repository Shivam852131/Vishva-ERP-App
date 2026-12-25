import React from 'react';
import { Platform } from 'react-native';
import { act, render } from '@testing-library/react-native';

const mockOpenURL = jest.fn(async () => true);

jest.mock('react-native-webview', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    WebView: (props: any) => ReactLib.createElement(RNView, props),
  };
});

jest.mock('lucide-react-native', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  const Icon = () => ReactLib.createElement(RNView, null);
  return new Proxy({}, { get: () => Icon });
});

import { RazorpayCheckoutHost } from '@/src/components/RazorpayCheckoutModal';
import { openRazorpayCheckout } from '@/src/razorpay';

describe('Mobile In-App Razorpay Checkout', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    Platform.OS = 'android';
    jest.clearAllMocks();
    const { Linking } = require('react-native');
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
    jest.spyOn(Linking, 'openURL').mockImplementation(mockOpenURL);
  });

  afterAll(() => {
    Platform.OS = originalOS;
  });

  it('opens in-app Razorpay WebView modal when orderId + keyId are returned (no backend payment_url needed)', async () => {
    const rendered = render(<RazorpayCheckoutHost />);

    let checkoutPromise!: Promise<any>;
    await act(async () => {
      checkoutPromise = openRazorpayCheckout({
        order: {
          orderId: 'order_sub_123',
          amount: 99900,
          currency: 'INR',
          keyId: 'rzp_test_owner_01',
        },
        name: 'Vishva Owner Account',
        description: 'Basic Plan (1 Month)',
        prefill: { name: 'Admin', email: 'admin@college.edu' },
      });
    });

    const webview = rendered.getByTestId('razorpay-checkout-webview');
    expect(webview.props.originWhitelist).not.toContain('*');
    expect(webview.props.allowFileAccess).toBe(false);

    await act(async () => {
      webview.props.onMessage({
        nativeEvent: {
          data: JSON.stringify({
            type: 'success',
            payload: {
              razorpay_payment_id: 'pay_mobile_999',
              razorpay_order_id: 'order_sub_123',
              razorpay_signature: 'a'.repeat(64),
            },
          }),
        },
      });
    });

    await expect(checkoutPromise).resolves.toEqual({
      razorpay_payment_id: 'pay_mobile_999',
      razorpay_order_id: 'order_sub_123',
      razorpay_signature: 'a'.repeat(64),
    });
  });

  it('rejects cleanly when user dismisses checkout', async () => {
    const rendered = render(<RazorpayCheckoutHost />);

    let checkoutPromise!: Promise<any>;
    await act(async () => {
      checkoutPromise = openRazorpayCheckout({
        order: {
          orderId: 'order_sub_cancel',
          amount: 299900,
          currency: 'INR',
          keyId: 'rzp_test_owner_01',
        },
        name: 'Vishva Owner Account',
        description: 'Pro Plan',
      });
    });

    const rejectionCheck = expect(checkoutPromise).rejects.toThrow('Payment cancelled');
    const webview = rendered.getByTestId('razorpay-checkout-webview');
    await act(async () => {
      webview.props.onMessage({
        nativeEvent: {
          data: JSON.stringify({ type: 'cancelled', payload: {} }),
        },
      });
    });

    await rejectionCheck;
  });

  it('still opens external safe https payment_url if order has no keyId', async () => {
    const result = await openRazorpayCheckout({
      order: {
        orderId: 'order_link_only',
        payment_url: 'https://rzp.io/i/sample123',
      },
      name: 'Vishva ERP',
      description: 'Subscription',
    });

    expect(mockOpenURL).toHaveBeenCalledWith('https://rzp.io/i/sample123');
    expect(result).toEqual({
      openedExternal: true,
      razorpay_order_id: 'order_link_only',
    });
  });
});
