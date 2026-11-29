import { MongoClient, type ClientSession, type Db, type ObjectId } from 'mongodb';
import { env } from './env';

export interface UserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: 'admin' | 'staff';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
}
export interface SessionDoc {
  _id: ObjectId;
  tokenHash: string;
  userId: ObjectId;
  createdAt: Date;
  expiresAt: Date;
  ip: string;
  userAgent: string;
}
export interface RateLimitDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}
export interface MetaDoc {
  _id: string;
  createdAt: Date;
}

export type ProductStatus = 'active' | 'inactive' | 'archived';
export interface ProductDoc {
  _id: ObjectId;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  brand: string;
  imageId?: string; // GridFS file id (hex)
  purchasePrice: number; // integer poisha (BDT x 100)
  sellingPrice: number;
  discount: number; // fixed amount per unit, poisha
  /** Denormalised total. Changed ONLY by applyStockChange() so it always matches the ledger. */
  stockQuantity: number;
  minStockLevel: number;
  unit: string;
  nearestExpiry?: Date | null; // earliest expiry among batches with stock left
  supplier: string;
  description: string;
  status: ProductStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
}
export interface BatchDoc {
  _id: ObjectId;
  productId: ObjectId;
  batchNumber: string;
  expiryDate: Date | null;
  quantityRemaining: number;
  receivedAt: Date;
  unitCost?: number;
}
export type TxType = 'opening' | 'stock_in' | 'stock_out' | 'adjustment' | 'sale' | 'sale_return' | 'purchase' | 'purchase_return' | 'transfer_in' | 'transfer_out';
export interface InventoryTxDoc {
  _id: ObjectId;
  productId: ObjectId;
  productName: string;
  sku: string;
  type: TxType;
  quantity: number; // signed
  balanceAfter: number;
  allocations: { batchId: ObjectId; batchNumber: string; quantity: number }[];
  unitCost?: number;
  reason?: string;
  note?: string;
  refType?: string; // later phases: 'order' | 'purchase'
  refId?: ObjectId;
  locationId: string; // transfer-ready: single 'main' location for now
  createdBy: ObjectId;
  createdByName: string;
  createdAt: Date;
}

export const C = {
  users: 'users',
  sessions: 'sessions',
  rateLimits: 'rate_limits',
  meta: 'meta',
  products: 'products',
  batches: 'stock_batches',
  inventoryTx: 'inventory_transactions',
  customers: 'customers',
  orders: 'orders',
  payments: 'payments',
  counters: 'counters',
  suppliers: 'suppliers',
  purchases: 'purchases',
  supplierPayments: 'supplier_payments',
  expenseCategories: 'expense_categories',
  expenses: 'expenses',
  settings: 'settings',
  metaConnections: 'meta_connections',
  metaAssets: 'meta_assets',
  metaOauthStates: 'meta_oauth_states',
  metaEvents: 'meta_events',
  socialPosts: 'social_posts',
} as const;

/** The Facebook user who authorised the app. Their long-lived token is encrypted (AES-256-GCM) at rest. */
export interface MetaConnectionDoc {
  _id: ObjectId;
  fbUserId: string;
  name: string;
  tokenEnc: string;
  tokenExpiresAt: Date | null;
  dataAccessExpiresAt: Date | null;
  grantedScopes: string[];
  connectedBy: ObjectId;
  connectedAt: Date;
  updatedAt: Date;
}
/** A connected Facebook Page, or an Instagram professional account linked to one (it uses its Page's token). */
export interface MetaAssetDoc {
  _id: ObjectId;
  kind: 'page' | 'instagram';
  metaId: string;
  connectionId: ObjectId;
  name: string;
  username?: string;
  category?: string;
  pictureUrl?: string;
  parentMetaId?: string; // instagram → its Facebook Page id
  tokenEnc?: string; // page access token (pages only)
  tasks: string[];
  status: 'active' | 'needs_reauth';
  lastError?: string;
  lastCheckedAt: Date;
  connectedBy: ObjectId;
  connectedAt: Date;
  updatedAt: Date;
}
export interface MetaOauthStateDoc {
  _id: string; // sha256 of the state value (the raw value only ever lives in the browser redirect)
  userId: ObjectId;
  redirectUri: string;
  expiresAt: Date;
}
export interface SocialTarget {
  assetId: ObjectId;
  kind: 'page' | 'instagram';
  metaId: string;
  name: string;
  username?: string;
  status: 'pending' | 'publishing' | 'published' | 'failed';
  externalId?: string;
  permalink?: string;
  error?: string;
  attempts: number;
  publishedAt?: Date;
}
export type SocialStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'partial' | 'failed';
export interface SocialPostDoc {
  _id: ObjectId;
  status: SocialStatus;
  text: string;
  instagramText?: string; // optional caption override for Instagram
  link?: string;
  mediaIds: string[]; // JPEG files in GridFS (bucket product_images, purpose 'post')
  scheduledAt?: Date;
  targets: SocialTarget[];
  lockedAt?: Date;
  createdBy: ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
  publishedAt?: Date;
}
export interface MetaEventDoc {
  _id: ObjectId;
  dedupeKey: string;
  object: string;
  payload: unknown;
  receivedAt: Date;
  status: 'new' | 'processed' | 'ignored';
  expiresAt: Date;
}

