import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

const nullablePositiveInt = z
  .union([z.coerce.number().int().positive(), z.literal(''), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'number' && val > 0 ? val : null));

const nullableThresholdInt = z
  .union([z.coerce.number().int().min(0), z.literal(''), z.null(), z.undefined()])
  .transform((val) => (typeof val === 'number' && val >= 0 ? val : null));

const productInventorySchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(180),
  sku: z.string().trim().max(80).optional().default(''),
  tyreNumber: z.string().trim().max(80).optional().default(''),
  itemKind: z.enum(['tyre', 'tube', 'repair_material', 'other']).default('tyre'),
  categoryId: nullablePositiveInt,
  brandId: nullablePositiveInt,
  tyreTypeId: nullablePositiveInt,
  sizeId: nullablePositiveInt,
  unit: z.string().trim().min(1).max(30).default('pcs'),
  costPrice: z.coerce.number().min(0).default(0),
  sellingPrice: z.coerce.number().min(0).default(0),
  quantityOnHand: z.coerce.number().min(0).default(0),
  lowStockThreshold: nullableThresholdInt,
  storageLocation: z.string().trim().max(100).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

const updateProductInventorySchema = productInventorySchema.omit({ quantityOnHand: true });

const stockAdjustSchema = z.object({
  mode: z.enum(['increase', 'decrease', 'set']),
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative'),
  notes: z.string().trim().max(300).optional().default(''),
});

const listQuerySchema = z.object({
  q: z.string().trim().optional().default(''),
  categoryId: z.string().optional().default(''),
  brandId: z.string().optional().default(''),
  lowStockOnly: z.string().optional().default('false'),
});

