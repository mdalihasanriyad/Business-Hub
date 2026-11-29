import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { MetaAsset, MetaStatus } from '../types/meta';

export const useMetaStatus = () => useQuery({ queryKey: ['meta', 'status'], queryFn: () => api<MetaStatus>('/meta/status') });

/** Asks the server for the Facebook consent URL (it stores a single-use state bound to the signed-in admin). */
export const useMetaConnect = () => useMutation({ mutationFn: () => api<{ url: string }>('/meta/connect', { method: 'POST' }) });

function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['meta'] });
}
export function useMetaSync() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: () => api<{ pages: number; instagram: number }>('/meta/sync', { method: 'POST' }), onSettled: refresh });
}
export function useMetaCheck() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<{ asset: MetaAsset }>(`/meta/assets/${id}/check`, { method: 'POST' }), onSettled: refresh });
}
export function useMetaDisconnect() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<{ ok: boolean }>(`/meta/assets/${id}`, { method: 'DELETE' }), onSettled: refresh });
}
export function useMetaDisconnectAll() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: () => api<{ ok: boolean }>('/meta/connection', { method: 'DELETE' }), onSettled: refresh });
}
