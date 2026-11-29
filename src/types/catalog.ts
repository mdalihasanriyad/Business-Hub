export const UNITS = ['pcs', 'pack', 'box', 'bottle', 'jar', 'can', 'sachet', 'carton', 'dozen'] as const;
export type Unit = (typeof UNITS)[number];
export type ProductStatus = 'active' | 'inactive' | 'archived';
export type TxType = 'opening' | 'stock_in' | 'stock_out' | 'adjustment' | 'sale' | 'sale_return' | 'purchase' | 'purchase_return' | 'transfer_in' | 'transfer_out';
export type StockKind = 'in' | 'out' | 'adjust';

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  category: string;
  brand: string;
  imageId: string | null;
  purchasePrice: number; // poisha
  sellingPrice: number;
  discount: number;
  stockQuantity: number;
  minStockLevel: number;
  unit: Unit;
  nearestExpiry: string | null;
  supplier: string;
  description: string;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
}
export interface Batch {
  id: string;
  productId: string;
  batchNumber: string;
  expiryDate: string | null;
  quantityRemaining: number;
  receivedAt: string;
  daysLeft: number | null;
}
export interface BatchWithProduct extends Batch {
  product: { id: string; name: string; sku: string; unit: Unit };
}
export interface InvTx {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: TxType;
  quantity: number;
  balanceAfter: number;
  allocations: { batchNumber: string; quantity: number }[];
  unitCost: number | null;
  reason: string | null;
  note: string | null;
  refType: string | null;
  refId: string | null;
  createdByName: string;
  createdAt: string;
}
export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface ProductFilters {
  q?: string;
  category?: string;
  brand?: string;
  status?: ProductStatus | '';
  stock?: 'in' | 'low' | 'out' | '';
  expiry?: 'soon' | 'expired' | '';
  days?: number;
  sort: 'name' | 'sku' | 'sellingPrice' | 'stockQuantity' | 'createdAt' | 'nearestExpiry';
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}
