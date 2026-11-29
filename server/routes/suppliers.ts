import { ObjectId, type Filter, type Sort } from 'mongodb';
import { z } from 'zod';
import { C, getDb, isDuplicateKey, withTx, type PurchaseDoc, type SupplierDoc, type SupplierPaymentDoc } from '../db';
import { todayDhaka } from '../dates';
import { toPurchaseDto, toSupplierDto, toSupplierPaymentDto } from '../dto';
import { HttpError, type Route } from '../http';
import { recordSupplierPayment } from '../purchases';
import { dateOnly, escapeRegex, money, objectId, pageParams, parseId, parseQuery, PAY_METHODS } from '../validators';

const shape = {
  name: z.string().trim().min(2).max(120),
  contactPerson: z.string().trim().max(120).default(''),
  phone: z.string().trim().min(5).max(30).regex(/^[0-9+()\-\s]+$/),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]).optional(),
  address: z.string().trim().max(500).default(''),
  notes: z.string().trim().max(1000).default(''),
  status: z.enum(['active', 'archived']).default('active'),
};
const supplierSchema = z.object(shape);

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'archived']).optional(),
  due: z.enum(['has', 'none', 'credit']).optional(),
  sort: z.enum(['name', 'payableAmount', 'totalPurchased', 'createdAt']).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  ...pageParams,
});

export const supplierPaymentSchema = z.object({
  amount: money.refine((n) => n > 0),
  method: z.enum(PAY_METHODS),
  kind: z.enum(['payment', 'refund']).default('payment'),
  purchaseId: objectId.optional(),
  reference: z.string().trim().max(100).default(''),
  note: z.string().trim().max(500).default(''),
  paidAt: dateOnly.optional(),
});

const mapDuplicate = (e: unknown): unknown => (isDuplicateKey(e) ? new HttpError(409, 'supplier_name_taken') : e);

export const supplierRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'suppliers',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(listQuery, query);
      const and: Filter<SupplierDoc>[] = [{ status: q.status ?? 'active' }];
      if (q.q) {
        const rx = { $regex: escapeRegex(q.q), $options: 'i' };
        and.push({ $or: [{ name: rx }, { contactPerson: rx }, { phone: rx }, { email: rx }] });
      }
      if (q.due === 'has') and.push({ payableAmount: { $gt: 0 } });
      if (q.due === 'none') and.push({ payableAmount: 0 });
      if (q.due === 'credit') and.push({ payableAmount: { $lt: 0 } });
      const filter: Filter<SupplierDoc> = { $and: and };
      const col = (await getDb()).collection<SupplierDoc>(C.suppliers);
      const sort: Sort = { [q.sort]: q.dir === 'asc' ? 1 : -1, _id: 1 };
      const [items, total] = await Promise.all([
        col.find(filter, { collation: { locale: 'en', strength: 2 } }).sort(sort).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        col.countDocuments(filter),
      ]);
      return { items: items.map(toSupplierDto), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'suppliers/:id',
    auth: true,
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const db = await getDb();
      const s = await db.collection<SupplierDoc>(C.suppliers).findOne({ _id: id });
      if (!s) throw new HttpError(404, 'supplier_not_found');
      const [purchases, purchaseCount, payments] = await Promise.all([
        db.collection<PurchaseDoc>(C.purchases).find({ supplierId: id }).sort({ createdAt: -1 }).limit(20).toArray(),
        db.collection<PurchaseDoc>(C.purchases).countDocuments({ supplierId: id }),
        db.collection<SupplierPaymentDoc>(C.supplierPayments).find({ supplierId: id }).sort({ paidAt: -1, createdAt: -1 }).limit(20).toArray(),
      ]);
      return { supplier: toSupplierDto(s), purchases: purchases.map(toPurchaseDto), purchaseCount, payments: payments.map(toSupplierPaymentDto) };
    },
  },
  {
    method: 'POST',
    pattern: 'suppliers',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = supplierSchema.parse(body);
      const now = new Date();
      const doc: SupplierDoc = {
        _id: new ObjectId(),
        name: i.name,
        nameKey: i.name.toLowerCase(),
        contactPerson: i.contactPerson,
        phone: i.phone,
        email: i.email || undefined,
        address: i.address,
        notes: i.notes,
        status: 'active',
        payableAmount: 0,
        totalPurchased: 0,
        createdAt: now,
        updatedAt: now,
        createdBy: new ObjectId(user!.id),
      };
      try {
        await (await getDb()).collection<SupplierDoc>(C.suppliers).insertOne(doc);
      } catch (e) {
        throw mapDuplicate(e);
      }
      res.status(201);
      return { supplier: toSupplierDto(doc) };
    },
  },
  {
    method: 'PUT',
    pattern: 'suppliers/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const i = supplierSchema.parse(body);
      const col = (await getDb()).collection<SupplierDoc>(C.suppliers);
      const $set: Partial<SupplierDoc> = {
        name: i.name,
        nameKey: i.name.toLowerCase(),
        contactPerson: i.contactPerson,
        phone: i.phone,
        address: i.address,
        notes: i.notes,
        status: i.status,
        updatedAt: new Date(),
      };
      if (i.email) $set.email = i.email;
      try {
        const r = await col.updateOne({ _id: id }, i.email ? { $set } : { $set, $unset: { email: '' } });
        if (r.matchedCount !== 1) throw new HttpError(404, 'supplier_not_found');
      } catch (e) {
        throw mapDuplicate(e);
      }
      return { supplier: toSupplierDto((await col.findOne({ _id: id })) as SupplierDoc) };
    },
  },
  {
    // Archive (admin). A supplier we still owe money to cannot be archived.
    method: 'DELETE',
    pattern: 'suppliers/:id',
    auth: true,
    roles: ['admin'],
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const col = (await getDb()).collection<SupplierDoc>(C.suppliers);
      const r = await col.updateOne({ _id: id, payableAmount: { $lte: 0 } }, { $set: { status: 'archived', updatedAt: new Date() } });
      if (r.matchedCount !== 1) {
        throw (await col.findOne({ _id: id }, { projection: { _id: 1 } })) ? new HttpError(409, 'supplier_has_due') : new HttpError(404, 'supplier_not_found');
      }
      return { ok: true };
    },
  },
  {
    method: 'POST',
    pattern: 'suppliers/:id/payments',
    auth: true,
    handler: async ({ params, body, user, res }) => {
      const supplierId = parseId(params.id);
      const i = supplierPaymentSchema.parse(body);
      if (i.kind === 'refund' && user!.role !== 'admin') throw new HttpError(403, 'forbidden');
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const payment = await withTx((db, session) =>
        recordSupplierPayment(db, session, {
          supplierId,
          purchaseId: i.purchaseId,
          kind: i.kind,
          amount: i.amount,
          method: i.method,
          reference: i.reference,
          note: i.note,
          paidAt: i.paidAt ?? todayDhaka(),
          actor,
        }),
      );
      res.status(201);
      return { payment: toSupplierPaymentDto(payment) };
    },
  },
];
