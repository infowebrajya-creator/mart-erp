import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X, Check } from 'lucide-react';
import { useAttendanceStore } from '../../store/useAttendanceStore';
import { useStaffStore } from '../../store/useStaffStore';
import { useAuthStore } from '../../store/useAuthStore';
import type { AttendanceStatus, StaffAttendance } from '../../types';

interface EmployeeCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const STATUS_META: Record<AttendanceStatus, { short: string; label: string; badge: string }> = {
  present: { short: 'P', label: 'Present', badge: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  half_day: { short: 'H', label: 'Half Day', badge: 'bg-amber-100 text-amber-800 border-amber-300' },
  absent: { short: 'A', label: 'Absent', badge: 'bg-rose-100 text-rose-800 border-rose-300' },
  leave: { short: 'L', label: 'Leave', badge: 'bg-sky-100 text-sky-800 border-sky-300' },
  week_off: { short: 'W', label: 'Week Off', badge: 'bg-slate-100 text-slate-600 border-slate-300' },
};

export const EmployeeCalendarModal: React.FC<EmployeeCalendarModalProps> = ({
  isOpen,
  onClose,
  onToast,
}) => {
  const { user } = useAuthStore();
  const { staff, loadStaff } = useStaffStore();
  const { records, isLoading, loadMonthAttendance, markAttendance, clearAttendance } = useAttendanceStore();

  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() }; // 0-indexed month
  });

  const [selectedCell, setSelectedCell] = useState<{
    staffId: string;
    staffName: string;
    date: string;
    existing?: StaffAttendance;
  } | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('present');
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('21:00');
  const [notes, setNotes] = useState('');

  const yearMonth = useMemo(() => {
    const m = String(monthCursor.month + 1).padStart(2, '0');
    return `${monthCursor.year}-${m}`;
  }, [monthCursor]);

  const monthLabel = useMemo(() => {
    return new Date(monthCursor.year, monthCursor.month, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
  }, [monthCursor]);

  const daysInMonth = useMemo(() => {
    const count = new Date(monthCursor.year, monthCursor.month + 1, 0).getDate();
    return Array.from({ length: count }, (_, idx) => {
      const dayNum = idx + 1;
      const dateStr = `${yearMonth}-${String(dayNum).padStart(2, '0')}`;
      const weekday = new Date(monthCursor.year, monthCursor.month, dayNum).toLocaleDateString('en-IN', {
        weekday: 'short',
      });
      return { dayNum, dateStr, weekday };
    });
  }, [monthCursor, yearMonth]);

  useEffect(() => {
    if (isOpen) {
      void loadStaff();
      void loadMonthAttendance(yearMonth);
    }
  }, [isOpen, yearMonth, loadStaff, loadMonthAttendance]);

  const staffList = useMemo(() => {
    if (staff.length > 0) return staff.map((s) => ({ id: s.id, name: s.name, role: s.roleLabel || s.role }));
    if (user) return [{ id: user.id, name: (user.name || user.email || 'ADMIN').toUpperCase(), role: user.role }];
    return [];
  }, [staff, user]);

  const recordMap = useMemo(() => {
    const map = new Map<string, StaffAttendance>();
    for (const r of records) {
      map.set(`${r.staffId}_${r.date}`, r);
    }
    return map;
  }, [records]);

  if (!isOpen) return null;

  const openCellEditor = (staffId: string, staffName: string, date: string) => {
    const existing = recordMap.get(`${staffId}_${date}`);
    setSelectedCell({ staffId, staffName, date, existing });
    setEditStatus(existing?.status || 'present');
    setShiftStart(existing?.shiftStart || '09:00');
    setShiftEnd(existing?.shiftEnd || '21:00');
    setNotes(existing?.notes || '');
  };

  const handleSaveCell = async () => {
    if (!selectedCell) return;
    await markAttendance({
      staffId: selectedCell.staffId,
      staffName: selectedCell.staffName,
      date: selectedCell.date,
      status: editStatus,
      shiftStart,
      shiftEnd,
      notes,
      markedBy: user?.name || user?.email || 'Admin',
    });
    onToast('success', 'Attendance Saved', `${selectedCell.staffName} (${selectedCell.date}): ${STATUS_META[editStatus].label}`);
    setSelectedCell(null);
  };

  const handleClearCell = async () => {
    if (!selectedCell) return;
    await clearAttendance(selectedCell.staffId, selectedCell.date);
    onToast('info', 'Attendance Cleared', `${selectedCell.staffName} (${selectedCell.date})`);
    setSelectedCell(null);
  };

  return (
    <div className="fixed inset-0 z-[125] bg-[#0B1830]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-[#DFE6F1] overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#10213F] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-5 h-5 text-[#E5AD45]" />
            <div>
              <h2 className="text-base font-black tracking-tight">Employee Calendar & Attendance</h2>
              <p className="text-[11px] text-slate-300">Click any date cell to mark Present, Half Day, Leave, Absent, or Shift timings</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setMonthCursor((prev) =>
                  prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
                )
              }
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1 rounded-lg bg-white/10 text-xs font-extrabold min-w-[130px] text-center">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={() =>
                setMonthCursor((prev) =>
                  prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
                )
              }
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-2 p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="px-5 py-2 bg-[#F8FAFC] border-b border-[#DFE6F1] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(STATUS_META) as AttendanceStatus[]).map((st) => (
              <span key={st} className={`px-2 py-0.5 rounded border font-bold ${STATUS_META[st].badge}`}>
                {STATUS_META[st].short} = {STATUS_META[st].label}
              </span>
            ))}
          </div>
          {isLoading && <span className="text-[#64748B] font-bold">Syncing...</span>}
        </div>

        {/* Calendar Grid */}
        <div className="flex-1 overflow-auto p-4">
          {staffList.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#64748B]">
              No staff accounts found. Add staff in Settings → Staff & Roles first.
            </div>
          ) : (
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#F1F5F9] text-[#334155]">
                  <th className="sticky left-0 z-10 bg-[#F1F5F9] text-left px-3 py-2 border border-[#CBD5E1] min-w-[150px] font-black">
                    Employee
                  </th>
                  {daysInMonth.map((d) => (
                    <th key={d.dateStr} className="px-1 py-1.5 border border-[#CBD5E1] text-center min-w-[34px]">
                      <div className="font-black text-[#0F172A]">{d.dayNum}</div>
                      <div className="text-[9px] text-[#64748B] font-semibold">{d.weekday}</div>
                    </th>
                  ))}
                  <th className="px-2 py-1.5 border border-[#CBD5E1] text-center bg-emerald-50 text-emerald-900 font-black">P</th>
                  <th className="px-2 py-1.5 border border-[#CBD5E1] text-center bg-amber-50 text-amber-900 font-black">H</th>
                  <th className="px-2 py-1.5 border border-[#CBD5E1] text-center bg-rose-50 text-rose-900 font-black">A/L</th>
                </tr>
              </thead>
              <tbody>
                {staffList.map((emp) => {
                  let pCount = 0;
                  let hCount = 0;
                  let alCount = 0;

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 border border-[#CBD5E1] font-extrabold text-[#10213F]">
                        <div className="truncate max-w-[140px]">{emp.name}</div>
                        <div className="text-[9px] text-[#64748B] uppercase">{emp.role}</div>
                      </td>
                      {daysInMonth.map((d) => {
                        const rec = recordMap.get(`${emp.id}_${d.dateStr}`);
                        if (rec?.status === 'present') pCount++;
                        else if (rec?.status === 'half_day') hCount++;
                        else if (rec?.status === 'absent' || rec?.status === 'leave') alCount++;

                        const meta = rec ? STATUS_META[rec.status] : null;
                        return (
                          <td
                            key={d.dateStr}
                            onClick={() => openCellEditor(emp.id, emp.name, d.dateStr)}
                            className="p-0.5 border border-[#CBD5E1] text-center cursor-pointer hover:bg-blue-50"
                            title={rec ? `${meta?.label}${rec.notes ? ` - ${rec.notes}` : ''}` : 'Click to mark'}
                          >
                            {meta ? (
                              <span className={`inline-block w-6 h-6 leading-6 rounded border font-black text-[10px] ${meta.badge}`}>
                                {meta.short}
                              </span>
                            ) : (
                              <span className="inline-block w-6 h-6 leading-6 text-slate-300">-</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 py-1.5 border border-[#CBD5E1] text-center font-mono font-black text-emerald-700 bg-emerald-50/50">
                        {pCount}
                      </td>
                      <td className="px-2 py-1.5 border border-[#CBD5E1] text-center font-mono font-black text-amber-700 bg-amber-50/50">
                        {hCount}
                      </td>
                      <td className="px-2 py-1.5 border border-[#CBD5E1] text-center font-mono font-black text-rose-700 bg-rose-50/50">
                        {alCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Cell Editor Popover */}
        {selectedCell && (
          <div className="fixed inset-0 z-[130] bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-sm rounded-xl border border-[#DFE6F1] shadow-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                <div>
                  <h3 className="text-sm font-black text-[#10213F]">{selectedCell.staffName}</h3>
                  <p className="text-[11px] text-[#64748B]">{selectedCell.date}</p>
                </div>
                <button type="button" onClick={() => setSelectedCell(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(Object.keys(STATUS_META) as AttendanceStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEditStatus(st)}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-extrabold cursor-pointer ${
                      editStatus === st ? `${STATUS_META[st].badge} ring-2 ring-[#2563EB]` : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {STATUS_META[st].label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-[#64748B] mb-1">Shift Start</label>
                  <input
                    type="time"
                    value={shiftStart}
                    onChange={(e) => setShiftStart(e.target.value)}
                    className="w-full h-8 px-2 border border-slate-300 rounded-lg font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#64748B] mb-1">Shift End</label>
                  <input
                    type="time"
                    value={shiftEnd}
                    onChange={(e) => setShiftEnd(e.target.value)}
                    className="w-full h-8 px-2 border border-slate-300 rounded-lg font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-[#64748B] mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remark (e.g. Late by 15m)"
                  className="w-full h-8 px-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {selectedCell.existing ? (
                  <button
                    type="button"
                    onClick={() => void handleClearCell()}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                  >
                    Clear
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveCell()}
                  className="px-4 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" /> Save
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
