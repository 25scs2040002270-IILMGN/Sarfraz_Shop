import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/invoices', async (_req, res, next) => {
  try {
    const [settingsRes, invoicesRes] = await Promise.all([
      query(
        'SELECT is_gst_registered, invoice_prefix, next_invoice_number, invoice_title FROM shop_settings LIMIT 1'
      ),
      query(
        `SELECT id, invoice_number, customer_name, customer_phone, vehicle_number,
                invoice_date, is_gst_invoice, total_amount, amount_paid, payment_status
         FROM invoices
         ORDER BY invoice_date DESC, id DESC
         LIMIT 50`
      ),
    ]);
    res.json({
      invoiceConfig: settingsRes.rows[0] ?? null,
      items: invoicesRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/inventory', async (_req, res, next) => {
  try {
    const result = await query(
      `WITH cfg AS (
         SELECT COALESCE((SELECT default_low_stock_threshold FROM shop_settings LIMIT 1), 5) AS default_threshold
       )
       SELECT i.id, p.id AS product_id, p.sku, p.name, p.unit, p.selling_price,
              c.name AS category_name, b.name AS brand_name, t.name AS tyre_type_name, s.name AS size_name,
              i.quantity_on_hand, COALESCE(i.low_stock_threshold, cfg.default_threshold) AS effective_threshold,
              i.storage_location, i.last_manual_update_at
       FROM inventory i
       INNER JOIN products p ON p.id = i.product_id
       LEFT JOIN tyre_categories c ON c.id = p.category_id
       LEFT JOIN tyre_brands b ON b.id = p.brand_id
       LEFT JOIN tyre_types t ON t.id = p.tyre_type_id
       LEFT JOIN tyre_sizes s ON s.id = p.size_id
       CROSS JOIN cfg
       ORDER BY p.name ASC
       LIMIT 100`
    );
    res.json({ items: result.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/purchases', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT id, purchase_number, supplier_name, supplier_invoice_no, purchase_date,
              total_amount, payment_status
       FROM purchases
       ORDER BY purchase_date DESC, id DESC
       LIMIT 50`
    );
    res.json({ items: result.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/expenses', async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT id, expense_date, category, title, amount, payment_method, paid_to
       FROM expenses
       ORDER BY expense_date DESC, id DESC
       LIMIT 50`
    );
    res.json({ items: result.rows });
  } catch (err) {
    next(err);
  }
});

export default router;
