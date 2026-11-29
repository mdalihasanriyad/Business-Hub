import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { HttpError } from './http';

export const UNITS = ['pcs', 'pack', 'box', 'bottle', 'jar', 'can', 'sachet', 'carton', 'dozen'] as const;

export const objectId = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .transform((s) => new ObjectId(s));

export const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  })
  .transform((s) => new Date(`${s}T00:00:00.000Z`));

/** Money is integer poisha (BDT x 100). */
export const money = z.number().int().min(0).max(1_000_000_000);

export const pageParams = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

export function parseQuery<T extends z.ZodTypeAny>(schema: T, q: URLSearchParams): z.output<T> {
  return schema.parse(Object.fromEntries(q.entries()));
}

export function parseId(raw: string | undefined): ObjectId {
  const r = objectId.safeParse(raw);
  if (!r.success) throw new HttpError(404, 'not_found');
  return r.data;
}

export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Bangladesh mobile number, normalised to 01XXXXXXXXX (accepts +8801…, 8801…, spaces and dashes). */
export const bdPhone = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, '').replace(/^(\+88|88)(?=01)/, ''))
  .refine((s) => /^01[3-9]\d{8}$/.test(s));

export const PAY_METHODS = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'card', 'other'] as const;
