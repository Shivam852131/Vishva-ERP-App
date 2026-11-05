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
    // the user record is non-sensitive UI data and stays in AsyncStorage
    expect(JSON.parse((await AsyncStorage.getItem(USER_KEY)) as string)).toEqual({
      name: 'Asha',
      role: 'student',
    });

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

  it('degrades to the legacy write when the Keychain fails, then migrates once it recovers', async () => {
    // Keychain persistently unavailable (device policy / keystore locked)
    keychain.setGenericPassword.mockRejectedValue(new Error('keystore unavailable'));

    await setAuth('jwt-despite-failure', { name: 'Meera' });
    // login survives: setAuth fell back to the legacy write
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBe('jwt-despite-failure');
    // the read works too, and the failed migration did NOT delete the only copy
    expect(await getToken()).toBe('jwt-despite-failure');
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBe('jwt-despite-failure');
    expect(keychain._store.size).toBe(0);

    // Keychain recovers: the next read performs the migration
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