/** Singleton document (_id 'app'). Missing fields fall back to DEFAULT_SETTINGS (server/settings.ts). */
export interface SettingsDoc {
  _id: string;
  business?: { name: string; address: string; phone: string; email: string; invoiceFooter: string };
  currency?: { code: string; symbol: string };
  delivery?: { insideDhaka: number; outsideDhaka: number }; // poisha
  stock?: { defaultMinStock: number; expiryAlertDays: number };
  language?: { default: 'bn' | 'en' };
  updatedAt?: Date;
  updatedBy?: ObjectId;
}

export interface SupplierDoc {
  _id: ObjectId;
  name: string;
  nameKey: string; // lower-cased name, unique
  contactPerson: string;
  phone: string;
  email?: string;
  address: string;
  notes: string;
  status: 'active' | 'archived';
  /** Poisha WE owe the supplier (negative = prepaid/credit with them). */
  payableAmount: number;
  /** Poisha value of received purchases. */
  totalPurchased: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
}
export type PurchaseStatus = 'draft' | 'received' | 'cancelled';
export interface PurchaseItem {
  productId: ObjectId;
  name: string;
  sku: string;
  unit: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  batchNumber: string;
  expiryDate: Date | null;
}
export interface PurchaseDoc {
  _id: ObjectId;
  purchaseNo: string;
  supplierId: ObjectId;
  supplier: { name: string; phone: string };
  invoiceNo: string; // the supplier's own invoice reference
  items: PurchaseItem[];
  subtotal: number;
  discount: number;
  shippingCost: number;
  total: number;
  paidAmount: number;
  paymentMethod: string;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  status: PurchaseStatus;
  /** True while this purchase's stock is in inventory — guard for exactly-once receipt/reversal. */
  stockReceived: boolean;
  updateCost: boolean;
  notes: string;
  purchaseDate: Date;
  receivedAt?: Date;
  statusHistory: { status: PurchaseStatus; at: Date; by: ObjectId; byName: string; note?: string }[];
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
  createdByName: string;
}
export interface SupplierPaymentDoc {
  _id: ObjectId;
  supplierId: ObjectId;
  purchaseId?: ObjectId;
  kind: 'payment' | 'refund'; // payment = we paid them; refund = they paid us back
  amount: number;
  method: string;
  reference: string;
  note: string;
  paidAt: Date;
  createdBy: ObjectId;
  createdByName: string;
  createdAt: Date;
}
export interface ExpenseCategoryDoc {
  _id: ObjectId;
  name: string;
  nameKey: string;
  nameBn: string;
  isActive: boolean;
  createdAt: Date;
}
export interface ExpenseDoc {
  _id: ObjectId;
  categoryId: ObjectId;
  amount: number;
  expenseDate: Date;
  description: string;
  paymentMethod: string;
  reference: string;
  voided: boolean;
  voidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
  createdByName: string;
}

