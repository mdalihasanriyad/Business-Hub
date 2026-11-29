import { ObjectId, type ClientSession, type Db, type Filter } from 'mongodb';
import { C, isDuplicateKey, type BatchDoc, type InventoryTxDoc, type ProductDoc, type TxType } from './db';
import { HttpError } from './http';

export const UNALLOCATED = 'UNALLOCATED';
export const DEFAULT_BATCH = 'DEFAULT';

export interface StockChange {
  productId: ObjectId;
  type: TxType;
  /** Signed whole units: positive adds stock, negative removes it. Never zero. */
  quantity: number;
  batchId?: ObjectId;
  batchNumber?: string;
  expiryDate?: Date | null;
  unitCost?: number;
  reason?: string;
  note?: string;
  refType?: string;
  refId?: ObjectId;
  /** Only admins may set this (enforced by the routes). Shortfall is booked to the UNALLOCATED batch. */
  allowNegative?: boolean;
  /** Put stock back into exactly these batches (used to reverse an order's deduction with batch-level accuracy). */
  restoreTo?: { batchId: ObjectId; quantity: number }[];
  /** Receive stock into several batches in ONE ledger entry (purchases). Quantities must sum to `quantity`. */
  receipts?: { batchNumber?: string; expiryDate?: Date | null; quantity: number; unitCost?: number }[];
  /** Remove stock from exactly these batches, never below zero (reversing a purchase receipt). */
  removeFrom?: { batchId: ObjectId; quantity: number }[];
  /** Restores must still work if the product was archived after the sale. */
  allowArchived?: boolean;
  actor: { id: ObjectId; name: string };
}

