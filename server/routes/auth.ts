import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { C, getDb, isDuplicateKey, type MetaDoc, type UserDoc } from '../db';
import { env, useSecureCookies } from '../env';
import { HttpError, type Route } from '../http';
import { rateLimit } from '../rateLimit';
import { cookieName, currentTokenHash, destroySession, hashPassword, revokeSessions, safeEqual, startSession, toSessionUser, verifyPassword } from '../auth';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z
  .string()
  .min(12)
  .max(128)
  .regex(/[a-z]/)
  .regex(/[A-Z]/)
  .regex(/\d/);

const setupSchema = z.object({
  setupToken: z.string().min(1).max(256),
  name: z.string().trim().min(2).max(80),
  email,
  password,
});
const loginSchema = z.object({ email, password: z.string().min(1).max(128) });

const SETUP_LOCK_ID = 'initial_admin_setup';

export const authRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'auth/setup-status',
    handler: async () => {
      const db = await getDb();
      const adminExists = (await db.collection<UserDoc>(C.users).countDocuments({ role: 'admin' }, { limit: 1 })) > 0;
      return { needsSetup: !adminExists, setupEnabled: Boolean(env().SETUP_TOKEN) };
    },
  },
  {
    method: 'POST',
    pattern: 'auth/setup',
    handler: async ({ req, res, body, ip }) => {
      const token = env().SETUP_TOKEN;
      if (!token) throw new HttpError(503, 'setup_disabled');
      await rateLimit(`setup:${ip}`, 10, 900);
      const input = setupSchema.parse(body);
      if (!safeEqual(input.setupToken, token)) throw new HttpError(403, 'invalid_setup_token');

      const db = await getDb();
      const users = db.collection<UserDoc>(C.users);
      if ((await users.countDocuments({ role: 'admin' }, { limit: 1 })) > 0) {
        throw new HttpError(409, 'setup_already_completed');
      }
      // Atomic one-shot lock: only one concurrent request can create the first admin.
      try {
        await db.collection<MetaDoc>(C.meta).insertOne({ _id: SETUP_LOCK_ID, createdAt: new Date() });
      } catch (e) {
        if (isDuplicateKey(e)) throw new HttpError(409, 'setup_already_completed');
        throw e;
      }
      try {
        const now = new Date();
        const doc: UserDoc = {
          _id: new ObjectId(),
          name: input.name,
          email: input.email,
          passwordHash: await hashPassword(input.password),
          role: 'admin',
          isActive: true,
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now,
        };
        await users.insertOne(doc);
        await startSession(req, res, doc._id);
        return { user: toSessionUser(doc) };
      } catch (e) {
        await db.collection<MetaDoc>(C.meta).deleteOne({ _id: SETUP_LOCK_ID });
        throw e;
      }
    },
  },
  {
    method: 'POST',
    pattern: 'auth/login',
    handler: async ({ req, res, body, ip }) => {
      await rateLimit(`login:ip:${ip}`, 30, 900);
      const input = loginSchema.parse(body);
      await rateLimit(`login:acct:${input.email}:${ip}`, 8, 900);

      const users = (await getDb()).collection<UserDoc>(C.users);
      const user = await users.findOne({ email: input.email });
      const ok = await verifyPassword(input.password, user?.passwordHash ?? null);
      if (!user || !user.isActive || !ok) throw new HttpError(401, 'invalid_credentials');

      await users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
      await startSession(req, res, user._id);
      return { user: toSessionUser(user) };
    },
  },
  {
    method: 'POST',
    pattern: 'auth/logout',
    auth: true,
    handler: async ({ req, res }) => {
      await destroySession(req, res);
      return { ok: true };
    },
  },
  {
    method: 'GET',
    pattern: 'auth/me',
    auth: true,
    handler: async ({ user }) => ({ user }),
  },
  {
    method: 'PUT',
    pattern: 'auth/profile',
    auth: true,
    handler: async ({ body, user }) => {
      const i = z.object({ name: z.string().trim().min(2).max(80) }).parse(body);
      const col = (await getDb()).collection<UserDoc>(C.users);
      const id = new ObjectId(user!.id);
      await col.updateOne({ _id: id }, { $set: { name: i.name, updatedAt: new Date() } });
      return { user: toSessionUser((await col.findOne({ _id: id })) as UserDoc) };
    },
  },
  {
    method: 'POST',
    pattern: 'auth/change-password',
    auth: true,
    handler: async ({ req, body, user }) => {
      await rateLimit(`pwd:${user!.id}`, 5, 900);
      const i = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }).parse(body);
      const col = (await getDb()).collection<UserDoc>(C.users);
      const id = new ObjectId(user!.id);
      const doc = await col.findOne({ _id: id });
      if (!doc || !(await verifyPassword(i.currentPassword, doc.passwordHash))) throw new HttpError(403, 'wrong_password');
      await col.updateOne({ _id: id }, { $set: { passwordHash: await hashPassword(i.newPassword), updatedAt: new Date() } });
      await revokeSessions(id, currentTokenHash(req)); // other devices must sign in again; this one stays
      return { ok: true };
    },
  },
  {
    method: 'POST',
    pattern: 'auth/logout-all',
    auth: true,
    handler: async ({ res, user }) => {
      await revokeSessions(new ObjectId(user!.id));
      res.setHeader('Set-Cookie', `${cookieName()}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${useSecureCookies() ? '; Secure' : ''}`);
      return { ok: true };
    },
  },
];

export { email as emailSchema, password as passwordSchema };
