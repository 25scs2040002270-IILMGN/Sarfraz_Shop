import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { getDefaultShopLogoDataUrl, resolveShopLogoDataUrl } from '../utils/defaultLogo.js';

interface ShopSettingsRow {
  id: number;
  shop_name: string;
  shop_address: string;
  phone: string;
  alternate_phone: string;
  email: string;
  logo_data_url: string | null;
  logo_removed: boolean;
  is_gst_registered: boolean;
  gstin: string;
  default_gst_rate: string;
  gst_pricing_mode: 'exclusive' | 'inclusive';
  invoice_prefix: string;
  next_invoice_number: number;
  invoice_title: string;
  invoice_terms: string;
  invoice_footer_note: string;
  default_low_stock_threshold: number;
  currency_symbol: string;
  updated_at: string;
}

function serializeSettings(row: ShopSettingsRow) {
  return {
    id: row.id,
    shopName: row.shop_name,
    shopAddress: row.shop_address,
    phone: row.phone,
    alternatePhone: row.alternate_phone,
    email: row.email,
    logoDataUrl: resolveShopLogoDataUrl(row),
    isGstRegistered: row.is_gst_registered,
    gstin: row.gstin,
    defaultGstRate: Number(row.default_gst_rate),
    gstPricingMode: row.gst_pricing_mode,
    invoicePrefix: row.invoice_prefix,
    nextInvoiceNumber: row.next_invoice_number,
    invoiceTitle: row.invoice_title,
    invoiceTerms: row.invoice_terms,
    invoiceFooterNote: row.invoice_footer_note,
    defaultLowStockThreshold: row.default_low_stock_threshold,
    currencySymbol: row.currency_symbol,
    updatedAt: row.updated_at,
  };
}

const updateSettingsSchema = z.object({
  shopName: z.string().trim().min(2, 'Shop name is required').max(180),
  shopAddress: z.string().trim().min(2, 'Shop address is required').max(500),
  phone: z.string().trim().max(30).optional().default(''),
  alternatePhone: z.string().trim().max(30).optional().default(''),
  email: z
    .string()
    .trim()
    .max(150)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Please enter a valid email address',
    })
    .optional()
    .default(''),
  logoDataUrl: z
    .string()
    .max(2_800_000, 'Logo image is too large (max ~2MB)')
    .refine(
      (v) => v === '' || v.startsWith('data:image/'),
      'Logo must be a valid image data URL'
    )
    .nullable()
    .optional(),
  isGstRegistered: z.boolean(),
  gstin: z.string().trim().max(20).optional().default(''),
  defaultGstRate: z.coerce.number().min(0).max(100).optional().default(0),
  gstPricingMode: z.enum(['exclusive', 'inclusive']).optional().default('exclusive'),
  invoicePrefix: z.string().trim().min(1).max(20),
  nextInvoiceNumber: z.coerce.number().int().min(1),
  invoiceTitle: z.string().trim().min(1).max(80),
  invoiceTerms: z.string().trim().max(1000).optional().default(''),
  invoiceFooterNote: z.string().trim().max(500).optional().default(''),
  defaultLowStockThreshold: z.coerce.number().int().min(0).max(10000),
});

export async function getPublicShopInfo(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await query<
      Pick<
        ShopSettingsRow,
        'shop_name' | 'shop_address' | 'logo_data_url' | 'logo_removed' | 'is_gst_registered'
      >
    >(
      'SELECT shop_name, shop_address, logo_data_url, logo_removed, is_gst_registered FROM shop_settings LIMIT 1'
    );
    const row = result.rows[0];
    res.json({
      shopName: row?.shop_name ?? 'SARFRAZ Tyres Resole and Repair Shop',
      shopAddress: row?.shop_address ?? 'Sir Sayyad Colony, Ramgarh, Jharkhand, India.',
      logoDataUrl: resolveShopLogoDataUrl(row),
      isGstRegistered: row?.is_gst_registered ?? false,
    });
  } catch (err) {
    next(err);
  }
}

