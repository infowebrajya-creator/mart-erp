# New Supabase Account Setup SQL

Run these files in order inside **Supabase Dashboard → SQL Editor → New Query**:

1. **`01_main_database_setup.sql`** *(Required)*
   - Creates all 12 tables (`categories`, `customers`, `products`, `product_serials`, `invoices`, `invoice_items`, `stock_movements`, `suppliers`, `purchase_invoices`, `purchase_invoice_items`, `store_settings` including `print_settings` & `billing_settings`, `audit_logs`), triggers, RPCs, Realtime publication, and default seeds.
   - Safe to re-run (`IF NOT EXISTS`).

2. **`02_low_resource_optimization.sql`** *(Recommended)*
   - Reduces Realtime WebSocket usage and adds `prune_old_records()` + autovacuum tuning to keep database size compact.

3. **`03_security_hardening_rls.sql`** *(Run AFTER creating Auth users)*
   - First create your Admin/Cashier user(s) in **Authentication → Users → Add User**.
   - Then run this file to lock all tables to `authenticated` users only (revoking anonymous access).

4. **`04_import_csv_format.sql`** *(Import your 27-column POS CSV directly into Supabase)*
   - Run this SQL once to add `company`, `brand`, `subcategory`, `batch_id`, `sp2`, `sp3`, `mfg_date`, `exp_date`, and tax columns to `products` and create `products_csv_import`.
   - In **Supabase → Table Editor → `products_csv_import` → Insert → Import data from CSV**, upload your CSV file.
   - Then run `SELECT public.process_products_csv_import();` in SQL Editor to clean & upsert all rows into `products`.
