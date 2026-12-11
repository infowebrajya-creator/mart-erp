import { create } from 'zustand';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import type { ExpenseCategory, PettyExpense } from '../types';

export const SHOP_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Tea & Refreshments',
  'Transport & Loading',
  'Packing Material',
  'Cleaning & Maintenance',
  'Courier & Post',
  'Electricity & Utilities',
  'Staff Welfare',
  'Bank Deposit',
  'Other',
];

function mapRowToExpense(row: any): PettyExpense {
  return {
    id: row.id,
    category: (row.category || 'Other') as ExpenseCategory,
    amount: Number(row.amount || 0),
    description: row.description || '',
    paymentMode: row.payment_mode === 'upi' ? 'upi' : 'cash',
    date: row.expense_date || (row.created_at ? String(row.created_at).slice(0, 10) : new Date().toISOString().slice(0, 10)),
    sessionId: row.session_id || undefined,
    staffId: row.staff_id || undefined,
    staffName: row.staff_name || undefined,
    time: row.time || '',
    createdAt: row.created_at || new Date().toISOString(),
    synced: true,
  };
}

interface ExpenseState {
  expenses: PettyExpense[];
  isLoading: boolean;
  loadExpenses: (dateStr?: string) => Promise<void>;
  addExpense: (input: {
    category: ExpenseCategory;
    amount: number;
    description: string;
    paymentMode?: 'cash' | 'upi';
    date?: string;
    sessionId?: string;
    staffId?: string;
    staffName?: string;
  }) => Promise<PettyExpense>;
  removeExpense: (id: string) => Promise<void>;
}

export const useExpenseStore = create<ExpenseState>((set, get) => ({
  expenses: [],
  isLoading: false,

  loadExpenses: async (dateStr) => {
    set({ isLoading: true });
    try {
      const localAll = await db.shopExpenses.orderBy('createdAt').reverse().toArray();
      const filteredLocal = dateStr ? localAll.filter((e) => e.date === dateStr) : localAll;
      set({ expenses: filteredLocal });

      const client = getSupabaseClient();
      if (client) {
        let query = client.from('shop_expenses').select('*').order('created_at', { ascending: false }).limit(500);
        if (dateStr) {
          query = query.eq('expense_date', dateStr);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const remote = data.map(mapRowToExpense);
          await db.shopExpenses.bulkPut(remote);
          const merged = dateStr
            ? (await db.shopExpenses.orderBy('createdAt').reverse().toArray()).filter((e) => e.date === dateStr)
            : await db.shopExpenses.orderBy('createdAt').reverse().toArray();
          set({ expenses: merged });
        }
      }
    } catch {
      // Offline / table not yet created: keep local Dexie data
    } finally {
      set({ isLoading: false });
    }
  },

  addExpense: async (input) => {
    const now = new Date();
    const todayStr = input.date || now.toISOString().slice(0, 10);
    const expense: PettyExpense = {
      id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category: input.category,
      amount: Math.max(0, Number(input.amount) || 0),
      description: input.description.trim() || input.category,
      paymentMode: input.paymentMode || 'cash',
      date: todayStr,
      sessionId: input.sessionId,
      staffId: input.staffId,
      staffName: input.staffName,
      time: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
      createdAt: now.toISOString(),
      synced: false,
    };

    await db.shopExpenses.put(expense);
    set({ expenses: [expense, ...get().expenses] });

    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from('shop_expenses').upsert({
        id: expense.id,
        session_id: expense.sessionId || null,
        staff_id: expense.staffId || null,
        staff_name: expense.staffName || null,
        category: expense.category,
        description: expense.description,
        amount: expense.amount,
        payment_mode: expense.paymentMode || 'cash',
        expense_date: todayStr,
        time: expense.time,
        created_at: expense.createdAt,
      });
      if (!error) {
        const syncedExp = { ...expense, synced: true };
        await db.shopExpenses.put(syncedExp);
        set({ expenses: get().expenses.map((e) => (e.id === expense.id ? syncedExp : e)) });
        return syncedExp;
      }
    }
    return expense;
  },

  removeExpense: async (id) => {
    await db.shopExpenses.delete(id);
    set({ expenses: get().expenses.filter((e) => e.id !== id) });
    const client = getSupabaseClient();
    if (client) {
      await client.from('shop_expenses').delete().eq('id', id);
    }
  },
}));
