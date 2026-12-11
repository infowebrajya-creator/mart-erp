import { create } from 'zustand';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';

export interface CashDenomCounts {
  d500: number;
  d200: number;
  d100: number;
  d50: number;
  d20: number;
  d10: number;
  other: number;
}

export interface CashSession {
  id: string;
  userId?: string;
  posId: string;
  username: string;
  startedAt: string;
  lastHeartbeatAt?: string;
  endedAt?: string;
  openingDenominations: CashDenomCounts;
  openingCash: number;
  closingDenominations?: CashDenomCounts & { nonCashSales: number };
  closingCash?: number;
  totalSales?: number;
  status: 'active' | 'closed';
}

export const EMPTY_DENOMS: CashDenomCounts = {
  d500: 0,
  d200: 0,
  d100: 0,
  d50: 0,
  d20: 0,
  d10: 0,
  other: 0,
};

export function calcDenomTotal(d: CashDenomCounts): { noteCount: number; amount: number } {
  const noteCount = d.d500 + d.d200 + d.d100 + d.d50 + d.d20 + d.d10;
  const amount =
    d.d500 * 500 +
    d.d200 * 200 +
    d.d100 * 100 +
    d.d50 * 50 +
    d.d20 * 20 +
    d.d10 * 10 +
    (d.other || 0);
  return { noteCount, amount };
}

const ACTIVE_KEY_PREFIX = 'webrajya_active_cash_session_';
const HISTORY_KEY_PREFIX = 'webrajya_cash_session_history_';

function toUserKey(userIdOrName?: string | null): string {
  const raw = String(userIdOrName || 'default').trim().toLowerCase();
  return raw.replace(/[^a-z0-9_-]/g, '_') || 'default';
}

function getActiveStorageKey(userKey: string): string {
  return `${ACTIVE_KEY_PREFIX}${userKey}`;
}

function getHistoryStorageKey(userKey: string): string {
  return `${HISTORY_KEY_PREFIX}${userKey}`;
}

function getIdbActiveKey(userKey: string): string {
  return `activeCashSession_${userKey}`;
}

