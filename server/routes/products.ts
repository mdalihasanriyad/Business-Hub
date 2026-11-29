import { ObjectId, type Filter, type Sort } from 'mongodb';
import { z } from 'zod';
import { C, getDb, isDuplicateKey, withTx, type BatchDoc, type InventoryTxDoc, type ProductDoc } from '../db';
import { addDays, todayDhaka } from '../dates';
import { toBatchDto, toProductDto, toTxDto } from '../dto';
import { HttpError, type Route } from '../http';
import { deleteImage, imageExists } from '../images';
import { applyStockChange } from '../inventory';
import { dateOnly, escapeRegex, money, pageParams, parseId, parseQuery, UNITS } from '../validators';

const text = (max: number) => z.string().trim().max(max).default('');
const imageId = z.string().regex(/^[a-f0-9]{24}$/).nullable().optional();

const shape = {
  name: z.string().trim().min(2).max(160),
  sku: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._\-/]+$/)
    .transform((s) => s.toUpperCase()),
  barcode: z.string().trim().max(64).optional(),
  category: text(80),
  brand: text(80),
  supplier: text(120),
  description: text(2000),
  imageId,
  purchasePrice: money,
  sellingPrice: money,
  discount: money.default(0),
  minStockLevel: z.number().int().min(0).max(1_000_000).default(0),
  unit: z.enum(UNITS).default('pcs'),
  status: z.enum(['active', 'inactive', 'archived']).default('active'),
};
const discountOk = (v: { discount: number; sellingPrice: number }) => v.discount <= v.sellingPrice;

const createSchema = z
  .object({
    ...shape,
    openingStock: z.number().int().min(0).max(10_000_000).default(0),
    batchNumber: z.string().trim().max(40).optional(),
    expiryDate: dateOnly.optional(),
  })
  .refine(discountOk, { path: ['discount'], message: 'discount_too_high' });
const updateSchema = z.object(shape).refine(discountOk, { path: ['discount'], message: 'discount_too_high' });

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  brand: z.string().trim().max(80).optional(),
  status: z.enum(['active', 'inactive', 'archived']).optional(),
  stock: z.enum(['in', 'low', 'out']).optional(),
  expiry: z.enum(['soon', 'expired']).optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
  sort: z.enum(['name', 'sku', 'sellingPrice', 'stockQuantity', 'createdAt', 'nearestExpiry']).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  ...pageParams,
});

function mapDuplicate(e: unknown): unknown {
  if (!isDuplicateKey(e)) return e;
  const kp = (e as { keyPattern?: Record<string, number> }).keyPattern;
  return new HttpError(409, kp && 'barcode' in kp ? 'barcode_taken' : 'sku_taken');
}

