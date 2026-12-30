import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '../services/api';
import type { DriverProfile, User } from '../types/api.types';

interface RefreshResult {
  user: User;
  profile: DriverProfile | Record<string, unknown> | null;
  needsTermsAcceptance: boolean;
}

interface AuthState {
  user: User | null;
  profile: DriverProfile | Record<string, unknown> | null;
  needsTermsAcceptance: boolean;
  loading: boolean;
  setSessionUser: (user: User | null, needsTerms?: boolean) => void;
  refreshUser: () => Promise<RefreshResult | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<DriverProfile | Record<string, unknown> | null>(null);
  const [needsTermsAcceptance, setNeedsTermsAcceptance] = useState(false);
  const [loading, setLoading] = useState(true);
  const activeUserIdRef = useRef<string | null>(null);

  const clearClientSession = useCallback(() => {
    activeUserIdRef.current = null;
    setUser(null);
    setProfile(null);
    setNeedsTermsAcceptance(false);
    queryClient.clear();
  }, [queryClient]);

  const setSessionUser = useCallback(
    (nextUser: User | null, needsTerms = false) => {
      const nextId = nextUser?._id ?? null;
      if (activeUserIdRef.current && activeUserIdRef.current !== nextId) {
        queryClient.clear();
      }
      if (!nextUser) {
        clearClientSession();
        return;
      }
      activeUserIdRef.current = nextId;
      setUser(nextUser);
      setNeedsTermsAcceptance(needsTerms);
    },
    [clearClientSession, queryClient],
  );

  const refreshUser = useCallback(async (): Promise<RefreshResult | null> => {
    try {
      const res = await api.get<{
        success: boolean;
        data: {
          user: User;
          profile: DriverProfile | Record<string, unknown> | null;
          needsTermsAcceptance?: boolean;
        };
      }>('/auth/me');
      const nextUser = res.data.data.user;
      const nextNeedsTerms = Boolean(res.data.data.needsTermsAcceptance);
      if (activeUserIdRef.current && activeUserIdRef.current !== nextUser._id) {
        queryClient.clear();
      }
      activeUserIdRef.current = nextUser._id;
      setUser(nextUser);
      setProfile(res.data.data.profile);
      setNeedsTermsAcceptance(nextNeedsTerms);
      return {
        user: nextUser,
        profile: res.data.data.profile,
        needsTermsAcceptance: nextNeedsTerms,
      };
    } catch {
      clearClientSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearClientSession, queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearClientSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearClientSession]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearClientSession();
    }
  }, [clearClientSession]);

  return (
    <AuthContext.Provider
      value={{ user, profile, needsTermsAcceptance, loading, setSessionUser, refreshUser, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
