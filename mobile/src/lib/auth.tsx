import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import { clearSession, hydrateSession, setSession } from './api';
import type { User } from './types';

type AuthContextValue = {
  user: User | null;
  hydrated: boolean;
  login: (token: string, user: User) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    hydrateSession()
      .then((stored) => setUser(stored))
      .finally(() => setHydrated(true));
  }, []);

  const login = useCallback(async (token: string, next: User) => {
    await setSession(token, next);
    setUser(next);
  }, []);

  const logout = useCallback(async () => {
    await clearSession();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, hydrated, login, logout }), [user, hydrated, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}

export function isCustomer(user: User | null): boolean {
  return Boolean(user?.roles.includes('customer'));
}

export function staffRole(user: User | null): string | null {
  if (!user) return null;
  if (user.roles.includes('admin') || user.roles.includes('support')) return 'admin';
  if (user.roles.includes('restaurant')) return 'restaurant';
  if (user.roles.includes('delivery_partner')) return 'delivery';
  return null;
}
