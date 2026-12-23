import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { buildCsvBuffer, buildReportPdfBuffer } from '../utils/reportExport.js';

const REPORT_TYPES = [
  'daily-sales',
  'weekly-sales',
  'monthly-sales',
  'yearly-sales',
  'purchases',
  'expenses',
  'inventory',
  'low-stock',
  'profit-loss',
  'customer-payments',
] as const;

type ReportType = (typeof REPORT_TYPES)[number];

const querySchema = z.object({
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  format: z.enum(['csv', 'pdf']).optional().default('csv'),
});

function formatIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function defaultRangeFor(type: ReportType): { startDate: string; endDate: string } {
  const now = new Date();
  const today = formatIso(now);
  if (type === 'yearly-sales') {
    const start = new Date(now.getFullYear() - 2, 0, 1);
    return { startDate: formatIso(start), endDate: today };
  }
  if (type === 'monthly-sales' || type === 'profit-loss') {
    const start = new Date(now.getFullYear(), 0, 1);
    return { startDate: formatIso(start), endDate: today };
  }
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return { startDate: formatIso(monthStart), endDate: today };
}

function rsText(n: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)}`;
}

async function generateReportData(
  type: ReportType,
  startDate: string,
  endDate: string
): Promise<{
  reportType: ReportType;
  title: string;
  startDate: string;
  endDate: string;
  summary: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
  note?: string;
}> {
  if (
    type === 'daily-sales' ||
    type === 'weekly-sales' ||
    type === 'monthly-sales' ||
    type === 'yearly-sales'
  ) {
    const bucket =
      type === 'daily-sales'
        ? 'day'
        : type === 'weekly-sales'
          ? 'week'
          : type === 'monthly-sales'
            ? 'month'
            : 'year';
    const labelFmt =
      type === 'daily-sales'
        ? 'YYYY-MM-DD'
        : type === 'weekly-sales'
          ? '"Wk "IYYY-IW (YYYY-MM-DD)'
          : type === 'monthly-sales'
            ? 'Mon YYYY'
            : 'YYYY';

    const titleMap = {
      'daily-sales': 'Daily Sales Report',
      'weekly-sales': 'Weekly Sales Report',
      'monthly-sales': 'Monthly Sales Report',
      'yearly-sales': 'Yearly Sales Report',
    };

    const res = await query<{
      period_label: string;
      bill_count: string;
      subtotal: string;
      discount: string;
      total_sales: string;
      amount_paid: string;
    }>(
      `SELECT
         TO_CHAR(DATE_TRUNC('${bucket}', invoice_date), '${labelFmt}') AS period_label,
         COUNT(*) AS bill_count,
         COALESCE(SUM(subtotal), 0) AS subtotal,
         COALESCE(SUM(discount_amount), 0) AS discount,
         COALESCE(SUM(total_amount), 0) AS total_sales,
         COALESCE(SUM(amount_paid), 0) AS amount_paid
       FROM invoices
       WHERE record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date
       GROUP BY DATE_TRUNC('${bucket}', invoice_date)
       ORDER BY DATE_TRUNC('${bucket}', invoice_date) DESC`,
      [startDate, endDate]
    );

    const totalBills = res.rows.reduce((s, r) => s + Number(r.bill_count), 0);
    const totalSales = res.rows.reduce((s, r) => s + Number(r.total_sales), 0);
    const totalPaid = res.rows.reduce((s, r) => s + Number(r.amount_paid), 0);

    return {
      reportType: type,
      title: titleMap[type],
      startDate,
      endDate,
      summary: [
        { label: 'Periods', value: String(res.rows.length) },
        { label: 'Total Bills', value: String(totalBills) },
        { label: 'Total Sales', value: rsText(totalSales) },
        { label: 'Collected', value: rsText(totalPaid) },
        { label: 'Balance Due', value: rsText(Math.max(0, totalSales - totalPaid)) },
      ],
      columns: ['Period', 'Bills', 'Subtotal', 'Discount', 'Total Sales', 'Collected'],
      rows: res.rows.map((r) => [
        r.period_label.trim(),
        Number(r.bill_count),
        rsText(Number(r.subtotal)),
        rsText(Number(r.discount)),
        rsText(Number(r.total_sales)),
        rsText(Number(r.amount_paid)),
      ]),
    };
  }

  if (type === 'purchases') {
    const res = await query<{
      purchase_number: string;
      purchase_date: string;
      supplier_name: string;
      supplier_invoice_no: string | null;
      total_amount: string;
      amount_paid: string;
      payment_status: string;
    }>(
      `SELECT purchase_number, TO_CHAR(purchase_date, 'YYYY-MM-DD') AS purchase_date,
              supplier_name, supplier_invoice_no, total_amount, amount_paid, payment_status
       FROM purchases
       WHERE purchase_date BETWEEN $1::date AND $2::date
       ORDER BY purchase_date DESC, id DESC`,
      [startDate, endDate]
    );

    const total = res.rows.reduce((s, r) => s + Number(r.total_amount), 0);
    const paid = res.rows.reduce((s, r) => s + Number(r.amount_paid), 0);

    return {
      reportType: type,
      title: 'Purchase Report',
      startDate,
      endDate,
      summary: [
        { label: 'Total Purchases', value: String(res.rows.length) },
        { label: 'Purchase Total', value: rsText(total) },
        { label: 'Amount Paid', value: rsText(paid) },
        { label: 'Balance Payable', value: rsText(Math.max(0, total - paid)) },
      ],
      columns: [
        'Purchase #',
        'Date',
        'Supplier',
        'Supplier Bill',
        'Total',
        'Paid',
        'Status',
      ],
      rows: res.rows.map((r) => [
        r.purchase_number,
        r.purchase_date,
        r.supplier_name,
        r.supplier_invoice_no || '-',
        rsText(Number(r.total_amount)),
        rsText(Number(r.amount_paid)),
        r.payment_status.toUpperCase(),
      ]),
    };
  }

  if (type === 'expenses') {
    const res = await query<{
      expense_date: string;
      category: string;
      title: string;
      payment_method: string;
      paid_to: string | null;
      amount: string;
    }>(
      `SELECT TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date,
              category, title, payment_method, paid_to, amount
       FROM expenses
       WHERE expense_date BETWEEN $1::date AND $2::date
       ORDER BY expense_date DESC, id DESC`,
      [startDate, endDate]
    );

    const total = res.rows.reduce((s, r) => s + Number(r.amount), 0);

    return {
      reportType: type,
      title: 'Shop Expense Report',
      startDate,
      endDate,
      summary: [
        { label: 'Expense Entries', value: String(res.rows.length) },
        { label: 'Total Expenses', value: rsText(total) },
      ],
      columns: ['Date', 'Category', 'Description', 'Method', 'Paid To', 'Amount'],
      rows: res.rows.map((r) => [
        r.expense_date,
        r.category,
        r.title,
        r.payment_method.toUpperCase(),
        r.paid_to || '-',
        rsText(Number(r.amount)),
      ]),
    };
  }

  if (type === 'inventory' || type === 'low-stock') {
    const lowFilter =
      type === 'low-stock'
        ? 'WHERE i.quantity_on_hand <= COALESCE(i.low_stock_threshold, cfg.default_threshold)'
        : '';

    const res = await query<{
      name: string;
      category: string | null;
      brand: string | null;
      size: string | null;
      cost_price: string;
      selling_price: string;
      quantity_on_hand: string;
      threshold: number;
      unit: string;
    }>(
      `WITH cfg AS (
         SELECT COALESCE((SELECT default_low_stock_threshold FROM shop_settings LIMIT 1), 5) AS default_threshold
       )
       SELECT p.name, c.name AS category, b.name AS brand, s.name AS size,
              p.cost_price, p.selling_price, i.quantity_on_hand,
              COALESCE(i.low_stock_threshold, cfg.default_threshold) AS threshold,
              p.unit
       FROM inventory i
       INNER JOIN products p ON p.id = i.product_id
       LEFT JOIN tyre_categories c ON c.id = p.category_id
       LEFT JOIN tyre_brands b ON b.id = p.brand_id
       LEFT JOIN tyre_sizes s ON s.id = p.size_id
       CROSS JOIN cfg
       ${lowFilter}
       ORDER BY i.quantity_on_hand ASC, p.name ASC`
    );

    const totalUnits = res.rows.reduce((s, r) => s + Number(r.quantity_on_hand), 0);
    const totalStockValue = res.rows.reduce(
      (s, r) => s + Number(r.quantity_on_hand) * Number(r.cost_price),
      0
    );

    return {
      reportType: type,
      title: type === 'low-stock' ? 'Low-Stock Alert Report' : 'Inventory Stock Report',
      startDate,
      endDate,
      summary: [
        { label: 'Products Listed', value: String(res.rows.length) },
        { label: 'Total Stock Units', value: String(totalUnits) },
        { label: 'Est. Stock Cost Value', value: rsText(totalStockValue) },
      ],
      columns: ['Product', 'Category', 'Brand', 'Size', 'Buy Rate', 'Sell Rate', 'Stock', 'Min'],
      rows: res.rows.map((r) => [
        r.name,
        r.category || '-',
        r.brand || '-',
        r.size || '-',
        rsText(Number(r.cost_price)),
        rsText(Number(r.selling_price)),
        `${Number(r.quantity_on_hand)} ${r.unit}`,
        r.threshold,
      ]),
      note: 'Inventory quantities are manually maintained by the shop owner.',
    };
  }

  if (type === 'profit-loss') {
    const [invRes, itemsRes, purRes, expRes] = await Promise.all([
      query<{
        bill_count: string;
        subtotal: string;
        discount: string;
        total_revenue: string;
      }>(
        `SELECT COUNT(*) AS bill_count,
                COALESCE(SUM(subtotal), 0) AS subtotal,
                COALESCE(SUM(discount_amount), 0) AS discount,
                COALESCE(SUM(total_amount), 0) AS total_revenue
         FROM invoices
         WHERE record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date`,
        [startDate, endDate]
      ),
      query<{
        tyre_sales: string;
        repair_income: string;
        resole_income: string;
        other_service_income: string;
        cogs: string;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN ii.service_category = 'tyre_sale' THEN ii.line_total ELSE 0 END), 0) AS tyre_sales,
           COALESCE(SUM(CASE WHEN ii.service_category = 'tyre_repair' THEN ii.line_total ELSE 0 END), 0) AS repair_income,
           COALESCE(SUM(CASE WHEN ii.service_category = 'tyre_resole' THEN ii.line_total ELSE 0 END), 0) AS resole_income,
           COALESCE(SUM(CASE WHEN ii.service_category = 'other_service' THEN ii.line_total ELSE 0 END), 0) AS other_service_income,
           COALESCE(SUM(
             CASE WHEN ii.product_id IS NOT NULL
               THEN ii.quantity * COALESCE(ii.unit_cost_at_sale, p.cost_price, 0)
               ELSE 0
             END
           ), 0) AS cogs
         FROM invoice_items ii
         INNER JOIN invoices inv ON inv.id = ii.invoice_id
         LEFT JOIN products p ON p.id = ii.product_id
         WHERE inv.record_type = 'bill' AND inv.invoice_date BETWEEN $1::date AND $2::date`,
        [startDate, endDate]
      ),
      query<{ total: string }>(
        `SELECT COALESCE(SUM(total_amount), 0) AS total
         FROM purchases WHERE purchase_date BETWEEN $1::date AND $2::date`,
        [startDate, endDate]
      ),
      query<{ total: string }>(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM expenses WHERE expense_date BETWEEN $1::date AND $2::date`,
        [startDate, endDate]
      ),
    ]);

    const inv = invRes.rows[0];
    const it = itemsRes.rows[0];
    const totalRevenue = Number(inv?.total_revenue ?? 0);
    const discount = Number(inv?.discount ?? 0);
    const tyreSales = Number(it?.tyre_sales ?? 0);
    const repairIncome = Number(it?.repair_income ?? 0);
    const resoleIncome = Number(it?.resole_income ?? 0);
    const otherIncome = Number(it?.other_service_income ?? 0);
    const cogs = Number(it?.cogs ?? 0);
    const purchases = Number(purRes.rows[0]?.total ?? 0);
    const expenses = Number(expRes.rows[0]?.total ?? 0);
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
        ['Net Revenue', rsText(totalRevenue), `${inv?.bill_count ?? 0} bills generated`],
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
  const res = await query<{
    invoice_number: string;
    invoice_date: string;
    customer_name: string;
    customer_phone: string | null;
    vehicle_number: string | null;
    total_amount: string;
    amount_paid: string;
    payment_status: string;
  }>(
    `SELECT invoice_number, TO_CHAR(invoice_date, 'YYYY-MM-DD') AS invoice_date,
            customer_name, customer_phone, vehicle_number,
            total_amount, amount_paid, payment_status
     FROM invoices
     WHERE record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date
     ORDER BY invoice_date DESC, id DESC`,
    [startDate, endDate]
  );

  const totalBilled = res.rows.reduce((s, r) => s + Number(r.total_amount), 0);
  const totalCollected = res.rows.reduce((s, r) => s + Number(r.amount_paid), 0);
  const balanceDue = Math.max(0, totalBilled - totalCollected);

  return {
    reportType: type,
    title: 'Customer Payment Report',
    startDate,
    endDate,
    summary: [
      { label: 'Invoices', value: String(res.rows.length) },
      { label: 'Total Billed', value: rsText(totalBilled) },
      { label: 'Collected', value: rsText(totalCollected) },
      { label: 'Outstanding Due', value: rsText(balanceDue) },
    ],
    columns: [
      'Bill #',
      'Date',
      'Customer',
      'Mobile',
      'Vehicle',
      'Total',
      'Paid',
      'Balance',
      'Status',
    ],
    rows: res.rows.map((r) => {
      const tot = Number(r.total_amount);
      const pd = Number(r.amount_paid);
      return [
        r.invoice_number,
        r.invoice_date,
        r.customer_name,
        r.customer_phone || '-',
        r.vehicle_number || '-',
        rsText(tot),
        rsText(pd),
        rsText(Math.max(0, tot - pd)),
        r.payment_status.toUpperCase(),
      ];
    }),
  };
}

function validateReportType(raw: string): ReportType {
  if (!REPORT_TYPES.includes(raw as ReportType)) {
    throw new AppError(400, `Unsupported report type: ${raw}`);
  }
  return raw as ReportType;
}

export async function getReportPreview(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const type = validateReportType(String(req.params.type));
    const parsed = querySchema.parse(req.query);
    const defaults = defaultRangeFor(type);
    const startDate = parsed.startDate ?? defaults.startDate;
    const endDate = parsed.endDate ?? defaults.endDate;

    const report = await generateReportData(
      type,
      startDate <= endDate ? startDate : endDate,
      startDate <= endDate ? endDate : startDate
    );
    res.json(report);
  } catch (err) {
    next(err);
  }
}

export async function exportReport(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const type = validateReportType(String(req.params.type));
    const parsed = querySchema.parse(req.query);
    const defaults = defaultRangeFor(type);
    const startDate = parsed.startDate ?? defaults.startDate;
    const endDate = parsed.endDate ?? defaults.endDate;

    const [report, settingsRes] = await Promise.all([
      generateReportData(
        type,
        startDate <= endDate ? startDate : endDate,
        startDate <= endDate ? endDate : startDate
      ),
      query<{ shop_name: string; shop_address: string }>(
        'SELECT shop_name, shop_address FROM shop_settings LIMIT 1'
      ),
    ]);

    const shopName =
      settingsRes.rows[0]?.shop_name ?? 'SARFRAZ Tyres Resole and Repair Shop';
    const shopAddress =
      settingsRes.rows[0]?.shop_address ?? 'Sir Sayyad Colony, Ramgarh, Jharkhand, India.';

    if (parsed.format === 'csv') {
      const csvBuf = buildCsvBuffer(report.columns, report.rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${type}-${report.startDate}-to-${report.endDate}.csv"`
      );
      res.send(csvBuf);
      return;
    }

    const dateLabel =
      type === 'inventory' || type === 'low-stock'
        ? `As of ${formatIso(new Date())}`
        : `Period: ${report.startDate} to ${report.endDate}`;

    const pdfBuf = await buildReportPdfBuffer({
      shopName,
      shopAddress,
      title: report.title,
      dateRangeLabel: dateLabel,
      summary: report.summary,
      headers: report.columns,
      rows: report.rows,
      note: report.note,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${type}-${report.startDate}-to-${report.endDate}.pdf"`
    );
    res.send(pdfBuf);
  } catch (err) {
    next(err);
  }
}
