-- ============================================================
-- 19. Employee To-Do Tasks & Inventory Sublists Table
-- Safe to re-run (IF NOT EXISTS)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.todos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',   -- 'general' | 'inventory' | 'billing' | 'staff' | 'urgent'
  priority TEXT NOT NULL DEFAULT 'medium',    -- 'low' | 'medium' | 'high'
  due_date TEXT,                              -- YYYY-MM-DD
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  assigned_to_id TEXT,
  assigned_to_name TEXT,
  assigned_by TEXT,
  subtasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_todos_assigned ON public.todos (assigned_to_id, completed);
CREATE INDEX IF NOT EXISTS idx_todos_created ON public.todos (created_at DESC);

ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'todos' AND policyname = 'Authenticated full access todos'
  ) THEN
    CREATE POLICY "Authenticated full access todos" ON public.todos
      FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'todos'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.todos;
    END IF;
  END IF;
END $$;
