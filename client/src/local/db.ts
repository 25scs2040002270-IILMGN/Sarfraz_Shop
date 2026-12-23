import { hashPassword } from './crypto';

export interface LocalUserRecord {
  id: number;
  fullName: string;
  username: string;
  email: string;
  passwordHash: string;
  role: 'owner';
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalShopSettingsRecord {
  id: number;
  shopName: string;
  shopAddress: string;
  phone: string;
  alternatePhone: string;
  email: string;
  logoDataUrl: string | null;
  logoRemoved: boolean;
  isGstRegistered: boolean;
  gstin: string;
  defaultGstRate: number;
  gstPricingMode: 'exclusive' | 'inclusive';
  invoicePrefix: string;
  nextInvoiceNumber: number;
  invoiceTitle: string;
  invoiceTerms: string;
  invoiceFooterNote: string;
  defaultLowStockThreshold: number;
  currencySymbol: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSimpleDropdownRecord {
  id: number;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalJobServiceTypeRecord extends LocalSimpleDropdownRecord {
  serviceCategory: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
  defaultPrice: number;
}

export interface LocalCustomerRecord {
  id: number;
  name: string;
  phone: string;
  address: string;
  vehicleNumber: string;
  vehicleType: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalProductRecord {
  id: number;
  sku: string;
  name: string;
  tyreNumber: string;
  itemKind: 'tyre' | 'tube' | 'repair_material' | 'other';
  categoryId: number | null;
  brandId: number | null;
  tyreTypeId: number | null;
  sizeId: number | null;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  description: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalInventoryRecord {
  id: number;
  productId: number;
  quantityOnHand: number;
  lowStockThreshold: number | null;
  storageLocation: string;
  notes: string;
  lastManualUpdateAt: string;
  updatedAt: string;
}

export interface LocalInventoryHistoryRecord {
  id: number;
  productId: number;
  inventoryId: number;
  actionType: string;
  quantityChange: number;
  previousQuantity: number;
  newQuantity: number;
  notes: string;
  createdBy: number | null;
  createdAt: string;
}

export interface LocalPurchaseRecord {
  id: number;
  purchaseNumber: string;
  supplierName: string;
  supplierPhone: string;
  supplierInvoiceNo: string;
  purchaseDate: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  notes: string;
  isDemo: boolean;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalPurchaseItemRecord {
  id: number;
  purchaseId: number;
  productId: number | null;
  productName: string;
  itemDescription: string;
  brandId: number | null;
  tyreTypeId: number | null;
  sizeId: number | null;
  quantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface LocalInvoiceRecord {
  id: number;
  invoiceNumber: string;
  recordType: 'receipt' | 'bill';
  receiptIssuedAt: string | null;
  billedAt: string | null;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  vehicleNumber: string;
  vehicleType: string;
  invoiceDate: string;
  deliveryDate: string | null;
  isGstInvoice: boolean;
  gstRateApplied: number;
  subtotal: number;
  discountAmount: number;
  gstAmount: number;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  notes: string;
  shareToken: string;
  isDemo: boolean;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalInvoiceItemRecord {
  id: number;
  invoiceId: number;
  itemType: 'product' | 'service';
  productId: number | null;
  jobServiceTypeId: number | null;
  serviceCategory: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
  description: string;
  categoryId: number | null;
  brandId: number | null;
  tyreTypeId: number | null;
  sizeId: number | null;
  tyreNumber: string;
  vehicleDetails: string;
  deliveryDate: string | null;
  jobNotes: string;
  quantity: number;
  unitPrice: number;
  unitCostAtSale: number | null;
  lineTotal: number;
}

export interface LocalPaymentRecord {
  id: number;
  paymentDate: string;
  direction: 'incoming' | 'outgoing';
  invoiceId: number | null;
  purchaseId: number | null;
  amount: number;
  paymentMethod: string;
  referenceNo: string;
  notes: string;
  createdBy: number | null;
  createdAt: string;
}

export interface LocalInvoiceAuditLogRecord {
  id: number;
  invoiceId: number;
  action: string;
  summary: string;
  editedBy: number | null;
  createdAt: string;
}

export interface LocalExpenseRecord {
  id: number;
  expenseDate: string;
  category: string;
  title: string;
  amount: number;
  paymentMethod: 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other';
  paidTo: string;
  referenceNo: string;
  notes: string;
  isDemo: boolean;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalBackupMeta {
  lastBackupAt: string | null;
  lastBackupFilename: string | null;
  lastRestoredAt: string | null;
}

export interface LocalDatabaseSnapshot {
  schemaVersion: number;
  sequences: Record<string, number>;
  users: LocalUserRecord[];
  shopSettings: LocalShopSettingsRecord;
  categories: LocalSimpleDropdownRecord[];
  brands: LocalSimpleDropdownRecord[];
  types: LocalSimpleDropdownRecord[];
  sizes: LocalSimpleDropdownRecord[];
  jobTypes: LocalJobServiceTypeRecord[];
  customers: LocalCustomerRecord[];
  products: LocalProductRecord[];
  inventory: LocalInventoryRecord[];
  inventoryHistory: LocalInventoryHistoryRecord[];
  purchases: LocalPurchaseRecord[];
  purchaseItems: LocalPurchaseItemRecord[];
  invoices: LocalInvoiceRecord[];
  invoiceItems: LocalInvoiceItemRecord[];
  payments: LocalPaymentRecord[];
  invoiceAuditLogs: LocalInvoiceAuditLogRecord[];
  expenses: LocalExpenseRecord[];
  backupMeta: LocalBackupMeta;
}

const DB_NAME = 'sarfraz_tyres_local_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const SNAPSHOT_KEY = 'shop_database_v1';
const SESSION_KEY = 'sarfraz_local_auth_user_id';

let cachedDb: IDBDatabase | null = null;
let cachedSnapshot: LocalDatabaseSnapshot | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();

function openIndexedDb(): Promise<IDBDatabase> {
  if (cachedDb) return Promise.resolve(cachedDb);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      cachedDb = req.result;
      resolve(cachedDb);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('Failed to open local IndexedDB storage'));
    };
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error ?? new Error('Failed to read local database'));
  });
}

async function idbPut<T>(key: string, value: T): Promise<void> {
  const db = await openIndexedDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save to local database'));
  });
}

export async function createDefaultSnapshot(): Promise<LocalDatabaseSnapshot> {
  const now = new Date().toISOString();
  const defaultPasswordHash = await hashPassword('ChangeMe@123');

  const mkSimple = (id: number, name: string, description = ''): LocalSimpleDropdownRecord => ({
    id,
    name,
    description,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  const mkJob = (
    id: number,
    name: string,
    serviceCategory: LocalJobServiceTypeRecord['serviceCategory'],
    defaultPrice: number
  ): LocalJobServiceTypeRecord => ({
    id,
    name,
    serviceCategory,
    defaultPrice,
    description: '',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  return {
    schemaVersion: 1,
    sequences: {
      users: 1,
      categories: 3,
      brands: 6,
      types: 6,
      sizes: 6,
      jobTypes: 9,
      customers: 0,
      products: 0,
      inventory: 0,
      inventoryHistory: 0,
      purchases: 0,
      purchaseItems: 0,
      invoices: 0,
      invoiceItems: 0,
      payments: 0,
      invoiceAuditLogs: 0,
      expenses: 0,
    },
    users: [
      {
        id: 1,
        fullName: 'Sarfraz Ansari',
        username: 'owner',
        email: 'owner@sarfraztyres.local',
        passwordHash: defaultPasswordHash,
        role: 'owner',
        isActive: true,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    shopSettings: {
      id: 1,
      shopName: 'SARFRAZ Tyres Resole and Repair Shop',
      shopAddress: 'Sir Sayyad Colony, Ramgarh, Jharkhand, India.',
      phone: '',
      alternatePhone: '',
      email: '',
      logoDataUrl: null,
      logoRemoved: false,
      isGstRegistered: false,
      gstin: '',
      defaultGstRate: 0,
      gstPricingMode: 'exclusive',
      invoicePrefix: 'ST',
      nextInvoiceNumber: 1,
      invoiceTitle: 'CASH MEMO / BILL',
      invoiceTerms:
        'All repair & resole work checked at delivery. Please verify tyre & bill details before leaving the shop.',
      invoiceFooterNote: 'Thank you for choosing SARFRAZ Tyres Resole and Repair Shop!',
      defaultLowStockThreshold: 5,
      currencySymbol: '₹',
      createdAt: now,
      updatedAt: now,
    },
    categories: [mkSimple(1, 'Bike'), mkSimple(2, 'Car'), mkSimple(3, 'Other')],
    brands: [
      mkSimple(1, 'MRF'),
      mkSimple(2, 'CEAT'),
      mkSimple(3, 'Apollo'),
      mkSimple(4, 'Michelin'),
      mkSimple(5, 'Bridgestone'),
      mkSimple(6, 'Other'),
    ],
    types: [
      mkSimple(1, 'Tubeless'),
      mkSimple(2, 'Tube Type'),
      mkSimple(3, 'Tube'),
      mkSimple(4, 'Radial'),
      mkSimple(5, 'Bias / Nylon'),
      mkSimple(6, 'Other'),
    ],
    sizes: [
      mkSimple(1, '90/90-18'),
      mkSimple(2, '100/90-17'),
      mkSimple(3, '80/100-18'),
      mkSimple(4, '185/65 R15'),
      mkSimple(5, '195/55 R16'),
      mkSimple(6, 'Other'),
    ],
    jobTypes: [
      mkJob(1, 'Tyre Reselling', 'tyre_sale', 0),
      mkJob(2, 'Tyre Resoling', 'tyre_resole', 1100),
      mkJob(3, 'Puncture Repair', 'tyre_repair', 100),
      mkJob(4, 'Tube Replacement', 'tyre_repair', 350),
      mkJob(5, 'Tyre Fitting', 'other_service', 150),
      mkJob(6, 'Wheel Balancing', 'other_service', 400),
      mkJob(7, 'Wheel Alignment', 'other_service', 500),
      mkJob(8, 'Tyre Rotation', 'other_service', 200),
      mkJob(9, 'Other', 'other_service', 0),
    ],
    customers: [],
    products: [],
    inventory: [],
    inventoryHistory: [],
    purchases: [],
    purchaseItems: [],
    invoices: [],
    invoiceItems: [],
    payments: [],
    invoiceAuditLogs: [],
    expenses: [],
    backupMeta: {
      lastBackupAt: null,
      lastBackupFilename: null,
      lastRestoredAt: null,
    },
  };
}

export function nextId(db: LocalDatabaseSnapshot, key: string): number {
  const next = (db.sequences[key] ?? 0) + 1;
  db.sequences[key] = next;
  return next;
}

export async function getLocalDb(): Promise<LocalDatabaseSnapshot> {
  if (cachedSnapshot) return cachedSnapshot;
  let existing = await idbGet<LocalDatabaseSnapshot>(SNAPSHOT_KEY);
  if (!existing) {
    existing = await createDefaultSnapshot();
    await idbPut(SNAPSHOT_KEY, existing);
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }
  }
  cachedSnapshot = existing;
  return existing;
}

export function mutateLocalDb<T>(
  mutator: (db: LocalDatabaseSnapshot) => Promise<T> | T
): Promise<T> {
  const task = writeQueue.then(async () => {
    const current = await getLocalDb();
    const clone = structuredClone(current);
    const result = await mutator(clone);
    await idbPut(SNAPSHOT_KEY, clone);
    cachedSnapshot = clone;
    return result;
  });
  writeQueue = task.catch(() => {});
  return task;
}

export function replaceLocalDb(nextSnapshot: LocalDatabaseSnapshot): Promise<void> {
  const task = writeQueue.then(async () => {
    const clone = structuredClone(nextSnapshot);
    await idbPut(SNAPSHOT_KEY, clone);
    cachedSnapshot = clone;
  });
  writeQueue = task.catch(() => {});
  return task;
}

export function resolveLogoForUi(settings: LocalShopSettingsRecord): string | null {
  if (settings.logoDataUrl) return settings.logoDataUrl;
  if (settings.logoRemoved) return null;
  return '/shop-logo.png';
}

export function getStoredSessionUserId(): number | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const id = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function setStoredSessionUserId(userId: number | null): void {
  try {
    if (userId === null) {
      window.localStorage.removeItem(SESSION_KEY);
    } else {
      window.localStorage.setItem(SESSION_KEY, String(userId));
    }
  } catch {
    // Ignore storage quota errors on session key
  }
}