export interface CustomerDoc {
  _id: ObjectId;
  name: string;
  phone: string; // normalised BD mobile, e.g. 01712345678
  email?: string;
  address: string;
  district: string;
  notes: string;
  status: 'active' | 'archived';
  /** Poisha owed by the customer (negative = credit). Changed only together with an order status change or payment. */
  dueAmount: number;
  /** Poisha value of delivered orders. */
  totalPurchase: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
}
export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'ready_to_ship' | 'shipped' | 'delivered' | 'cancelled' | 'returned';
export interface OrderItem {
  productId: ObjectId;
  name: string;
  sku: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  unitDiscount: number;
  unitCost: number; // purchase price snapshot, for profit reports
  lineTotal: number;
}
export interface OrderDoc {
  _id: ObjectId;
  orderNo: string;
  customerId: ObjectId;
  customer: { name: string; phone: string };
  items: OrderItem[];
  subtotal: number; // gross, before any discount
  itemDiscount: number;
  orderDiscount: number;
  deliveryCharge: number;
  total: number;
  paidAmount: number;
  paymentMethod: string;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  source: string;
  status: OrderStatus;
  /** True while this order's stock is deducted. The guard that makes deduction/restoration happen exactly once. */
  stockDeducted: boolean;
  deliveryArea: 'inside_dhaka' | 'outside_dhaka';
  deliveryAddress: string;
  notes: string;
  orderDate: Date;
  statusHistory: { status: OrderStatus; at: Date; by: ObjectId; byName: string; note?: string }[];
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
  createdByName: string;
}
export interface PaymentDoc {
  _id: ObjectId;
  customerId: ObjectId;
  orderId?: ObjectId;
  kind: 'payment' | 'refund';
  amount: number; // positive poisha
  method: string;
  reference: string;
  note: string;
  receivedAt: Date;
  createdBy: ObjectId;
  createdByName: string;
  createdAt: Date;
}

// Reused across warm invocations of the same serverless instance.
const g = globalThis as unknown as { __bfgClient?: Promise<MongoClient>; __bfgIndexes?: Promise<void> };

