import { ObjectId, type ClientSession, type Db } from 'mongodb';
import {
  C,
  type InventoryTxDoc,
  type ProductDoc,
  type PurchaseDoc,
  type PurchaseItem,
  type PurchaseStatus,
  type SupplierDoc,
  type SupplierPaymentDoc,
} from './db';
import { HttpError, type Role } from './http';
import { applyStockChange, undoStockChange } from './inventory';
import { paymentStatusOf } from './orders';

/** draft → received | cancelled; a received purchase can only be reversed (cancelled) by an admin. */
export const PUR_ALLOWED: Record<PurchaseStatus, PurchaseStatus[]> = {
  draft: ['received', 'cancelled'],
  received: ['cancelled'],
  cancelled: [],
};

export function computePurchaseTotals(items: Pick<PurchaseItem, 'quantity' | 'unitCost'>[], discount: number, shippingCost: number) {
  const subtotal = items.reduce((s, i) => s + i.unitCost * i.quantity, 0);
  if (discount > subtotal) throw new HttpError(422, 'discount_too_high');
  return { subtotal, total: subtotal - discount + shippingCost };
}

export async function nextPurchaseNo(db: Db): Promise<string> {
  const c = await db
    .collection<{ _id: string; seq: number }>(C.counters)
    .findOneAndUpdate({ _id: 'purchase' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return `PUR-${String(c?.seq ?? 1).padStart(6, '0')}`;
}

/** Keeps the original error code but tells the user WHICH product caused it. */
function withProduct(e: unknown, name: string): unknown {
  return e instanceof HttpError ? new HttpError(e.status, e.code, undefined, { ...(e.details ?? {}), product: name }) : e;
}

interface Actor {
  id: ObjectId;
  name: string;
  role: Role;
}

/**
 * Receives or cancels a purchase. Receiving adds stock (one ledger entry per product, batches taken from the
 * lines) and raises what we owe the supplier; reversing removes exactly those batch quantities again (only
 * possible while that stock is still on the shelf) and lowers the payable. Exactly-once: the purchase is
 * updated with a filter on its current status + stockReceived flag, plus the ledger's unique index.
 */
export async function changePurchaseStatus(
  db: Db,
  session: ClientSession | undefined,
  p: { purchaseId: ObjectId; to: PurchaseStatus; note?: string; actor: Actor },
): Promise<PurchaseDoc> {
  const o = session ? { session } : {};
  const purchases = db.collection<PurchaseDoc>(C.purchases);
  const suppliers = db.collection<SupplierDoc>(C.suppliers);

  const pur = await purchases.findOne({ _id: p.purchaseId }, o);
  if (!pur) throw new HttpError(404, 'purchase_not_found');
  if (!PUR_ALLOWED[pur.status].includes(p.to)) throw new HttpError(409, 'invalid_status_transition');
  if (pur.status === 'received' && p.actor.role !== 'admin') throw new HttpError(403, 'forbidden');

  const receive = p.to === 'received';
  const reverse = p.to === 'cancelled' && pur.stockReceived;
  const now = new Date();
  const set: Partial<PurchaseDoc> = {
    status: p.to,
    stockReceived: receive ? true : reverse ? false : pur.stockReceived,
    updatedAt: now,
  };
  if (receive) set.receivedAt = now;
  const updated = await purchases.findOneAndUpdate(
    { _id: pur._id, status: pur.status, stockReceived: pur.stockReceived },
    { $set: set, $push: { statusHistory: { status: p.to, at: now, by: p.actor.id, byName: p.actor.name, note: p.note } } },
    { returnDocument: 'after', ...o },
  );
  if (!updated) throw new HttpError(409, 'record_changed');

  const applied: InventoryTxDoc[] = [];
  try {
    const groups = new Map<string, PurchaseItem[]>();
    for (const it of pur.items) {
      const k = it.productId.toHexString();
      groups.set(k, [...(groups.get(k) ?? []), it]);
    }
    if (receive) {
      for (const lines of groups.values()) {
        const first = lines[0]!;
        try {
          applied.push(
            await applyStockChange(db, session, {
              productId: first.productId,
              type: 'purchase',
              quantity: lines.reduce((s, l) => s + l.quantity, 0),
              receipts: lines.map((l) => ({ batchNumber: l.batchNumber, expiryDate: l.expiryDate, quantity: l.quantity, unitCost: l.unitCost })),
              unitCost: lines[lines.length - 1]!.unitCost,
              reason: 'purchase_received',
              note: pur.purchaseNo,
              refType: 'purchase',
              refId: pur._id,
              actor: p.actor,
            }),
          );
        } catch (e) {
          throw withProduct(e, first.name);
        }
      }
    } else if (reverse) {
      const txs = await db.collection<InventoryTxDoc>(C.inventoryTx).find({ refType: 'purchase', refId: pur._id, type: 'purchase' }, o).toArray();
      for (const t of txs) {
        try {
          await applyStockChange(db, session, {
            productId: t.productId,
            type: 'purchase_return',
            quantity: -t.quantity,
            removeFrom: t.allocations.map((a) => ({ batchId: a.batchId, quantity: a.quantity })),
            reason: 'purchase_cancelled',
            note: pur.purchaseNo,
            refType: 'purchase',
            refId: pur._id,
            allowArchived: true,
            actor: p.actor,
          });
        } catch (e) {
          throw withProduct(e, t.productName);
        }
      }
    }

    const bill = (s: PurchaseStatus) => (s === 'received' ? pur.total : 0);
    const delta = bill(p.to) - bill(pur.status);
    if (delta !== 0) {
      const r = await suppliers.updateOne({ _id: pur.supplierId }, { $inc: { payableAmount: delta, totalPurchased: delta }, $set: { updatedAt: now } }, o);
      if (r.matchedCount !== 1) throw new HttpError(404, 'supplier_not_found');
    }
    if (receive && pur.updateCost) {
      const products = db.collection<ProductDoc>(C.products);
      for (const lines of groups.values()) {
        // last-cost method: the product's purchase price follows the latest purchase
        await products.updateOne({ _id: lines[0]!.productId }, { $set: { purchasePrice: lines[lines.length - 1]!.unitCost, updatedAt: now } }, o);
      }
    }
    return updated;
  } catch (e) {
    if (!session) {
      // standalone MongoDB (no transactions): hand-reverse what was applied
      for (const t of applied.reverse()) await undoStockChange(db, t).catch(() => undefined);
      await purchases
        .updateOne(
          { _id: pur._id },
          { $set: { status: pur.status, stockReceived: pur.stockReceived, updatedAt: pur.updatedAt }, $pop: { statusHistory: 1 } },
        )
        .catch(() => undefined);
    }
    throw e;
  }
}

/** Records a payment to (or refund from) a supplier, optionally against one purchase. */
export async function recordSupplierPayment(
  db: Db,
  session: ClientSession | undefined,
  p: {
    supplierId: ObjectId;
    purchaseId?: ObjectId;
    kind: 'payment' | 'refund';
    amount: number;
    method: string;
    reference: string;
    note: string;
    paidAt: Date;
    actor: Actor;
  },
): Promise<SupplierPaymentDoc> {
  const o = session ? { session } : {};
  const purchases = db.collection<PurchaseDoc>(C.purchases);
  const suppliers = db.collection<SupplierDoc>(C.suppliers);
  if (!Number.isInteger(p.amount) || p.amount <= 0) throw new HttpError(422, 'validation_failed');

  const signed = p.kind === 'payment' ? p.amount : -p.amount;
  let purchase: PurchaseDoc | null = null;
  if (p.purchaseId) {
    purchase = await purchases.findOne({ _id: p.purchaseId, supplierId: p.supplierId }, o);
    if (!purchase) throw new HttpError(404, 'purchase_not_found');
    if (p.kind === 'payment') {
      if (purchase.status === 'cancelled') throw new HttpError(409, 'purchase_closed');
      if (p.amount > purchase.total - purchase.paidAmount) throw new HttpError(422, 'overpayment');
    } else if (p.amount > purchase.paidAmount) {
      throw new HttpError(422, 'refund_exceeds_paid');
    }
  }

  const now = new Date();
  const doc: SupplierPaymentDoc = {
    _id: new ObjectId(),
    supplierId: p.supplierId,
    purchaseId: p.purchaseId,
    kind: p.kind,
    amount: p.amount,
    method: p.method,
    reference: p.reference,
    note: p.note,
    paidAt: p.paidAt,
    createdBy: p.actor.id,
    createdByName: p.actor.name,
    createdAt: now,
  };
  const s = await suppliers.updateOne({ _id: p.supplierId }, { $inc: { payableAmount: -signed }, $set: { updatedAt: now } }, o);
  if (s.matchedCount !== 1) throw new HttpError(404, 'supplier_not_found');
  if (purchase) {
    const paid = purchase.paidAmount + signed;
    const r = await purchases.updateOne(
      { _id: purchase._id, paidAmount: purchase.paidAmount },
      { $set: { paidAmount: paid, paymentStatus: paymentStatusOf(purchase.total, paid), updatedAt: now } },
      o,
    );
    if (r.modifiedCount !== 1) {
      if (!session) await suppliers.updateOne({ _id: p.supplierId }, { $inc: { payableAmount: signed } }).catch(() => undefined);
      throw new HttpError(409, 'record_changed');
    }
  }
  await db.collection<SupplierPaymentDoc>(C.supplierPayments).insertOne(doc, o);
  return doc;
}
