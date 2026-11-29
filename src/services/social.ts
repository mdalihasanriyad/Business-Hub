import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { qs } from '../lib/qs';
import type { Paged } from '../types/catalog';
import type { SocialAsset, SocialPost, SocialStatus } from '../types/social';

export const useSocialTargets = () => useQuery({ queryKey: ['social', 'targets'], queryFn: () => api<{ items: SocialAsset[] }>('/social/targets'), staleTime: 30_000 });

export const useSocialPosts = (f: { status?: SocialStatus | ''; q?: string; page: number; pageSize: number }) =>
  useQuery({ queryKey: ['social', 'list', f], queryFn: () => api<Paged<SocialPost>>(`/social/posts${qs(f)}`), placeholderData: keepPreviousData, refetchInterval: 30_000 });

export const useSocialPost = (id: string | undefined) =>
  useQuery({
    queryKey: ['social', 'detail', id],
    queryFn: () => api<{ post: SocialPost }>(`/social/posts/${id}`),
    enabled: !!id,
    // while Meta is being called, keep the page fresh
    refetchInterval: (q) => (q.state.data?.post.status === 'publishing' ? 4_000 : false),
  });

function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['social'] });
}

export function useSavePost() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ post: SocialPost }>(`/social/posts/${id}`, { method: 'PUT', body }) : api<{ post: SocialPost }>('/social/posts', { method: 'POST', body }),
    onSuccess: refresh,
  });
}
export function usePublishPost() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<{ post: SocialPost }>(`/social/posts/${id}/publish`, { method: 'POST' }), onSettled: refresh });
}
export function useUnschedulePost() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<{ post: SocialPost }>(`/social/posts/${id}/unschedule`, { method: 'POST' }), onSuccess: refresh });
}
export function useDeletePost() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<{ ok: boolean }>(`/social/posts/${id}`, { method: 'DELETE' }), onSuccess: refresh });
}
export const uploadPostImage = (data: string) => api<{ imageId: string }>('/files/post-image', { method: 'POST', body: { data } });
