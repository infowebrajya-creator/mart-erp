import { create } from 'zustand';
import { getSupabaseClient, requireOnlineSupabase } from '../lib/supabase';
import { hashPassword } from '../utils/sanitize';
import type { RolePermissions, StaffUser, UserRole } from '../types';

export const ROLE_PERMISSION_PRESETS: Record<UserRole, RolePermissions> = {
  admin: {
    billing: true,
    products: true,
    inventory: true,
    customers: true,
    sales: true,
    settings: true,
    staffAdmin: true,
    canEditPrice: true,
    canGiveDiscount: true,
    canCancelInvoice: true,
    canAdjustStock: true,
    canExportData: true
  },
  manager: {
    billing: true,
    products: true,
    inventory: true,
    customers: true,
    sales: true,
    settings: false,
    staffAdmin: false,
    canEditPrice: true,
    canGiveDiscount: true,
    canCancelInvoice: true,
    canAdjustStock: true,
    canExportData: true
  },
  salesperson: {
    billing: true,
    products: false,
    inventory: false,
    customers: true,
    sales: true,
    settings: false,
    staffAdmin: false,
    canEditPrice: false,
    canGiveDiscount: false,
    canCancelInvoice: false,
    canAdjustStock: false,
    canExportData: false
  },
  cashier: {
    billing: true,
    products: false,
    inventory: false,
    customers: true,
    sales: true,
    settings: false,
    staffAdmin: false,
    canEditPrice: false,
    canGiveDiscount: false,
    canCancelInvoice: false,
    canAdjustStock: false,
    canExportData: false
  }
};

interface StaffState {
  staff: StaffUser[];
  isLoading: boolean;
  error: string | null;
  loadStaff: () => Promise<void>;
  addStaff: (input: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    roleLabel?: string;
    permissions: RolePermissions;
    isActive?: boolean;
  }) => Promise<StaffUser>;
  updateStaff: (
    id: string,
    updates: {
      name?: string;
      email?: string;
      password?: string;
      role?: UserRole;
      roleLabel?: string;
      permissions?: RolePermissions;
      isActive?: boolean;
    }
  ) => Promise<void>;
  deleteStaff: (id: string) => Promise<void>;
}

const mapStaffRow = (row: any): StaffUser => {
  const role = (['admin', 'manager', 'salesperson', 'cashier'].includes(row.role)
    ? row.role
    : 'salesperson') as UserRole;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role,
    roleLabel: row.role_label || undefined,
    permissions: {
      ...ROLE_PERMISSION_PRESETS[role],
      ...(row.permissions || {})
    },
    isActive: row.is_active !== false,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString()
  };
};

export const useStaffStore = create<StaffState>((set, get) => ({
  staff: [],
  isLoading: false,
  error: null,

  loadStaff: async () => {
    const client = getSupabaseClient();
    if (!client) return;
    set({ isLoading: true, error: null });
    try {
      const { data, error } = await client
        .from('staff_users')
        .select('id, name, email, role, role_label, permissions, is_active, created_at, updated_at')
        .order('created_at', { ascending: false });

      if (error) {
        set({ isLoading: false, error: error.message });
        return;
      }

      set({
        staff: (data || []).map(mapStaffRow),
        isLoading: false,
        error: null
      });
    } catch (err: any) {
      set({ isLoading: false, error: err?.message || 'Failed to load staff.' });
    }
  },

  addStaff: async ({ name, email, password, role, roleLabel, permissions, isActive = true }) => {
    const client = requireOnlineSupabase();
    if (!client) throw new Error('Supabase connection required to add staff.');

    const cleanEmail = email.trim().toLowerCase();
    const passwordHash = await hashPassword(password.trim());
    const now = new Date().toISOString();
    const id = 'usr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

    const payload = {
      id,
      name: name.trim(),
      email: cleanEmail,
      password_hash: passwordHash,
      role,
      role_label: roleLabel?.trim() || null,
      permissions,
      is_active: isActive,
      created_at: now,
      updated_at: now
    };

    const { data, error } = await client
      .from('staff_users')
      .insert(payload)
      .select('id, name, email, role, role_label, permissions, is_active, created_at, updated_at')
      .single();

    if (error) {
      if (error.message?.toLowerCase().includes('duplicate') || error.code === '23505') {
        throw new Error(`Email "${cleanEmail}" is already registered.`);
      }
      throw new Error(error.message);
    }

    const created = mapStaffRow(data);
    set({ staff: [created, ...get().staff] });
    return created;
  },

  updateStaff: async (id, updates) => {
    const client = requireOnlineSupabase();
    if (!client) throw new Error('Supabase connection required to update staff.');

    const payload: Record<string, any> = {
      updated_at: new Date().toISOString()
    };
    if (updates.name !== undefined) payload.name = updates.name.trim();
    if (updates.email !== undefined) payload.email = updates.email.trim().toLowerCase();
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.roleLabel !== undefined) payload.role_label = updates.roleLabel.trim() || null;
    if (updates.permissions !== undefined) payload.permissions = updates.permissions;
    if (updates.isActive !== undefined) payload.is_active = updates.isActive;
    if (updates.password && updates.password.trim()) {
      payload.password_hash = await hashPassword(updates.password.trim());
    }

    const { data, error } = await client
      .from('staff_users')
      .update(payload)
      .eq('id', id)
      .select('id, name, email, role, role_label, permissions, is_active, created_at, updated_at')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    const updatedUser = mapStaffRow(data);
    set({
      staff: get().staff.map((u) => (u.id === id ? updatedUser : u))
    });
  },

  deleteStaff: async (id) => {
    const client = requireOnlineSupabase();
    if (!client) throw new Error('Supabase connection required to delete staff.');

    const { error } = await client.from('staff_users').delete().eq('id', id);
    if (error) throw new Error(error.message);

    set({ staff: get().staff.filter((u) => u.id !== id) });
  }
}));