const sameDate = (a: Date | null | undefined, b: Date | null | undefined): boolean =>
  (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * THE only function allowed to change product stock. In one unit of work it:
 *  1. adjusts product.stockQuantity (guarded against going negative),
 *  2. adjusts batches (FEFO for removals, explicit batch for additions),
 *  3. refreshes product.nearestExpiry,
 *  4. appends an immutable inventory transaction.
 * Call it inside withTx(). Without a session (standalone MongoDB) every step is a guarded single-document
 * update and already-applied steps are reverted on failure.
 */
export async function applyStockChange(db: Db, session: ClientSession | undefined, ch: StockChange): Promise<InventoryTxDoc> {
  if (!Number.isInteger(ch.quantity) || ch.quantity === 0) throw new HttpError(422, 'validation_failed');
  const o = session ? { session } : {};
  const products = db.collection<ProductDoc>(C.products);
  const batches = db.collection<BatchDoc>(C.batches);
  const need = Math.abs(ch.quantity);
  const undo: Array<() => Promise<unknown>> = [];
  const allocations: InventoryTxDoc['allocations'] = [];

  const take = async (b: Pick<BatchDoc, '_id' | 'batchNumber'>, qty: number, guarded: boolean) => {
    const r = await batches.updateOne(
      guarded ? { _id: b._id, quantityRemaining: { $gte: qty } } : { _id: b._id },
      { $inc: { quantityRemaining: -qty } },
      o,
    );
    if (r.modifiedCount !== 1) throw new HttpError(409, 'stock_conflict');
    undo.push(() => batches.updateOne({ _id: b._id }, { $inc: { quantityRemaining: qty } }));
    allocations.push({ batchId: b._id, batchNumber: b.batchNumber, quantity: -qty });
  };
  const put = async (b: Pick<BatchDoc, '_id' | 'batchNumber'>, qty: number) => {
    await batches.updateOne({ _id: b._id }, { $inc: { quantityRemaining: qty } }, o);
    undo.push(() => batches.updateOne({ _id: b._id }, { $inc: { quantityRemaining: -qty } }));
    allocations.push({ batchId: b._id, batchNumber: b.batchNumber, quantity: qty });
  };
  const receive = async (rawNumber: string | undefined, expiryIn: Date | null | undefined, qty: number, unitCost: number | undefined) => {
    const batchNumber = rawNumber?.trim() || DEFAULT_BATCH;
    if (batchNumber.toUpperCase() === UNALLOCATED) throw new HttpError(422, 'validation_failed');
    const expiry = expiryIn ?? null;
    const existing = await batches.findOne({ productId: ch.productId, batchNumber }, o);
    if (existing) {
      if (!sameDate(existing.expiryDate, expiry)) throw new HttpError(409, 'batch_expiry_mismatch');
      await put(existing, qty);
      return;
    }
    const b: BatchDoc = { _id: new ObjectId(), productId: ch.productId, batchNumber, expiryDate: expiry, quantityRemaining: qty, receivedAt: new Date(), unitCost };
    try {
      await batches.insertOne(b, o);
    } catch (e) {
      throw isDuplicateKey(e) ? new HttpError(409, 'stock_conflict') : e;
    }
    undo.push(() => batches.deleteOne({ _id: b._id }));
    allocations.push({ batchId: b._id, batchNumber, quantity: qty });
  };

  try {
    // 1) Product-level guard first: the authoritative "no negative stock" check.
    const guard: Filter<ProductDoc> = { _id: ch.productId };
    if (!ch.allowArchived) guard.status = { $ne: 'archived' };
    if (ch.quantity < 0 && !ch.allowNegative) guard.stockQuantity = { $gte: need };
    const product = await products.findOneAndUpdate(
      guard,
      { $inc: { stockQuantity: ch.quantity }, $set: { updatedAt: new Date() } },
      { returnDocument: 'after', ...o },
    );
    if (!product) {
      const exists = await products.findOne(guard.status ? { _id: ch.productId, status: guard.status } : { _id: ch.productId }, { projection: { _id: 1 }, ...o });
      throw exists ? new HttpError(409, 'insufficient_stock') : new HttpError(404, 'product_not_found');
    }
    undo.push(() => products.updateOne({ _id: ch.productId }, { $inc: { stockQuantity: -ch.quantity } }));

    // 2) Batches
    if (ch.quantity > 0) {
      if (ch.restoreTo) {
        if (ch.restoreTo.reduce((s, r) => s + r.quantity, 0) !== need) throw new HttpError(422, 'validation_failed');
        for (const r of ch.restoreTo) {
          const b = await batches.findOne({ _id: r.batchId, productId: ch.productId }, o);
          if (!b) throw new HttpError(404, 'batch_not_found');
          await put(b, r.quantity);
        }
      } else if (ch.batchId) {
        const b = await batches.findOne({ _id: ch.batchId, productId: ch.productId }, o);
        if (!b) throw new HttpError(404, 'batch_not_found');
        await put(b, need);
      } else if (ch.receipts) {
        if (ch.receipts.reduce((s, r) => s + r.quantity, 0) !== need) throw new HttpError(422, 'validation_failed');
        for (const r of ch.receipts) await receive(r.batchNumber, r.expiryDate, r.quantity, r.unitCost);
      } else {
        await receive(ch.batchNumber, ch.expiryDate, need, ch.unitCost);
      }
    } else if (ch.removeFrom) {
      if (ch.removeFrom.reduce((s, r) => s + r.quantity, 0) !== need) throw new HttpError(422, 'validation_failed');
      for (const r of ch.removeFrom) {
        const b = await batches.findOne({ _id: r.batchId, productId: ch.productId }, o);
        if (!b) throw new HttpError(404, 'batch_not_found');
        if (b.quantityRemaining < r.quantity && !ch.allowNegative) throw new HttpError(409, 'insufficient_stock');
        await take(b, r.quantity, !ch.allowNegative);
      }
    } else if (ch.batchId) {
      const b = await batches.findOne({ _id: ch.batchId, productId: ch.productId }, o);
      if (!b) throw new HttpError(404, 'batch_not_found');
      await take(b, need, !ch.allowNegative);
    } else {
      // First-Expiry-First-Out: nearest expiry first, batches without expiry last.
      let left = need;
      const pool = (await batches.find({ productId: ch.productId, quantityRemaining: { $gt: 0 } }, o).toArray()).sort(
        (a, b) =>
          (a.expiryDate?.getTime() ?? Infinity) - (b.expiryDate?.getTime() ?? Infinity) ||
          a.receivedAt.getTime() - b.receivedAt.getTime(),
      );
      for (const b of pool) {
        if (left === 0) break;
        const q = Math.min(left, b.quantityRemaining);
        await take(b, q, true);
        left -= q;
      }
      if (left > 0) {
        if (!ch.allowNegative) throw new HttpError(409, 'insufficient_stock');
        const u = await batches.findOneAndUpdate(
          { productId: ch.productId, batchNumber: UNALLOCATED },
          { $setOnInsert: { expiryDate: null, receivedAt: new Date(), quantityRemaining: 0 } },
          { upsert: true, returnDocument: 'after', ...o },
        );
        if (!u) throw new HttpError(409, 'stock_conflict');
        await take(u, left, false);
      }
    }

    // 3) Nearest expiry among batches that still hold stock
    const next = await batches
      .find({ productId: ch.productId, quantityRemaining: { $gt: 0 }, expiryDate: { $ne: null } }, { sort: { expiryDate: 1 }, limit: 1, ...o })
      .toArray();
    await products.updateOne({ _id: ch.productId }, { $set: { nearestExpiry: next[0]?.expiryDate ?? null } }, o);

    // 4) Ledger entry
    const tx: InventoryTxDoc = {
      _id: new ObjectId(),
      productId: ch.productId,
      productName: product.name,
      sku: product.sku,
      type: ch.type,
      quantity: ch.quantity,
      balanceAfter: product.stockQuantity,
      allocations,
      unitCost: ch.unitCost,
      reason: ch.reason,
      note: ch.note,
      refType: ch.refType,
      refId: ch.refId,
      locationId: 'main',
      createdBy: ch.actor.id,
      createdByName: ch.actor.name,
      createdAt: new Date(),
    };
    try {
      await db.collection<InventoryTxDoc>(C.inventoryTx).insertOne(tx, o);
    } catch (e) {
      throw isDuplicateKey(e) ? new HttpError(409, 'duplicate_stock_movement') : e;
    }
    return tx;
  } catch (e) {
    if (!session) for (const fn of undo.reverse()) await fn().catch(() => undefined);
    throw e;
  }
}

/**
 * Hard-reverses a stock change that was applied WITHOUT a transaction and must be abandoned
 * (standalone-MongoDB fallback only). Removes the ledger entry as if it never happened.
 */
export async function undoStockChange(db: Db, tx: InventoryTxDoc): Promise<void> {
  const batches = db.collection<BatchDoc>(C.batches);
  const products = db.collection<ProductDoc>(C.products);
  for (const a of tx.allocations) await batches.updateOne({ _id: a.batchId }, { $inc: { quantityRemaining: -a.quantity } });
  await products.updateOne({ _id: tx.productId }, { $inc: { stockQuantity: -tx.quantity } });
  const next = await batches
    .find({ productId: tx.productId, quantityRemaining: { $gt: 0 }, expiryDate: { $ne: null } }, { sort: { expiryDate: 1 }, limit: 1 })
    .toArray();
  await products.updateOne({ _id: tx.productId }, { $set: { nearestExpiry: next[0]?.expiryDate ?? null } });
  await db.collection<InventoryTxDoc>(C.inventoryTx).deleteOne({ _id: tx._id });
}
