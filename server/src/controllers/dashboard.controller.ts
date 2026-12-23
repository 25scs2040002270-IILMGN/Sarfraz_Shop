import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';

const dashboardQuerySchema = z.object({
  range: z.enum(['today', '7d', 'month', 'year', 'custom']).optional().default('month'),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  salesGranularity: z
    .enum(['daily', 'weekly', 'monthly', 'yearly'])
    .optional()
    .default('daily'),
});

function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function resolveDateRange(
  range: 'today' | '7d' | 'month' | 'year' | 'custom',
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
    return {
      startDate: today,
      endDate: today,
      prevStartDate: yStr,
      prevEndDate: yStr,
    };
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

export async function getDashboardOverview(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = dashboardQuerySchema.parse(req.query);
    const { startDate, endDate, prevStartDate, prevEndDate } = resolveDateRange(
      parsed.range,
      parsed.startDate,
      parsed.endDate
    );

    const [
      salesKpiRes,
      prevSalesRes,
      inventoryKpiRes,
      monthlyPurchasesRes,
      monthlyExpensesRes,
      monthlyCogsRes,
      rangePurchasesRes,
      rangeExpensesRes,
      rangeBreakdownRes,
    ] = await Promise.all([
      query<{
        todays_sales: string;
        monthly_sales: string;
        total_bills_generated: string;
        pending_receipts_count: string;
        range_sales: string;
        range_bills: string;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN record_type = 'bill' AND invoice_date = CURRENT_DATE THEN total_amount ELSE 0 END), 0) AS todays_sales,
           COALESCE(SUM(CASE WHEN record_type = 'bill' AND DATE_TRUNC('month', invoice_date) = DATE_TRUNC('month', CURRENT_DATE) THEN total_amount ELSE 0 END), 0) AS monthly_sales,
           COUNT(*) FILTER (WHERE record_type = 'bill') AS total_bills_generated,
           COUNT(*) FILTER (WHERE record_type = 'receipt') AS pending_receipts_count,
           COALESCE(SUM(CASE WHEN record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date THEN total_amount ELSE 0 END), 0) AS range_sales,
           COUNT(*) FILTER (WHERE record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date) AS range_bills
         FROM invoices`,
        [startDate, endDate]
      ),
      query<{ prev_sales: string; prev_bills: string }>(
        `SELECT
           COALESCE(SUM(total_amount), 0) AS prev_sales,
           COUNT(*) AS prev_bills
         FROM invoices
         WHERE record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date`,
        [prevStartDate, prevEndDate]
      ),
      query<{
        total_inventory_items: string;
        total_stock_units: string;
        low_stock_items: string;
      }>(
        `WITH cfg AS (
           SELECT COALESCE((SELECT default_low_stock_threshold FROM shop_settings LIMIT 1), 5) AS default_threshold
         )
         SELECT
           COUNT(i.id) AS total_inventory_items,
           COALESCE(SUM(i.quantity_on_hand), 0) AS total_stock_units,
           COUNT(i.id) FILTER (
             WHERE i.quantity_on_hand <= COALESCE(i.low_stock_threshold, cfg.default_threshold)
           ) AS low_stock_items
         FROM inventory i
         CROSS JOIN cfg`
      ),
      query<{ total: string }>(
        `SELECT COALESCE(SUM(total_amount), 0) AS total
         FROM purchases
         WHERE DATE_TRUNC('month', purchase_date) = DATE_TRUNC('month', CURRENT_DATE)`
      ),
      query<{ total: string }>(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM expenses
         WHERE DATE_TRUNC('month', expense_date) = DATE_TRUNC('month', CURRENT_DATE)`
      ),
      query<{ cogs: string }>(
        `SELECT
           COALESCE(SUM(
             CASE WHEN ii.product_id IS NOT NULL
               THEN ii.quantity * COALESCE(ii.unit_cost_at_sale, p.cost_price, 0)
               ELSE 0
             END
           ), 0) AS cogs
         FROM invoice_items ii
         INNER JOIN invoices inv ON inv.id = ii.invoice_id
         LEFT JOIN products p ON p.id = ii.product_id
         WHERE inv.record_type = 'bill' AND DATE_TRUNC('month', inv.invoice_date) = DATE_TRUNC('month', CURRENT_DATE)`
      ),
      query<{ total: string }>(
        `SELECT COALESCE(SUM(total_amount), 0) AS total
         FROM purchases
         WHERE purchase_date BETWEEN $1::date AND $2::date`,
        [startDate, endDate]
      ),
      query<{ total: string }>(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM expenses
         WHERE expense_date BETWEEN $1::date AND $2::date`,
        [startDate, endDate]
      ),
      query<{
        product_sales: string;
        service_income: string;
        cogs: string;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN ii.service_category = 'tyre_sale' THEN ii.line_total ELSE 0 END), 0) AS product_sales,
           COALESCE(SUM(CASE WHEN ii.service_category <> 'tyre_sale' THEN ii.line_total ELSE 0 END), 0) AS service_income,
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
    ]);

    const salesRow = salesKpiRes.rows[0];
    const prevSalesRow = prevSalesRes.rows[0];
    const invRow = inventoryKpiRes.rows[0];
    const breakdownRow = rangeBreakdownRes.rows[0];

    const todaysSales = Number(salesRow?.todays_sales ?? 0);
    const monthlySales = Number(salesRow?.monthly_sales ?? 0);
    const monthlyPurchases = Number(monthlyPurchasesRes.rows[0]?.total ?? 0);
    const monthlyExpenses = Number(monthlyExpensesRes.rows[0]?.total ?? 0);
    const monthlyCogs = Number(monthlyCogsRes.rows[0]?.cogs ?? 0);
    const estimatedMonthlyProfit = Number(
      (monthlySales - monthlyCogs - monthlyExpenses).toFixed(2)
    );

    const rangeRevenue = Number(salesRow?.range_sales ?? 0);
    const rangePurchases = Number(rangePurchasesRes.rows[0]?.total ?? 0);
    const rangeExpenses = Number(rangeExpensesRes.rows[0]?.total ?? 0);
    const rangeCogs = Number(breakdownRow?.cogs ?? 0);
    const rangeProductSales = Number(breakdownRow?.product_sales ?? 0);
    const rangeServiceIncome = Number(breakdownRow?.service_income ?? 0);
    const rangeEstimatedProfit = Number(
      (rangeRevenue - rangeCogs - rangeExpenses).toFixed(2)
    );
    const rangeNetCashFlow = Number(
      (rangeRevenue - rangePurchases - rangeExpenses).toFixed(2)
    );

    const previousSales = Number(prevSalesRow?.prev_sales ?? 0);
    const previousBills = Number(prevSalesRow?.prev_bills ?? 0);
    const salesDiff = Number((rangeRevenue - previousSales).toFixed(2));
    const percentChange =
      previousSales > 0
        ? Number(((salesDiff / previousSales) * 100).toFixed(1))
        : rangeRevenue > 0
          ? 100
          : 0;

    // 2. Sales Analytics (Daily / Weekly / Monthly / Yearly)
    let bucketExpr = "DATE_TRUNC('day', invoice_date)";
    let labelExpr = "TO_CHAR(DATE_TRUNC('day', invoice_date), 'DD Mon')";
    if (parsed.salesGranularity === 'weekly') {
      bucketExpr = "DATE_TRUNC('week', invoice_date)";
      labelExpr = "'Wk ' || TO_CHAR(DATE_TRUNC('week', invoice_date), 'DD Mon')";
    } else if (parsed.salesGranularity === 'monthly') {
      bucketExpr = "DATE_TRUNC('month', invoice_date)";
      labelExpr = "TO_CHAR(DATE_TRUNC('month', invoice_date), 'Mon YY')";
    } else if (parsed.salesGranularity === 'yearly') {
      bucketExpr = "DATE_TRUNC('year', invoice_date)";
      labelExpr = "TO_CHAR(DATE_TRUNC('year', invoice_date), 'YYYY')";
    }

    const salesSeriesRes = await query<{
      bucket_date: string;
      label: string;
      sales: string;
      bills: string;
    }>(
      `SELECT
         TO_CHAR(${bucketExpr}, 'YYYY-MM-DD') AS bucket_date,
         ${labelExpr} AS label,
         COALESCE(SUM(total_amount), 0) AS sales,
         COUNT(*) AS bills
       FROM invoices
       WHERE record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date
       GROUP BY ${bucketExpr}
       ORDER BY ${bucketExpr} ASC`,
      [startDate, endDate]
    );

    // 3. Financial Analytics series (Revenue, COGS, Purchases, Expenses, Estimated Profit)
    const finBucket =
      parsed.range === 'today' || parsed.range === '7d' ? 'day' : 'month';
    const finLabelFormat = finBucket === 'day' ? 'DD Mon' : 'Mon YY';

    const financialSeriesRes = await query<{
      period_key: string;
      label: string;
      revenue: string;
      cogs: string;
      purchases: string;
      expenses: string;
    }>(
      `WITH rev AS (
         SELECT DATE_TRUNC('${finBucket}', invoice_date) AS period, SUM(total_amount) AS amount
         FROM invoices
         WHERE record_type = 'bill' AND invoice_date BETWEEN $1::date AND $2::date
         GROUP BY 1
       ),
       cogs_cte AS (
         SELECT
           DATE_TRUNC('${finBucket}', inv.invoice_date) AS period,
           COALESCE(SUM(
             CASE WHEN ii.product_id IS NOT NULL
               THEN ii.quantity * COALESCE(ii.unit_cost_at_sale, p.cost_price, 0)
               ELSE 0
             END
           ), 0) AS amount
         FROM invoice_items ii
         INNER JOIN invoices inv ON inv.id = ii.invoice_id
         LEFT JOIN products p ON p.id = ii.product_id
         WHERE inv.record_type = 'bill' AND inv.invoice_date BETWEEN $1::date AND $2::date
         GROUP BY 1
       ),
       pur AS (
         SELECT DATE_TRUNC('${finBucket}', purchase_date) AS period, SUM(total_amount) AS amount
         FROM purchases
         WHERE purchase_date BETWEEN $1::date AND $2::date
         GROUP BY 1
       ),
       exp AS (
         SELECT DATE_TRUNC('${finBucket}', expense_date) AS period, SUM(amount) AS amount
         FROM expenses
         WHERE expense_date BETWEEN $1::date AND $2::date
         GROUP BY 1
       ),
       periods AS (
         SELECT period FROM rev
         UNION
         SELECT period FROM pur
         UNION
         SELECT period FROM exp
       )
       SELECT
         TO_CHAR(p.period, 'YYYY-MM-DD') AS period_key,
         TO_CHAR(p.period, '${finLabelFormat}') AS label,
         COALESCE(rev.amount, 0) AS revenue,
         COALESCE(cogs_cte.amount, 0) AS cogs,
         COALESCE(pur.amount, 0) AS purchases,
         COALESCE(exp.amount, 0) AS expenses
       FROM periods p
       LEFT JOIN rev ON rev.period = p.period
       LEFT JOIN cogs_cte ON cogs_cte.period = p.period
       LEFT JOIN pur ON pur.period = p.period
       LEFT JOIN exp ON exp.period = p.period
       ORDER BY p.period ASC`,
      [startDate, endDate]
    );

    // 4. Inventory Analytics (by category, by brand, by product, and low-stock products)
    const [byCategoryRes, byBrandRes, byProductRes, lowStockListRes] = await Promise.all([
      query<{ name: string; total_quantity: string; item_count: string }>(
        `SELECT
           COALESCE(c.name, 'Uncategorized') AS name,
           COALESCE(SUM(i.quantity_on_hand), 0) AS total_quantity,
           COUNT(i.id) AS item_count
         FROM inventory i
         INNER JOIN products p ON p.id = i.product_id
         LEFT JOIN tyre_categories c ON c.id = p.category_id
         GROUP BY COALESCE(c.name, 'Uncategorized')
         ORDER BY total_quantity DESC, name ASC`
      ),
      query<{ name: string; total_quantity: string; item_count: string }>(
        `SELECT
           COALESCE(b.name, 'Unbranded') AS name,
           COALESCE(SUM(i.quantity_on_hand), 0) AS total_quantity,
           COUNT(i.id) AS item_count
         FROM inventory i
         INNER JOIN products p ON p.id = i.product_id
         LEFT JOIN tyre_brands b ON b.id = p.brand_id
         GROUP BY COALESCE(b.name, 'Unbranded')
         ORDER BY total_quantity DESC, name ASC`
      ),
      query<{ name: string; quantity: string; threshold: number }>(
        `WITH cfg AS (
           SELECT COALESCE((SELECT default_low_stock_threshold FROM shop_settings LIMIT 1), 5) AS default_threshold
         )
         SELECT
           p.name,
           i.quantity_on_hand AS quantity,
           COALESCE(i.low_stock_threshold, cfg.default_threshold) AS threshold
         FROM inventory i
         INNER JOIN products p ON p.id = i.product_id
         CROSS JOIN cfg
         ORDER BY i.quantity_on_hand DESC, p.name ASC
         LIMIT 12`
      ),
      query<{
        id: number;
        product_id: number;
        name: string;
        sku: string | null;
        category: string | null;
        brand: string | null;
        quantity_on_hand: string;
        threshold: number;
        unit: string;
      }>(
        `WITH cfg AS (
           SELECT COALESCE((SELECT default_low_stock_threshold FROM shop_settings LIMIT 1), 5) AS default_threshold
         )
         SELECT
           i.id,
           p.id AS product_id,
           p.name,
           p.sku,
           c.name AS category,
           b.name AS brand,
           i.quantity_on_hand,
           COALESCE(i.low_stock_threshold, cfg.default_threshold) AS threshold,
           p.unit
         FROM inventory i
         INNER JOIN products p ON p.id = i.product_id
         LEFT JOIN tyre_categories c ON c.id = p.category_id
         LEFT JOIN tyre_brands b ON b.id = p.brand_id
         CROSS JOIN cfg
         WHERE i.quantity_on_hand <= COALESCE(i.low_stock_threshold, cfg.default_threshold)
         ORDER BY i.quantity_on_hand ASC, p.name ASC
         LIMIT 25`
      ),
    ]);

    // 5. Service Analytics (tyre_sale, tyre_repair, tyre_resole, other_service + puncture repairs)
    const [serviceRes, punctureRes] = await Promise.all([
      query<{
        service_category: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
        revenue: string;
        item_count: string;
        total_quantity: string;
      }>(
        `SELECT
           ii.service_category,
           COALESCE(SUM(ii.line_total), 0) AS revenue,
           COUNT(ii.id) AS item_count,
           COALESCE(SUM(ii.quantity), 0) AS total_quantity
         FROM invoice_items ii
         INNER JOIN invoices inv ON inv.id = ii.invoice_id
         WHERE inv.record_type = 'bill' AND inv.invoice_date BETWEEN $1::date AND $2::date
         GROUP BY ii.service_category`,
        [startDate, endDate]
      ),
      query<{ revenue: string; item_count: string; total_quantity: string }>(
        `SELECT
           COALESCE(SUM(ii.line_total), 0) AS revenue,
           COUNT(ii.id) AS item_count,
           COALESCE(SUM(ii.quantity), 0) AS total_quantity
         FROM invoice_items ii
         INNER JOIN invoices inv ON inv.id = ii.invoice_id
         LEFT JOIN job_service_types jst ON jst.id = ii.job_service_type_id
         WHERE inv.record_type = 'bill' AND inv.invoice_date BETWEEN $1::date AND $2::date
           AND (LOWER(ii.description) LIKE '%puncture%' OR LOWER(COALESCE(jst.name, '')) LIKE '%puncture%')`,
        [startDate, endDate]
      ),
    ]);

    const serviceMap = new Map(
      serviceRes.rows.map((row) => [
        row.service_category,
        {
          revenue: Number(row.revenue),
          count: Number(row.item_count),
          quantity: Number(row.total_quantity),
        },
      ])
    );

    const serviceLabels: Array<{
      key: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
      label: string;
    }> = [
      { key: 'tyre_sale', label: 'Tyres Sold' },
      { key: 'tyre_repair', label: 'Total Repair Jobs' },
      { key: 'tyre_resole', label: 'Tyre Resole Jobs' },
      { key: 'other_service', label: 'Other Service Jobs' },
    ];

    const serviceBreakdown = serviceLabels.map((item) => {
      const stats = serviceMap.get(item.key) ?? { revenue: 0, count: 0, quantity: 0 };
      return {
        category: item.key,
        label: item.label,
        revenue: stats.revenue,
        count: stats.count,
        quantity: stats.quantity,
      };
    });

    const punctureStats = punctureRes.rows[0];

    res.json({
      filters: {
        range: parsed.range,
        startDate,
        endDate,
        salesGranularity: parsed.salesGranularity,
      },
      summary: {
        todaysSales,
        monthlySales,
        totalInventoryItems: Number(invRow?.total_inventory_items ?? 0),
        totalStockUnits: Number(invRow?.total_stock_units ?? 0),
        lowStockItems: Number(invRow?.low_stock_items ?? 0),
        totalBillsGenerated: Number(salesRow?.total_bills_generated ?? 0),
        pendingReceiptsCount: Number(salesRow?.pending_receipts_count ?? 0),
        estimatedMonthlyProfit,
        monthlyCogs,
        monthlyPurchases,
        monthlyExpenses,
      },
      salesAnalytics: {
        granularity: parsed.salesGranularity,
        totalSales: rangeRevenue,
        totalBills: Number(salesRow?.range_bills ?? 0),
        comparison: {
          previousStartDate: prevStartDate,
          previousEndDate: prevEndDate,
          previousSales,
          previousBills,
          difference: salesDiff,
          percentChange,
        },
        series: salesSeriesRes.rows.map((r) => ({
          dateKey: r.bucket_date,
          label: r.label,
          sales: Number(r.sales),
          bills: Number(r.bills),
        })),
      },
      financialAnalytics: {
        summary: {
          revenue: rangeRevenue,
          productSales: rangeProductSales,
          serviceIncome: rangeServiceIncome,
          cogs: rangeCogs,
          purchases: rangePurchases,
          expenses: rangeExpenses,
          estimatedProfit: rangeEstimatedProfit,
          netCashFlow: rangeNetCashFlow,
        },
        profitLimitationNote:
          'Estimated Profit = Revenue - COGS (linked product purchase cost) - Shop Expenses. Because inventory is maintained manually, unlinked custom tyre lines assume ₹0 COGS, and stock purchases are shown separately as cash outflows rather than direct period COGS.',
        series: financialSeriesRes.rows.map((r) => {
          const rev = Number(r.revenue);
          const cogs = Number(r.cogs);
          const pur = Number(r.purchases);
          const exp = Number(r.expenses);
          return {
            periodKey: r.period_key,
            label: r.label,
            revenue: rev,
            cogs,
            purchases: pur,
            expenses: exp,
            estimatedProfit: Number((rev - cogs - exp).toFixed(2)),
          };
        }),
      },
      inventoryAnalytics: {
        byCategory: byCategoryRes.rows.map((r) => ({
          name: r.name,
          totalQuantity: Number(r.total_quantity),
          itemCount: Number(r.item_count),
        })),
        byBrand: byBrandRes.rows.map((r) => ({
          name: r.name,
          totalQuantity: Number(r.total_quantity),
          itemCount: Number(r.item_count),
        })),
        byProduct: byProductRes.rows.map((r) => ({
          name: r.name,
          quantity: Number(r.quantity),
          threshold: r.threshold,
        })),
        lowStockProducts: lowStockListRes.rows.map((r) => ({
          id: r.id,
          productId: r.product_id,
          name: r.name,
          sku: r.sku,
          category: r.category,
          brand: r.brand,
          quantityOnHand: Number(r.quantity_on_hand),
          threshold: r.threshold,
          unit: r.unit,
        })),
      },
      serviceAnalytics: {
        hasData: serviceBreakdown.some((s) => s.count > 0 || s.revenue > 0),
        breakdown: serviceBreakdown,
        punctureJobs: {
          count: Number(punctureStats?.item_count ?? 0),
          quantity: Number(punctureStats?.total_quantity ?? 0),
          revenue: Number(punctureStats?.revenue ?? 0),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}
