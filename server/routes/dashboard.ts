import { C, getDb, type BatchDoc, type ExpenseDoc, type OrderDoc, type ProductDoc } from '../db';
import { addDays, isoDay, todayDhaka } from '../dates';
import { toOrderDto, toBatchWithProduct, toProductDto } from '../dto';
import type { Route } from '../http';
import { getSettings } from '../settings';
import { batchFilter, batchesWithProduct } from './inventory';

const BILLABLE = ['confirmed', 'processing', 'ready_to_ship', 'shipped', 'delivered'];
const COGS = { $reduce: { input: '$items', initialValue: 0, in: { $add: ['$$value', { $multiply: ['$$this.unitCost', '$$this.quantity'] }] } } };

export const dashboardRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'dashboard',
    auth: true,
    handler: async ({ user }) => {
      const isAdmin = user!.role === 'admin';
      const db = await getDb();
      const days = (await getSettings(db)).stock.expiryAlertDays;
      const today = todayDhaka();
      const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      const chartFrom = addDays(today, -29);
      const orders = db.collection<OrderDoc>(C.orders);
      const products = db.collection<ProductDoc>(C.products);
      const batches = db.collection<BatchDoc>(C.batches);
      const live = { status: { $ne: 'archived' as const } };
      const lowFilter = { status: 'active' as const, $expr: { $lte: ['$stockQuantity', '$minStockLevel'] } };
      const monthMatch = { status: { $in: BILLABLE }, orderDate: { $gte: monthStart, $lt: addDays(today, 1) } };

      const [todayAgg, statusAgg, chartAgg, recent, productCount, lowCount, low, expiringCount, expiredCount, expiring, expired, monthAgg, expAgg, stockAgg] = await Promise.all([
        orders.aggregate<{ _id: null; orders: number; total: number }>([{ $match: { status: { $in: BILLABLE }, orderDate: today } }, { $group: { _id: null, orders: { $sum: 1 }, total: { $sum: '$total' } } }]).toArray(),
        orders.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
        orders
          .aggregate<{ _id: string; orders: number; total: number }>([
            { $match: { status: { $in: BILLABLE }, orderDate: { $gte: chartFrom, $lt: addDays(today, 1) } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$orderDate' } }, orders: { $sum: 1 }, total: { $sum: '$total' } } },
          ])
          .toArray(),
        orders.find({}).sort({ createdAt: -1 }).limit(8).toArray(),
        products.countDocuments(live),
        products.countDocuments(lowFilter),
        products.find(lowFilter).sort({ stockQuantity: 1, name: 1 }).limit(6).toArray(),
        batches.countDocuments(batchFilter('expiring', days, today)),
        batches.countDocuments(batchFilter('expired', days, today)),
        batchesWithProduct(batchFilter('expiring', days, today), 0, 5),
        batchesWithProduct(batchFilter('expired', days, today), 0, 5),
        isAdmin
          ? orders.aggregate<{ _id: null; revenue: number; cogs: number }>([{ $match: monthMatch }, { $group: { _id: null, revenue: { $sum: '$total' }, cogs: { $sum: COGS } } }]).toArray()
          : Promise.resolve([]),
        isAdmin
          ? db.collection<ExpenseDoc>(C.expenses).aggregate<{ _id: null; total: number }>([{ $match: { voided: false, expenseDate: { $gte: monthStart, $lt: addDays(today, 1) } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]).toArray()
          : Promise.resolve([]),
        isAdmin
          ? products.aggregate<{ _id: null; value: number }>([{ $match: live }, { $group: { _id: null, value: { $sum: { $multiply: [{ $max: [0, '$stockQuantity'] }, '$purchasePrice'] } } } }]).toArray()
          : Promise.resolve([]),
      ]);

      const byDay = new Map(chartAgg.map((c) => [c._id, c]));
      const salesChart = Array.from({ length: 30 }, (_, i) => {
        const date = isoDay(addDays(chartFrom, i));
        const c = byDay.get(date);
        return { date, total: c?.total ?? 0, orders: c?.orders ?? 0 };
      });
      const byStatus = Object.fromEntries(statusAgg.map((s) => [s._id, s.n]));
      const revenue = monthAgg[0]?.revenue ?? 0;
      const cogs = monthAgg[0]?.cogs ?? 0;
      const monthExpenses = expAgg[0]?.total ?? 0;

      return {
        today: isoDay(today),
        expiryDays: days,
        todaySales: { orders: todayAgg[0]?.orders ?? 0, total: todayAgg[0]?.total ?? 0 },
        orders: { total: statusAgg.reduce((s, x) => s + x.n, 0), pending: byStatus.pending ?? 0, delivered: byStatus.delivered ?? 0, byStatus },
        products: { total: productCount, lowStock: lowCount, expiring: expiringCount, expired: expiredCount },
        // cost, expense and profit figures are admin-only
        financials: isAdmin
          ? { stockValue: stockAgg[0]?.value ?? 0, monthRevenue: revenue, monthCogs: cogs, monthGrossProfit: revenue - cogs, monthExpenses, estimatedProfit: revenue - cogs - monthExpenses }
          : null,
        salesChart,
        recentOrders: recent.map(toOrderDto),
        lowStock: low.map(toProductDto),
        expiring: expiring.map((b) => toBatchWithProduct(b, today)),
        expired: expired.map((b) => toBatchWithProduct(b, today)),
      };
    },
  },
];
