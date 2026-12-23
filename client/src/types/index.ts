export interface OwnerUser {
  id: number;
  fullName: string;
  username: string;
  email: string;
  role: 'owner';
}

export interface PublicShopInfo {
  shopName: string;
  shopAddress: string;
  logoDataUrl: string | null;
  isGstRegistered: boolean;
}

export interface ShopSettings {
  id: number;
  shopName: string;
  shopAddress: string;
  phone: string;
  alternatePhone: string;
  email: string;
  logoDataUrl: string | null;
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
  updatedAt: string;
}

export interface DropdownOption {
  id: number;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: string;
}

export interface JobServiceOption extends DropdownOption {
  serviceCategory: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
  defaultPrice: number;
}

export interface InventoryItemRecord {
  inventoryId: number;
  productId: number;
  sku: string;
  name: string;
  tyreNumber: string;
  itemKind: 'tyre' | 'tube' | 'repair_material' | 'other';
  categoryId: number | null;
  categoryName: string | null;
  brandId: number | null;
  brandName: string | null;
  tyreTypeId: number | null;
  tyreTypeName: string | null;
  sizeId: number | null;
  sizeName: string | null;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  description: string;
  quantityOnHand: number;
  lowStockThreshold: number | null;
  effectiveThreshold: number;
  isLowStock: boolean;
  storageLocation: string;
  notes: string;
  lastManualUpdateAt: string;
}

export interface InventoryHistoryRecord {
  id: number;
  productId: number;
  productName: string;
  actionType: string;
  quantityChange: number;
  previousQuantity: number;
  newQuantity: number;
  notes: string;
  createdByName: string;
  createdAt: string;
}

export interface PurchaseRecord {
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
  remainingBalance: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  notes: string;
  createdAt: string;
  items: Array<{
    id: number;
    productId: number | null;
    productName: string;
    itemDescription: string;
    brandId: number | null;
    brandName: string | null;
    tyreTypeId: number | null;
    tyreTypeName: string | null;
    sizeId: number | null;
    sizeName: string | null;
    quantity: number;
    unitCost: number;
    lineTotal: number;
  }>;
}

export interface InvoiceSummaryRecord {
  id: number;
  invoiceNumber: string;
  recordType: 'receipt' | 'bill';
  receiptIssuedAt: string | null;
  billedAt: string | null;
  customerName: string;
  customerPhone: string;
  vehicleNumber: string;
  vehicleType: string;
  invoiceDate: string;
  deliveryDate: string | null;
  isGstInvoice: boolean;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  shareToken: string;
  itemCount: number;
  createdAt: string;
}

export interface InvoiceLineItem {
  id?: number;
  itemType: 'product' | 'service';
  productId: number | null;
  jobServiceTypeId: number | null;
  serviceCategory: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
  description: string;
  categoryId: number | null;
  categoryName?: string | null;
  brandId: number | null;
  brandName?: string | null;
  tyreTypeId: number | null;
  tyreTypeName?: string | null;
  sizeId: number | null;
  sizeName?: string | null;
  tyreNumber: string;
  vehicleDetails: string;
  deliveryDate: string | null;
  jobNotes: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface FullInvoiceRecord {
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
  balanceDue: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  notes: string;
  shareToken: string;
  createdAt: string;
  updatedAt: string;
  shop: {
    shopName: string;
    shopAddress: string;
    phone: string;
    alternatePhone: string;
    email: string;
    logoDataUrl: string | null;
    isGstRegistered: boolean;
    gstin: string;
    invoiceTitle: string;
    invoiceTerms: string;
    invoiceFooterNote: string;
  };
  items: InvoiceLineItem[];
  payments: Array<{
    id: number;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    referenceNo: string;
    notes: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    summary: string;
    editedByName: string;
    createdAt: string;
  }>;
}

export interface DropdownCatalog {
  categories: DropdownOption[];
  brands: DropdownOption[];
  types: DropdownOption[];
  sizes: DropdownOption[];
  jobTypes: JobServiceOption[];
}

export type DateRangePreset = 'today' | '7d' | 'month' | 'year' | 'custom';
export type SalesGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface DashboardOverviewResponse {
  filters: {
    range: DateRangePreset;
    startDate: string;
    endDate: string;
    salesGranularity: SalesGranularity;
  };
  summary: {
    todaysSales: number;
    monthlySales: number;
    totalInventoryItems: number;
    totalStockUnits: number;
    lowStockItems: number;
    totalBillsGenerated: number;
    pendingReceiptsCount?: number;
    estimatedMonthlyProfit: number;
    monthlyCogs: number;
    monthlyPurchases: number;
    monthlyExpenses: number;
  };
  salesAnalytics: {
    granularity: SalesGranularity;
    totalSales: number;
    totalBills: number;
    comparison: {
      previousStartDate: string;
      previousEndDate: string;
      previousSales: number;
      previousBills: number;
      difference: number;
      percentChange: number;
    };
    series: Array<{
      dateKey: string;
      label: string;
      sales: number;
      bills: number;
    }>;
  };
  financialAnalytics: {
    summary: {
      revenue: number;
      productSales: number;
      serviceIncome: number;
      cogs: number;
      purchases: number;
      expenses: number;
      estimatedProfit: number;
      netCashFlow: number;
    };
    profitLimitationNote: string;
    series: Array<{
      periodKey: string;
      label: string;
      revenue: number;
      cogs: number;
      purchases: number;
      expenses: number;
      estimatedProfit: number;
    }>;
  };
  inventoryAnalytics: {
    byCategory: Array<{
      name: string;
      totalQuantity: number;
      itemCount: number;
    }>;
    byBrand: Array<{
      name: string;
      totalQuantity: number;
      itemCount: number;
    }>;
    byProduct: Array<{
      name: string;
      quantity: number;
      threshold: number;
    }>;
    lowStockProducts: Array<{
      id: number;
      productId: number;
      name: string;
      sku: string | null;
      category: string | null;
      brand: string | null;
      quantityOnHand: number;
      threshold: number;
      unit: string;
    }>;
  };
  serviceAnalytics: {
    hasData: boolean;
    breakdown: Array<{
      category: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
      label: string;
      revenue: number;
      count: number;
      quantity: number;
    }>;
    punctureJobs: {
      count: number;
      quantity: number;
      revenue: number;
    };
  };
}

export interface ExpenseRecord {
  id: number;
  expenseDate: string;
  category: string;
  title: string;
  amount: number;
  paymentMethod: 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other';
  paidTo: string;
  referenceNo: string;
  notes: string;
  createdAt: string;
}

export type ReportTypeKey =
  | 'daily-sales'
  | 'weekly-sales'
  | 'monthly-sales'
  | 'yearly-sales'
  | 'purchases'
  | 'expenses'
  | 'inventory'
  | 'low-stock'
  | 'profit-loss'
  | 'customer-payments';

export interface ReportPreviewResponse {
  reportType: ReportTypeKey;
  title: string;
  startDate: string;
  endDate: string;
  summary: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
  note?: string;
}
