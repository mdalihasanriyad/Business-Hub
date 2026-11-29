import { ObjectId, type Filter, type Sort } from 'mongodb';
import { z } from 'zod';
import { C, getDb, isDuplicateKey, withTx, type CustomerDoc, type OrderDoc, type PaymentDoc } from '../db';
import { todayDhaka } from '../dates';
import { toCustomerDto, toOrderDto, toPaymentDto } from '../dto';
import { HttpError, type Route } from '../http';
import { recordPayment } from '../orders';
import { bdPhone, dateOnly, escapeRegex, money, objectId, pageParams, parseId, parseQuery, PAY_METHODS } from '../validators';

const shape = {
  name: z.string().trim().min(2).max(120),
  phone: bdPhone,
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]).optional(),
  address: z.string().trim().max(500).default(''),
  district: z.string().trim().max(80).default(''),
  notes: z.string().trim().max(1000).default(''),
  status: z.enum(['active', 'archived']).default('active'),
};
const customerSchema = z.object(shape);

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  district: z.string().trim().max(80).optional(),
  status: z.enum(['active', 'archived']).optional(),
  due: z.enum(['has', 'none', 'credit']).optional(),
  sort: z.enum(['name', 'dueAmount', 'totalPurchase', 'createdAt']).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  ...pageParams,
});

export const paymentSchema = z.object({
  amount: money.refine((n) => n > 0),
  method: z.enum(PAY_METHODS),
  kind: z.enum(['payment', 'refund']).default('payment'),
  orderId: objectId.optional(),
  reference: z.string().trim().max(100).default(''),
  note: z.string().trim().max(500).default(''),
  receivedAt: dateOnly.optional(),
});

function mapDuplicate(e: unknown): unknown {
  return isDuplicateKey(e) ? new HttpError(409, 'phone_taken') : e;
}

export const customerRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'customers/districts',
    auth: true,
    handler: async () => {
      const d = await (await getDb()).collection<CustomerDoc>(C.customers).distinct('district', { status: 'active' });
      return { districts: d.filter(Boolean).sort((a, b) => a.localeCompare(b)) };
    },
  },
  {
    method: 'GET',
    pattern: 'customers',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(listQuery, query);
      const and: Filter<CustomerDoc>[] = [{ status: q.status ?? 'active' }];
      if (q.q) {
        const rx = { $regex: escapeRegex(q.q), $options: 'i' };
        and.push({ $or: [{ name: rx }, { phone: rx }, { email: rx }] });
      }
      if (q.district) and.push({ district: q.district });
      if (q.due === 'has') and.push({ dueAmount: { $gt: 0 } });
      if (q.due === 'none') and.push({ dueAmount: 0 });
      if (q.due === 'credit') and.push({ dueAmount: { $lt: 0 } });
      const filter: Filter<CustomerDoc> = { $and: and };
      const col = (await getDb()).collection<CustomerDoc>(C.customers);
      const sort: Sort = { [q.sort]: q.dir === 'asc' ? 1 : -1, _id: 1 };
      const [items, total] = await Promise.all([
        col.find(filter, { collation: { locale: 'en', strength: 2 } }).sort(sort).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        col.countDocuments(filter),
      ]);
      return { items: items.map(toCustomerDto), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'customers/:id',
    auth: true,
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const db = await getDb();
      const c = await db.collection<CustomerDoc>(C.customers).findOne({ _id: id });
      if (!c) throw new HttpError(404, 'customer_not_found');
      const [orders, orderCount, payments] = await Promise.all([
        db.collection<OrderDoc>(C.orders).find({ customerId: id }).sort({ createdAt: -1 }).limit(20).toArray(),
        db.collection<OrderDoc>(C.orders).countDocuments({ customerId: id }),
        db.collection<PaymentDoc>(C.payments).find({ customerId: id }).sort({ receivedAt: -1, createdAt: -1 }).limit(20).toArray(),
      ]);
      return { customer: toCustomerDto(c), orders: orders.map(toOrderDto), orderCount, payments: payments.map(toPaymentDto) };
    },
  },
  {
    method: 'POST',
    pattern: 'customers',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = customerSchema.parse(body);
      const now = new Date();
      const doc: CustomerDoc = {
        _id: new ObjectId(),
        name: i.name,
        phone: i.phone,
        email: i.email || undefined,
        address: i.address,
        district: i.district,
        notes: i.notes,
        status: 'active',
        dueAmount: 0,
        totalPurchase: 0,
        createdAt: now,
        updatedAt: now,
        createdBy: new ObjectId(user!.id),
      };
      try {
        await (await getDb()).collection<CustomerDoc>(C.customers).insertOne(doc);
      } catch (e) {
        throw mapDuplicate(e);
      }
      res.status(201);
      return { customer: toCustomerDto(doc) };
    },
  },
  {
    method: 'PUT',
    pattern: 'customers/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const i = customerSchema.parse(body);
      const col = (await getDb()).collection<CustomerDoc>(C.customers);
      const $set: Partial<CustomerDoc> = { name: i.name, phone: i.phone, address: i.address, district: i.district, notes: i.notes, status: i.status, updatedAt: new Date() };
      if (i.email) $set.email = i.email;
      try {
        const r = await col.updateOne({ _id: id }, i.email ? { $set } : { $set, $unset: { email: '' } });
        if (r.matchedCount !== 1) throw new HttpError(404, 'customer_not_found');
      } catch (e) {
        throw mapDuplicate(e);
      }
      return { customer: toCustomerDto((await col.findOne({ _id: id })) as CustomerDoc) };
    },
  },
  {
    // Archive (admin). A customer who still owes money cannot be archived.
    method: 'DELETE',
    pattern: 'customers/:id',
    auth: true,
    roles: ['admin'],
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const col = (await getDb()).collection<CustomerDoc>(C.customers);
      const r = await col.updateOne({ _id: id, dueAmount: { $lte: 0 } }, { $set: { status: 'archived', updatedAt: new Date() } });
      if (r.matchedCount !== 1) {
        throw (await col.findOne({ _id: id }, { projection: { _id: 1 } })) ? new HttpError(409, 'customer_has_due') : new HttpError(404, 'customer_not_found');
      }
      return { ok: true };
    },
  },
  {
    method: 'POST',
    pattern: 'customers/:id/payments',
    auth: true,
    handler: async ({ params, body, user, res }) => {
      const customerId = parseId(params.id);
      const i = paymentSchema.parse(body);
      if (i.kind === 'refund' && user!.role !== 'admin') throw new HttpError(403, 'forbidden');
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const payment = await withTx((db, session) =>
        recordPayment(db, session, {
          customerId,
          orderId: i.orderId,
          kind: i.kind,
          amount: i.amount,
          method: i.method,
          reference: i.reference,
          note: i.note,
          receivedAt: i.receivedAt ?? todayDhaka(),
          actor,
        }),
      );
      res.status(201);
      return { payment: toPaymentDto(payment) };
    },
  },
];
