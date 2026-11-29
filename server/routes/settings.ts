import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { C, getDb, type SettingsDoc } from '../db';
import type { Route } from '../http';
import { getSettings } from '../settings';
import { money } from '../validators';

const schema = z
  .object({
    business: z.object({
      name: z.string().trim().min(2).max(120),
      address: z.string().trim().max(500),
      phone: z.string().trim().max(40),
      email: z.union([z.literal(''), z.string().trim().email().max(254)]),
      invoiceFooter: z.string().trim().max(300),
    }),
    currency: z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/), symbol: z.string().trim().min(1).max(4) }),
    delivery: z.object({ insideDhaka: money, outsideDhaka: money }),
    stock: z.object({ defaultMinStock: z.number().int().min(0).max(1_000_000), expiryAlertDays: z.number().int().min(1).max(365) }),
    language: z.object({ default: z.enum(['bn', 'en']) }),
  })
  .partial()
  .strict();

export const settingsRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'settings',
    auth: true,
    handler: async () => ({ settings: await getSettings(await getDb()) }),
  },
  {
    // Each tab of the Settings page saves its own section; sections are replaced as a whole.
    method: 'PUT',
    pattern: 'settings',
    auth: true,
    roles: ['admin'],
    handler: async ({ body, user }) => {
      const i = schema.parse(body);
      const db = await getDb();
      await db
        .collection<SettingsDoc>(C.settings)
        .updateOne({ _id: 'app' }, { $set: { ...i, updatedAt: new Date(), updatedBy: new ObjectId(user!.id) } }, { upsert: true });
      return { settings: await getSettings(db) };
    },
  },
];
