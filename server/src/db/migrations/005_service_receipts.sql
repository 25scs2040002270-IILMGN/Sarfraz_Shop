-- =============================================================================
-- SARFRAZ Tyres Resole and Repair Shop - Service Receipt to Final Bill Lifecycle
-- =============================================================================

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS record_type VARCHAR(20) NOT NULL DEFAULT 'bill',
  ADD COLUMN IF NOT EXISTS receipt_issued_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS billed_at TIMESTAMPTZ;

ALTER TABLE invoices
  DROP CONSTRAINT IF EXISTS invoices_record_type_check;

ALTER TABLE invoices
  ADD CONSTRAINT invoices_record_type_check
  CHECK (record_type IN ('receipt', 'bill'));

CREATE INDEX IF NOT EXISTS idx_invoices_record_type_delivery
  ON invoices (record_type, delivery_date);

-- Backfill billed_at for existing finalized bills
UPDATE invoices SET billed_at = created_at WHERE record_type = 'bill' AND billed_at IS NULL;

-- Expand invoice_audit_logs action values to track receipt issuance & bill conversion
ALTER TABLE invoice_audit_logs
  DROP CONSTRAINT IF EXISTS invoice_audit_logs_action_check;

ALTER TABLE invoice_audit_logs
  ADD CONSTRAINT invoice_audit_logs_action_check
  CHECK (action IN ('created', 'updated', 'payment_recorded', 'receipt_issued', 'converted_to_bill'));
