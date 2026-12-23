import type {
  DateRangePreset,
  DropdownCatalog,
  FullInvoiceRecord,
  InventoryHistoryRecord,
  InventoryItemRecord,
  PurchaseRecord,
  ReportTypeKey,
  SalesGranularity,
} from '../types';
import { getLocalDashboardOverview, getLocalReportPreview } from './analytics';
import { hashPassword, randomHex, verifyPassword } from './crypto';
import {
  type LocalDatabaseSnapshot,
  getLocalDb,
  getStoredSessionUserId,
  mutateLocalDb,
  nextId,
  resolveLogoForUi,
  setStoredSessionUserId,
} from './db';
import {
  clearLocalDemoData,
  getLocalDemoDataStatus,
  loadLocalThreeMonthDemoData,
} from './demoData';

export class LocalHttpError extends Error {
  status: number;
  details?: Array<{ path: string; message: string }>;

  constructor(
    status: number,
    message: string,
    details?: Array<{ path: string; message: string }>
  ) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function toPaise(val: number): number {
  return Math.round((Number(val) || 0) * 100);
}

function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function requireLoggedInUser(db: LocalDatabaseSnapshot) {
  const uid = getStoredSessionUserId();
  if (!uid) throw new LocalHttpError(401, 'Authentication required.');
  const user = db.users.find((u) => u.id === uid && u.isActive);
  if (!user) throw new LocalHttpError(401, 'Session expired. Please sign in again.');
  return user;
}

function serializeSettings(db: LocalDatabaseSnapshot) {
  const s = db.shopSettings;
  return {
    id: s.id,
    shopName: s.shopName,
    shopAddress: s.shopAddress,
    phone: s.phone,
    alternatePhone: s.alternatePhone,
    email: s.email,
    logoDataUrl: resolveLogoForUi(s),
    isGstRegistered: s.isGstRegistered,
    gstin: s.gstin,
    defaultGstRate: s.defaultGstRate,
    gstPricingMode: s.gstPricingMode,
    invoicePrefix: s.invoicePrefix,
    nextInvoiceNumber: s.nextInvoiceNumber,
    invoiceTitle: s.invoiceTitle,
    invoiceTerms: s.invoiceTerms,
    invoiceFooterNote: s.invoiceFooterNote,
    defaultLowStockThreshold: s.defaultLowStockThreshold,
    currencySymbol: s.currencySymbol,
    updatedAt: s.updatedAt,
  };
}

function buildCompleteInvoice(
  db: LocalDatabaseSnapshot,
  invoiceId: number
): FullInvoiceRecord | null {
  const inv = db.invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;

  const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
  const brandMap = new Map(db.brands.map((b) => [b.id, b.name]));
  const typeMap = new Map(db.types.map((t) => [t.id, t.name]));
  const sizeMap = new Map(db.sizes.map((s) => [s.id, s.name]));
  const userMap = new Map(db.users.map((u) => [u.id, u.fullName]));

  const s = db.shopSettings;
  const items = db.invoiceItems
    .filter((it) => it.invoiceId === inv.id)
    .sort((a, b) => a.id - b.id)
    .map((it) => ({
      id: it.id,
      itemType: it.itemType,
      productId: it.productId,
      jobServiceTypeId: it.jobServiceTypeId,
      serviceCategory: it.serviceCategory,
      description: it.description,
      categoryId: it.categoryId,
      categoryName: it.categoryId ? catMap.get(it.categoryId) ?? null : null,
      brandId: it.brandId,
      brandName: it.brandId ? brandMap.get(it.brandId) ?? null : null,
      tyreTypeId: it.tyreTypeId,
      tyreTypeName: it.tyreTypeId ? typeMap.get(it.tyreTypeId) ?? null : null,
      sizeId: it.sizeId,
      sizeName: it.sizeId ? sizeMap.get(it.sizeId) ?? null : null,
      tyreNumber: it.tyreNumber ?? '',
      vehicleDetails: it.vehicleDetails ?? '',
      deliveryDate: it.deliveryDate,
      jobNotes: it.jobNotes ?? '',
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      lineTotal: it.lineTotal,
    }));

  const payments = db.payments
    .filter((p) => p.invoiceId === inv.id)
    .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate) || a.id - b.id)
    .map((p) => ({
      id: p.id,
      paymentDate: p.paymentDate,
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      referenceNo: p.referenceNo ?? '',
      notes: p.notes ?? '',
      createdAt: p.createdAt,
    }));

  const auditLogs = db.invoiceAuditLogs
    .filter((a) => a.invoiceId === inv.id)
    .sort((a, b) => b.id - a.id)
    .map((a) => ({
      id: a.id,
      action: a.action,
      summary: a.summary,
      editedByName: (a.editedBy ? userMap.get(a.editedBy) : null) ?? 'Owner',
      createdAt: a.createdAt,
    }));

  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    recordType: inv.recordType,
    receiptIssuedAt: inv.receiptIssuedAt,
    billedAt: inv.billedAt,
    customerId: inv.customerId,
    customerName: inv.customerName,
    customerPhone: inv.customerPhone ?? '',
    customerAddress: inv.customerAddress ?? '',
    vehicleNumber: inv.vehicleNumber ?? '',
    vehicleType: inv.vehicleType ?? '',
    invoiceDate: inv.invoiceDate,
    deliveryDate: inv.deliveryDate,
    isGstInvoice: inv.isGstInvoice,
    gstRateApplied: inv.gstRateApplied,
    subtotal: inv.subtotal,
    discountAmount: inv.discountAmount,
    gstAmount: inv.gstAmount,
    totalAmount: inv.totalAmount,
    amountPaid: inv.amountPaid,
    balanceDue: Math.max(0, Number((inv.totalAmount - inv.amountPaid).toFixed(2))),
    paymentStatus: inv.paymentStatus,
    notes: inv.notes ?? '',
    shareToken: inv.shareToken ?? '',
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
    shop: {
      shopName: s.shopName,
      shopAddress: s.shopAddress,
      phone: s.phone,
      alternatePhone: s.alternatePhone,
      email: s.email,
      logoDataUrl: resolveLogoForUi(s),
      isGstRegistered: s.isGstRegistered,
      gstin: s.gstin,
      invoiceTitle: s.invoiceTitle,
      invoiceTerms: s.invoiceTerms,
      invoiceFooterNote: s.invoiceFooterNote,
    },
    items,
    payments,
    auditLogs,
  };
}

interface RawInvoiceItemInput {
  itemType?: 'product' | 'service';
  productId?: number | string | null;
  jobServiceTypeId?: number | string | null;
  serviceCategory?: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
  description: string;
  categoryId?: number | string | null;
  brandId?: number | string | null;
  tyreTypeId?: number | string | null;
  sizeId?: number | string | null;
  tyreNumber?: string;
  vehicleDetails?: string;
  deliveryDate?: string | null;
  jobNotes?: string;
  quantity: number | string;
  unitPrice: number | string;
}

function toNullableInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function computeInvoiceTotals(
  rawItems: RawInvoiceItemInput[],
  discountAmount: number,
  canChargeGst: boolean,
  defaultGstRate: number,
  gstPricingMode: 'exclusive' | 'inclusive'
) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new LocalHttpError(400, 'At least one item or job is required.');
  }

  const computedItems = rawItems.map((it) => {
    const qty = Number(it.quantity);
    const price = Number(it.unitPrice);
    if (!it.description?.trim()) {
      throw new LocalHttpError(400, 'Work or product description is required.');
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new LocalHttpError(400, 'Quantity must be greater than zero.');
    }
    if (!Number.isFinite(price) || price < 0) {
      throw new LocalHttpError(400, 'Rate cannot be negative.');
    }
    const linePaise = Math.round(qty * toPaise(price));
    return {
      itemType: (it.itemType === 'product' ? 'product' : 'service') as 'product' | 'service',
      productId: toNullableInt(it.productId),
      jobServiceTypeId: toNullableInt(it.jobServiceTypeId),
      serviceCategory: (it.serviceCategory ?? 'other_service') as
        | 'tyre_sale'
        | 'tyre_repair'
        | 'tyre_resole'
        | 'other_service',
      description: it.description.trim(),
      categoryId: toNullableInt(it.categoryId),
      brandId: toNullableInt(it.brandId),
      tyreTypeId: toNullableInt(it.tyreTypeId),
      sizeId: toNullableInt(it.sizeId),
      tyreNumber: String(it.tyreNumber ?? '').trim(),
      vehicleDetails: String(it.vehicleDetails ?? '').trim(),
      deliveryDate:
        typeof it.deliveryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.deliveryDate)
          ? it.deliveryDate
          : null,
      jobNotes: String(it.jobNotes ?? '').trim(),
      quantity: qty,
      unitPrice: price,
      linePaise,
      lineTotal: fromPaise(linePaise),
    };
  });

  const subtotalPaise = computedItems.reduce((s, it) => s + it.linePaise, 0);
  const discountPaise = toPaise(discountAmount);
  if (discountPaise < 0) throw new LocalHttpError(400, 'Discount cannot be negative.');
  if (discountPaise > subtotalPaise) {
    throw new LocalHttpError(400, 'Discount cannot exceed subtotal.');
  }
  const taxableAfterDiscount = subtotalPaise - discountPaise;

  let gstPaise = 0;
  let totalPaise = taxableAfterDiscount;
  let gstRateApplied = 0;
  if (canChargeGst && defaultGstRate > 0) {
    gstRateApplied = defaultGstRate;
    if (gstPricingMode === 'inclusive') {
      gstPaise = Math.round(taxableAfterDiscount - taxableAfterDiscount / (1 + defaultGstRate / 100));
      totalPaise = taxableAfterDiscount;
    } else {
      gstPaise = Math.round((taxableAfterDiscount * defaultGstRate) / 100);
      totalPaise = taxableAfterDiscount + gstPaise;
    }
  }

  return {
    computedItems,
    subtotalPaise,
    discountPaise,
    gstPaise,
    totalPaise,
    gstRateApplied,
    isGstInvoice: canChargeGst,
  };
}

function getDropdownsPayload(db: LocalDatabaseSnapshot): DropdownCatalog {
  const mapSimple = (arr: LocalDatabaseSnapshot['categories']) =>
    [...arr]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description ?? '',
        isActive: r.isActive,
        createdAt: r.createdAt,
      }));

  return {
    categories: mapSimple(db.categories),
    brands: mapSimple(db.brands),
    types: mapSimple(db.types),
    sizes: mapSimple(db.sizes),
    jobTypes: [...db.jobTypes]
      .sort(
        (a, b) =>
          a.serviceCategory.localeCompare(b.serviceCategory) || a.name.localeCompare(b.name)
      )
      .map((r) => ({
        id: r.id,
        name: r.name,
        serviceCategory: r.serviceCategory,
        defaultPrice: r.defaultPrice,
        description: r.description ?? '',
        isActive: r.isActive,
        createdAt: r.createdAt,
      })),
  };
}