export async function getSettings(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await query<ShopSettingsRow>('SELECT * FROM shop_settings LIMIT 1');
    const row = result.rows[0];
    if (!row) {
      throw new AppError(404, 'Shop settings have not been initialized.');
    }
    res.json({ settings: serializeSettings(row) });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = updateSettingsSchema.parse(req.body);

    // Business rule: while unregistered, do not charge GST or generate GST tax invoices
    const effectiveGstRate = input.isGstRegistered ? input.defaultGstRate : 0;
    const effectiveInvoiceTitle =
      !input.isGstRegistered && input.invoiceTitle.toUpperCase().includes('TAX INVOICE')
        ? 'CASH MEMO / BILL'
        : input.invoiceTitle;

    if (input.isGstRegistered && !input.gstin) {
      throw new AppError(400, 'Please provide a valid GSTIN when GST registration is enabled.');
    }

    const existing = await query<{ id: number }>('SELECT id FROM shop_settings LIMIT 1');
    if (existing.rowCount === 0) {
      throw new AppError(404, 'Shop settings record not found.');
    }

    const defaultLogo = getDefaultShopLogoDataUrl();
    const rawLogo = input.logoDataUrl === undefined ? null : input.logoDataUrl || null;
    const isUsingBuiltInDefault = Boolean(rawLogo && defaultLogo && rawLogo === defaultLogo);
    const storedLogoDataUrl = isUsingBuiltInDefault ? null : rawLogo;
    const logoRemoved = rawLogo === null;

    const updated = await query<ShopSettingsRow>(
      `UPDATE shop_settings
       SET shop_name = $1,
           shop_address = $2,
           phone = $3,
           alternate_phone = $4,
           email = $5,
           logo_data_url = $6,
           logo_removed = $7,
           is_gst_registered = $8,
           gstin = $9,
           default_gst_rate = $10,
           gst_pricing_mode = $11,
           invoice_prefix = $12,
           next_invoice_number = $13,
           invoice_title = $14,
           invoice_terms = $15,
           invoice_footer_note = $16,
           default_low_stock_threshold = $17,
           updated_at = NOW()
       WHERE id = $18
       RETURNING *`,
      [
        input.shopName,
        input.shopAddress,
        input.phone,
        input.alternatePhone,
        input.email,
        storedLogoDataUrl,
        logoRemoved,
        input.isGstRegistered,
        input.gstin.toUpperCase(),
        effectiveGstRate,
        input.gstPricingMode,
        input.invoicePrefix.toUpperCase(),
        input.nextInvoiceNumber,
        effectiveInvoiceTitle,
        input.invoiceTerms,
        input.invoiceFooterNote,
        input.defaultLowStockThreshold,
        existing.rows[0].id,
      ]
    );

    await query(
      `INSERT INTO audit_logs (entity_type, entity_id, action, summary, details, performed_by)
       VALUES ('shop_settings', $1, 'updated', $2, $3::jsonb, $4)`,
      [
        existing.rows[0].id,
        `Updated shop settings (GST Registered: ${input.isGstRegistered ? 'Yes' : 'No'}, Low-Stock Threshold: ${input.defaultLowStockThreshold})`,
        JSON.stringify({
          shopName: input.shopName,
          isGstRegistered: input.isGstRegistered,
          invoicePrefix: input.invoicePrefix.toUpperCase(),
          defaultLowStockThreshold: input.defaultLowStockThreshold,
        }),
        req.user?.id ?? null,
      ]
    ).catch(() => {});

    res.json({
      message: 'Shop settings updated successfully.',
      settings: serializeSettings(updated.rows[0]),
    });
  } catch (err) {
    next(err);
  }
}

const dropdownKindMap = {
  categories: 'tyre_categories',
  brands: 'tyre_brands',
  types: 'tyre_types',
  sizes: 'tyre_sizes',
} as const;

type SimpleDropdownKind = keyof typeof dropdownKindMap;

const simpleDropdownSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  description: z.string().trim().max(300).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

const jobTypeSchema = z.object({
  name: z.string().trim().min(1, 'Job/service name is required').max(140),
  serviceCategory: z
    .enum(['tyre_sale', 'tyre_repair', 'tyre_resole', 'other_service'])
    .default('other_service'),
  defaultPrice: z.coerce.number().min(0).default(0),
  description: z.string().trim().max(300).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

export async function getAllDropdowns(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const [categories, brands, types, sizes, jobTypes] = await Promise.all([
      query('SELECT id, name, description, is_active, created_at FROM tyre_categories ORDER BY name ASC'),
      query('SELECT id, name, description, is_active, created_at FROM tyre_brands ORDER BY name ASC'),
      query('SELECT id, name, description, is_active, created_at FROM tyre_types ORDER BY name ASC'),
      query('SELECT id, name, description, is_active, created_at FROM tyre_sizes ORDER BY name ASC'),
      query(
        `SELECT id, name, service_category, default_price, description, is_active, created_at
         FROM job_service_types
         ORDER BY service_category ASC, name ASC`
      ),
    ]);

    const mapSimple = (rows: Array<Record<string, unknown>>) =>
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description ?? '',
        isActive: r.is_active,
        createdAt: r.created_at,
      }));

    res.json({
      categories: mapSimple(categories.rows),
      brands: mapSimple(brands.rows),
      types: mapSimple(types.rows),
      sizes: mapSimple(sizes.rows),
      jobTypes: jobTypes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        serviceCategory: r.service_category,
        defaultPrice: Number(r.default_price),
        description: r.description ?? '',
        isActive: r.is_active,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function createDropdownItem(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const kind = String(req.params.kind);
    if (kind === 'job-types') {
      const parsed = jobTypeSchema.parse(req.body);
      const result = await query(
        `INSERT INTO job_service_types (name, service_category, default_price, description, is_active)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, service_category, default_price, description, is_active, created_at`,
        [
          parsed.name,
          parsed.serviceCategory,
          parsed.defaultPrice,
          parsed.description,
          parsed.isActive,
        ]
      );
      const row = result.rows[0];
      res.status(201).json({
        item: {
          id: row.id,
          name: row.name,
          serviceCategory: row.service_category,
          defaultPrice: Number(row.default_price),
          description: row.description ?? '',
          isActive: row.is_active,
          createdAt: row.created_at,
        },
      });
      return;
    }

    if (!(kind in dropdownKindMap)) {
      throw new AppError(400, `Unsupported dropdown type: ${kind}`);
    }

    const tableName = dropdownKindMap[kind as SimpleDropdownKind];
    const parsed = simpleDropdownSchema.parse(req.body);
    const result = await query(
      `INSERT INTO ${tableName} (name, description, is_active)
       VALUES ($1, $2, $3)
       RETURNING id, name, description, is_active, created_at`,
      [parsed.name, parsed.description, parsed.isActive]
    );
    const row = result.rows[0];
    res.status(201).json({
      item: {
        id: row.id,
        name: row.name,
        description: row.description ?? '',
        isActive: row.is_active,
        createdAt: row.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateDropdownItem(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const kind = String(req.params.kind);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Invalid item ID.');
    }

    if (kind === 'job-types') {
      const parsed = jobTypeSchema.parse(req.body);
      const result = await query(
        `UPDATE job_service_types
         SET name = $1, service_category = $2, default_price = $3, description = $4, is_active = $5, updated_at = NOW()
         WHERE id = $6
         RETURNING id, name, service_category, default_price, description, is_active, created_at`,
        [
          parsed.name,
          parsed.serviceCategory,
          parsed.defaultPrice,
          parsed.description,
          parsed.isActive,
          id,
        ]
      );
      if (result.rowCount === 0) {
        throw new AppError(404, 'Job/service type not found.');
      }
      const row = result.rows[0];
      res.json({
        item: {
          id: row.id,
          name: row.name,
          serviceCategory: row.service_category,
          defaultPrice: Number(row.default_price),
          description: row.description ?? '',
          isActive: row.is_active,
          createdAt: row.created_at,
        },
      });
      return;
    }

    if (!(kind in dropdownKindMap)) {
      throw new AppError(400, `Unsupported dropdown type: ${kind}`);
    }

    const tableName = dropdownKindMap[kind as SimpleDropdownKind];
    const parsed = simpleDropdownSchema.parse(req.body);
    const result = await query(
      `UPDATE ${tableName}
       SET name = $1, description = $2, is_active = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, name, description, is_active, created_at`,
      [parsed.name, parsed.description, parsed.isActive, id]
    );
    if (result.rowCount === 0) {
      throw new AppError(404, 'Dropdown item not found.');
    }
    const row = result.rows[0];
    res.json({
      item: {
        id: row.id,
        name: row.name,
        description: row.description ?? '',
        isActive: row.is_active,
        createdAt: row.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteDropdownItem(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const kind = String(req.params.kind);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'Invalid item ID.');
    }

    const tableName =
      kind === 'job-types'
        ? 'job_service_types'
        : kind in dropdownKindMap
          ? dropdownKindMap[kind as SimpleDropdownKind]
          : null;

    if (!tableName) {
      throw new AppError(400, `Unsupported dropdown type: ${kind}`);
    }

    // Prevent accidental deletion if referenced by existing products, purchases, or invoices
    let refCount = 0;
    if (kind === 'categories') {
      const ref = await query<{ cnt: string }>(
        `SELECT (
           (SELECT COUNT(*) FROM products WHERE category_id = $1) +
           (SELECT COUNT(*) FROM invoice_items WHERE category_id = $1)
         )::text AS cnt`,
        [id]
      );
      refCount = Number(ref.rows[0]?.cnt ?? 0);
    } else if (kind === 'brands') {
      const ref = await query<{ cnt: string }>(
        `SELECT (
           (SELECT COUNT(*) FROM products WHERE brand_id = $1) +
           (SELECT COUNT(*) FROM invoice_items WHERE brand_id = $1) +
           (SELECT COUNT(*) FROM purchase_items WHERE brand_id = $1)
         )::text AS cnt`,
        [id]
      );
      refCount = Number(ref.rows[0]?.cnt ?? 0);
    } else if (kind === 'types') {
      const ref = await query<{ cnt: string }>(
        `SELECT (
           (SELECT COUNT(*) FROM products WHERE tyre_type_id = $1) +
           (SELECT COUNT(*) FROM invoice_items WHERE tyre_type_id = $1) +
           (SELECT COUNT(*) FROM purchase_items WHERE tyre_type_id = $1)
         )::text AS cnt`,
        [id]
      );
      refCount = Number(ref.rows[0]?.cnt ?? 0);
    } else if (kind === 'sizes') {
      const ref = await query<{ cnt: string }>(
        `SELECT (
           (SELECT COUNT(*) FROM products WHERE size_id = $1) +
           (SELECT COUNT(*) FROM invoice_items WHERE size_id = $1) +
           (SELECT COUNT(*) FROM purchase_items WHERE size_id = $1)
         )::text AS cnt`,
        [id]
      );
      refCount = Number(ref.rows[0]?.cnt ?? 0);
    } else if (kind === 'job-types') {
      const ref = await query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM invoice_items WHERE job_service_type_id = $1`,
        [id]
      );
      refCount = Number(ref.rows[0]?.cnt ?? 0);
    }

    if (refCount > 0) {
      throw new AppError(
        409,
        'Cannot delete this option because it is already referenced by existing products, purchases, or invoices.'
      );
    }

    const result = await query(`DELETE FROM ${tableName} WHERE id = $1 RETURNING id`, [id]);
    if (result.rowCount === 0) {
      throw new AppError(404, 'Dropdown item not found.');
    }

    res.json({ message: 'Item deleted successfully.' });
  } catch (err) {
    next(err);
  }
}
