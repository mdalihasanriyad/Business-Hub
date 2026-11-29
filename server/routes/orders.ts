import { ObjectId, type ClientSession, type Db, type Filter, type Sort } from 'mongodb';
import { z } from 'zod';
import { C, getDb, withTx, type CustomerDoc, type OrderDoc, type OrderItem, type PaymentDoc, type ProductDoc } from '../db';
import { addDays, todayDhaka } from '../dates';
import { toOrderDto, toPaymentDto } from '../dto';
import { HttpError, type Route } from '../http';
import { assertStockAvailable, changeOrderStatus, computeTotals, nextOrderNo, paymentStatusOf, recordPayment } from '../orders';
import { dateOnly, escapeRegex, money, objectId, pageParams, parseId, parseQuery, PAY_METHODS } from '../validators';
import { paymentSchema } from './customers';

const STATUSES = ['pending', 'confirmed', 'processing', 'ready_to_ship', 'shipped', 'delivered', 'cancelled', 'returned'] as const;
const SOURCES = ['facebook', 'instagram', 'whatsapp', 'phone', 'manual'] as const;
const METHODS = ['cod', ...PAY_METHODS] as const;

const itemSchema = z
  .object({
    productId: objectId,
    quantity: z.number().int().min(1).max(10_000),
    unitPrice: money,
    unitDiscount: money.default(0),
  })
  .refine((i) => i.unitDiscount <= i.unitPrice, { path: ['unitDiscount'], message: 'discount_too_high' });

const orderShape = {
  items: z.array(itemSchema).min(1).max(100),
  orderDiscount: money.default(0),
  deliveryCharge: money.default(0),
  deliveryArea: z.enum(['inside_dhaka', 'outside_dhaka']),
  paymentMethod: z.enum(METHODS),
  source: z.enum(SOURCES),
  deliveryAddress: z.string().trim().min(5).max(500),
  notes: z.string().trim().max(1000).default(''),
  orderDate: dateOnly.optional(),
};
const createSchema = z.object({
  customerId: objectId,
  ...orderShape,
  advancePayment: money.default(0),
  advanceMethod: z.enum(PAY_METHODS).default('cash'),
  confirmNow: z.boolean().default(false),
});
const editSchema = z.object(orderShape);
// Once an order is confirmed its items and totals are frozen (stock and balances already moved).
const lightEditSchema = z.object({
  deliveryAddress: orderShape.deliveryAddress,
  notes: orderShape.notes,
  paymentMethod: orderShape.paymentMethod,
});
const statusSchema = z.object({ status: z.enum(STATUSES), note: z.string().trim().max(500).optional() });

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(STATUSES).optional(),
  source: z.enum(SOURCES).optional(),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
  customerId: objectId.optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  sort: z.enum(['orderDate', 'createdAt', 'total', 'orderNo']).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  ...pageParams,
});

async function buildItems(db: Db, session: ClientSession | undefined, input: z.infer<typeof itemSchema>[]): Promise<OrderItem[]> {
  const ids = input.map((i) => i.productId);
  if (new Set(ids.map((i) => i.toHexString())).size !== ids.length) throw new HttpError(422, 'duplicate_items');
  const found = await db
    .collection<ProductDoc>(C.products)
    .find({ _id: { $in: ids } }, session ? { session } : {})
    .toArray();
  const byId = new Map(found.map((p) => [p._id.toHexString(), p]));
  return input.map((i) => {
    const p = byId.get(i.productId.toHexString());
    if (!p || p.status !== 'active') throw new HttpError(422, 'product_unavailable', undefined, { product: p?.name ?? i.productId.toHexString() });
    return {
      productId: p._id,
      name: p.name,
      sku: p.sku,
      unit: p.unit,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      unitDiscount: i.unitDiscount,
      unitCost: p.purchasePrice,
      lineTotal: (i.unitPrice - i.unitDiscount) * i.quantity,
    };
  });
}

