export const ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'ready_to_ship', 'shipped', 'delivered', 'cancelled', 'returned'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const SOURCES = ['facebook', 'instagram', 'whatsapp', 'phone', 'manual'] as const;
export type Source = (typeof SOURCES)[number];
export const PAY_METHODS = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'card', 'other'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const ORDER_METHODS = ['cod', ...PAY_METHODS] as const;
export type OrderMethod = (typeof ORDER_METHODS)[number];
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type DeliveryArea = 'inside_dhaka' | 'outside_dhaka';

/** Mirror of the server's workflow; the server remains the authority. */
export const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'ready_to_ship', 'shipped', 'delivered', 'cancelled'],
  processing: ['ready_to_ship', 'shipped', 'delivered', 'cancelled'],
  ready_to_ship: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string;
  district: string;
  notes: string;
  status: 'active' | 'archived';
  dueAmount: number;
  totalPurchase: number;
  createdAt: string;
  updatedAt: string;
}
export interface OrderItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  unitDiscount: number;
  lineTotal: number;
}
export interface Order {
  id: string;
  orderNo: string;
  customerId: string;
  customer: { name: string; phone: string };
  items: OrderItem[];
  subtotal: number;
  itemDiscount: number;
  orderDiscount: number;
  deliveryCharge: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: OrderMethod;
  paymentStatus: PaymentStatus;
  source: Source;
  status: OrderStatus;
  deliveryArea: DeliveryArea;
  deliveryAddress: string;
  notes: string;
  orderDate: string;
  statusHistory: { status: OrderStatus; at: string; byName: string; note: string | null }[];
  createdAt: string;
  updatedAt: string;
  createdByName: string;
}
export interface Payment {
  id: string;
  customerId: string;
  orderId: string | null;
  kind: 'payment' | 'refund';
  amount: number;
  method: PayMethod;
  reference: string;
  note: string;
  receivedAt: string;
  createdByName: string;
  createdAt: string;
}
export interface CustomerFilters {
  q?: string;
  district?: string;
  status?: 'active' | 'archived' | '';
  due?: 'has' | 'none' | 'credit' | '';
  sort: 'name' | 'dueAmount' | 'totalPurchase' | 'createdAt';
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}
export interface OrderFilters {
  q?: string;
  status?: OrderStatus | '';
  source?: Source | '';
  paymentStatus?: PaymentStatus | '';
  customerId?: string;
  from?: string;
  to?: string;
  sort: 'orderDate' | 'createdAt' | 'total' | 'orderNo';
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}
