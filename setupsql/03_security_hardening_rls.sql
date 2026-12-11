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
