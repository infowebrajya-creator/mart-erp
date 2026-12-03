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
