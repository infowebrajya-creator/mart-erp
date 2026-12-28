import { create } from 'zustand';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';

export type TodoCategory = 'General' | 'Stock' | 'Vendor' | 'Billing';
export type TodoPriority = 'low' | 'normal' | 'high';

export interface TodoSubtask {
  id: string;
  label: string;
  productId?: string;
  qty?: number;
  unit?: string;
  completed: boolean;
  completedAt?: string;
}

export interface TodoItem {
  id: string;
  title: string;
  notes?: string;
  category: TodoCategory;
  priority: TodoPriority;
  dueDate?: string;
  assignedToId?: string; // 'all' or StaffUser.id
  assignedToName?: string;
  assignedBy?: string;
  subtasks?: TodoSubtask[];
  completed: boolean;
  createdAt: string;
  completedAt?: string;
}

const STORAGE_KEY = 'webrajya_todos_v1';
const KV_KEY = 'shop_todos_v1';

function todoToRow(t: TodoItem, now: string) {
  return {
    id: t.id,
    title: t.title,
    notes: t.notes || '',
    category: t.category || 'General',
    priority: t.priority || 'normal',
    due_date: t.dueDate || null,
    completed: Boolean(t.completed),
    completed_at: t.completedAt || null,
    assigned_to_id: t.assignedToId || 'all',
    assigned_to_name: t.assignedToName || 'All Staff',
    assigned_by: t.assignedBy || null,
    subtasks: t.subtasks || [],
    created_at: t.createdAt || now,
    updated_at: now,
  };
}

