-- ==============================================================================
-- SPLIT PAYMENT (CASH + ONLINE / UPI) MIGRATION
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS cash_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS upi_amount NUMERIC(12,2) DEFAULT 0;