function client(): Promise<MongoClient> {
  if (!g.__bfgClient) {
    const c = new MongoClient(env().MONGODB_URI, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 8000,
      appName: 'baby-food-gallery-hub',
      ignoreUndefined: true,
    });
    g.__bfgClient = c.connect().catch((e) => {
      g.__bfgClient = undefined;
      throw e;
    });
  }
  return g.__bfgClient;
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(C.users).createIndex({ email: 1 }, { unique: true }),
    db.collection(C.sessions).createIndex({ tokenHash: 1 }, { unique: true }),
    db.collection(C.sessions).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection(C.sessions).createIndex({ userId: 1 }),
    db.collection(C.rateLimits).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection(C.products).createIndex({ sku: 1 }, { unique: true }),
    db.collection(C.products).createIndex(
      { barcode: 1 },
      { unique: true, partialFilterExpression: { barcode: { $type: 'string' } } },
    ),
    db.collection(C.products).createIndex({ status: 1, createdAt: -1 }),
    db.collection(C.products).createIndex({ category: 1 }),
    db.collection(C.products).createIndex({ brand: 1 }),
    db.collection(C.products).createIndex({ nearestExpiry: 1 }),
    db.collection(C.batches).createIndex({ productId: 1, batchNumber: 1 }, { unique: true }),
    db.collection(C.batches).createIndex({ expiryDate: 1, quantityRemaining: 1 }),
    db.collection(C.inventoryTx).createIndex({ productId: 1, createdAt: -1 }),
    db.collection(C.inventoryTx).createIndex({ createdAt: -1 }),
    db.collection(C.inventoryTx).createIndex({ type: 1, createdAt: -1 }),
    db.collection(C.inventoryTx).createIndex({ refType: 1, refId: 1 }),
    // Belt and braces against duplicate stock movements for the same order line.
    db.collection(C.inventoryTx).createIndex(
      { refType: 1, refId: 1, productId: 1, type: 1 },
      { unique: true, partialFilterExpression: { refType: { $type: 'string' } } },
    ),
    db.collection(C.customers).createIndex({ phone: 1 }, { unique: true }),
    db.collection(C.customers).createIndex({ status: 1, createdAt: -1 }),
    db.collection(C.customers).createIndex({ district: 1 }),
    db.collection(C.customers).createIndex({ dueAmount: 1 }),
    db.collection(C.orders).createIndex({ orderNo: 1 }, { unique: true }),
    db.collection(C.orders).createIndex({ status: 1, createdAt: -1 }),
    db.collection(C.orders).createIndex({ customerId: 1, createdAt: -1 }),
    db.collection(C.orders).createIndex({ orderDate: -1 }),
    db.collection(C.orders).createIndex({ source: 1 }),
    db.collection(C.orders).createIndex({ paymentStatus: 1 }),
    db.collection(C.payments).createIndex({ customerId: 1, receivedAt: -1 }),
    db.collection(C.payments).createIndex({ orderId: 1 }),
    db.collection(C.suppliers).createIndex({ nameKey: 1 }, { unique: true }),
    db.collection(C.suppliers).createIndex({ status: 1, createdAt: -1 }),
    db.collection(C.suppliers).createIndex({ payableAmount: 1 }),
    db.collection(C.purchases).createIndex({ purchaseNo: 1 }, { unique: true }),
    db.collection(C.purchases).createIndex({ status: 1, createdAt: -1 }),
    db.collection(C.purchases).createIndex({ supplierId: 1, createdAt: -1 }),
    db.collection(C.purchases).createIndex({ purchaseDate: -1 }),
    db.collection(C.purchases).createIndex({ paymentStatus: 1 }),
    db.collection(C.supplierPayments).createIndex({ supplierId: 1, paidAt: -1 }),
    db.collection(C.supplierPayments).createIndex({ purchaseId: 1 }),
    db.collection(C.expenseCategories).createIndex({ nameKey: 1 }, { unique: true }),
    db.collection(C.expenses).createIndex({ expenseDate: -1 }),
    db.collection(C.expenses).createIndex({ categoryId: 1, expenseDate: -1 }),
    db.collection(C.expenses).createIndex({ voided: 1 }),
    db.collection(C.metaConnections).createIndex({ fbUserId: 1 }, { unique: true }),
    db.collection(C.metaAssets).createIndex({ kind: 1, metaId: 1 }, { unique: true }),
    db.collection(C.metaAssets).createIndex({ parentMetaId: 1 }),
    db.collection(C.metaOauthStates).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection(C.metaEvents).createIndex({ dedupeKey: 1 }, { unique: true }),
    db.collection(C.metaEvents).createIndex({ receivedAt: -1 }),
    db.collection(C.metaEvents).createIndex({ status: 1, receivedAt: 1 }),
    db.collection(C.metaEvents).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection(C.socialPosts).createIndex({ status: 1, scheduledAt: 1 }),
    db.collection(C.socialPosts).createIndex({ createdAt: -1 }),
  ]);
}

export async function getDb(): Promise<Db> {
  const db = (await client()).db(env().MONGODB_DB);
  if (!g.__bfgIndexes) {
    g.__bfgIndexes = ensureIndexes(db).catch((e) => {
      g.__bfgIndexes = undefined;
      throw e;
    });
  }
  await g.__bfgIndexes;
  return db;
}

export function isDuplicateKey(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: number }).code === 11000;
}

function txUnsupported(e: unknown): boolean {
  const err = e as { code?: number; message?: string };
  return err?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(err?.message ?? '');
}

/**
 * Runs fn inside a MongoDB transaction (Atlas always supports them).
 * On a standalone server without transactions it runs fn without a session; callers must then rely on
 * guarded single-document updates and compensation (see applyStockChange).
 */
export async function withTx<T>(fn: (db: Db, session?: ClientSession) => Promise<T>): Promise<T> {
  const c = await client();
  const db = await getDb();
  const session = c.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(
      async () => {
        result = await fn(db, session);
      },
      { readConcern: { level: 'majority' }, writeConcern: { w: 'majority' } },
    );
    return result as T;
  } catch (e) {
    if (txUnsupported(e)) return fn(db, undefined);
    throw e;
  } finally {
    await session.endSession();
  }
}
