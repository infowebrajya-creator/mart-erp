import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare, Square, Plus, Download, Trash2, Edit2, Search,
  FileText, MoreHorizontal, ListTodo, CheckCircle2, Circle
} from 'lucide-react';
import { useTodoStore, type TodoCategory, type TodoItem, type TodoPriority } from '../../store/useTodoStore';
import { Button } from '../common/Button';
import { Card } from '../common/Card';
import { Input } from '../common/Input';
import { Modal } from '../common/Modal';
import {
  IosLargeTitleBar,
  IosInsetGroup,
  IosListRow,
  IosSegmentedControl,
  IosSearchField,
  IosBottomSheet,
  IosActionMenu,
  IosEmptyState,
} from '../ios';

interface TodoSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const TodoSection: React.FC<TodoSectionProps> = ({ onToast }) => {
  const { todos, loadTodos, addTodo, toggleTodo, updateTodo, deleteTodo, clearCompleted } = useTodoStore();

  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick add form (desktop) & modal/sheet form (mobile + edit)
  const [quickTitle, setQuickTitle] = useState('');
  const [quickCategory, setQuickCategory] = useState<TodoCategory>('General');
  const [quickPriority, setQuickPriority] = useState<TodoPriority>('normal');
  const [quickDueDate, setQuickDueDate] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState<TodoItem | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formCategory, setFormCategory] = useState<TodoCategory>('General');
  const [formPriority, setFormPriority] = useState<TodoPriority>('normal');
  const [formDueDate, setFormDueDate] = useState('');

  const [mobileMoreMenuOpen, setMobileMoreMenuOpen] = useState(false);
  const [mobileSelectedTodo, setMobileSelectedTodo] = useState<TodoItem | null>(null);

  useEffect(() => {
    void loadTodos();
  }, [loadTodos]);

  const pendingCount = useMemo(() => todos.filter((t) => !t.completed).length, [todos]);
  const completedCount = useMemo(() => todos.filter((t) => t.completed).length, [todos]);

  const filteredTodos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return todos.filter((t) => {
      if (filter === 'pending' && t.completed) return false;
      if (filter === 'completed' && !t.completed) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [todos, filter, searchQuery]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    await addTodo({
      title: quickTitle,
      category: quickCategory,
      priority: quickPriority,
      dueDate: quickDueDate || undefined,
    });
    setQuickTitle('');
    setQuickDueDate('');
    onToast('success', 'Task Added', 'Added to your To-Do list.');
  };

  const openNewForm = () => {
    setEditingTodo(null);
    setFormTitle('');
    setFormNotes('');
    setFormCategory('General');
    setFormPriority('normal');
    setFormDueDate('');
    setIsFormOpen(true);
  };

  const openEditForm = (todo: TodoItem) => {
    setEditingTodo(todo);
    setFormTitle(todo.title);
    setFormNotes(todo.notes || '');
    setFormCategory(todo.category);
    setFormPriority(todo.priority);
    setFormDueDate(todo.dueDate || '');
    setIsFormOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      onToast('error', 'Title Required', 'Please enter a task title.');
      return;
    }
    if (editingTodo) {
      await updateTodo(editingTodo.id, {
        title: formTitle,
        notes: formNotes,
        category: formCategory,
        priority: formPriority,
        dueDate: formDueDate || undefined,
      });
      onToast('success', 'Task Updated', 'Your task has been updated.');
    } else {
      await addTodo({
        title: formTitle,
        notes: formNotes,
        category: formCategory,
        priority: formPriority,
        dueDate: formDueDate || undefined,
      });
      onToast('success', 'Task Added', 'Added to your To-Do list.');
    }
    setIsFormOpen(false);
  };

  const downloadCsv = () => {
    const rows = filteredTodos;
    if (rows.length === 0) {
      onToast('info', 'Nothing to Download', 'Add at least one task first.');
      return;
    }
    const headers = ['Status', 'Title', 'Notes', 'Category', 'Priority', 'Due Date', 'Created At', 'Completed At'];
    const csvRows = rows.map((t) => [
      t.completed ? 'Completed' : 'Pending',
      `"${t.title.replace(/"/g, '""')}"`,
      `"${(t.notes || '').replace(/"/g, '""')}"`,
      t.category,
      t.priority,
      t.dueDate || '',
      t.createdAt.slice(0, 10),
      t.completedAt ? t.completedAt.slice(0, 10) : '',
    ]);
    const csv = [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `todo-list-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('success', 'CSV Downloaded', `Exported ${rows.length} task(s).`);
  };

  const downloadChecklist = () => {
    const rows = filteredTodos;
    if (rows.length === 0) {
      onToast('info', 'Nothing to Download', 'Add at least one task first.');
      return;
    }
    const lines = [
      `TO-DO CHECKLIST (${new Date().toLocaleDateString('en-IN')})`,
      `Pending: ${pendingCount} | Completed: ${completedCount}`,
      '----------------------------------------',
      ...rows.map((t) => {
        const mark = t.completed ? '[✓]' : '[ ]';
        const meta = [t.category, t.priority !== 'normal' ? t.priority.toUpperCase() : '', t.dueDate ? `Due: ${t.dueDate}` : '']
          .filter(Boolean)
          .join(' • ');
        return `${mark} ${t.title}${meta ? ` (${meta})` : ''}${t.notes ? `\n    Note: ${t.notes}` : ''}`;
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `todo-checklist-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('success', 'Checklist Downloaded', `Saved ${rows.length} task(s) as checklist.`);
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-4.5rem)] gap-3 font-sans text-[#10213F] pb-24 md:pb-4">
      {/* ===================================================================== */}
      {/* MOBILE iOS 27 VIEW (< 768px)                                          */}
      {/* ===================================================================== */}
      <div className="md:hidden space-y-4">
        <IosLargeTitleBar
          title="To-Do"
          leadingAction={
            <button
              type="button"
              onClick={() => setMobileMoreMenuOpen(true)}
              aria-label="To-Do options"
              className="w-11 h-11 rounded-full bg-[rgba(118,118,128,0.12)] text-[#0066CC] flex items-center justify-center cursor-pointer"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>
          }
          trailingActions={
            <button
              type="button"
              onClick={openNewForm}
              aria-label="Add task"
              className="w-11 h-11 rounded-full bg-[#0066CC] text-white flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>
          }
        >
          <IosSearchField value={searchQuery} onChange={setSearchQuery} placeholder="Search tasks" />
          <IosSegmentedControl
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: `All (${todos.length})` },
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'completed', label: `Done (${completedCount})` },
            ]}
          />
        </IosLargeTitleBar>

        {filteredTodos.length === 0 ? (
          <IosEmptyState
            icon={<ListTodo className="w-6 h-6" />}
            title={todos.length === 0 ? 'No tasks yet' : 'No matching tasks'}
            description="Tap + to add tasks, mark them complete with a tick, or download your list."
            actionLabel="Add task"
            onAction={openNewForm}
          />
        ) : (
          <IosInsetGroup header={`${filteredTodos.length} tasks`}>
            {filteredTodos.map((t) => (
              <IosListRow
                key={t.id}
                leading={
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleTodo(t.id);
                    }}
                    aria-label={t.completed ? 'Unmark as pending' : 'Mark as completed'}
                    className="w-11 h-11 -ml-2 flex items-center justify-center cursor-pointer"
                  >
                    {t.completed ? (
                      <CheckCircle2 className="w-6 h-6 text-[#15803D]" />
                    ) : (
                      <Circle className="w-6 h-6 text-[#94A3B8]" />
                    )}
                  </button>
                }
                title={
                  <span className={t.completed ? 'line-through text-[rgba(60,60,67,0.5)]' : 'text-black'}>
                    {t.title}
                  </span>
                }
                subtitle={[t.category, t.priority === 'high' ? 'High priority' : '', t.dueDate ? `Due ${t.dueDate}` : '']
                  .filter(Boolean)
                  .join(' · ')}
                showChevron
                onClick={() => setMobileSelectedTodo(t)}
              />
            ))}
          </IosInsetGroup>
        )}
      </div>

      {/* Mobile Task Sheet */}
      {mobileSelectedTodo && (
        <IosBottomSheet
          isOpen={Boolean(mobileSelectedTodo)}
          onClose={() => setMobileSelectedTodo(null)}
          title={mobileSelectedTodo.title}
          subtitle={`${mobileSelectedTodo.category}${mobileSelectedTodo.dueDate ? ` · Due ${mobileSelectedTodo.dueDate}` : ''}`}
          detent="auto"
        >
          <div className="space-y-4">
            <IosInsetGroup>
              <IosListRow
                title={mobileSelectedTodo.completed ? 'Unmark (move to Pending)' : 'Mark as Completed'}
                leading={
                  mobileSelectedTodo.completed ? (
                    <Circle className="w-5 h-5 text-[#0066CC]" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-[#15803D]" />
                  )
                }
                onClick={() => {
                  void toggleTodo(mobileSelectedTodo.id);
                  setMobileSelectedTodo(null);
                }}
              />
              <IosListRow
                title="Edit task"
                leading={<Edit2 className="w-5 h-5 text-[#0066CC]" />}
                showChevron
                onClick={() => {
                  const target = mobileSelectedTodo;
                  setMobileSelectedTodo(null);
                  openEditForm(target);
                }}
              />
            </IosInsetGroup>
            <IosInsetGroup>
              <IosListRow
                title="Delete task"
                destructive
                onClick={() => {
                  void deleteTodo(mobileSelectedTodo.id);
                  setMobileSelectedTodo(null);
                }}
              />
            </IosInsetGroup>
          </div>
        </IosBottomSheet>
      )}

      {/* Mobile Action Menu */}
      <IosActionMenu
        isOpen={mobileMoreMenuOpen}
        onClose={() => setMobileMoreMenuOpen(false)}
        title="To-Do options"
        items={[
          {
            id: 'dl-csv',
            label: 'Download CSV',
            subtitle: 'Open in Excel or Google Sheets',
            icon: <Download className="w-5 h-5" />,
            onSelect: downloadCsv,
          },
          {
            id: 'dl-txt',
            label: 'Download checklist (.txt)',
            subtitle: 'Printable plain-text tickmark list',
            icon: <FileText className="w-5 h-5" />,
            onSelect: downloadChecklist,
          },
          ...(completedCount > 0
            ? [
                {
                  id: 'clear-done',
                  label: `Clear completed (${completedCount})`,
                  destructive: true,
                  icon: <Trash2 className="w-5 h-5" />,
                  onSelect: () => {
                    void clearCompleted();
                  },
                },
              ]
            : []),
        ]}
      />

      {/* ===================================================================== */}
      {/* DESKTOP & TABLET VIEW (>= 768px)                                      */}
      {/* ===================================================================== */}
      <Card padding="md" className="hidden md:flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#10213F] tracking-tight flex items-center gap-2">
            <span>To-Do List</span>
            <span className="text-xs font-mono tabular-nums font-normal text-[#64748B]">
              ({pendingCount} pending · {completedCount} completed)
            </span>
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Track daily store tasks, tickmark completed items, unmark anytime, and download your list
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={downloadChecklist}
            leftIcon={<FileText className="w-3.5 h-3.5 text-[#64748B]" />}
          >
            Download Checklist
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={downloadCsv}
            leftIcon={<Download className="w-3.5 h-3.5 text-[#64748B]" />}
          >
            Download CSV
          </Button>
          {completedCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void clearCompleted()}
              leftIcon={<Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />}
              className="text-[#DC2626]"
            >
              Clear Done ({completedCount})
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={openNewForm} leftIcon={<Plus className="w-3.5 h-3.5" />}>
            Add Task
          </Button>
        </div>
      </Card>

      {/* Quick Add & Filter Bar (Desktop) */}
      <Card padding="sm" className="hidden md:block space-y-2.5">
        <form onSubmit={handleQuickAdd} className="grid grid-cols-12 gap-2 items-center">
          <div className="col-span-5">
            <Input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Write a new task (e.g. Order Amul milk, Check GST bill)..."
            />
          </div>
          <div className="col-span-2">
            <select
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value as TodoCategory)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            >
              <option value="General">General</option>
              <option value="Stock">Stock</option>
              <option value="Vendor">Vendor</option>
              <option value="Billing">Billing</option>
            </select>
          </div>
          <div className="col-span-2">
            <select
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value as TodoPriority)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            >
              <option value="normal">Normal Priority</option>
              <option value="high">High Priority</option>
              <option value="low">Low Priority</option>
            </select>
          </div>
          <div className="col-span-2">
            <input
              type="date"
              value={quickDueDate}
              onChange={(e) => setQuickDueDate(e.target.value)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            />
          </div>
          <div className="col-span-1">
            <Button type="submit" variant="primary" size="md" fullWidth>
              Add
            </Button>
          </div>
        </form>

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#F1F5F9]">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: `All (${todos.length})` },
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'completed', label: `Completed (${completedCount})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                  filter === tab.id
                    ? 'bg-[#2161E8] text-white'
                    : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0] hover:text-[#10213F]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="w-64">
            <Input
              type="text"
              inputSize="sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              leftIcon={<Search className="w-3.5 h-3.5" />}
            />
          </div>
        </div>
      </Card>

      {/* Task List (Desktop) */}
      <Card padding="none" className="hidden md:block overflow-hidden">
        {filteredTodos.length === 0 ? (
          <div className="py-14 text-center text-xs text-[#64748B]">
            <ListTodo className="w-9 h-9 mx-auto mb-2 text-[#94A3B8]" />
            <div className="font-semibold text-[#10213F]">No tasks found</div>
            <p className="mt-1">Add a task above to get started.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {filteredTodos.map((t) => (
              <div
                key={t.id}
                className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors ${
                  t.completed ? 'bg-[#F8FAFC]/60' : 'bg-white'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => void toggleTodo(t.id)}
                    title={t.completed ? 'Unmark as pending' : 'Tickmark as completed'}
                    className="mt-0.5 text-[#2161E8] cursor-pointer shrink-0"
                  >
                    {t.completed ? (
                      <CheckSquare className="w-5 h-5 text-[#15803D]" />
                    ) : (
                      <Square className="w-5 h-5 text-[#94A3B8] hover:text-[#2161E8]" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium ${
                        t.completed ? 'line-through text-[#94A3B8]' : 'text-[#10213F]'
                      }`}
                    >
                      {t.title}
                    </div>
                    {t.notes && (
                      <div className="text-xs text-[#64748B] mt-0.5">{t.notes}</div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[#64748B]">
                      <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                        {t.category}
                      </span>
                      {t.priority === 'high' && (
                        <span className="px-2 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200">
                          High priority
                        </span>
                      )}
                      {t.dueDate && <span>Due: {t.dueDate}</span>}
                      {t.completed && t.completedAt && (
                        <span className="text-[#15803D]">
                          Completed {t.completedAt.slice(0, 10)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => void toggleTodo(t.id)}
                  >
                    {t.completed ? 'Unmark' : 'Mark Done'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => openEditForm(t)}
                    className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#2161E8] hover:bg-[#EFF6FF] cursor-pointer"
                    title="Edit task"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteTodo(t.id)}
                    className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                    title="Delete task"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Add / Edit Task Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingTodo ? 'Edit Task' : 'Add New Task'}
        maxWidth="md"
      >
        <form onSubmit={handleSaveForm} className="space-y-3 text-xs">
          <Input
            label="Task Title *"
            type="text"
            required
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            placeholder="e.g. Follow up with Nonstop Distributors"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">Category</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as TodoCategory)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
              >
                <option value="General">General</option>
                <option value="Stock">Stock</option>
                <option value="Vendor">Vendor</option>
                <option value="Billing">Billing</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1">Priority</label>
              <select
                value={formPriority}
                onChange={(e) => setFormPriority(e.target.value as TodoPriority)}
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
              value={formDueDate}
              onChange={(e) => setFormDueDate(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Notes (Optional)</label>
            <textarea
              rows={3}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Extra details..."
              className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-[13px] text-[#10213F] placeholder-[#94A3B8] focus:outline-none focus:border-[#2161E8]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <Button variant="outline" size="md" onClick={() => setIsFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md">
              {editingTodo ? 'Save Changes' : 'Add Task'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
