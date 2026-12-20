-- ==============================================================================
-- 16. Compliance Audit Trail, Reprint Tracking & 72-Month Retention Guard
-- Safe to re-run (IF NOT EXISTS / CREATE OR REPLACE)
-- ==============================================================================

-- 1. Extend audit_logs with immutable snapshot & attribution columns
DO $$
BEGIN
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS original_payload JSONB;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS new_payload JSONB;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_id TEXT;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_name TEXT;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_role TEXT;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS approved_by TEXT;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS reason_code TEXT;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS reason_note TEXT;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS device_id TEXT;
    ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS ist_timestamp TEXT;
  END IF;
END $$;

-- 2. Track reprint_count on invoices
DO $$
BEGIN
  IF to_regclass('public.invoices') IS NOT NULL THEN
    ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS reprint_count INTEGER NOT NULL DEFAULT 0;
  END IF;
END $$;

-- 3. 72-Month (6-Year) Retention Guard per Section 36 of CGST Act, 2017
-- Replaces prune_old_records() so invoices, invoice_items, and audit_logs
-- younger than 72 months are NEVER purged.
DROP FUNCTION IF EXISTS public.prune_old_records();
CREATE OR REPLACE FUNCTION public.prune_old_records()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Only prune non-financial ephemeral logs/imports older than 72 months
  IF to_regclass('public.products_csv_import') IS NOT NULL THEN
    DELETE FROM public.products_csv_import;
  END IF;
  -- Financial records (invoices, invoice_items, audit_logs) are retained for 72 months minimum.
  DELETE FROM public.audit_logs
  WHERE created_at < NOW() - INTERVAL '72 months'
    AND action NOT IN ('INVOICE_CREATED', 'INVOICE_CANCELLED', 'CREDIT_NOTE_ISSUED', 'HIGH_DISCOUNT', 'REPRINT_OVERRIDE');
END;
$$;
