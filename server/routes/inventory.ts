import { ObjectId, type Filter } from 'mongodb';
import { z } from 'zod';
import { C, getDb, withTx, type BatchDoc, type InventoryTxDoc, type ProductDoc } from '../db';
import { addDays, dhakaDayStart, todayDhaka } from '../dates';
import { toBatchWithProduct, toProductDto, toTxDto, type BatchJoined } from '../dto';
import { HttpError, type Route, type SessionUser } from '../http';
import { applyStockChange, UNALLOCATED, type StockChange } from '../inventory';
import { dateOnly, money, objectId, pageParams, parseQuery } from '../validators';

const REASONS_OUT = ['damaged', 'expired', 'lost', 'internal_use', 'sample', 'other'] as const;
const REASONS_ADJ = ['count_correction', 'damaged', 'expired', 'lost', 'found', 'other'] as const;
const TX_TYPES = ['opening', 'stock_in', 'stock_out', 'adjustment', 'sale', 'sale_return', 'purchase', 'purchase_return', 'transfer_in', 'transfer_out'] as const;
const qty = z.number().int().min(1).max(10_000_000);
const batchNumber = z
  .string()
  .trim()
  .max(40)
  .refine((s) => s.toUpperCase() !== UNALLOCATED)
  .optional();
const note = z.string().trim().max(500).optional();

const stockInSchema = z.object({ productId: objectId, quantity: qty, batchNumber, expiryDate: dateOnly.optional(), unitCost: money.optional(), note });
const stockOutSchema = z.object({
  productId: objectId,
  quantity: qty,
  batchId: objectId.optional(),
  reason: z.enum(REASONS_OUT),
  note,
  allowNegative: z.boolean().default(false),
});
const adjustSchema = z.object({
  productId: objectId,
  quantity: z.number().int().min(-10_000_000).max(10_000_000).refine((n) => n !== 0),
  batchId: objectId.optional(),
  batchNumber,
  expiryDate: dateOnly.optional(),
  reason: z.enum(REASONS_ADJ),
  note,
  allowNegative: z.boolean().default(false),
});

async function run(user: SessionUser, change: Omit<StockChange, 'actor'>, allowNegative = false) {
  if (allowNegative && user.role !== 'admin') throw new HttpError(403, 'forbidden'); // negative stock needs an admin
  const actor = { id: new ObjectId(user.id), name: user.name };
  const tx = await withTx((db, session) => applyStockChange(db, session, { ...change, allowNegative, actor }));
  return { transaction: toTxDto(tx) };
}

export function batchFilter(state: 'all' | 'expiring' | 'expired', days: number, today: Date, productId?: ObjectId): Filter<BatchDoc> {
  const f: Filter<BatchDoc> = { quantityRemaining: { $ne: 0 } };
  if (productId) f.productId = productId;
  if (state === 'expiring') {
    f.quantityRemaining = { $gt: 0 };
    f.expiryDate = { $gte: today, $lte: addDays(today, days) };
  }
  if (state === 'expired') {
    f.quantityRemaining = { $gt: 0 };
    f.expiryDate = { $lt: today };
  }
  return f;
}

export async function batchesWithProduct(filter: Filter<BatchDoc>, skip: number, limit: number) {
  const db = await getDb();
  return db
    .collection<BatchDoc>(C.batches)
    .aggregate<BatchJoined>([
      { $match: filter },
      { $addFields: { _sk: { $ifNull: ['$expiryDate', new Date('9999-12-31T00:00:00Z')] } } },
      { $sort: { _sk: 1, _id: 1 } },
      { $skip: skip },
      { $limit: limit },
      { $lookup: { from: C.products, localField: 'productId', foreignField: '_id', as: 'p' } },
      { $unwind: '$p' },
      { $project: { _sk: 0, 'p.description': 0, 'p.supplier': 0 } },
    ])
    .toArray();
}

const daysQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

