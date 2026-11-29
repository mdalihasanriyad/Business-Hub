import { createHmac } from 'node:crypto';
import { env } from '../env';

export class GraphError extends Error {
  readonly status: number;
  readonly code?: number;
  readonly subcode?: number;
  constructor(status: number, message: string, code?: number, subcode?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.subcode = subcode;
  }
  /** The token is expired, revoked or the user changed their password: the account must be reconnected. */
  get needsReauth(): boolean {
    return this.code === 190 || this.code === 102;
  }
  get isRateLimit(): boolean {
    return [4, 17, 32, 341, 613].includes(this.code ?? -1);
  }
}

type Params = Record<string, string | number | undefined>;

/**
 * Minimal Graph API client. Tokens are sent as query parameters (as Meta documents) together with
 * `appsecret_proof`, and the request URL is never logged because it contains the token.
 */
export async function graph<T>(path: string, opts: { token?: string; params?: Params; method?: 'GET' | 'POST' | 'DELETE' } = {}): Promise<T> {
  const e = env();
  if (!e.META_APP_SECRET) throw new Error('META_APP_SECRET is not set');
  const method = opts.method ?? 'GET';
  const url = new URL(`https://graph.facebook.com/${e.META_GRAPH_VERSION}${path}`);
  const form = new URLSearchParams();
  // POST parameters go in the body: captions can be long and non-ASCII text inflates URLs
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined) (method === 'POST' ? form : url.searchParams).set(k, String(v));
  if (opts.token) {
    url.searchParams.set('access_token', opts.token);
    url.searchParams.set('appsecret_proof', createHmac('sha256', e.META_APP_SECRET).update(opts.token).digest('hex'));
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, {
      method,
      signal: ctrl.signal,
      ...(method === 'POST' ? { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form } : {}),
    });
    const json = (await res.json().catch(() => null)) as ({ error?: { message?: string; code?: number; error_subcode?: number } } & T) | null;
    if (!res.ok || json?.error) throw new GraphError(res.status, json?.error?.message ?? res.statusText, json?.error?.code, json?.error?.error_subcode);
    return json as T;
  } catch (err) {
    if (err instanceof GraphError) throw err;
    throw new GraphError(0, err instanceof Error && err.name === 'AbortError' ? 'Request to Meta timed out' : 'Could not reach Meta');
  } finally {
    clearTimeout(timer);
  }
}
