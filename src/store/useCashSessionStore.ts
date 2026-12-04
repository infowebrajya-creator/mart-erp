import { create } from 'zustand';
import { db } from '../lib/db';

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

const ACTIVE_KEY = 'webrajya_active_cash_session';
const HISTORY_KEY = 'webrajya_cash_session_history';

function loadActiveSession(): CashSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CashSession;
    return parsed?.status === 'active' ? parsed : null;
  } catch {
    return null;
  }
}

function loadSessionHistory(): CashSession[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as CashSession[]) : [];
  } catch {
    return [];
  }
}

interface CashSessionState {
  activeSession: CashSession | null;
  sessionHistory: CashSession[];
  sessionConfirmedForLogin: boolean;
  forceNewSessionPrompt: boolean;
  isClosingModalOpen: boolean;

  continueActiveSession: () => void;
  requestNewSession: () => void;
  startNewSession: (username: string, denoms: CashDenomCounts, posId?: string) => void;
  openClosingModal: () => void;
  closeClosingModal: () => void;
  submitAndCloseSession: (closingDenoms: CashDenomCounts & { nonCashSales: number }, totalSales: number) => void;
  resetLoginGate: () => void;
  hydrateFromIndexedDB: () => Promise<void>;
  touchHeartbeat: () => void;
}

export const useCashSessionStore = create<CashSessionState>((set, get) => ({
  activeSession: loadActiveSession(),
  sessionHistory: loadSessionHistory(),
  sessionConfirmedForLogin: false,
  forceNewSessionPrompt: false,
  isClosingModalOpen: false,

  continueActiveSession: () => {
    set({ sessionConfirmedForLogin: true, forceNewSessionPrompt: false });
  },

  requestNewSession: () => {
    // Archive any previous active session as closed before starting a new one
    const prev = get().activeSession;
    if (prev) {
      const archived: CashSession = {
        ...prev,
        endedAt: new Date().toISOString(),
        status: 'closed',
      };
      const nextHistory = [archived, ...get().sessionHistory].slice(0, 50);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
        localStorage.removeItem(ACTIVE_KEY);
      } catch { /* ignore */ }
      db.keyValueSettings.delete('activeCashSession').catch(() => {});
      set({ activeSession: null, sessionHistory: nextHistory, forceNewSessionPrompt: true });
    } else {
      set({ forceNewSessionPrompt: true });
    }
  },

  startNewSession: (username, denoms, posId = '1') => {
    const { amount } = calcDenomTotal(denoms);
    const nowIso = new Date().toISOString();
    const session: CashSession = {
      id: 'sess_' + Date.now(),
      posId,
      username: username || 'Biller',
      startedAt: nowIso,
      lastHeartbeatAt: nowIso,
      openingDenominations: { ...denoms },
      openingCash: amount,
      status: 'active',
    };
    try {
      localStorage.setItem(ACTIVE_KEY, JSON.stringify(session));
    } catch { /* ignore */ }
    db.keyValueSettings.put({ key: 'activeCashSession', value: session }).catch(() => {});
    set({
      activeSession: session,
      sessionConfirmedForLogin: true,
      forceNewSessionPrompt: false,
    });
  },

  openClosingModal: () => set({ isClosingModalOpen: true }),
  closeClosingModal: () => set({ isClosingModalOpen: false }),

  submitAndCloseSession: (closingDenoms, totalSales) => {
    const active = get().activeSession;
    const { amount: countedCash } = calcDenomTotal(closingDenoms);
    if (active) {
      const closed: CashSession = {
        ...active,
        endedAt: new Date().toISOString(),
        closingDenominations: { ...closingDenoms },
        closingCash: countedCash,
        totalSales,
        status: 'closed',
      };
      const nextHistory = [closed, ...get().sessionHistory].slice(0, 50);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
        localStorage.removeItem(ACTIVE_KEY);
      } catch { /* ignore */ }
      db.keyValueSettings.delete('activeCashSession').catch(() => {});
      set({
        activeSession: null,
        sessionHistory: nextHistory,
        sessionConfirmedForLogin: false,
        isClosingModalOpen: false,
        forceNewSessionPrompt: false,
      });
    } else {
      try {
        localStorage.removeItem(ACTIVE_KEY);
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

  hydrateFromIndexedDB: async () => {
    if (get().activeSession) return;
    try {
      const rec = await db.keyValueSettings.get('activeCashSession');
      const saved = rec?.value as CashSession | undefined;
      if (saved && saved.status === 'active') {
        localStorage.setItem(ACTIVE_KEY, JSON.stringify(saved));
        set({ activeSession: saved });
      }
    } catch { /* ignore */ }
  },

  touchHeartbeat: () => {
    const active = get().activeSession;
    if (!active || active.status !== 'active') return;
    const updated: CashSession = { ...active, lastHeartbeatAt: new Date().toISOString() };
    try {
      localStorage.setItem(ACTIVE_KEY, JSON.stringify(updated));
    } catch { /* ignore */ }
    db.keyValueSettings.put({ key: 'activeCashSession', value: updated }).catch(() => {});
    set({ activeSession: updated });
  },
}));