export const orderRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'orders',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(listQuery, query);
      const and: Filter<OrderDoc>[] = [];
      if (q.q) {
        const rx = { $regex: escapeRegex(q.q), $options: 'i' };
        and.push({ $or: [{ orderNo: rx }, { 'customer.name': rx }, { 'customer.phone': rx }] });
      }
      if (q.status) and.push({ status: q.status });
      if (q.source) and.push({ source: q.source });
      if (q.paymentStatus) and.push({ paymentStatus: q.paymentStatus });
      if (q.customerId) and.push({ customerId: q.customerId });
      if (q.from) and.push({ orderDate: { $gte: q.from } });
      if (q.to) and.push({ orderDate: { $lt: addDays(q.to, 1) } });
      const filter: Filter<OrderDoc> = and.length ? { $and: and } : {};
      const col = (await getDb()).collection<OrderDoc>(C.orders);
      const sort: Sort = { [q.sort]: q.dir === 'asc' ? 1 : -1, _id: -1 };
      const [items, total] = await Promise.all([
        col.find(filter).sort(sort).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        col.countDocuments(filter),
      ]);
      return { items: items.map(toOrderDto), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'orders/:id',
    auth: true,
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const db = await getDb();
      const order = await db.collection<OrderDoc>(C.orders).findOne({ _id: id });
      if (!order) throw new HttpError(404, 'order_not_found');
      const [customer, payments] = await Promise.all([
        db.collection<CustomerDoc>(C.customers).findOne({ _id: order.customerId }, { projection: { name: 1, phone: 1, email: 1, address: 1, district: 1 } }),
        db.collection<PaymentDoc>(C.payments).find({ orderId: id }).sort({ receivedAt: 1, createdAt: 1 }).toArray(),
      ]);
      return {
        order: toOrderDto(order),
        customer: customer ? { id: customer._id.toHexString(), name: customer.name, phone: customer.phone, email: customer.email ?? null, district: customer.district } : null,
        payments: payments.map(toPaymentDto),
      };
    },
  },
  {
    method: 'POST',
    pattern: 'orders',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = createSchema.parse(body);
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const orderNo = await nextOrderNo(await getDb());
      const order = await withTx(async (db, session) => {
        const o = session ? { session } : {};
        const customer = await db.collection<CustomerDoc>(C.customers).findOne({ _id: i.customerId, status: 'active' }, o);
        if (!customer) throw new HttpError(404, 'customer_not_found');
        const items = await buildItems(db, session, i.items);
        const totals = computeTotals(items, i.orderDiscount, i.deliveryCharge);
        if (i.advancePayment > totals.total) throw new HttpError(422, 'overpayment');
        if (i.confirmNow) await assertStockAvailable(db, session, items);

        const now = new Date();
        const doc: OrderDoc = {
          _id: new ObjectId(),
          orderNo,
          customerId: customer._id,
          customer: { name: customer.name, phone: customer.phone },
          items,
          ...totals,
          orderDiscount: i.orderDiscount,
          deliveryCharge: i.deliveryCharge,
          paidAmount: 0,
          paymentMethod: i.paymentMethod,
          paymentStatus: paymentStatusOf(totals.total, 0),
          source: i.source,
          status: 'pending',
          stockDeducted: false,
          deliveryArea: i.deliveryArea,
          deliveryAddress: i.deliveryAddress,
          notes: i.notes,
          orderDate: i.orderDate ?? todayDhaka(),
          statusHistory: [{ status: 'pending', at: now, by: actor.id, byName: actor.name }],
          createdAt: now,
          updatedAt: now,
          createdBy: actor.id,
          createdByName: actor.name,
        };
        await db.collection<OrderDoc>(C.orders).insertOne(doc, o);
        if (i.advancePayment > 0) {
          await recordPayment(db, session, {
            customerId: customer._id,
            orderId: doc._id,
            kind: 'payment',
            amount: i.advancePayment,
            method: i.advanceMethod,
            reference: '',
            note: 'advance',
            receivedAt: doc.orderDate,
            actor,
          });
        }
        if (i.confirmNow) await changeOrderStatus(db, session, { orderId: doc._id, to: 'confirmed', actor });
        return (await db.collection<OrderDoc>(C.orders).findOne({ _id: doc._id }, o)) as OrderDoc;
      });
      res.status(201);
      return { order: toOrderDto(order) };
    },
  },
  {
    method: 'PUT',
    pattern: 'orders/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const updated = await withTx(async (db, session) => {
        const o = session ? { session } : {};
        const col = db.collection<OrderDoc>(C.orders);
        const order = await col.findOne({ _id: id }, o);
        if (!order) throw new HttpError(404, 'order_not_found');
        const now = new Date();
        if (order.status !== 'pending') {
          if (order.status === 'cancelled' || order.status === 'returned') throw new HttpError(409, 'order_closed');
          const l = lightEditSchema.parse(body);
          await col.updateOne({ _id: id }, { $set: { ...l, updatedAt: now } }, o);
        } else {
          const i = editSchema.parse(body);
          const items = await buildItems(db, session, i.items);
          const totals = computeTotals(items, i.orderDiscount, i.deliveryCharge);
          await col.updateOne(
            { _id: id, status: 'pending' },
            {
              $set: {
                items,
                ...totals,
                orderDiscount: i.orderDiscount,
                deliveryCharge: i.deliveryCharge,
                deliveryArea: i.deliveryArea,
                paymentMethod: i.paymentMethod,
                source: i.source,
                deliveryAddress: i.deliveryAddress,
                notes: i.notes,
                ...(i.orderDate ? { orderDate: i.orderDate } : {}),
                paymentStatus: paymentStatusOf(totals.total, order.paidAmount),
                updatedAt: now,
              },
            },
            o,
          );
        }
        return (await col.findOne({ _id: id }, o)) as OrderDoc;
      });
      return { order: toOrderDto(updated) };
    },
  },
  {
    method: 'POST',
    pattern: 'orders/:id/status',
    auth: true,
    handler: async ({ params, body, user }) => {
      const id = parseId(params.id);
      const i = statusSchema.parse(body);
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const order = await withTx((db, session) => changeOrderStatus(db, session, { orderId: id, to: i.status, note: i.note, actor }));
      return { order: toOrderDto(order) };
    },
  },
  {
    method: 'POST',
    pattern: 'orders/:id/payments',
    auth: true,
    handler: async ({ params, body, user, res }) => {
      const id = parseId(params.id);
      const i = paymentSchema.omit({ orderId: true }).parse(body);
      if (i.kind === 'refund' && user!.role !== 'admin') throw new HttpError(403, 'forbidden');
      const actor = { id: new ObjectId(user!.id), name: user!.name, role: user!.role };
      const payment = await withTx(async (db, session) => {
        const order = await db.collection<OrderDoc>(C.orders).findOne({ _id: id }, session ? { session } : {});
        if (!order) throw new HttpError(404, 'order_not_found');
        return recordPayment(db, session, {
          customerId: order.customerId,
          orderId: id,
          kind: i.kind,
          amount: i.amount,
          method: i.method,
          reference: i.reference,
          note: i.note,
          receivedAt: i.receivedAt ?? todayDhaka(),
          actor,
        });
      });
      res.status(201);
      return { payment: toPaymentDto(payment) };
    },
  },
];
