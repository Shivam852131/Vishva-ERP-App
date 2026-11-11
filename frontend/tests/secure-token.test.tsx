// SEC-016 (Phase 7.3) — auth token in the platform Keychain/Keystore with a
// dual-read migration.
//
// Contract under test (src/api.ts + src/utils/storage/index.ts):
//   1. setAuth stores the token in the Keychain (secure*), never in
//      AsyncStorage; the user record stays in AsyncStorage (non-sensitive);
//   2. a session created BEFORE the upgrade (plaintext under
//      campus_erp_token) still logs in: getToken() reads it once, moves it
//      to the Keychain, and deletes the plaintext copy;
//   3. clearAuth wipes Keychain + AsyncStorage;
//   4. a Keychain failure degrades to the legacy write (login never breaks)
//      and the migration retries on the next read.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { getToken, setAuth, getUser, clearAuth } from '@/src/api';
import { storage } from '@/src/utils/storage';

const TOKEN_KEY = 'campus_erp_token';
const USER_KEY = 'campus_erp_user';
const SECURE_SERVICE = 'vishva-erp-secure:auth_token';

// jest.setup.js provides the in-memory react-native-keychain fake.
const keychain = jest.requireMock('react-native-keychain') as {
  _store: Map<string, string>;
  setGenericPassword: jest.Mock;
  getGenericPassword: jest.Mock;
  resetGenericPassword: jest.Mock;
};

beforeEach(async () => {
  await AsyncStorage.clear();
  keychain._store.clear();
  keychain.setGenericPassword.mockReset().mockImplementation(async (_u: string, password: string, options?: { service?: string }) => {
    keychain._store.set((options && options.service) || 'default', password);
    return true;
  });
  keychain.getGenericPassword.mockReset().mockImplementation(async (options?: { service?: string }) => {
    const value = keychain._store.get((options && options.service) || 'default');
    return value === undefined ? false : { username: 'user', password: value };
  });
  keychain.resetGenericPassword.mockReset().mockImplementation(async (options?: { service?: string }) => {
    keychain._store.delete((options && options.service) || 'default');
    return true;
  });
});

describe('SEC-016: token storage in Keychain/Keystore', () => {
  it('setAuth puts the token in the Keychain, not AsyncStorage', async () => {
    await setAuth('jwt-secret-token', { name: 'Asha', role: 'student' });

    // plaintext must not exist on disk
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();
    // ...it is in the Keychain entry, JSON-encoded per the storage contract
    expect(keychain._store.get(SECURE_SERVICE)).toBe(JSON.stringify('jwt-secret-token'));
    // Phase 10.1 (security hardening): the user record used to stay in
    // AsyncStorage on the grounds that it is "non-sensitive UI data" — but
    // it carries name, email, phone, student id and CGPA, i.e. PII that
    // any file access could read. It now lives in the secure store too
    // (and getUser() reads it from there).
    expect(await AsyncStorage.getItem(USER_KEY)).toBeNull();
    expect(await getUser()).toEqual({ name: 'Asha', role: 'student' });

    expect(await getToken()).toBe('jwt-secret-token');
  });

  it('dual-read: a pre-7.3 plaintext session is served, migrated, and scrubbed', async () => {
    // simulate an install from before the upgrade
    await AsyncStorage.setItem(TOKEN_KEY, 'legacy-jwt-token');

    // read 1: served from the legacy location (login survives the upgrade)
    expect(await getToken()).toBe('legacy-jwt-token');
    // ...but the move already happened: Keychain has it, plaintext is gone
    expect(keychain._store.get(SECURE_SERVICE)).toBe(JSON.stringify('legacy-jwt-token'));
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();

    // read 2: now comes from the Keychain alone
    expect(await getToken()).toBe('legacy-jwt-token');
    expect(await storage.secureGet('auth_token', null)).toBe('legacy-jwt-token');
  });

  it('getToken returns null on a fresh device and after clearAuth', async () => {
    expect(await getToken()).toBeNull();
    expect(await getUser()).toBeNull();

    await setAuth('jwt', { name: 'Ravi' });
    expect(await getToken()).toBe('jwt');

    await clearAuth();
    expect(await getToken()).toBeNull();
    expect(await getUser()).toBeNull();
    expect(keychain._store.size).toBe(0);
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(await AsyncStorage.getItem(USER_KEY)).toBeNull();
  });

  it('keeps the session working WITHOUT writing the token to disk when the Keychain fails', async () => {
    // Keychain persistently unavailable (device policy / keystore locked).
    keychain.setGenericPassword.mockRejectedValue(new Error('keystore unavailable'));

    await setAuth('jwt-despite-failure', { name: 'Meera' });

    // Phase 10.1 (security hardening): the OLD behaviour fell back to
    // writing the session token in PLAINTEXT AsyncStorage — a readable copy
    // of a 7-day bearer credential on disk (adb backup / rooted device).
    // The token is now kept IN MEMORY ONLY: the session still works, but
    // nothing unencrypted is written.
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(keychain._store.size).toBe(0);
    // the read still returns the token (from memory) for this session
    expect(await getToken()).toBe('jwt-despite-failure');
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();

    // Keychain recovers: the next read migrates the token into it, and the
    // plaintext copy (if any) is removed.
    keychain.setGenericPassword.mockImplementation(async (_u: string, password: string, options?: { service?: string }) => {
      keychain._store.set((options && options.service) || 'default', password);
      return true;
    });
    expect(await getToken()).toBe('jwt-despite-failure');
    expect(keychain._store.get(SECURE_SERVICE)).toBe(JSON.stringify('jwt-despite-failure'));
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('secure* never throws on a hostile Keychain (reads fall back, writes report false)', async () => {
    keychain.getGenericPassword.mockRejectedValue(new Error('device policy'));
    keychain.setGenericPassword.mockRejectedValue(new Error('device policy'));
    keychain.resetGenericPassword.mockRejectedValue(new Error('device policy'));

    expect(await storage.secureGet('auth_token', null)).toBeNull();
    expect(await storage.secureSet('auth_token', 'x')).toBe(false);
    expect(await storage.secureRemove('auth_token')).toBe(false);
  });
});
