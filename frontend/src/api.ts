import AsyncStorage from '@react-native-async-storage/async-storage';
import { BASE_URL } from '@/src/config/env';
import { storage } from '@/src/utils/storage';

export { BASE_URL };
const PAYMENT_PATHS = ['/fees/pay', '/college-payments/create-order', '/college-payments/verify', '/payments/verify', '/subscription/create-order'];

type ApiError = Error & { status?: number };

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

const TOKEN_KEY = 'campus_erp_token';
const USER_KEY = 'campus_erp_user';
// SEC-016 (Phase 7.3): the token lives in the platform Keychain / Android
// Keystore under this key (`vishva-erp-secure:auth_token`). TOKEN_KEY stays
// only as the pre-7.3 legacy location that getToken() migrates away from —
// and as the fallback write target if the Keychain is unavailable, so a
// login never fails because of storage.
const SECURE_TOKEN_KEY = 'auth_token';
// Phase 10.1 (security hardening): the profile is PII, so it is stored in
// the secure store as well (the token already was).
const SECURE_USER_KEY = 'auth_user';

// Phase 10.1 (security hardening): the fallback for an unavailable
// Keychain/Keystore. The token is NEVER written to disk in this state —
// it lives in memory for the lifetime of the process only.
let memoryToken: string | null = null;

export async function getToken(): Promise<string | null> {
  const secure = await storage.secureGet<string | null>(SECURE_TOKEN_KEY, null);
  if (typeof secure === 'string' && secure.length) return secure;

  // The in-memory fallback (secure storage was unavailable when the session
  // started).
  if (memoryToken) {
    const token = memoryToken;
    // The secure store may be available again (the keystore was locked, a
    // device policy changed…): move the token back into it so the session
    // survives an app restart, and stop holding it in memory.
    const resecured = await storage.secureSet(SECURE_TOKEN_KEY, token);
    if (resecured) memoryToken = null;
    return token;
  }

  // Dual-read migration: sessions created before 7.3 sit plaintext in
  // AsyncStorage under TOKEN_KEY. Read the raw value once (it is NOT
  // JSON-encoded there), move it into the Keychain, and delete the
  // plaintext copy — every existing login survives the upgrade and then
  // no plaintext token remains on disk.
  const legacy = await AsyncStorage.getItem(TOKEN_KEY);
  if (legacy === null) return null;
  const moved = await storage.secureSet(SECURE_TOKEN_KEY, legacy);
  if (moved) await AsyncStorage.removeItem(TOKEN_KEY); // keep it if the move failed
  return legacy;
}

export async function setAuth(token: string, user: any) {
  const secured = await storage.secureSet(SECURE_TOKEN_KEY, token);
  // Phase 10.1 (security hardening): the Keychain write can fail (device
  // policy, keystore unavailable). The old behaviour then wrote the session
  // token to PLAINTEXT AsyncStorage — a readable copy of a 7-day bearer
  // credential on disk (adb backup / rooted device / any file access), and
  // the SEC-016 hardening silently degraded.
  //
  // The token is now kept IN MEMORY ONLY for the session when the Keychain
  // is unavailable: the app keeps working, and nothing unencrypted is
  // written. The in-memory copy is dropped when the session ends (the
  // process dies) and is never persisted.
  if (secured) {
    await AsyncStorage.removeItem(TOKEN_KEY);
  } else {
    memoryToken = token;
    console.warn('[auth] Secure storage unavailable — the session token is kept in memory only for this session.');
  }
  // The profile is PII (name, email, phone, student id) — it goes into the
  // secure store as well, and only falls back to AsyncStorage when the
  // Keychain is unavailable (the app still needs the display name).
  const storedUser = await storage.secureSet(SECURE_USER_KEY, JSON.stringify(user));
  if (storedUser) await AsyncStorage.removeItem(USER_KEY);
  else await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
}
export async function getUser(): Promise<any | null> {
  const secure = await storage.secureGet<string | null>(SECURE_USER_KEY, null);
  if (typeof secure === 'string' && secure) {
    try {
      return JSON.parse(secure);
    } catch {
      await storage.secureRemove(SECURE_USER_KEY);
    }
  }
  const raw = await AsyncStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    await AsyncStorage.removeItem(USER_KEY);
    return null;
  }
}
export async function clearAuth() {
  memoryToken = null;
  await storage.secureRemove(SECURE_TOKEN_KEY);
  await storage.secureRemove(SECURE_USER_KEY);
  await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
}

function normalizePath(path: string): string {
  const clean = path.startsWith('/api/') ? path.slice(4) : path;
  return clean.startsWith('/') ? clean : `/${clean}`;
}

// PERF-004 (Phase 5.4) — read-cache invalidation on write paths.
//
// Read responses are cached by useFetch (60s memoryCache, keyed by request
// path). Every write that flows through api() drops the cached reads of the
// same feature (same first path segment, query strings ignored), so a
// screen mounted after a mutation never serves pre-mutation data — the
// read-after-write guarantee. Cache owners register their invalidator here;
// api() stays free of any dependency on the hooks (no import cycle), and a
// test that mocks this module simply has no cache registered.
type CacheInvalidator = (mutatedPath: string) => void;
const cacheInvalidators: CacheInvalidator[] = [];
export function registerCacheInvalidator(fn: CacheInvalidator): void {
  if (!cacheInvalidators.includes(fn)) cacheInvalidators.push(fn);
}
function invalidateReadCaches(mutatedPath: string): void {
  for (const fn of cacheInvalidators) fn(mutatedPath);
}

