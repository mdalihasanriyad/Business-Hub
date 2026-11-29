import type { BatchWithProduct, Product } from './catalog';
import type { Order } from './sales';

export type Basis = 'billable' | 'delivered';
export interface SalesRow {
  orders: number;
  revenue: number;
  delivery: number;
  discount: number;
  cogs: number;
  grossProfit: number;
}
export interface SalesReport {
  from: string;
  to: string;
  granularity: 'day' | 'month' | 'year';
  basis: Basis;
  rows: (SalesRow & { period: string })[];
  totals: SalesRow;
}
export interface ProductSalesReport {
  from: string;
  to: string;
  basis: Basis;
  items: { productId: string; name: string; sku: string; quantity: number; orders: number; revenue: number; cogs: number; profit: number }[];
  totals: { quantity: number; revenue: number; cogs: number; profit: number };
}
export interface InventoryReport {
  items: (Product & { costValue: number; retailValue: number })[];
  totals: { products: number; units: number; costValue: number; retailValue: number; lowStock: number; outOfStock: number };
  total: number;
  page: number;
  pageSize: number;
}
export interface PurchaseReport {
  from: string;
  to: string;
  totals: { count: number; subtotal: number; discount: number; shipping: number; total: number; paid: number; due: number };
  bySupplier: { supplierId: string; name: string; count: number; total: number; paid: number; due: number }[];
  byMonth: { month: string; count: number; total: number; paid: number; due: number }[];
}
export interface ProfitLoss {
  from: string;
  to: string;
  basis: Basis;
  orders: number;
  revenue: number;
  deliveryCharges: number;
  discounts: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number | null;
  expenses: number;
  estimatedNetProfit: number;
  stockPurchased: number;
  expensesByCategory: { categoryId: string; total: number; count: number }[];
  byMonth: { month: string; revenue: number; cogs: number; grossProfit: number; expenses: number; netProfit: number }[];
}
export interface Dashboard {
  today: string;
  expiryDays: number;
  todaySales: { orders: number; total: number };
  orders: { total: number; pending: number; delivered: number; byStatus: Record<string, number> };
  products: { total: number; lowStock: number; expiring: number; expired: number };
  financials: { stockValue: number; monthRevenue: number; monthCogs: number; monthGrossProfit: number; monthExpenses: number; estimatedProfit: number } | null;
  salesChart: { date: string; total: number; orders: number }[];
  recentOrders: Order[];
  lowStock: Product[];
  expiring: BatchWithProduct[];
  expired: BatchWithProduct[];
}
