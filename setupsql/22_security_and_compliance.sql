-- ==============================================================================
-- 22_security_and_compliance.sql
-- IT Act Sec. 43A (Server-side Secret Verification) + CGST Sec. 36 / Income Tax
-- (72-Month / 6-Year Statutory Tax Record Retention Guard)
-- ==============================================================================

-- 1. Restricted secrets table (RLS enabled with NO public SELECT policy)
CREATE TABLE IF NOT EXISTS public.app_security_secrets (
  secret_key TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_security_secrets ENABLE ROW LEVEL SECURITY;

-- Revoke direct table reads from anon/authenticated so hashes cannot be read from DevTools
REVOKE ALL ON TABLE public.app_security_secrets FROM anon, authenticated;

-- Seed default SHA-256 hashes (vault_pin = 0000, developer_password = 9630013483)
-- Store owners can rotate these directly in Supabase SQL Editor anytime.
INSERT INTO public.app_security_secrets (secret_key, secret_hash)
VALUES
  ('vault_pin', 'f8fb0778ad4f787c840a804ee45eebbda1f40e4ddb3005a2c210be56267a40a3'),
  ('developer_password', '4681c2b74fe7ec22e9ccdf7f7a23bd0ef905ec5cb8a5a8c6b532f1db586c1c45')
ON CONFLICT (secret_key) DO NOTHING;

-- 2. Server-side verification RPC (returns boolean only; never exposes stored hash)
CREATE OR REPLACE FUNCTION public.verify_security_secret(
  p_secret_key TEXT,
  p_candidate_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stored_hash TEXT;
BEGIN
  SELECT secret_hash
    INTO v_stored_hash
    FROM public.app_security_secrets
   WHERE secret_key = p_secret_key;

  IF v_stored_hash IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN LOWER(TRIM(v_stored_hash)) = LOWER(TRIM(COALESCE(p_candidate_hash, '')));
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_security_secret(TEXT, TEXT) TO anon, authenticated;

-- 3. 72-Month (6-Year) Statutory Tax Record Retention Guard on invoices
--    Prevents accidental hard-DELETE of tax invoices younger than 6 years
--    (CGST Act Sec. 36 & Income Tax Act Sec. 44AA).
CREATE OR REPLACE FUNCTION public.prevent_premature_invoice_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.created_at >= NOW() - INTERVAL '72 months' THEN
    RAISE EXCEPTION 'Statutory retention policy: invoices younger than 72 months (6 years) cannot be permanently deleted. Use cancellation or Credit Note instead.';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_premature_invoice_delete ON public.invoices;
CREATE TRIGGER trg_prevent_premature_invoice_delete
  BEFORE DELETE ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_premature_invoice_delete();
