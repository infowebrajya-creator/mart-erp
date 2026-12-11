-- ============================================================
-- 14. Shop Expenses & Employee Calendar (Staff Attendance)
-- Safe to re-run (IF NOT EXISTS)
-- ============================================================

-- 1. Shop Expenses / Petty Cash Outflows
CREATE TABLE IF NOT EXISTS public.shop_expenses (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  staff_id TEXT,
  staff_name TEXT,
  category TEXT NOT NULL,
  description TEXT DEFAULT '',
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'cash', -- 'cash' | 'upi'
  expense_date TEXT NOT NULL,                -- YYYY-MM-DD
  time TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shop_expenses_date ON public.shop_expenses (expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_shop_expenses_session ON public.shop_expenses (session_id);

-- 2. Employee Calendar / Staff Attendance
CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL,
  staff_name TEXT NOT NULL,
  attendance_date TEXT NOT NULL,             -- YYYY-MM-DD
  status TEXT NOT NULL DEFAULT 'present',    -- 'present' | 'absent' | 'half_day' | 'leave' | 'week_off'
  shift_start TEXT,
  shift_end TEXT,
  notes TEXT DEFAULT '',
  marked_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (staff_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_date ON public.staff_attendance (attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_staff ON public.staff_attendance (staff_id, attendance_date);

-- 3. Row Level Security (authenticated users)
ALTER TABLE public.shop_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'shop_expenses' AND policyname = 'shop_expenses_auth_all'
  ) THEN
    CREATE POLICY shop_expenses_auth_all ON public.shop_expenses
      FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'staff_attendance' AND policyname = 'staff_attendance_auth_all'
  ) THEN
    CREATE POLICY staff_attendance_auth_all ON public.staff_attendance
      FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;
