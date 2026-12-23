import type {
  DashboardOverviewResponse,
  DateRangePreset,
  ReportPreviewResponse,
  ReportTypeKey,
  SalesGranularity,
} from '../types';
import { type LocalDatabaseSnapshot, getLocalDb } from './db';

function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function resolveDateRange(
  range: DateRangePreset,
  customStart?: string,
  customEnd?: string
): {
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
} {
  const now = new Date();
  const today = formatIsoDate(now);

  if (range === 'today') {
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yStr = formatIsoDate(yesterday);
    return { startDate: today, endDate: today, prevStartDate: yStr, prevEndDate: yStr };
  }
  if (range === '7d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    const prevEnd = new Date(start);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - 6);
    return {
      startDate: formatIsoDate(start),
      endDate: today,
      prevStartDate: formatIsoDate(prevStart),
      prevEndDate: formatIsoDate(prevEnd),
    };
  }
  if (range === 'year') {
    const start = new Date(now.getFullYear(), 0, 1);
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(now.getFullYear() - 1, 11, 31);
    return {
      startDate: formatIsoDate(start),
      endDate: today,
      prevStartDate: formatIsoDate(prevStart),
      prevEndDate: formatIsoDate(prevEnd),
    };
  }
  if (range === 'custom' && customStart && customEnd) {
    const sStr = customStart <= customEnd ? customStart : customEnd;
    const eStr = customStart <= customEnd ? customEnd : customStart;
    const sDate = new Date(`${sStr}T00:00:00`);
    const eDate = new Date(`${eStr}T00:00:00`);
    const diffDays = Math.max(
      0,
      Math.round((eDate.getTime() - sDate.getTime()) / (24 * 60 * 60 * 1000))
    );
    const prevEnd = new Date(sDate);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - diffDays);
    return {
      startDate: sStr,
      endDate: eStr,
      prevStartDate: formatIsoDate(prevStart),
      prevEndDate: formatIsoDate(prevEnd),
    };
  }

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  return {
    startDate: formatIsoDate(monthStart),
    endDate: today,
    prevStartDate: formatIsoDate(prevMonthStart),
    prevEndDate: formatIsoDate(prevMonthEnd),
  };
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function weekStartIso(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMon);
  return formatIsoDate(d);
}

function getBucket(
  dateStr: string,
  granularity: 'daily' | 'weekly' | 'monthly' | 'yearly'
): { key: string; label: string } {
  const [yr, mo, dy] = dateStr.split('-');
  const mName = MONTH_SHORT[Math.max(0, Number(mo) - 1)] ?? mo;
  if (granularity === 'daily') {
    return { key: dateStr, label: `${dy} ${mName}` };
  }
  if (granularity === 'weekly') {
    const wk = weekStartIso(dateStr);
    const [, wMo, wDy] = wk.split('-');
    const wMonthName = MONTH_SHORT[Math.max(0, Number(wMo) - 1)] ?? wMo;
    return { key: wk, label: `Wk ${wDy} ${wMonthName}` };
  }
  if (granularity === 'monthly') {
    return { key: `${yr}-${mo}-01`, label: `${mName} ${yr.slice(2)}` };
  }
  return { key: `${yr}-01-01`, label: yr };
}

function computeCogsForInvoices(db: LocalDatabaseSnapshot, invoiceIds: Set<number>): number {
  const productMap = new Map(db.products.map((p) => [p.id, p]));
  let total = 0;
  for (const item of db.invoiceItems) {
    if (!invoiceIds.has(item.invoiceId)) continue;
    if (item.productId !== null) {
      const prod = productMap.get(item.productId);
      const unitCost = item.unitCostAtSale ?? prod?.costPrice ?? 0;
      total += item.quantity * unitCost;
    }
  }
  return Number(total.toFixed(2));
}

