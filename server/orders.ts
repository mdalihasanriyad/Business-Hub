import { ObjectId, type ClientSession, type Db } from 'mongodb';
import {
  C,
  type CustomerDoc,
  type InventoryTxDoc,
  type OrderDoc,
  type OrderItem,
  type OrderStatus,
  type PaymentDoc,
  type ProductDoc,
} from './db';
import { HttpError, type Role } from './http';
import { applyStockChange, undoStockChange } from './inventory';

/** Forward-only workflow. Cancelled/returned are terminal. */
export const ALLOWED: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'ready_to_ship', 'shipped', 'delivered', 'cancelled'],
  processing: ['ready_to_ship', 'shipped', 'delivered', 'cancelled'],
  ready_to_ship: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};
/** Orders in these statuses count towards the customer's due balance and have stock deducted. */
export const BILLABLE = new Set<OrderStatus>(['confirmed', 'processing', 'ready_to_ship', 'shipped', 'delivered']);

export const paymentStatusOf = (total: number, paid: number): OrderDoc['paymentStatus'] =>
  total <= 0 || paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

export function computeTotals(
  items: Pick<OrderItem, 'quantity' | 'unitPrice' | 'unitDiscount'>[],
  orderDiscount: number,
  deliveryCharge: number,
) {
  const subtotal = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const itemDiscount = items.reduce((s, i) => s + i.unitDiscount * i.quantity, 0);
  const net = subtotal - itemDiscount;
  if (orderDiscount > net) throw new HttpError(422, 'discount_too_high');
  return { subtotal, itemDiscount, total: net - orderDiscount + deliveryCharge };
}

