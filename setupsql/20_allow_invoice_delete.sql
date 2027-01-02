-- ==============================================================================
-- 20_allow_invoice_delete.sql
-- Enables Admin-password-protected permanent DELETE on invoices & invoice_items
-- (Reverses the REVOKE DELETE from 03_security_hardening_rls.sql)
-- ==============================================================================

GRANT DELETE ON public.invoices TO anon, authenticated;
GRANT DELETE ON public.invoice_items TO anon, authenticated;

DROP POLICY IF EXISTS "invoices_delete_pos" ON public.invoices;
CREATE POLICY "invoices_delete_pos"
  ON public.invoices
  FOR DELETE
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "invoice_items_delete_pos" ON public.invoice_items;
CREATE POLICY "invoice_items_delete_pos"
  ON public.invoice_items
  FOR DELETE
  TO anon, authenticated
  USING (true);
