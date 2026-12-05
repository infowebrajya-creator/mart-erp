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
CREATE POLICY "Public access for promotions" ON public.promotions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access for promotion_discounts" ON public.promotion_discounts;
CREATE POLICY "Public access for promotion_discounts" ON public.promotion_discounts FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access for promotion_products" ON public.promotion_products;
CREATE POLICY "Public access for promotion_products" ON public.promotion_products FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access for promotion_conditions" ON public.promotion_conditions;
CREATE POLICY "Public access for promotion_conditions" ON public.promotion_conditions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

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
