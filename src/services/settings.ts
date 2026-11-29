import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { DEFAULT_SETTINGS, type AppSettings, type AppUser } from '../types/settings';

export const useSettings = () =>
  useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api<{ settings: AppSettings }>('/settings')).settings,
    staleTime: 5 * 60_000,
  });

/** Settings with safe fallbacks while they load. */
export const useSettingsValue = (): AppSettings => useSettings().data ?? DEFAULT_SETTINGS;

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<AppSettings>) => api<{ settings: AppSettings }>('/settings', { method: 'PUT', body }),
    onSuccess: (r) => qc.setQueryData(['settings'], r.settings),
  });
}

export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: () => api<{ items: AppUser[] }>('/users') });

export function useSaveUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ user: AppUser }>(`/users/${id}`, { method: 'PUT', body }) : api<{ user: AppUser }>('/users', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export const useResetPassword = () =>
  useMutation({ mutationFn: ({ id, password }: { id: string; password: string }) => api<{ ok: boolean }>(`/users/${id}/reset-password`, { method: 'POST', body: { password } }) });

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api<{ user: { id: string; name: string; email: string; role: 'admin' | 'staff' } }>('/auth/profile', { method: 'PUT', body: { name } }),
    onSuccess: (r) => qc.setQueryData(['me'], r.user),
  });
}

export const useChangePassword = () =>
  useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) => api<{ ok: boolean }>('/auth/change-password', { method: 'POST', body }),
  });

export function useLogoutAll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ ok: boolean }>('/auth/logout-all', { method: 'POST' }),
    onSuccess: () => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(['me'], null);
    },
  });
}
