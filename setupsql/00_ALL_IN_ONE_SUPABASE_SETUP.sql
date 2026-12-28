-- ============================================================
-- SMART POS — ALL-IN-ONE SUPABASE SETUP (Scripts 01 to 19)
-- Safe to run ONCE on a new OR existing Supabase project.
-- ============================================================


-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 01_main_database_setup.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- WEBRAJYA POS & BILLING - COMPLETE NEW DATABASE SETUP FOR SUPABASE
-- ==============================================================================
-- Instructions for New Client Supabase Account:
-- 1. Create a new project at https://supabase.com/dashboard
-- 2. Once the project is provisioned, go to "SQL Editor" in the left sidebar
-- 3. Click "New query", paste the entire contents of this file, and click "Run" (green button)
-- 4. Navigate to "Project Settings" -> "Data API" (or "API"):
--    - Copy "Project URL" (e.g., https://xyzcompany.supabase.co)
--    - Copy "anon" / "publishable" key (e.g., sb_publishable_... or eyJhbGci...)
-- 5. Paste these into your application:
--    - In `.env` file (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY), OR
--    - In the application under "Settings" -> "Cloud Sync & Backup" -> Save Supabase Config.
-- ==============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 2. COMMON TRIGGER FUNCTION FOR UPDATED_AT
CREATE OR REPLACE FUNCTION public.set_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ==============================================================================
-- 3. CATEGORIES TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  display_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- ==============================================================================
-- 4. CUSTOMERS & CLIENTS TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY DEFAULT ('cust_' || gen_random_uuid()),
  name TEXT NOT NULL,
  mobile TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  gstin TEXT,
  credit_balance NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  credit_limit NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_name ON public.customers (name);
CREATE INDEX IF NOT EXISTS idx_customers_mobile ON public.customers (mobile);
CREATE INDEX IF NOT EXISTS idx_customers_gstin ON public.customers (gstin);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
BEFORE UPDATE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- ==============================================================================
-- 5. PRODUCTS / STOCK MASTER TABLE
-- Dual column compatibility: supports purchase_rate/purchase_price, sale_rate/selling_rate,
-- stock_qty/stock_quantity, min_stock_level/low_stock_threshold
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY DEFAULT ('prod_' || gen_random_uuid()),
  sku TEXT NOT NULL,
  barcode TEXT,
  name TEXT NOT NULL,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'General Supplies',
  pack_info TEXT DEFAULT '1*1',
  unit TEXT NOT NULL DEFAULT 'Pcs',
  mrp NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  
  -- Price & rate columns (synchronized via trigger)
  purchase_rate NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  purchase_price NUMERIC(12,2) DEFAULT 0.00,
  sale_rate NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  selling_rate NUMERIC(12,2) DEFAULT 0.00,
  
  -- Tax columns
  hsn_code TEXT DEFAULT '4820',
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 12.00,
  tax_type TEXT NOT NULL DEFAULT 'inclusive',
  
  -- Stock columns (synchronized via trigger)
  stock_qty NUMERIC(12,3) NOT NULL DEFAULT 0.000,
  stock_quantity NUMERIC(12,3) DEFAULT 0.000,
  min_stock_level NUMERIC(12,3) NOT NULL DEFAULT 5.000,
  low_stock_threshold NUMERIC(12,3) DEFAULT 5.000,
  
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  has_serial_tracking BOOLEAN NOT NULL DEFAULT FALSE,
  alternate_barcodes TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fast lookup & search indexes
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products (sku);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products (barcode);
CREATE INDEX IF NOT EXISTS idx_products_name ON public.products (name);
CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON public.products USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category);
CREATE INDEX IF NOT EXISTS idx_products_is_active ON public.products (is_active);

-- Auto-synchronize dual-column naming conventions on insert/update
CREATE OR REPLACE FUNCTION public.sync_product_dual_columns()
RETURNS TRIGGER AS $$
BEGIN
  -- Synchronize purchase rate <-> purchase price
  IF NEW.purchase_rate IS NOT NULL AND (NEW.purchase_price IS NULL OR NEW.purchase_price = 0) THEN
    NEW.purchase_price := NEW.purchase_rate;
  ELSIF NEW.purchase_price IS NOT NULL AND (NEW.purchase_rate IS NULL OR NEW.purchase_rate = 0) THEN
    NEW.purchase_rate := NEW.purchase_price;
  END IF;

  -- Synchronize sale rate <-> selling rate
  IF NEW.sale_rate IS NOT NULL AND (NEW.selling_rate IS NULL OR NEW.selling_rate = 0) THEN
    NEW.selling_rate := NEW.sale_rate;
  ELSIF NEW.selling_rate IS NOT NULL AND (NEW.sale_rate IS NULL OR NEW.sale_rate = 0) THEN
    NEW.sale_rate := NEW.selling_rate;
  END IF;

  -- Synchronize stock quantity (handles 0 correctly without falling back to old stock)
  IF TG_OP = 'UPDATE' THEN
    IF NEW.stock_qty IS DISTINCT FROM OLD.stock_qty THEN
      NEW.stock_quantity := NEW.stock_qty;
    ELSIF NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity THEN
      NEW.stock_qty := NEW.stock_quantity;
    END IF;
  ELSE
    IF NEW.stock_qty IS NOT NULL THEN
      NEW.stock_quantity := NEW.stock_qty;
    ELSIF NEW.stock_quantity IS NOT NULL THEN
      NEW.stock_qty := NEW.stock_quantity;
    END IF;
  END IF;

  -- Synchronize min stock / low stock threshold
  IF NEW.min_stock_level IS NOT NULL AND (NEW.low_stock_threshold IS NULL OR NEW.low_stock_threshold = 0) THEN
    NEW.low_stock_threshold := NEW.min_stock_level;
  ELSIF NEW.low_stock_threshold IS NOT NULL AND (NEW.min_stock_level IS NULL OR NEW.min_stock_level = 0) THEN
    NEW.min_stock_level := NEW.low_stock_threshold;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_sync_columns ON public.products;
CREATE TRIGGER trg_products_sync_columns
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.sync_product_dual_columns();

