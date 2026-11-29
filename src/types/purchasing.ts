import type { PayMethod, PaymentStatus } from './sales';

export const PURCHASE_STATUSES = ['draft', 'received', 'cancelled'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
/** Mirror of the server's workflow; the server remains the authority. */
export const NEXT_PURCHASE: Record<PurchaseStatus, PurchaseStatus[]> = { draft: ['received', 'cancelled'], received: ['cancelled'], cancelled: [] };

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string | null;
  address: string;
  notes: string;
  status: 'active' | 'archived';
  payableAmount: number;
  totalPurchased: number;
  createdAt: string;
  updatedAt: string;
}
export interface PurchaseItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  batchNumber: string;
  expiryDate: string | null;
}
export interface Purchase {
  id: string;
  purchaseNo: string;
  supplierId: string;
  supplier: { name: string; phone: string };
  invoiceNo: string;
  items: PurchaseItem[];
  subtotal: number;
  discount: number;
  shippingCost: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PayMethod;
  paymentStatus: PaymentStatus;
  status: PurchaseStatus;
  updateCost: boolean;
  notes: string;
  purchaseDate: string;
  receivedAt: string | null;
  statusHistory: { status: PurchaseStatus; at: string; byName: string; note: string | null }[];
  createdAt: string;
  updatedAt: string;
  createdByName: string;
}
export interface SupplierPayment {
  id: string;
  supplierId: string;
  purchaseId: string | null;
  kind: 'payment' | 'refund';
  amount: number;
  method: PayMethod;
  reference: string;
  note: string;
  paidAt: string;
  createdByName: string;
  createdAt: string;
}
export interface ExpenseCategory {
  id: string;
  name: string;
  nameBn: string;
  isActive: boolean;
}
export interface Expense {
  id: string;
  categoryId: string;
  amount: number;
  expenseDate: string;
  description: string;
  paymentMethod: PayMethod;
  reference: string;
  voided: boolean;
  createdByName: string;
  createdAt: string;
}
export interface ExpenseSummary {
  from: string;
  to: string;
  total: number;
  count: number;
  byCategory: { categoryId: string; total: number; count: number }[];
  byMonth: { month: string; total: number; count: number }[];
}
export interface SupplierFilters {
  q?: string;
  status?: 'active' | 'archived' | '';
  due?: 'has' | 'none' | 'credit' | '';
  sort: 'name' | 'payableAmount' | 'totalPurchased' | 'createdAt';
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}
export interface PurchaseFilters {
  q?: string;
  status?: PurchaseStatus | '';
  paymentStatus?: PaymentStatus | '';
  supplierId?: string;
  from?: string;
  to?: string;
  sort: 'purchaseDate' | 'createdAt' | 'total' | 'purchaseNo';
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}
export interface ExpenseFilters {
  q?: string;
  categoryId?: string;
  method?: PayMethod | '';
  from?: string;
  to?: string;
  voided?: 'no' | 'yes';
  sort: 'expenseDate' | 'amount' | 'createdAt';
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}
