import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { ObjectId } from 'mongodb';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { C, getDb, type SessionDoc, type UserDoc } from './db';
import { env, useSecureCookies } from './env';
import { clientIp, type SessionUser } from './http';

const N = 16384;
const R = 8;
const P = 1;

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64, { N, r: R, p: P, maxmem: 128 * N * R * 2 });
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyHash(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 128 * Number(n) * Number(r) * 2,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummy: Promise<string> | undefined;
/** Runs a full hash comparison even for unknown users so response time does not reveal valid emails. */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const hash = stored ?? (await (dummy ??= hashPassword(randomBytes(16).toString('hex'))));
  const ok = await verifyHash(password, hash);
  return stored !== null && ok;
}

export const cookieName = (): string => (useSecureCookies() ? '__Host-bfg_session' : 'bfg_session');

function readCookie(req: VercelRequest, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function cookie(value: string, maxAgeSeconds: number): string {
  return `${cookieName()}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAgeSeconds)}${
    useSecureCookies() ? '; Secure' : ''
  }`;
}

export const toSessionUser = (u: UserDoc): SessionUser => ({
  id: u._id.toHexString(),
  name: u.name,
  email: u.email,
  role: u.role,
});

export async function startSession(req: VercelRequest, res: VercelResponse, userId: ObjectId): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const ttlMs = env().SESSION_TTL_DAYS * 86_400_000;
  const db = await getDb();
  await db.collection<SessionDoc>(C.sessions).insertOne({
    _id: new ObjectId(),
    tokenHash: sha256(token),
    userId,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + ttlMs),
    ip: clientIp(req),
    userAgent: String(req.headers['user-agent'] ?? '').slice(0, 256),
  });
  res.setHeader('Set-Cookie', cookie(token, ttlMs / 1000));
}

export async function getSessionUser(req: VercelRequest): Promise<SessionUser | null> {
  const token = readCookie(req, cookieName());
  if (!token || token.length > 128) return null;
  const db = await getDb();
  const session = await db
    .collection<SessionDoc>(C.sessions)
    .findOne({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await db.collection<UserDoc>(C.users).findOne({ _id: session.userId, isActive: true });
  return user ? toSessionUser(user) : null;
}

export async function destroySession(req: VercelRequest, res: VercelResponse): Promise<void> {
  const token = readCookie(req, cookieName());
  if (token) {
    const db = await getDb();
    await db.collection<SessionDoc>(C.sessions).deleteOne({ tokenHash: sha256(token) });
  }
  res.setHeader('Set-Cookie', cookie('', 0));
}

export function currentTokenHash(req: VercelRequest): string | null {
  const token = readCookie(req, cookieName());
  return token ? sha256(token) : null;
}

/** Signs a user out everywhere (optionally keeping the session they are using right now). */
export async function revokeSessions(userId: ObjectId, exceptTokenHash?: string | null): Promise<void> {
  const db = await getDb();
  await db
    .collection<SessionDoc>(C.sessions)
    .deleteMany(exceptTokenHash ? { userId, tokenHash: { $ne: exceptTokenHash } } : { userId });
}
