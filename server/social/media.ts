import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

/**
 * Meta downloads post images itself, so they need a PUBLIC url. Draft images stay private until publishing:
 * the url carries an HMAC signature (derived from TOKEN_ENCRYPTION_KEY) that only this server can create.
 */
function key(): Buffer {
  const raw = env().TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error('TOKEN_ENCRYPTION_KEY is not set');
  return createHmac('sha256', Buffer.from(raw, 'base64')).update('media-url-signing').digest();
}
export const signMedia = (id: string): string => createHmac('sha256', key()).update(`media:${id}`).digest('base64url').slice(0, 32);
export function verifyMedia(id: string, sig: string): boolean {
  const a = Buffer.from(sig);
  const b = Buffer.from(signMedia(id));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Where Meta can reach this app: PUBLIC_BASE_URL (use your tunnel URL locally) or the origin of META_REDIRECT_URI. */
export function publicBase(): string | null {
  const e = env();
  const raw = e.PUBLIC_BASE_URL ?? (e.META_REDIRECT_URI ? new URL(e.META_REDIRECT_URI).origin : null);
  return raw ? raw.replace(/\/$/, '') : null;
}
export function isPublicHttps(base: string | null): boolean {
  if (!base) return false;
  try {
    const u = new URL(base);
    return u.protocol === 'https:' && !/^(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname);
  } catch {
    return false;
  }
}
export const mediaUrl = (base: string, id: string): string => `${base}/api/media/${id}.jpg?sig=${signMedia(id)}`;