export const inventoryRoutes: Route[] = [
  {
    method: 'POST',
    pattern: 'inventory/stock-in',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = stockInSchema.parse(body);
      const r = await run(user!, {
        productId: i.productId,
        type: 'stock_in',
        quantity: i.quantity,
        batchNumber: i.batchNumber,
        expiryDate: i.expiryDate ?? null,
        unitCost: i.unitCost,
        reason: 'stock_in',
        note: i.note,
      });
      res.status(201);
      return r;
    },
  },
  {
    method: 'POST',
    pattern: 'inventory/stock-out',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = stockOutSchema.parse(body);
      const r = await run(
        user!,
        { productId: i.productId, type: 'stock_out', quantity: -i.quantity, batchId: i.batchId, reason: i.reason, note: i.note },
        i.allowNegative,
      );
      res.status(201);
      return r;
    },
  },
  {
    method: 'POST',
    pattern: 'inventory/adjust',
    auth: true,
    handler: async ({ body, user, res }) => {
      const i = adjustSchema.parse(body);
      const r = await run(
        user!,
        {
          productId: i.productId,
          type: 'adjustment',
          quantity: i.quantity,
          batchId: i.batchId,
          batchNumber: i.batchNumber,
          expiryDate: i.expiryDate ?? null,
          reason: i.reason,
          note: i.note,
        },
        i.allowNegative && i.quantity < 0,
      );
      res.status(201);
      return r;
    },
  },
  {
    method: 'GET',
    pattern: 'inventory/transactions',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(
        z.object({ productId: objectId.optional(), type: z.enum(TX_TYPES).optional(), from: dateOnly.optional(), to: dateOnly.optional(), ...pageParams }),
        query,
      );
      const filter: Filter<InventoryTxDoc> = {};
      if (q.productId) filter.productId = q.productId;
      if (q.type) filter.type = q.type;
      if (q.from || q.to) {
        const range: { $gte?: Date; $lt?: Date } = {};
        if (q.from) range.$gte = dhakaDayStart(q.from);
        if (q.to) range.$lt = dhakaDayStart(addDays(q.to, 1));
        filter.createdAt = range;
      }
      const col = (await getDb()).collection<InventoryTxDoc>(C.inventoryTx);
      const [items, total] = await Promise.all([
        col.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        col.countDocuments(filter),
      ]);
      return { items: items.map(toTxDto), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'inventory/batches',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(
        z.object({ productId: objectId.optional(), state: z.enum(['all', 'expiring', 'expired']).default('all'), days: z.coerce.number().int().min(1).max(365).default(30), ...pageParams }),
        query,
      );
      const today = todayDhaka();
      const filter = batchFilter(q.state, q.days, today, q.productId);
      const db = await getDb();
      const [rows, total] = await Promise.all([
        batchesWithProduct(filter, (q.page - 1) * q.pageSize, q.pageSize),
        db.collection<BatchDoc>(C.batches).countDocuments(filter),
      ]);
      return { items: rows.map((b) => toBatchWithProduct(b, today)), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'inventory/summary',
    auth: true,
    handler: async ({ query }) => {
      const { days } = parseQuery(daysQuery, query);
      const today = todayDhaka();
      const db = await getDb();
      const batches = db.collection<BatchDoc>(C.batches);
      const [agg, expiring, expired] = await Promise.all([
        db
          .collection<ProductDoc>(C.products)
          .aggregate<{ products: number; stockValue: number; low: number }>([
            { $match: { status: { $ne: 'archived' } } },
            {
              $group: {
                _id: null,
                products: { $sum: 1 },
                stockValue: { $sum: { $multiply: [{ $max: [0, '$stockQuantity'] }, '$purchasePrice'] } },
                low: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'active'] }, { $lte: ['$stockQuantity', '$minStockLevel'] }] }, 1, 0] } },
              },
            },
          ])
          .toArray(),
        batches.countDocuments(batchFilter('expiring', days, today)),
        batches.countDocuments(batchFilter('expired', days, today)),
      ]);
      const a = agg[0];
      return { days, products: a?.products ?? 0, stockValue: a?.stockValue ?? 0, lowStock: a?.low ?? 0, expiring, expired };
    },
  },
  {
    method: 'GET',
    pattern: 'inventory/alerts',
    auth: true,
    handler: async ({ query }) => {
      const { days } = parseQuery(daysQuery, query);
      const today = todayDhaka();
      const db = await getDb();
      const [low, expiring, expired] = await Promise.all([
        db
          .collection<ProductDoc>(C.products)
          .find({ status: 'active', $expr: { $lte: ['$stockQuantity', '$minStockLevel'] } })
          .sort({ stockQuantity: 1, name: 1 })
          .limit(50)
          .toArray(),
        batchesWithProduct(batchFilter('expiring', days, today), 0, 50),
        batchesWithProduct(batchFilter('expired', days, today), 0, 50),
      ]);
      return {
        days,
        lowStock: low.map(toProductDto),
        expiring: expiring.map((b) => toBatchWithProduct(b, today)),
        expired: expired.map((b) => toBatchWithProduct(b, today)),
      };
    },
  },
];
