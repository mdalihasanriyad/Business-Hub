import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { hashPassword, revokeSessions } from '../auth';
import { C, getDb, isDuplicateKey, type UserDoc } from '../db';
import { toUserDto } from '../dto';
import { HttpError, type Route } from '../http';
import { parseId } from '../validators';
import { emailSchema, passwordSchema } from './auth';

const createSchema = z.object({ name: z.string().trim().min(2).max(80), email: emailSchema, password: passwordSchema, role: z.enum(['admin', 'staff']) });
const updateSchema = z.object({ name: z.string().trim().min(2).max(80), role: z.enum(['admin', 'staff']), isActive: z.boolean() });

/** Admin-managed accounts. Every user signs in with email + password at /login. */
export const userRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'users',
    auth: true,
    roles: ['admin'],
    handler: async () => {
      const users = await (await getDb()).collection<UserDoc>(C.users).find({}).sort({ createdAt: 1 }).toArray();
      return { items: users.map(toUserDto) };
    },
  },
  {
    method: 'POST',
    pattern: 'users',
    auth: true,
    roles: ['admin'],
    handler: async ({ body, res }) => {
      const i = createSchema.parse(body);
      const now = new Date();
      const doc: UserDoc = {
        _id: new ObjectId(),
        name: i.name,
        email: i.email,
        passwordHash: await hashPassword(i.password),
        role: i.role,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await (await getDb()).collection<UserDoc>(C.users).insertOne(doc);
      } catch (e) {
        throw isDuplicateKey(e) ? new HttpError(409, 'email_taken') : e;
      }
      res.status(201);
      return { user: toUserDto(doc) };
    },
  },
  {
    method: 'PUT',
    pattern: 'users/:id',
    auth: true,
    roles: ['admin'],
    handler: async ({ params, body, user }) => {
      const id = parseId(params.id);
      const i = updateSchema.parse(body);
      const col = (await getDb()).collection<UserDoc>(C.users);
      const existing = await col.findOne({ _id: id });
      if (!existing) throw new HttpError(404, 'user_not_found');
      // An admin can never demote or deactivate themselves, so at least one active admin always remains.
      if (id.toHexString() === user!.id && (i.role !== existing.role || !i.isActive)) throw new HttpError(409, 'cannot_modify_self');
      await col.updateOne({ _id: id }, { $set: { name: i.name, role: i.role, isActive: i.isActive, updatedAt: new Date() } });
      if (!i.isActive || i.role !== existing.role) await revokeSessions(id); // deactivated / re-permissioned users sign in again
      return { user: toUserDto((await col.findOne({ _id: id })) as UserDoc) };
    },
  },
  {
    method: 'POST',
    pattern: 'users/:id/reset-password',
    auth: true,
    roles: ['admin'],
    handler: async ({ params, body, user }) => {
      const id = parseId(params.id);
      const i = z.object({ password: passwordSchema }).parse(body);
      if (id.toHexString() === user!.id) throw new HttpError(409, 'use_change_password');
      const r = await (await getDb())
        .collection<UserDoc>(C.users)
        .updateOne({ _id: id }, { $set: { passwordHash: await hashPassword(i.password), updatedAt: new Date() } });
      if (r.matchedCount !== 1) throw new HttpError(404, 'user_not_found');
      await revokeSessions(id);
      return { ok: true };
    },
  },
];
