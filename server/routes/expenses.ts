import { ObjectId, type Filter, type Sort } from 'mongodb';
import { z } from 'zod';
import { C, getDb, isDuplicateKey, type ExpenseCategoryDoc, type ExpenseDoc } from '../db';
import { addDays, todayDhaka } from '../dates';
import { toExpenseCategoryDto, toExpenseDto } from '../dto';
import { HttpError, type Route } from '../http';
import { dateOnly, escapeRegex, money, objectId, pageParams, parseId, parseQuery, PAY_METHODS } from '../validators';

const DEFAULT_CATEGORIES: [string, string][] = [
  ['Rent', 'ভাড়া'],
  ['Salaries', 'বেতন'],
  ['Utilities', 'ইউটিলিটি বিল'],
  ['Marketing & Ads', 'মার্কেটিং ও বিজ্ঞাপন'],
  ['Packaging', 'প্যাকেজিং'],
  ['Delivery & Transport', 'ডেলিভারি ও পরিবহন'],
  ['Internet & Phone', 'ইন্টারনেট ও ফোন'],
  ['Maintenance', 'রক্ষণাবেক্ষণ'],
  ['Miscellaneous', 'বিবিধ'],
];

const categorySchema = z.object({ name: z.string().trim().min(2).max(60), nameBn: z.string().trim().max(60).default('') });
const categoryUpdateSchema = categorySchema.extend({ isActive: z.boolean() });

const expenseSchema = z.object({
  categoryId: objectId,
  amount: money.refine((n) => n > 0),
  expenseDate: dateOnly.optional(),
  description: z.string().trim().min(2).max(500),
  paymentMethod: z.enum(PAY_METHODS).default('cash'),
  reference: z.string().trim().max(100).default(''),
});

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  categoryId: objectId.optional(),
  method: z.enum(PAY_METHODS).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  voided: z.enum(['no', 'yes']).default('no'),
  sort: z.enum(['expenseDate', 'amount', 'createdAt']).default('expenseDate'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  ...pageParams,
});

async function ensureDefaultCategories(): Promise<void> {
  const col = (await getDb()).collection<ExpenseCategoryDoc>(C.expenseCategories);
  if ((await col.estimatedDocumentCount()) > 0) return;
  try {
    await col.insertMany(
      DEFAULT_CATEGORIES.map(([name, nameBn]) => ({ _id: new ObjectId(), name, nameKey: name.toLowerCase(), nameBn, isActive: true, createdAt: new Date() })),
      { ordered: false },
    );
  } catch (e) {
    if (!isDuplicateKey(e)) throw e; // a concurrent request seeded them first
  }
}

async function assertCategory(id: ObjectId, unchangedFrom?: ObjectId): Promise<void> {
  const c = await (await getDb()).collection<ExpenseCategoryDoc>(C.expenseCategories).findOne({ _id: id });
  if (!c) throw new HttpError(404, 'category_not_found');
  if (!c.isActive && !(unchangedFrom && unchangedFrom.equals(id))) throw new HttpError(422, 'category_inactive');
}

