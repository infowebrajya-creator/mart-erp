import React, { useEffect, useState } from 'react';
import { UserPlus, Edit3, Trash2, Shield, CheckCircle2, XCircle, RefreshCw, Calendar, ListTodo } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useStaffStore, ROLE_PERMISSION_PRESETS } from '../../store/useStaffStore';
import { useTodoStore } from '../../store/useTodoStore';
import { EmployeeCalendarModal } from './EmployeeCalendarModal';
import { TaskFormModal } from '../todos/TaskFormModal';
import type { RolePermissions, StaffUser, UserRole } from '../../types';

interface StaffRolesPanelProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const PAGE_PERMISSION_LABELS: { key: keyof RolePermissions; label: string }[] = [
  { key: 'billing', label: 'Invoicing / POS' },
  { key: 'products', label: 'Products Catalog' },
  { key: 'inventory', label: 'Stock & Inventory' },
  { key: 'customers', label: 'Khata / Customers' },
  { key: 'sales', label: 'Sales History' },
  { key: 'promotions', label: 'Promotions & Offers' },
  { key: 'settings', label: 'Settings' },
  { key: 'staffAdmin', label: 'Admin Staff Panel' }
];

const ACTION_PERMISSION_LABELS: { key: keyof RolePermissions; label: string }[] = [
  { key: 'canEditPrice', label: 'Edit Selling Price (SP)' },
  { key: 'canGiveDiscount', label: 'Apply Discounts' },
  { key: 'canCancelInvoice', label: 'Cancel / Delete Invoice' },
  { key: 'canAdjustStock', label: 'Adjust Stock / Restock' },
  { key: 'canExportData', label: 'Export / Backup Data' }
];

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  admin: 'bg-purple-50 text-purple-700 border-purple-200',
  manager: 'bg-blue-50 text-blue-700 border-blue-200',
  salesperson: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cashier: 'bg-amber-50 text-amber-700 border-amber-200'
};

