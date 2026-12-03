-- ==============================================================================
-- PHASE 2: DELTA SYNC INDEXES FOR ULTRA-FAST INCREMENTAL QUERIES
-- Target Project: WebRajya POS
-- Execution: Paste and run in Supabase SQL Editor
-- ==============================================================================

-- 1. Products incremental delta sync index
CREATE INDEX IF NOT EXISTS idx_products_updated_at
  ON public.products (updated_at DESC);

-- 2. Customers incremental delta sync index
CREATE INDEX IF NOT EXISTS idx_customers_updated_at
  ON public.customers (updated_at DESC);

-- 3. Invoices incremental delta sync & recent history index
CREATE INDEX IF NOT EXISTS idx_invoices_created_at
  ON public.invoices (created_at DESC);

-- 4. Stock movements lookup index by created_at
CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at
  ON public.stock_movements (created_at DESC);

SELECT 'Phase 2 Delta Sync Indexes Created Successfully!' AS status;
