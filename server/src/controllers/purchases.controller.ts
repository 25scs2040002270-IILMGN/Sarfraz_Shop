import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

const nullablePositiveInt = z
  .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'number' && val > 0 ? val : null));

const purchaseItemSchema = z.object({
  productId: nullablePositiveInt,
  productName: z.string().trim().min(1, 'Product name is required').max(180),
  brandId: nullablePositiveInt,
  tyreTypeId: nullablePositiveInt,
  sizeId: nullablePositiveInt,
  quantity: z.coerce.number().positive('Quantity must be greater than zero'),
  unitCost: z.coerce.number().min(0, 'Purchase rate cannot be negative'),
});

const createPurchaseSchema = z.object({
  supplierName: z.string().trim().min(1, 'Supplier name is required').max(160),
  supplierPhone: z.string().trim().max(30).optional().default(''),
  supplierInvoiceNo: z.string().trim().max(80).optional().default(''),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid purchase date'),
  discountAmount: z.coerce.number().min(0).default(0),
  amountPaid: z.coerce.number().min(0).default(0),
  paymentMethod: z
    .enum(['cash', 'upi', 'card', 'bank_transfer', 'other'])
    .default('cash'),
  notes: z.string().trim().max(500).optional().default(''),
  items: z.array(purchaseItemSchema).min(1, 'At least one purchase item is required'),
});

const recordPurchasePaymentSchema = z.object({
  amount: z.coerce.number().positive('Payment amount must be greater than zero'),
  paymentMethod: z
    .enum(['cash', 'upi', 'card', 'bank_transfer', 'other'])
    .default('cash'),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  referenceNo: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
});

function toPaise(val: number): number {
  return Math.round(val * 100);
}

