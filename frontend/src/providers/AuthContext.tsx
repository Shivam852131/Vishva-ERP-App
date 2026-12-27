import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { api, apiWithToken, getToken, setAuth as storeAuth, getUser, clearAuth as clearStoredAuth, setUnauthorizedHandler } from '../api';
import { clearFetchCache } from '../hooks/useFetch';
import type { AuthUser, AuthResp, LoginReq, UserRole } from '../types';
import { disconnectRealtime, reconnectRealtime } from '@/src/realtime/socket';
import { router } from '@/src/navigation/router';
import { navigationRef } from '@/src/navigation/navigation-ref';

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, role: UserRole, phone?: string) => Promise<void>;
  /** Finish a Google Sign-In flow using the ERP session token the backend issued. */
  loginWithToken: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loggingOutRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const t = await getToken();
      if (t) {
        setToken(t);
        const cached = await getUser().catch(() => null);
        if (cached) {
          setUser(cached);
          setLoading(false);
        }
        try {
          const u = await api<AuthUser>('/auth/me', { timeoutMs: 12000 });
          setUser(u);
          await storeAuth(t, u).catch(() => {});
          await reconnectRealtime().catch(() => {});
        } catch (err: any) {
          const status = err?.status;
          // Preserve cached session on transient cold-start timeouts or offline
          // network blips; wipe credentials only on explicit 401/403 or missing profile.
          if (status === 401 || status === 403 || !cached) {
            await clearStoredAuth();
            disconnectRealtime();
            setToken(null);
            setUser(null);
          } else {
            await reconnectRealtime().catch(() => {});
          }
        }
      }
    } catch {
      // Ensure loading is always set to false even if getToken throws
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    // Phase 10.1 (security hardening): the read cache is a module-level
    // singleton keyed by PATH only, and it was never cleared on a session
    // change — so on a shared device the next account could be served the
    // previous account's response for up to a minute (and the previous
    // user's PII stayed resident in the JS heap after logout). The cache is
    // now cleared whenever the session changes.
    clearFetchCache();
    const res = await api<AuthResp>('/auth/login', {
      method: 'POST', body: JSON.stringify({ email, password } satisfies LoginReq),
    });
    await storeAuth(res.token, res.user);
    setToken(res.token);
    setUser(res.user);
    await reconnectRealtime().catch(() => {});
  }, []);

  const register = useCallback(async (name: string, email: string, password: string, role: UserRole, phone?: string) => {
    clearFetchCache();
    const res = await api<AuthResp>('/auth/register', {
      method: 'POST', body: JSON.stringify({ name, email, password, role, phone }),
    });
    await storeAuth(res.token, res.user);
    setToken(res.token);
    setUser(res.user);
    await reconnectRealtime().catch(() => {});
  }, []);

  const loginWithToken = useCallback(async (sessionToken: string) => {
    if (!sessionToken) throw new Error('Google sign-in returned no session.');
    clearFetchCache();
    // Resolve the full user profile with the freshly issued ERP token, then
    // persist everything exactly like a normal login.
    const u = await apiWithToken<AuthUser>('/auth/me', sessionToken);
    await storeAuth(sessionToken, u);
    setToken(sessionToken);
    setUser(u);
    await reconnectRealtime().catch(() => {});
  }, []);

  const logout = useCallback(async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    try {
      clearFetchCache();
      await clearStoredAuth();
      disconnectRealtime();
      setToken(null);
      setUser(null);
    } finally {
      loggingOutRef.current = false;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void (async () => {
        await logout();
        const current = navigationRef.isReady()
          ? (navigationRef.getCurrentRoute() as { name?: string } | undefined)?.name
          : undefined;
        if (current && current !== '/login' && current !== '/phone-login' && current !== '/landing' && current !== '/') {
          router.replace('/login');
        }
      })();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, loginWithToken, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
