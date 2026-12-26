import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, Package, AlertTriangle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import {
  useTodoStore,
  type TodoCategory,
  type TodoItem,
  type TodoPriority,
  type TodoSubtask,
} from '../../store/useTodoStore';
import { useStaffStore } from '../../store/useStaffStore';
import { useProductStore } from '../../store/useProductStore';
import { useAuthStore } from '../../store/useAuthStore';
import { matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';
import type { Product } from '../../types';

interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingTodo?: TodoItem | null;
  defaultAssigneeId?: string;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  onClose,
  editingTodo,
  defaultAssigneeId = 'all',
  onToast,
}) => {
  const { addTodo, updateTodo } = useTodoStore();
  const { staff, loadStaff } = useStaffStore();
  const { products, loadProducts } = useProductStore();
  const currentUser = useAuthStore((s) => s.user);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TodoCategory>('General');
  const [priority, setPriority] = useState<TodoPriority>('normal');
  const [dueDate, setDueDate] = useState('');
  const [assignedToId, setAssignedToId] = useState<string>('all');
  const [subtasks, setSubtasks] = useState<TodoSubtask[]>([]);

  const [productQuery, setProductQuery] = useState('');
  const [customSubtaskText, setCustomSubtaskText] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    void loadStaff();
    if (products.length === 0) void loadProducts();

    if (editingTodo) {
      setTitle(editingTodo.title);
      setNotes(editingTodo.notes || '');
      setCategory(editingTodo.category);
      setPriority(editingTodo.priority);
      setDueDate(editingTodo.dueDate || '');
      setAssignedToId(editingTodo.assignedToId || 'all');
      setSubtasks(editingTodo.subtasks ? [...editingTodo.subtasks] : []);
    } else {
      setTitle('');
      setNotes('');
      setCategory(defaultAssigneeId !== 'all' ? 'Stock' : 'General');
      setPriority('normal');
      setDueDate('');
      setAssignedToId(defaultAssigneeId || 'all');
      setSubtasks([]);
    }
    setProductQuery('');
    setCustomSubtaskText('');
  }, [isOpen, editingTodo, defaultAssigneeId, loadStaff, loadProducts, products.length]);

  const activeStaff = useMemo(() => staff.filter((s) => s.isActive), [staff]);

  const matchingProducts = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return [];
    return products
      .filter((p) => matchesProductFreeText(p, q))
      .sort((a, b) => scoreProductSearchMatch(a, q) - scoreProductSearchMatch(b, q))
      .slice(0, 8);
  }, [products, productQuery]);

  const handleAddProductSubtask = (prod: Product) => {
    const suggestedQty =
      prod.stockQty <= prod.minStockLevel
        ? Math.max(1, prod.minStockLevel * 2 - Math.max(0, prod.stockQty))
        : 1;
    setSubtasks((prev) => {
      if (prev.some((s) => s.productId === prod.id)) return prev;
      return [
        ...prev,
        {
          id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: prod.name,
          productId: prod.id,
          qty: suggestedQty,
          unit: prod.unit || 'Pcs',
          completed: false,
        },
      ];
    });
    setProductQuery('');
    if (!title.trim()) {
      setTitle('Get New Inventory');
      setCategory('Stock');
    }
  };

  const handleLoadLowStockSubtasks = () => {
    const low = products.filter((p) => p.isActive && p.stockQty <= p.minStockLevel).slice(0, 40);
    if (low.length === 0) {
      onToast('info', 'No Low Stock', 'All products are above minimum stock levels.');
      return;
    }
    setSubtasks((prev) => {
      const existingIds = new Set(prev.map((s) => s.productId).filter(Boolean));
      const additions: TodoSubtask[] = low
        .filter((p) => !existingIds.has(p.id))
        .map((p) => ({
          id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: p.name,
          productId: p.id,
          qty: Math.max(1, p.minStockLevel * 2 - Math.max(0, p.stockQty)),
          unit: p.unit || 'Pcs',
          completed: false,
        }));
      return [...prev, ...additions];
    });
    if (!title.trim()) {
      setTitle('Get New Inventory (Low Stock)');
      setCategory('Stock');
    }
    onToast('success', 'Inventory Sublist Added', `Added ${low.length} low-stock item(s) to sublist.`);
  };

  const handleAddCustomSubtask = () => {
    const clean = customSubtaskText.trim();
    if (!clean) return;
    setSubtasks((prev) => [
      ...prev,
      {
        id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: clean,
        completed: false,
      },
    ]);
    setCustomSubtaskText('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onToast('error', 'Title Required', 'Please enter a task title.');
      return;
    }
    const matchedStaff = activeStaff.find((s) => s.id === assignedToId);
    const assignedToName =
      assignedToId === 'all' ? 'All Staff' : matchedStaff?.name || 'Staff';

    setIsSaving(true);
    try {
      if (editingTodo) {
        await updateTodo(editingTodo.id, {
          title,
          notes,
          category,
          priority,
          dueDate: dueDate || undefined,
          assignedToId,
          assignedToName,
          subtasks,
        });
        onToast('success', 'Task Updated', `Updated "${title.trim()}".`);
      } else {
        await addTodo({
          title,
          notes,
          category,
          priority,
          dueDate: dueDate || undefined,
          assignedToId,
          assignedToName,
          assignedBy: currentUser?.name || 'Admin',
          subtasks,
        });
        onToast(
          'success',
          'Task Assigned',
          `Assigned "${title.trim()}" to ${assignedToName}${subtasks.length > 0 ? ` (${subtasks.length} items)` : ''}.`
        );
      }
      onClose();
    } catch (err: any) {
      onToast('error', 'Save Failed', err?.message || 'Could not save task.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingTodo ? 'Edit Task & Sublist' : 'Assign Task'}
      subtitle="Assign to an employee and attach an optional inventory or step-by-step sublist"
      maxWidth="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-7">
            <Input
              label="Task Title *"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Get New Inventory from Nonstop Distributors"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-[#475569] mb-1">
              Assign to Employee
            </label>
            <select
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            >
              <option value="all">All Staff</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.roleLabel || s.role})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TodoCategory)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            >
              <option value="General">General</option>
              <option value="Stock">Stock / Inventory</option>
              <option value="Vendor">Vendor</option>
              <option value="Billing">Billing</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TodoPriority)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            >
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="low">Low</option>
            </select>
          </div>
          <Input
            label="Due Date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>

        {/* Sublist / Inventory Items Builder */}
        <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#10213F] flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-[#2161E8]" />
              <span>Sublist / Inventory Items ({subtasks.length})</span>
            </div>
            <Button
              variant="outline"
              size="xs"
              onClick={handleLoadLowStockSubtasks}
              leftIcon={<AlertTriangle className="w-3 h-3 text-[#B45309]" />}
            >
              Load Low Stock
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <Input
                type="text"
                inputSize="sm"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="Search product to add to sublist..."
                leftIcon={<Search className="w-3.5 h-3.5" />}
              />
              {matchingProducts.length > 0 && (
                <div className="absolute left-0 right-0 top-9 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-30 max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {matchingProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddProductSubtask(p)}
                      className="w-full px-3 py-2 text-left hover:bg-[#EFF6FF] flex items-center justify-between text-xs cursor-pointer"
                    >
                      <span className="truncate font-medium text-[#10213F] pr-2">{p.name}</span>
                      <span className="text-[11px] text-[#64748B] shrink-0">Stock: {p.stockQty}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <Input
                type="text"
                inputSize="sm"
                value={customSubtaskText}
                onChange={(e) => setCustomSubtaskText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomSubtask();
                  }
                }}
                placeholder="Or add custom step..."
              />
              <Button variant="outline" size="sm" onClick={handleAddCustomSubtask} leftIcon={<Plus className="w-3.5 h-3.5" />}>
                Step
              </Button>
            </div>
          </div>

          {subtasks.length > 0 && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9] max-h-44 overflow-y-auto">
              {subtasks.map((st, idx) => (
                <div key={st.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="text-[#64748B] mr-1.5 tabular-nums">{idx + 1}.</span>
                    <span className="font-medium text-[#10213F]">{st.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {st.productId && (
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          value={st.qty || 1}
                          onChange={(e) => {
                            const nextQty = Math.max(1, parseInt(e.target.value, 10) || 1);
                            setSubtasks((prev) =>
                              prev.map((row) => (row.id === st.id ? { ...row, qty: nextQty } : row))
                            );
                          }}
                          className="w-14 h-7 px-1.5 bg-white border border-[#CBD5E1] rounded text-center font-mono text-xs"
                        />
                        <span className="text-[11px] text-[#64748B]">{st.unit || 'Pcs'}</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setSubtasks((prev) => prev.filter((row) => row.id !== st.id))}
                      className="p-1 text-[#DC2626] hover:bg-red-50 rounded cursor-pointer"
                      title="Remove item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#475569] mb-1">Notes (Optional)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Extra instructions for the employee..."
            className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-[13px] text-[#10213F] placeholder-[#94A3B8] focus:outline-none focus:border-[#2161E8]"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <Button variant="outline" size="md" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="md" loading={isSaving}>
            {editingTodo ? 'Save Changes' : 'Assign Task'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
