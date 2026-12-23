import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { buildInvoicePdfBuffer, type PdfInvoiceData } from '../utils/invoicePdf.js';
import { resolveShopLogoDataUrl } from '../utils/defaultLogo.js';

const nullablePositiveInt = z
  .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'number' && val > 0 ? val : null));

const nullableDateString = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(''), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'string' && val.length === 10 ? val : null));

const invoiceItemInputSchema = z.object({
  itemType: z.enum(['product', 'service']).default('service'),
  productId: nullablePositiveInt,
  jobServiceTypeId: nullablePositiveInt,
  serviceCategory: z
    .enum(['tyre_sale', 'tyre_repair', 'tyre_resole', 'other_service'])
    .default('other_service'),
  description: z.string().trim().min(1, 'Work or product description is required').max(240),
  categoryId: nullablePositiveInt,
  brandId: nullablePositiveInt,
  tyreTypeId: nullablePositiveInt,
  sizeId: nullablePositiveInt,
  tyreNumber: z.string().trim().max(80).optional().default(''),
  vehicleDetails: z.string().trim().max(120).optional().default(''),
  deliveryDate: nullableDateString,
  jobNotes: z.string().trim().max(300).optional().default(''),
  quantity: z.coerce.number().positive('Quantity must be greater than zero'),
  unitPrice: z.coerce.number().min(0, 'Rate cannot be negative'),
});

const createInvoiceSchema = z.object({
  recordType: z.enum(['receipt', 'bill']).optional().default('bill'),
  customerName: z.string().trim().min(1, 'Customer name is required').max(160),
  customerPhone: z.string().trim().max(30).optional().default(''),
  customerAddress: z.string().trim().max(400).optional().default(''),
  vehicleNumber: z.string().trim().max(40).optional().default(''),
  vehicleType: z.string().trim().max(60).optional().default(''),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid invoice date is required'),
  deliveryDate: nullableDateString,
  discountAmount: z.coerce.number().min(0).default(0),
  amountPaid: z.coerce.number().min(0).default(0),
  paymentMethod: z
    .enum(['cash', 'upi', 'card', 'bank_transfer', 'other'])
    .default('cash'),
  notes: z.string().trim().max(600).optional().default(''),
  items: z.array(invoiceItemInputSchema).min(1, 'Add at least one bill item or job'),
});

const convertReceiptSchema = z.object({
  billDate: nullableDateString,
  deliveryDate: nullableDateString,
  amountPaidNow: z.coerce.number().min(0).optional().default(0),
  paymentMethod: z
    .enum(['cash', 'upi', 'card', 'bank_transfer', 'other'])
    .optional()
    .default('cash'),
  referenceNo: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(600).optional(),
});

const updateInvoiceSchema = z.object({
  customerName: z.string().trim().min(1, 'Customer name is required').max(160),
  customerPhone: z.string().trim().max(30).optional().default(''),
  customerAddress: z.string().trim().max(400).optional().default(''),
  vehicleNumber: z.string().trim().max(40).optional().default(''),
  vehicleType: z.string().trim().max(60).optional().default(''),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deliveryDate: nullableDateString,
  discountAmount: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(600).optional().default(''),
  editReason: z.string().trim().max(240).optional().default(''),
  items: z.array(invoiceItemInputSchema).min(1, 'At least one item is required'),
});

const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive('Payment amount must be greater than zero'),
  paymentMethod: z
    .enum(['cash', 'upi', 'card', 'bank_transfer', 'other'])
    .default('cash'),
  paymentDate: nullableDateString,
  referenceNo: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
});

function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

function computeTotals(
  items: z.infer<typeof invoiceItemInputSchema>[],
  discountAmount: number,
  isGstRegistered: boolean,
  defaultGstRate: number,
  gstPricingMode: 'exclusive' | 'inclusive'
) {
  const computedItems = items.map((item) => {
    const linePaise = Math.round(item.quantity * toPaise(item.unitPrice));
    return {
      ...item,
      linePaise,
      lineTotal: fromPaise(linePaise),
    };
  });

  const subtotalPaise = computedItems.reduce((sum, item) => sum + item.linePaise, 0);
  const discountPaise = toPaise(discountAmount);
  if (discountPaise > subtotalPaise) {
    throw new AppError(400, 'Discount cannot exceed the subtotal.');
  }

  const netPaise = subtotalPaise - discountPaise;

  // Business Rule: Never charge GST or label GST invoice when shop is unregistered
  let isGstInvoice = false;
  let gstRateApplied = 0;
  let gstPaise = 0;
  let totalPaise = netPaise;

  if (isGstRegistered && defaultGstRate > 0) {
    isGstInvoice = true;
    gstRateApplied = defaultGstRate;
    if (gstPricingMode === 'inclusive') {
      gstPaise = Math.round((netPaise * defaultGstRate) / (100 + defaultGstRate));
      totalPaise = netPaise;
    } else {
      gstPaise = Math.round((netPaise * defaultGstRate) / 100);
      totalPaise = netPaise + gstPaise;
    }
  }

  return {
    computedItems,
    subtotalPaise,
    discountPaise,
    gstPaise,
    totalPaise,
    isGstInvoice,
    gstRateApplied,
  };
}

