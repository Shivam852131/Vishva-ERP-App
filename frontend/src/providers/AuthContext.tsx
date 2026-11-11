import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { api, apiWithToken, getToken, setAuth as storeAuth, getUser, clearAuth as clearStoredAuth, setUnauthorizedHandler } from '../api';
import { clearFetchCache } from '../hooks/useFetch';
import type { AuthUser, AuthResp, LoginReq, UserRole } from '../types';
import { disconnectRealtime, reconnectRealtime } from '@/src/realtime/socket';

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

  const refresh = useCallback(async () => {
    try {
      const t = await getToken();
      if (t) {
        setToken(t);
        try {
          const u = await api<AuthUser>('/auth/me');
          setUser(u);
          await reconnectRealtime().catch(() => {});
        } catch {
          await clearStoredAuth();
          disconnectRealtime();
          setToken(null);
          setUser(null);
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
    await reconnectRealtime();
  }, []);

  const register = useCallback(async (name: string, email: string, password: string, role: UserRole, phone?: string) => {
    clearFetchCache();
    const res = await api<AuthResp>('/auth/register', {
      method: 'POST', body: JSON.stringify({ name, email, password, role, phone }),
    });
    await storeAuth(res.token, res.user);
    setToken(res.token);
    setUser(res.user);
    await reconnectRealtime();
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
    await reconnectRealtime();
  }, []);

  const logout = useCallback(async () => {
    clearFetchCache();
    await clearStoredAuth();
    disconnectRealtime();
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { logout(); });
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
