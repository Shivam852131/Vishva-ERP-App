import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { api, apiWithToken, setUnauthorizedHandler } from '@/src/api';
import { DEFAULT_BACKEND_URL, resolveBackendUrl, BASE_URL } from '@/src/config/env';
import { LOGIN, REGISTER } from '@/constants/testIds';

jest.setTimeout(60000);

const mockLogin = jest.fn();
const mockRegister = jest.fn();
const mockLoginWithToken = jest.fn();
const mockRefresh = jest.fn();
let mockAuthUser: any = null;

jest.mock('@/src/providers/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    token: null,
    loading: false,
    login: mockLogin,
    register: mockRegister,
    loginWithToken: mockLoginWithToken,
    logout: jest.fn(),
    refresh: mockRefresh,
  }),
  AuthProvider: ({ children }: any) => children,
}));

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock('@/src/navigation/router', () => ({
  router: {
    push: (...args: any[]) => mockPush(...args),
    replace: (...args: any[]) => mockReplace(...args),
    back: (...args: any[]) => mockBack(...args),
  },
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useLocalSearchParams: () => ({}),
}));

let lastWebViewProps: any = null;
jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return {
    WebView: (props: any) => {
      lastWebViewProps = props;
      return <View testID="mock-webview" />;
    },
  };
});

const INSETS = { top: 24, bottom: 16, left: 0, right: 0 };

function withInsets(node: React.ReactElement) {
  return (
    <SafeAreaInsetsContext.Provider value={INSETS}>
      {node}
    </SafeAreaInsetsContext.Provider>
  );
}

describe('env.ts backend URL default', () => {
  it('defaults to https://vishvaerp.onrender.com when APP_BACKEND_URL is missing or blank', () => {
    expect(resolveBackendUrl(undefined)).toBe(DEFAULT_BACKEND_URL);
    expect(resolveBackendUrl('')).toBe(DEFAULT_BACKEND_URL);
    expect(resolveBackendUrl('   ')).toBe(DEFAULT_BACKEND_URL);
    expect(BASE_URL).toBe('https://vishvaerp.onrender.com');
  });

  it('trims whitespace and trailing slashes when APP_BACKEND_URL is set', () => {
    expect(resolveBackendUrl('  https://staging.example.com/// ')).toBe('https://staging.example.com');
    expect(resolveBackendUrl('http://10.0.2.2:5000/')).toBe('http://10.0.2.2:5000');
  });
});

describe('api.ts auth hardening and error parsing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('extracts express-validator errors[] arrays instead of returning raw HTTP 400', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 400,
      text: async () =>
        JSON.stringify({
          success: false,
          errors: [{ msg: 'Password must be 8 or more characters' }],
        }),
    })) as any;

    await expect(
      api('/auth/register', { method: 'POST', body: JSON.stringify({}) }),
    ).rejects.toThrow('Password must be 8 or more characters');
  });

  it('does not trigger onUnauthorized for 401 on OTP/forgot-password auth routes', async () => {
    const onUnauth = jest.fn();
    setUnauthorizedHandler(onUnauth);
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: 'Invalid OTP' }),
    })) as any;

    for (const path of ['/auth/send-otp', '/auth/verify-otp', '/auth/verify-phone-otp', '/auth/forgot-password']) {
      await expect(api(path, { method: 'POST', body: JSON.stringify({}) })).rejects.toThrow('Invalid OTP');
    }
    expect(onUnauth).not.toHaveBeenCalled();
    setUnauthorizedHandler(null);
  });

  it('apiWithToken sends X-Client-Dialect: android and Bearer header', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 'u1', role: 'student' }),
    })) as any;

    const data = await apiWithToken('/auth/me', 'tok-123');
    expect(data).toEqual({ id: 'u1', role: 'student' });
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/me$/),
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Client-Dialect': 'android',
          Authorization: 'Bearer tok-123',
        }),
      }),
    );
  });
});

