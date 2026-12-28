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

  const activeCount = staff.filter((s) => s.isActive).length;
  const managerCount = staff.filter((s) => s.role === 'manager').length;

  return (
    <div className="bg-white border border-[#CDD2D6] flex flex-col">
      {/* Header & Summary Strip */}
      <div className="px-4 py-3 border-b border-[#CDD2D6] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-[22px] leading-[28px] tracking-[-0.25px] font-semibold text-[#171B1F]">
            Staff &amp; Roles (Admin Panel)
          </h3>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-[#EDEFF0] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#171B1F] tabular-nums">
              Total Staff: {staff.length}
            </span>
            <span className="px-3 py-1 bg-[#E7F6EC] border border-[#15803D] rounded-[6px] text-sm font-medium text-[#171B1F] tabular-nums">
              Active: {activeCount}
            </span>
            <span className="px-3 py-1 bg-[#ECF0FF] border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#1F4E8C] tabular-nums">
              Managers: {managerCount}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCalendarOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer whitespace-nowrap"
          >
            <Calendar className="w-4 h-4 text-[#4C555E]" />
            <span>Employee Calendar</span>
          </button>
          <button
            type="button"
            onClick={() => void loadStaff()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-[#4C555E] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-[6px] bg-[#1F4E8C] text-white text-[15px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Staff / Role</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="m-4 p-3.5 bg-[#FFEEDA] border border-[#E8A317] rounded-[6px] text-sm text-[#171B1F] space-y-1">
          <div className="font-semibold">Database Setup Needed for Staff Table:</div>
          <div>
            Run <code className="font-mono bg-white px-1.5 py-0.5 rounded-[4px] border border-[#CDD2D6]">setupsql/05_staff_roles_rbac.sql</code> in Supabase SQL Editor, then click Refresh. ({error})
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        {staff.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#4C555E]">
            {isLoading ? 'Loading staff accounts...' : 'No staff accounts added yet. Click "Add Staff / Role" to create Manager or Salesperson logins.'}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#CDD2D6] bg-[#EDEFF0]">
                <th className="px-4 py-3 text-sm font-medium text-[#4C555E]">Staff Member</th>
                <th className="px-4 py-3 text-sm font-medium text-[#4C555E]">Role</th>
                <th className="px-4 py-3 text-sm font-medium text-[#4C555E]">Status</th>
                <th className="px-4 py-3 text-sm font-medium text-[#4C555E]">Tasks</th>
                <th className="px-4 py-3 text-sm font-medium text-[#4C555E] text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CDD2D6]">
              {staff.map((u) => {
                const enabledPages = PAGE_PERMISSION_LABELS.filter((p) => u.permissions[p.key]).map((p) => p.label);
                const pendingForUser = todos.filter(
                  (t) => !t.completed && (t.assignedToId === u.id || t.assignedToName?.toLowerCase() === u.name.toLowerCase())
                ).length;

                return (
                  <tr key={u.id} className="hover:bg-[#EDEFF0]/50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-[6px] flex items-center justify-center font-semibold text-[15px] shrink-0 ${
                          u.isActive
                            ? 'bg-[#ECF0FF] text-[#1F4E8C] border border-[#CDD2D6]'
                            : 'bg-[#EDEFF0] text-[#4C555E] border border-[#CDD2D6]'
                        }`}>
                          {u.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[15px] font-medium text-[#171B1F] uppercase truncate">{u.name}</span>
                          <span className="text-xs text-[#4C555E] truncate">
                            {enabledPages.length > 0 ? enabledPages.slice(0, 4).join(' · ') + (enabledPages.length > 4 ? ` +${enabledPages.length - 4}` : '') : 'No permissions'}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-[6px] border text-sm font-medium uppercase ${
                        u.role === 'admin'
                          ? 'bg-[#ECF0FF] border-[#CDD2D6] text-[#1F4E8C]'
                          : 'bg-[#EDEFF0] border-[#CDD2D6] text-[#171B1F]'
                      }`}>
                        {u.roleLabel || u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-[6px] border text-sm font-medium ${
                        u.isActive
                          ? 'bg-[#E7F6EC] border-[#15803D] text-[#171B1F]'
                          : 'bg-[#FFEDEA] border-[#C62828] text-[#171B1F]'
                      }`}>
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {pendingForUser > 0 ? (
                        <span className="px-2 py-1 bg-[#FFEEDA] border border-[#E8A317] rounded-[6px] text-sm font-medium text-[#171B1F] tabular-nums">
                          {pendingForUser} assigned
                        </span>
                      ) : (
                        <span className="text-sm text-[#4C555E] tabular-nums">0 tasks</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAssignTaskTargetId(u.id)}
                          className="min-h-[40px] px-3 rounded-[6px] bg-[#ECF0FF] text-[#1F4E8C] border border-[#CDD2D6] text-sm font-medium hover:opacity-90 cursor-pointer whitespace-nowrap"
                          title={`Assign task or inventory sublist to ${u.name}`}
                        >
                          Assign Task{pendingForUser > 0 ? ` (${pendingForUser})` : ''}
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateStaff(u.id, { isActive: !u.isActive })}
                          className={`min-h-[40px] px-3 rounded-[6px] text-sm font-medium cursor-pointer whitespace-nowrap ${
                            u.isActive
                              ? 'border border-[#CDD2D6] bg-white text-[#171B1F] hover:bg-[#EDEFF0]'
                              : 'bg-[#15803D] text-white hover:opacity-90'
                          }`}
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="min-h-[40px] px-3 rounded-[6px] border border-[#CDD2D6] bg-white text-[#171B1F] text-sm font-medium hover:bg-[#EDEFF0] cursor-pointer whitespace-nowrap"
                        >
                          Edit Role
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(u)}
                          aria-label={`Remove ${u.name}`}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-[6px] border border-[#CDD2D6] bg-white text-[#C62828] hover:bg-[#FFEDEA] cursor-pointer"
                          title="Delete Staff User"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
