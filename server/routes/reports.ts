import type { ObjectId } from 'mongodb';
import { z } from 'zod';
import { C, getDb, type ExpenseDoc, type OrderDoc, type ProductDoc, type PurchaseDoc } from '../db';
import { addDays, isoDay, todayDhaka } from '../dates';
import { toProductDto } from '../dto';
import { HttpError, type Route } from '../http';
import { dateOnly, objectId, pageParams, parseQuery } from '../validators';

/**
 * Definitions (also shown on the Reports page):
 *  Revenue         = Σ order totals (goods after discounts + delivery charges) of counted orders
 *  Cost of goods   = Σ unit cost snapshot × quantity of those orders
 *  Gross profit    = Revenue − Cost of goods
 *  Expenses        = Σ non-voided expenses in the period (purchases are NOT expenses; their cost reaches profit via COGS)
 *  Est. net profit = Gross profit − Expenses
 * "Counted orders" = confirmed … delivered by order date (basis "billable", default) or delivered only.
 */
const BILLABLE = ['confirmed', 'processing', 'ready_to_ship', 'shipped', 'delivered'];
const basis = z.enum(['billable', 'delivered']).default('billable');

const COGS = { $reduce: { input: '$items', initialValue: 0, in: { $add: ['$$value', { $multiply: ['$$this.unitCost', '$$this.quantity'] }] } } };
const salesMatch = (from: Date, to: Date, b: 'billable' | 'delivered') => ({
  status: b === 'delivered' ? 'delivered' : { $in: BILLABLE },
  orderDate: { $gte: from, $lt: addDays(to, 1) },
});
const salesGroup = (id: unknown) => ({
  $group: {
    _id: id,
    orders: { $sum: 1 },
    revenue: { $sum: '$total' },
    delivery: { $sum: '$deliveryCharge' },
    discount: { $sum: { $add: ['$itemDiscount', '$orderDiscount'] } },
    cogs: { $sum: COGS },
  },
});
interface SalesRow {
  _id: string;
  orders: number;
  revenue: number;
  delivery: number;
  discount: number;
  cogs: number;
}
const withProfit = (r: Omit<SalesRow, '_id'>) => ({ ...r, grossProfit: r.revenue - r.cogs });
const sumRows = (rows: Omit<SalesRow, '_id'>[]) =>
  withProfit(rows.reduce((a, r) => ({ orders: a.orders + r.orders, revenue: a.revenue + r.revenue, delivery: a.delivery + r.delivery, discount: a.discount + r.discount, cogs: a.cogs + r.cogs }), { orders: 0, revenue: 0, delivery: 0, discount: 0, cogs: 0 }));

function range(q: { from?: Date; to?: Date }, defaultFrom: (t: Date) => Date) {
  const today = todayDhaka();
  const from = q.from ?? defaultFrom(today);
  const to = q.to ?? today;
  if (from.getTime() > to.getTime()) throw new HttpError(422, 'validation_failed');
  return { from, to };
}
const monthStart = (t: Date) => new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1));
const rq = { from: dateOnly.optional(), to: dateOnly.optional(), basis };