describe('login.tsx validation, registration roles, and forgot password', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthUser = null;
    mockLogin.mockResolvedValue(undefined);
    mockRegister.mockResolvedValue(undefined);
  });

  it('allows existing accounts to sign in with passwords shorter than 8 characters', async () => {
    const Login = require('@/app/login').default;
    const tree = render(withInsets(<Login />));

    fireEvent.changeText(tree.getByTestId(LOGIN.emailInput), 'user@campus.edu');
    fireEvent.changeText(tree.getByTestId(LOGIN.passwordInput), '123456');
    fireEvent.press(tree.getByTestId(LOGIN.submitButton));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('user@campus.edu', '123456');
    });
    tree.unmount();
  });

  it('register mode only shows backend-supported roles and enforces password policy', async () => {
    const Login = require('@/app/login').default;
    const tree = render(withInsets(<Login />));

    fireEvent.press(tree.getByTestId(REGISTER.loginLink));
    expect(tree.queryByTestId('role-faculty')).toBeNull();
    expect(tree.queryByTestId('role-parent')).toBeNull();
    expect(tree.getByTestId('role-student')).toBeTruthy();
    expect(tree.getByTestId('role-college_admin')).toBeTruthy();

    fireEvent.changeText(tree.getByTestId(REGISTER.nameInput), 'Asha Verma');
    fireEvent.changeText(tree.getByTestId(REGISTER.emailInput), 'asha@campus.edu');
    fireEvent.changeText(tree.getByTestId(REGISTER.passwordInput), 'simplepass');
    fireEvent.changeText(tree.getByTestId(REGISTER.passwordConfirmInput), 'simplepass');
    fireEvent.press(tree.getByTestId(REGISTER.submitButton));

    expect(await tree.findByText(/uppercase, lowercase, a number, and a special character/i)).toBeTruthy();
    expect(mockRegister).not.toHaveBeenCalled();

    fireEvent.changeText(tree.getByTestId(REGISTER.passwordInput), 'Strong@123');
    fireEvent.changeText(tree.getByTestId(REGISTER.passwordConfirmInput), 'Strong@123');
    fireEvent.press(tree.getByTestId('role-college_admin'));
    fireEvent.press(tree.getByTestId(REGISTER.submitButton));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith('Asha Verma', 'asha@campus.edu', 'Strong@123', 'college_admin');
    });
    tree.unmount();
  });

  it('opens forgot password modal and submits to /auth/forgot-password', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ message: 'Reset link sent.' }),
    })) as any;

    const Login = require('@/app/login').default;
    const tree = render(withInsets(<Login />));

    fireEvent.changeText(tree.getByTestId(LOGIN.emailInput), 'forget@campus.edu');
    fireEvent.press(tree.getByTestId(LOGIN.forgotPasswordLink));
    expect(tree.getByTestId('forgot-password-email-input').props.value).toBe('forget@campus.edu');

    fireEvent.press(tree.getByTestId('forgot-password-submit-button'));
    expect(await tree.findByText('Reset link sent.')).toBeTruthy();
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/forgot-password$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'forget@campus.edu' }),
      }),
    );
    tree.unmount();
  });

  it('shows an error when signed-in user has an unsupported role', async () => {
    mockAuthUser = { id: 'u9', name: 'Unknown', email: 'u@x.com', role: 'mystery_role' };
    const Login = require('@/app/login').default;
    const tree = render(withInsets(<Login />));

    expect(await tree.findByText(/Unsupported account role \(mystery_role\)/i)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    tree.unmount();
  });
});

describe('phone-login.tsx E.164 formatting and OTP paste', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthUser = null;
  });

  it('sends +91-prefixed E.164 phone numbers and supports pasting 6-digit OTP', async () => {
    const fetchMock = jest.fn(async (url: string) => {
      if (String(url).includes('/auth/send-otp')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ success: true }) };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ token: 'otp-jwt', user: { id: 'u1', role: 'student' } }),
      };
    });
    global.fetch = fetchMock as any;

    const PhoneLogin = require('@/app/phone-login').default;
    const tree = render(withInsets(<PhoneLogin />));

    fireEvent.changeText(tree.getByPlaceholderText('Enter 10-digit number'), '9876543210');
    fireEvent.press(tree.getByLabelText('Send OTP'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/auth\/send-otp$/),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ phone: '+919876543210' }),
        }),
      );
    });

    const box0 = await tree.findByTestId('otp-input-0');
    fireEvent.changeText(box0, '654321');
    expect(tree.getByTestId('otp-input-0').props.value).toBe('6');
    expect(tree.getByTestId('otp-input-5').props.value).toBe('1');

    fireEvent.press(tree.getByLabelText('Verify OTP'));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/auth\/verify-otp$/),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ phone: '+919876543210', otp: '654321' }),
        }),
      );
    });
    expect(await tree.findByText('Verified!')).toBeTruthy();
    tree.unmount();
  });
});

describe('GoogleSignInWebView.tsx Android UA and exact deep-link authority check', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    lastWebViewProps = null;
  });

  afterEach(() => {
    (Platform as any).OS = originalOS;
  });

  it('rejects spoofed redirect authorities and accepts only exact vishvaerp://auth', () => {
    (Platform as any).OS = 'android';
    const { GoogleSignInWebView } = require('@/src/auth/GoogleSignInWebView');
    const { Text } = require('react-native');

    const onSuccess = jest.fn();
    const tree = render(
      withInsets(
        <GoogleSignInWebView onSuccess={onSuccess}>
          <Text>Google</Text>
        </GoogleSignInWebView>,
      ),
    );

    fireEvent.press(tree.getByTestId('google-signin-button'));
    expect(lastWebViewProps).toBeTruthy();
    expect(lastWebViewProps.userAgent).toBeTruthy();
    expect(lastWebViewProps.userAgent).not.toContain('; wv');
    expect(lastWebViewProps.originWhitelist).not.toContain('*');

    act(() => {
      expect(lastWebViewProps.onShouldStartLoadWithRequest({ url: 'vishvaerp://auth.evil.example/?token=bad' })).toBe(false);
      expect(lastWebViewProps.onShouldStartLoadWithRequest({ url: 'vishvaerp://auth@evil.example/?token=bad' })).toBe(false);
      expect(lastWebViewProps.onShouldStartLoadWithRequest({ url: 'https://evil.example/steal' })).toBe(false);
      expect(lastWebViewProps.onShouldStartLoadWithRequest({ url: 'https://accounts.google.com/o/oauth2/v2/auth' })).toBe(true);
    });
    expect(onSuccess).not.toHaveBeenCalled();

    act(() => {
      expect(lastWebViewProps.onShouldStartLoadWithRequest({ url: 'vishvaerp://auth?token=good-jwt&ok=1' })).toBe(false);
    });
    expect(onSuccess).toHaveBeenCalledWith('good-jwt');
    tree.unmount();
  });
});
