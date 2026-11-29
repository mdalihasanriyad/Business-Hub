import { ObjectId, type ClientSession, type Db, type Filter, type Sort } from 'mongodb';
import { z } from 'zod';
import { C, getDb, withTx, type ProductDoc, type PurchaseDoc, type PurchaseItem, type SupplierDoc, type SupplierPaymentDoc } from '../db';
import { addDays, todayDhaka } from '../dates';
import { toPurchaseDto, toSupplierPaymentDto } from '../dto';
import { HttpError, type Route } from '../http';
import { paymentStatusOf } from '../orders';
import { changePurchaseStatus, computePurchaseTotals, nextPurchaseNo, recordSupplierPayment } from '../purchases';
import { dateOnly, escapeRegex, money, objectId, pageParams, parseId, parseQuery, PAY_METHODS } from '../validators';
import { supplierPaymentSchema } from './suppliers';

const STATUSES = ['draft', 'received', 'cancelled'] as const;
const batchNumber = z
  .string()
  .trim()
  .max(40)
  .refine((s) => s.toUpperCase() !== 'UNALLOCATED')
  .optional();

const itemSchema = z.object({
  productId: objectId,
  quantity: z.number().int().min(1).max(1_000_000),
  unitCost: money,
  batchNumber,
  expiryDate: dateOnly.optional(),
});
const shape = {
  invoiceNo: z.string().trim().max(60).default(''),
  purchaseDate: dateOnly.optional(),
  items: z.array(itemSchema).min(1).max(100),
  discount: money.default(0),
  shippingCost: money.default(0),
  paymentMethod: z.enum(PAY_METHODS).default('cash'),
  notes: z.string().trim().max(1000).default(''),
  updateCost: z.boolean().default(true),
};
const createSchema = z.object({ supplierId: objectId, ...shape, paidNow: money.default(0), receiveNow: z.boolean().default(false) });
const editSchema = z.object(shape);
// After receipt the lines and totals are frozen (stock and payable already moved).
const lightEditSchema = z.object({ invoiceNo: shape.invoiceNo, notes: shape.notes, paymentMethod: shape.paymentMethod });
const statusSchema = z.object({ status: z.enum(STATUSES), note: z.string().trim().max(500).optional() });

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(STATUSES).optional(),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
  supplierId: objectId.optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  sort: z.enum(['purchaseDate', 'createdAt', 'total', 'purchaseNo']).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  ...pageParams,
});

async function buildItems(db: Db, session: ClientSession | undefined, input: z.infer<typeof itemSchema>[]): Promise<PurchaseItem[]> {
  const ids = Array.from(new Set(input.map((i) => i.productId.toHexString()))).map((h) => new ObjectId(h));
  const found = await db.collection<ProductDoc>(C.products).find({ _id: { $in: ids } }, session ? { session } : {}).toArray();
  const byId = new Map(found.map((p) => [p._id.toHexString(), p]));
  const seen = new Set<string>();
  return input.map((i) => {
    const p = byId.get(i.productId.toHexString());
    if (!p || p.status !== 'active') throw new HttpError(422, 'product_unavailable', undefined, { product: p?.name ?? i.productId.toHexString() });
    const bn = i.batchNumber?.trim() || 'DEFAULT';
    const key = `${p._id.toHexString()}|${bn}`;
    if (seen.has(key)) throw new HttpError(422, 'duplicate_items', undefined, { product: p.name });
    seen.add(key);
    return {
      productId: p._id,
      name: p.name,
      sku: p.sku,
      unit: p.unit,
      quantity: i.quantity,
      unitCost: i.unitCost,
      lineTotal: i.unitCost * i.quantity,
      batchNumber: bn,
      expiryDate: i.expiryDate ?? null,
    };
  });
}