export async function nextOrderNo(db: Db): Promise<string> {
  const c = await db
    .collection<{ _id: string; seq: number }>(C.counters)
    .findOneAndUpdate({ _id: 'order' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return `BFG-${String(c?.seq ?? 1).padStart(6, '0')}`;
}

/** Friendly pre-check so a multi-line order fails before anything is written. */
export async function assertStockAvailable(db: Db, session: ClientSession | undefined, items: OrderItem[]): Promise<void> {
  const products = db.collection<ProductDoc>(C.products);
  for (const it of items) {
    const p = await products.findOne({ _id: it.productId }, { projection: { stockQuantity: 1, status: 1 }, ...(session ? { session } : {}) });
    if (!p || p.status === 'archived') throw new HttpError(409, 'product_unavailable', undefined, { product: it.name });
    if (p.stockQuantity < it.quantity) {
      throw new HttpError(409, 'insufficient_stock', undefined, { product: it.name, available: p.stockQuantity });
    }
  }
}

interface Actor {
  id: ObjectId;
  name: string;
  role: Role;
}

/**
 * Moves an order to a new status and, in the same unit of work, deducts/restores stock and updates the
 * customer's balance. Exactly-once guarantees:
 *  - the order is updated with a filter on its CURRENT status and stockDeducted flag, so a concurrent or
 *    repeated request finds nothing to update and fails with 409;
 *  - the ledger has a unique index on (order, product, movement type).
 */
export async function changeOrderStatus(
  db: Db,
  session: ClientSession | undefined,
  p: { orderId: ObjectId; to: OrderStatus; note?: string; actor: Actor },
): Promise<OrderDoc> {
  const o = session ? { session } : {};
  const orders = db.collection<OrderDoc>(C.orders);
  const customers = db.collection<CustomerDoc>(C.customers);

  const order = await orders.findOne({ _id: p.orderId }, o);
  if (!order) throw new HttpError(404, 'order_not_found');
  if (!ALLOWED[order.status].includes(p.to)) throw new HttpError(409, 'invalid_status_transition');
  if (p.actor.role !== 'admin' && (p.to === 'returned' || (p.to === 'cancelled' && order.status !== 'pending'))) {
    throw new HttpError(403, 'forbidden');
  }

  const deduct = p.to === 'confirmed';
  const restore = (p.to === 'cancelled' || p.to === 'returned') && order.stockDeducted;
  if (deduct) await assertStockAvailable(db, session, order.items);

  const now = new Date();
  const updated = await orders.findOneAndUpdate(
    { _id: order._id, status: order.status, stockDeducted: order.stockDeducted },
    {
      $set: { status: p.to, stockDeducted: deduct ? true : restore ? false : order.stockDeducted, updatedAt: now },
      $push: { statusHistory: { status: p.to, at: now, by: p.actor.id, byName: p.actor.name, note: p.note } },
    },
    { returnDocument: 'after', ...o },
  );
  if (!updated) throw new HttpError(409, 'order_changed');

  const applied: InventoryTxDoc[] = [];
  try {
    if (deduct) {
      for (const it of order.items) {
        try {
          applied.push(
            await applyStockChange(db, session, {
              productId: it.productId,
              type: 'sale',
              quantity: -it.quantity,
              reason: 'sale',
              note: order.orderNo,
              refType: 'order',
              refId: order._id,
              actor: p.actor,
            }),
          );
        } catch (e) {
          if (e instanceof HttpError && e.code === 'insufficient_stock') {
            throw new HttpError(409, 'insufficient_stock', undefined, { product: it.name });
          }
          throw e;
        }
      }
    } else if (restore) {
      const sales = await db
        .collection<InventoryTxDoc>(C.inventoryTx)
        .find({ refType: 'order', refId: order._id, type: 'sale' }, o)
        .toArray();
      for (const s of sales) {
        await applyStockChange(db, session, {
          productId: s.productId,
          type: 'sale_return',
          quantity: -s.quantity,
          // back into the very batches the sale took them from
          restoreTo: s.allocations.map((a) => ({ batchId: a.batchId, quantity: -a.quantity })),
          reason: p.to === 'returned' ? 'order_returned' : 'order_cancelled',
          note: order.orderNo,
          refType: 'order',
          refId: order._id,
          allowArchived: true,
          actor: p.actor,
        });
      }
    }

    const bill = (s: OrderStatus) => (BILLABLE.has(s) ? order.total : 0);
    const dueDelta = bill(p.to) - bill(order.status);
    const purchaseDelta = (p.to === 'delivered' ? order.total : 0) - (order.status === 'delivered' ? order.total : 0);
    if (dueDelta !== 0 || purchaseDelta !== 0) {
      const r = await customers.updateOne(
        { _id: order.customerId },
        { $inc: { dueAmount: dueDelta, totalPurchase: purchaseDelta }, $set: { updatedAt: now } },
        o,
      );
      if (r.matchedCount !== 1) throw new HttpError(404, 'customer_not_found');
    }
    return updated;
  } catch (e) {
    if (!session) {
      // standalone MongoDB (no transactions): hand-reverse what was applied
      for (const t of applied.reverse()) await undoStockChange(db, t).catch(() => undefined);
      await orders
        .updateOne(
          { _id: order._id },
          { $set: { status: order.status, stockDeducted: order.stockDeducted, updatedAt: order.updatedAt }, $pop: { statusHistory: 1 } },
        )
        .catch(() => undefined);
    }
    throw e;
  }
}

/** Records a customer payment/refund; keeps customer.dueAmount and (optionally) the order's paidAmount in step. */
export async function recordPayment(
  db: Db,
  session: ClientSession | undefined,
  p: {
    customerId: ObjectId;
    orderId?: ObjectId;
    kind: 'payment' | 'refund';
    amount: number;
    method: string;
    reference: string;
    note: string;
    receivedAt: Date;
    actor: Actor;
  },
): Promise<PaymentDoc> {
  const o = session ? { session } : {};
  const orders = db.collection<OrderDoc>(C.orders);
  const customers = db.collection<CustomerDoc>(C.customers);
  if (!Number.isInteger(p.amount) || p.amount <= 0) throw new HttpError(422, 'validation_failed');

  const signed = p.kind === 'payment' ? p.amount : -p.amount;
  let order: OrderDoc | null = null;
  if (p.orderId) {
    order = await orders.findOne({ _id: p.orderId, customerId: p.customerId }, o);
    if (!order) throw new HttpError(404, 'order_not_found');
    if (p.kind === 'payment') {
      if (order.status === 'cancelled' || order.status === 'returned') throw new HttpError(409, 'order_closed');
      if (p.amount > order.total - order.paidAmount) throw new HttpError(422, 'overpayment');
    } else if (p.amount > order.paidAmount) {
      throw new HttpError(422, 'refund_exceeds_paid');
    }
  }

  const now = new Date();
  const doc: PaymentDoc = {
    _id: new ObjectId(),
    customerId: p.customerId,
    orderId: p.orderId,
    kind: p.kind,
    amount: p.amount,
    method: p.method,
    reference: p.reference,
    note: p.note,
    receivedAt: p.receivedAt,
    createdBy: p.actor.id,
    createdByName: p.actor.name,
    createdAt: now,
  };
  const c = await customers.updateOne({ _id: p.customerId }, { $inc: { dueAmount: -signed }, $set: { updatedAt: now } }, o);
  if (c.matchedCount !== 1) throw new HttpError(404, 'customer_not_found');
  if (order) {
    const paid = order.paidAmount + signed;
    const r = await orders.updateOne(
      { _id: order._id, paidAmount: order.paidAmount },
      { $set: { paidAmount: paid, paymentStatus: paymentStatusOf(order.total, paid), updatedAt: now } },
      o,
    );
    if (r.modifiedCount !== 1) {
      if (!session) await customers.updateOne({ _id: p.customerId }, { $inc: { dueAmount: signed } }).catch(() => undefined);
      throw new HttpError(409, 'order_changed');
    }
  }
  await db.collection<PaymentDoc>(C.payments).insertOne(doc, o);
  return doc;
}
