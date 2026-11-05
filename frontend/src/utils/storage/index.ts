// Native storage (Metro picks index.web.ts on web).
// Helpers never throw: reads return `fallback`, writes return `false`.
// Values supported: string | number | boolean | null (JSON-serialized on disk).
// Usage: import { storage } from "@/src/utils/storage"; await storage.getItem(key, fallback);
//
// secure* is backed by the platform Keychain / Android Keystore via
// react-native-keychain (SEC-016, Phase 7.3); plain getItem/setItem stay on
// AsyncStorage for non-sensitive UI prefs.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Keychain from "react-native-keychain";

import { AssertNoExtras, StorageBase, StorageItemValue } from "./storage-base";

// One GenericPassword entry per key, namespaced so entries can never collide
// with another app or another key on the same device.
const KEYCHAIN_SERVICE_PREFIX = "vishva-erp-secure:";

function keychainService(key: string): string {
  return `${KEYCHAIN_SERVICE_PREFIX}${key}`;
}

export class Storage extends StorageBase {
  // General KV — backed by AsyncStorage.
  async getItem<Fallback extends StorageItemValue>(
    key: string,
    fallback: Fallback,
  ): Promise<Fallback | null> {
    try {
      const raw = await AsyncStorage.getItem(key);
      return this.retrieve(raw, fallback);
    } catch (e) {
      this.warn("getItem", key, e);
      return fallback;
    }
  }

  async setItem<Value extends StorageItemValue>(
    key: string,
    value: Value,
  ): Promise<boolean> {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      this.warn("setItem", key, e);
      return false;
    }
  }

  async removeItem(key: string): Promise<boolean> {
    try {
      await AsyncStorage.removeItem(key);
      return true;
    } catch (e) {
      this.warn("removeItem", key, e);
      return false;
    }
  }

  // Sensitive values live in the platform Keychain / Android Keystore
  // (SEC-016, Phase 7.3) — encrypted at rest by the OS, not readable from a
  // backup extraction or a rooted device without the keystore credentials.
  // The value keeps the same JSON contract as setItem, so `retrieve` parses
  // it unchanged. On web, index.web.ts falls back to AsyncStorage (browsers
  // have no Keychain — cookies/IndexedDB are the platform store there).
  async secureGet<Fallback extends StorageItemValue>(
    key: string,
    fallback: Fallback,
  ): Promise<Fallback | null> {
    try {
      const credentials = await Keychain.getGenericPassword({
        service: keychainService(key),
      });
      if (!credentials) return fallback; // no entry
      return this.retrieve(credentials.password, fallback);
    } catch (e) {
      this.warn("secureGet", key, e);
      return fallback;
    }
  }

  async secureSet<Value extends StorageItemValue>(
    key: string,
    value: Value,
  ): Promise<boolean> {
    try {
      // resolves `false | Result` (a Result object on success) rather than
      // throwing — normalise both shapes to a plain boolean.
      const result = await Keychain.setGenericPassword(key, JSON.stringify(value), {
        service: keychainService(key),
        // Device-only: the token must never leave the device in an
        // unencrypted backup archive (the exact leak SEC-016 describes).
        accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      return result !== false;
    } catch (e) {
      this.warn("secureSet", key, e);
      return false;
    }
  }

  async secureRemove(key: string): Promise<boolean> {
    try {
      return await Keychain.resetGenericPassword({ service: keychainService(key) });
    } catch (e) {
      this.warn("secureRemove", key, e);
      return false;
    }
  }
}

export const storage = new Storage();

// Compile-time guard: any new method must be declared in storage-base.ts first.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- intentional compile-time-only assertion
type _NoExtras = AssertNoExtras<Exclude<keyof Storage, keyof StorageBase>>;