export async function getLocalDashboardOverview(params: {
  range?: DateRangePreset;
  startDate?: string;
  endDate?: string;
  salesGranularity?: SalesGranularity;
}): Promise<DashboardOverviewResponse> {
  const db = await getLocalDb();
  const range = params.range ?? 'month';
  const salesGranularity = params.salesGranularity ?? 'daily';
  const { startDate, endDate, prevStartDate, prevEndDate } = resolveDateRange(
    range,
    params.startDate,
    params.endDate
  );

  const today = formatIsoDate(new Date());
  const currentMonthPrefix = today.slice(0, 7);

  const allBills = db.invoices.filter((inv) => inv.recordType === 'bill');
  const pendingReceiptsCount = db.invoices.filter((inv) => inv.recordType === 'receipt').length;

  const todaysSales = Number(
    allBills
      .filter((b) => b.invoiceDate === today)
      .reduce((s, b) => s + b.totalAmount, 0)
      .toFixed(2)
  );
  const monthlyBills = allBills.filter((b) => b.invoiceDate.startsWith(currentMonthPrefix));
  const monthlySales = Number(
    monthlyBills.reduce((s, b) => s + b.totalAmount, 0).toFixed(2)
  );
  const monthlyCogs = computeCogsForInvoices(
    db,
    new Set(monthlyBills.map((b) => b.id))
  );
  const monthlyPurchases = Number(
    db.purchases
      .filter((p) => p.purchaseDate.startsWith(currentMonthPrefix))
      .reduce((s, p) => s + p.totalAmount, 0)
      .toFixed(2)
  );
  const monthlyExpenses = Number(
    db.expenses
      .filter((e) => e.expenseDate.startsWith(currentMonthPrefix))
      .reduce((s, e) => s + e.amount, 0)
      .toFixed(2)
  );
  const estimatedMonthlyProfit = Number((monthlySales - monthlyCogs - monthlyExpenses).toFixed(2));

  const rangeBills = allBills.filter(
    (b) => b.invoiceDate >= startDate && b.invoiceDate <= endDate
  );
  const rangeBillIds = new Set(rangeBills.map((b) => b.id));
  const rangeRevenue = Number(rangeBills.reduce((s, b) => s + b.totalAmount, 0).toFixed(2));
  const rangeCogs = computeCogsForInvoices(db, rangeBillIds);
  const rangePurchases = Number(
    db.purchases
      .filter((p) => p.purchaseDate >= startDate && p.purchaseDate <= endDate)
      .reduce((s, p) => s + p.totalAmount, 0)
      .toFixed(2)
  );
  const rangeExpenses = Number(
    db.expenses
      .filter((e) => e.expenseDate >= startDate && e.expenseDate <= endDate)
      .reduce((s, e) => s + e.amount, 0)
      .toFixed(2)
  );

  let rangeProductSales = 0;
  let rangeServiceIncome = 0;
  for (const it of db.invoiceItems) {
    if (!rangeBillIds.has(it.invoiceId)) continue;
    if (it.serviceCategory === 'tyre_sale') rangeProductSales += it.lineTotal;
    else rangeServiceIncome += it.lineTotal;
  }

  const prevBills = allBills.filter(
    (b) => b.invoiceDate >= prevStartDate && b.invoiceDate <= prevEndDate
  );
  const previousSales = Number(prevBills.reduce((s, b) => s + b.totalAmount, 0).toFixed(2));
  const salesDiff = Number((rangeRevenue - previousSales).toFixed(2));
  const percentChange =
    previousSales > 0
      ? Number(((salesDiff / previousSales) * 100).toFixed(1))
      : rangeRevenue > 0
        ? 100
        : 0;

  // Sales Series
  const salesBucketMap = new Map<string, { dateKey: string; label: string; sales: number; bills: number }>();
  for (const bill of rangeBills) {
    const b = getBucket(bill.invoiceDate, salesGranularity);
    const existing = salesBucketMap.get(b.key) ?? {
      dateKey: b.key,
      label: b.label,
      sales: 0,
      bills: 0,
    };
    existing.sales = Number((existing.sales + bill.totalAmount).toFixed(2));
    existing.bills += 1;
    salesBucketMap.set(b.key, existing);
  }
  const salesSeries = Array.from(salesBucketMap.values()).sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey)
  );

  // Financial Series
  const finGranularity = range === 'today' || range === '7d' ? 'daily' : 'monthly';
  const finMap = new Map<
    string,
    { periodKey: string; label: string; revenue: number; cogs: number; purchases: number; expenses: number }
  >();
  const ensureFin = (dateStr: string) => {
    const b = getBucket(dateStr, finGranularity);
    let rec = finMap.get(b.key);
    if (!rec) {
      rec = { periodKey: b.key, label: b.label, revenue: 0, cogs: 0, purchases: 0, expenses: 0 };
      finMap.set(b.key, rec);
    }
    return rec;
  };
  const productMap = new Map(db.products.map((p) => [p.id, p]));
  const billDateMap = new Map(rangeBills.map((b) => [b.id, b.invoiceDate]));

  for (const bill of rangeBills) {
    const rec = ensureFin(bill.invoiceDate);
    rec.revenue = Number((rec.revenue + bill.totalAmount).toFixed(2));
  }
  for (const item of db.invoiceItems) {
    const bDate = billDateMap.get(item.invoiceId);
    if (!bDate || item.productId === null) continue;
    const prod = productMap.get(item.productId);
    const unitCost = item.unitCostAtSale ?? prod?.costPrice ?? 0;
    const rec = ensureFin(bDate);
    rec.cogs = Number((rec.cogs + item.quantity * unitCost).toFixed(2));
  }
  for (const pur of db.purchases) {
    if (pur.purchaseDate < startDate || pur.purchaseDate > endDate) continue;
    const rec = ensureFin(pur.purchaseDate);
    rec.purchases = Number((rec.purchases + pur.totalAmount).toFixed(2));
  }
  for (const exp of db.expenses) {
    if (exp.expenseDate < startDate || exp.expenseDate > endDate) continue;
    const rec = ensureFin(exp.expenseDate);
    rec.expenses = Number((rec.expenses + exp.amount).toFixed(2));
  }

  const financialSeries = Array.from(finMap.values())
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey))
    .map((r) => ({
      ...r,
      estimatedProfit: Number((r.revenue - r.cogs - r.expenses).toFixed(2)),
    }));

  // Inventory Analytics
  const defaultThreshold = db.shopSettings.defaultLowStockThreshold ?? 5;
  const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
  const brandMap = new Map(db.brands.map((b) => [b.id, b.name]));

  let totalStockUnits = 0;
  let lowStockItems = 0;
  const byCategoryMap = new Map<string, { name: string; totalQuantity: number; itemCount: number }>();
  const byBrandMap = new Map<string, { name: string; totalQuantity: number; itemCount: number }>();
  const byProductList: Array<{ name: string; quantity: number; threshold: number }> = [];
  const lowStockList: DashboardOverviewResponse['inventoryAnalytics']['lowStockProducts'] = [];

  for (const inv of db.inventory) {
    const prod = productMap.get(inv.productId);
    if (!prod) continue;
    const threshold = inv.lowStockThreshold ?? defaultThreshold;
    const catName = (prod.categoryId ? catMap.get(prod.categoryId) : null) ?? 'Uncategorized';
    const brandName = (prod.brandId ? brandMap.get(prod.brandId) : null) ?? 'Unbranded';

    totalStockUnits += inv.quantityOnHand;
    if (inv.quantityOnHand <= threshold) {
      lowStockItems += 1;
      lowStockList.push({
        id: inv.id,
        productId: prod.id,
        name: prod.name,
        sku: prod.sku || null,
        category: prod.categoryId ? (catMap.get(prod.categoryId) ?? null) : null,
        brand: prod.brandId ? (brandMap.get(prod.brandId) ?? null) : null,
        quantityOnHand: inv.quantityOnHand,
        threshold,
        unit: prod.unit,
      });
    }

    const cEntry = byCategoryMap.get(catName) ?? { name: catName, totalQuantity: 0, itemCount: 0 };
    cEntry.totalQuantity += inv.quantityOnHand;
    cEntry.itemCount += 1;
    byCategoryMap.set(catName, cEntry);

    const bEntry = byBrandMap.get(brandName) ?? { name: brandName, totalQuantity: 0, itemCount: 0 };
    bEntry.totalQuantity += inv.quantityOnHand;
    bEntry.itemCount += 1;
    byBrandMap.set(brandName, bEntry);

    byProductList.push({ name: prod.name, quantity: inv.quantityOnHand, threshold });
  }

  byProductList.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
  lowStockList.sort((a, b) => a.quantityOnHand - b.quantityOnHand || a.name.localeCompare(b.name));

  // Service Analytics
  const jobMap = new Map(db.jobTypes.map((j) => [j.id, j.name]));
  const serviceMap = new Map<
    'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service',
    { revenue: number; count: number; quantity: number }
  >();
  let punctureCount = 0;
  let punctureQty = 0;
  let punctureRev = 0;

  for (const it of db.invoiceItems) {
    if (!rangeBillIds.has(it.invoiceId)) continue;
    const prev = serviceMap.get(it.serviceCategory) ?? { revenue: 0, count: 0, quantity: 0 };
    prev.revenue = Number((prev.revenue + it.lineTotal).toFixed(2));
    prev.count += 1;
    prev.quantity += it.quantity;
    serviceMap.set(it.serviceCategory, prev);

    const jName = it.jobServiceTypeId ? jobMap.get(it.jobServiceTypeId) ?? '' : '';
    if (
      it.description.toLowerCase().includes('puncture') ||
      jName.toLowerCase().includes('puncture')
    ) {
      punctureCount += 1;
      punctureQty += it.quantity;
      punctureRev = Number((punctureRev + it.lineTotal).toFixed(2));
    }
  }

  const serviceBreakdown = (
    [
      { key: 'tyre_sale', label: 'Tyres Sold' },
      { key: 'tyre_repair', label: 'Total Repair Jobs' },
      { key: 'tyre_resole', label: 'Tyre Resole Jobs' },
      { key: 'other_service', label: 'Other Service Jobs' },
    ] as const
  ).map((item) => {
    const s = serviceMap.get(item.key) ?? { revenue: 0, count: 0, quantity: 0 };
    return {
      category: item.key,
      label: item.label,
      revenue: s.revenue,
      count: s.count,
      quantity: s.quantity,
    };
  });

  return {
    filters: { range, startDate, endDate, salesGranularity },
    summary: {
      todaysSales,
      monthlySales,
      totalInventoryItems: db.inventory.length,
      totalStockUnits,
      lowStockItems,
      totalBillsGenerated: allBills.length,
      pendingReceiptsCount,
      estimatedMonthlyProfit,
      monthlyCogs,
      monthlyPurchases,
      monthlyExpenses,
    },
    salesAnalytics: {
      granularity: salesGranularity,
      totalSales: rangeRevenue,
      totalBills: rangeBills.length,
      comparison: {
        previousStartDate: prevStartDate,
        previousEndDate: prevEndDate,
        previousSales,
        previousBills: prevBills.length,
        difference: salesDiff,
        percentChange,
      },
      series: salesSeries,
    },
    financialAnalytics: {
      summary: {
        revenue: rangeRevenue,
        productSales: Number(rangeProductSales.toFixed(2)),
        serviceIncome: Number(rangeServiceIncome.toFixed(2)),
        cogs: rangeCogs,
        purchases: rangePurchases,
        expenses: rangeExpenses,
        estimatedProfit: Number((rangeRevenue - rangeCogs - rangeExpenses).toFixed(2)),
        netCashFlow: Number((rangeRevenue - rangePurchases - rangeExpenses).toFixed(2)),
      },
      profitLimitationNote:
        'Estimated Profit = Revenue - COGS (linked product purchase cost) - Shop Expenses. Because inventory is maintained manually, unlinked custom tyre lines assume ₹0 COGS, and stock purchases are shown separately as cash outflows rather than direct period COGS.',
      series: financialSeries,
    },
    inventoryAnalytics: {
      byCategory: Array.from(byCategoryMap.values()).sort(
        (a, b) => b.totalQuantity - a.totalQuantity || a.name.localeCompare(b.name)
      ),
      byBrand: Array.from(byBrandMap.values()).sort(
        (a, b) => b.totalQuantity - a.totalQuantity || a.name.localeCompare(b.name)
      ),
      byProduct: byProductList.slice(0, 12),
      lowStockProducts: lowStockList.slice(0, 25),
    },
    serviceAnalytics: {
      hasData: serviceBreakdown.some((s) => s.count > 0 || s.revenue > 0),
      breakdown: serviceBreakdown,
      punctureJobs: {
        count: punctureCount,
        quantity: punctureQty,
        revenue: punctureRev,
      },
    },
  };
}