export const purchaseRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'purchases',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(listQuery, query);
      const and: Filter<PurchaseDoc>[] = [];
      if (q.q) {
        const rx = { $regex: escapeRegex(q.q), $options: 'i' };
        and.push({ $or: [{ purchaseNo: rx }, { invoiceNo: rx }, { 'supplier.name': rx }] });
      }
      if (q.status) and.push({ status: q.status });
      if (q.paymentStatus) and.push({ paymentStatus: q.paymentStatus });
      if (q.supplierId) and.push({ supplierId: q.supplierId });
      if (q.from) and.push({ purchaseDate: { $gte: q.from } });
      if (q.to) and.push({ purchaseDate: { $lt: addDays(q.to, 1) } });
      const filter: Filter<PurchaseDoc> = and.length ? { $and: and } : {};
      const col = (await getDb()).collection<PurchaseDoc>(C.purchases);
      const sort: Sort = { [q.sort]: q.dir === 'asc' ? 1 : -1, _id: -1 };
      const [items, total] = await Promise.all([
        col.find(filter).sort(sort).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        col.countDocuments(filter),
      ]);
      return { items: items.map(toPurchaseDto), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'purchases/:id',
    auth: true,
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const db = await getDb();
      const pur = await db.collection<PurchaseDoc>(C.purchases).findOne({ _id: id });
      if (!pur) throw new HttpError(404, 'purchase_not_found');
      const [supplier, payments] = await Promise.all([
        db.collection<SupplierDoc>(C.suppliers).findOne({ _id: pur.supplierId }, { projection: { name: 1, phone: 1, email: 1, address: 1, contactPerson: 1 } }),
        db.collection<SupplierPaymentDoc>(C.supplierPayments).find({ purchaseId: id }).sort({ paidAt: 1, createdAt: 1 }).toArray(),
      ]);
      return {
        purchase: toPurchaseDto(pur),
        supplier: supplier
          ? { id: supplier._id.toHexString(), name: supplier.name, phone: supplier.phone, email: supplier.email ?? null, address: supplier.address, contactPerson: supplier.contactPerson }
          : null,
        payments: payments.map(toSupplierPaymentDto),
      };
    },
  },
  {
    method: 'POST',
    pattern: 'purchases',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = createSchema.parse(body);
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const purchaseNo = await nextPurchaseNo(await getDb());
      const purchase = await withTx(async (db, session) => {
        const o = session ? { session } : {};
        const supplier = await db.collection<SupplierDoc>(C.suppliers).findOne({ _id: i.supplierId, status: 'active' }, o);
        if (!supplier) throw new HttpError(404, 'supplier_not_found');
        const items = await buildItems(db, session, i.items);
        const totals = computePurchaseTotals(items, i.discount, i.shippingCost);
        if (i.paidNow > totals.total) throw new HttpError(422, 'overpayment');

        const now = new Date();
        const doc: PurchaseDoc = {
          _id: new ObjectId(),
          purchaseNo,
          supplierId: supplier._id,
          supplier: { name: supplier.name, phone: supplier.phone },
          invoiceNo: i.invoiceNo,
          items,
          ...totals,
          discount: i.discount,
          shippingCost: i.shippingCost,
          paidAmount: 0,
          paymentMethod: i.paymentMethod,
          paymentStatus: paymentStatusOf(totals.total, 0),
          status: 'draft',
          stockReceived: false,
          updateCost: i.updateCost,
          notes: i.notes,
          purchaseDate: i.purchaseDate ?? todayDhaka(),
          statusHistory: [{ status: 'draft', at: now, by: actor.id, byName: actor.name }],
          createdAt: now,
          updatedAt: now,
          createdBy: actor.id,
          createdByName: actor.name,
        };
        await db.collection<PurchaseDoc>(C.purchases).insertOne(doc, o);
        if (i.paidNow > 0) {
          await recordSupplierPayment(db, session, {
            supplierId: supplier._id,
            purchaseId: doc._id,
            kind: 'payment',
            amount: i.paidNow,
            method: i.paymentMethod,
            reference: '',
            note: 'paid at entry',
            paidAt: doc.purchaseDate,
            actor,
          });
        }
        if (i.receiveNow) await changePurchaseStatus(db, session, { purchaseId: doc._id, to: 'received', actor });
        return (await db.collection<PurchaseDoc>(C.purchases).findOne({ _id: doc._id }, o)) as PurchaseDoc;
      });
      res.status(201);
      return { purchase: toPurchaseDto(purchase) };
    },
  },
  {
    method: 'PUT',
    pattern: 'purchases/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const updated = await withTx(async (db, session) => {
        const o = session ? { session } : {};
        const col = db.collection<PurchaseDoc>(C.purchases);
        const pur = await col.findOne({ _id: id }, o);
        if (!pur) throw new HttpError(404, 'purchase_not_found');
        if (pur.status === 'cancelled') throw new HttpError(409, 'purchase_closed');
        const now = new Date();
        if (pur.status === 'received') {
          const l = lightEditSchema.parse(body);
          await col.updateOne({ _id: id }, { $set: { ...l, updatedAt: now } }, o);
        } else {
          const i = editSchema.parse(body);
          const items = await buildItems(db, session, i.items);
          const totals = computePurchaseTotals(items, i.discount, i.shippingCost);
          await col.updateOne(
            { _id: id, status: 'draft' },
            {
              $set: {
                invoiceNo: i.invoiceNo,
                items,
                ...totals,
                discount: i.discount,
                shippingCost: i.shippingCost,
                paymentMethod: i.paymentMethod,
                notes: i.notes,
                updateCost: i.updateCost,
                ...(i.purchaseDate ? { purchaseDate: i.purchaseDate } : {}),
                paymentStatus: paymentStatusOf(totals.total, pur.paidAmount),
                updatedAt: now,
              },
            },
            o,
          );
        }
        return (await col.findOne({ _id: id }, o)) as PurchaseDoc;
      });
      return { purchase: toPurchaseDto(updated) };
    },
  },
  {
    method: 'POST',
    pattern: 'purchases/:id/status',
    auth: true,
    handler: async ({ params, body, user }) => {
      const id = parseId(params.id);
      const i = statusSchema.parse(body);
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const purchase = await withTx((db, session) => changePurchaseStatus(db, session, { purchaseId: id, to: i.status, note: i.note, actor }));
      return { purchase: toPurchaseDto(purchase) };
    },
  },
  {
    method: 'POST',
    pattern: 'purchases/:id/payments',
    auth: true,
    handler: async ({ params, body, user, res }) => {
      const id = parseId(params.id);
      const i = supplierPaymentSchema.omit({ purchaseId: true }).parse(body);
      if (i.kind === 'refund' && user!.role !== 'admin') throw new HttpError(403, 'forbidden');
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const payment = await withTx(async (db, session) => {
        const pur = await db.collection<PurchaseDoc>(C.purchases).findOne({ _id: id }, session ? { session } : {});
        if (!pur) throw new HttpError(404, 'purchase_not_found');
        return recordSupplierPayment(db, session, {
          supplierId: pur.supplierId,
          purchaseId: id,
          kind: i.kind,
          amount: i.amount,
          method: i.method,
          reference: i.reference,
          note: i.note,
          paidAt: i.paidAt ?? todayDhaka(),
          actor,
        });
      });
      res.status(201);
      return { payment: toSupplierPaymentDto(payment) };
    },
  },
];
