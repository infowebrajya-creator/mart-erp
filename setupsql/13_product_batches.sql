-- ==============================================================================
-- PRODUCT BATCHES & MULTI-MRP INVENTORY MODULE
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.product_batches (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  batch_no TEXT NOT NULL DEFAULT 'DEFAULT',
  mrp NUMERIC(12, 2) NOT NULL DEFAULT 0,
  purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sale_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  wholesale_price NUMERIC(12, 2),
  stock_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  expiry_date TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_batches_product_id
  ON public.product_batches (product_id);

CREATE INDEX IF NOT EXISTS idx_product_batches_product_mrp
  ON public.product_batches (product_id, mrp);

-- Optional batch tracking columns on invoice_items and stock_movements
ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS batch_id TEXT,
  ADD COLUMN IF NOT EXISTS batch_no TEXT;

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS batch_id TEXT,
  ADD COLUMN IF NOT EXISTS batch_no TEXT;

-- Enable RLS with permissive app policy (matches existing ERP tables)
ALTER TABLE public.product_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all access to product_batches" ON public.product_batches;
CREATE POLICY "Allow all access to product_batches"
  ON public.product_batches
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON public.product_batches TO anon, authenticated, service_role;