export async function listInventory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = listQuerySchema.parse(req.query);
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (parsed.q) {
      params.push(`%${parsed.q}%`);
      const pIdx = params.length;
      conditions.push(
        `(p.name ILIKE $${pIdx} OR COALESCE(p.sku, '') ILIKE $${pIdx} OR COALESCE(p.tyre_number, '') ILIKE $${pIdx} OR COALESCE(b.name, '') ILIKE $${pIdx} OR COALESCE(s.name, '') ILIKE $${pIdx})`
      );
    }

    if (parsed.categoryId && Number.isInteger(Number(parsed.categoryId))) {
      params.push(Number(parsed.categoryId));
      conditions.push(`p.category_id = $${params.length}`);
    }

    if (parsed.brandId && Number.isInteger(Number(parsed.brandId))) {
      params.push(Number(parsed.brandId));
      conditions.push(`p.brand_id = $${params.length}`);
    }

    if (parsed.lowStockOnly === 'true') {
      conditions.push(
        `i.quantity_on_hand <= COALESCE(i.low_stock_threshold, cfg.default_threshold)`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query<{
      inventory_id: number;
      product_id: number;
      sku: string | null;
      name: string;
      tyre_number: string | null;
      item_kind: 'tyre' | 'tube' | 'repair_material' | 'other';
      category_id: number | null;
      category_name: string | null;
      brand_id: number | null;
      brand_name: string | null;
      tyre_type_id: number | null;
      tyre_type_name: string | null;
      size_id: number | null;
      size_name: string | null;
      unit: string;
      cost_price: string;
      selling_price: string;
      description: string | null;
      quantity_on_hand: string;
      low_stock_threshold: number | null;
      effective_threshold: number;
      storage_location: string | null;
      notes: string | null;
      last_manual_update_at: string;
    }>(
      `WITH cfg AS (
         SELECT COALESCE((SELECT default_low_stock_threshold FROM shop_settings LIMIT 1), 5) AS default_threshold
       )
       SELECT
         i.id AS inventory_id,
         p.id AS product_id,
         p.sku,
         p.name,
         p.tyre_number,
         p.item_kind,
         p.category_id,
         c.name AS category_name,
         p.brand_id,
         b.name AS brand_name,
         p.tyre_type_id,
         t.name AS tyre_type_name,
         p.size_id,
         s.name AS size_name,
         p.unit,
         p.cost_price,
         p.selling_price,
         p.description,
         i.quantity_on_hand,
         i.low_stock_threshold,
         COALESCE(i.low_stock_threshold, cfg.default_threshold) AS effective_threshold,
         i.storage_location,
         i.notes,
         i.last_manual_update_at
       FROM inventory i
       INNER JOIN products p ON p.id = i.product_id
       LEFT JOIN tyre_categories c ON c.id = p.category_id
       LEFT JOIN tyre_brands b ON b.id = p.brand_id
       LEFT JOIN tyre_types t ON t.id = p.tyre_type_id
       LEFT JOIN tyre_sizes s ON s.id = p.size_id
       CROSS JOIN cfg
       ${whereClause}
       ORDER BY
         (i.quantity_on_hand <= COALESCE(i.low_stock_threshold, cfg.default_threshold)) DESC,
         p.name ASC`,
      params
    );

    const items = result.rows.map((r) => {
      const qty = Number(r.quantity_on_hand);
      const threshold = Number(r.effective_threshold);
      return {
        inventoryId: r.inventory_id,
        productId: r.product_id,
        sku: r.sku ?? '',
        name: r.name,
        tyreNumber: r.tyre_number ?? '',
        itemKind: r.item_kind,
        categoryId: r.category_id,
        categoryName: r.category_name,
        brandId: r.brand_id,
        brandName: r.brand_name,
        tyreTypeId: r.tyre_type_id,
        tyreTypeName: r.tyre_type_name,
        sizeId: r.size_id,
        sizeName: r.size_name,
        unit: r.unit,
        purchasePrice: Number(r.cost_price),
        sellingPrice: Number(r.selling_price),
        description: r.description ?? '',
        quantityOnHand: qty,
        lowStockThreshold: r.low_stock_threshold,
        effectiveThreshold: threshold,
        isLowStock: qty <= threshold,
        storageLocation: r.storage_location ?? '',
        notes: r.notes ?? '',
        lastManualUpdateAt: r.last_manual_update_at,
      };
    });

    res.json({
      items,
      summary: {
        totalProducts: items.length,
        totalUnits: items.reduce((acc, item) => acc + item.quantityOnHand, 0),
        lowStockCount: items.filter((item) => item.isLowStock).length,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createInventoryProduct(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const input = productInventorySchema.parse(req.body);
    await client.query('BEGIN');

    const productRes = await client.query<{ id: number }>(
      `INSERT INTO products (
         sku, name, tyre_number, item_kind, category_id, brand_id, tyre_type_id, size_id,
         unit, cost_price, selling_price, description
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id`,
      [
        input.sku || null,
        input.name,
        input.tyreNumber || null,
        input.itemKind,
        input.categoryId,
        input.brandId,
        input.tyreTypeId,
        input.sizeId,
        input.unit,
        input.costPrice,
        input.sellingPrice,
        input.description || null,
      ]
    );
    const productId = productRes.rows[0].id;

    const invRes = await client.query<{ id: number }>(
      `INSERT INTO inventory (
         product_id, quantity_on_hand, low_stock_threshold, storage_location, notes, last_manual_update_at
       ) VALUES ($1, $2, $3, $4, $5, NOW())
       RETURNING id`,
      [
        productId,
        input.quantityOnHand,
        input.lowStockThreshold,
        input.storageLocation || null,
        input.notes || null,
      ]
    );
    const inventoryId = invRes.rows[0].id;

    await client.query(
      `INSERT INTO inventory_history (
         product_id, inventory_id, action_type, quantity_change, previous_quantity, new_quantity, notes, created_by
       ) VALUES ($1, $2, 'initial_stock', $3, 0, $3, $4, $5)`,
      [
        productId,
        inventoryId,
        input.quantityOnHand,
        input.notes || 'Initial manual inventory entry',
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      message: 'Product added to manual inventory.',
      productId,
      inventoryId,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function updateInventoryProduct(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new AppError(400, 'Invalid product ID.');
    }

    const input = updateProductInventorySchema.parse(req.body);
    await client.query('BEGIN');

    const existing = await client.query<{
      inventory_id: number;
      quantity_on_hand: string;
      low_stock_threshold: number | null;
    }>(
      `SELECT id AS inventory_id, quantity_on_hand, low_stock_threshold
       FROM inventory WHERE product_id = $1 FOR UPDATE`,
      [productId]
    );
    if (existing.rowCount === 0) {
      throw new AppError(404, 'Inventory product not found.');
    }

    await client.query(
      `UPDATE products
       SET sku = $1,
           name = $2,
           tyre_number = $3,
           item_kind = $4,
           category_id = $5,
           brand_id = $6,
           tyre_type_id = $7,
           size_id = $8,
           unit = $9,
           cost_price = $10,
           selling_price = $11,
           description = $12,
           updated_at = NOW()
       WHERE id = $13`,
      [
        input.sku || null,
        input.name,
        input.tyreNumber || null,
        input.itemKind,
        input.categoryId,
        input.brandId,
        input.tyreTypeId,
        input.sizeId,
        input.unit,
        input.costPrice,
        input.sellingPrice,
        input.description || null,
        productId,
      ]
    );

    const prevThreshold = existing.rows[0].low_stock_threshold;
    const invId = existing.rows[0].inventory_id;
    const currentQty = Number(existing.rows[0].quantity_on_hand);

    await client.query(
      `UPDATE inventory
       SET low_stock_threshold = $1,
           storage_location = $2,
           notes = $3,
           updated_at = NOW()
       WHERE id = $4`,
      [input.lowStockThreshold, input.storageLocation || null, input.notes || null, invId]
    );

    if (prevThreshold !== input.lowStockThreshold) {
      await client.query(
        `INSERT INTO inventory_history (
           product_id, inventory_id, action_type, quantity_change, previous_quantity, new_quantity, notes, created_by
         ) VALUES ($1, $2, 'threshold_update', 0, $3, $3, $4, $5)`,
        [
          productId,
          invId,
          currentQty,
          `Minimum threshold changed from ${prevThreshold ?? 'Default'} to ${input.lowStockThreshold ?? 'Default'}`,
          req.user?.id ?? null,
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ message: 'Product and stock threshold updated.' });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function adjustInventoryStock(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const client = await pool.connect();
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new AppError(400, 'Invalid product ID.');
    }

    const input = stockAdjustSchema.parse(req.body);
    await client.query('BEGIN');

    const existing = await client.query<{
      id: number;
      quantity_on_hand: string;
    }>(
      'SELECT id, quantity_on_hand FROM inventory WHERE product_id = $1 FOR UPDATE',
      [productId]
    );
    if (existing.rowCount === 0) {
      throw new AppError(404, 'Inventory record not found.');
    }

    const prevQty = Number(existing.rows[0].quantity_on_hand);
    let newQty = prevQty;
    let actionType: 'manual_increase' | 'manual_decrease' | 'manual_set' = 'manual_set';

    if (input.mode === 'increase') {
      if (input.quantity <= 0) {
        throw new AppError(400, 'Increase quantity must be greater than zero.');
      }
      newQty = Number((prevQty + input.quantity).toFixed(2));
      actionType = 'manual_increase';
    } else if (input.mode === 'decrease') {
      if (input.quantity <= 0) {
        throw new AppError(400, 'Decrease quantity must be greater than zero.');
      }
      newQty = Number((prevQty - input.quantity).toFixed(2));
      if (newQty < 0) {
        throw new AppError(
          400,
          `Cannot decrease by ${input.quantity}; only ${prevQty} currently available.`
        );
      }
      actionType = 'manual_decrease';
    } else {
      newQty = Number(input.quantity.toFixed(2));
      actionType = 'manual_set';
    }

    const qtyChange = Number((newQty - prevQty).toFixed(2));

    await client.query(
      `UPDATE inventory
       SET quantity_on_hand = $1,
           last_manual_update_at = NOW(),
           updated_at = NOW()
       WHERE id = $2`,
      [newQty, existing.rows[0].id]
    );

    await client.query(
      `INSERT INTO inventory_history (
         product_id, inventory_id, action_type, quantity_change, previous_quantity, new_quantity, notes, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        productId,
        existing.rows[0].id,
        actionType,
        qtyChange,
        prevQty,
        newQty,
        input.notes || `Manual ${input.mode} adjustment`,
        req.user?.id ?? null,
      ]
    );

    await client.query('COMMIT');
    res.json({
      message: 'Stock quantity updated manually.',
      previousQuantity: prevQty,
      newQuantity: newQty,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

export async function deleteInventoryProduct(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new AppError(400, 'Invalid product ID.');
    }

    const refs = await query<{ cnt: string }>(
      `SELECT (
         (SELECT COUNT(*) FROM invoice_items WHERE product_id = $1) +
         (SELECT COUNT(*) FROM purchase_items WHERE product_id = $1)
       )::text AS cnt`,
      [productId]
    );
    if (Number(refs.rows[0]?.cnt ?? 0) > 0) {
      throw new AppError(
        409,
        'Cannot delete this product because it is referenced by existing invoices or purchases.'
      );
    }

    const del = await query('DELETE FROM products WHERE id = $1 RETURNING id', [productId]);
    if (del.rowCount === 0) {
      throw new AppError(404, 'Product not found.');
    }

    res.json({ message: 'Product deleted from inventory.' });
  } catch (err) {
    next(err);
  }
}

export async function getInventoryHistory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const productIdParam = req.params.id ? Number(req.params.id) : null;
    if (req.params.id && (!Number.isInteger(productIdParam) || (productIdParam ?? 0) <= 0)) {
      throw new AppError(400, 'Invalid product ID.');
    }

    const params: unknown[] = [];
    let whereClause = '';
    if (productIdParam) {
      params.push(productIdParam);
      whereClause = 'WHERE h.product_id = $1';
    }

    const result = await query<{
      id: number;
      product_id: number;
      product_name: string;
      action_type: string;
      quantity_change: string;
      previous_quantity: string;
      new_quantity: string;
      notes: string | null;
      created_by_name: string | null;
      created_at: string;
    }>(
      `SELECT
         h.id,
         h.product_id,
         p.name AS product_name,
         h.action_type,
         h.quantity_change,
         h.previous_quantity,
         h.new_quantity,
         h.notes,
         u.full_name AS created_by_name,
         h.created_at
       FROM inventory_history h
       INNER JOIN products p ON p.id = h.product_id
       LEFT JOIN users u ON u.id = h.created_by
       ${whereClause}
       ORDER BY h.created_at DESC, h.id DESC
       LIMIT 100`,
      params
    );

    res.json({
      history: result.rows.map((r) => ({
        id: r.id,
        productId: r.product_id,
        productName: r.product_name,
        actionType: r.action_type,
        quantityChange: Number(r.quantity_change),
        previousQuantity: Number(r.previous_quantity),
        newQuantity: Number(r.new_quantity),
        notes: r.notes ?? '',
        createdByName: r.created_by_name ?? 'Owner',
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
}
