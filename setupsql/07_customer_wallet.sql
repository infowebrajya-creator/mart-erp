-- ==============================================================================
-- KHATA CUSTOMER WALLET BALANCE MIGRATION
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS wallet_balance NUMERIC(12,2) DEFAULT 0;
