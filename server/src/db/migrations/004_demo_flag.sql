-- =============================================================================
-- SARFRAZ Tyres Resole and Repair Shop - Sample/Demo Data Isolation Flag
-- =============================================================================

ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_invoices_is_demo ON invoices (is_demo);
CREATE INDEX IF NOT EXISTS idx_products_is_demo ON products (is_demo);
CREATE INDEX IF NOT EXISTS idx_purchases_is_demo ON purchases (is_demo);
CREATE INDEX IF NOT EXISTS idx_expenses_is_demo ON expenses (is_demo);
