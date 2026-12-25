import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-native-firebase/messaging', () => () => ({
  getToken: jest.fn(async () => 'fcm-test-token'),
  onMessage: jest.fn(() => () => {}),
}));
jest.mock('react-native-view-shot', () => ({
  captureRef: jest.fn(async () => 'file:///tmp/shot.png'),
}));
jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return { WebView: View };
});
jest.mock('react-native-qrcode-svg', () => {
  const { View } = require('react-native');
  return function QRCode() {
    return View;
  };
});
jest.mock('react-native-fs', () => ({
  default: {},
  DocumentDirectoryPath: '/tmp/docs',
  DownloadDirectoryPath: '/tmp/downloads',
}));
jest.mock('react-native-document-picker', () => ({
  pick: jest.fn(),
  pickSingle: jest.fn(),
  isCancel: () => false,
  types: {},
}));
jest.mock('@react-native-community/geolocation', () => ({
  getCurrentPosition: jest.fn(),
  watchPosition: jest.fn(),
  clearWatch: jest.fn(),
}));
jest.mock('react-native-vision-camera', () => ({
  Camera: () => null,
  useCameraDevice: () => null,
  useCameraPermission: () => ({
    hasPermission: true,
    requestPermission: jest.fn(async () => true),
  }),
}));
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => ({ on: jest.fn(), off: jest.fn(), disconnect: jest.fn() })),
}));
jest.mock('react-native-safe-area-context', () => {
  const R = require('react');
  const { View } = require('react-native');
  const actual = jest.requireActual('react-native-safe-area-context');
  return {
    ...actual,
    initialWindowMetrics: {
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 44, bottom: 24, left: 0, right: 0 },
    },
    SafeAreaView: ({ children, ...props }: any) => R.createElement(View, props, children),
    useSafeAreaInsets: () => ({ top: 44, bottom: 24, left: 0, right: 0 }),
  };
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import { api, setUnauthorizedHandler } from '@/src/api';
import { navigationRef } from '@/src/navigation/navigation-ref';
import { router } from '@/src/navigation/router';
import App from '../App';

jest.setTimeout(120000);

const ROOT = path.join(__dirname, '..');

describe('Navigation stability & Android blue-screen prevention', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    const keychain = jest.requireMock('react-native-keychain') as { _store: Map<string, string> };
    keychain._store.clear();
    jest.clearAllMocks();
  });

  it('Android runtime theme does not expose blue splash_background and Splash applies to MainActivity', () => {
    const stylesXml = fs.readFileSync(
      path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'values', 'styles.xml'),
      'utf8',
    );
    const appThemeBlock = stylesXml.slice(
      stylesXml.indexOf('<style name="AppTheme"'),
      stylesXml.indexOf('</style>', stylesXml.indexOf('<style name="AppTheme"')),
    );
    expect(appThemeBlock).not.toContain('@color/splash_background');
    expect(appThemeBlock).toContain('@color/app_surface');

    const manifestXml = fs.readFileSync(
      path.join(ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
      'utf8',
    );
    expect(manifestXml).toMatch(/<application[\s\S]*?android:theme="@style\/AppTheme"/);
    expect(manifestXml).toMatch(/<activity[\s\S]*?android:name="\.MainActivity"[\s\S]*?android:theme="@style\/AppTheme\.Splash"/);
  });

  it('App.tsx does not wrap RootStack.Navigator in Suspense and supplies initialMetrics + opaque root surface', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
    expect(appSrc).not.toMatch(/<Suspense[\s>]/);
    expect(appSrc).toContain('initialWindowMetrics');
    expect(appSrc).toContain('onReady={flushPendingNavigation}');
    expect(appSrc).toContain('contentStyle: { backgroundColor: theme.colors.surface }');
  });

  it('cold-starts authenticated super_admin into /(super_admin)/dashboard and pushes /push-notifications without unmounting navigator', async () => {
    await AsyncStorage.setItem('vishva_onboarding_done', 'true');
    const savedUser = {
      id: 'sa-1',
      name: 'Platform Admin',
      email: 'superadmin@vishvaerp.com',
      role: 'super_admin',
    };
    await Keychain.setGenericPassword('auth_token', JSON.stringify('valid-jwt'), {
      service: 'vishva-erp-secure:auth_token',
    });
    await Keychain.setGenericPassword('auth_user', JSON.stringify(savedUser), {
      service: 'vishva-erp-secure:auth_user',
    });

    global.fetch = jest.fn(async (url: string) => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify(
          String(url).includes('/auth/me')
            ? savedUser
            : String(url).includes('/colleges')
              ? [{ id: 'col-1', name: 'Vishva Institute', code: 'VIT' }]
              : { colleges: 2, students: 120, faculty: 15, parents: 40, courses: 10, pending_fees: 0 },
        ),
    })) as any;

    const tree = render(<App />);

    await waitFor(
      () => {
        expect(navigationRef.isReady()).toBe(true);
        expect((navigationRef.getCurrentRoute() as { name?: string } | undefined)?.name).toBe('/(super_admin)/dashboard');
      },
      { timeout: 10000 },
    );

    expect(tree.getByTestId('sa-dashboard-title')).toBeTruthy();

    await act(async () => {
      router.push('/push-notifications');
    });

    await waitFor(() => {
      expect((navigationRef.getCurrentRoute() as { name?: string } | undefined)?.name).toBe('/push-notifications');
    });

    tree.unmount();
  });

  it('does not trigger expired-session onUnauthorized handler on bad-password 401 login attempts', async () => {
    const onUnauth = jest.fn();
    setUnauthorizedHandler(onUnauth);
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ detail: 'Invalid credentials' }),
    })) as any;

    await expect(
      api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'bad@vishva.edu', password: 'wrong' }),
      }),
    ).rejects.toThrow('Invalid credentials');
    expect(onUnauth).not.toHaveBeenCalled();

    await expect(api('/dashboard/admin')).rejects.toThrow('Invalid credentials');
    expect(onUnauth).toHaveBeenCalledTimes(1);
    setUnauthorizedHandler(null);
  });
});