function rowToTodo(row: any): TodoItem {
  return {
    id: String(row.id),
    title: String(row.title || ''),
    notes: row.notes || undefined,
    category: (row.category || 'General') as TodoCategory,
    priority: (row.priority || 'normal') as TodoPriority,
    dueDate: row.due_date || undefined,
    completed: Boolean(row.completed),
    completedAt: row.completed_at || undefined,
    assignedToId: row.assigned_to_id || 'all',
    assignedToName: row.assigned_to_name || 'All Staff',
    assignedBy: row.assigned_by || undefined,
    subtasks: Array.isArray(row.subtasks) && row.subtasks.length > 0 ? row.subtasks : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

async function persistTodos(todos: TodoItem[], deletedIds: string[] = []): Promise<void> {
  const now = new Date().toISOString();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
  } catch {
    // Ignore storage quota errors
  }
  try {
    await db.keyValueSettings.put({ key: KV_KEY, value: todos });
  } catch {
    // Ignore Dexie errors
  }
  const client = getSupabaseClient();
  if (client) {
    let savedToTodosTable = false;
    try {
      if (deletedIds.length > 0) {
        await client.from('todos').delete().in('id', deletedIds);
      }
      if (todos.length > 0) {
        const { error } = await client
          .from('todos')
          .upsert(todos.map((t) => todoToRow(t, now)), { onConflict: 'id' });
        if (!error) savedToTodosTable = true;
      } else {
        savedToTodosTable = true;
      }
    } catch {
      // Fallback to store_settings below
    }

    if (!savedToTodosTable) {
      try {
        const { data: row } = await client
          .from('store_settings')
          .select('id, billing_settings')
          .limit(1)
          .maybeSingle();
        const nextBillingSettings = {
          ...(row?.billing_settings || {}),
          todos,
        };
        if (row?.id) {
          await client
            .from('store_settings')
            .update({ billing_settings: nextBillingSettings, updated_at: now })
            .eq('id', row.id);
        } else {
          await client
            .from('store_settings')
            .insert({ billing_settings: nextBillingSettings, updated_at: now });
        }
      } catch (err) {
        console.warn('[useTodoStore] Failed to sync todos to Supabase:', err);
      }
    }
  }
}

interface TodoState {
  todos: TodoItem[];
  isLoading: boolean;
  loadTodos: () => Promise<void>;
  addTodo: (input: {
    title: string;
    notes?: string;
    category?: TodoCategory;
    priority?: TodoPriority;
    dueDate?: string;
    assignedToId?: string;
    assignedToName?: string;
    assignedBy?: string;
    subtasks?: TodoSubtask[];
  }) => Promise<TodoItem>;
  toggleTodo: (id: string) => Promise<void>;
  toggleSubtask: (todoId: string, subtaskId: string) => Promise<void>;
  updateTodo: (
    id: string,
    patch: Partial<Omit<TodoItem, 'id' | 'createdAt'>>
  ) => Promise<void>;
  deleteTodo: (id: string) => Promise<void>;
  clearCompleted: () => Promise<void>;
}

export const useTodoStore = create<TodoState>((set, get) => ({
  todos: [],
  isLoading: false,

  loadTodos: async () => {
    set({ isLoading: true });
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data: todoRows, error: todoErr } = await client
          .from('todos')
          .select('*')
          .order('created_at', { ascending: false });
        if (!todoErr && Array.isArray(todoRows) && todoRows.length > 0) {
          const mapped = todoRows.map(rowToTodo);
          await db.keyValueSettings.put({ key: KV_KEY, value: mapped });
          localStorage.setItem(STORAGE_KEY, JSON.stringify(mapped));
          set({ todos: mapped, isLoading: false });
          return;
        }

        const { data } = await client
          .from('store_settings')
          .select('billing_settings')
          .limit(1)
          .maybeSingle();
        const cloudTodos = data?.billing_settings?.todos;
        if (Array.isArray(cloudTodos) && cloudTodos.length > 0) {
          await db.keyValueSettings.put({
            key: KV_KEY,
            value: cloudTodos,
          });
          localStorage.setItem(STORAGE_KEY, JSON.stringify(cloudTodos));
          set({ todos: cloudTodos as TodoItem[], isLoading: false });
          return;
        }
      }

      const row = await db.keyValueSettings.get(KV_KEY);
      if (row && Array.isArray(row.value)) {
        set({ todos: row.value as TodoItem[], isLoading: false });
        return;
      }

      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          set({ todos: parsed as TodoItem[], isLoading: false });
          return;
        }
      }
      set({ todos: [], isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  addTodo: async (input) => {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) throw new Error('Task title is required.');
    const item: TodoItem = {
      id: `todo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      notes: input.notes?.trim() || undefined,
      category: input.category || 'General',
      priority: input.priority || 'normal',
      dueDate: input.dueDate?.trim() || undefined,
      assignedToId: input.assignedToId || 'all',
      assignedToName: input.assignedToName || 'All Staff',
      assignedBy: input.assignedBy || undefined,
      subtasks: input.subtasks && input.subtasks.length > 0 ? input.subtasks : undefined,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...get().todos];
    set({ todos: next });
    await persistTodos(next);
    return item;
  },

  toggleTodo: async (id) => {
    const now = new Date().toISOString();
    const next = get().todos.map((t) =>
      t.id === id
        ? {
            ...t,
            completed: !t.completed,
            completedAt: !t.completed ? now : undefined,
          }
        : t
    );
    set({ todos: next });
    await persistTodos(next);
  },

  toggleSubtask: async (todoId, subtaskId) => {
    const now = new Date().toISOString();
    const next = get().todos.map((t) => {
      if (t.id !== todoId || !t.subtasks) return t;
      const updatedSubtasks = t.subtasks.map((st) =>
        st.id === subtaskId
          ? { ...st, completed: !st.completed, completedAt: !st.completed ? now : undefined }
          : st
      );
      return {
        ...t,
        subtasks: updatedSubtasks,
      };
    });
    set({ todos: next });
    await persistTodos(next);
  },

  updateTodo: async (id, patch) => {
    const next = get().todos.map((t) =>
      t.id === id
        ? {
            ...t,
            ...patch,
            title: patch.title !== undefined ? patch.title.trim() || t.title : t.title,
            notes: patch.notes !== undefined ? patch.notes.trim() || undefined : t.notes,
          }
        : t
    );
    set({ todos: next });
    await persistTodos(next);
  },

  deleteTodo: async (id) => {
    const next = get().todos.filter((t) => t.id !== id);
    set({ todos: next });
    await persistTodos(next, [id]);
  },

  clearCompleted: async () => {
    const completedIds = get().todos.filter((t) => t.completed).map((t) => t.id);
    const next = get().todos.filter((t) => !t.completed);
    set({ todos: next });
    await persistTodos(next, completedIds);
  },
}));
