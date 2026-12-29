import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../services/api';
import type { DriverProfile, User } from '../types/api.types';

interface AuthState {
  user: User | null;
  profile: DriverProfile | Record<string, unknown> | null;
  needsTermsAcceptance: boolean;
  loading: boolean;
  setSessionUser: (user: User | null, needsTerms?: boolean) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<DriverProfile | Record<string, unknown> | null>(null);
  const [needsTermsAcceptance, setNeedsTermsAcceptance] = useState(false);
  const [loading, setLoading] = useState(true);

  const setSessionUser = useCallback((nextUser: User | null, needsTerms = false) => {
    setUser(nextUser);
    setNeedsTermsAcceptance(needsTerms);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get<{
        success: boolean;
        data: {
          user: User;
          profile: DriverProfile | Record<string, unknown> | null;
          needsTermsAcceptance?: boolean;
        };
      }>('/auth/me');
      setUser(res.data.data.user);
      setProfile(res.data.data.profile);
      setNeedsTermsAcceptance(Boolean(res.data.data.needsTermsAcceptance));
    } catch {
      setUser(null);
      setProfile(null);
      setNeedsTermsAcceptance(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setUser(null);
    setProfile(null);
    setNeedsTermsAcceptance(false);
  }, []);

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
