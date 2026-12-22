-- =============================================================================
-- SARFRAZ Tyres Resole and Repair Shop - Stage 2 PostgreSQL Schema Extensions
-- =============================================================================

-- 1. Allow 'tyre_sale' in job_service_types.service_category
ALTER TABLE job_service_types
  DROP CONSTRAINT IF EXISTS job_service_types_service_category_check;

ALTER TABLE job_service_types
  ADD CONSTRAINT job_service_types_service_category_check
  CHECK (service_category IN ('tyre_sale', 'tyre_repair', 'tyre_resole', 'other_service'));

-- 2. Extend products for tyre number & item kind (tyre, tube, repair_material, other)
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS tyre_number VARCHAR(80),
  ADD COLUMN IF NOT EXISTS item_kind VARCHAR(30) NOT NULL DEFAULT 'tyre';

ALTER TABLE products
  DROP CONSTRAINT IF EXISTS products_item_kind_check;

ALTER TABLE products
  ADD CONSTRAINT products_item_kind_check
  CHECK (item_kind IN ('tyre', 'tube', 'repair_material', 'other'));

-- 3. Manual Inventory History Table
CREATE TABLE IF NOT EXISTS inventory_history (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  inventory_id INTEGER REFERENCES inventory(id) ON DELETE SET NULL,
  action_type VARCHAR(30) NOT NULL
    CHECK (action_type IN ('initial_stock', 'manual_increase', 'manual_decrease', 'manual_set', 'threshold_update')),
  quantity_change NUMERIC(12,2) NOT NULL DEFAULT 0,
  previous_quantity NUMERIC(12,2) NOT NULL DEFAULT 0,
  new_quantity NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_inventory_history_product_id ON inventory_history (product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_history_created_at ON inventory_history (created_at DESC);

-- 4. Extend invoices for customer address, vehicle type, delivery date, and shareable PDF link
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS customer_address TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_type VARCHAR(60),
  ADD COLUMN IF NOT EXISTS delivery_date DATE,
  ADD COLUMN IF NOT EXISTS share_token VARCHAR(64) UNIQUE;

CREATE INDEX IF NOT EXISTS idx_invoices_vehicle_number ON invoices (vehicle_number);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_phone ON invoices (customer_phone);

-- 5. Extend invoice_items with tyre/job metadata for complete bill details & dropdown reference tracking
ALTER TABLE invoice_items
  ADD COLUMN IF NOT EXISTS category_id INTEGER REFERENCES tyre_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS brand_id INTEGER REFERENCES tyre_brands(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tyre_type_id INTEGER REFERENCES tyre_types(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS size_id INTEGER REFERENCES tyre_sizes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tyre_number VARCHAR(80),
  ADD COLUMN IF NOT EXISTS vehicle_details VARCHAR(120),
  ADD COLUMN IF NOT EXISTS delivery_date DATE,
  ADD COLUMN IF NOT EXISTS job_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_invoice_items_category_id ON invoice_items (category_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_brand_id ON invoice_items (brand_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_tyre_type_id ON invoice_items (tyre_type_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_size_id ON invoice_items (size_id);

-- 6. Invoice Audit Trail Table
CREATE TABLE IF NOT EXISTS invoice_audit_logs (
  id SERIAL PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  action VARCHAR(30) NOT NULL CHECK (action IN ('created', 'updated', 'payment_recorded')),
  summary TEXT NOT NULL,
  previous_snapshot JSONB,
  new_snapshot JSONB,
  edited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_invoice_audit_logs_invoice_id ON invoice_audit_logs (invoice_id);

-- 7. Extend purchases and purchase_items for amount_paid tracking & structured tyre details
ALTER TABLE purchases
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0);

ALTER TABLE purchase_items
  ADD COLUMN IF NOT EXISTS product_name VARCHAR(180),
  ADD COLUMN IF NOT EXISTS brand_id INTEGER REFERENCES tyre_brands(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tyre_type_id INTEGER REFERENCES tyre_types(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS size_id INTEGER REFERENCES tyre_sizes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_purchase_items_brand_id ON purchase_items (brand_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_tyre_type_id ON purchase_items (tyre_type_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_size_id ON purchase_items (size_id);
