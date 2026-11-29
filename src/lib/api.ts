import { ApiError, type ApiIssue } from './errors';
import { queryClient } from './queryClient';

interface Envelope<T> {
  data?: T;
  error?: { code: string; message: string; issues?: ApiIssue[]; details?: Record<string, string | number> };
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = opts.body !== undefined;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? 'GET',
      credentials: 'same-origin',
      headers: { 'X-BFG-Client': 'web', ...(hasBody ? { 'Content-Type': 'application/json' } : {}) },
      body: hasBody ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network_error', 'Network error');
  }
  const payload = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok) {
    // An expired session on any non-auth call logs the user out of the UI immediately.
    if (res.status === 401 && !path.startsWith('/auth/')) queryClient.setQueryData(['me'], null);
    throw new ApiError(res.status, payload?.error?.code ?? 'unknown', payload?.error?.message ?? res.statusText, payload?.error?.issues, payload?.error?.details);
  }
  return payload?.data as T;
}