export const StaffRolesPanel: React.FC<StaffRolesPanelProps> = ({ onToast }) => {
  const { staff, isLoading, error, loadStaff, addStaff, updateStaff, deleteStaff } = useStaffStore();
  const { todos, loadTodos } = useTodoStore();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [assignTaskTargetId, setAssignTaskTargetId] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<StaffUser | null>(null);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<UserRole>('salesperson');
  const [roleLabel, setRoleLabel] = useState('');
  const [permissions, setPermissions] = useState<RolePermissions>(ROLE_PERMISSION_PRESETS.salesperson);
  const [isActive, setIsActive] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    void loadStaff();
    void loadTodos();
  }, [loadStaff, loadTodos]);

  const openAddModal = () => {
    setEditingUser(null);
    setName('');
    setPin('');
    setRole('salesperson');
    setRoleLabel('');
    setPermissions({ ...ROLE_PERMISSION_PRESETS.salesperson });
    setIsActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (u: StaffUser) => {
    setEditingUser(u);
    setName((u.name || '').toUpperCase());
    setPin('');
    setRole(u.role);
    setRoleLabel(u.roleLabel || '');
    setPermissions({ ...ROLE_PERMISSION_PRESETS[u.role], ...u.permissions });
    setIsActive(u.isActive);
    setIsModalOpen(true);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setPermissions({ ...ROLE_PERMISSION_PRESETS[nextRole] });
  };

  const togglePermission = (key: keyof RolePermissions) => {
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!name.trim()) {
      onToast('error', 'Name Required', 'Please enter staff member name.');
      return;
    }
    if (!editingUser && !/^\d{4,6}$/.test(pin.trim())) {
      onToast('error', 'PIN Required', 'PIN must be 4 to 6 digits (numbers only).');
      return;
    }
    if (editingUser && pin.trim() && !/^\d{4,6}$/.test(pin.trim())) {
      onToast('error', 'Invalid PIN', 'PIN must be 4 to 6 digits (numbers only).');
      return;
    }

    setIsSaving(true);
    try {
      if (editingUser) {
        await updateStaff(editingUser.id, {
          name,
          pin: pin.trim() || undefined,
          role,
          roleLabel,
          permissions,
          isActive
        });
        onToast('success', 'Role Updated', `Updated "${name.trim()}" (${roleLabel.trim() || role}).`);
      } else {
        await addStaff({
          name,
          pin,
          role,
          roleLabel,
          permissions,
          isActive
        });
        onToast('success', 'Staff Added', `Created "${name.trim()}" (${roleLabel.trim() || role}).`);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      onToast('error', 'Save Failed', err?.message || 'Could not save staff account.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (u: StaffUser) => {
    try {
      await deleteStaff(u.id);
      onToast('info', 'Staff Removed', `Deleted "${u.name}".`);
    } catch (err: any) {
      onToast('error', 'Delete Failed', err?.message || 'Could not delete staff account.');
    }
  };

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8E1EC] pb-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#2563EB]" />
            Admin Panel — Staff, Roles & Permissions
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Create Manager, Salesperson, Cashier, or custom Admin accounts and control exactly what each role can access.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCalendarOpen(true)}
            className="px-3 py-2 rounded-lg text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            Employee Calendar
          </button>
          <button
            type="button"
            onClick={() => void loadStaff()}
            className="px-3 py-2 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-[#475569] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 rounded-lg text-xs font-extrabold bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Add Staff / Role
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
          <div className="font-extrabold">Database Setup Needed for Staff Table:</div>
          <div>
            Run <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200">setupsql/05_staff_roles_rbac.sql</code> in Supabase SQL Editor, then click Refresh. ({error})
          </div>
        </div>
      )}

      <div className="bg-white border border-[#D8E1EC] rounded-xl divide-y divide-[#E2E8F0] shadow-2xs overflow-hidden">
        {staff.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            {isLoading ? 'Loading staff accounts...' : 'No staff accounts added yet. Click "Add Staff / Role" to create Manager or Salesperson logins.'}
          </div>
        ) : (
          staff.map((u) => {
            const enabledPages = PAGE_PERMISSION_LABELS.filter((p) => u.permissions[p.key]).map((p) => p.label);
            return (
              <div key={u.id} className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-[#172B4D] uppercase">{u.name}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase border ${ROLE_BADGE_STYLES[u.role]}`}>
                      {u.roleLabel || u.role}
                    </span>
                    {u.isActive ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" /> Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                        <XCircle className="w-3 h-3" /> Inactive
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#475569]">
                    <span className="font-bold">Access:</span> {enabledPages.length > 0 ? enabledPages.join(' • ') : 'None'}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(() => {
                    const pendingForUser = todos.filter(
                      (t) => !t.completed && (t.assignedToId === u.id || t.assignedToName?.toLowerCase() === u.name.toLowerCase())
                    ).length;
                    return (
                      <button
                        type="button"
                        onClick={() => setAssignTaskTargetId(u.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#EFF6FF] text-[#2161E8] border border-[#BFDBFE] hover:bg-[#DBEAFE] flex items-center gap-1 cursor-pointer"
                        title={`Assign task or inventory sublist to ${u.name}`}
                      >
                        <ListTodo className="w-3.5 h-3.5" />
                        <span>Assign Task{pendingForUser > 0 ? ` (${pendingForUser})` : ''}</span>
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => void updateStaff(u.id, { isActive: !u.isActive })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      u.isActive
                        ? 'bg-white border-[#CBD5E1] text-[#475569] hover:bg-slate-50'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(u)}
                    className="px-3 py-1.5 rounded-lg text-xs font-extrabold bg-[#DBEAFE] text-[#1D4ED8] hover:bg-blue-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Role
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(u)}
                    className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
                    title="Delete Staff User"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Staff & Role Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingUser ? `Edit Role: ${editingUser.name}` : 'Add Staff & Assign Role'}
        subtitle="Set login credentials, role preset, and exact permissions"
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4 font-sans text-[#172B4D]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-[#475569] mb-1">Staff Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value.toUpperCase())}
                placeholder="e.g. RAHUL"
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-semibold uppercase focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
                {editingUser ? 'New PIN (Optional)' : 'PIN (4–6 Digits) *'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder={editingUser ? 'Leave blank to keep' : '••••'}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono font-bold tracking-[0.25em] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-[#475569] mb-1">Role Preset</label>
              <select
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-bold focus:border-[#2563EB] focus:outline-none"
              >
                <option value="admin">Admin</option>
                <option value="manager">Manager</option>
                <option value="salesperson">Salesperson</option>
                <option value="cashier">Cashier</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-[#475569] mb-1">Custom Role Title</label>
              <input
                type="text"
                value={roleLabel}
                onChange={(e) => setRoleLabel(e.target.value)}
                placeholder="e.g. Store Manager"
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2">
              <div className="text-xs font-extrabold uppercase text-[#172B4D]">Page Access</div>
              {PAGE_PERMISSION_LABELS.map((item) => (
                <label key={item.key} className="flex items-center justify-between text-xs cursor-pointer py-0.5">
                  <span className="font-semibold text-[#334155]">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(permissions[item.key])}
                    onChange={() => togglePermission(item.key)}
                    className="w-4 h-4 rounded border-[#CBD5E1] text-[#2563EB] cursor-pointer"
                  />
                </label>
              ))}
            </div>

            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2">
              <div className="text-xs font-extrabold uppercase text-[#172B4D]">Action Permissions</div>
              {ACTION_PERMISSION_LABELS.map((item) => (
                <label key={item.key} className="flex items-center justify-between text-xs cursor-pointer py-0.5">
                  <span className="font-semibold text-[#334155]">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(permissions[item.key])}
                    onChange={() => togglePermission(item.key)}
                    className="w-4 h-4 rounded border-[#CBD5E1] text-[#2563EB] cursor-pointer"
                  />
                </label>
              ))}
              <label className="flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-[#E2E8F0]">
                <span className="font-extrabold text-[#172B4D]">Account Active</span>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded border-[#CBD5E1] text-[#15803D] cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-lg text-xs font-bold text-[#475569] bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? 'Saving...' : editingUser ? 'Save Role Changes' : 'Create Staff Account'}
            </button>
          </div>
        </form>
      </Modal>

      <EmployeeCalendarModal
        isOpen={isCalendarOpen}
        onClose={() => setIsCalendarOpen(false)}
        onToast={onToast}
      />

      <TaskFormModal
        isOpen={Boolean(assignTaskTargetId)}
        onClose={() => setAssignTaskTargetId(null)}
        defaultAssigneeId={assignTaskTargetId || 'all'}
        onToast={onToast}
      />
    </div>
  );
};
