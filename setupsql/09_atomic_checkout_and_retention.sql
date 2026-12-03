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
