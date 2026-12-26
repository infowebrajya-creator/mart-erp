import { create } from 'zustand';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';

export type TodoCategory = 'General' | 'Stock' | 'Vendor' | 'Billing';
export type TodoPriority = 'low' | 'normal' | 'high';

export interface TodoItem {
  id: string;
  title: string;
  notes?: string;
  category: TodoCategory;
  priority: TodoPriority;
  dueDate?: string;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
}

const STORAGE_KEY = 'webrajya_todos_v1';
const KV_KEY = 'shop_todos_v1';

async function persistTodos(todos: TodoItem[]): Promise<void> {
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
    try {
      await client.from('store_settings').upsert(
        { key: KV_KEY, value: todos, updated_at: now },
        { onConflict: 'key' }
      );
    } catch {
      // Offline / cloud table optional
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
  }) => Promise<TodoItem>;
  toggleTodo: (id: string) => Promise<void>;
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
        const { data } = await client
          .from('store_settings')
          .select('value')
          .eq('key', KV_KEY)
          .maybeSingle();
        if (data && Array.isArray(data.value)) {
          const cloudTodos = data.value as TodoItem[];
          await db.keyValueSettings.put({
            key: KV_KEY,
            value: cloudTodos,
          });
          set({ todos: cloudTodos, isLoading: false });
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
    await persistTodos(next);
  },

  clearCompleted: async () => {
    const next = get().todos.filter((t) => !t.completed);
    set({ todos: next });
    await persistTodos(next);
  },
}));
