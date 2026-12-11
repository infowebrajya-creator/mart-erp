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
