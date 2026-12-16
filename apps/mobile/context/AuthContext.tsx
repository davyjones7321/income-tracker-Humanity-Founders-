import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { api, ApiError, clearStoredToken, loadStoredToken, onSessionExpired, storeToken } from '@/services/api';
import type { User } from '@/services/types';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  error: string | null;
  busy: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signInDemo: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: User) => void;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const signOut = useCallback(async () => {
    await clearStoredToken();
    if (!mounted.current) return;
    setUserState(null);
    setStatus('signedOut');
    setError(null);
  }, []);

  useEffect(() => {
    onSessionExpired(() => {
      void signOut();
    });
    return () => onSessionExpired(null);
  }, [signOut]);

  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      const token = await loadStoredToken();
      if (!token) {
        if (!cancelled) setStatus('signedOut');
        return;
      }
      try {
        const response = await api.auth.me();
        if (cancelled) return;
        setUserState(response.user);
        setStatus('signedIn');
      } catch {
        await clearStoredToken();
        if (cancelled) return;
        setUserState(null);
        setStatus('signedOut');
      }
    };
    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const adoptSession = useCallback(async (token: string, nextUser: User) => {
    await storeToken(token);
    if (!mounted.current) return;
    setUserState(nextUser);
    setStatus('signedIn');
    setError(null);
  }, []);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
      } catch (caught) {
        const message =
          caught instanceof ApiError
            ? caught.message
            : 'Something went wrong. Check your connection and try again.';
        if (mounted.current) setError(message);
        throw caught;
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    [],
  );

  const signIn = useCallback(
    (email: string, password: string) =>
      run(async () => {
        const response = await api.auth.login({ email: email.trim(), password });
        await adoptSession(response.token, response.user);
      }),
    [adoptSession, run],
  );

  const signUp = useCallback(
    (name: string, email: string, password: string) =>
      run(async () => {
        const response = await api.auth.register({ name: name.trim(), email: email.trim(), password });
        await adoptSession(response.token, response.user);
      }),
    [adoptSession, run],
  );

  const signInDemo = useCallback(
    () =>
      run(async () => {
        const response = await api.auth.demo();
        await adoptSession(response.token, response.user);
      }),
    [adoptSession, run],
  );

  const refreshUser = useCallback(async () => {
    try {
      const response = await api.auth.me();
      if (mounted.current) setUserState(response.user);
    } catch {
      // Keep the last known user; a 401 already triggers signOut via the API client.
    }
  }, []);

  const setUser = useCallback((nextUser: User) => {
    setUserState(nextUser);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      error,
      busy,
      signIn,
      signUp,
      signInDemo,
      signOut,
      refreshUser,
      setUser,
      clearError,
    }),
    [status, user, error, busy, signIn, signUp, signInDemo, signOut, refreshUser, setUser, clearError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
