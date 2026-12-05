-- ==============================================================================
-- USER-SPECIFIC CASH SESSIONS & INVENTORY AUDIT LOG COLUMNS
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

-- 1. User-specific cash_sessions table (isolates active session detection per user)
CREATE TABLE IF NOT EXISTS public.cash_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  pos_id TEXT NOT NULL DEFAULT '1',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  opening_denominations JSONB NOT NULL DEFAULT '{}'::jsonb,
  opening_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
  closing_denominations JSONB,
  closing_cash NUMERIC(12, 2),
  total_sales NUMERIC(12, 2),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cash_sessions_user_status
  ON public.cash_sessions (user_id, status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_cash_sessions_username_status
  ON public.cash_sessions (LOWER(username), status, started_at DESC);

ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public access for cash_sessions" ON public.cash_sessions;
CREATE POLICY "Public access for cash_sessions" ON public.cash_sessions
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON public.cash_sessions TO anon, authenticated;

-- 2. Add created_by & user_role columns to audit_logs for Inventory Change Log Report
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS user_role TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_table_created_at
  ON public.audit_logs (table_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_role
  ON public.audit_logs (user_role, created_at DESC);
