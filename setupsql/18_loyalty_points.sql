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