// Every segment that identifies the data a path reads or writes: the first
// two path segments plus cross-path aliases. The cache module intersects a
// cached key's features with a mutation's features — sharing ANY feature
// drops the entry. Aliases: subjects live in the `courses` collection, so a
// /admin/courses write changes what /academic/subjects returns and an
// /academic/subjects (or /academic/assignments, which mirrors facultyId
// onto a course) write changes what /courses returns. Exported so the cache
// module and its tests share one rule.
export function cacheFeaturesOf(path: string): string[] {
  const pathname = path.split('?')[0];
  const withoutApi = pathname.startsWith('/api/') ? pathname.slice(4) : pathname;
  const segments = withoutApi.replace(/^\/+/, '').split('/').filter(Boolean);
  const features = new Set(segments.slice(0, 2));
  const p = `/${segments.join('/')}`;
  if (/^\/(admin\/)?courses(\/|$)/.test(p)) features.add('academic');
  if (/^\/academic\/(subjects|assignments)(\/|$)/.test(p)) features.add('courses');
  return [...features];
}

async function parseResponse(res: Response) {
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function extractApiErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const raw = record.detail ?? record.message ?? record.error;
    if (raw !== undefined && raw !== null && raw !== '') {
      return typeof raw === 'string' ? raw : JSON.stringify(raw);
    }
    if (Array.isArray(record.errors) && record.errors.length > 0) {
      const messages = record.errors
        .map((item) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object') {
            const obj = item as Record<string, unknown>;
            if (typeof obj.msg === 'string') return obj.msg;
            if (typeof obj.message === 'string') return obj.message;
          }
          return '';
        })
        .filter(Boolean);
      if (messages.length > 0) return messages.join(', ');
    }
  }
  return typeof payload === 'string' && payload ? payload : `HTTP ${status}`;
}

export async function api<T = any>(path: string, opts: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  if (!BASE_URL) {
    throw new Error('Backend URL is not configured. Please check APP_BACKEND_URL and rebuild the app.');
  }
  const normalized = normalizePath(path);
  const { timeoutMs, ...init } = opts;
  // PERF-004: a write drops the cached reads of its feature first (so no
  // in-flight read repopulating stale data survives the whole request) and
  // again after success (catching a read that landed mid-write).
  const method = (init.method || 'GET').toUpperCase();
  const isWrite = method !== 'GET' && method !== 'HEAD';
  if (isWrite) invalidateReadCaches(normalized);

  const token = await getToken();
  const headers: any = { 'X-Client-Dialect': 'android', ...(init.headers as any) };
  // FormData must keep the Content-Type fetch generates — it carries the
  // multipart boundary, so overwriting it with application/json corrupts
  // the body and the server never sees the file.
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body && !headers['Content-Type'] && !isFormData) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  // Imports that route through the LLM (PDF) legitimately take longer than
  // a normal request; callers can pass timeoutMs to lift the ceiling.
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs ?? 30000);

  try {
    const res = await fetch(`${BASE_URL}/api${normalized}`, { ...init, headers, signal: controller.signal });
    clearTimeout(timeoutId);
    const payload = await parseResponse(res);
    if (!res.ok) {
      const httpError: ApiError = new Error(extractApiErrorMessage(payload, res.status));
      httpError.status = res.status;
      throw httpError;
    }
    if (isWrite) invalidateReadCaches(normalized);
    return payload as T;
  } catch (error) {
    clearTimeout(timeoutId);
    // Our own timeout fired — fetch rejects with a bare "Aborted" that means
    // nothing to the user, so translate it into an actionable message.
    if (controller.signal.aborted) {
      const seconds = Math.round((timeoutMs ?? 30000) / 1000);
      const timeoutError: ApiError = new Error(
        `Request timed out after ${seconds}s. Please try again.`,
      );
      timeoutError.name = 'TimeoutError';
      throw timeoutError;
    }
    const status = (error as ApiError)?.status;
    // Wrong-password/OTP 401s on credential attempts must surface on the form
    // instead of firing the expired-session handler and clearing/resetting routes.
    const isAuthAttempt = /^\/auth\/(login|register|phone|otp|send-|verify-|forgot-password|reset-password|google)/.test(normalized);
    if (status === 401 && !isAuthAttempt) {
      onUnauthorized?.();
    }
    throw error;
  }
}

export function apiUrl(path: string): string {
  const normalized = normalizePath(path);
  return BASE_URL ? `${BASE_URL}/api${normalized}` : `/api${normalized}`;
}

/** Same as `api()` but authenticates with an explicit token (Google sign-in flow). */
export async function apiWithToken<T = any>(path: string, token: string, opts: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  if (!BASE_URL) {
    throw new Error('Backend URL is not configured. Please check APP_BACKEND_URL and rebuild the app.');
  }
  const normalized = normalizePath(path);
  const { timeoutMs, ...init } = opts;
  const headers: any = { 'X-Client-Dialect': 'android', ...(init.headers as any) };
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs ?? 30000);
  try {
    const res = await fetch(`${BASE_URL}/api${normalized}`, { ...init, headers, signal: controller.signal });
    clearTimeout(timeoutId);
    const payload = await parseResponse(res);
    if (!res.ok) {
      const httpError: ApiError = new Error(extractApiErrorMessage(payload, res.status));
      httpError.status = res.status;
      throw httpError;
    }
    return payload as T;
  } catch (error) {
    clearTimeout(timeoutId);
    if (controller.signal.aborted) {
      const seconds = Math.round((timeoutMs ?? 30000) / 1000);
      const timeoutError: ApiError = new Error(
        `Request timed out after ${seconds}s. Please try again.`,
      );
      timeoutError.name = 'TimeoutError';
      throw timeoutError;
    }
    throw error;
  }
}
