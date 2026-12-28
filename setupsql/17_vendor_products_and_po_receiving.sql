-- ============================================================
-- 17. Vendor Product Catalog, Purchase Orders & Vendor Payments
-- Safe to re-run (IF NOT EXISTS)
-- ============================================================

-- 1. Separate Product Catalog per Vendor (Supplier)
CREATE TABLE IF NOT EXISTS public.vendor_products (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  sku TEXT DEFAULT '',
  barcode TEXT DEFAULT '',
  hsn_code TEXT DEFAULT '',
  last_purchase_rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
  last_mrp NUMERIC(12, 2) NOT NULL DEFAULT 0,
  last_gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  last_discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  total_qty_supplied NUMERIC(12, 3) NOT NULL DEFAULT 0,
  last_supplied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (supplier_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_vendor_products_supplier ON public.vendor_products (supplier_id);
CREATE INDEX IF NOT EXISTS idx_vendor_products_product ON public.vendor_products (product_id);

-- 2. Saved Purchase Orders & Editable Receiving (GRN)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT NOT NULL,
  supplier_id TEXT,
  supplier_name TEXT NOT NULL,
  supplier_mobile TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ordered', -- 'ordered' | 'partial' | 'received' | 'cancelled'
  is_tax_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_gst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cash_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
  online_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
  balance_due NUMERIC(12, 2) NOT NULL DEFAULT 0,
  received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON public.purchase_orders (supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON public.purchase_orders (status, created_at DESC);

-- 3. Vendor Payment Ledger (Cash / Online / Balance Settlements)
CREATE TABLE IF NOT EXISTS public.vendor_payments (
  id TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL,
  po_id TEXT,
  cash_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  online_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_date TEXT NOT NULL, -- YYYY-MM-DD
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendor_payments_supplier ON public.vendor_payments (supplier_id, created_at DESC);

-- 4. Optional Tax-Saving flag on purchase_invoices
ALTER TABLE public.purchase_invoices ADD COLUMN IF NOT EXISTS is_tax_hidden BOOLEAN NOT NULL DEFAULT FALSE;

-- 5. Row Level Security
ALTER TABLE public.vendor_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_payments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vendor_products' AND policyname = 'Authenticated full access vendor_products'
  ) THEN
    CREATE POLICY "Authenticated full access vendor_products" ON public.vendor_products
      FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'purchase_orders' AND policyname = 'Authenticated full access purchase_orders'
  ) THEN
    CREATE POLICY "Authenticated full access purchase_orders" ON public.purchase_orders
      FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vendor_payments' AND policyname = 'Authenticated full access vendor_payments'
  ) THEN
    CREATE POLICY "Authenticated full access vendor_payments" ON public.vendor_payments
      FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;
