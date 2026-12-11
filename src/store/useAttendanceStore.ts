import { create } from 'zustand';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import type { AttendanceStatus, StaffAttendance } from '../types';

function mapRowToAttendance(row: any): StaffAttendance {
  return {
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff_name,
    date: row.attendance_date,
    status: (row.status || 'present') as AttendanceStatus,
    shiftStart: row.shift_start || undefined,
    shiftEnd: row.shift_end || undefined,
    notes: row.notes || '',
    markedBy: row.marked_by || undefined,
    updatedAt: row.updated_at || new Date().toISOString(),
    synced: true,
  };
}

interface AttendanceState {
  records: StaffAttendance[];
  isLoading: boolean;
  loadMonthAttendance: (yearMonth: string) => Promise<void>; // e.g. '2026-12'
  markAttendance: (input: {
    staffId: string;
    staffName: string;
    date: string;
    status: AttendanceStatus;
    shiftStart?: string;
    shiftEnd?: string;
    notes?: string;
    markedBy?: string;
  }) => Promise<StaffAttendance>;
  clearAttendance: (staffId: string, date: string) => Promise<void>;
}

export const useAttendanceStore = create<AttendanceState>((set, get) => ({
  records: [],
  isLoading: false,

  loadMonthAttendance: async (yearMonth) => {
    set({ isLoading: true });
    try {
      const localAll = await db.staffAttendance.toArray();
      const filteredLocal = localAll.filter((r) => r.date.startsWith(yearMonth));
      set({ records: filteredLocal });

      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client
          .from('staff_attendance')
          .select('*')
          .like('attendance_date', `${yearMonth}%`);
        if (!error && Array.isArray(data)) {
          const remote = data.map(mapRowToAttendance);
          await db.staffAttendance.bulkPut(remote);
          const merged = (await db.staffAttendance.toArray()).filter((r) => r.date.startsWith(yearMonth));
          set({ records: merged });
        }
      }
    } catch {
      // Offline / table not yet created: keep local Dexie data
    } finally {
      set({ isLoading: false });
    }
  },

  markAttendance: async (input) => {
    const id = `${input.staffId}_${input.date}`;
    const record: StaffAttendance = {
      id,
      staffId: input.staffId,
      staffName: input.staffName,
      date: input.date,
      status: input.status,
      shiftStart: input.shiftStart,
      shiftEnd: input.shiftEnd,
      notes: input.notes?.trim() || '',
      markedBy: input.markedBy,
      updatedAt: new Date().toISOString(),
      synced: false,
    };

    await db.staffAttendance.put(record);
    const existing = get().records.filter((r) => r.id !== id);
    set({ records: [...existing, record] });

    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from('staff_attendance').upsert(
        {
          id: record.id,
          staff_id: record.staffId,
          staff_name: record.staffName,
          attendance_date: record.date,
          status: record.status,
          shift_start: record.shiftStart || null,
          shift_end: record.shiftEnd || null,
          notes: record.notes || '',
          marked_by: record.markedBy || null,
          updated_at: record.updatedAt,
        },
        { onConflict: 'staff_id,attendance_date' }
      );
      if (!error) {
        const syncedRec = { ...record, synced: true };
        await db.staffAttendance.put(syncedRec);
        set({ records: get().records.map((r) => (r.id === id ? syncedRec : r)) });
        return syncedRec;
      }
    }
    return record;
  },

  clearAttendance: async (staffId, date) => {
    const id = `${staffId}_${date}`;
    await db.staffAttendance.delete(id);
    set({ records: get().records.filter((r) => r.id !== id) });
    const client = getSupabaseClient();
    if (client) {
      await client.from('staff_attendance').delete().eq('id', id);
    }
  },
}));