function loadActiveSessionForUser(userKey: string): CashSession | null {
  try {
    const raw = localStorage.getItem(getActiveStorageKey(userKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CashSession;
    return parsed?.status === 'active' ? parsed : null;
  } catch {
    return null;
  }
}

function loadSessionHistoryForUser(userKey: string): CashSession[] {
  try {
    const raw = localStorage.getItem(getHistoryStorageKey(userKey));
    return raw ? (JSON.parse(raw) as CashSession[]) : [];
  } catch {
    return [];
  }
}

function mapRowToCashSession(row: any): CashSession {
  return {
    id: row.id,
    userId: row.user_id,
    posId: row.pos_id || '1',
    username: row.username || 'Biller',
    startedAt: row.started_at,
    lastHeartbeatAt: row.last_heartbeat_at || row.started_at,
    endedAt: row.ended_at || undefined,
    openingDenominations: row.opening_denominations || { ...EMPTY_DENOMS },
    openingCash: Number(row.opening_cash || 0),
    closingDenominations: row.closing_denominations || undefined,
    closingCash: row.closing_cash !== null && row.closing_cash !== undefined ? Number(row.closing_cash) : undefined,
    totalSales: row.total_sales !== null && row.total_sales !== undefined ? Number(row.total_sales) : undefined,
    status: row.status === 'closed' ? 'closed' : 'active',
  };
}

interface CashSessionState {
  activeUserKey: string | null;
  activeSession: CashSession | null;
  sessionHistory: CashSession[];
  sessionConfirmedForLogin: boolean;
  forceNewSessionPrompt: boolean;
  isClosingModalOpen: boolean;

  syncSessionForUser: (user: { id: string; name: string; email?: string } | null) => Promise<void>;
  continueActiveSession: () => void;
  requestNewSession: () => void;
  startNewSession: (username: string, denoms: CashDenomCounts, posId?: string, userId?: string) => void;
  openClosingModal: () => void;
  closeClosingModal: () => void;
  submitAndCloseSession: (closingDenoms: CashDenomCounts & { nonCashSales: number }, totalSales: number) => void;
  resetLoginGate: () => void;
  hydrateFromIndexedDB: (userKey?: string) => Promise<void>;
  touchHeartbeat: () => void;
}

export const useCashSessionStore = create<CashSessionState>((set, get) => ({
  activeUserKey: null,
  activeSession: null,
  sessionHistory: [],
  sessionConfirmedForLogin: false,
  forceNewSessionPrompt: false,
  isClosingModalOpen: false,

  syncSessionForUser: async (user) => {
    if (!user) {
      set({
        activeUserKey: null,
        activeSession: null,
        sessionHistory: [],
        sessionConfirmedForLogin: false,
        forceNewSessionPrompt: false,
        isClosingModalOpen: false,
      });
      return;
    }

    const userKey = toUserKey(user.id || user.name || user.email);
    let localActive = loadActiveSessionForUser(userKey);
    const localHistory = loadSessionHistoryForUser(userKey);

    if (!localActive) {
      try {
        const rec = await db.keyValueSettings.get(getIdbActiveKey(userKey));
        const saved = rec?.value as CashSession | undefined;
        if (saved && saved.status === 'active') {
          localActive = saved;
          localStorage.setItem(getActiveStorageKey(userKey), JSON.stringify(saved));
        }
      } catch { /* ignore */ }
    }

    // Check Supabase for an active session belonging strictly to THIS user
    const client = getSupabaseClient();
    if (client) {
      try {
        const { data: remoteRows } = await client
          .from('cash_sessions')
          .select('*')
          .eq('status', 'active')
          .eq('user_id', user.id)
          .order('started_at', { ascending: false })
          .limit(1);

        if (remoteRows && remoteRows.length > 0) {
          const remoteSess = mapRowToCashSession(remoteRows[0]);
          localActive = remoteSess;
          try {
            localStorage.setItem(getActiveStorageKey(userKey), JSON.stringify(remoteSess));
          } catch { /* ignore */ }
          db.keyValueSettings.put({ key: getIdbActiveKey(userKey), value: remoteSess }).catch(() => {});
        }
      } catch { /* ignore if cash_sessions table not yet migrated */ }
    }

    set({
      activeUserKey: userKey,
      activeSession: localActive,
      sessionHistory: localHistory,
    });
  },

  continueActiveSession: () => {
    set({ sessionConfirmedForLogin: true, forceNewSessionPrompt: false });
  },

  requestNewSession: () => {
    // Archive any previous active session for this user as closed before starting a new one
    const prev = get().activeSession;
    const userKey = get().activeUserKey || toUserKey(prev?.userId || prev?.username);
    if (prev) {
      const endedIso = new Date().toISOString();
      const archived: CashSession = {
        ...prev,
        endedAt: endedIso,
        status: 'closed',
      };
      const nextHistory = [archived, ...get().sessionHistory].slice(0, 50);
      try {
        localStorage.setItem(getHistoryStorageKey(userKey), JSON.stringify(nextHistory));
        localStorage.removeItem(getActiveStorageKey(userKey));
      } catch { /* ignore */ }
      db.keyValueSettings.delete(getIdbActiveKey(userKey)).catch(() => {});

      const client = getSupabaseClient();
      if (client) {
        void Promise.resolve(
          client
            .from('cash_sessions')
            .update({ status: 'closed', ended_at: endedIso, updated_at: endedIso })
            .eq('id', prev.id)
        ).catch(() => {});
      }

      set({ activeSession: null, sessionHistory: nextHistory, forceNewSessionPrompt: true });
    } else {
      set({ forceNewSessionPrompt: true });
    }
  },

  startNewSession: (username, denoms, posId = '1', userId) => {
    const { amount } = calcDenomTotal(denoms);
    const nowIso = new Date().toISOString();
    const userKey = get().activeUserKey || toUserKey(userId || username);
    const session: CashSession = {
      id: 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      userId: userId || userKey,
      posId,
      username: username || 'Biller',
      startedAt: nowIso,
      lastHeartbeatAt: nowIso,
      openingDenominations: { ...denoms },
      openingCash: amount,
      status: 'active',
    };
    try {
      localStorage.setItem(getActiveStorageKey(userKey), JSON.stringify(session));
    } catch { /* ignore */ }
    db.keyValueSettings.put({ key: getIdbActiveKey(userKey), value: session }).catch(() => {});

    const client = getSupabaseClient();
    if (client) {
      void Promise.resolve(
        client.from('cash_sessions').upsert({
          id: session.id,
          user_id: session.userId,
          username: session.username,
          pos_id: session.posId,
          started_at: session.startedAt,
          last_heartbeat_at: session.lastHeartbeatAt,
          opening_denominations: session.openingDenominations,
          opening_cash: session.openingCash,
          status: 'active',
          updated_at: nowIso,
        })
      ).catch(() => {});
    }

    set({
      activeUserKey: userKey,
      activeSession: session,
      sessionConfirmedForLogin: true,
      forceNewSessionPrompt: false,
    });
  },

  openClosingModal: () => set({ isClosingModalOpen: true }),
  closeClosingModal: () => set({ isClosingModalOpen: false }),

  submitAndCloseSession: (closingDenoms, totalSales) => {
    const active = get().activeSession;
    const userKey = get().activeUserKey || toUserKey(active?.userId || active?.username);
    const { amount: countedCash } = calcDenomTotal(closingDenoms);
    if (active) {
      const endedIso = new Date().toISOString();
      const closed: CashSession = {
        ...active,
        endedAt: endedIso,
        closingDenominations: { ...closingDenoms },
        closingCash: countedCash,
        totalSales,
        status: 'closed',
      };
      const nextHistory = [closed, ...get().sessionHistory].slice(0, 50);
      try {
        localStorage.setItem(getHistoryStorageKey(userKey), JSON.stringify(nextHistory));
        localStorage.removeItem(getActiveStorageKey(userKey));
      } catch { /* ignore */ }
      db.keyValueSettings.delete(getIdbActiveKey(userKey)).catch(() => {});

      const client = getSupabaseClient();
      if (client) {
        void Promise.resolve(
          client.rpc('close_cash_session_atomic', {
            p_session_id: active.id,
            p_closing_denominations: closed.closingDenominations,
            p_closing_cash: countedCash,
            p_client_total_sales: totalSales,
          })
        ).then(({ error }) => {
          if (error) {
            // Fallback to direct update if RPC migration 15 hasn't been run yet
            return client
              .from('cash_sessions')
              .update({
                status: 'closed',
                ended_at: endedIso,
                closing_denominations: closed.closingDenominations,
                closing_cash: countedCash,
                total_sales: totalSales,
                updated_at: endedIso,
              })
              .eq('id', active.id);
          }
          return null;
        }).catch(() => {});
      }

      set({
        activeSession: null,
        sessionHistory: nextHistory,
        sessionConfirmedForLogin: false,
        isClosingModalOpen: false,
        forceNewSessionPrompt: false,
      });
    } else {
      try {
        localStorage.removeItem(getActiveStorageKey(userKey));
      } catch { /* ignore */ }
      set({
        activeSession: null,
        sessionConfirmedForLogin: false,
        isClosingModalOpen: false,
        forceNewSessionPrompt: false,
      });
    }
  },

  resetLoginGate: () => {
    set({ sessionConfirmedForLogin: false, forceNewSessionPrompt: false, isClosingModalOpen: false });
  },

  hydrateFromIndexedDB: async (explicitUserKey?: string) => {
    const userKey = explicitUserKey || get().activeUserKey;
    if (!userKey || get().activeSession) return;
    try {
      const rec = await db.keyValueSettings.get(getIdbActiveKey(userKey));
      const saved = rec?.value as CashSession | undefined;
      if (saved && saved.status === 'active') {
        localStorage.setItem(getActiveStorageKey(userKey), JSON.stringify(saved));
        set({ activeSession: saved });
      }
    } catch { /* ignore */ }
  },

  touchHeartbeat: () => {
    const active = get().activeSession;
    if (!active || active.status !== 'active') return;
    const userKey = get().activeUserKey || toUserKey(active.userId || active.username);
    const nowIso = new Date().toISOString();
    const updated: CashSession = { ...active, lastHeartbeatAt: nowIso };
    try {
      localStorage.setItem(getActiveStorageKey(userKey), JSON.stringify(updated));
    } catch { /* ignore */ }
    db.keyValueSettings.put({ key: getIdbActiveKey(userKey), value: updated }).catch(() => {});

    const client = getSupabaseClient();
    if (client) {
      void Promise.resolve(
        client
          .from('cash_sessions')
          .update({ last_heartbeat_at: nowIso, updated_at: nowIso })
          .eq('id', active.id)
      ).catch(() => {});
    }

    set({ activeSession: updated });
  },
}));