function rsText(n: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)}`;
}

function defaultRangeForReport(type: ReportTypeKey): { startDate: string; endDate: string } {
  const now = new Date();
  const today = formatIsoDate(now);
  if (type === 'yearly-sales') {
    return { startDate: formatIsoDate(new Date(now.getFullYear() - 2, 0, 1)), endDate: today };
  }
  if (type === 'monthly-sales' || type === 'profit-loss') {
    return { startDate: formatIsoDate(new Date(now.getFullYear(), 0, 1)), endDate: today };
  }
  return { startDate: formatIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)), endDate: today };
}

export async function getLocalReportPreview(
  type: ReportTypeKey,
  rawStart?: string,
  rawEnd?: string
): Promise<ReportPreviewResponse> {
  const db = await getLocalDb();
  const defaults = defaultRangeForReport(type);
  const s0 = rawStart ?? defaults.startDate;
  const e0 = rawEnd ?? defaults.endDate;
  const startDate = s0 <= e0 ? s0 : e0;
  const endDate = s0 <= e0 ? e0 : s0;

  if (
    type === 'daily-sales' ||
    type === 'weekly-sales' ||
    type === 'monthly-sales' ||
    type === 'yearly-sales'
  ) {
    const gran =
      type === 'daily-sales'
        ? 'daily'
        : type === 'weekly-sales'
          ? 'weekly'
          : type === 'monthly-sales'
            ? 'monthly'
            : 'yearly';
    const titleMap = {
      'daily-sales': 'Daily Sales Report',
      'weekly-sales': 'Weekly Sales Report',
      'monthly-sales': 'Monthly Sales Report',
      'yearly-sales': 'Yearly Sales Report',
    };

    const bills = db.invoices.filter(
      (i) => i.recordType === 'bill' && i.invoiceDate >= startDate && i.invoiceDate <= endDate
    );
    const groups = new Map<
      string,
      { key: string; label: string; count: number; subtotal: number; discount: number; total: number; paid: number }
    >();

    for (const inv of bills) {
      const b = getBucket(inv.invoiceDate, gran);
      const label = type === 'daily-sales' ? inv.invoiceDate : b.label;
      const g = groups.get(b.key) ?? {
        key: b.key,
        label,
        count: 0,
        subtotal: 0,
        discount: 0,
        total: 0,
        paid: 0,
      };
      g.count += 1;
      g.subtotal += inv.subtotal;
      g.discount += inv.discountAmount;
      g.total += inv.totalAmount;
      g.paid += inv.amountPaid;
      groups.set(b.key, g);
    }

    const sorted = Array.from(groups.values()).sort((a, b) => b.key.localeCompare(a.key));
    const totalSales = bills.reduce((s, r) => s + r.totalAmount, 0);
    const totalPaid = bills.reduce((s, r) => s + r.amountPaid, 0);

    return {
      reportType: type,
      title: titleMap[type],
      startDate,
      endDate,
      summary: [
        { label: 'Periods', value: String(sorted.length) },
        { label: 'Total Bills', value: String(bills.length) },
        { label: 'Total Sales', value: rsText(totalSales) },
        { label: 'Collected', value: rsText(totalPaid) },
        { label: 'Balance Due', value: rsText(Math.max(0, totalSales - totalPaid)) },
      ],
      columns: ['Period', 'Bills', 'Subtotal', 'Discount', 'Total Sales', 'Collected'],
      rows: sorted.map((r) => [
        r.label,
        r.count,
        rsText(r.subtotal),
        rsText(r.discount),
        rsText(r.total),
        rsText(r.paid),
      ]),
    };
  }

  if (type === 'purchases') {
    const list = db.purchases
      .filter((p) => p.purchaseDate >= startDate && p.purchaseDate <= endDate)
      .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.id - a.id);
    const total = list.reduce((s, r) => s + r.totalAmount, 0);
    const paid = list.reduce((s, r) => s + r.amountPaid, 0);

    return {
      reportType: type,
      title: 'Purchase Report',
      startDate,
      endDate,
      summary: [
        { label: 'Total Purchases', value: String(list.length) },
        { label: 'Purchase Total', value: rsText(total) },
        { label: 'Amount Paid', value: rsText(paid) },
        { label: 'Balance Payable', value: rsText(Math.max(0, total - paid)) },
      ],
      columns: ['Purchase #', 'Date', 'Supplier', 'Supplier Bill', 'Total', 'Paid', 'Status'],
      rows: list.map((r) => [
        r.purchaseNumber,
        r.purchaseDate,
        r.supplierName,
        r.supplierInvoiceNo || '-',
        rsText(r.totalAmount),
        rsText(r.amountPaid),
        r.paymentStatus.toUpperCase(),
      ]),
    };
  }

  if (type === 'expenses') {
    const list = db.expenses
      .filter((e) => e.expenseDate >= startDate && e.expenseDate <= endDate)
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.id - a.id);
    const total = list.reduce((s, r) => s + r.amount, 0);

    return {
      reportType: type,
      title: 'Shop Expense Report',
      startDate,
      endDate,
      summary: [
        { label: 'Expense Entries', value: String(list.length) },
        { label: 'Total Expenses', value: rsText(total) },
      ],
      columns: ['Date', 'Category', 'Description', 'Method', 'Paid To', 'Amount'],
      rows: list.map((r) => [
        r.expenseDate,
        r.category,
        r.title,
        r.paymentMethod.toUpperCase(),
        r.paidTo || '-',
        rsText(r.amount),
      ]),
    };
  }

  if (type === 'inventory' || type === 'low-stock') {
    const defThresh = db.shopSettings.defaultLowStockThreshold ?? 5;
    const prodMap = new Map(db.products.map((p) => [p.id, p]));
    const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
    const brandMap = new Map(db.brands.map((b) => [b.id, b.name]));
    const sizeMap = new Map(db.sizes.map((s) => [s.id, s.name]));

    let rowsData = db.inventory
      .map((inv) => {
        const p = prodMap.get(inv.productId);
        if (!p) return null;
        const threshold = inv.lowStockThreshold ?? defThresh;
        return {
          name: p.name,
          category: (p.categoryId ? catMap.get(p.categoryId) : null) ?? '-',
          brand: (p.brandId ? brandMap.get(p.brandId) : null) ?? '-',
          size: (p.sizeId ? sizeMap.get(p.sizeId) : null) ?? '-',
          costPrice: p.costPrice,
          sellingPrice: p.sellingPrice,
          quantity: inv.quantityOnHand,
          threshold,
          unit: p.unit,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (type === 'low-stock') {
      rowsData = rowsData.filter((r) => r.quantity <= r.threshold);
    }

    rowsData.sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));
    const totalUnits = rowsData.reduce((s, r) => s + r.quantity, 0);
    const totalStockValue = rowsData.reduce((s, r) => s + r.quantity * r.costPrice, 0);

    return {
      reportType: type,
      title: type === 'low-stock' ? 'Low-Stock Alert Report' : 'Inventory Stock Report',
      startDate,
      endDate,
      summary: [
        { label: 'Products Listed', value: String(rowsData.length) },
        { label: 'Total Stock Units', value: String(totalUnits) },
        { label: 'Est. Stock Cost Value', value: rsText(totalStockValue) },
      ],
      columns: ['Product', 'Category', 'Brand', 'Size', 'Buy Rate', 'Sell Rate', 'Stock', 'Min'],
      rows: rowsData.map((r) => [
        r.name,
        r.category,
        r.brand,
        r.size,
        rsText(r.costPrice),
        rsText(r.sellingPrice),
        `${r.quantity} ${r.unit}`,
        r.threshold,
      ]),
      note: 'Inventory quantities are manually maintained by the shop owner.',
    };
  }

  if (type === 'profit-loss') {
    const bills = db.invoices.filter(
      (i) => i.recordType === 'bill' && i.invoiceDate >= startDate && i.invoiceDate <= endDate
    );
    const billIds = new Set(bills.map((b) => b.id));
    const prodMap = new Map(db.products.map((p) => [p.id, p]));

    let tyreSales = 0;
    let repairIncome = 0;
    let resoleIncome = 0;
    let otherIncome = 0;
    let cogs = 0;

    for (const it of db.invoiceItems) {
      if (!billIds.has(it.invoiceId)) continue;
      if (it.serviceCategory === 'tyre_sale') tyreSales += it.lineTotal;
      else if (it.serviceCategory === 'tyre_repair') repairIncome += it.lineTotal;
      else if (it.serviceCategory === 'tyre_resole') resoleIncome += it.lineTotal;
      else otherIncome += it.lineTotal;

      if (it.productId !== null) {
        const p = prodMap.get(it.productId);
        cogs += it.quantity * (it.unitCostAtSale ?? p?.costPrice ?? 0);
      }
    }

    const totalRevenue = bills.reduce((s, b) => s + b.totalAmount, 0);
    const discount = bills.reduce((s, b) => s + b.discountAmount, 0);
    const purchases = db.purchases
      .filter((p) => p.purchaseDate >= startDate && p.purchaseDate <= endDate)
      .reduce((s, p) => s + p.totalAmount, 0);
    const expenses = db.expenses
      .filter((e) => e.expenseDate >= startDate && e.expenseDate <= endDate)
      .reduce((s, e) => s + e.amount, 0);

    const grossProfit = totalRevenue - cogs;
    const estimatedProfit = grossProfit - expenses;
    const netCashPosition = totalRevenue - purchases - expenses;

    return {
      reportType: type,
      title: 'Profit and Loss Summary',
      startDate,
      endDate,
      summary: [
        { label: 'Total Revenue', value: rsText(totalRevenue) },
        { label: 'Cost of Goods Sold', value: rsText(cogs) },
        { label: 'Shop Expenses', value: rsText(expenses) },
        { label: 'Estimated Profit (COGS)', value: rsText(estimatedProfit) },
        { label: 'Purchases Outflow', value: rsText(purchases) },
        { label: 'Net Cash Position', value: rsText(netCashPosition) },
      ],
      columns: ['Line Item', 'Amount', 'Explanation'],
      rows: [
        ['Tyre Sales Income (Gross)', rsText(tyreSales), 'Product & tyre sales line items'],
        ['Tyre Repair Income', rsText(repairIncome), 'Puncture, tube & repair jobs'],
        ['Tyre Resole Income', rsText(resoleIncome), 'Retreading / resoling jobs'],
        ['Other Service Income', rsText(otherIncome), 'Fitting, balancing, alignment, etc.'],
        ['Less: Invoice Discounts', rsText(-discount), 'Discounts granted on bills'],
        ['Net Revenue', rsText(totalRevenue), `${bills.length} bills generated`],
        ['Less: Cost of Goods Sold (COGS)', rsText(-cogs), 'Purchase cost of linked catalog items sold'],
        ['Gross Profit', rsText(grossProfit), 'Net Revenue minus COGS'],
        ['Less: Recorded Shop Expenses', rsText(-expenses), 'Rent, electricity, consumables, etc.'],
        ['Estimated Operating Profit', rsText(estimatedProfit), 'Gross Profit minus Shop Expenses'],
        ['Reference: Stock Purchases Recorded', rsText(purchases), 'Total supplier purchases in period'],
        ['Reference: Net Cash Flow (Rev - Pur - Exp)', rsText(netCashPosition), 'Cash outflow basis'],
      ],
      note: 'Because inventory is manually maintained, COGS reflects catalog products linked on bills; unlinked manual tyre entries assume Rs. 0.00 COGS. Stock purchases are reported separately so they are not double-counted.',
    };
  }

  // customer-payments
  const list = db.invoices
    .filter((i) => i.recordType === 'bill' && i.invoiceDate >= startDate && i.invoiceDate <= endDate)
    .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.id - a.id);

  const totalBilled = list.reduce((s, r) => s + r.totalAmount, 0);
  const totalCollected = list.reduce((s, r) => s + r.amountPaid, 0);
  const balanceDue = Math.max(0, totalBilled - totalCollected);

  return {
    reportType: type,
    title: 'Customer Payment Report',
    startDate,
    endDate,
    summary: [
      { label: 'Invoices', value: String(list.length) },
      { label: 'Total Billed', value: rsText(totalBilled) },
      { label: 'Collected', value: rsText(totalCollected) },
      { label: 'Outstanding Due', value: rsText(balanceDue) },
    ],
    columns: ['Bill #', 'Date', 'Customer', 'Mobile', 'Vehicle', 'Total', 'Paid', 'Balance', 'Status'],
    rows: list.map((r) => [
      r.invoiceNumber,
      r.invoiceDate,
      r.customerName,
      r.customerPhone || '-',
      r.vehicleNumber || '-',
      rsText(r.totalAmount),
      rsText(r.amountPaid),
      rsText(Math.max(0, r.totalAmount - r.amountPaid)),
      r.paymentStatus.toUpperCase(),
    ]),
  };
}
