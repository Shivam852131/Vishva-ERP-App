require('@react-native/js-polyfills');

jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// SEC-016 (Phase 7.3): react-native-keychain is a native module — Jest runs
// without autolinking, so provide an in-memory GenericPassword store with the
// exact public surface the app uses. Auth-storage tests exercise the real
// dual-read/migration logic against this fake (`_store` lets a test reset it).
jest.mock('react-native-keychain', () => {
  const store = new Map();
  return {
    ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WhenUnlockedThisDeviceOnly' },
    setGenericPassword: jest.fn(async (_username, password, options) => {
      store.set((options && options.service) || 'default', password);
      return true;
    }),
    getGenericPassword: jest.fn(async options => {
      const value = store.get((options && options.service) || 'default');
      return value === undefined ? false : { username: 'user', password: value };
    }),
    resetGenericPassword: jest.fn(async options => {
      store.delete((options && options.service) || 'default');
      return true;
    }),
    _store: store,
  };
});

require('react-native-gesture-handler/jestSetup');