export const expenseRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'expense-categories',
    auth: true,
    handler: async ({ query }) => {
      await ensureDefaultCategories();
      const all = query.get('all') === '1';
      const col = (await getDb()).collection<ExpenseCategoryDoc>(C.expenseCategories);
      const items = await col.find(all ? {} : { isActive: true }, { collation: { locale: 'en', strength: 2 } }).sort({ name: 1 }).toArray();
      return { items: items.map(toExpenseCategoryDto) };
    },
  },
  {
    method: 'POST',
    pattern: 'expense-categories',
    auth: true,
    handler: async ({ body, res }) => {
      const i = categorySchema.parse(body);
      const doc: ExpenseCategoryDoc = { _id: new ObjectId(), name: i.name, nameKey: i.name.toLowerCase(), nameBn: i.nameBn, isActive: true, createdAt: new Date() };
      try {
        await (await getDb()).collection<ExpenseCategoryDoc>(C.expenseCategories).insertOne(doc);
      } catch (e) {
        throw isDuplicateKey(e) ? new HttpError(409, 'category_name_taken') : e;
      }
      res.status(201);
      return { category: toExpenseCategoryDto(doc) };
    },
  },
  {
    method: 'PUT',
    pattern: 'expense-categories/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const i = categoryUpdateSchema.parse(body);
      const col = (await getDb()).collection<ExpenseCategoryDoc>(C.expenseCategories);
      try {
        const r = await col.updateOne({ _id: id }, { $set: { name: i.name, nameKey: i.name.toLowerCase(), nameBn: i.nameBn, isActive: i.isActive } });
        if (r.matchedCount !== 1) throw new HttpError(404, 'category_not_found');
      } catch (e) {
        throw isDuplicateKey(e) ? new HttpError(409, 'category_name_taken') : e;
      }
      return { category: toExpenseCategoryDto((await col.findOne({ _id: id })) as ExpenseCategoryDoc) };
    },
  },
  {
    method: 'GET',
    pattern: 'expenses/summary',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(z.object({ from: dateOnly.optional(), to: dateOnly.optional() }), query);
      const today = todayDhaka();
      const from = q.from ?? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      const to = q.to ?? today;
      const match = { voided: false, expenseDate: { $gte: from, $lt: addDays(to, 1) } };
      const col = (await getDb()).collection<ExpenseDoc>(C.expenses);
      // expenseDate is stored as the Dhaka calendar date at UTC midnight, so UTC bucketing is exact
      const [byCategory, byMonth] = await Promise.all([
        col
          .aggregate<{ _id: ObjectId; total: number; count: number }>([
            { $match: match },
            { $group: { _id: '$categoryId', total: { $sum: '$amount' }, count: { $sum: 1 } } },
            { $sort: { total: -1 } },
          ])
          .toArray(),
        col
          .aggregate<{ _id: string; total: number; count: number }>([
            { $match: match },
            { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$expenseDate' } }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ])
          .toArray(),
      ]);
      return {
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        total: byCategory.reduce((s, c) => s + c.total, 0),
        count: byCategory.reduce((s, c) => s + c.count, 0),
        byCategory: byCategory.map((c) => ({ categoryId: c._id.toHexString(), total: c.total, count: c.count })),
        byMonth: byMonth.map((m) => ({ month: m._id, total: m.total, count: m.count })),
      };
    },
  },
  {
    method: 'GET',
    pattern: 'expenses',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(listQuery, query);
      const and: Filter<ExpenseDoc>[] = [{ voided: q.voided === 'yes' }];
      if (q.q) {
        const rx = { $regex: escapeRegex(q.q), $options: 'i' };
        and.push({ $or: [{ description: rx }, { reference: rx }] });
      }
      if (q.categoryId) and.push({ categoryId: q.categoryId });
      if (q.method) and.push({ paymentMethod: q.method });
      if (q.from) and.push({ expenseDate: { $gte: q.from } });
      if (q.to) and.push({ expenseDate: { $lt: addDays(q.to, 1) } });
      const filter: Filter<ExpenseDoc> = { $and: and };
      const col = (await getDb()).collection<ExpenseDoc>(C.expenses);
      const sort: Sort = { [q.sort]: q.dir === 'asc' ? 1 : -1, _id: -1 };
      const [items, total, sum] = await Promise.all([
        col.find(filter).sort(sort).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        col.countDocuments(filter),
        col.aggregate<{ _id: null; total: number }>([{ $match: filter }, { $group: { _id: null, total: { $sum: '$amount' } } }]).toArray(),
      ]);
      return { items: items.map(toExpenseDto), total, page: q.page, pageSize: q.pageSize, totalAmount: sum[0]?.total ?? 0 };
    },
  },
  {
    method: 'POST',
    pattern: 'expenses',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = expenseSchema.parse(body);
      await assertCategory(i.categoryId);
      const now = new Date();
      const doc: ExpenseDoc = {
        _id: new ObjectId(),
        categoryId: i.categoryId,
        amount: i.amount,
        expenseDate: i.expenseDate ?? todayDhaka(),
        description: i.description,
        paymentMethod: i.paymentMethod,
        reference: i.reference,
        voided: false,
        createdAt: now,
        updatedAt: now,
        createdBy: new ObjectId(user!.id),
        createdByName: user!.name,
      };
      await (await getDb()).collection<ExpenseDoc>(C.expenses).insertOne(doc);
      res.status(201);
      return { expense: toExpenseDto(doc) };
    },
  },
  {
    method: 'PUT',
    pattern: 'expenses/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const i = expenseSchema.parse(body);
      const col = (await getDb()).collection<ExpenseDoc>(C.expenses);
      const existing = await col.findOne({ _id: id });
      if (!existing) throw new HttpError(404, 'expense_not_found');
      if (existing.voided) throw new HttpError(409, 'expense_voided');
      await assertCategory(i.categoryId, existing.categoryId);
      await col.updateOne(
        { _id: id },
        { $set: { categoryId: i.categoryId, amount: i.amount, expenseDate: i.expenseDate ?? existing.expenseDate, description: i.description, paymentMethod: i.paymentMethod, reference: i.reference, updatedAt: new Date() } },
      );
      return { expense: toExpenseDto((await col.findOne({ _id: id })) as ExpenseDoc) };
    },
  },
  {
    // Financial records are voided, never deleted, so reports stay auditable.
    method: 'DELETE',
    pattern: 'expenses/:id',
    auth: true,
    roles: ['admin'],
    handler: async ({ params }) => {
      const r = await (await getDb()).collection<ExpenseDoc>(C.expenses).updateOne({ _id: parseId(params.id) }, { $set: { voided: true, voidedAt: new Date(), updatedAt: new Date() } });
      if (r.matchedCount !== 1) throw new HttpError(404, 'expense_not_found');
      return { ok: true };
    },
  },
  {
    method: 'POST',
    pattern: 'expenses/:id/restore',
    auth: true,
    roles: ['admin'],
    handler: async ({ params }) => {
      const r = await (await getDb())
        .collection<ExpenseDoc>(C.expenses)
        .updateOne({ _id: parseId(params.id) }, { $set: { voided: false, updatedAt: new Date() }, $unset: { voidedAt: '' } });
      if (r.matchedCount !== 1) throw new HttpError(404, 'expense_not_found');
      return { ok: true };
    },
  },
];
