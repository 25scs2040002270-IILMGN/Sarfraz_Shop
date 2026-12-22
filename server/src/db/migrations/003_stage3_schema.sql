-- =============================================================================
-- SARFRAZ Tyres Resole and Repair Shop - Stage 3 PostgreSQL Schema Extensions
-- =============================================================================

-- 1. Snapshot product cost price at time of sale for accurate COGS-based profit analytics
ALTER TABLE invoice_items
  ADD COLUMN IF NOT EXISTS unit_cost_at_sale NUMERIC(12,2) CHECK (unit_cost_at_sale IS NULL OR unit_cost_at_sale >= 0);

-- 2. General Audit Trail for Settings, Custom Dropdowns, Expenses, and Security changes
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  entity_type VARCHAR(50) NOT NULL,
  entity_id INTEGER,
  action VARCHAR(40) NOT NULL,
  summary TEXT NOT NULL,
  details JSONB,
  performed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, created_at DESC);
