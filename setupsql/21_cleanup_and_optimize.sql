-- ==============================================================================
-- 21_cleanup_and_optimize.sql
-- Safe Supabase storage & log cleanup without touching core business data
-- (Guards every table with to_regclass so optional tables never error)
-- ==============================================================================

DO $$
BEGIN
  -- 1. Prune old audit logs (keep last 30 days)
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    DELETE FROM public.audit_logs
    WHERE created_at < NOW() - INTERVAL '30 days';
  END IF;

  -- 2. Prune closed / stale device user sessions older than 30 days
  IF to_regclass('public.user_sessions') IS NOT NULL THEN
    DELETE FROM public.user_sessions
    WHERE updated_at < NOW() - INTERVAL '30 days';
  END IF;

  -- 3. Prune completed To-Do tasks older than 30 days
  IF to_regclass('public.todos') IS NOT NULL THEN
    DELETE FROM public.todos
    WHERE completed = true
      AND updated_at < NOW() - INTERVAL '30 days';
  END IF;

  -- 4. Prune old stock movement history older than 90 days
  --    (Does NOT affect current products.stock_qty or batches)
  IF to_regclass('public.stock_movements') IS NOT NULL THEN
    DELETE FROM public.stock_movements
    WHERE created_at < NOW() - INTERVAL '90 days';
  END IF;

  -- 5. Prune closed cash register shifts older than 90 days
  IF to_regclass('public.cash_sessions') IS NOT NULL THEN
    DELETE FROM public.cash_sessions
    WHERE status = 'closed'
      AND COALESCE(ended_at, updated_at) < NOW() - INTERVAL '90 days';
  END IF;
END $$;

-- 6. Refresh planner statistics
ANALYZE public.products;
ANALYZE public.invoices;
ANALYZE public.invoice_items;
ANALYZE public.customers;