export const productRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'products/facets',
    auth: true,
    handler: async () => {
      const col = (await getDb()).collection<ProductDoc>(C.products);
      const live = { status: { $ne: 'archived' as const } };
      const [cats, brands] = await Promise.all([col.distinct('category', live), col.distinct('brand', live)]);
      const clean = (a: string[]) => a.filter(Boolean).sort((x, y) => x.localeCompare(y));
      return { categories: clean(cats), brands: clean(brands) };
    },
  },
  {
    method: 'GET',
    pattern: 'products',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(listQuery, query);
      const today = todayDhaka();
      const and: Filter<ProductDoc>[] = [q.status ? { status: q.status } : { status: { $ne: 'archived' } }];
      if (q.q) {
        const rx = { $regex: escapeRegex(q.q), $options: 'i' };
        and.push({ $or: [{ name: rx }, { sku: rx }, { barcode: rx }, { brand: rx }] });
      }
      if (q.category) and.push({ category: q.category });
      if (q.brand) and.push({ brand: q.brand });
      if (q.stock === 'in') and.push({ stockQuantity: { $gt: 0 } });
      if (q.stock === 'out') and.push({ stockQuantity: { $lte: 0 } });
      if (q.stock === 'low') and.push({ $expr: { $lte: ['$stockQuantity', '$minStockLevel'] } });
      if (q.expiry === 'soon') and.push({ nearestExpiry: { $gte: today, $lte: addDays(today, q.days) } });
      if (q.expiry === 'expired') and.push({ nearestExpiry: { $lt: today } });
      const filter: Filter<ProductDoc> = { $and: and };

      const col = (await getDb()).collection<ProductDoc>(C.products);
      const sort: Sort = { [q.sort]: q.dir === 'asc' ? 1 : -1, _id: 1 };
      const [items, total] = await Promise.all([
        col
          .find(filter, { collation: { locale: 'en', strength: 2 } })
          .sort(sort)
          .skip((q.page - 1) * q.pageSize)
          .limit(q.pageSize)
          .toArray(),
        col.countDocuments(filter),
      ]);
      return { items: items.map(toProductDto), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'products/:id',
    auth: true,
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const db = await getDb();
      const p = await db.collection<ProductDoc>(C.products).findOne({ _id: id });
      if (!p) throw new HttpError(404, 'product_not_found');
      const today = todayDhaka();
      const [batches, txs] = await Promise.all([
        db.collection<BatchDoc>(C.batches).find({ productId: id, quantityRemaining: { $ne: 0 } }).toArray(),
        db.collection<InventoryTxDoc>(C.inventoryTx).find({ productId: id }).sort({ createdAt: -1 }).limit(20).toArray(),
      ]);
      batches.sort((a, b) => (a.expiryDate?.getTime() ?? Infinity) - (b.expiryDate?.getTime() ?? Infinity));
      return { product: toProductDto(p), batches: batches.map((b) => toBatchDto(b, today)), transactions: txs.map(toTxDto) };
    },
  },
  {
    method: 'POST',
    pattern: 'products',
    auth: true,
    handler: async ({ body, user, res }) => {
      const input = createSchema.parse(body);
      const actor = { id: new ObjectId(user!.id), name: user!.name };
      const doc = await withTx(async (db, session) => {
        const o = session ? { session } : {};
        const products = db.collection<ProductDoc>(C.products);
        if (input.imageId && !(await imageExists(db, input.imageId))) throw new HttpError(422, 'invalid_image');
        const now = new Date();
        const p: ProductDoc = {
          _id: new ObjectId(),
          name: input.name,
          sku: input.sku,
          barcode: input.barcode || undefined,
          category: input.category,
          brand: input.brand,
          imageId: input.imageId ?? undefined,
          purchasePrice: input.purchasePrice,
          sellingPrice: input.sellingPrice,
          discount: input.discount,
          stockQuantity: 0,
          minStockLevel: input.minStockLevel,
          unit: input.unit,
          nearestExpiry: null,
          supplier: input.supplier,
          description: input.description,
          status: input.status,
          createdAt: now,
          updatedAt: now,
          createdBy: actor.id,
        };
        try {
          await products.insertOne(p, o);
        } catch (e) {
          throw mapDuplicate(e);
        }
        try {
          if (input.openingStock > 0) {
            await applyStockChange(db, session, {
              productId: p._id,
              type: 'opening',
              quantity: input.openingStock,
              batchNumber: input.batchNumber,
              expiryDate: input.expiryDate ?? null,
              unitCost: input.purchasePrice,
              reason: 'opening_stock',
              actor,
            });
          }
        } catch (e) {
          if (!session) await products.deleteOne({ _id: p._id }); // no transaction: undo the half-created product
          throw e;
        }
        return (await products.findOne({ _id: p._id }, o)) as ProductDoc;
      });
      res.status(201);
      return { product: toProductDto(doc) };
    },
  },
  {
    method: 'PUT',
    pattern: 'products/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const input = updateSchema.parse(body);
      const db = await getDb();
      const col = db.collection<ProductDoc>(C.products);
      const existing = await col.findOne({ _id: id });
      if (!existing) throw new HttpError(404, 'product_not_found');
      if (typeof input.imageId === 'string' && input.imageId !== existing.imageId && !(await imageExists(db, input.imageId))) {
        throw new HttpError(422, 'invalid_image');
      }
      // NOTE: stockQuantity / batches are deliberately not editable here — only inventory transactions change stock.
      const $set: Partial<ProductDoc> = {
        name: input.name,
        sku: input.sku,
        category: input.category,
        brand: input.brand,
        supplier: input.supplier,
        description: input.description,
        purchasePrice: input.purchasePrice,
        sellingPrice: input.sellingPrice,
        discount: input.discount,
        minStockLevel: input.minStockLevel,
        unit: input.unit,
        status: input.status,
        updatedAt: new Date(),
      };
      const $unset: Record<string, ''> = {};
      if (input.barcode) $set.barcode = input.barcode;
      else $unset.barcode = '';
      if (input.imageId === null) $unset.imageId = '';
      else if (input.imageId) $set.imageId = input.imageId;
      try {
        await col.updateOne({ _id: id }, Object.keys($unset).length ? { $set, $unset } : { $set });
      } catch (e) {
        throw mapDuplicate(e);
      }
      const replaced = existing.imageId && (input.imageId === null || (input.imageId && input.imageId !== existing.imageId));
      if (replaced && existing.imageId) await deleteImage(db, existing.imageId);
      return { product: toProductDto((await col.findOne({ _id: id })) as ProductDoc) };
    },
  },
  {
    // "Delete" = archive. Products referenced by ledger entries, batches and (later) orders must never vanish.
    method: 'DELETE',
    pattern: 'products/:id',
    auth: true,
    roles: ['admin'],
    handler: async ({ params }) => {
      const id = parseId(params.id);
      const r = await (await getDb())
        .collection<ProductDoc>(C.products)
        .updateOne({ _id: id }, { $set: { status: 'archived', updatedAt: new Date() } });
      if (r.matchedCount !== 1) throw new HttpError(404, 'product_not_found');
      return { ok: true };
    },
  },
];

