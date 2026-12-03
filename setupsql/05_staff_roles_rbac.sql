-- ==============================================================================
-- STAFF, ROLES & PERMISSIONS (RBAC) MIGRATION
-- Run this in Supabase Dashboard -> SQL Editor
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.staff_users (
  id TEXT PRIMARY KEY DEFAULT ('usr_' || gen_random_uuid()),
  name TEXT NOT NULL,
  email TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'salesperson',
  role_label TEXT,
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.staff_users ALTER COLUMN email DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_users_name_unique ON public.staff_users (LOWER(name));
CREATE INDEX IF NOT EXISTS idx_staff_users_email ON public.staff_users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_staff_users_role ON public.staff_users (role);

ALTER TABLE public.staff_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public access for staff_users" ON public.staff_users;
CREATE POLICY "Public access for staff_users" ON public.staff_users
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON public.staff_users TO anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'staff_users'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_users;
    END IF;
  END IF;
END $$;
