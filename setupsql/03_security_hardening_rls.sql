-- ==============================================================================
-- SECURITY HARDENING MIGRATION: STRICT AUTHENTICATED RLS
-- IMPORTANT: Before running this migration, create your Admin/Cashier users
-- in Supabase Dashboard -> Authentication -> Users, and log in via Supabase Auth.
-- Once applied, anonymous (unauthenticated) API requests can no longer read or
-- modify your store data.
-- ==============================================================================

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'categories',
    'customers',
    'products',
    'product_serials',
    'invoices',
    'invoice_items',
    'stock_movements',
    'suppliers',
    'purchase_invoices',
    'purchase_invoice_items',
    'store_settings',
    'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "Public access for %s" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "Authenticated access for %s" ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY "Authenticated access for %s" ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
        tbl,
        tbl
      );
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
  END LOOP;
END $$;
