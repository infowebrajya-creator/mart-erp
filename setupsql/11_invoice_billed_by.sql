-- ==============================================================================
-- TRACK BILLED-BY USER ON INVOICES (BILL HISTORY)
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS created_by_role TEXT;

CREATE INDEX IF NOT EXISTS idx_invoices_created_by
  ON public.invoices (created_by, created_at DESC);
