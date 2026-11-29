import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ApiError } from '../../lib/errors';
import type { LoginValues, SetupValues } from './schemas';

export type Role = 'admin' | 'staff';
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

interface AuthValue {
  user: SessionUser | null;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
  login: (v: LoginValues) => Promise<void>;
  setup: (v: SetupValues) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const me = useQuery({
    queryKey: ['me'],
    staleTime: 60_000,
    queryFn: async () => {
      try {
        return (await api<{ user: SessionUser }>('/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
  });

  const loginM = useMutation({
    mutationFn: (v: LoginValues) => api<{ user: SessionUser }>('/auth/login', { method: 'POST', body: v }),
    onSuccess: (r) => qc.setQueryData(['me'], r.user),
  });
  const setupM = useMutation({
    mutationFn: (v: SetupValues) =>
      api<{ user: SessionUser }>('/auth/setup', {
        method: 'POST',
        body: { setupToken: v.setupToken, name: v.name, email: v.email, password: v.password },
      }),
    onSuccess: (r) => {
      qc.setQueryData(['me'], r.user);
      qc.setQueryData(['setup-status'], { needsSetup: false, setupEnabled: true });
    },
  });
  const logoutM = useMutation({
    mutationFn: () => api<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      // Drop every cached private query, then mark the session as gone.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(['me'], null);
    },
  });

  const value = useMemo<AuthValue>(
    () => ({
      user: me.data ?? null,
      isLoading: me.isPending,
      isError: me.isError,
      refetch: () => void me.refetch(),
      login: async (v) => void (await loginM.mutateAsync(v)),
      setup: async (v) => void (await setupM.mutateAsync(v)),
      logout: async () => {
        try {
          await logoutM.mutateAsync();
        } catch {
          /* local session is cleared in onSettled regardless */
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me.data, me.isPending, me.isError, me.refetch, loginM.mutateAsync, setupM.mutateAsync, logoutM.mutateAsync],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