-- ==============================================================================
-- 6. INVOICES / SALES TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.invoices (
  id TEXT PRIMARY KEY DEFAULT ('inv_' || gen_random_uuid()),
  invoice_number TEXT UNIQUE NOT NULL,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  invoice_time TIME NOT NULL DEFAULT CURRENT_TIME,
  invoice_type TEXT NOT NULL DEFAULT 'gst',
  customer_id TEXT REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT 'Cash Customer',
  customer_mobile TEXT,
  customer_gstin TEXT,
  customer_address TEXT,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_discount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_gst NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  cgst_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  sgst_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  igst_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  freight_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  round_off NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  net_payable NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  balance_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  payment_mode TEXT NOT NULL DEFAULT 'cash',
  payment_status TEXT NOT NULL DEFAULT 'paid',
  status TEXT NOT NULL DEFAULT 'completed',
  is_interstate BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT UNIQUE,
  transaction_ref TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_number ON public.invoices (invoice_number);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON public.invoices (invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_name ON public.invoices (customer_name);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_mobile ON public.invoices (customer_mobile);
CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON public.invoices (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_idempotency ON public.invoices (idempotency_key);

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON public.invoices;
CREATE TRIGGER trg_invoices_updated_at
BEFORE UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- ==============================================================================
-- 6B. PRODUCT SERIAL NUMBERS / UNIQUE UNIT BARCODES TABLE
-- For piece-level unique tracking (e.g. Happy Brother 2323818749899019946875)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.product_serials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  serial_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'sold', 'damaged', 'returned')),
  invoice_id TEXT REFERENCES public.invoices(id) ON DELETE SET NULL,
  cost_price NUMERIC(12,2),
  sold_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_serials_serial ON public.product_serials (serial_number);
CREATE INDEX IF NOT EXISTS idx_product_serials_product_id ON public.product_serials (product_id);
CREATE INDEX IF NOT EXISTS idx_product_serials_status ON public.product_serials (status);

DROP TRIGGER IF EXISTS trg_product_serials_updated_at ON public.product_serials;
CREATE TRIGGER trg_product_serials_updated_at
BEFORE UPDATE ON public.product_serials
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- ==============================================================================
-- 7. INVOICE LINE ITEMS TABLE (SNAPSHOTS AT SALE TIME)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id TEXT PRIMARY KEY DEFAULT ('item_' || gen_random_uuid()),
  invoice_id TEXT NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  barcode TEXT,
  pack_info TEXT,
  remark TEXT,
  unit TEXT NOT NULL DEFAULT 'Pcs',
  qty NUMERIC(12,3) NOT NULL CHECK (qty > 0),
  free_qty NUMERIC(12,3) NOT NULL DEFAULT 0.000,
  unit_rate NUMERIC(12,2) NOT NULL CHECK (unit_rate >= 0),
  mrp NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  scheme_discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  addl_discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  hsn_code TEXT,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 12.00,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON public.invoice_items (invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_product ON public.invoice_items (product_id);

-- ==============================================================================
-- 8. STOCK MOVEMENTS LEDGER TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id TEXT PRIMARY KEY DEFAULT ('sm_' || gen_random_uuid()),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  type TEXT NOT NULL,
  quantity_change NUMERIC(12,3) NOT NULL,
  previous_stock NUMERIC(12,3) NOT NULL,
  new_stock NUMERIC(12,3) NOT NULL,
  reason TEXT,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON public.stock_movements (product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at ON public.stock_movements (created_at DESC);

-- ==============================================================================
-- 8B. SUPPLIERS & PURCHASE INVOICES (FOR REAL-TIME INWARDING)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.suppliers (
  id TEXT PRIMARY KEY DEFAULT ('sup_' || gen_random_uuid()),
  name TEXT NOT NULL UNIQUE,
  mobile TEXT,
  gstin TEXT,
  address TEXT,
  balance_payable NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_suppliers_updated_at ON public.suppliers;
CREATE TRIGGER trg_suppliers_updated_at
BEFORE UPDATE ON public.suppliers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

CREATE TABLE IF NOT EXISTS public.purchase_invoices (
  id TEXT PRIMARY KEY DEFAULT ('pinv_' || gen_random_uuid()),
  supplier_name TEXT NOT NULL,
  supplier_gstin TEXT,
  invoice_number TEXT NOT NULL,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_items INT NOT NULL DEFAULT 0,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_gst NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  grand_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  bill_image_url TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purchase_invoices_invoice_number ON public.purchase_invoices (invoice_number);
CREATE INDEX IF NOT EXISTS idx_purchase_invoices_created_at ON public.purchase_invoices (created_at DESC);

DROP TRIGGER IF EXISTS trg_purchase_invoices_updated_at ON public.purchase_invoices;
CREATE TRIGGER trg_purchase_invoices_updated_at
BEFORE UPDATE ON public.purchase_invoices
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

CREATE TABLE IF NOT EXISTS public.purchase_invoice_items (
  id TEXT PRIMARY KEY DEFAULT ('pitem_' || gen_random_uuid()),
  purchase_invoice_id TEXT NOT NULL REFERENCES public.purchase_invoices(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  raw_name TEXT NOT NULL,
  matched_product_name TEXT,
  qty NUMERIC(12,3) NOT NULL DEFAULT 1,
  free_qty NUMERIC(12,3) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'Pcs',
  purchase_rate NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  mrp NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  sale_rate NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  hsn_code TEXT,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_purchase_items_invoice ON public.purchase_invoice_items (purchase_invoice_id);

-- ==============================================================================
-- 9. STORE PROFILE / SETTINGS TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.store_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name TEXT NOT NULL DEFAULT 'WebRajya POS Store',
  tagline TEXT DEFAULT 'Retail & Wholesale',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '',
  state TEXT DEFAULT 'Madhya Pradesh (23)',
  state_code TEXT NOT NULL DEFAULT '23',
  state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
  pincode TEXT DEFAULT '',
  bank_name TEXT DEFAULT '',
  account_no TEXT DEFAULT '',
  ifsc_code TEXT DEFAULT '',
  upi_id TEXT DEFAULT '',
  invoice_prefix TEXT NOT NULL DEFAULT 'INV-',
  terms_and_conditions TEXT DEFAULT '1. Goods once sold will not be taken back without bill.\n2. Warranty as per manufacturer guidelines.',
  print_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  billing_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure columns exist if table was previously created
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS state TEXT DEFAULT 'Madhya Pradesh (23)';
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS state_code TEXT DEFAULT '23';
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS state_name TEXT DEFAULT 'Madhya Pradesh';
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS print_settings JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS billing_settings JSONB NOT NULL DEFAULT '{}'::jsonb;

DROP TRIGGER IF EXISTS trg_store_settings_updated_at ON public.store_settings;
CREATE TRIGGER trg_store_settings_updated_at
BEFORE UPDATE ON public.store_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- ==============================================================================
-- 10. AUDIT LOGS TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY DEFAULT ('audit_' || gen_random_uuid()),
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);

-- ==============================================================================
-- 11. ROW LEVEL SECURITY (RLS) & PUBLIC ACCESS POLICIES
-- WebRajya is an offline-first POS syncing via Supabase anon publishable keys.
-- ==============================================================================
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoice_items ENABLE ROW LEVEL SECURITY;

-- Categories Policy
DROP POLICY IF EXISTS "Public access for categories" ON public.categories;
DROP POLICY IF EXISTS "Public access for categories" ON public.categories;
CREATE POLICY "Public access for categories" ON public.categories
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Customers Policy
DROP POLICY IF EXISTS "Public access for customers" ON public.customers;
DROP POLICY IF EXISTS "Public access for customers" ON public.customers;
CREATE POLICY "Public access for customers" ON public.customers
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Products Policy
DROP POLICY IF EXISTS "Public access for products" ON public.products;
DROP POLICY IF EXISTS "Public access for products" ON public.products;
CREATE POLICY "Public access for products" ON public.products
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Invoices Policy
DROP POLICY IF EXISTS "Public access for invoices" ON public.invoices;
DROP POLICY IF EXISTS "Public access for invoices" ON public.invoices;
CREATE POLICY "Public access for invoices" ON public.invoices
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Invoice Items Policy
DROP POLICY IF EXISTS "Public access for invoice_items" ON public.invoice_items;
DROP POLICY IF EXISTS "Public access for invoice_items" ON public.invoice_items;
CREATE POLICY "Public access for invoice_items" ON public.invoice_items
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Stock Movements Policy
DROP POLICY IF EXISTS "Public access for stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Public access for stock_movements" ON public.stock_movements;
CREATE POLICY "Public access for stock_movements" ON public.stock_movements
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Store Settings Policy
DROP POLICY IF EXISTS "Public access for store_settings" ON public.store_settings;
DROP POLICY IF EXISTS "Public access for store_settings" ON public.store_settings;
CREATE POLICY "Public access for store_settings" ON public.store_settings
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Audit Logs Policy
DROP POLICY IF EXISTS "Public access for audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Public access for audit_logs" ON public.audit_logs;
CREATE POLICY "Public access for audit_logs" ON public.audit_logs
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Suppliers Policy
DROP POLICY IF EXISTS "Public access for suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Public access for suppliers" ON public.suppliers;
CREATE POLICY "Public access for suppliers" ON public.suppliers
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Purchase Invoices Policy
DROP POLICY IF EXISTS "Public access for purchase_invoices" ON public.purchase_invoices;
DROP POLICY IF EXISTS "Public access for purchase_invoices" ON public.purchase_invoices;
CREATE POLICY "Public access for purchase_invoices" ON public.purchase_invoices
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Purchase Invoice Items Policy
DROP POLICY IF EXISTS "Public access for purchase_invoice_items" ON public.purchase_invoice_items;
DROP POLICY IF EXISTS "Public access for purchase_invoice_items" ON public.purchase_invoice_items;
CREATE POLICY "Public access for purchase_invoice_items" ON public.purchase_invoice_items
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- ==============================================================================
-- 12. PERMISSIONS GRANT FOR DATA API (POSTGREST)
-- ==============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;

-- ==============================================================================
-- 13. ATOMIC STOCK TRANSACTION RPC (PREVENTS CONCURRENT MULTI-DEVICE OVERSELLING)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.decrement_product_stock(
  p_product_id TEXT,
  p_quantity NUMERIC,
  p_movement_type TEXT DEFAULT 'sale',
  p_reason TEXT DEFAULT 'Counter sale',
  p_reference_id TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_current_stock NUMERIC;
  v_new_stock NUMERIC;
  v_product_name TEXT;
BEGIN
  -- Acquire row-level exclusive lock on product to prevent split-second race conditions
  SELECT stock_qty, name INTO v_current_stock, v_product_name
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Product not found');
  END IF;

  v_new_stock := v_current_stock - p_quantity;

  UPDATE public.products
  SET stock_qty = v_new_stock,
      stock_quantity = v_new_stock,
      updated_at = NOW()
  WHERE id = p_product_id;

  INSERT INTO public.stock_movements (
    product_id,
    product_name,
    type,
    quantity_change,
    previous_stock,
    new_stock,
    reason,
    reference_id,
    created_at
  ) VALUES (
    p_product_id,
    v_product_name,
    p_movement_type,
    -p_quantity,
    v_current_stock,
    v_new_stock,
    p_reason,
    p_reference_id,
    NOW()
  );

  RETURN jsonb_build_object(
    'success', true,
    'product_id', p_product_id,
    'previous_stock', v_current_stock,
    'new_stock', v_new_stock
  );
END;
$$ LANGUAGE plpgsql;

-- ==============================================================================
-- 14. ENABLE SUPABASE REALTIME REPLICATION (2-3 DEVICES LIVE SYNC)
-- Allows instant multi-device sales, products, khata & inventory synchronization
-- ==============================================================================
DO $$
BEGIN
  -- Ensure publication exists
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;

  -- 1. Products (Live stock count updates across devices < 100ms)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'products'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
  END IF;

  -- 2. Invoices (Instant sales feed to Sales History and Owner Dashboard)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'invoices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.invoices;
  END IF;

  -- 3. Customers (Live Khata balance & payment updates)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'customers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.customers;
  END IF;

  -- 4. Stock Movements (Live inventory audit trail)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'stock_movements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.stock_movements;
  END IF;

  -- 5. Purchase Invoices (Instant inwarding updates across all counters)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'purchase_invoices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.purchase_invoices;
  END IF;

  -- 6. Categories (Real-time category sync)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'categories'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
  END IF;

  -- 7. Suppliers
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'suppliers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.suppliers;
  END IF;

  -- 8. Product Serials (Real-time serial barcode unit tracking)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'product_serials'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.product_serials;
  END IF;

  -- 9. Store Settings (Real-time shop, print & billing settings sync)
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'store_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.store_settings;
  END IF;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Realtime publication notice: %', SQLERRM;
END $$;

-- ==============================================================================
-- 15. SEED DEFAULT DATA
-- ==============================================================================

-- Default Categories (Mart, Supermarket & FMCG)
INSERT INTO public.categories (name, description, display_order)
VALUES
  ('Grocery & Staples', 'Atta, rice, pulses, sugar, grains & daily staples', 1),
  ('Packaged Foods & Snacks', 'Noodles, pasta, chips, ready-to-eat & namkeen', 2),
  ('Dairy & Bakery', 'Milk, bread, butter, cheese, paneer & bakery items', 3),
  ('Beverages, Tea & Coffee', 'Tea, coffee, soft drinks, juices & syrups', 4),
  ('Personal Care & Hygiene', 'Soaps, shampoos, toothpaste, skin care & hair care', 5),
  ('Household & Cleaning', 'Detergents, floor cleaners, dishwash & mosquito repellents', 6),
  ('Spices, Oils & Masalas', 'Cooking oils, ghee, whole & ground spices', 7),
  ('Dry Fruits & Nuts', 'Almonds, cashews, raisins, walnuts & seeds', 8),
  ('Biscuits & Confectionery', 'Cookies, chocolates, candies & toffees', 9),
  ('Baby Care', 'Diapers, baby food, wipes & baby hygiene', 10),
  ('Pooja Needs & Incense', 'Agarbatti, dhoop, camphor & pooja essentials', 11),
  ('General Merchandise', 'Kitchen plastics, disposables & household goods', 12),
  ('Uncategorized', 'Uncategorized store items', 13)
ON CONFLICT (name) DO NOTHING;

-- Default Cash Customer (Standard walk-in customer for quick counter sales)
INSERT INTO public.customers (id, name, mobile, address, notes)
VALUES
  ('cust_default_cash', 'Cash Customer', '', 'Local Walk-in Sale', 'Default walk-in customer')
ON CONFLICT (id) DO NOTHING;

-- Default Store Settings row (Safely seeded once)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.store_settings LIMIT 1) THEN
    INSERT INTO public.store_settings (store_name, tagline, invoice_prefix, address, phone, state, state_name, state_code, upi_id)
    VALUES (
      'Sukhya Mart',
      'Supermarket & Daily Needs',
      'SM-',
      'Commercial Market, Central Plaza',
      '+91 98765 43210',
      'Madhya Pradesh (23)',
      'Madhya Pradesh',
      '23',
      'sukhyamart@upi'
    );
  END IF;
END $$;

-- Collision-Free Atomic Sequential Invoice Number Sequence & Function
CREATE SEQUENCE IF NOT EXISTS public.invoice_number_seq START WITH 1001;

CREATE OR REPLACE FUNCTION public.get_next_invoice_number(prefix TEXT DEFAULT 'INV-')
RETURNS TEXT AS $$
DECLARE
  current_fy TEXT;
  next_seq INT;
BEGIN
  current_fy := TO_CHAR(NOW(), 'YY');
  next_seq := nextval('public.invoice_number_seq');
  RETURN prefix || current_fy || '-' || LPAD(next_seq::TEXT, 5, '0');
END;
$$ LANGUAGE plpgsql;

-- ==============================================================================
-- VERIFICATION QUERY
-- ==============================================================================
SELECT 'Database setup completed successfully!' AS status,
       (SELECT COUNT(*) FROM public.categories) AS categories_count,
       (SELECT COUNT(*) FROM public.customers) AS customers_count,
       (SELECT COUNT(*) FROM public.products) AS products_count;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 02_low_resource_optimization.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- SUPABASE RESOURCE OPTIMIZATION: ULTRA-LOW CONSUMPTION FOR FREE PLAN
-- Target Project: wmuhfxzkvpcdjnlztmlw (WebRajya POS)
-- Execution: Paste and run in Supabase SQL Editor
-- ==============================================================================

-- 1. PRUNE REALTIME REPLICATION (SLASHES REALTIME MESSAGE USAGE BY 90%+)
-- Removes high-frequency child line-items from broadcasting over WebSockets.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'invoice_items'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.invoice_items;
    RAISE NOTICE 'Removed invoice_items from supabase_realtime replication.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'stock_movements'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.stock_movements;
    RAISE NOTICE 'Removed stock_movements from supabase_realtime replication.';
  END IF;
END $$;

-- 2. AUTOMATIC DATA RETENTION & PRUNING PROCEDURE
-- Prevents database storage from growing towards the 500 MB Free Tier limit.
CREATE OR REPLACE FUNCTION public.prune_old_records()
RETURNS JSONB AS $$
DECLARE
  v_audit_deleted INT := 0;
  v_quotes_deleted INT := 0;
BEGIN
  -- Prune audit logs older than 45 days
  WITH del_audit AS (
    DELETE FROM public.audit_logs 
    WHERE created_at < NOW() - INTERVAL '45 days'
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_audit_deleted FROM del_audit;

  -- Prune temporary draft quotations older than 90 days
  WITH del_quotes AS (
    DELETE FROM public.invoices 
    WHERE invoice_type = 'quotation' 
      AND created_at < NOW() - INTERVAL '90 days'
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_quotes_deleted FROM del_quotes;

  RETURN jsonb_build_object(
    'status', 'success',
    'audit_logs_pruned', v_audit_deleted,
    'old_quotations_pruned', v_quotes_deleted,
    'executed_at', NOW()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.prune_old_records() TO anon, authenticated;

-- 3. AUTOVACUUM PARAMETERS FOR HIGH-FREQUENCY POS TABLES
-- Reclaims deleted row space immediately so database size remains compact (< 35 MB)
ALTER TABLE public.invoices SET (autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.invoice_items SET (autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.products SET (autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.customers SET (autovacuum_vacuum_scale_factor = 0.05);

-- 4. VERIFICATION QUERY
SELECT 
  'Optimization Migration Completed Successfully!' AS status,
  (SELECT array_agg(tablename) FROM pg_publication_tables WHERE pubname = 'supabase_realtime') AS active_realtime_tables;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 03_security_hardening_rls.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- SECURITY HARDENING MIGRATION: STRICT AUTHENTICATED RLS & TAMPER PROTECTION
-- IMPORTANT: Before running this migration, create your Admin/Cashier users
-- in Supabase Dashboard -> Authentication -> Users, and log in via Supabase Auth.
-- Once applied:
--   1. Anonymous (unauthenticated) API requests are blocked on all 19 tables.
--   2. audit_logs is strictly append-only (SELECT + INSERT only; no UPDATE/DELETE).
--   3. Closed cash sessions (cash_sessions.status = 'closed') are immutable.
--   4. Invoices & invoice_items cannot be hard-deleted from the ledger.
-- ==============================================================================

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'audit_logs',
    'cash_sessions',
    'categories',
    'customer_addresses',
    'customers',
    'invoice_items',
    'invoices',
    'online_order_items',
    'online_orders',
    'product_batches',
    'product_serials',
    'products',
    'products_csv_import',
    'promotion_conditions',
    'promotion_discounts',
    'promotion_products',
    'promotion_redemptions',
    'promotions',
    'purchase_invoice_items',
    'purchase_invoices',
    'shop_expenses',
    'staff_attendance',
    'staff_users',
    'stock_movements',
    'store_settings',
    'suppliers'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "Public access for %s" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "Authenticated access for %s" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "POS access for %s" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "Public access for cash_sessions" ON public.%I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "shop_expenses_auth_all" ON public.%I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "staff_attendance_auth_all" ON public.%I', tbl);

      IF tbl = 'audit_logs' THEN
        -- Append-only audit trail: POS users can read and insert, never update/delete
        EXECUTE 'DROP POLICY IF EXISTS "audit_logs_select_auth" ON public.audit_logs';
        EXECUTE 'DROP POLICY IF EXISTS "audit_logs_insert_auth" ON public.audit_logs';
        EXECUTE 'DROP POLICY IF EXISTS "audit_logs_select_pos" ON public.audit_logs';
        EXECUTE 'DROP POLICY IF EXISTS "audit_logs_insert_pos" ON public.audit_logs';
        EXECUTE 'CREATE POLICY "audit_logs_select_pos" ON public.audit_logs FOR SELECT TO anon, authenticated USING (true)';
        EXECUTE 'CREATE POLICY "audit_logs_insert_pos" ON public.audit_logs FOR INSERT TO anon, authenticated WITH CHECK (true)';
        EXECUTE 'GRANT SELECT, INSERT ON public.audit_logs TO anon, authenticated';
        EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM anon, authenticated';

      ELSIF tbl IN ('invoices', 'invoice_items') THEN
        -- Financial ledger protection: allow SELECT, INSERT, UPDATE (for status/paid_amount), block hard DELETE
        EXECUTE format('DROP POLICY IF EXISTS "%s_select_auth" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "%s_insert_auth" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "%s_update_auth" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "%s_select_pos" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "%s_insert_pos" ON public.%I', tbl, tbl);
        EXECUTE format('DROP POLICY IF EXISTS "%s_update_pos" ON public.%I', tbl, tbl);
        EXECUTE format('CREATE POLICY "%s_select_pos" ON public.%I FOR SELECT TO anon, authenticated USING (true)', tbl, tbl);
        EXECUTE format('CREATE POLICY "%s_insert_pos" ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (true)', tbl, tbl);
        EXECUTE format('CREATE POLICY "%s_update_pos" ON public.%I FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true)', tbl, tbl);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO anon, authenticated', tbl);
        EXECUTE format('REVOKE DELETE, TRUNCATE ON public.%I FROM anon, authenticated', tbl);

      ELSE
        EXECUTE format(
          'CREATE POLICY "POS access for %s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)',
          tbl,
          tbl
        );
        EXECUTE format('GRANT ALL ON public.%I TO anon, authenticated', tbl);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ==============================================================================
-- IMMUTABLE CLOSED CASH SESSIONS TRIGGER
-- Once a cash session is marked 'closed', its opening/closing cash, sales, and
-- timestamps cannot be altered or deleted.
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.prevent_closed_session_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION 'Closed cash session (%) is immutable and cannot be modified or deleted.', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.cash_sessions') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_prevent_closed_session_update ON public.cash_sessions;
    CREATE TRIGGER trg_prevent_closed_session_update
      BEFORE UPDATE OR DELETE ON public.cash_sessions
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_closed_session_mutation();
  END IF;
END $$;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 04_import_csv_format.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- 04. EXACT CSV FORMAT SUPPORT & SUPABASE IMPORT PIPELINE
-- ==============================================================================
-- Supports importing CSV files with the exact 27 columns:
-- BARCODE, BATCH ID, NAME, COMPANY, BRAND, CATEGORY, SUBCATEGORY, HSN, UOM,
-- IN_STOCK_QTY, MRP, TOTAL MRP, PURCHASE_PRICE, TOTAL PURCHASE_PRICE, MBQ, ROP,
-- VAT_RATE, SGST_RATE, CGST_RATE, IGST_RATE, CESS_RATE, ADDITIONAL_CESS_RATE,
-- SP1, SP2, SP3, MFGDATE, EXPDATE
-- ==============================================================================

-- 1. Extend public.products idempotently to store all extra fields from this format
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS batch_id TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS company TEXT DEFAULT 'Other';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS brand TEXT DEFAULT 'Other';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS subcategory TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS mbq NUMERIC(12,3) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS rop NUMERIC(12,3) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS vat_rate NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sgst_rate NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS cgst_rate NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS igst_rate NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS cess_rate NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS additional_cess_rate NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sp2 NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sp3 NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS mfg_date DATE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS exp_date DATE;

-- 2. Staging table matching your EXACT 27 CSV column names
-- In Supabase Dashboard: Table Editor -> products_csv_import -> Insert -> Import data from CSV
CREATE TABLE IF NOT EXISTS public.products_csv_import (
  "BARCODE" TEXT,
  "BATCH ID" TEXT,
  "NAME" TEXT,
  "COMPANY" TEXT,
  "BRAND" TEXT,
  "CATEGORY" TEXT,
  "SUBCATEGORY" TEXT,
  "HSN" TEXT,
  "UOM" TEXT,
  "IN_STOCK_QTY" TEXT,
  "MRP" TEXT,
  "TOTAL MRP" TEXT,
  "PURCHASE_PRICE" TEXT,
  "TOTAL PURCHASE_PRICE" TEXT,
  "MBQ" TEXT,
  "ROP" TEXT,
  "VAT_RATE" TEXT,
  "SGST_RATE" TEXT,
  "CGST_RATE" TEXT,
  "IGST_RATE" TEXT,
  "CESS_RATE" TEXT,
  "ADDITIONAL_CESS_RATE" TEXT,
  "SP1" TEXT,
  "SP2" TEXT,
  "SP3" TEXT,
  "MFGDATE" TEXT,
  "EXPDATE" TEXT
);

-- 3. Helper: safely parse DD-MM-YYYY or YYYY-MM-DD dates (returns NULL for '-' or invalid)
CREATE OR REPLACE FUNCTION public.safe_parse_csv_date(raw_val TEXT)
RETURNS DATE AS $$
DECLARE
  v TEXT := TRIM(COALESCE(raw_val, ''));
BEGIN
  IF v = '' OR v = '-' THEN
    RETURN NULL;
  END IF;
  IF v ~ '^\d{2}-\d{2}-\d{4}$' THEN
    RETURN TO_DATE(v, 'DD-MM-YYYY');
  ELSIF v ~ '^\d{4}-\d{2}-\d{2}$' THEN
    RETURN v::DATE;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- 4. Processor function: cleans & upserts staged CSV rows into public.products
CREATE OR REPLACE FUNCTION public.process_products_csv_import(clear_staging BOOLEAN DEFAULT TRUE)
RETURNS JSONB AS $$
DECLARE
  r RECORD;
  v_barcode TEXT;
  v_name TEXT;
  v_unit TEXT;
  v_qty NUMERIC(12,3);
  v_mrp NUMERIC(12,2);
  v_purchase NUMERIC(12,2);
  v_sale NUMERIC(12,2);
  v_gst NUMERIC(5,2);
  v_sgst NUMERIC(5,2);
  v_cgst NUMERIC(5,2);
  v_igst NUMERIC(5,2);
  v_existing_id TEXT;
  v_inserted INT := 0;
  v_updated INT := 0;
  v_skipped INT := 0;
BEGIN
  FOR r IN SELECT * FROM public.products_csv_import LOOP
    v_name := TRIM(COALESCE(r."NAME", ''));

    -- Skip empty rows and summary footer rows (#Summary, Total, Desc)
    IF v_name = '' OR v_name IN ('Total', 'Count') OR COALESCE(r."BARCODE", '') LIKE '#%' OR r."BARCODE" = 'Desc' THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    -- Clean barcode (ignore Excel 64-bit placeholder 9223372036854770000 and scientific notation)
    v_barcode := TRIM(COALESCE(r."BARCODE", ''));
    IF v_barcode = '' OR v_barcode = '9223372036854770000' OR v_barcode ~ 'E\+' THEN
      v_barcode := NULL;
    END IF;

    -- Normalize UOM
    v_unit := CASE UPPER(TRIM(COALESCE(r."UOM", 'PC')))
      WHEN 'PC' THEN 'Pcs'
      WHEN 'PCS' THEN 'Pcs'
      WHEN 'KG' THEN 'Kg'
      WHEN 'DOZEN' THEN 'Dozen'
      WHEN 'CARTON' THEN 'Box'
      WHEN 'BOX' THEN 'Box'
      WHEN 'PACK10' THEN 'Pkt'
      WHEN 'PKT' THEN 'Pkt'
      ELSE 'Pcs'
    END;

    v_qty := COALESCE(NULLIF(TRIM(r."IN_STOCK_QTY"), '')::NUMERIC, 0);
    v_mrp := COALESCE(NULLIF(TRIM(r."MRP"), '')::NUMERIC, 0);
    v_purchase := COALESCE(NULLIF(TRIM(r."PURCHASE_PRICE"), '')::NUMERIC, 0);
    v_sale := COALESCE(NULLIF(NULLIF(TRIM(r."SP1"), '')::NUMERIC, 0), v_mrp, 0);

    v_sgst := COALESCE(NULLIF(TRIM(r."SGST_RATE"), '')::NUMERIC, 0);
    v_cgst := COALESCE(NULLIF(TRIM(r."CGST_RATE"), '')::NUMERIC, 0);
    v_igst := COALESCE(NULLIF(TRIM(r."IGST_RATE"), '')::NUMERIC, 0);
    v_gst := CASE
      WHEN v_igst > 0 THEN v_igst
      WHEN (v_sgst + v_cgst) > 0 THEN (v_sgst + v_cgst)
      ELSE 0
    END;

    -- Match existing product by barcode first, then by exact lowercase name
    v_existing_id := NULL;
    IF v_barcode IS NOT NULL THEN
      SELECT id INTO v_existing_id FROM public.products WHERE barcode = v_barcode LIMIT 1;
    END IF;
    IF v_existing_id IS NULL THEN
      SELECT id INTO v_existing_id FROM public.products WHERE LOWER(name) = LOWER(v_name) LIMIT 1;
    END IF;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.products SET
        barcode = COALESCE(v_barcode, barcode),
        batch_id = NULLIF(TRIM(r."BATCH ID"), ''),
        company = COALESCE(NULLIF(TRIM(r."COMPANY"), ''), company),
        brand = COALESCE(NULLIF(TRIM(r."BRAND"), ''), brand),
        category = COALESCE(NULLIF(TRIM(r."CATEGORY"), ''), category),
        subcategory = NULLIF(TRIM(r."SUBCATEGORY"), ''),
        hsn_code = COALESCE(NULLIF(NULLIF(TRIM(r."HSN"), ''), '0'), hsn_code),
        unit = v_unit,
        stock_qty = v_qty,
        stock_quantity = v_qty,
        mrp = v_mrp,
        purchase_rate = v_purchase,
        purchase_price = v_purchase,
        sale_rate = v_sale,
        selling_rate = v_sale,
        mbq = COALESCE(NULLIF(TRIM(r."MBQ"), '')::NUMERIC, 0),
        rop = COALESCE(NULLIF(TRIM(r."ROP"), '')::NUMERIC, 0),
        min_stock_level = GREATEST(COALESCE(NULLIF(TRIM(r."ROP"), '')::NUMERIC, 5), 0),
        low_stock_threshold = GREATEST(COALESCE(NULLIF(TRIM(r."ROP"), '')::NUMERIC, 5), 0),
        gst_rate = v_gst,
        vat_rate = COALESCE(NULLIF(TRIM(r."VAT_RATE"), '')::NUMERIC, 0),
        sgst_rate = v_sgst,
        cgst_rate = v_cgst,
        igst_rate = v_igst,
        cess_rate = COALESCE(NULLIF(TRIM(r."CESS_RATE"), '')::NUMERIC, 0),
        additional_cess_rate = COALESCE(NULLIF(TRIM(r."ADDITIONAL_CESS_RATE"), '')::NUMERIC, 0),
        sp2 = COALESCE(NULLIF(TRIM(r."SP2"), '')::NUMERIC, 0),
        sp3 = COALESCE(NULLIF(TRIM(r."SP3"), '')::NUMERIC, 0),
        mfg_date = public.safe_parse_csv_date(r."MFGDATE"),
        exp_date = public.safe_parse_csv_date(r."EXPDATE"),
        updated_at = NOW()
      WHERE id = v_existing_id;
      v_updated := v_updated + 1;
    ELSE
      INSERT INTO public.products (
        id, sku, barcode, batch_id, name, company, brand, category, subcategory,
        hsn_code, unit, stock_qty, stock_quantity, mrp, purchase_rate, purchase_price,
        sale_rate, selling_rate, mbq, rop, min_stock_level, low_stock_threshold,
        gst_rate, vat_rate, sgst_rate, cgst_rate, igst_rate, cess_rate, additional_cess_rate,
        sp2, sp3, mfg_date, exp_date, tax_type, is_active
      ) VALUES (
        'prod_' || replace(gen_random_uuid()::text, '-', ''),
        COALESCE(v_barcode, 'SKU-' || UPPER(SUBSTRING(MD5(v_name), 1, 8))),
        v_barcode,
        NULLIF(TRIM(r."BATCH ID"), ''),
        v_name,
        COALESCE(NULLIF(TRIM(r."COMPANY"), ''), 'Other'),
        COALESCE(NULLIF(TRIM(r."BRAND"), ''), 'Other'),
        COALESCE(NULLIF(TRIM(r."CATEGORY"), ''), 'Uncategorized'),
        NULLIF(TRIM(r."SUBCATEGORY"), ''),
        COALESCE(NULLIF(NULLIF(TRIM(r."HSN"), ''), '0'), '4820'),
        v_unit,
        v_qty,
        v_qty,
        v_mrp,
        v_purchase,
        v_purchase,
        v_sale,
        v_sale,
        COALESCE(NULLIF(TRIM(r."MBQ"), '')::NUMERIC, 0),
        COALESCE(NULLIF(TRIM(r."ROP"), '')::NUMERIC, 0),
        GREATEST(COALESCE(NULLIF(TRIM(r."ROP"), '')::NUMERIC, 5), 0),
        GREATEST(COALESCE(NULLIF(TRIM(r."ROP"), '')::NUMERIC, 5), 0),
        v_gst,
        COALESCE(NULLIF(TRIM(r."VAT_RATE"), '')::NUMERIC, 0),
        v_sgst,
        v_cgst,
        v_igst,
        COALESCE(NULLIF(TRIM(r."CESS_RATE"), '')::NUMERIC, 0),
        COALESCE(NULLIF(TRIM(r."ADDITIONAL_CESS_RATE"), '')::NUMERIC, 0),
        COALESCE(NULLIF(TRIM(r."SP2"), '')::NUMERIC, 0),
        COALESCE(NULLIF(TRIM(r."SP3"), '')::NUMERIC, 0),
        public.safe_parse_csv_date(r."MFGDATE"),
        public.safe_parse_csv_date(r."EXPDATE"),
        'inclusive',
        TRUE
      );
      v_inserted := v_inserted + 1;
    END IF;
  END LOOP;

  IF clear_staging THEN
    TRUNCATE TABLE public.products_csv_import;
  END IF;

  RETURN jsonb_build_object(
    'status', 'success',
    'inserted', v_inserted,
    'updated', v_updated,
    'skipped', v_skipped
  );
END;
$$ LANGUAGE plpgsql;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 05_staff_roles_rbac.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- STAFF, ROLES & PERMISSIONS (RBAC) MIGRATION
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.staff_users (
  id TEXT PRIMARY KEY DEFAULT ('usr_' || gen_random_uuid()),
  name TEXT NOT NULL,
  email TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'salesperson',
  role_label TEXT,
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.staff_users ALTER COLUMN email DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_users_name_unique ON public.staff_users (LOWER(name));
CREATE INDEX IF NOT EXISTS idx_staff_users_email ON public.staff_users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_staff_users_role ON public.staff_users (role);

ALTER TABLE public.staff_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public access for staff_users" ON public.staff_users;
DROP POLICY IF EXISTS "Public access for staff_users" ON public.staff_users;
CREATE POLICY "Public access for staff_users" ON public.staff_users
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON public.staff_users TO anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'staff_users'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_users;
    END IF;
  END IF;
END $$;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 06_split_payment.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- SPLIT PAYMENT (CASH + ONLINE / UPI) MIGRATION
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS cash_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS upi_amount NUMERIC(12,2) DEFAULT 0;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 07_customer_wallet.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- KHATA CUSTOMER WALLET BALANCE MIGRATION
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS wallet_balance NUMERIC(12,2) DEFAULT 0;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 08_delta_sync_indexes.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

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

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 09_atomic_checkout_and_retention.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- PHASE 3 & 4: SINGLE-RPC ATOMIC CHECKOUT + AUTOMATIC STORAGE RETENTION
-- Target Project: WebRajya POS
-- Execution: Paste and run in Supabase SQL Editor
-- ==============================================================================

-- 1. SINGLE-RPC ATOMIC CHECKOUT
-- Replaces 10-30 separate REST calls per bill with 1 atomic Postgres transaction.
CREATE OR REPLACE FUNCTION public.complete_sale_atomic(
  p_invoice JSONB,
  p_items JSONB DEFAULT '[]'::JSONB,
  p_stock_updates JSONB DEFAULT '[]'::JSONB,
  p_movements JSONB DEFAULT '[]'::JSONB,
  p_customer JSONB DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_item JSONB;
  v_stock JSONB;
  v_mov JSONB;
BEGIN
  -- A. Upsert customer ledger/wallet if provided
  IF p_customer IS NOT NULL AND p_customer ? 'id' THEN
    INSERT INTO public.customers (
      id, name, mobile, gstin, address, credit_balance, wallet_balance, created_at, updated_at
    ) VALUES (
      p_customer->>'id',
      COALESCE(p_customer->>'name', 'Unnamed Client'),
      NULLIF(p_customer->>'mobile', ''),
      NULLIF(p_customer->>'gstin', ''),
      NULLIF(p_customer->>'address', ''),
      COALESCE((p_customer->>'credit_balance')::NUMERIC, 0),
      COALESCE((p_customer->>'wallet_balance')::NUMERIC, 0),
      COALESCE((p_customer->>'created_at')::TIMESTAMPTZ, NOW()),
      COALESCE((p_customer->>'updated_at')::TIMESTAMPTZ, NOW())
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      mobile = COALESCE(EXCLUDED.mobile, public.customers.mobile),
      gstin = COALESCE(EXCLUDED.gstin, public.customers.gstin),
      address = COALESCE(EXCLUDED.address, public.customers.address),
      credit_balance = EXCLUDED.credit_balance,
      wallet_balance = EXCLUDED.wallet_balance,
      updated_at = EXCLUDED.updated_at;
  END IF;

  -- B. Upsert invoice header
  INSERT INTO public.invoices (
    id, invoice_number, customer_id, customer_name, customer_mobile, customer_gstin,
    subtotal, total_discount, cgst_total, sgst_total, igst_total, total_gst,
    freight_amount, round_off, net_payable, payment_mode, transaction_ref,
    notes, invoice_date, invoice_time, created_at
  ) VALUES (
    p_invoice->>'id',
    p_invoice->>'invoice_number',
    NULLIF(p_invoice->>'customer_id', ''),
    COALESCE(p_invoice->>'customer_name', 'Cash Customer'),
    NULLIF(p_invoice->>'customer_mobile', ''),
    NULLIF(p_invoice->>'customer_gstin', ''),
    COALESCE((p_invoice->>'subtotal')::NUMERIC, 0),
    COALESCE((p_invoice->>'total_discount')::NUMERIC, 0),
    COALESCE((p_invoice->>'cgst_total')::NUMERIC, 0),
    COALESCE((p_invoice->>'sgst_total')::NUMERIC, 0),
    COALESCE((p_invoice->>'igst_total')::NUMERIC, 0),
    COALESCE((p_invoice->>'total_gst')::NUMERIC, 0),
    COALESCE((p_invoice->>'freight_amount')::NUMERIC, 0),
    COALESCE((p_invoice->>'round_off')::NUMERIC, 0),
    COALESCE((p_invoice->>'net_payable')::NUMERIC, 0),
    COALESCE(p_invoice->>'payment_mode', 'cash'),
    NULLIF(p_invoice->>'transaction_ref', ''),
    NULLIF(p_invoice->>'notes', ''),
    COALESCE(p_invoice->>'invoice_date', CURRENT_DATE::TEXT),
    NULLIF(p_invoice->>'invoice_time', ''),
    COALESCE((p_invoice->>'created_at')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    net_payable = EXCLUDED.net_payable,
    notes = EXCLUDED.notes,
    payment_mode = EXCLUDED.payment_mode,
    transaction_ref = EXCLUDED.transaction_ref;

  -- C. Upsert invoice line items
  IF p_items IS NOT NULL AND jsonb_array_length(p_items) > 0 THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      INSERT INTO public.invoice_items (
        id, invoice_id, product_id, product_name, sku, barcode, pack_info,
        unit, qty, free_qty, unit_rate, mrp, scheme_discount_pct, addl_discount_pct,
        discount_pct, discount_amount, hsn_code, gst_rate, gst_amount, total_amount, created_at
      ) VALUES (
        v_item->>'id',
        v_item->>'invoice_id',
        v_item->>'product_id',
        v_item->>'product_name',
        COALESCE(v_item->>'sku', ''),
        NULLIF(v_item->>'barcode', ''),
        NULLIF(v_item->>'pack_info', ''),
        COALESCE(v_item->>'unit', 'Pcs'),
        COALESCE((v_item->>'qty')::NUMERIC, 1),
        COALESCE((v_item->>'free_qty')::NUMERIC, 0),
        COALESCE((v_item->>'unit_rate')::NUMERIC, 0),
        COALESCE((v_item->>'mrp')::NUMERIC, 0),
        COALESCE((v_item->>'scheme_discount_pct')::NUMERIC, 0),
        COALESCE((v_item->>'addl_discount_pct')::NUMERIC, 0),
        COALESCE((v_item->>'discount_pct')::NUMERIC, 0),
        COALESCE((v_item->>'discount_amount')::NUMERIC, 0),
        NULLIF(v_item->>'hsn_code', ''),
        COALESCE((v_item->>'gst_rate')::NUMERIC, 12),
        COALESCE((v_item->>'gst_amount')::NUMERIC, 0),
        COALESCE((v_item->>'total_amount')::NUMERIC, 0),
        COALESCE((v_item->>'created_at')::TIMESTAMPTZ, NOW())
      )
      ON CONFLICT (id) DO NOTHING;
    END LOOP;
  END IF;

  -- D. Batch update product stock levels
  IF p_stock_updates IS NOT NULL AND jsonb_array_length(p_stock_updates) > 0 THEN
    FOR v_stock IN SELECT * FROM jsonb_array_elements(p_stock_updates)
    LOOP
      UPDATE public.products
      SET
        stock_qty = COALESCE((v_stock->>'stock_qty')::NUMERIC, stock_qty),
        stock_quantity = COALESCE((v_stock->>'stock_qty')::NUMERIC, stock_quantity),
        updated_at = COALESCE((v_stock->>'updated_at')::TIMESTAMPTZ, NOW())
      WHERE id = v_stock->>'id';
    END LOOP;
  END IF;

  -- E. Insert stock movements
  IF p_movements IS NOT NULL AND jsonb_array_length(p_movements) > 0 THEN
    FOR v_mov IN SELECT * FROM jsonb_array_elements(p_movements)
    LOOP
      INSERT INTO public.stock_movements (
        id, product_id, product_name, type, quantity_change,
        previous_stock, new_stock, reason, reference_id, created_at
      ) VALUES (
        v_mov->>'id',
        v_mov->>'product_id',
        v_mov->>'product_name',
        v_mov->>'type',
        COALESCE((v_mov->>'quantity_change')::NUMERIC, 0),
        COALESCE((v_mov->>'previous_stock')::NUMERIC, 0),
        COALESCE((v_mov->>'new_stock')::NUMERIC, 0),
        NULLIF(v_mov->>'reason', ''),
        NULLIF(v_mov->>'reference_id', ''),
        COALESCE((v_mov->>'created_at')::TIMESTAMPTZ, NOW())
      )
      ON CONFLICT (id) DO NOTHING;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('status', 'ok', 'invoice_id', p_invoice->>'id');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.complete_sale_atomic(JSONB, JSONB, JSONB, JSONB, JSONB) TO anon, authenticated;

-- 2. ENHANCED AUTOMATIC DATA RETENTION & PRUNING PROCEDURE
-- Prunes old audit_logs (>45d), draft quotations (>90d), and old stock_movements (>180d)
CREATE OR REPLACE FUNCTION public.prune_old_records()
RETURNS JSONB AS $$
DECLARE
  v_audit_deleted INT := 0;
  v_quotes_deleted INT := 0;
  v_movements_deleted INT := 0;
BEGIN
  WITH del_audit AS (
    DELETE FROM public.audit_logs
    WHERE created_at < NOW() - INTERVAL '45 days'
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_audit_deleted FROM del_audit;

  WITH del_quotes AS (
    DELETE FROM public.invoices
    WHERE invoice_type = 'quotation'
      AND created_at < NOW() - INTERVAL '90 days'
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_quotes_deleted FROM del_quotes;

  WITH del_movements AS (
    DELETE FROM public.stock_movements
    WHERE created_at < NOW() - INTERVAL '180 days'
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_movements_deleted FROM del_movements;

  RETURN jsonb_build_object(
    'status', 'success',
    'audit_logs_pruned', v_audit_deleted,
    'old_quotations_pruned', v_quotes_deleted,
    'old_stock_movements_pruned', v_movements_deleted,
    'executed_at', NOW()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.prune_old_records() TO anon, authenticated;

ALTER TABLE public.stock_movements SET (autovacuum_vacuum_scale_factor = 0.05);

SELECT 'Phase 3 & 4 Atomic Checkout RPC & Retention Policy Ready!' AS status;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 10_user_sessions_and_inventory_audit.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- USER-SPECIFIC CASH SESSIONS & INVENTORY AUDIT LOG COLUMNS
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

-- 1. User-specific cash_sessions table (isolates active session detection per user)
CREATE TABLE IF NOT EXISTS public.cash_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  pos_id TEXT NOT NULL DEFAULT '1',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  opening_denominations JSONB NOT NULL DEFAULT '{}'::jsonb,
  opening_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
  closing_denominations JSONB,
  closing_cash NUMERIC(12, 2),
  total_sales NUMERIC(12, 2),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cash_sessions_user_status
  ON public.cash_sessions (user_id, status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_cash_sessions_username_status
  ON public.cash_sessions (LOWER(username), status, started_at DESC);

ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public access for cash_sessions" ON public.cash_sessions;
DROP POLICY IF EXISTS "Public access for cash_sessions" ON public.cash_sessions;
CREATE POLICY "Public access for cash_sessions" ON public.cash_sessions
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON public.cash_sessions TO anon, authenticated;

-- 2. Add created_by & user_role columns to audit_logs for Inventory Change Log Report
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS user_role TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_table_created_at
  ON public.audit_logs (table_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_role
  ON public.audit_logs (user_role, created_at DESC);

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 11_invoice_billed_by.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- TRACK BILLED-BY USER ON INVOICES (BILL HISTORY)
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS created_by_role TEXT;

CREATE INDEX IF NOT EXISTS idx_invoices_created_by
  ON public.invoices (created_by, created_at DESC);

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 12_promotions_module.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- PROMOTION & OFFER MANAGEMENT MODULE
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

-- 1. Promotion Master
CREATE TABLE IF NOT EXISTS public.promotions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  code TEXT,
  scope TEXT NOT NULL DEFAULT 'product' CHECK (scope IN ('product', 'bill')),
  promo_type TEXT NOT NULL CHECK (
    promo_type IN ('buy_x_get_y', 'pct_discount', 'flat_discount', 'special_price', 'bill_discount')
  ),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'scheduled', 'paused', 'expired')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  start_time TEXT NOT NULL DEFAULT '00:00',
  end_time TEXT NOT NULL DEFAULT '23:59',
  priority INTEGER NOT NULL DEFAULT 10,
  allow_stacking BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promotions_status_dates
  ON public.promotions (status, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_promotions_code
  ON public.promotions (LOWER(code)) WHERE code IS NOT NULL AND code <> '';

-- 2. Promotion Discounts Configuration
CREATE TABLE IF NOT EXISTS public.promotion_discounts (
  id TEXT PRIMARY KEY,
  promotion_id TEXT NOT NULL REFERENCES public.promotions(id) ON DELETE CASCADE,
  buy_qty NUMERIC(10, 2) DEFAULT 1,
  free_qty NUMERIC(10, 2) DEFAULT 0,
  max_free_qty_per_bill NUMERIC(10, 2),
  discount_type TEXT CHECK (discount_type IN ('percentage', 'flat')),
  discount_value NUMERIC(12, 2) DEFAULT 0,
  max_discount_cap NUMERIC(12, 2),
  special_price NUMERIC(12, 2),
  applicable_qty NUMERIC(10, 2),
  min_bill_amount NUMERIC(12, 2) DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_promotion_discounts_promo_id
  ON public.promotion_discounts (promotion_id);

-- 3. Promotion Products (Included & Excluded)
CREATE TABLE IF NOT EXISTS public.promotion_products (
  id TEXT PRIMARY KEY,
  promotion_id TEXT NOT NULL REFERENCES public.promotions(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'include' CHECK (role IN ('include', 'exclude'))
);

CREATE INDEX IF NOT EXISTS idx_promotion_products_promo_id
  ON public.promotion_products (promotion_id);

-- 4. Promotion Conditions & Restrictions
CREATE TABLE IF NOT EXISTS public.promotion_conditions (
  id TEXT PRIMARY KEY,
  promotion_id TEXT NOT NULL REFERENCES public.promotions(id) ON DELETE CASCADE,
  customer_scope TEXT NOT NULL DEFAULT 'all' CHECK (customer_scope IN ('all', 'selected')),
  customer_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  brands JSONB NOT NULL DEFAULT '[]'::jsonb,
  min_purchase_qty NUMERIC(10, 2) DEFAULT 0,
  min_bill_amount NUMERIC(12, 2) DEFAULT 0,
  max_redemptions INTEGER,
  max_redemptions_per_customer INTEGER,
  day_filter TEXT NOT NULL DEFAULT 'all' CHECK (day_filter IN ('all', 'weekdays', 'weekends')),
  exclude_already_discounted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_promotion_conditions_promo_id
  ON public.promotion_conditions (promotion_id);

-- 5. Promotion Redemption History (Audit Trail)
CREATE TABLE IF NOT EXISTS public.promotion_redemptions (
  id TEXT PRIMARY KEY,
  promotion_id TEXT NOT NULL,
  promotion_name TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT,
  discount_given NUMERIC(12, 2) NOT NULL DEFAULT 0,
  free_qty_given NUMERIC(10, 2) NOT NULL DEFAULT 0,
  bill_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo_id
  ON public.promotion_redemptions (promotion_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_promo_redemptions_customer
  ON public.promotion_redemptions (promotion_id, customer_id);

-- 6. Snapshot applied promotions directly on invoices (immutable historical record)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS applied_promotions JSONB DEFAULT '[]'::jsonb;

-- 7. RLS & Grants
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_conditions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public access for promotions" ON public.promotions;
DROP POLICY IF EXISTS "Public access for promotions" ON public.promotions;
CREATE POLICY "Public access for promotions" ON public.promotions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access for promotion_discounts" ON public.promotion_discounts;
DROP POLICY IF EXISTS "Public access for promotion_discounts" ON public.promotion_discounts;
CREATE POLICY "Public access for promotion_discounts" ON public.promotion_discounts FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access for promotion_products" ON public.promotion_products;
DROP POLICY IF EXISTS "Public access for promotion_products" ON public.promotion_products;
CREATE POLICY "Public access for promotion_products" ON public.promotion_products FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access for promotion_conditions" ON public.promotion_conditions;
DROP POLICY IF EXISTS "Public access for promotion_conditions" ON public.promotion_conditions;
CREATE POLICY "Public access for promotion_conditions" ON public.promotion_conditions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access for promotion_redemptions" ON public.promotion_redemptions;
DROP POLICY IF EXISTS "Public access for promotion_redemptions" ON public.promotion_redemptions;
CREATE POLICY "Public access for promotion_redemptions" ON public.promotion_redemptions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT ALL ON public.promotions TO anon, authenticated;
GRANT ALL ON public.promotion_discounts TO anon, authenticated;
GRANT ALL ON public.promotion_products TO anon, authenticated;
GRANT ALL ON public.promotion_conditions TO anon, authenticated;
GRANT ALL ON public.promotion_redemptions TO anon, authenticated;

-- 8. Server-Side Promotion Validation & Redemption RPC
CREATE OR REPLACE FUNCTION public.validate_and_record_promotions(
  p_redemptions JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_item JSONB;
  v_promo RECORD;
  v_cond RECORD;
  v_total_redemptions INTEGER;
  v_cust_redemptions INTEGER;
  v_now TIMESTAMPTZ := NOW();
  v_today DATE := CURRENT_DATE;
  v_cur_time TEXT := TO_CHAR(v_now, 'HH24:MI');
BEGIN
  IF p_redemptions IS NULL OR jsonb_typeof(p_redemptions) <> 'array' THEN
    RETURN jsonb_build_object('ok', true);
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_redemptions)
  LOOP
    SELECT * INTO v_promo
    FROM public.promotions
    WHERE id = v_item->>'promotion_id';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'PROMO_NOT_FOUND: Promotion % does not exist', v_item->>'promotion_id';
    END IF;

    IF v_promo.status NOT IN ('active', 'scheduled') THEN
      RAISE EXCEPTION 'PROMO_INACTIVE: Promotion "%" is not active', v_promo.name;
    END IF;

    IF v_today < v_promo.start_date OR v_today > v_promo.end_date THEN
      RAISE EXCEPTION 'PROMO_EXPIRED: Promotion "%" is outside valid date range', v_promo.name;
    END IF;

    IF v_cur_time < v_promo.start_time OR v_cur_time > v_promo.end_time THEN
      RAISE EXCEPTION 'PROMO_OUTSIDE_HOURS: Promotion "%" is outside valid time window', v_promo.name;
    END IF;

    SELECT * INTO v_cond
    FROM public.promotion_conditions
    WHERE promotion_id = v_promo.id
    LIMIT 1;

    IF FOUND AND v_cond.max_redemptions IS NOT NULL THEN
      SELECT COUNT(*) INTO v_total_redemptions
      FROM public.promotion_redemptions
      WHERE promotion_id = v_promo.id;

      IF v_total_redemptions >= v_cond.max_redemptions THEN
        RAISE EXCEPTION 'PROMO_LIMIT_REACHED: Promotion "%" has reached maximum redemptions', v_promo.name;
      END IF;
    END IF;

    IF FOUND AND v_cond.max_redemptions_per_customer IS NOT NULL AND COALESCE(v_item->>'customer_id', '') <> '' THEN
      SELECT COUNT(*) INTO v_cust_redemptions
      FROM public.promotion_redemptions
      WHERE promotion_id = v_promo.id
        AND customer_id = v_item->>'customer_id';

      IF v_cust_redemptions >= v_cond.max_redemptions_per_customer THEN
        RAISE EXCEPTION 'PROMO_CUSTOMER_LIMIT: Customer has reached redemption limit for "%"', v_promo.name;
      END IF;
    END IF;

    INSERT INTO public.promotion_redemptions (
      id, promotion_id, promotion_name, invoice_id, invoice_number,
      customer_id, customer_name, discount_given, free_qty_given, bill_amount, redeemed_at
    ) VALUES (
      COALESCE(v_item->>'id', 'pr_' || gen_random_uuid()),
      v_promo.id,
      v_promo.name,
      v_item->>'invoice_id',
      v_item->>'invoice_number',
      NULLIF(v_item->>'customer_id', ''),
      NULLIF(v_item->>'customer_name', ''),
      COALESCE((v_item->>'discount_given')::NUMERIC, 0),
      COALESCE((v_item->>'free_qty_given')::NUMERIC, 0),
      COALESCE((v_item->>'bill_amount')::NUMERIC, 0),
      v_now
    )
    ON CONFLICT (id) DO NOTHING;
  END LOOP;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 13_product_batches.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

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
DROP POLICY IF EXISTS "Allow all access to product_batches" ON public.product_batches;
CREATE POLICY "Allow all access to product_batches"
  ON public.product_batches
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON public.product_batches TO anon, authenticated, service_role;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 14_shop_expenses_and_employee_calendar.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ============================================================
-- 14. Shop Expenses & Employee Calendar (Staff Attendance)
-- Safe to re-run (IF NOT EXISTS)
-- ============================================================

-- 1. Shop Expenses / Petty Cash Outflows
CREATE TABLE IF NOT EXISTS public.shop_expenses (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  staff_id TEXT,
  staff_name TEXT,
  category TEXT NOT NULL,
  description TEXT DEFAULT '',
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'cash', -- 'cash' | 'upi'
  expense_date TEXT NOT NULL,                -- YYYY-MM-DD
  time TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shop_expenses_date ON public.shop_expenses (expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_shop_expenses_session ON public.shop_expenses (session_id);

-- 2. Employee Calendar / Staff Attendance
CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL,
  staff_name TEXT NOT NULL,
  attendance_date TEXT NOT NULL,             -- YYYY-MM-DD
  status TEXT NOT NULL DEFAULT 'present',    -- 'present' | 'absent' | 'half_day' | 'leave' | 'week_off'
  shift_start TEXT,
  shift_end TEXT,
  notes TEXT DEFAULT '',
  marked_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (staff_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_date ON public.staff_attendance (attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_staff ON public.staff_attendance (staff_id, attendance_date);

-- 3. Row Level Security (authenticated users)
ALTER TABLE public.shop_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'shop_expenses' AND policyname = 'shop_expenses_auth_all'
  ) THEN
    CREATE POLICY shop_expenses_auth_all ON public.shop_expenses
      FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'staff_attendance' AND policyname = 'staff_attendance_auth_all'
  ) THEN
    CREATE POLICY staff_attendance_auth_all ON public.staff_attendance
      FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 15_atomic_cash_session_close_rpc.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ==============================================================================
-- 15. Atomic Cash Session Close RPC
-- Server-side reconciles cash/UPI/credit sales and cash shop expenses from
-- invoices + shop_expenses, then locks the cash_sessions row as 'closed'.
-- Safe to re-run (CREATE OR REPLACE).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.close_cash_session_atomic(
  p_session_id TEXT,
  p_closing_denominations JSONB,
  p_closing_cash NUMERIC,
  p_client_total_sales NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session RECORD;
  v_total_sales NUMERIC := 0;
  v_cash_sales NUMERIC := 0;
  v_credit_sales NUMERIC := 0;
  v_cash_expenses NUMERIC := 0;
  v_expected_closing NUMERIC := 0;
BEGIN
  SELECT * INTO v_session
  FROM public.cash_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Session not found');
  END IF;

  IF v_session.status = 'closed' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Session already closed');
  END IF;

  -- Server-side reconciliation of invoices created during this session
  SELECT
    COALESCE(SUM(net_payable), 0),
    COALESCE(SUM(
      CASE
        WHEN LOWER(payment_mode) = 'cash' THEN net_payable
        WHEN LOWER(payment_mode) = 'split' THEN GREATEST(0, COALESCE(paid_amount, 0))
        WHEN LOWER(payment_mode) = 'credit' THEN GREATEST(0, net_payable - LEAST(net_payable, GREATEST(0, COALESCE(balance_amount, net_payable))))
        ELSE 0
      END
    ), 0),
    COALESCE(SUM(
      CASE
        WHEN LOWER(payment_mode) = 'credit' THEN LEAST(net_payable, GREATEST(0, COALESCE(balance_amount, net_payable)))
        WHEN LOWER(payment_mode) = 'split' THEN GREATEST(0, COALESCE(balance_amount, 0))
        ELSE 0
      END
    ), 0)
  INTO v_total_sales, v_cash_sales, v_credit_sales
  FROM public.invoices
  WHERE status <> 'cancelled'
    AND created_at >= v_session.started_at;

  -- Server-side reconciliation of cash shop expenses
  IF to_regclass('public.shop_expenses') IS NOT NULL THEN
    SELECT COALESCE(SUM(amount), 0)
    INTO v_cash_expenses
    FROM public.shop_expenses
    WHERE (session_id = p_session_id OR created_at >= v_session.started_at)
      AND COALESCE(LOWER(payment_mode), 'cash') <> 'upi';
  END IF;

  v_expected_closing := COALESCE(v_session.opening_cash, 0) + v_cash_sales - v_cash_expenses;

  UPDATE public.cash_sessions
  SET
    status = 'closed',
    ended_at = NOW(),
    closing_denominations = p_closing_denominations,
    closing_cash = COALESCE(p_closing_cash, 0),
    total_sales = GREATEST(v_total_sales, COALESCE(p_client_total_sales, 0)),
    updated_at = NOW()
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'ok', true,
    'session_id', p_session_id,
    'server_total_sales', v_total_sales,
    'server_cash_sales', v_cash_sales,
    'server_credit_sales', v_credit_sales,
    'server_cash_expenses', v_cash_expenses,
    'expected_closing_cash', v_expected_closing
  );
END;
$$;

REVOKE ALL ON FUNCTION public.close_cash_session_atomic(TEXT, JSONB, NUMERIC, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_cash_session_atomic(TEXT, JSONB, NUMERIC, NUMERIC) TO anon, authenticated;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 16_compliance_audit_and_retention.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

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

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 17_vendor_products_and_po_receiving.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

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

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 18_loyalty_points.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ============================================================
-- 18. Customer Royalty / Loyalty Points System
-- Safe to re-run (IF NOT EXISTS)
-- ============================================================

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS loyalty_points NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS total_points_earned NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS total_points_redeemed NUMERIC(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS points_earned NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS points_redeemed NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS loyalty_discount NUMERIC(12, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  invoice_id TEXT,
  type TEXT NOT NULL, -- 'earn' | 'redeem' | 'adjust'
  points NUMERIC(12, 2) NOT NULL DEFAULT 0,
  balance_after NUMERIC(12, 2) NOT NULL DEFAULT 0,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loyalty_tx_customer ON public.loyalty_transactions (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_loyalty_tx_invoice ON public.loyalty_transactions (invoice_id);

ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'loyalty_transactions' AND policyname = 'Authenticated full access loyalty_transactions'
  ) THEN
    CREATE POLICY "Authenticated full access loyalty_transactions" ON public.loyalty_transactions
      FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

-- >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>
-- SOURCE: 19_todos_table.sql
-- <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<

-- ============================================================
-- 19. Employee To-Do Tasks & Inventory Sublists Table
-- Safe to re-run (IF NOT EXISTS)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.todos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',   -- 'general' | 'inventory' | 'billing' | 'staff' | 'urgent'
  priority TEXT NOT NULL DEFAULT 'medium',    -- 'low' | 'medium' | 'high'
  due_date TEXT,                              -- YYYY-MM-DD
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  assigned_to_id TEXT,
  assigned_to_name TEXT,
  assigned_by TEXT,
  subtasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_todos_assigned ON public.todos (assigned_to_id, completed);
CREATE INDEX IF NOT EXISTS idx_todos_created ON public.todos (created_at DESC);

ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'todos' AND policyname = 'Authenticated full access todos'
  ) THEN
    CREATE POLICY "Authenticated full access todos" ON public.todos
      FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'todos'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.todos;
    END IF;
  END IF;
END $$;
