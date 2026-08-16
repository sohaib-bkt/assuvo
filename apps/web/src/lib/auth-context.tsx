'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, clearTokens, getStoredTokens, storeTokens } from '@/lib/api';
import { AuthTokens, AuthUser, MeResponse } from '@/lib/types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    organizationName: string;
    email: string;
    password: string;
    firstName?: string;
    lastName?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initialTokens] = useState(getStoredTokens);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(() => Boolean(initialTokens));

  useEffect(() => {
    if (!initialTokens) {
      return;
    }
    let cancelled = false;
    api
      .get<MeResponse>('/users/me')
      .then((me) => {
        if (cancelled) return;
        setUser({
          id: me.id,
          email: me.email,
          role: me.role,
          organizationId: me.organizationId,
          firstName: me.firstName,
          lastName: me.lastName,
        });
      })
      .catch(() => {
        if (cancelled) return;
        clearTokens();
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialTokens]);

  const applySession = useCallback((tokens: AuthTokens, nextUser: AuthUser) => {
    storeTokens(tokens);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await api.post<{ user: AuthUser; tokens: AuthTokens }>(
        '/auth/login',
        { email, password },
        { auth: false },
      );
      applySession(response.tokens, response.user);
    },
    [applySession],
  );

  const register = useCallback(
    async (input: {
      organizationName: string;
      email: string;
      password: string;
      firstName?: string;
      lastName?: string;
    }) => {
      const response = await api.post<{ user: AuthUser; tokens: AuthTokens }>(
        '/auth/register',
        input,
        { auth: false },
      );
      applySession(response.tokens, response.user);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await api.post<void>('/auth/logout');
    } catch {
      // ignore, clear locally regardless
    }
    clearTokens();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout }),
    [user, loading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}