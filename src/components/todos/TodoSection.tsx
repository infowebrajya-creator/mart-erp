import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare, Square, Plus, Download, Trash2, Edit2, Search,
  FileText, MoreHorizontal, ListTodo, CheckCircle2, Circle,
  ChevronDown, ChevronRight, User
} from 'lucide-react';
import {
  useTodoStore,
  type TodoCategory,
  type TodoItem,
  type TodoPriority,
} from '../../store/useTodoStore';
import { useStaffStore } from '../../store/useStaffStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Button } from '../common/Button';
import { Card } from '../common/Card';
import { Input } from '../common/Input';
import { TaskFormModal } from './TaskFormModal';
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
  const {
    todos,
    loadTodos,
    addTodo,
    toggleTodo,
    toggleSubtask,
    deleteTodo,
    clearCompleted,
  } = useTodoStore();
  const { staff, loadStaff } = useStaffStore();
  const currentUser = useAuthStore((s) => s.user);
  const isAdminOrManager = currentUser?.role === 'admin' || currentUser?.role === 'manager';

  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all_view');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedTodoIds, setExpandedTodoIds] = useState<Record<string, boolean>>({});

  // Quick add form (desktop)
  const [quickTitle, setQuickTitle] = useState('');
  const [quickCategory, setQuickCategory] = useState<TodoCategory>('General');
  const [quickPriority, setQuickPriority] = useState<TodoPriority>('normal');
  const [quickAssigneeId, setQuickAssigneeId] = useState<string>('all');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState<TodoItem | null>(null);

  const [mobileMoreMenuOpen, setMobileMoreMenuOpen] = useState(false);
  const [mobileSelectedTodoId, setMobileSelectedTodoId] = useState<string | null>(null);

  useEffect(() => {
    void loadTodos();
    void loadStaff();
  }, [loadTodos, loadStaff]);

  const activeStaff = useMemo(() => staff.filter((s) => s.isActive), [staff]);

  // Role-based visibility: Employees see tasks assigned to them or All Staff; Admin/Manager sees all
  const visibleTodos = useMemo(() => {
    if (isAdminOrManager) {
      if (assigneeFilter === 'all_view') return todos;
      return todos.filter((t) => (t.assignedToId || 'all') === assigneeFilter);
    }
    const myId = currentUser?.id;
    const myName = (currentUser?.name || '').trim().toLowerCase();
    return todos.filter((t) => {
      const targetId = t.assignedToId || 'all';
      if (targetId === 'all') return true;
      if (myId && targetId === myId) return true;
      if (myName && (t.assignedToName || '').trim().toLowerCase() === myName) return true;
      return false;
    });
  }, [todos, isAdminOrManager, assigneeFilter, currentUser]);

  const pendingCount = useMemo(() => visibleTodos.filter((t) => !t.completed).length, [visibleTodos]);
  const completedCount = useMemo(() => visibleTodos.filter((t) => t.completed).length, [visibleTodos]);

  const filteredTodos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleTodos.filter((t) => {
      if (filter === 'pending' && t.completed) return false;
      if (filter === 'completed' && !t.completed) return false;
      if (!q) return true;
      const inSubtasks = (t.subtasks || []).some((st) => st.label.toLowerCase().includes(q));
      return (
        t.title.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        (t.assignedToName || '').toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        inSubtasks
      );
    });
  }, [visibleTodos, filter, searchQuery]);

  const mobileSelectedTodo = useMemo(
    () => (mobileSelectedTodoId ? todos.find((t) => t.id === mobileSelectedTodoId) || null : null),
    [mobileSelectedTodoId, todos]
  );

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    const matched = activeStaff.find((s) => s.id === quickAssigneeId);
    await addTodo({
      title: quickTitle,
      category: quickCategory,
      priority: quickPriority,
      assignedToId: quickAssigneeId,
      assignedToName: quickAssigneeId === 'all' ? 'All Staff' : matched?.name || 'Staff',
      assignedBy: currentUser?.name || 'Admin',
    });
    setQuickTitle('');
    onToast('success', 'Task Added', 'Added to your To-Do list.');
  };

  const openNewForm = () => {
    setEditingTodo(null);
    setIsFormOpen(true);
  };

  const openEditForm = (todo: TodoItem) => {
    setEditingTodo(todo);
    setIsFormOpen(true);
  };

  const toggleExpand = (id: string) => {
    setExpandedTodoIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const downloadCsv = () => {
    const rows = filteredTodos;
    if (rows.length === 0) {
      onToast('info', 'Nothing to Download', 'Add at least one task first.');
      return;
    }
    const headers = [
      'Status', 'Title', 'Assigned To', 'Sublist Items', 'Notes',
      'Category', 'Priority', 'Due Date', 'Created At', 'Completed At',
    ];
    const csvRows = rows.map((t) => {
      const sublistSummary = (t.subtasks || [])
        .map((st) => `${st.completed ? '[x]' : '[ ]'} ${st.label}${st.qty ? ` (${st.qty} ${st.unit || 'Pcs'})` : ''}`)
        .join('; ');
      return [
        t.completed ? 'Completed' : 'Pending',
        `"${t.title.replace(/"/g, '""')}"`,
        `"${(t.assignedToName || 'All Staff').replace(/"/g, '""')}"`,
        `"${sublistSummary.replace(/"/g, '""')}"`,
        `"${(t.notes || '').replace(/"/g, '""')}"`,
        t.category,
        t.priority,
        t.dueDate || '',
        t.createdAt.slice(0, 10),
        t.completedAt ? t.completedAt.slice(0, 10) : '',
      ];
    });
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
      ...rows.flatMap((t) => {
        const mark = t.completed ? '[✓]' : '[ ]';
        const meta = [
          t.assignedToName ? `For: ${t.assignedToName}` : '',
          t.category,
          t.priority !== 'normal' ? t.priority.toUpperCase() : '',
          t.dueDate ? `Due: ${t.dueDate}` : '',
        ]
          .filter(Boolean)
          .join(' • ');
        const mainLine = `${mark} ${t.title}${meta ? ` (${meta})` : ''}`;
        const noteLine = t.notes ? [`    Note: ${t.notes}`] : [];
        const subLines = (t.subtasks || []).map(
          (st) => `    ${st.completed ? '[✓]' : '[ ]'} ${st.label}${st.qty ? ` — ${st.qty} ${st.unit || 'Pcs'}` : ''}`
        );
        return [mainLine, ...noteLine, ...subLines];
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
              { id: 'all', label: `All (${visibleTodos.length})` },
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'completed', label: `Done (${completedCount})` },
            ]}
          />
        </IosLargeTitleBar>

        {filteredTodos.length === 0 ? (
          <IosEmptyState
            icon={<ListTodo className="w-6 h-6" />}
            title={visibleTodos.length === 0 ? 'No tasks yet' : 'No matching tasks'}
            description="Tap + to assign tasks with inventory sublists, or tickmark items complete."
            actionLabel="Add task"
            onAction={openNewForm}
          />
        ) : (
          <IosInsetGroup header={`${filteredTodos.length} tasks`}>
            {filteredTodos.map((t) => {
              const subs = t.subtasks || [];
              const doneSubs = subs.filter((s) => s.completed).length;
              return (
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
                  subtitle={[
                    t.assignedToName || 'All Staff',
                    subs.length > 0 ? `${doneSubs}/${subs.length} items` : '',
                    t.dueDate ? `Due ${t.dueDate}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  showChevron
                  onClick={() => setMobileSelectedTodoId(t.id)}
                />
              );
            })}
          </IosInsetGroup>
        )}
      </div>

      {/* Mobile Task & Sublist Sheet */}
      {mobileSelectedTodo && (
        <IosBottomSheet
          isOpen={Boolean(mobileSelectedTodo)}
          onClose={() => setMobileSelectedTodoId(null)}
          title={mobileSelectedTodo.title}
          subtitle={`${mobileSelectedTodo.assignedToName || 'All Staff'} · ${mobileSelectedTodo.category}`}
          detent="large"
        >
          <div className="space-y-4">
            {mobileSelectedTodo.subtasks && mobileSelectedTodo.subtasks.length > 0 && (
              <IosInsetGroup header={`Sublist (${mobileSelectedTodo.subtasks.filter((s) => s.completed).length}/${mobileSelectedTodo.subtasks.length})`}>
                {mobileSelectedTodo.subtasks.map((st) => (
                  <IosListRow
                    key={st.id}
                    leading={
                      st.completed ? (
                        <CheckCircle2 className="w-5 h-5 text-[#15803D]" />
                      ) : (
                        <Circle className="w-5 h-5 text-[#94A3B8]" />
                      )
                    }
                    title={
                      <span className={st.completed ? 'line-through text-[rgba(60,60,67,0.5)]' : 'text-black'}>
                        {st.label}
                      </span>
                    }
                    trailing={
                      st.qty ? (
                        <span className="text-[15px] font-medium text-[rgba(60,60,67,0.68)] tabular-nums">
                          {st.qty} {st.unit || 'Pcs'}
                        </span>
                      ) : undefined
                    }
                    onClick={() => { void toggleSubtask(mobileSelectedTodo.id, st.id); }}
                  />
                ))}
              </IosInsetGroup>
            )}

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
                  setMobileSelectedTodoId(null);
                }}
              />
              <IosListRow
                title="Edit task & sublist"
                leading={<Edit2 className="w-5 h-5 text-[#0066CC]" />}
                showChevron
                onClick={() => {
                  const target = mobileSelectedTodo;
                  setMobileSelectedTodoId(null);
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
                  setMobileSelectedTodoId(null);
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
            <span>{isAdminOrManager ? 'To-Do List & Staff Tasks' : `My Tasks (${currentUser?.name || 'Staff'})`}</span>
            <span className="text-xs font-mono tabular-nums font-normal text-[#64748B]">
              ({pendingCount} pending · {completedCount} completed)
            </span>
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Assign tasks with inventory sublists to employees, tickmark completed items, unmark anytime, and download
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
            Assign Task / Sublist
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
              placeholder="Quick add task (or click Assign Task / Sublist for inventory list)..."
            />
          </div>
          <div className="col-span-2">
            <select
              value={quickAssigneeId}
              onChange={(e) => setQuickAssigneeId(e.target.value)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            >
              <option value="all">All Staff</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <select
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value as TodoCategory)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
            >
              <option value="General">General</option>
              <option value="Stock">Stock / Inventory</option>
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
          <div className="col-span-1">
            <Button type="submit" variant="primary" size="md" fullWidth>
              Add
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#F1F5F9]">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: `All (${visibleTodos.length})` },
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

            {isAdminOrManager && activeStaff.length > 0 && (
              <select
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                className="h-7 px-2.5 ml-2 bg-white border border-[#CBD5E1] rounded-full text-xs text-[#10213F]"
              >
                <option value="all_view">All Employees</option>
                <option value="all">All Staff (Shared)</option>
                {activeStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="w-64">
            <Input
              type="text"
              inputSize="sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks or items..."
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
            <p className="mt-1">Add a task above or click "Assign Task / Sublist".</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {filteredTodos.map((t) => {
              const subs = t.subtasks || [];
              const doneSubs = subs.filter((s) => s.completed).length;
              const isExpanded = subs.length > 0 && (expandedTodoIds[t.id] ?? true);

              return (
                <div
                  key={t.id}
                  className={`px-4 py-3 transition-colors ${
                    t.completed ? 'bg-[#F8FAFC]/60' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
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
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-medium ${
                              t.completed ? 'line-through text-[#94A3B8]' : 'text-[#10213F]'
                            }`}
                          >
                            {t.title}
                          </span>
                          {subs.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleExpand(t.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2161E8] text-[11px] font-medium cursor-pointer"
                            >
                              {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                              <span className="tabular-nums">{doneSubs}/{subs.length} items</span>
                            </button>
                          )}
                        </div>
                        {t.notes && <div className="text-xs text-[#64748B] mt-0.5">{t.notes}</div>}
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-[#64748B]">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F1F5F9] text-[#10213F] font-medium">
                            <User className="w-3 h-3 text-[#64748B]" />
                            {t.assignedToName || 'All Staff'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]">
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
                      <Button variant="outline" size="xs" onClick={() => void toggleTodo(t.id)}>
                        {t.completed ? 'Unmark' : 'Mark Done'}
                      </Button>
                      <button
                        type="button"
                        onClick={() => openEditForm(t)}
                        className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#2161E8] hover:bg-[#EFF6FF] cursor-pointer"
                        title="Edit task & sublist"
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

                  {/* Expandable Sublist */}
                  {isExpanded && subs.length > 0 && (
                    <div className="mt-2.5 ml-8 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
                      {subs.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => void toggleSubtask(t.id, st.id)}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {st.completed ? (
                              <CheckSquare className="w-4 h-4 text-[#15803D] shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-[#94A3B8] shrink-0" />
                            )}
                            <span
                              className={`text-xs truncate ${
                                st.completed ? 'line-through text-[#94A3B8]' : 'text-[#10213F] font-medium'
                              }`}
                            >
                              {st.label}
                            </span>
                          </div>
                          {st.qty && (
                            <span className="text-xs font-mono text-[#475569] tabular-nums shrink-0">
                              {st.qty} {st.unit || 'Pcs'}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <TaskFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        editingTodo={editingTodo}
        onToast={onToast}
      />
    </div>
  );
};