function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export async function listPurchases(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      conditions.push(
        `(p.purchase_number ILIKE $${idx} OR p.supplier_name ILIKE $${idx} OR COALESCE(p.supplier_phone, '') ILIKE $${idx} OR COALESCE(p.supplier_invoice_no, '') ILIKE $${idx})`
      );
    }
    if (status && ['paid', 'partial', 'unpaid'].includes(status)) {
      params.push(status);
      conditions.push(`p.payment_status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const purchasesRes = await query<{
      id: number;
      purchase_number: string;
      supplier_name: string;
      supplier_phone: string | null;
      supplier_invoice_no: string | null;
      purchase_date: string;
      subtotal: string;
      discount_amount: string;
      total_amount: string;
      amount_paid: string;
      payment_status: 'unpaid' | 'partial' | 'paid';
      notes: string | null;
      created_at: string;
    }>(
      `SELECT id, purchase_number, supplier_name, supplier_phone, supplier_invoice_no,
              TO_CHAR(purchase_date, 'YYYY-MM-DD') AS purchase_date,
              subtotal, discount_amount, total_amount, amount_paid, payment_status, notes, created_at
       FROM purchases p
       ${whereClause}
       ORDER BY p.purchase_date DESC, p.id DESC
       LIMIT 100`,
      params
    );

    const purchaseIds = purchasesRes.rows.map((r) => r.id);
    const itemsByPurchase = new Map<number, Array<Record<string, unknown>>>();

    if (purchaseIds.length > 0) {
      const itemsRes = await query<{
        id: number;
        purchase_id: number;
        product_id: number | null;
        product_name: string | null;
        item_description: string;
        brand_id: number | null;
        brand_name: string | null;
        tyre_type_id: number | null;
        tyre_type_name: string | null;
        size_id: number | null;
        size_name: string | null;
        quantity: string;
        unit_cost: string;
        line_total: string;
      }>(
        `SELECT pi.id, pi.purchase_id, pi.product_id, pi.product_name, pi.item_description,
                pi.brand_id, b.name AS brand_name,
                pi.tyre_type_id, t.name AS tyre_type_name,
                pi.size_id, s.name AS size_name,
                pi.quantity, pi.unit_cost, pi.line_total
         FROM purchase_items pi
         LEFT JOIN tyre_brands b ON b.id = pi.brand_id
         LEFT JOIN tyre_types t ON t.id = pi.tyre_type_id
         LEFT JOIN tyre_sizes s ON s.id = pi.size_id
         WHERE pi.purchase_id = ANY($1::int[])
         ORDER BY pi.id ASC`,
        [purchaseIds]
      );

      for (const item of itemsRes.rows) {
        const arr = itemsByPurchase.get(item.purchase_id) ?? [];
        arr.push({
          id: item.id,
          productId: item.product_id,
          productName: item.product_name ?? item.item_description,
          itemDescription: item.item_description,
          brandId: item.brand_id,
          brandName: item.brand_name,
          tyreTypeId: item.tyre_type_id,
          tyreTypeName: item.tyre_type_name,
          sizeId: item.size_id,
          sizeName: item.size_name,
          quantity: Number(item.quantity),
          unitCost: Number(item.unit_cost),
          lineTotal: Number(item.line_total),
        });
        itemsByPurchase.set(item.purchase_id, arr);
      }
    }

    res.json({
      items: purchasesRes.rows.map((p) => {
        const total = Number(p.total_amount);
        const paid = Number(p.amount_paid);
        return {
          id: p.id,
          purchaseNumber: p.purchase_number,
          supplierName: p.supplier_name,
          supplierPhone: p.supplier_phone ?? '',
          supplierInvoiceNo: p.supplier_invoice_no ?? '',
          purchaseDate: p.purchase_date,
          subtotal: Number(p.subtotal),
          discountAmount: Number(p.discount_amount),
          totalAmount: total,
          amountPaid: paid,
          remainingBalance: Math.max(0, Number((total - paid).toFixed(2))),
          paymentStatus: p.payment_status,
          notes: p.notes ?? '',
          createdAt: p.created_at,
          items: itemsByPurchase.get(p.id) ?? [],
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function createPurchase(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const input = createPurchaseSchema.parse(req.body);

    const computedItems = input.items.map((item) => {
      const linePaise = Math.round(item.quantity * toPaise(item.unitCost));
      return {
        ...item,
        lineTotal: fromPaise(linePaise),
        linePaise,
      };
    });

    const subtotalPaise = computedItems.reduce((sum, i) => sum + i.linePaise, 0);
    const discountPaise = toPaise(input.discountAmount);
    if (discountPaise > subtotalPaise) {
      throw new AppError(400, 'Discount cannot exceed purchase subtotal.');
    }

    const totalPaise = subtotalPaise - discountPaise;
    const paidPaise = toPaise(input.amountPaid);
    if (paidPaise > totalPaise) {
      throw new AppError(400, 'Amount paid cannot exceed total purchase amount.');
    }

    const paymentStatus: 'unpaid' | 'partial' | 'paid' =
      paidPaise === 0 ? 'unpaid' : paidPaise >= totalPaise ? 'paid' : 'partial';

    await client.query('BEGIN');

    const seqRes = await client.query<{ next_num: string }>(
      `SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM purchases`
    );
    let seq = Number(seqRes.rows[0]?.next_num ?? 1);
    let purchaseNumber = `PUR-${String(seq).padStart(4, '0')}`;
    while (
      (
        await client.query('SELECT 1 FROM purchases WHERE purchase_number = $1 LIMIT 1', [
          purchaseNumber,
        ])
      ).rowCount !== 0
    ) {
      seq += 1;
      purchaseNumber = `PUR-${String(seq).padStart(4, '0')}`;
    }

    const insertPurchase = await client.query<{ id: number }>(
      `INSERT INTO purchases (
         purchase_number, supplier_name, supplier_phone, supplier_invoice_no,
         purchase_date, subtotal, discount_amount, gst_amount, total_amount,
         amount_paid, payment_status, notes, created_by
       ) VALUES ($1, $2, $3, $4, $5::date, $6, $7, 0, $8, $9, $10, $11, $12)
       RETURNING id`,
      [
        purchaseNumber,
        input.supplierName,
        input.supplierPhone || null,
        input.supplierInvoiceNo || null,
        input.purchaseDate,
        fromPaise(subtotalPaise),
        fromPaise(discountPaise),
        fromPaise(totalPaise),
        fromPaise(paidPaise),
        paymentStatus,
        input.notes || null,
        req.user?.id ?? null,
      ]
    );
    const purchaseId = insertPurchase.rows[0].id;

    // IMPORTANT: Recording a purchase does NOT modify inventory automatically.
    for (const item of computedItems) {
      await client.query(
        `INSERT INTO purchase_items (
           purchase_id, product_id, product_name, item_description,
           brand_id, tyre_type_id, size_id, quantity, unit_cost, line_total
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          purchaseId,
          item.productId,
          item.productName,
          item.productName,
          item.brandId,
          item.tyreTypeId,
          item.sizeId,
          item.quantity,
          item.unitCost,
          item.lineTotal,
        ]
      );
    }

    if (paidPaise > 0) {
      await client.query(
        `INSERT INTO payments (
           payment_date, direction, purchase_id, amount, payment_method, notes, created_by
         ) VALUES ($1::date, 'outgoing', $2, $3, $4, $5, $6)`,
        [
          input.purchaseDate,
          purchaseId,
          fromPaise(paidPaise),
          input.paymentMethod,
          `Initial payment for ${purchaseNumber}`,
          req.user?.id ?? null,
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      message: 'Purchase recorded successfully (inventory unchanged — update manually if needed).',
      purchaseId,
      purchaseNumber,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function recordPurchasePayment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const purchaseId = Number(req.params.id);
    if (!Number.isInteger(purchaseId) || purchaseId <= 0) {
      throw new AppError(400, 'Invalid purchase ID.');
    }
    const input = recordPurchasePaymentSchema.parse(req.body);

    await client.query('BEGIN');
    const existing = await client.query<{
      id: number;
      purchase_number: string;
      total_amount: string;
      amount_paid: string;
    }>(
      'SELECT id, purchase_number, total_amount, amount_paid FROM purchases WHERE id = $1 FOR UPDATE',
      [purchaseId]
    );
    if (existing.rowCount === 0) {
      throw new AppError(404, 'Purchase record not found.');
    }

    const totalPaise = toPaise(Number(existing.rows[0].total_amount));
    const currentPaidPaise = toPaise(Number(existing.rows[0].amount_paid));
    const addPaise = toPaise(input.amount);
    const nextPaidPaise = currentPaidPaise + addPaise;

    if (nextPaidPaise > totalPaise) {
      throw new AppError(
        400,
        `Payment exceeds remaining balance of ₹${fromPaise(totalPaise - currentPaidPaise)}.`
      );
    }

    const nextStatus: 'unpaid' | 'partial' | 'paid' =
      nextPaidPaise >= totalPaise ? 'paid' : nextPaidPaise > 0 ? 'partial' : 'unpaid';

    await client.query(
      `UPDATE purchases SET amount_paid = $1, payment_status = $2, updated_at = NOW() WHERE id = $3`,
      [fromPaise(nextPaidPaise), nextStatus, purchaseId]
    );

    await client.query(
      `INSERT INTO payments (
         payment_date, direction, purchase_id, amount, payment_method, reference_no, notes, created_by
       ) VALUES (COALESCE($1::date, CURRENT_DATE), 'outgoing', $2, $3, $4, $5, $6, $7)`,
      [
        input.paymentDate ?? null,
        purchaseId,
        fromPaise(addPaise),
        input.paymentMethod,
        input.referenceNo || null,
        input.notes || `Payment for ${existing.rows[0].purchase_number}`,
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    res.json({
      message: 'Supplier payment recorded.',
      amountPaid: fromPaise(nextPaidPaise),
      remainingBalance: fromPaise(totalPaise - nextPaidPaise),
      paymentStatus: nextStatus,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}
