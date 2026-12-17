import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, onUnauthorized } from '../lib/api';
import type { Permission, User } from '../lib/types';

interface MeResponse {
  user: User | null;
  stage: 'mfa_pending' | 'mfa_enrollment' | 'full' | null;
  verifiedAt?: string | null;
  pendingEmail?: string;
}

interface AuthValue {
  user: User | null;
  stage: MeResponse['stage'];
  verifiedAt: string | null;
  pendingEmail?: string;
  loading: boolean;
  can: (p: Permission) => boolean;
  signIn: (email: string, password: string) => Promise<{ next: 'mfa' | 'done'; user: User | null }>;
  verifyMfa: (code: string) => Promise<User>;
  register: (input: { firstName: string; lastName: string; email: string; password: string; marketingOptIn: boolean }) => Promise<User>;
  signOut: () => Promise<void>;
  refresh: () => Promise<unknown>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<MeResponse>('/auth/me'), staleTime: 60_000 });

  // Any 401 from a protected call means the session ended (expired, revoked, idle timeout).
  useEffect(() => onUnauthorized(() => qc.invalidateQueries({ queryKey: ['me'] })), [qc]);

  const setUser = (data: MeResponse) => qc.setQueryData(['me'], data);
  /** Drop every cached query from the previous identity, but keep the live `me` query so its observers stay attached. */
  const resetData = () => qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
  const user = me.data?.user ?? null;

  const value: AuthValue = {
    user,
    stage: me.data?.stage ?? null,
    verifiedAt: me.data?.verifiedAt ?? null,
    pendingEmail: me.data?.pendingEmail,
    loading: me.isLoading,
    can: (p) => Boolean(user?.permissions.includes(p)),
    async signIn(email, password) {
      const res = await api.post<{ next: 'mfa' | 'done'; user: User | null }>('/auth/login', { email, password });
      if (res.next === 'done') {
        resetData();
        setUser({ user: res.user, stage: 'full' });
      } else {
        setUser({ user: null, stage: 'mfa_pending', pendingEmail: email });
      }
      return res;
    },
    async verifyMfa(code) {
      const res = await api.post<{ user: User }>('/auth/mfa/verify', { code });
      resetData();
      setUser({ user: res.user, stage: 'full', verifiedAt: new Date().toISOString() });
      return res.user;
    },
    async register(input) {
      const res = await api.post<{ user: User }>('/auth/register', input);
      resetData();
      setUser({ user: res.user, stage: 'full' });
      return res.user;
    },
    async signOut() {
      await api.post('/auth/logout').catch(() => undefined);
      resetData();
      setUser({ user: null, stage: null });
    },
    refresh: () => me.refetch(),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

/** Where a signed-in user belongs by default. */
export const homeFor = (user: User | null) => (!user ? '/' : user.isStaff ? '/staff' : '/garage');