export async function handleLocalApiRequest<T>(
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const url = new URL(normalizedPath, 'http://local.sarfraz');
  const pathname = url.pathname;
  const searchParams = url.searchParams;

  let body: Record<string, unknown> = {};
  if (typeof options.body === 'string' && options.body.trim()) {
    try {
      body = JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      throw new LocalHttpError(400, 'Invalid request payload.');
    }
  }

  // 1. Health & Public Shop Branding
  if (method === 'GET' && pathname === '/health') {
    return { status: 'ok', storage: 'local-indexeddb' } as T;
  }

  if (method === 'GET' && pathname === '/settings/public') {
    const db = await getLocalDb();
    return {
      shopName: db.shopSettings.shopName,
      shopAddress: db.shopSettings.shopAddress,
      logoDataUrl: resolveLogoForUi(db.shopSettings),
      isGstRegistered: db.shopSettings.isGstRegistered,
    } as T;
  }

  // 2. Authentication
  if (method === 'POST' && pathname === '/auth/login') {
    const identifier = String(body.identifier ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!identifier || !password) {
      throw new LocalHttpError(400, 'Username/email and password are required.');
    }

    const db = await getLocalDb();
    const userRow = db.users.find(
      (u) =>
        u.isActive &&
        (u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier)
    );
    if (!userRow) {
      throw new LocalHttpError(401, 'Invalid username/email or password.');
    }

    const ok = await verifyPassword(password, userRow.passwordHash);
    if (!ok) {
      throw new LocalHttpError(401, 'Invalid username/email or password.');
    }

    await mutateLocalDb((d) => {
      const target = d.users.find((u) => u.id === userRow.id);
      if (target) {
        target.lastLoginAt = new Date().toISOString();
        target.updatedAt = new Date().toISOString();
      }
    });

    setStoredSessionUserId(userRow.id);
    return {
      user: {
        id: userRow.id,
        fullName: userRow.fullName,
        username: userRow.username,
        email: userRow.email,
        role: userRow.role,
      },
    } as T;
  }

  if (method === 'POST' && pathname === '/auth/logout') {
    setStoredSessionUserId(null);
    return { message: 'Logged out successfully.' } as T;
  }

  if (method === 'GET' && pathname === '/auth/me') {
    const db = await getLocalDb();
    const user = requireLoggedInUser(db);
    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    } as T;
  }

  if (method === 'POST' && pathname === '/auth/change-password') {
    const currentPassword = String(body.currentPassword ?? '');
    const newPassword = String(body.newPassword ?? '');
    if (newPassword.length < 8) {
      throw new LocalHttpError(400, 'New password must be at least 8 characters long.');
    }

    const dbRead = await getLocalDb();
    const logged = requireLoggedInUser(dbRead);
    const matches = await verifyPassword(currentPassword, logged.passwordHash);
    if (!matches) {
      throw new LocalHttpError(400, 'Current password is incorrect.');
    }
    const newHash = await hashPassword(newPassword);
    await mutateLocalDb((db) => {
      const u = db.users.find((x) => x.id === logged.id);
      if (u) {
        u.passwordHash = newHash;
        u.updatedAt = new Date().toISOString();
      }
    });
    return { message: 'Owner password updated successfully.' } as T;
  }

  // Protected routes below
  const dbCheck = await getLocalDb();
  const currentUser = requireLoggedInUser(dbCheck);

  // 3. Settings & Dropdowns & Demo Data
  if (method === 'GET' && pathname === '/settings') {
    return { settings: serializeSettings(dbCheck) } as T;
  }

  if (method === 'PUT' && pathname === '/settings') {
    const shopName = String(body.shopName ?? '').trim();
    const shopAddress = String(body.shopAddress ?? '').trim();
    if (shopName.length < 2) throw new LocalHttpError(400, 'Shop name is required.');
    if (shopAddress.length < 2) throw new LocalHttpError(400, 'Shop address is required.');

    const isGstRegistered = Boolean(body.isGstRegistered);
    const gstin = String(body.gstin ?? '').trim().toUpperCase();
    if (isGstRegistered && !gstin) {
      throw new LocalHttpError(400, 'Please provide a valid GSTIN when GST registration is enabled.');
    }

    const defaultGstRate = isGstRegistered ? Math.max(0, Number(body.defaultGstRate ?? 0)) : 0;
    const rawTitle = String(body.invoiceTitle ?? 'CASH MEMO / BILL').trim() || 'CASH MEMO / BILL';
    const effectiveTitle =
      !isGstRegistered && rawTitle.toUpperCase().includes('TAX INVOICE')
        ? 'CASH MEMO / BILL'
        : rawTitle;
    const invoicePrefix = (String(body.invoicePrefix ?? 'ST').trim() || 'ST').toUpperCase();
    const nextInvoiceNumber = Math.max(1, Math.floor(Number(body.nextInvoiceNumber ?? 1) || 1));
    const defaultLowStockThreshold = Math.max(
      0,
      Math.floor(Number(body.defaultLowStockThreshold ?? 5) || 0)
    );

    const rawLogo =
      body.logoDataUrl === undefined || body.logoDataUrl === null || body.logoDataUrl === ''
        ? null
        : String(body.logoDataUrl);
    const isUsingBuiltinDefault = rawLogo === '/shop-logo.png';

    const updated = await mutateLocalDb((db) => {
      const s = db.shopSettings;
      s.shopName = shopName;
      s.shopAddress = shopAddress;
      s.phone = String(body.phone ?? '').trim();
      s.alternatePhone = String(body.alternatePhone ?? '').trim();
      s.email = String(body.email ?? '').trim();
      s.logoDataUrl = isUsingBuiltinDefault ? null : rawLogo;
      s.logoRemoved = rawLogo === null;
      s.isGstRegistered = isGstRegistered;
      s.gstin = gstin;
      s.defaultGstRate = defaultGstRate;
      s.gstPricingMode = body.gstPricingMode === 'inclusive' ? 'inclusive' : 'exclusive';
      s.invoicePrefix = invoicePrefix;
      s.nextInvoiceNumber = nextInvoiceNumber;
      s.invoiceTitle = effectiveTitle;
      s.invoiceTerms = String(body.invoiceTerms ?? '').trim();
      s.invoiceFooterNote = String(body.invoiceFooterNote ?? '').trim();
      s.defaultLowStockThreshold = defaultLowStockThreshold;
      s.updatedAt = new Date().toISOString();
      return serializeSettings(db);
    });

    return { message: 'Shop settings updated successfully.', settings: updated } as T;
  }

  if (method === 'GET' && pathname === '/settings/demo-data/status') {
    return (await getLocalDemoDataStatus()) as T;
  }
  if (method === 'POST' && pathname === '/settings/demo-data/load') {
    return (await loadLocalThreeMonthDemoData(currentUser.id)) as T;
  }
  if (method === 'DELETE' && pathname === '/settings/demo-data/clear') {
    return (await clearLocalDemoData()) as T;
  }

  if (method === 'GET' && pathname === '/settings/dropdowns') {
    return getDropdownsPayload(dbCheck) as T;
  }

  const dropdownCreateMatch = pathname.match(/^\/settings\/dropdowns\/(categories|brands|types|sizes|job-types)$/);
  if (method === 'POST' && dropdownCreateMatch) {
    const kind = dropdownCreateMatch[1];
    const name = String(body.name ?? '').trim();
    if (!name) throw new LocalHttpError(400, 'Name is required.');
    const description = String(body.description ?? '').trim();
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

    const item = await mutateLocalDb((db) => {
      const now = new Date().toISOString();
      if (kind === 'job-types') {
        if (db.jobTypes.some((j) => j.name.toLowerCase() === name.toLowerCase())) {
          throw new LocalHttpError(409, `Option "${name}" already exists.`);
        }
        const created = {
          id: nextId(db, 'jobTypes'),
          name,
          serviceCategory: (body.serviceCategory ?? 'other_service') as
            | 'tyre_sale'
            | 'tyre_repair'
            | 'tyre_resole'
            | 'other_service',
          defaultPrice: Math.max(0, Number(body.defaultPrice ?? 0) || 0),
          description,
          isActive,
          createdAt: now,
          updatedAt: now,
        };
        db.jobTypes.push(created);
        return created;
      }

      const key = kind as 'categories' | 'brands' | 'types' | 'sizes';
      if (db[key].some((x) => x.name.toLowerCase() === name.toLowerCase())) {
        throw new LocalHttpError(409, `Option "${name}" already exists.`);
      }
      const created = {
        id: nextId(db, key),
        name,
        description,
        isActive,
        createdAt: now,
        updatedAt: now,
      };
      db[key].push(created);
      return created;
    });

    return { item } as T;
  }

  const dropdownItemMatch = pathname.match(/^\/settings\/dropdowns\/(categories|brands|types|sizes|job-types)\/(\d+)$/);
  if (dropdownItemMatch && method === 'PATCH') {
    const kind = dropdownItemMatch[1];
    const id = Number(dropdownItemMatch[2]);
    const name = String(body.name ?? '').trim();
    if (!name) throw new LocalHttpError(400, 'Name is required.');
    const description = String(body.description ?? '').trim();
    const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;

    const item = await mutateLocalDb((db) => {
      const now = new Date().toISOString();
      if (kind === 'job-types') {
        const target = db.jobTypes.find((j) => j.id === id);
        if (!target) throw new LocalHttpError(404, 'Job/service type not found.');
        target.name = name;
        target.serviceCategory = (body.serviceCategory ?? target.serviceCategory) as
          | 'tyre_sale'
          | 'tyre_repair'
          | 'tyre_resole'
          | 'other_service';
        target.defaultPrice = Math.max(0, Number(body.defaultPrice ?? 0) || 0);
        target.description = description;
        target.isActive = isActive;
        target.updatedAt = now;
        return target;
      }
      const key = kind as 'categories' | 'brands' | 'types' | 'sizes';
      const target = db[key].find((x) => x.id === id);
      if (!target) throw new LocalHttpError(404, 'Dropdown item not found.');
      target.name = name;
      target.description = description;
      target.isActive = isActive;
      target.updatedAt = now;
      return target;
    });

    return { item } as T;
  }

  if (dropdownItemMatch && method === 'DELETE') {
    const kind = dropdownItemMatch[1];
    const id = Number(dropdownItemMatch[2]);

    await mutateLocalDb((db) => {
      let inUse = false;
      if (kind === 'categories') {
        inUse =
          db.products.some((p) => p.categoryId === id) ||
          db.invoiceItems.some((it) => it.categoryId === id);
      } else if (kind === 'brands') {
        inUse =
          db.products.some((p) => p.brandId === id) ||
          db.invoiceItems.some((it) => it.brandId === id) ||
          db.purchaseItems.some((pi) => pi.brandId === id);
      } else if (kind === 'types') {
        inUse =
          db.products.some((p) => p.tyreTypeId === id) ||
          db.invoiceItems.some((it) => it.tyreTypeId === id) ||
          db.purchaseItems.some((pi) => pi.tyreTypeId === id);
      } else if (kind === 'sizes') {
        inUse =
          db.products.some((p) => p.sizeId === id) ||
          db.invoiceItems.some((it) => it.sizeId === id) ||
          db.purchaseItems.some((pi) => pi.sizeId === id);
      } else if (kind === 'job-types') {
        inUse = db.invoiceItems.some((it) => it.jobServiceTypeId === id);
      }

      if (inUse) {
        throw new LocalHttpError(
          409,
          'Cannot delete this option because it is already referenced by existing products, purchases, or invoices.'
        );
      }

      if (kind === 'job-types') {
        const before = db.jobTypes.length;
        db.jobTypes = db.jobTypes.filter((j) => j.id !== id);
        if (db.jobTypes.length === before) throw new LocalHttpError(404, 'Option not found.');
      } else {
        const key = kind as 'categories' | 'brands' | 'types' | 'sizes';
        const before = db[key].length;
        db[key] = db[key].filter((x) => x.id !== id);
        if (db[key].length === before) throw new LocalHttpError(404, 'Option not found.');
      }
    });

    return { message: 'Option deleted.' } as T;
  }

  // 4. Dashboard Overview
  if (method === 'GET' && pathname === '/dashboard/overview') {
    const overview = await getLocalDashboardOverview({
      range: (searchParams.get('range') as DateRangePreset | null) ?? 'month',
      startDate: searchParams.get('startDate') || undefined,
      endDate: searchParams.get('endDate') || undefined,
      salesGranularity:
        (searchParams.get('salesGranularity') as SalesGranularity | null) ?? 'daily',
    });
    return overview as T;
  }

  // 5. Inventory Management (Manual Only)
  if (method === 'GET' && pathname === '/inventory') {
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const categoryId = toNullableInt(searchParams.get('categoryId'));
    const brandId = toNullableInt(searchParams.get('brandId'));
    const lowStockOnly = searchParams.get('lowStockOnly') === 'true';

    const defThreshold = dbCheck.shopSettings.defaultLowStockThreshold ?? 5;
    const catMap = new Map(dbCheck.categories.map((c) => [c.id, c.name]));
    const brandMap = new Map(dbCheck.brands.map((b) => [b.id, b.name]));
    const typeMap = new Map(dbCheck.types.map((t) => [t.id, t.name]));
    const sizeMap = new Map(dbCheck.sizes.map((s) => [s.id, s.name]));
    const prodMap = new Map(dbCheck.products.map((p) => [p.id, p]));

    let items: InventoryItemRecord[] = dbCheck.inventory
      .map((inv) => {
        const p = prodMap.get(inv.productId);
        if (!p) return null;
        const effectiveThreshold = inv.lowStockThreshold ?? defThreshold;
        return {
          inventoryId: inv.id,
          productId: p.id,
          sku: p.sku ?? '',
          name: p.name,
          tyreNumber: p.tyreNumber ?? '',
          itemKind: p.itemKind,
          categoryId: p.categoryId,
          categoryName: p.categoryId ? catMap.get(p.categoryId) ?? null : null,
          brandId: p.brandId,
          brandName: p.brandId ? brandMap.get(p.brandId) ?? null : null,
          tyreTypeId: p.tyreTypeId,
          tyreTypeName: p.tyreTypeId ? typeMap.get(p.tyreTypeId) ?? null : null,
          sizeId: p.sizeId,
          sizeName: p.sizeId ? sizeMap.get(p.sizeId) ?? null : null,
          unit: p.unit,
          purchasePrice: p.costPrice,
          sellingPrice: p.sellingPrice,
          description: p.description ?? '',
          quantityOnHand: inv.quantityOnHand,
          lowStockThreshold: inv.lowStockThreshold,
          effectiveThreshold,
          isLowStock: inv.quantityOnHand <= effectiveThreshold,
          storageLocation: inv.storageLocation ?? '',
          notes: inv.notes ?? '',
          lastManualUpdateAt: inv.lastManualUpdateAt,
        };
      })
      .filter((x): x is InventoryItemRecord => x !== null);

    if (q) {
      items = items.filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.sku.toLowerCase().includes(q) ||
          it.tyreNumber.toLowerCase().includes(q) ||
          (it.brandName ?? '').toLowerCase().includes(q) ||
          (it.sizeName ?? '').toLowerCase().includes(q)
      );
    }
    if (categoryId) items = items.filter((it) => it.categoryId === categoryId);
    if (brandId) items = items.filter((it) => it.brandId === brandId);
    if (lowStockOnly) items = items.filter((it) => it.isLowStock);

    items.sort((a, b) => Number(b.isLowStock) - Number(a.isLowStock) || a.name.localeCompare(b.name));

    return {
      items,
      summary: {
        totalProducts: items.length,
        totalUnits: items.reduce((acc, item) => acc + item.quantityOnHand, 0),
        lowStockCount: items.filter((item) => item.isLowStock).length,
      },
    } as T;
  }

  const invHistoryMatch = pathname.match(/^\/inventory(?:\/(\d+))?\/history$/);
  if (method === 'GET' && invHistoryMatch) {
    const productIdFilter = invHistoryMatch[1] ? Number(invHistoryMatch[1]) : null;
    const prodMap = new Map(dbCheck.products.map((p) => [p.id, p.name]));
    const userMap = new Map(dbCheck.users.map((u) => [u.id, u.fullName]));

    let history = dbCheck.inventoryHistory;
    if (productIdFilter) {
      history = history.filter((h) => h.productId === productIdFilter);
    }

    const mapped: InventoryHistoryRecord[] = [...history]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
      .slice(0, 100)
      .map((h) => ({
        id: h.id,
        productId: h.productId,
        productName: prodMap.get(h.productId) ?? 'Product',
        actionType: h.actionType,
        quantityChange: h.quantityChange,
        previousQuantity: h.previousQuantity,
        newQuantity: h.newQuantity,
        notes: h.notes ?? '',
        createdByName: (h.createdBy ? userMap.get(h.createdBy) : null) ?? 'Owner',
        createdAt: h.createdAt,
      }));

    return { history: mapped } as T;
  }

  if (method === 'POST' && pathname === '/inventory') {
    const name = String(body.name ?? '').trim();
    if (!name) throw new LocalHttpError(400, 'Product name is required.');
    const qty = Math.max(0, Number(body.quantityOnHand ?? 0) || 0);
    const threshold =
      body.lowStockThreshold === null || body.lowStockThreshold === undefined || body.lowStockThreshold === ''
        ? null
        : Math.max(0, Math.floor(Number(body.lowStockThreshold) || 0));

    const result = await mutateLocalDb((db) => {
      const now = new Date().toISOString();
      const productId = nextId(db, 'products');
      db.products.push({
        id: productId,
        sku: String(body.sku ?? '').trim(),
        name,
        tyreNumber: String(body.tyreNumber ?? '').trim(),
        itemKind: (body.itemKind ?? 'tyre') as 'tyre' | 'tube' | 'repair_material' | 'other',
        categoryId: toNullableInt(body.categoryId),
        brandId: toNullableInt(body.brandId),
        tyreTypeId: toNullableInt(body.tyreTypeId),
        sizeId: toNullableInt(body.sizeId),
        unit: String(body.unit ?? 'pcs').trim() || 'pcs',
        costPrice: Math.max(0, Number(body.costPrice ?? 0) || 0),
        sellingPrice: Math.max(0, Number(body.sellingPrice ?? 0) || 0),
        description: String(body.description ?? '').trim(),
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      });

      const inventoryId = nextId(db, 'inventory');
      db.inventory.push({
        id: inventoryId,
        productId,
        quantityOnHand: qty,
        lowStockThreshold: threshold,
        storageLocation: String(body.storageLocation ?? '').trim(),
        notes: String(body.notes ?? '').trim(),
        lastManualUpdateAt: now,
        updatedAt: now,
      });

      db.inventoryHistory.push({
        id: nextId(db, 'inventoryHistory'),
        productId,
        inventoryId,
        actionType: 'initial_stock',
        quantityChange: qty,
        previousQuantity: 0,
        newQuantity: qty,
        notes: String(body.notes ?? '').trim() || 'Initial manual inventory entry',
        createdBy: currentUser.id,
        createdAt: now,
      });

      return { productId, inventoryId };
    });

    return { message: 'Product added to manual inventory.', ...result } as T;
  }

  const invAdjustMatch = pathname.match(/^\/inventory\/(\d+)\/adjust$/);
  if (method === 'POST' && invAdjustMatch) {
    const productId = Number(invAdjustMatch[1]);
    const mode = String(body.mode ?? 'set') as 'increase' | 'decrease' | 'set';
    const qty = Number(body.quantity ?? 0);
    if (!Number.isFinite(qty) || qty < 0) {
      throw new LocalHttpError(400, 'Quantity cannot be negative.');
    }

    const res = await mutateLocalDb((db) => {
      const inv = db.inventory.find((i) => i.productId === productId);
      if (!inv) throw new LocalHttpError(404, 'Inventory record not found.');

      const prevQty = inv.quantityOnHand;
      let newQty = prevQty;
      let actionType: 'manual_increase' | 'manual_decrease' | 'manual_set' = 'manual_set';

      if (mode === 'increase') {
        if (qty <= 0) throw new LocalHttpError(400, 'Increase quantity must be greater than zero.');
        newQty = Number((prevQty + qty).toFixed(2));
        actionType = 'manual_increase';
      } else if (mode === 'decrease') {
        if (qty <= 0) throw new LocalHttpError(400, 'Decrease quantity must be greater than zero.');
        newQty = Number((prevQty - qty).toFixed(2));
        if (newQty < 0) {
          throw new LocalHttpError(
            400,
            `Cannot decrease by ${qty}; only ${prevQty} currently available.`
          );
        }
        actionType = 'manual_decrease';
      } else {
        newQty = Number(qty.toFixed(2));
      }

      const now = new Date().toISOString();
      const qtyChange = Number((newQty - prevQty).toFixed(2));
      inv.quantityOnHand = newQty;
      inv.lastManualUpdateAt = now;
      inv.updatedAt = now;

      db.inventoryHistory.push({
        id: nextId(db, 'inventoryHistory'),
        productId,
        inventoryId: inv.id,
        actionType,
        quantityChange: qtyChange,
        previousQuantity: prevQty,
        newQuantity: newQty,
        notes: String(body.notes ?? '').trim() || `Manual ${mode} adjustment`,
        createdBy: currentUser.id,
        createdAt: now,
      });

      return { previousQuantity: prevQty, newQuantity: newQty };
    });

    return { message: 'Stock quantity updated manually.', ...res } as T;
  }

  const invProductMatch = pathname.match(/^\/inventory\/(\d+)$/);
  if (invProductMatch && method === 'PUT') {
    const productId = Number(invProductMatch[1]);
    const name = String(body.name ?? '').trim();
    if (!name) throw new LocalHttpError(400, 'Product name is required.');
    const threshold =
      body.lowStockThreshold === null || body.lowStockThreshold === undefined || body.lowStockThreshold === ''
        ? null
        : Math.max(0, Math.floor(Number(body.lowStockThreshold) || 0));

    await mutateLocalDb((db) => {
      const prod = db.products.find((p) => p.id === productId);
      const inv = db.inventory.find((i) => i.productId === productId);
      if (!prod || !inv) throw new LocalHttpError(404, 'Inventory product not found.');

      const now = new Date().toISOString();
      prod.sku = String(body.sku ?? '').trim();
      prod.name = name;
      prod.tyreNumber = String(body.tyreNumber ?? '').trim();
      prod.itemKind = (body.itemKind ?? prod.itemKind) as 'tyre' | 'tube' | 'repair_material' | 'other';
      prod.categoryId = toNullableInt(body.categoryId);
      prod.brandId = toNullableInt(body.brandId);
      prod.tyreTypeId = toNullableInt(body.tyreTypeId);
      prod.sizeId = toNullableInt(body.sizeId);
      prod.unit = String(body.unit ?? 'pcs').trim() || 'pcs';
      prod.costPrice = Math.max(0, Number(body.costPrice ?? 0) || 0);
      prod.sellingPrice = Math.max(0, Number(body.sellingPrice ?? 0) || 0);
      prod.description = String(body.description ?? '').trim();
      prod.updatedAt = now;

      const prevThreshold = inv.lowStockThreshold;
      inv.lowStockThreshold = threshold;
      inv.storageLocation = String(body.storageLocation ?? '').trim();
      inv.notes = String(body.notes ?? '').trim();
      inv.updatedAt = now;

      if (prevThreshold !== threshold) {
        db.inventoryHistory.push({
          id: nextId(db, 'inventoryHistory'),
          productId,
          inventoryId: inv.id,
          actionType: 'threshold_update',
          quantityChange: 0,
          previousQuantity: inv.quantityOnHand,
          newQuantity: inv.quantityOnHand,
          notes: `Minimum threshold changed from ${prevThreshold ?? 'Default'} to ${threshold ?? 'Default'}`,
          createdBy: currentUser.id,
          createdAt: now,
        });
      }
    });

    return { message: 'Product and stock threshold updated.' } as T;
  }

  if (invProductMatch && method === 'DELETE') {
    const productId = Number(invProductMatch[1]);
    await mutateLocalDb((db) => {
      const referenced =
        db.invoiceItems.some((it) => it.productId === productId) ||
        db.purchaseItems.some((pi) => pi.productId === productId);
      if (referenced) {
        throw new LocalHttpError(
          409,
          'Cannot delete this product because it is referenced by existing invoices or purchases.'
        );
      }
      const before = db.products.length;
      db.products = db.products.filter((p) => p.id !== productId);
      if (db.products.length === before) throw new LocalHttpError(404, 'Product not found.');
      db.inventory = db.inventory.filter((i) => i.productId !== productId);
      db.inventoryHistory = db.inventoryHistory.filter((h) => h.productId !== productId);
    });
    return { message: 'Product deleted from inventory.' } as T;
  }

  // 6. Purchases Management (Manual Stock — Recording Purchase Does NOT Change Inventory)
  if (method === 'GET' && pathname === '/purchases') {
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const status = (searchParams.get('status') || '').trim();
    const brandMap = new Map(dbCheck.brands.map((b) => [b.id, b.name]));
    const typeMap = new Map(dbCheck.types.map((t) => [t.id, t.name]));
    const sizeMap = new Map(dbCheck.sizes.map((s) => [s.id, s.name]));

    let list = [...dbCheck.purchases];
    if (q) {
      list = list.filter(
        (p) =>
          p.purchaseNumber.toLowerCase().includes(q) ||
          p.supplierName.toLowerCase().includes(q) ||
          p.supplierPhone.toLowerCase().includes(q) ||
          p.supplierInvoiceNo.toLowerCase().includes(q)
      );
    }
    if (status && ['paid', 'partial', 'unpaid'].includes(status)) {
      list = list.filter((p) => p.paymentStatus === status);
    }
    list.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.id - a.id);

    const items: PurchaseRecord[] = list.slice(0, 100).map((p) => ({
      id: p.id,
      purchaseNumber: p.purchaseNumber,
      supplierName: p.supplierName,
      supplierPhone: p.supplierPhone ?? '',
      supplierInvoiceNo: p.supplierInvoiceNo ?? '',
      purchaseDate: p.purchaseDate,
      subtotal: p.subtotal,
      discountAmount: p.discountAmount,
      totalAmount: p.totalAmount,
      amountPaid: p.amountPaid,
      remainingBalance: Math.max(0, Number((p.totalAmount - p.amountPaid).toFixed(2))),
      paymentStatus: p.paymentStatus,
      notes: p.notes ?? '',
      createdAt: p.createdAt,
      items: dbCheck.purchaseItems
        .filter((pi) => pi.purchaseId === p.id)
        .map((pi) => ({
          id: pi.id,
          productId: pi.productId,
          productName: pi.productName || pi.itemDescription,
          itemDescription: pi.itemDescription,
          brandId: pi.brandId,
          brandName: pi.brandId ? brandMap.get(pi.brandId) ?? null : null,
          tyreTypeId: pi.tyreTypeId,
          tyreTypeName: pi.tyreTypeId ? typeMap.get(pi.tyreTypeId) ?? null : null,
          sizeId: pi.sizeId,
          sizeName: pi.sizeId ? sizeMap.get(pi.sizeId) ?? null : null,
          quantity: pi.quantity,
          unitCost: pi.unitCost,
          lineTotal: pi.lineTotal,
        })),
    }));

    return { items } as T;
  }

  if (method === 'POST' && pathname === '/purchases') {
    const supplierName = String(body.supplierName ?? '').trim();
    const purchaseDate = String(body.purchaseDate ?? '').trim();
    if (!supplierName) throw new LocalHttpError(400, 'Supplier name is required.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      throw new LocalHttpError(400, 'Invalid purchase date.');
    }

    const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
    if (rawItems.length === 0) {
      throw new LocalHttpError(400, 'At least one purchase item is required.');
    }

    const computedItems = rawItems.map((it) => {
      const qty = Number(it.quantity);
      const unitCost = Number(it.unitCost);
      const pName = String(it.productName ?? '').trim();
      if (!pName) throw new LocalHttpError(400, 'Product name is required.');
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new LocalHttpError(400, 'Quantity must be greater than zero.');
      }
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new LocalHttpError(400, 'Purchase rate cannot be negative.');
      }
      const linePaise = Math.round(qty * toPaise(unitCost));
      return {
        productId: toNullableInt(it.productId),
        productName: pName,
        brandId: toNullableInt(it.brandId),
        tyreTypeId: toNullableInt(it.tyreTypeId),
        sizeId: toNullableInt(it.sizeId),
        quantity: qty,
        unitCost,
        linePaise,
        lineTotal: fromPaise(linePaise),
      };
    });

    const subtotalPaise = computedItems.reduce((s, i) => s + i.linePaise, 0);
    const discountPaise = toPaise(Number(body.discountAmount ?? 0));
    if (discountPaise < 0 || discountPaise > subtotalPaise) {
      throw new LocalHttpError(400, 'Discount cannot exceed purchase subtotal.');
    }
    const totalPaise = subtotalPaise - discountPaise;
    const paidPaise = toPaise(Number(body.amountPaid ?? 0));
    if (paidPaise < 0 || paidPaise > totalPaise) {
      throw new LocalHttpError(400, 'Amount paid cannot exceed total purchase amount.');
    }
    const paymentStatus: 'unpaid' | 'partial' | 'paid' =
      paidPaise === 0 ? 'unpaid' : paidPaise >= totalPaise ? 'paid' : 'partial';

    const created = await mutateLocalDb((db) => {
      const now = new Date().toISOString();
      const purId = nextId(db, 'purchases');
      let seq = purId;
      const existingNums = new Set(db.purchases.map((p) => p.purchaseNumber));
      let purchaseNumber = `PUR-${String(seq).padStart(4, '0')}`;
      while (existingNums.has(purchaseNumber)) {
        seq += 1;
        purchaseNumber = `PUR-${String(seq).padStart(4, '0')}`;
      }

      db.purchases.push({
        id: purId,
        purchaseNumber,
        supplierName,
        supplierPhone: String(body.supplierPhone ?? '').trim(),
        supplierInvoiceNo: String(body.supplierInvoiceNo ?? '').trim(),
        purchaseDate,
        subtotal: fromPaise(subtotalPaise),
        discountAmount: fromPaise(discountPaise),
        totalAmount: fromPaise(totalPaise),
        amountPaid: fromPaise(paidPaise),
        paymentStatus,
        notes: String(body.notes ?? '').trim(),
        isDemo: false,
        createdBy: currentUser.id,
        createdAt: now,
        updatedAt: now,
      });

      for (const item of computedItems) {
        db.purchaseItems.push({
          id: nextId(db, 'purchaseItems'),
          purchaseId: purId,
          productId: item.productId,
          productName: item.productName,
          itemDescription: item.productName,
          brandId: item.brandId,
          tyreTypeId: item.tyreTypeId,
          sizeId: item.sizeId,
          quantity: item.quantity,
          unitCost: item.unitCost,
          lineTotal: item.lineTotal,
        });
      }

      if (paidPaise > 0) {
        db.payments.push({
          id: nextId(db, 'payments'),
          paymentDate: purchaseDate,
          direction: 'outgoing',
          invoiceId: null,
          purchaseId: purId,
          amount: fromPaise(paidPaise),
          paymentMethod: String(body.paymentMethod ?? 'cash'),
          referenceNo: '',
          notes: `Initial payment for ${purchaseNumber}`,
          createdBy: currentUser.id,
          createdAt: now,
        });
      }

      return { id: purId, purchaseNumber };
    });

    return {
      message: `Purchase ${created.purchaseNumber} recorded. Update inventory manually if needed.`,
      ...created,
    } as T;
  }

  const purPayMatch = pathname.match(/^\/purchases\/(\d+)\/payments$/);
  if (method === 'POST' && purPayMatch) {
    const purId = Number(purPayMatch[1]);
    const amount = Number(body.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new LocalHttpError(400, 'Payment amount must be greater than zero.');
    }

    await mutateLocalDb((db) => {
      const pur = db.purchases.find((p) => p.id === purId);
      if (!pur) throw new LocalHttpError(404, 'Purchase record not found.');

      const totalPaise = toPaise(pur.totalAmount);
      const currentPaid = toPaise(pur.amountPaid);
      const addPaise = toPaise(amount);
      const nextPaid = currentPaid + addPaise;
      if (nextPaid > totalPaise) {
        throw new LocalHttpError(
          400,
          `Payment exceeds remaining balance of ₹${fromPaise(totalPaise - currentPaid)}.`
        );
      }

      const now = new Date().toISOString();
      pur.amountPaid = fromPaise(nextPaid);
      pur.paymentStatus = nextPaid >= totalPaise ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';
      pur.updatedAt = now;

      db.payments.push({
        id: nextId(db, 'payments'),
        paymentDate:
          typeof body.paymentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.paymentDate)
            ? body.paymentDate
            : todayIso(),
        direction: 'outgoing',
        invoiceId: null,
        purchaseId: purId,
        amount: fromPaise(addPaise),
        paymentMethod: String(body.paymentMethod ?? 'cash'),
        referenceNo: String(body.referenceNo ?? '').trim(),
        notes: String(body.notes ?? '').trim() || `Supplier payment for ${pur.purchaseNumber}`,
        createdBy: currentUser.id,
        createdAt: now,
      });
    });

    return { message: 'Supplier payment recorded.' } as T;
  }

  // 7. Billing, Service Receipts & Invoices
  if (method === 'GET' && pathname === '/invoices') {
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const status = (searchParams.get('status') || '').trim();
    const recordType = (searchParams.get('recordType') || '').trim();
    const dateFrom = (searchParams.get('dateFrom') || '').trim();
    const dateTo = (searchParams.get('dateTo') || '').trim();

    let list = [...dbCheck.invoices];
    if (q) {
      list = list.filter(
        (inv) =>
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerPhone.toLowerCase().includes(q) ||
          inv.vehicleNumber.toLowerCase().includes(q)
      );
    }
    if (recordType && ['receipt', 'bill'].includes(recordType)) {
      list = list.filter((inv) => inv.recordType === recordType);
    }
    if (status && ['paid', 'partial', 'unpaid'].includes(status)) {
      list = list.filter((inv) => inv.paymentStatus === status);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      list = list.filter((inv) => inv.invoiceDate >= dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      list = list.filter((inv) => inv.invoiceDate <= dateTo);
    }

    list.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.id - a.id);

    const itemCounts = new Map<number, number>();
    for (const it of dbCheck.invoiceItems) {
      itemCounts.set(it.invoiceId, (itemCounts.get(it.invoiceId) ?? 0) + 1);
    }

    return {
      items: list.slice(0, 150).map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        recordType: inv.recordType,
        receiptIssuedAt: inv.receiptIssuedAt,
        billedAt: inv.billedAt,
        customerName: inv.customerName,
        customerPhone: inv.customerPhone ?? '',
        vehicleNumber: inv.vehicleNumber ?? '',
        vehicleType: inv.vehicleType ?? '',
        invoiceDate: inv.invoiceDate,
        deliveryDate: inv.deliveryDate,
        isGstInvoice: inv.isGstInvoice,
        totalAmount: inv.totalAmount,
        amountPaid: inv.amountPaid,
        balanceDue: Math.max(0, Number((inv.totalAmount - inv.amountPaid).toFixed(2))),
        paymentStatus: inv.paymentStatus,
        shareToken: inv.shareToken ?? '',
        itemCount: itemCounts.get(inv.id) ?? 0,
        createdAt: inv.createdAt,
      })),
    } as T;
  }

  const invoiceIdMatch = pathname.match(/^\/invoices\/(\d+)$/);
  if (method === 'GET' && invoiceIdMatch) {
    const id = Number(invoiceIdMatch[1]);
    const invoice = buildCompleteInvoice(dbCheck, id);
    if (!invoice) throw new LocalHttpError(404, 'Invoice not found.');
    return { invoice } as T;
  }

  if (method === 'POST' && pathname === '/invoices') {
    const customerName = String(body.customerName ?? '').trim();
    if (!customerName) throw new LocalHttpError(400, 'Customer name is required.');
    const invoiceDate = String(body.invoiceDate ?? todayIso()).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) {
      throw new LocalHttpError(400, 'Invalid invoice date.');
    }
    const deliveryDate =
      typeof body.deliveryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deliveryDate)
        ? body.deliveryDate
        : null;
    const recordType = body.recordType === 'receipt' ? 'receipt' : 'bill';
    const isReceipt = recordType === 'receipt';
    if (isReceipt && !deliveryDate) {
      throw new LocalHttpError(400, 'Delivery date is required when issuing a Service Receipt.');
    }

    const rawItems = (Array.isArray(body.items) ? body.items : []) as RawInvoiceItemInput[];
    const discountAmount = Math.max(0, Number(body.discountAmount ?? 0) || 0);
    const amountPaid = Math.max(0, Number(body.amountPaid ?? 0) || 0);

    const created = await mutateLocalDb((db) => {
      const cfg = db.shopSettings;
      const canChargeGst = Boolean(cfg.isGstRegistered && cfg.gstin.trim());
      const calc = computeInvoiceTotals(
        rawItems,
        discountAmount,
        canChargeGst,
        cfg.defaultGstRate,
        cfg.gstPricingMode
      );

      const paidPaise = toPaise(amountPaid);
      if (paidPaise > calc.totalPaise) {
        throw new LocalHttpError(400, 'Amount paid cannot exceed the final bill amount.');
      }

      const paymentStatus: 'unpaid' | 'partial' | 'paid' =
        paidPaise === 0 ? 'unpaid' : paidPaise >= calc.totalPaise ? 'paid' : 'partial';

      const existingNums = new Set(db.invoices.map((i) => i.invoiceNumber));
      let seq = cfg.nextInvoiceNumber || 1;
      let invoiceNumber = `${cfg.invoicePrefix}-${String(seq).padStart(4, '0')}`;
      while (existingNums.has(invoiceNumber)) {
        seq += 1;
        invoiceNumber = `${cfg.invoicePrefix}-${String(seq).padStart(4, '0')}`;
      }
      cfg.nextInvoiceNumber = seq + 1;

      const now = new Date().toISOString();
      const customerPhone = String(body.customerPhone ?? '').trim();
      const customerAddress = String(body.customerAddress ?? '').trim();
      const vehicleNumber = String(body.vehicleNumber ?? '').trim();
      const vehicleType = String(body.vehicleType ?? '').trim();

      let customerId: number | null = null;
      if (customerPhone) {
        const existingCustomer = db.customers.find((c) => c.phone === customerPhone);
        if (existingCustomer) {
          customerId = existingCustomer.id;
          existingCustomer.name = customerName;
          if (vehicleNumber) existingCustomer.vehicleNumber = vehicleNumber;
          if (vehicleType) existingCustomer.vehicleType = vehicleType;
          if (customerAddress) existingCustomer.address = customerAddress;
          existingCustomer.updatedAt = now;
        }
      }
      if (!customerId) {
        customerId = nextId(db, 'customers');
        db.customers.push({
          id: customerId,
          name: customerName,
          phone: customerPhone,
          vehicleNumber,
          vehicleType,
          address: customerAddress,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        });
      }

      const invId = nextId(db, 'invoices');
      db.invoices.push({
        id: invId,
        invoiceNumber,
        recordType,
        receiptIssuedAt: isReceipt ? now : null,
        billedAt: isReceipt ? null : now,
        customerId,
        customerName,
        customerPhone,
        customerAddress,
        vehicleNumber,
        vehicleType,
        invoiceDate,
        deliveryDate,
        isGstInvoice: calc.isGstInvoice,
        gstRateApplied: calc.gstRateApplied,
        subtotal: fromPaise(calc.subtotalPaise),
        discountAmount: fromPaise(calc.discountPaise),
        gstAmount: fromPaise(calc.gstPaise),
        totalAmount: fromPaise(calc.totalPaise),
        amountPaid: fromPaise(paidPaise),
        paymentStatus,
        notes: String(body.notes ?? '').trim(),
        shareToken: randomHex(16),
        isDemo: false,
        createdBy: currentUser.id,
        createdAt: now,
        updatedAt: now,
      });

      const prodMap = new Map(db.products.map((p) => [p.id, p]));
      for (const item of calc.computedItems) {
        const unitCostAtSale = item.productId ? prodMap.get(item.productId)?.costPrice ?? null : null;
        db.invoiceItems.push({
          id: nextId(db, 'invoiceItems'),
          invoiceId: invId,
          itemType: item.itemType,
          productId: item.productId,
          jobServiceTypeId: item.jobServiceTypeId,
          serviceCategory: item.serviceCategory,
          description: item.description,
          categoryId: item.categoryId,
          brandId: item.brandId,
          tyreTypeId: item.tyreTypeId,
          sizeId: item.sizeId,
          tyreNumber: item.tyreNumber,
          vehicleDetails: item.vehicleDetails,
          deliveryDate: item.deliveryDate,
          jobNotes: item.jobNotes,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCostAtSale,
          lineTotal: item.lineTotal,
        });
      }

      if (paidPaise > 0) {
        db.payments.push({
          id: nextId(db, 'payments'),
          paymentDate: invoiceDate,
          direction: 'incoming',
          invoiceId: invId,
          purchaseId: null,
          amount: fromPaise(paidPaise),
          paymentMethod: String(body.paymentMethod ?? 'cash'),
          referenceNo: '',
          notes: `Initial payment for ${invoiceNumber}`,
          createdBy: currentUser.id,
          createdAt: now,
        });
      }

      db.invoiceAuditLogs.push({
        id: nextId(db, 'invoiceAuditLogs'),
        invoiceId: invId,
        action: isReceipt ? 'receipt_issued' : 'created',
        summary: isReceipt
          ? `Service Receipt ${invoiceNumber} issued for ${customerName} (Delivery: ${deliveryDate}, Est. Total: ₹${fromPaise(calc.totalPaise)})`
          : `Invoice ${invoiceNumber} created for ${customerName} (Total: ₹${fromPaise(calc.totalPaise)})`,
        editedBy: currentUser.id,
        createdAt: now,
      });

      return buildCompleteInvoice(db, invId)!;
    });

    return {
      message: isReceipt
        ? `Service Receipt ${created.invoiceNumber} issued! Same ID will be used on the Final Bill on delivery.`
        : `Invoice ${created.invoiceNumber} generated successfully.`,
      invoice: created,
    } as T;
  }

  if (method === 'PUT' && invoiceIdMatch) {
    const invoiceId = Number(invoiceIdMatch[1]);
    const customerName = String(body.customerName ?? '').trim();
    if (!customerName) throw new LocalHttpError(400, 'Customer name is required.');
    const invoiceDate = String(body.invoiceDate ?? todayIso()).trim();
    const deliveryDate =
      typeof body.deliveryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deliveryDate)
        ? body.deliveryDate
        : null;
    const rawItems = (Array.isArray(body.items) ? body.items : []) as RawInvoiceItemInput[];
    const discountAmount = Math.max(0, Number(body.discountAmount ?? 0) || 0);

    const updated = await mutateLocalDb((db) => {
      const inv = db.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new LocalHttpError(404, 'Invoice not found.');

      const cfg = db.shopSettings;
      const canChargeGst = Boolean(cfg.isGstRegistered && cfg.gstin.trim());
      const calc = computeInvoiceTotals(
        rawItems,
        discountAmount,
        canChargeGst,
        cfg.defaultGstRate,
        cfg.gstPricingMode
      );

      const paidPaise = toPaise(inv.amountPaid);
      if (calc.totalPaise < paidPaise) {
        throw new LocalHttpError(
          400,
          `Updated invoice total (₹${fromPaise(calc.totalPaise)}) cannot be less than already paid amount (₹${fromPaise(paidPaise)}).`
        );
      }

      const prevTotal = inv.totalAmount;
      const nextStatus: 'unpaid' | 'partial' | 'paid' =
        paidPaise === 0 ? 'unpaid' : paidPaise >= calc.totalPaise ? 'paid' : 'partial';
      const now = new Date().toISOString();

      inv.customerName = customerName;
      inv.customerPhone = String(body.customerPhone ?? '').trim();
      inv.customerAddress = String(body.customerAddress ?? '').trim();
      inv.vehicleNumber = String(body.vehicleNumber ?? '').trim();
      inv.vehicleType = String(body.vehicleType ?? '').trim();
      inv.invoiceDate = invoiceDate;
      inv.deliveryDate = deliveryDate;
      inv.isGstInvoice = calc.isGstInvoice;
      inv.gstRateApplied = calc.gstRateApplied;
      inv.subtotal = fromPaise(calc.subtotalPaise);
      inv.discountAmount = fromPaise(calc.discountPaise);
      inv.gstAmount = fromPaise(calc.gstPaise);
      inv.totalAmount = fromPaise(calc.totalPaise);
      inv.paymentStatus = nextStatus;
      inv.notes = String(body.notes ?? '').trim();
      inv.updatedAt = now;

      db.invoiceItems = db.invoiceItems.filter((it) => it.invoiceId !== invoiceId);
      const prodMap = new Map(db.products.map((p) => [p.id, p]));
      for (const item of calc.computedItems) {
        const unitCostAtSale = item.productId ? prodMap.get(item.productId)?.costPrice ?? null : null;
        db.invoiceItems.push({
          id: nextId(db, 'invoiceItems'),
          invoiceId,
          itemType: item.itemType,
          productId: item.productId,
          jobServiceTypeId: item.jobServiceTypeId,
          serviceCategory: item.serviceCategory,
          description: item.description,
          categoryId: item.categoryId,
          brandId: item.brandId,
          tyreTypeId: item.tyreTypeId,
          sizeId: item.sizeId,
          tyreNumber: item.tyreNumber,
          vehicleDetails: item.vehicleDetails,
          deliveryDate: item.deliveryDate,
          jobNotes: item.jobNotes,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCostAtSale,
          lineTotal: item.lineTotal,
        });
      }

      db.invoiceAuditLogs.push({
        id: nextId(db, 'invoiceAuditLogs'),
        invoiceId,
        action: 'updated',
        summary: `Updated ${inv.invoiceNumber} (total ₹${prevTotal} → ₹${inv.totalAmount})`,
        editedBy: currentUser.id,
        createdAt: now,
      });

      return buildCompleteInvoice(db, invoiceId)!;
    });

    return {
      message: `Invoice ${updated.invoiceNumber} updated with audit log.`,
      invoice: updated,
    } as T;
  }

  const invPayMatch = pathname.match(/^\/invoices\/(\d+)\/payments$/);
  if (method === 'POST' && invPayMatch) {
    const invoiceId = Number(invPayMatch[1]);
    const amount = Number(body.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new LocalHttpError(400, 'Payment amount must be greater than zero.');
    }

    const updated = await mutateLocalDb((db) => {
      const inv = db.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new LocalHttpError(404, 'Invoice not found.');

      const totalPaise = toPaise(inv.totalAmount);
      const currentPaidPaise = toPaise(inv.amountPaid);
      const addPaise = toPaise(amount);
      const nextPaidPaise = currentPaidPaise + addPaise;

      if (nextPaidPaise > totalPaise) {
        throw new LocalHttpError(
          400,
          `Payment exceeds balance due of ₹${fromPaise(totalPaise - currentPaidPaise)}.`
        );
      }

      const nextStatus: 'unpaid' | 'partial' | 'paid' =
        nextPaidPaise >= totalPaise ? 'paid' : nextPaidPaise > 0 ? 'partial' : 'unpaid';
      const now = new Date().toISOString();
      const methodStr = String(body.paymentMethod ?? 'cash');

      inv.amountPaid = fromPaise(nextPaidPaise);
      inv.paymentStatus = nextStatus;
      inv.updatedAt = now;

      db.payments.push({
        id: nextId(db, 'payments'),
        paymentDate:
          typeof body.paymentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.paymentDate)
            ? body.paymentDate
            : todayIso(),
        direction: 'incoming',
        invoiceId,
        purchaseId: null,
        amount: fromPaise(addPaise),
        paymentMethod: methodStr,
        referenceNo: String(body.referenceNo ?? '').trim(),
        notes: String(body.notes ?? '').trim() || `Payment received for ${inv.invoiceNumber}`,
        createdBy: currentUser.id,
        createdAt: now,
      });

      db.invoiceAuditLogs.push({
        id: nextId(db, 'invoiceAuditLogs'),
        invoiceId,
        action: 'payment_recorded',
        summary: `Recorded ${methodStr.toUpperCase()} payment of ₹${fromPaise(addPaise)} (Total paid: ₹${fromPaise(nextPaidPaise)}, Status: ${nextStatus})`,
        editedBy: currentUser.id,
        createdAt: now,
      });

      return buildCompleteInvoice(db, invoiceId)!;
    });

    return { message: 'Payment recorded successfully.', invoice: updated } as T;
  }

  const convertMatch = pathname.match(/^\/invoices\/(\d+)\/convert-to-bill$/);
  if (method === 'POST' && convertMatch) {
    const invoiceId = Number(convertMatch[1]);
    const amountPaidNow = Math.max(0, Number(body.amountPaidNow ?? 0) || 0);

    const converted = await mutateLocalDb((db) => {
      const inv = db.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new LocalHttpError(404, 'Service Receipt not found.');
      if (inv.recordType === 'bill') {
        throw new LocalHttpError(400, `Document ${inv.invoiceNumber} is already a Final Bill.`);
      }

      const totalPaise = toPaise(inv.totalAmount);
      const currentPaidPaise = toPaise(inv.amountPaid);
      const addPaise = toPaise(amountPaidNow);
      const nextPaidPaise = currentPaidPaise + addPaise;

      if (nextPaidPaise > totalPaise) {
        throw new LocalHttpError(
          400,
          `Payment exceeds balance due of ₹${fromPaise(totalPaise - currentPaidPaise)}.`
        );
      }

      const nextStatus: 'unpaid' | 'partial' | 'paid' =
        nextPaidPaise >= totalPaise ? 'paid' : nextPaidPaise > 0 ? 'partial' : 'unpaid';
      const now = new Date().toISOString();
      const billDate =
        typeof body.billDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.billDate)
          ? body.billDate
          : todayIso();

      inv.recordType = 'bill';
      inv.billedAt = now;
      inv.invoiceDate = billDate;
      if (typeof body.deliveryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.deliveryDate)) {
        inv.deliveryDate = body.deliveryDate;
      }
      inv.amountPaid = fromPaise(nextPaidPaise);
      inv.paymentStatus = nextStatus;
      if (body.notes !== undefined) {
        inv.notes = String(body.notes ?? '').trim();
      }
      inv.updatedAt = now;

      if (addPaise > 0) {
        db.payments.push({
          id: nextId(db, 'payments'),
          paymentDate: billDate,
          direction: 'incoming',
          invoiceId,
          purchaseId: null,
          amount: fromPaise(addPaise),
          paymentMethod: String(body.paymentMethod ?? 'cash'),
          referenceNo: String(body.referenceNo ?? '').trim(),
          notes: `Delivery payment upon billing ${inv.invoiceNumber}`,
          createdBy: currentUser.id,
          createdAt: now,
        });
      }

      db.invoiceAuditLogs.push({
        id: nextId(db, 'invoiceAuditLogs'),
        invoiceId,
        action: 'converted_to_bill',
        summary: `Service Receipt ${inv.invoiceNumber} converted to Final Bill (Total: ₹${fromPaise(totalPaise)}, Paid: ₹${fromPaise(nextPaidPaise)}, Status: ${nextStatus})`,
        editedBy: currentUser.id,
        createdAt: now,
      });

      return buildCompleteInvoice(db, invoiceId)!;
    });

    return {
      message: `Converted Service Receipt ${converted.invoiceNumber} to Final Bill with the same Unique ID!`,
      invoice: converted,
    } as T;
  }

  // 8. Expenses
  if (method === 'GET' && pathname === '/expenses') {
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const category = (searchParams.get('category') || '').trim();
    const dateFrom = (searchParams.get('dateFrom') || '').trim();
    const dateTo = (searchParams.get('dateTo') || '').trim();

    let list = [...dbCheck.expenses];
    if (q) {
      list = list.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.paidTo.toLowerCase().includes(q) ||
          e.notes.toLowerCase().includes(q)
      );
    }
    if (category) list = list.filter((e) => e.category === category);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      list = list.filter((e) => e.expenseDate >= dateFrom);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      list = list.filter((e) => e.expenseDate <= dateTo);
    }

    list.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.id - a.id);
    const items = list.slice(0, 200);
    const categories = Array.from(new Set(dbCheck.expenses.map((e) => e.category))).sort();

    return {
      items,
      totalAmount: Number(items.reduce((acc, item) => acc + item.amount, 0).toFixed(2)),
      categories,
    } as T;
  }

  if (method === 'POST' && pathname === '/expenses') {
    const expenseDate = String(body.expenseDate ?? '').trim();
    const category = String(body.category ?? '').trim();
    const title = String(body.title ?? '').trim();
    const amount = Number(body.amount ?? 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
      throw new LocalHttpError(400, 'Valid expense date is required.');
    }
    if (!category) throw new LocalHttpError(400, 'Category is required.');
    if (!title) throw new LocalHttpError(400, 'Expense description is required.');
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new LocalHttpError(400, 'Amount must be greater than zero.');
    }

    const id = await mutateLocalDb((db) => {
      const now = new Date().toISOString();
      const newId = nextId(db, 'expenses');
      db.expenses.push({
        id: newId,
        expenseDate,
        category,
        title,
        amount,
        paymentMethod: (body.paymentMethod ?? 'cash') as
          | 'cash'
          | 'upi'
          | 'card'
          | 'bank_transfer'
          | 'other',
        paidTo: String(body.paidTo ?? '').trim(),
        referenceNo: String(body.referenceNo ?? '').trim(),
        notes: String(body.notes ?? '').trim(),
        isDemo: false,
        createdBy: currentUser.id,
        createdAt: now,
        updatedAt: now,
      });
      return newId;
    });

    return { message: 'Shop expense recorded successfully.', id } as T;
  }

  const expenseIdMatch = pathname.match(/^\/expenses\/(\d+)$/);
  if (method === 'PUT' && expenseIdMatch) {
    const id = Number(expenseIdMatch[1]);
    const expenseDate = String(body.expenseDate ?? '').trim();
    const category = String(body.category ?? '').trim();
    const title = String(body.title ?? '').trim();
    const amount = Number(body.amount ?? 0);

    await mutateLocalDb((db) => {
      const exp = db.expenses.find((e) => e.id === id);
      if (!exp) throw new LocalHttpError(404, 'Expense record not found.');
      exp.expenseDate = expenseDate;
      exp.category = category;
      exp.title = title;
      exp.amount = amount;
      exp.paymentMethod = (body.paymentMethod ?? 'cash') as
        | 'cash'
        | 'upi'
        | 'card'
        | 'bank_transfer'
        | 'other';
      exp.paidTo = String(body.paidTo ?? '').trim();
      exp.referenceNo = String(body.referenceNo ?? '').trim();
      exp.notes = String(body.notes ?? '').trim();
      exp.updatedAt = new Date().toISOString();
    });

    return { message: 'Expense updated successfully.' } as T;
  }

  if (method === 'DELETE' && expenseIdMatch) {
    const id = Number(expenseIdMatch[1]);
    await mutateLocalDb((db) => {
      const before = db.expenses.length;
      db.expenses = db.expenses.filter((e) => e.id !== id);
      if (db.expenses.length === before) throw new LocalHttpError(404, 'Expense record not found.');
    });
    return { message: 'Expense deleted.' } as T;
  }

  // 9. Reports
  const reportMatch = pathname.match(/^\/reports\/([a-z-]+)$/);
  if (method === 'GET' && reportMatch) {
    const type = reportMatch[1] as ReportTypeKey;
    const report = await getLocalReportPreview(
      type,
      searchParams.get('startDate') || undefined,
      searchParams.get('endDate') || undefined
    );
    return report as T;
  }

  throw new LocalHttpError(404, `Local route not found: ${method} ${pathname}`);
}