export const reportRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'reports/sales',
    auth: true,
    roles: ['admin'],
    handler: async ({ query }) => {
      const q = parseQuery(z.object({ ...rq, granularity: z.enum(['day', 'month', 'year']).default('day') }), query);
      const { from, to } = range(q, (t) =>
        q.granularity === 'day' ? monthStart(t) : q.granularity === 'month' ? new Date(Date.UTC(t.getUTCFullYear(), 0, 1)) : new Date(Date.UTC(t.getUTCFullYear() - 4, 0, 1)),
      );
      const format = q.granularity === 'day' ? '%Y-%m-%d' : q.granularity === 'month' ? '%Y-%m' : '%Y';
      // orderDate is stored as the Dhaka calendar date at UTC midnight, so UTC bucketing is exact
      const rows = await (await getDb())
        .collection<OrderDoc>(C.orders)
        .aggregate<SalesRow>([{ $match: salesMatch(from, to, q.basis) }, salesGroup({ $dateToString: { format, date: '$orderDate' } }), { $sort: { _id: 1 } }])
        .toArray();
      return {
        from: isoDay(from),
        to: isoDay(to),
        granularity: q.granularity,
        basis: q.basis,
        rows: rows.map(({ _id, ...r }) => ({ period: _id, ...withProfit(r) })),
        totals: sumRows(rows),
      };
    },
  },
  {
    method: 'GET',
    pattern: 'reports/products',
    auth: true,
    roles: ['admin'],
    handler: async ({ query }) => {
      const q = parseQuery(z.object({ ...rq, sort: z.enum(['revenue', 'quantity', 'profit']).default('revenue') }), query);
      const { from, to } = range(q, monthStart);
      const rows = await (await getDb())
        .collection<OrderDoc>(C.orders)
        .aggregate<{ _id: ObjectId; name: string; sku: string; quantity: number; revenue: number; cogs: number; orders: string[] }>([
          { $match: salesMatch(from, to, q.basis) },
          { $unwind: '$items' },
          {
            $group: {
              _id: '$items.productId',
              name: { $first: '$items.name' },
              sku: { $first: '$items.sku' },
              quantity: { $sum: '$items.quantity' },
              revenue: { $sum: { $multiply: [{ $subtract: ['$items.unitPrice', '$items.unitDiscount'] }, '$items.quantity'] } },
              cogs: { $sum: { $multiply: ['$items.unitCost', '$items.quantity'] } },
              orders: { $addToSet: '$_id' },
            },
          },
        ])
        .toArray();
      const items = rows
        .map((r) => ({ productId: r._id.toHexString(), name: r.name, sku: r.sku, quantity: r.quantity, orders: r.orders.length, revenue: r.revenue, cogs: r.cogs, profit: r.revenue - r.cogs }))
        .sort((a, b) => (q.sort === 'quantity' ? b.quantity - a.quantity : q.sort === 'profit' ? b.profit - a.profit : b.revenue - a.revenue));
      return {
        from: isoDay(from),
        to: isoDay(to),
        basis: q.basis,
        items: items.slice(0, 500),
        totals: items.reduce((a, r) => ({ quantity: a.quantity + r.quantity, revenue: a.revenue + r.revenue, cogs: a.cogs + r.cogs, profit: a.profit + r.profit }), { quantity: 0, revenue: 0, cogs: 0, profit: 0 }),
      };
    },
  },
  {
    // Point-in-time stock valuation (not date-ranged).
    method: 'GET',
    pattern: 'reports/inventory',
    auth: true,
    roles: ['admin'],
    handler: async ({ query }) => {
      const q = parseQuery(
        z.object({ category: z.string().trim().max(80).optional(), stock: z.enum(['all', 'low', 'out']).default('all'), sort: z.enum(['costValue', 'stock', 'name']).default('costValue'), ...pageParams }),
        query,
      );
      const match: Record<string, unknown> = { status: { $ne: 'archived' } };
      if (q.category) match.category = q.category;
      if (q.stock === 'low') match.$expr = { $lte: ['$stockQuantity', '$minStockLevel'] };
      if (q.stock === 'out') match.stockQuantity = { $lte: 0 };
      const positive = { $max: [0, '$stockQuantity'] };
      const [res] = await (await getDb())
        .collection<ProductDoc>(C.products)
        .aggregate<{ rows: (ProductDoc & { costValue: number; retailValue: number })[]; totals: { _id: null; products: number; units: number; costValue: number; retailValue: number; low: number; out: number }[] }>([
          { $match: match },
          { $addFields: { costValue: { $multiply: [positive, '$purchasePrice'] }, retailValue: { $multiply: [positive, '$sellingPrice'] } } },
          {
            $facet: {
              rows: [{ $sort: q.sort === 'name' ? { name: 1 } : q.sort === 'stock' ? { stockQuantity: -1, name: 1 } : { costValue: -1, name: 1 } }, { $skip: (q.page - 1) * q.pageSize }, { $limit: q.pageSize }],
              totals: [
                {
                  $group: {
                    _id: null,
                    products: { $sum: 1 },
                    units: { $sum: positive },
                    costValue: { $sum: '$costValue' },
                    retailValue: { $sum: '$retailValue' },
                    low: { $sum: { $cond: [{ $lte: ['$stockQuantity', '$minStockLevel'] }, 1, 0] } },
                    out: { $sum: { $cond: [{ $lte: ['$stockQuantity', 0] }, 1, 0] } },
                  },
                },
              ],
            },
          },
        ])
        .toArray();
      const t = res?.totals[0];
      return {
        items: (res?.rows ?? []).map((r) => ({ ...toProductDto(r), costValue: r.costValue, retailValue: r.retailValue })),
        totals: { products: t?.products ?? 0, units: t?.units ?? 0, costValue: t?.costValue ?? 0, retailValue: t?.retailValue ?? 0, lowStock: t?.low ?? 0, outOfStock: t?.out ?? 0 },
        total: t?.products ?? 0,
        page: q.page,
        pageSize: q.pageSize,
      };
    },
  },
  {
    method: 'GET',
    pattern: 'reports/purchases',
    auth: true,
    roles: ['admin'],
    handler: async ({ query }) => {
      const q = parseQuery(z.object({ from: dateOnly.optional(), to: dateOnly.optional(), supplierId: objectId.optional() }), query);
      const { from, to } = range(q, monthStart);
      const match: Record<string, unknown> = { status: 'received', purchaseDate: { $gte: from, $lt: addDays(to, 1) } };
      if (q.supplierId) match.supplierId = q.supplierId;
      const sums = { count: { $sum: 1 }, subtotal: { $sum: '$subtotal' }, discount: { $sum: '$discount' }, shipping: { $sum: '$shippingCost' }, total: { $sum: '$total' }, paid: { $sum: '$paidAmount' } };
      type Sums = { count: number; subtotal: number; discount: number; shipping: number; total: number; paid: number };
      const col = (await getDb()).collection<PurchaseDoc>(C.purchases);
      const [bySupplier, byMonth] = await Promise.all([
        col.aggregate<Sums & { _id: ObjectId; name: string }>([{ $match: match }, { $group: { _id: '$supplierId', name: { $first: '$supplier.name' }, ...sums } }, { $sort: { total: -1 } }]).toArray(),
        col.aggregate<Sums & { _id: string }>([{ $match: match }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$purchaseDate' } }, ...sums } }, { $sort: { _id: 1 } }]).toArray(),
      ]);
      const z0: Sums = { count: 0, subtotal: 0, discount: 0, shipping: 0, total: 0, paid: 0 };
      const totals = bySupplier.reduce((a, r) => ({ count: a.count + r.count, subtotal: a.subtotal + r.subtotal, discount: a.discount + r.discount, shipping: a.shipping + r.shipping, total: a.total + r.total, paid: a.paid + r.paid }), z0);
      return {
        from: isoDay(from),
        to: isoDay(to),
        totals: { ...totals, due: totals.total - totals.paid },
        bySupplier: bySupplier.map((r) => ({ supplierId: r._id.toHexString(), name: r.name, count: r.count, total: r.total, paid: r.paid, due: r.total - r.paid })),
        byMonth: byMonth.map((r) => ({ month: r._id, count: r.count, total: r.total, paid: r.paid, due: r.total - r.paid })),
      };
    },
  },
  {
    method: 'GET',
    pattern: 'reports/profit-loss',
    auth: true,
    roles: ['admin'],
    handler: async ({ query }) => {
      const q = parseQuery(z.object(rq), query);
      const { from, to } = range(q, monthStart);
      const db = await getDb();
      const expMatch = { voided: false, expenseDate: { $gte: from, $lt: addDays(to, 1) } };
      const [sales, expByMonth, expByCategory, purchased] = await Promise.all([
        db.collection<OrderDoc>(C.orders).aggregate<SalesRow>([{ $match: salesMatch(from, to, q.basis) }, salesGroup({ $dateToString: { format: '%Y-%m', date: '$orderDate' } })]).toArray(),
        db.collection<ExpenseDoc>(C.expenses).aggregate<{ _id: string; total: number }>([{ $match: expMatch }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$expenseDate' } }, total: { $sum: '$amount' } } }]).toArray(),
        db.collection<ExpenseDoc>(C.expenses).aggregate<{ _id: ObjectId; total: number; count: number }>([{ $match: expMatch }, { $group: { _id: '$categoryId', total: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { total: -1 } }]).toArray(),
        db.collection<PurchaseDoc>(C.purchases).aggregate<{ _id: null; total: number }>([{ $match: { status: 'received', purchaseDate: { $gte: from, $lt: addDays(to, 1) } } }, { $group: { _id: null, total: { $sum: '$total' } } }]).toArray(),
      ]);
      const t = sumRows(sales);
      const expenses = expByCategory.reduce((s, c) => s + c.total, 0);
      const months = Array.from(new Set([...sales.map((s) => s._id), ...expByMonth.map((e) => e._id)])).sort();
      return {
        from: isoDay(from),
        to: isoDay(to),
        basis: q.basis,
        orders: t.orders,
        revenue: t.revenue,
        deliveryCharges: t.delivery,
        discounts: t.discount,
        cogs: t.cogs,
        grossProfit: t.grossProfit,
        grossMarginPct: t.revenue > 0 ? Math.round((t.grossProfit / t.revenue) * 1000) / 10 : null,
        expenses,
        estimatedNetProfit: t.grossProfit - expenses,
        stockPurchased: purchased[0]?.total ?? 0, // information only: inventory spend, not an expense
        expensesByCategory: expByCategory.map((c) => ({ categoryId: c._id.toHexString(), total: c.total, count: c.count })),
        byMonth: months.map((m) => {
          const s = sales.find((x) => x._id === m);
          const e = expByMonth.find((x) => x._id === m)?.total ?? 0;
          const revenue = s?.revenue ?? 0;
          const cogs = s?.cogs ?? 0;
          return { month: m, revenue, cogs, grossProfit: revenue - cogs, expenses: e, netProfit: revenue - cogs - e };
        }),
      };
    },
  },
];