async function fetchCompleteInvoice(invoiceIdOrToken: number | string, byShareToken = false) {
  const invRes = await query<{
    id: number;
    invoice_number: string;
    record_type: 'receipt' | 'bill';
    receipt_issued_at: string | null;
    billed_at: string | null;
    customer_id: number | null;
    customer_name: string;
    customer_phone: string | null;
    customer_address: string | null;
    vehicle_number: string | null;
    vehicle_type: string | null;
    invoice_date: string;
    delivery_date: string | null;
    is_gst_invoice: boolean;
    gst_rate_applied: string;
    subtotal: string;
    discount_amount: string;
    gst_amount: string;
    total_amount: string;
    amount_paid: string;
    payment_status: 'unpaid' | 'partial' | 'paid';
    notes: string | null;
    share_token: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, invoice_number, record_type, receipt_issued_at, billed_at,
            customer_id, customer_name, customer_phone, customer_address,
            vehicle_number, vehicle_type,
            TO_CHAR(invoice_date, 'YYYY-MM-DD') AS invoice_date,
            TO_CHAR(delivery_date, 'YYYY-MM-DD') AS delivery_date,
            is_gst_invoice, gst_rate_applied, subtotal, discount_amount, gst_amount,
            total_amount, amount_paid, payment_status, notes, share_token, created_at, updated_at
     FROM invoices
     WHERE ${byShareToken ? 'share_token = $1' : 'id = $1'}
     LIMIT 1`,
    [invoiceIdOrToken]
  );

  const inv = invRes.rows[0];
  if (!inv) {
    return null;
  }

  const [itemsRes, paymentsRes, auditRes, settingsRes] = await Promise.all([
    query<{
      id: number;
      item_type: 'product' | 'service';
      product_id: number | null;
      job_service_type_id: number | null;
      service_category: 'tyre_sale' | 'tyre_repair' | 'tyre_resole' | 'other_service';
      description: string;
      category_id: number | null;
      category_name: string | null;
      brand_id: number | null;
      brand_name: string | null;
      tyre_type_id: number | null;
      tyre_type_name: string | null;
      size_id: number | null;
      size_name: string | null;
      tyre_number: string | null;
      vehicle_details: string | null;
      delivery_date: string | null;
      job_notes: string | null;
      quantity: string;
      unit_price: string;
      line_total: string;
    }>(
      `SELECT ii.id, ii.item_type, ii.product_id, ii.job_service_type_id, ii.service_category,
              ii.description,
              ii.category_id, c.name AS category_name,
              ii.brand_id, b.name AS brand_name,
              ii.tyre_type_id, t.name AS tyre_type_name,
              ii.size_id, s.name AS size_name,
              ii.tyre_number, ii.vehicle_details,
              TO_CHAR(ii.delivery_date, 'YYYY-MM-DD') AS delivery_date,
              ii.job_notes, ii.quantity, ii.unit_price, ii.line_total
       FROM invoice_items ii
       LEFT JOIN tyre_categories c ON c.id = ii.category_id
       LEFT JOIN tyre_brands b ON b.id = ii.brand_id
       LEFT JOIN tyre_types t ON t.id = ii.tyre_type_id
       LEFT JOIN tyre_sizes s ON s.id = ii.size_id
       WHERE ii.invoice_id = $1
       ORDER BY ii.id ASC`,
      [inv.id]
    ),
    query<{
      id: number;
      payment_date: string;
      amount: string;
      payment_method: string;
      reference_no: string | null;
      notes: string | null;
      created_at: string;
    }>(
      `SELECT id, TO_CHAR(payment_date, 'YYYY-MM-DD') AS payment_date,
              amount, payment_method, reference_no, notes, created_at
       FROM payments
       WHERE invoice_id = $1
       ORDER BY payment_date DESC, id DESC`,
      [inv.id]
    ),
    query<{
      id: number;
      action: string;
      summary: string;
      edited_by_name: string | null;
      created_at: string;
    }>(
      `SELECT a.id, a.action, a.summary, u.full_name AS edited_by_name, a.created_at
       FROM invoice_audit_logs a
       LEFT JOIN users u ON u.id = a.edited_by
       WHERE a.invoice_id = $1
       ORDER BY a.created_at DESC, a.id DESC`,
      [inv.id]
    ),
    query<{
      shop_name: string;
      shop_address: string;
      phone: string;
      alternate_phone: string;
      email: string;
      logo_data_url: string | null;
      logo_removed: boolean;
      is_gst_registered: boolean;
      gstin: string;
      invoice_title: string;
      invoice_terms: string;
      invoice_footer_note: string;
    }>(
      `SELECT shop_name, shop_address, phone, alternate_phone, email, logo_data_url, logo_removed,
              is_gst_registered, gstin, invoice_title, invoice_terms, invoice_footer_note
       FROM shop_settings LIMIT 1`
    ),
  ]);

  const shopRow = settingsRes.rows[0];
  const totalAmount = Number(inv.total_amount);
  const amountPaid = Number(inv.amount_paid);

  return {
    id: inv.id,
    invoiceNumber: inv.invoice_number,
    recordType: inv.record_type,
    receiptIssuedAt: inv.receipt_issued_at,
    billedAt: inv.billed_at,
    customerId: inv.customer_id,
    customerName: inv.customer_name,
    customerPhone: inv.customer_phone ?? '',
    customerAddress: inv.customer_address ?? '',
    vehicleNumber: inv.vehicle_number ?? '',
    vehicleType: inv.vehicle_type ?? '',
    invoiceDate: inv.invoice_date,
    deliveryDate: inv.delivery_date,
    isGstInvoice: inv.is_gst_invoice,
    gstRateApplied: Number(inv.gst_rate_applied),
    subtotal: Number(inv.subtotal),
    discountAmount: Number(inv.discount_amount),
    gstAmount: Number(inv.gst_amount),
    totalAmount,
    amountPaid,
    balanceDue: Math.max(0, Number((totalAmount - amountPaid).toFixed(2))),
    paymentStatus: inv.payment_status,
    notes: inv.notes ?? '',
    shareToken: inv.share_token ?? '',
    createdAt: inv.created_at,
    updatedAt: inv.updated_at,
    shop: {
      shopName: shopRow?.shop_name ?? 'SARFRAZ Tyres Resole and Repair Shop',
      shopAddress: shopRow?.shop_address ?? 'Sir Sayyad Colony, Ramgarh, Jharkhand, India.',
      phone: shopRow?.phone ?? '',
      alternatePhone: shopRow?.alternate_phone ?? '',
      email: shopRow?.email ?? '',
      logoDataUrl: resolveShopLogoDataUrl(shopRow),
      isGstRegistered: shopRow?.is_gst_registered ?? false,
      gstin: shopRow?.gstin ?? '',
      invoiceTitle: shopRow?.invoice_title ?? 'CASH MEMO / BILL',
      invoiceTerms: shopRow?.invoice_terms ?? '',
      invoiceFooterNote: shopRow?.invoice_footer_note ?? '',
    },
    items: itemsRes.rows.map((item) => ({
      id: item.id,
      itemType: item.item_type,
      productId: item.product_id,
      jobServiceTypeId: item.job_service_type_id,
      serviceCategory: item.service_category,
      description: item.description,
      categoryId: item.category_id,
      categoryName: item.category_name,
      brandId: item.brand_id,
      brandName: item.brand_name,
      tyreTypeId: item.tyre_type_id,
      tyreTypeName: item.tyre_type_name,
      sizeId: item.size_id,
      sizeName: item.size_name,
      tyreNumber: item.tyre_number ?? '',
      vehicleDetails: item.vehicle_details ?? '',
      deliveryDate: item.delivery_date,
      jobNotes: item.job_notes ?? '',
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.line_total),
    })),
    payments: paymentsRes.rows.map((p) => ({
      id: p.id,
      paymentDate: p.payment_date,
      amount: Number(p.amount),
      paymentMethod: p.payment_method,
      referenceNo: p.reference_no ?? '',
      notes: p.notes ?? '',
      createdAt: p.created_at,
    })),
    auditLogs: auditRes.rows.map((a) => ({
      id: a.id,
      action: a.action,
      summary: a.summary,
      editedByName: a.edited_by_name ?? 'Owner',
      createdAt: a.created_at,
    })),
  };
}

export async function listInvoices(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || '').trim();
    const recordType = String(req.query.recordType || '').trim();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      conditions.push(
        `(inv.invoice_number ILIKE $${idx} OR inv.customer_name ILIKE $${idx} OR COALESCE(inv.customer_phone, '') ILIKE $${idx} OR COALESCE(inv.vehicle_number, '') ILIKE $${idx})`
      );
    }

    if (recordType && ['receipt', 'bill'].includes(recordType)) {
      params.push(recordType);
      conditions.push(`inv.record_type = $${params.length}`);
    }

    if (status && ['paid', 'partial', 'unpaid'].includes(status)) {
      params.push(status);
      conditions.push(`inv.payment_status = $${params.length}`);
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      params.push(dateFrom);
      conditions.push(`inv.invoice_date >= $${params.length}::date`);
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      params.push(dateTo);
      conditions.push(`inv.invoice_date <= $${params.length}::date`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query<{
      id: number;
      invoice_number: string;
      record_type: 'receipt' | 'bill';
      receipt_issued_at: string | null;
      billed_at: string | null;
      customer_name: string;
      customer_phone: string | null;
      vehicle_number: string | null;
      vehicle_type: string | null;
      invoice_date: string;
      delivery_date: string | null;
      is_gst_invoice: boolean;
      total_amount: string;
      amount_paid: string;
      payment_status: 'unpaid' | 'partial' | 'paid';
      share_token: string | null;
      item_count: string;
      created_at: string;
    }>(
      `SELECT inv.id, inv.invoice_number, inv.record_type, inv.receipt_issued_at, inv.billed_at,
              inv.customer_name, inv.customer_phone,
              inv.vehicle_number, inv.vehicle_type,
              TO_CHAR(inv.invoice_date, 'YYYY-MM-DD') AS invoice_date,
              TO_CHAR(inv.delivery_date, 'YYYY-MM-DD') AS delivery_date,
              inv.is_gst_invoice, inv.total_amount, inv.amount_paid, inv.payment_status,
              inv.share_token, inv.created_at,
              (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = inv.id) AS item_count
       FROM invoices inv
       ${whereClause}
       ORDER BY inv.invoice_date DESC, inv.id DESC
       LIMIT 150`,
      params
    );

    const items = result.rows.map((r) => {
      const total = Number(r.total_amount);
      const paid = Number(r.amount_paid);
      return {
        id: r.id,
        invoiceNumber: r.invoice_number,
        recordType: r.record_type,
        receiptIssuedAt: r.receipt_issued_at,
        billedAt: r.billed_at,
        customerName: r.customer_name,
        customerPhone: r.customer_phone ?? '',
        vehicleNumber: r.vehicle_number ?? '',
        vehicleType: r.vehicle_type ?? '',
        invoiceDate: r.invoice_date,
        deliveryDate: r.delivery_date,
        isGstInvoice: r.is_gst_invoice,
        totalAmount: total,
        amountPaid: paid,
        balanceDue: Math.max(0, Number((total - paid).toFixed(2))),
        paymentStatus: r.payment_status,
        shareToken: r.share_token ?? '',
        itemCount: Number(r.item_count),
        createdAt: r.created_at,
      };
    });

    res.json({ items });
  } catch (err) {
    next(err);
  }
}

export async function getInvoiceById(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Invalid invoice ID.');
    }

    const invoice = await fetchCompleteInvoice(id);
    if (!invoice) {
      throw new AppError(404, 'Invoice not found.');
    }

    res.json({ invoice });
  } catch (err) {
    next(err);
  }
}

export async function createInvoice(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const input = createInvoiceSchema.parse(req.body);
    await client.query('BEGIN');

    // Lock shop_settings row to guarantee atomic, duplicate-free invoice numbers
    const settingsRes = await client.query<{
      id: number;
      invoice_prefix: string;
      next_invoice_number: number;
      is_gst_registered: boolean;
      gstin: string;
      default_gst_rate: string;
      gst_pricing_mode: 'exclusive' | 'inclusive';
    }>(
      `SELECT id, invoice_prefix, next_invoice_number, is_gst_registered, gstin,
              default_gst_rate, gst_pricing_mode
       FROM shop_settings
       LIMIT 1
       FOR UPDATE`
    );

    const cfg = settingsRes.rows[0];
    if (!cfg) {
      throw new AppError(500, 'Shop settings have not been configured.');
    }

    const canChargeGst = Boolean(cfg.is_gst_registered && cfg.gstin.trim());
    const calc = computeTotals(
      input.items,
      input.discountAmount,
      canChargeGst,
      Number(cfg.default_gst_rate),
      cfg.gst_pricing_mode
    );

    const paidPaise = toPaise(input.amountPaid);
    if (paidPaise > calc.totalPaise) {
      throw new AppError(400, 'Amount paid cannot exceed the final bill amount.');
    }

    const paymentStatus: 'unpaid' | 'partial' | 'paid' =
      paidPaise === 0 ? 'unpaid' : paidPaise >= calc.totalPaise ? 'paid' : 'partial';

    let seq = cfg.next_invoice_number;
    let invoiceNumber = `${cfg.invoice_prefix}-${String(seq).padStart(4, '0')}`;
    while (
      (
        await client.query('SELECT 1 FROM invoices WHERE invoice_number = $1 LIMIT 1', [
          invoiceNumber,
        ])
      ).rowCount !== 0
    ) {
      seq += 1;
      invoiceNumber = `${cfg.invoice_prefix}-${String(seq).padStart(4, '0')}`;
    }

    await client.query(
      'UPDATE shop_settings SET next_invoice_number = $1, updated_at = NOW() WHERE id = $2',
      [seq + 1, cfg.id]
    );

    // Upsert / create customer record cleanly
    let customerId: number | null = null;
    if (input.customerPhone) {
      const existingCustomer = await client.query<{ id: number }>(
        'SELECT id FROM customers WHERE phone = $1 LIMIT 1',
        [input.customerPhone]
      );
      if (existingCustomer.rows[0]) {
        customerId = existingCustomer.rows[0].id;
        await client.query(
          `UPDATE customers
           SET name = $1, vehicle_number = COALESCE(NULLIF($2, ''), vehicle_number),
               vehicle_type = COALESCE(NULLIF($3, ''), vehicle_type),
               address = COALESCE(NULLIF($4, ''), address),
               updated_at = NOW()
           WHERE id = $5`,
          [
            input.customerName,
            input.vehicleNumber,
            input.vehicleType,
            input.customerAddress,
            customerId,
          ]
        );
      }
    }
    if (!customerId) {
      const custRes = await client.query<{ id: number }>(
        `INSERT INTO customers (name, phone, vehicle_number, vehicle_type, address)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          input.customerName,
          input.customerPhone || null,
          input.vehicleNumber || null,
          input.vehicleType || null,
          input.customerAddress || null,
        ]
      );
      customerId = custRes.rows[0].id;
    }

    const shareToken = crypto.randomBytes(24).toString('hex');

    const isReceipt = input.recordType === 'receipt';
    if (isReceipt && !input.deliveryDate) {
      throw new AppError(400, 'Delivery date is required when issuing a Service Receipt.');
    }

    const nowTimestamp = new Date();
    const invInsert = await client.query<{ id: number }>(
      `INSERT INTO invoices (
         invoice_number, record_type, receipt_issued_at, billed_at,
         customer_id, customer_name, customer_phone, customer_address,
         vehicle_number, vehicle_type, invoice_date, delivery_date,
         is_gst_invoice, gst_rate_applied, subtotal, discount_amount, gst_amount,
         total_amount, amount_paid, payment_status, notes, share_token, created_by
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12::date, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23
       )
       RETURNING id`,
      [
        invoiceNumber,
        input.recordType,
        isReceipt ? nowTimestamp : null,
        isReceipt ? null : nowTimestamp,
        customerId,
        input.customerName,
        input.customerPhone || null,
        input.customerAddress || null,
        input.vehicleNumber || null,
        input.vehicleType || null,
        input.invoiceDate,
        input.deliveryDate,
        calc.isGstInvoice,
        calc.gstRateApplied,
        fromPaise(calc.subtotalPaise),
        fromPaise(calc.discountPaise),
        fromPaise(calc.gstPaise),
        fromPaise(calc.totalPaise),
        fromPaise(paidPaise),
        paymentStatus,
        input.notes || null,
        shareToken,
        req.user?.id ?? null,
      ]
    );
    const invoiceId = invInsert.rows[0].id;

    // IMPORTANT: Billing NEVER automatically decreases inventory!
    for (const item of calc.computedItems) {
      let unitCostAtSale: number | null = null;
      if (item.productId) {
        const prodCost = await client.query<{ cost_price: string }>(
          'SELECT cost_price FROM products WHERE id = $1 LIMIT 1',
          [item.productId]
        );
        if (prodCost.rows[0]) {
          unitCostAtSale = Number(prodCost.rows[0].cost_price);
        }
      }
      await client.query(
        `INSERT INTO invoice_items (
           invoice_id, item_type, product_id, job_service_type_id, service_category,
           description, category_id, brand_id, tyre_type_id, size_id,
           tyre_number, vehicle_details, delivery_date, job_notes,
           quantity, unit_price, unit_cost_at_sale, gst_rate, gst_amount, line_total
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::date, $14, $15, $16, $17, 0, 0, $18)`,
        [
          invoiceId,
          item.itemType,
          item.productId,
          item.jobServiceTypeId,
          item.serviceCategory,
          item.description,
          item.categoryId,
          item.brandId,
          item.tyreTypeId,
          item.sizeId,
          item.tyreNumber || null,
          item.vehicleDetails || null,
          item.deliveryDate,
          item.jobNotes || null,
          item.quantity,
          item.unitPrice,
          unitCostAtSale,
          item.lineTotal,
        ]
      );
    }

    if (paidPaise > 0) {
      await client.query(
        `INSERT INTO payments (
           payment_date, direction, invoice_id, amount, payment_method, notes, created_by
         ) VALUES ($1::date, 'incoming', $2, $3, $4, $5, $6)`,
        [
          input.invoiceDate,
          invoiceId,
          fromPaise(paidPaise),
          input.paymentMethod,
          `Initial payment for ${invoiceNumber}`,
          req.user?.id ?? null,
        ]
      );
    }

    await client.query(
      `INSERT INTO invoice_audit_logs (invoice_id, action, summary, new_snapshot, edited_by)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [
        invoiceId,
        isReceipt ? 'receipt_issued' : 'created',
        isReceipt
          ? `Service Receipt ${invoiceNumber} issued for ${input.customerName} (Delivery: ${input.deliveryDate}, Est. Total: ₹${fromPaise(calc.totalPaise)})`
          : `Invoice ${invoiceNumber} created for ${input.customerName} (Total: ₹${fromPaise(calc.totalPaise)})`,
        JSON.stringify({
          invoiceNumber,
          recordType: input.recordType,
          customerName: input.customerName,
          deliveryDate: input.deliveryDate,
          totalAmount: fromPaise(calc.totalPaise),
          amountPaid: fromPaise(paidPaise),
          itemCount: calc.computedItems.length,
        }),
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    const created = await fetchCompleteInvoice(invoiceId);
    res.status(201).json({
      message: isReceipt
        ? `Service Receipt ${invoiceNumber} issued! Same ID will be used on the Final Bill on delivery.`
        : `Invoice ${invoiceNumber} generated successfully.`,
      invoice: created,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function updateInvoice(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const invoiceId = Number(req.params.id);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new AppError(400, 'Invalid invoice ID.');
    }

    const input = updateInvoiceSchema.parse(req.body);
    await client.query('BEGIN');

    const prevRes = await client.query<{
      id: number;
      invoice_number: string;
      customer_name: string;
      total_amount: string;
      amount_paid: string;
      discount_amount: string;
      is_gst_invoice: boolean;
      gst_rate_applied: string;
    }>(
      `SELECT id, invoice_number, customer_name, total_amount, amount_paid,
              discount_amount, is_gst_invoice, gst_rate_applied
       FROM invoices WHERE id = $1 FOR UPDATE`,
      [invoiceId]
    );

    const prev = prevRes.rows[0];
    if (!prev) {
      throw new AppError(404, 'Invoice not found.');
    }

    const settingsRes = await client.query<{
      is_gst_registered: boolean;
      gstin: string;
      default_gst_rate: string;
      gst_pricing_mode: 'exclusive' | 'inclusive';
    }>(
      'SELECT is_gst_registered, gstin, default_gst_rate, gst_pricing_mode FROM shop_settings LIMIT 1'
    );
    const cfg = settingsRes.rows[0];
    const canChargeGst = Boolean(cfg?.is_gst_registered && cfg?.gstin.trim());

    const calc = computeTotals(
      input.items,
      input.discountAmount,
      canChargeGst,
      Number(cfg?.default_gst_rate ?? 0),
      cfg?.gst_pricing_mode ?? 'exclusive'
    );

    const paidPaise = toPaise(Number(prev.amount_paid));
    if (calc.totalPaise < paidPaise) {
      throw new AppError(
        400,
        `Updated invoice total (₹${fromPaise(calc.totalPaise)}) cannot be less than already paid amount (₹${fromPaise(paidPaise)}).`
      );
    }

    const nextStatus: 'unpaid' | 'partial' | 'paid' =
      paidPaise === 0 ? 'unpaid' : paidPaise >= calc.totalPaise ? 'paid' : 'partial';

    const prevItemsRes = await client.query(
      'SELECT description, quantity, unit_price, line_total FROM invoice_items WHERE invoice_id = $1',
      [invoiceId]
    );

    await client.query(
      `UPDATE invoices
       SET customer_name = $1,
           customer_phone = $2,
           customer_address = $3,
           vehicle_number = $4,
           vehicle_type = $5,
           invoice_date = $6::date,
           delivery_date = $7::date,
           is_gst_invoice = $8,
           gst_rate_applied = $9,
           subtotal = $10,
           discount_amount = $11,
           gst_amount = $12,
           total_amount = $13,
           payment_status = $14,
           notes = $15,
           updated_at = NOW()
       WHERE id = $16`,
      [
        input.customerName,
        input.customerPhone || null,
        input.customerAddress || null,
        input.vehicleNumber || null,
        input.vehicleType || null,
        input.invoiceDate,
        input.deliveryDate,
        calc.isGstInvoice,
        calc.gstRateApplied,
        fromPaise(calc.subtotalPaise),
        fromPaise(calc.discountPaise),
        fromPaise(calc.gstPaise),
        fromPaise(calc.totalPaise),
        nextStatus,
        input.notes || null,
        invoiceId,
      ]
    );

    await client.query('DELETE FROM invoice_items WHERE invoice_id = $1', [invoiceId]);

    for (const item of calc.computedItems) {
      let unitCostAtSale: number | null = null;
      if (item.productId) {
        const prodCost = await client.query<{ cost_price: string }>(
          'SELECT cost_price FROM products WHERE id = $1 LIMIT 1',
          [item.productId]
        );
        if (prodCost.rows[0]) {
          unitCostAtSale = Number(prodCost.rows[0].cost_price);
        }
      }
      await client.query(
        `INSERT INTO invoice_items (
           invoice_id, item_type, product_id, job_service_type_id, service_category,
           description, category_id, brand_id, tyre_type_id, size_id,
           tyre_number, vehicle_details, delivery_date, job_notes,
           quantity, unit_price, unit_cost_at_sale, gst_rate, gst_amount, line_total
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::date, $14, $15, $16, $17, 0, 0, $18)`,
        [
          invoiceId,
          item.itemType,
          item.productId,
          item.jobServiceTypeId,
          item.serviceCategory,
          item.description,
          item.categoryId,
          item.brandId,
          item.tyreTypeId,
          item.sizeId,
          item.tyreNumber || null,
          item.vehicleDetails || null,
          item.deliveryDate,
          item.jobNotes || null,
          item.quantity,
          item.unitPrice,
          unitCostAtSale,
          item.lineTotal,
        ]
      );
    }

    const summaryText = [
      `Edited ${prev.invoice_number}: Total changed from ₹${Number(prev.total_amount)} to ₹${fromPaise(calc.totalPaise)}`,
      input.editReason ? `Reason: ${input.editReason}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    await client.query(
      `INSERT INTO invoice_audit_logs (
         invoice_id, action, summary, previous_snapshot, new_snapshot, edited_by
       ) VALUES ($1, 'updated', $2, $3::jsonb, $4::jsonb, $5)`,
      [
        invoiceId,
        summaryText,
        JSON.stringify({
          customerName: prev.customer_name,
          totalAmount: Number(prev.total_amount),
          items: prevItemsRes.rows,
        }),
        JSON.stringify({
          customerName: input.customerName,
          totalAmount: fromPaise(calc.totalPaise),
          items: calc.computedItems.map((i) => ({
            description: i.description,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            lineTotal: i.lineTotal,
          })),
        }),
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    const updated = await fetchCompleteInvoice(invoiceId);
    res.json({
      message: `Invoice ${prev.invoice_number} updated with audit log.`,
      invoice: updated,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function recordInvoicePayment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const invoiceId = Number(req.params.id);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new AppError(400, 'Invalid invoice ID.');
    }

    const input = recordPaymentSchema.parse(req.body);
    await client.query('BEGIN');

    const invRes = await client.query<{
      id: number;
      invoice_number: string;
      total_amount: string;
      amount_paid: string;
    }>(
      'SELECT id, invoice_number, total_amount, amount_paid FROM invoices WHERE id = $1 FOR UPDATE',
      [invoiceId]
    );

    const inv = invRes.rows[0];
    if (!inv) {
      throw new AppError(404, 'Invoice not found.');
    }

    const totalPaise = toPaise(Number(inv.total_amount));
    const currentPaidPaise = toPaise(Number(inv.amount_paid));
    const addPaise = toPaise(input.amount);
    const nextPaidPaise = currentPaidPaise + addPaise;

    if (nextPaidPaise > totalPaise) {
      throw new AppError(
        400,
        `Payment exceeds balance due of ₹${fromPaise(totalPaise - currentPaidPaise)}.`
      );
    }

    const nextStatus: 'unpaid' | 'partial' | 'paid' =
      nextPaidPaise >= totalPaise ? 'paid' : nextPaidPaise > 0 ? 'partial' : 'unpaid';

    await client.query(
      'UPDATE invoices SET amount_paid = $1, payment_status = $2, updated_at = NOW() WHERE id = $3',
      [fromPaise(nextPaidPaise), nextStatus, invoiceId]
    );

    await client.query(
      `INSERT INTO payments (
         payment_date, direction, invoice_id, amount, payment_method, reference_no, notes, created_by
       ) VALUES (COALESCE($1::date, CURRENT_DATE), 'incoming', $2, $3, $4, $5, $6, $7)`,
      [
        input.paymentDate,
        invoiceId,
        fromPaise(addPaise),
        input.paymentMethod,
        input.referenceNo || null,
        input.notes || `Payment received for ${inv.invoice_number}`,
        req.user?.id ?? null,
      ]
    );

    await client.query(
      `INSERT INTO invoice_audit_logs (invoice_id, action, summary, edited_by)
       VALUES ($1, 'payment_recorded', $2, $3)`,
      [
        invoiceId,
        `Recorded ${input.paymentMethod.toUpperCase()} payment of ₹${fromPaise(addPaise)} (Total paid: ₹${fromPaise(nextPaidPaise)}, Status: ${nextStatus})`,
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    const updated = await fetchCompleteInvoice(invoiceId);
    res.json({
      message: 'Payment recorded successfully.',
      invoice: updated,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function convertReceiptToBill(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const invoiceId = Number(req.params.id);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new AppError(400, 'Invalid receipt ID.');
    }
    const input = convertReceiptSchema.parse(req.body);
    await client.query('BEGIN');

    const invRes = await client.query<{
      id: number;
      invoice_number: string;
      record_type: 'receipt' | 'bill';
      total_amount: string;
      amount_paid: string;
      notes: string | null;
    }>(
      `SELECT id, invoice_number, record_type, total_amount, amount_paid, notes
       FROM invoices WHERE id = $1 FOR UPDATE`,
      [invoiceId]
    );

    const inv = invRes.rows[0];
    if (!inv) {
      throw new AppError(404, 'Service Receipt not found.');
    }
    if (inv.record_type === 'bill') {
      throw new AppError(400, `Document ${inv.invoice_number} is already a Final Bill.`);
    }

    const totalPaise = toPaise(Number(inv.total_amount));
    const currentPaidPaise = toPaise(Number(inv.amount_paid));
    const addPaise = toPaise(input.amountPaidNow);
    const nextPaidPaise = currentPaidPaise + addPaise;

    if (nextPaidPaise > totalPaise) {
      throw new AppError(
        400,
        `Payment exceeds balance due of ₹${fromPaise(totalPaise - currentPaidPaise)}.`
      );
    }

    const nextStatus: 'unpaid' | 'partial' | 'paid' =
      nextPaidPaise >= totalPaise ? 'paid' : nextPaidPaise > 0 ? 'partial' : 'unpaid';

    await client.query(
      `UPDATE invoices
       SET record_type = 'bill',
           billed_at = NOW(),
           invoice_date = COALESCE($1::date, CURRENT_DATE),
           delivery_date = COALESCE($2::date, delivery_date),
           amount_paid = $3,
           payment_status = $4,
           notes = COALESCE($5, notes),
           updated_at = NOW()
       WHERE id = $6`,
      [
        input.billDate,
        input.deliveryDate,
        fromPaise(nextPaidPaise),
        nextStatus,
        input.notes !== undefined ? input.notes || null : null,
        invoiceId,
      ]
    );

    if (addPaise > 0) {
      await client.query(
        `INSERT INTO payments (
           payment_date, direction, invoice_id, amount, payment_method, reference_no, notes, created_by
         ) VALUES (COALESCE($1::date, CURRENT_DATE), 'incoming', $2, $3, $4, $5, $6, $7)`,
        [
          input.billDate,
          invoiceId,
          fromPaise(addPaise),
          input.paymentMethod,
          input.referenceNo || null,
          `Delivery payment upon billing ${inv.invoice_number}`,
          req.user?.id ?? null,
        ]
      );
    }

    await client.query(
      `INSERT INTO invoice_audit_logs (invoice_id, action, summary, edited_by)
       VALUES ($1, 'converted_to_bill', $2, $3)`,
      [
        invoiceId,
        `Service Receipt ${inv.invoice_number} converted to Final Bill (Total: ₹${fromPaise(totalPaise)}, Paid: ₹${fromPaise(nextPaidPaise)}, Status: ${nextStatus})`,
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    const converted = await fetchCompleteInvoice(invoiceId);
    res.json({
      message: `Converted Service Receipt ${inv.invoice_number} to Final Bill with the same Unique ID!`,
      invoice: converted,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

async function sendInvoicePdf(
  invoice: Awaited<ReturnType<typeof fetchCompleteInvoice>>,
  res: Response,
  disposition: 'attachment' | 'inline',
  forcedDocType?: 'receipt' | 'bill'
) {
  if (!invoice) {
    throw new AppError(404, 'Invoice not found.');
  }

  const effectiveRecordType = forcedDocType ?? invoice.recordType;

  const pdfData: PdfInvoiceData = {
    invoiceNumber: invoice.invoiceNumber,
    recordType: effectiveRecordType,
    receiptIssuedAt: invoice.receiptIssuedAt,
    invoiceDate: invoice.invoiceDate,
    deliveryDate: invoice.deliveryDate,
    isGstInvoice: invoice.isGstInvoice,
    gstRateApplied: invoice.gstRateApplied,
    subtotal: invoice.subtotal,
    discountAmount: invoice.discountAmount,
    gstAmount: invoice.gstAmount,
    totalAmount: invoice.totalAmount,
    amountPaid: invoice.amountPaid,
    paymentStatus: invoice.paymentStatus,
    customerName: invoice.customerName,
    customerPhone: invoice.customerPhone,
    customerAddress: invoice.customerAddress,
    vehicleNumber: invoice.vehicleNumber,
    vehicleType: invoice.vehicleType,
    notes: invoice.notes,
    shop: invoice.shop,
    items: invoice.items,
    payments: invoice.payments,
  };

  const buffer = await buildInvoicePdfBuffer(pdfData);
  const filePrefix = effectiveRecordType === 'receipt' ? 'Receipt' : 'Invoice';
  const safeFilename = `${filePrefix}-${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeFilename}"`);
  res.send(buffer);
}

export async function downloadInvoicePdf(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Invalid invoice ID.');
    }
    const docParam = req.query.doc === 'receipt' ? 'receipt' : undefined;
    const invoice = await fetchCompleteInvoice(id);
    await sendInvoicePdf(invoice, res, 'attachment', docParam);
  } catch (err) {
    next(err);
  }
}

export async function downloadPublicInvoicePdf(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = String(req.params.shareToken || '').trim();
    if (!/^[a-f0-9]{24,64}$/i.test(token)) {
      throw new AppError(400, 'Invalid shareable invoice link.');
    }
    const invoice = await fetchCompleteInvoice(token, true);
    await sendInvoicePdf(invoice, res, 'inline');
  } catch (err) {
    next(err);
  }
}
