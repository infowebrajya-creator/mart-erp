import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, LogOut, CheckCircle2, Clock, User, Monitor, Wallet, CreditCard, Banknote, X, Receipt, Plus, Trash2 } from 'lucide-react';
import {
  useCashSessionStore,
  EMPTY_DENOMS,
  calcDenomTotal,
  type CashDenomCounts,
} from '../../store/useCashSessionStore';
import { useSalesStore } from '../../store/useSalesStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useExpenseStore, SHOP_EXPENSE_CATEGORIES } from '../../store/useExpenseStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { db } from '../../lib/db';
import { flushOfflineBuffer, useRealtimeStore } from '../../lib/realtimeSync';
import { exportMasterFullDataExcel } from '../../lib/exportProcessor';
import { formatCurrency } from '../../utils/formatters';
import type { ExpenseCategory } from '../../types';

const DENOM_ROWS: { key: keyof Omit<CashDenomCounts, 'other'>; label: string; value: number }[] = [
  { key: 'd500', label: '₹ 500', value: 500 },
  { key: 'd200', label: '₹ 200', value: 200 },
  { key: 'd100', label: '₹ 100', value: 100 },
  { key: 'd50', label: '₹ 50', value: 50 },
  { key: 'd20', label: '₹ 20', value: 20 },
  { key: 'd10', label: '₹ 10', value: 10 },
];

function formatDuration(startedAtIso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(startedAtIso).getTime());
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hrs = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  return `${days} days, ${hrs} hrs, ${mins} mins`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export const CashSessionFlowModal: React.FC = () => {
  const { isAuthenticated, user, logout } = useAuthStore();
  const { invoices } = useSalesStore();
  const { expenses: allExpenses, loadExpenses, addExpense, removeExpense } = useExpenseStore();
  const { billingSettings, saveBillingSettings } = useSettingsStore();
  const pendingOfflineCount = useRealtimeStore((s) => s.pendingOfflineCount);
  const {
    activeSession,
    sessionConfirmedForLogin,
    forceNewSessionPrompt,
    isClosingModalOpen,
    continueActiveSession,
    requestNewSession,
    startNewSession,
    closeClosingModal,
    submitAndCloseSession,
    syncSessionForUser,
    touchHeartbeat,
  } = useCashSessionStore();

  useEffect(() => {
    if (isAuthenticated && user) {
      void syncSessionForUser(user);
    } else {
      void syncSessionForUser(null);
    }
  }, [isAuthenticated, user, syncSessionForUser]);

  useEffect(() => {
    if (!isAuthenticated || !activeSession || !sessionConfirmedForLogin) return;
    const timer = setInterval(() => {
      touchHeartbeat();
    }, 180_000);
    return () => clearInterval(timer);
  }, [isAuthenticated, activeSession, sessionConfirmedForLogin, touchHeartbeat]);

  const [openDenoms, setOpenDenoms] = useState<CashDenomCounts>({ ...EMPTY_DENOMS });
  const [closeDenoms, setCloseDenoms] = useState<CashDenomCounts>({ ...EMPTY_DENOMS });
  const [nonCashSalesInput, setNonCashSalesInput] = useState<number>(0);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Tea & Refreshments');
  const [expAmount, setExpAmount] = useState<string>('');
  const [expDesc, setExpDesc] = useState<string>('');
  const [expMode, setExpMode] = useState<'cash' | 'upi'>('cash');
  const autoBackupOnLogout = billingSettings?.autoBackupOnLogout === true;
  const [khataLogs, setKhataLogs] = useState<any[]>([]);

  useEffect(() => {
    if (isClosingModalOpen) {
      void loadExpenses();
      void db.auditLogs
        .where('action')
        .equals('CUSTOMER_PAYMENT_RECEIVED')
        .toArray()
        .then(setKhataLogs)
        .catch(() => setKhataLogs([]));
    }
  }, [isClosingModalOpen, loadExpenses]);

  const username = user?.name || user?.email || 'Biller';

  const openTotals = useMemo(() => calcDenomTotal(openDenoms), [openDenoms]);
  const closeTotals = useMemo(() => calcDenomTotal(closeDenoms), [closeDenoms]);

  // Compute sales & payment breakdown for the active session
  const sessionStats = useMemo(() => {
    const startMs = activeSession ? new Date(activeSession.startedAt).getTime() : 0;
    const sessionInvoices = invoices.filter((inv) => {
      if (inv.status === 'cancelled') return false;
      const invMs = inv.createdAt ? new Date(inv.createdAt).getTime() : 0;
      return startMs ? invMs >= startMs : false;
    });

    const byMode: Record<string, { sales: number; bills: number; txns: number }> = {
      CASH: { sales: 0, bills: 0, txns: 0 },
      UPI: { sales: 0, bills: 0, txns: 0 },
      CARD: { sales: 0, bills: 0, txns: 0 },
      CREDIT: { sales: 0, bills: 0, txns: 0 },
    };

    let totalSales = 0;
    let cashSales = 0;
    let creditSales = 0;
    let paidViaWallet = 0;
    let walletAddedTotal = 0;

    for (const inv of sessionInvoices) {
      const amt = Number(inv.netPayable || 0);
      totalSales += amt;

      if (inv.walletUsed && inv.walletUsed > 0) {
        paidViaWallet += inv.walletUsed;
      }
      if (inv.walletAdded && inv.walletAdded > 0) {
        walletAddedTotal += inv.walletAdded;
      }

      const creditDue =
        inv.paymentMode === 'credit'
          ? Math.min(amt, Math.max(0, Number(inv.balanceAmount ?? amt)))
          : Math.min(amt, Math.max(0, Number(inv.balanceAmount || 0)));
      const paidNow = Math.max(0, Number((amt - creditDue).toFixed(2)));

      if (inv.paymentMode === 'split') {
        const cAmt = Number(inv.cashAmount || 0);
        const oAmt = Number(inv.upiAmount || 0);
        if (cAmt > 0) {
          byMode.CASH.sales += cAmt;
          byMode.CASH.bills += 1;
          byMode.CASH.txns += 1;
          cashSales += cAmt;
        }
        if (oAmt > 0) {
          byMode.UPI.sales += oAmt;
          byMode.UPI.bills += 1;
          byMode.UPI.txns += 1;
        }
      } else if (inv.paymentMode === 'upi') {
        if (paidNow > 0) {
          byMode.UPI.sales += paidNow;
          byMode.UPI.bills += 1;
          byMode.UPI.txns += 1;
        }
      } else if (inv.paymentMode === 'card') {
        if (paidNow > 0) {
          byMode.CARD.sales += paidNow;
          byMode.CARD.bills += 1;
          byMode.CARD.txns += 1;
        }
      } else if (inv.paymentMode === 'credit') {
        if (paidNow > 0) {
          const uAmt = Number(inv.upiAmount || 0);
          const cAmt = Number(inv.cashAmount || 0);
          if (uAmt > 0 || cAmt > 0) {
            if (cAmt > 0) {
              byMode.CASH.sales += cAmt;
              byMode.CASH.bills += 1;
              byMode.CASH.txns += 1;
              cashSales += cAmt;
            }
            if (uAmt > 0) {
              byMode.UPI.sales += uAmt;
              byMode.UPI.bills += 1;
              byMode.UPI.txns += 1;
            }
          } else {
            byMode.CASH.sales += paidNow;
            byMode.CASH.bills += 1;
            byMode.CASH.txns += 1;
            cashSales += paidNow;
          }
        }
      } else {
        if (paidNow > 0) {
          byMode.CASH.sales += paidNow;
          byMode.CASH.bills += 1;
          byMode.CASH.txns += 1;
          cashSales += paidNow;
        }
      }

      if (creditDue > 0) {
        byMode.CREDIT.sales += creditDue;
        byMode.CREDIT.bills += 1;
        byMode.CREDIT.txns += 1;
        creditSales += creditDue;
      }
    }

    let khataDuesPaid = 0;
    let khataAdvanceAdded = 0;
    let khataCashIn = 0;
    for (const log of khataLogs) {
      const logMs = log.createdAt ? new Date(log.createdAt).getTime() : 0;
      if (startMs && logMs < startMs) continue;
      const d = log.details || {};
      const amtRec = Number(d.amountReceived || 0);
      const prevBal = Number(d.previousBalance || 0);
      const newBal = Number(d.newBalance || 0);
      const prevWal = Number(d.previousWallet || 0);
      const newWal = Number(d.newWallet || 0);
      const duePaid = Math.max(0, prevBal - newBal);
      const advAdded = Math.max(0, newWal - prevWal);
      khataDuesPaid += duePaid;
      khataAdvanceAdded += advAdded;
      if (d.paymentMode === 'cash') {
        khataCashIn += amtRec;
      }
    }

    walletAddedTotal += khataAdvanceAdded;

    const activeModes = Object.entries(byMode).filter(([, v]) => v.txns > 0);
    const startingCash = activeSession?.openingCash || 0;
    const sessionExpenses = allExpenses.filter((e) => {
      if (activeSession?.id && e.sessionId === activeSession.id) return true;
      const eMs = e.createdAt ? new Date(e.createdAt).getTime() : 0;
      return startMs ? eMs >= startMs : false;
    });
    const cashExpenses = sessionExpenses
      .filter((e) => e.paymentMode !== 'upi')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const totalExpenses = sessionExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const expectedClosing = startingCash + cashSales + khataCashIn - cashExpenses;

    return {
      totalSales,
      cashSales,
      creditSales,
      paidViaWallet,
      walletAddedTotal,
      khataDuesPaid,
      khataCashIn,
      startingCash,
      cashExpenses,
      totalExpenses,
      sessionExpenses,
      expectedClosing,
      activeModes,
    };
  }, [invoices, activeSession, allExpenses, khataLogs]);

  if (!isAuthenticated) return null;

  // 1. LOGOUT FLOW: Mandatory Biller Closing Cash Screen (Img 3)
  if (isClosingModalOpen) {
    return (
      <div className="fixed inset-0 z-[120] bg-[#0B1830]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
        <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-[#DFE6F1] overflow-hidden flex flex-col max-h-[94vh] font-bold">
          {/* Top Bar */}
          <div className="px-5 py-3 bg-[#10213F] text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <Banknote className="w-5 h-5 text-[#E5AD45]" />
              <h2 className="text-base font-black tracking-tight">Biller Closing Cash</h2>
            </div>
            <button
              type="button"
              onClick={closeClosingModal}
              className="p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
              title="Cancel Logout"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 bg-[#F8FAFC]">
            {/* Left: Denomination Counter & Cash Totals */}
            <div className="lg:col-span-5 bg-white border border-[#DFE6F1] rounded-xl p-4 space-y-3">
              <div className="space-y-2">
                {DENOM_ROWS.map((row) => {
                  const count = closeDenoms[row.key];
                  return (
                    <div
                      key={row.key}
                      className="flex items-center justify-between gap-3 bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3 py-1.5"
                    >
                      <span className="text-xs font-black text-[#10213F] w-16">{row.label}</span>
                      <input
                        type="number"
                        min={0}
                        value={count || ''}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          setCloseDenoms((prev) => ({
                            ...prev,
                            [row.key]: Math.max(0, parseInt(e.target.value) || 0),
                          }))
                        }
                        placeholder="0"
                        className="w-24 h-8 px-2 bg-white border border-[#CBD5E1] rounded-md text-center font-mono font-black text-sm text-[#15294D] focus:border-[#2161E8] focus:outline-none"
                      />
                      <span className="text-xs font-mono font-black text-[#15803D] w-20 text-right">
                        ₹{(count * row.value).toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })}

                {/* Other Cash */}
                <div className="flex items-center justify-between gap-3 bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3 py-1.5">
                  <span className="text-xs font-black text-[#10213F] w-16">Other</span>
                  <input
                    type="number"
                    min={0}
                    value={closeDenoms.other || ''}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setCloseDenoms((prev) => ({
                        ...prev,
                        other: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    placeholder="0"
                    className="w-24 h-8 px-2 bg-white border border-[#CBD5E1] rounded-md text-center font-mono font-black text-sm text-[#15294D] focus:border-[#2161E8] focus:outline-none"
                  />
                  <span className="text-xs font-mono font-black text-[#15803D] w-20 text-right">
                    ₹{(closeDenoms.other || 0).toLocaleString('en-IN')}
                  </span>
                </div>

                {/* Non-Cash Sales */}
                <div className="flex items-center justify-between gap-3 bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3 py-1.5">
                  <span className="text-xs font-black text-[#10213F]">Non-Cash Sales</span>
                  <input
                    type="number"
                    min={0}
                    value={nonCashSalesInput || ''}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setNonCashSalesInput(Math.max(0, parseFloat(e.target.value) || 0))}
                    placeholder="0"
                    className="w-24 h-8 px-2 bg-white border border-[#CBD5E1] rounded-md text-center font-mono font-black text-sm text-[#15294D] focus:border-[#2161E8] focus:outline-none"
                  />
                </div>
              </div>

              {/* Totals Summary */}
              <div className="pt-2 border-t border-[#DFE6F1] space-y-1.5 text-xs">
                <div className="flex items-center justify-between px-2">
                  <span className="text-[#475569]">Total Notes / Counted Cash</span>
                  <div className="flex items-center gap-4 font-mono">
                    <span className="text-[#64748B]">{closeTotals.noteCount}</span>
                    <span className="font-black text-[#10213F]">₹{closeTotals.amount.toLocaleString('en-IN')}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between px-2">
                  <span className="text-[#475569]">Starting Cash</span>
                  <span className="font-mono font-black text-[#10213F]">{formatCurrency(sessionStats.startingCash)}</span>
                </div>
                <div className="bg-[#E2E8F0]/70 rounded-lg p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#15294D]">Total Sales</span>
                    <span className="font-mono font-black text-[#15803D]">{formatCurrency(sessionStats.totalSales)}</span>
                  </div>
                  {sessionStats.cashExpenses > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#DC2626]">Shop Expenses (Cash)</span>
                      <span className="font-mono font-black text-[#DC2626]">-{formatCurrency(sessionStats.cashExpenses)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-[#10213F] font-black">Total Closing Amount</span>
                    <span className="font-mono font-black text-sm text-[#10213F]">
                      {formatCurrency(sessionStats.expectedClosing)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Pending Cloud Sync Warning */}
              {pendingOfflineCount > 0 && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                  <span>
                    <strong>{pendingOfflineCount}</strong> offline record(s) pending cloud sync. Will sync on logout.
                  </span>
                  <button
                    type="button"
                    onClick={() => void flushOfflineBuffer()}
                    className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-extrabold cursor-pointer shrink-0"
                  >
                    Sync Now
                  </button>
                </div>
              )}

              {/* Auto Shift Backup Toggle */}
              <label className="flex items-center gap-2 px-2 py-1 text-[11px] font-bold text-[#475569] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoBackupOnLogout}
                  onChange={(e) => {
                    void saveBillingSettings({
                      ...billingSettings,
                      autoBackupOnLogout: e.target.checked,
                    });
                  }}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-[#1D4ED8]"
                />
                <span>Auto-download Full Excel Backup (.xlsx) on Logout</span>
              </label>

              {/* Reset & Submit and Logout */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCloseDenoms({ ...EMPTY_DENOMS });
                    setNonCashSalesInput(0);
                  }}
                  className="py-2.5 rounded-lg border-2 border-[#CBD5E1] bg-white hover:bg-slate-50 text-[#15294D] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await flushOfflineBuffer().catch(() => {});
                    if (autoBackupOnLogout) {
                      await exportMasterFullDataExcel().catch(() => {});
                    }
                    submitAndCloseSession(
                      { ...closeDenoms, nonCashSales: nonCashSalesInput },
                      sessionStats.totalSales
                    );
                    logout();
                  }}
                  className="py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <LogOut className="w-3.5 h-3.5" /> Submit and Logout
                </button>
              </div>
            </div>

            {/* Right: Session Info, Payment Distribution & Wallet Summary */}
            <div className="lg:col-span-7 space-y-4">
              {/* Top Meta Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs text-[#475569] flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5" /> POS ID
                  </span>
                  <span className="text-xs font-black text-[#10213F]">{activeSession?.posId || '1'}</span>
                </div>
                <div className="bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs text-[#475569] flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" /> Username
                  </span>
                  <span className="text-xs font-black text-[#10213F] truncate max-w-[140px]">
                    {activeSession?.username || username}
                  </span>
                </div>
                <div className="bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs text-[#475569]">Session Started At</span>
                  <span className="text-xs font-mono font-black text-[#10213F]">
                    {activeSession ? formatDateTime(activeSession.startedAt) : '—'}
                  </span>
                </div>
                <div className="bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs text-[#475569] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Session Duration
                  </span>
                  <span className="text-xs font-mono font-black text-[#10213F]">
                    {activeSession ? formatDuration(activeSession.startedAt) : '0 days, 0 hrs, 0 mins'}
                  </span>
                </div>
              </div>

              {/* Distribution of Payments (Sales) */}
              <div className="bg-white border border-[#DFE6F1] rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-black text-[#10213F]">Distribution of Payments (Sales)</h3>
                <div className="grid grid-cols-12 gap-3 items-center">
                  <div className="col-span-8 overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#DFE6F1] text-[#64748B]">
                          <th className="py-1.5 pr-2">Payment Mode</th>
                          <th className="py-1.5 px-2 text-right">Total Sales</th>
                          <th className="py-1.5 px-2 text-right">Total Bills</th>
                          <th className="py-1.5 pl-2 text-right">Total Txns</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {sessionStats.activeModes.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-4 text-center text-[#64748B]">
                              No bills recorded in this session yet.
                            </td>
                          </tr>
                        ) : (
                          sessionStats.activeModes.map(([mode, info]) => (
                            <tr key={mode}>
                              <td className="py-2 pr-2 font-black text-[#10213F]">{mode}</td>
                              <td className="py-2 px-2 text-right font-mono font-black text-[#15803D]">
                                ₹{info.sales.toFixed(0)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono">{info.bills}</td>
                              <td className="py-2 pl-2 text-right font-mono">{info.txns}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="col-span-4 flex flex-col items-center justify-center gap-2">
                    <div className="w-20 h-20 rounded-full bg-[#2161E8] flex items-center justify-center text-white text-[11px] font-black shadow-inner">
                      {sessionStats.totalSales > 0 ? '100%' : '₹0'}
                    </div>
                    <div className="text-[11px] text-[#475569] flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#2161E8] inline-block" />
                      <span>Sales</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Customer Wallet (Credit / Debit) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white border border-[#DFE6F1] rounded-xl p-3.5 space-y-1.5">
                  <div className="text-xs font-black text-[#10213F] flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-[#15803D]" /> Customer Wallet (Credit) : {Math.round(sessionStats.walletAddedTotal + sessionStats.khataDuesPaid)}
                  </div>
                  <div className="text-xs text-[#475569]">• Dues Paid: ₹{Math.round(sessionStats.khataDuesPaid)}</div>
                  <div className="text-xs text-[#475569]">• Advance Added: ₹{sessionStats.walletAddedTotal.toFixed(0)}</div>
                </div>
                <div className="bg-white border border-[#DFE6F1] rounded-xl p-3.5 space-y-1.5">
                  <div className="text-xs font-black text-[#10213F] flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-[#DC2626]" /> Customer Wallet (Debit) :{' '}
                    {Math.round(sessionStats.creditSales + sessionStats.paidViaWallet)}
                  </div>
                  <div className="text-xs text-[#475569]">
                    • Credit Sales: ₹{sessionStats.creditSales.toFixed(0)}
                  </div>
                  <div className="text-xs text-[#475569]">
                    • Paid via Wallet: ₹{sessionStats.paidViaWallet.toFixed(0)}
                  </div>
                </div>
              </div>

              {/* Shop Expenses (Note Down Petty Cash / Outflows) */}
              <div className="bg-white border border-[#DFE6F1] rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-[#10213F] flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-[#D97706]" /> Shop Expenses ({sessionStats.sessionExpenses.length})
                  </h3>
                  <span className="text-xs font-mono font-black text-[#DC2626]">
                    Total: ₹{sessionStats.totalExpenses.toFixed(0)}
                  </span>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const amt = parseFloat(expAmount);
                    if (!amt || amt <= 0) return;
                    await addExpense({
                      category: expCategory,
                      amount: amt,
                      description: expDesc,
                      paymentMode: expMode,
                      sessionId: activeSession?.id,
                      staffId: user?.id,
                      staffName: username,
                    });
                    setExpAmount('');
                    setExpDesc('');
                  }}
                  className="grid grid-cols-12 gap-1.5"
                >
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                    className="col-span-4 h-8 px-2 text-[11px] bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg font-bold text-[#10213F]"
                  >
                    {SHOP_EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="Note (e.g. Milk/Tea)"
                    className="col-span-4 h-8 px-2 text-[11px] bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg font-bold text-[#10213F]"
                  />
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="₹ Amt"
                    className="col-span-2 h-8 px-2 text-[11px] bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg font-mono font-bold text-[#10213F]"
                  />
                  <button
                    type="submit"
                    className="col-span-2 h-8 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add
                  </button>
                </form>
                {sessionStats.sessionExpenses.length > 0 && (
                  <div className="max-h-28 overflow-y-auto divide-y divide-[#F1F5F9] text-[11px]">
                    {sessionStats.sessionExpenses.map((exp) => (
                      <div key={exp.id} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0 truncate">
                          <span className="font-black text-[#10213F]">{exp.category}</span>
                          {exp.description && exp.description !== exp.category && (
                            <span className="text-[#64748B]"> — {exp.description}</span>
                          )}
                          <span className="ml-1.5 text-[10px] text-[#94A3B8]">({(exp.paymentMode || 'cash').toUpperCase()})</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-black text-[#DC2626]">₹{exp.amount.toFixed(0)}</span>
                          <button
                            type="button"
                            onClick={() => void removeExpense(exp.id)}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Delete expense"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Gate: Mandatory on every login until user continues or starts a new session
  if (sessionConfirmedForLogin) return null;

  // 2. SESSION DETECTED MODAL (Img 4)
  if (activeSession && !forceNewSessionPrompt) {
    return (
      <div className="fixed inset-0 z-[120] bg-[#0B1830]/75 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#DFE6F1] overflow-hidden font-bold">
          <div className="px-5 py-3.5 bg-[#10213F] text-white flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-[#E5AD45]" />
            <h2 className="text-base font-black">Session Detected</h2>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-sm text-[#15294D] font-bold">
              A previous active session has been detected
            </p>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1] text-xs space-y-1 text-[#475569]">
              <div>
                Biller: <span className="text-[#10213F] font-black">{activeSession.username}</span>
              </div>
              <div>
                Started: <span className="font-mono text-[#10213F]">{formatDateTime(activeSession.startedAt)}</span>
              </div>
              {activeSession.lastHeartbeatAt && (
                <div>
                  Last Active: <span className="font-mono text-[#10213F]">{formatDateTime(activeSession.lastHeartbeatAt)}</span>
                </div>
              )}
              <div>
                Opening Cash:{' '}
                <span className="font-mono text-[#15803D] font-black">{formatCurrency(activeSession.openingCash)}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setOpenDenoms({ ...EMPTY_DENOMS });
                  requestNewSession();
                }}
                className="py-2.5 px-2 rounded-xl bg-[#E8EEF7] hover:bg-[#DBEAFE] text-[#10213F] border border-[#CBD5E1] text-xs font-extrabold cursor-pointer transition-colors"
              >
                Create New Session
              </button>
              <button
                type="button"
                onClick={continueActiveSession}
                className="py-2.5 px-2 rounded-xl bg-[#2161E8] hover:bg-[#174FC5] text-white text-xs font-extrabold cursor-pointer transition-colors"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="py-2.5 px-2 rounded-xl bg-white hover:bg-red-50 text-[#DC2626] border border-red-200 text-xs font-extrabold cursor-pointer transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. BILLER OPENING CASH MODAL (Img 5) — Mandatory before entering POS
  return (
    <div className="fixed inset-0 z-[120] bg-[#0B1830]/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#DFE6F1] overflow-hidden font-bold">
        <div className="px-5 py-3.5 bg-[#10213F] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Banknote className="w-5 h-5 text-[#E5AD45]" />
            <h2 className="text-base font-black">Biller Opening Cash</h2>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="text-xs text-red-200 hover:text-white cursor-pointer"
          >
            Logout
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            startNewSession(username, openDenoms, '1', user?.id);
          }}
          className="p-5 space-y-3"
        >
          <div className="space-y-2">
            {DENOM_ROWS.map((row) => {
              const count = openDenoms[row.key];
              return (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-3 bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3 py-1.5"
                >
                  <span className="text-xs font-black text-[#10213F] w-16">{row.label}</span>
                  <input
                    type="number"
                    min={0}
                    value={count || ''}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setOpenDenoms((prev) => ({
                        ...prev,
                        [row.key]: Math.max(0, parseInt(e.target.value) || 0),
                      }))
                    }
                    placeholder="0"
                    className="w-24 h-8 px-2 bg-white border border-[#CBD5E1] rounded-md text-center font-mono font-black text-sm text-[#15294D] focus:border-[#2161E8] focus:outline-none"
                  />
                  <span className="text-xs font-mono font-black text-[#15803D] w-20 text-right">
                    ₹{(count * row.value).toLocaleString('en-IN')}
                  </span>
                </div>
              );
            })}

            {/* Other Amount */}
            <div className="flex items-center justify-between gap-3 bg-[#E8EEF7] border border-[#CBD5E1] rounded-lg px-3 py-1.5">
              <span className="text-xs font-black text-[#10213F] w-16">Other</span>
              <input
                type="number"
                min={0}
                value={openDenoms.other || ''}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  setOpenDenoms((prev) => ({
                    ...prev,
                    other: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                placeholder="0"
                className="w-24 h-8 px-2 bg-white border border-[#CBD5E1] rounded-md text-center font-mono font-black text-sm text-[#15294D] focus:border-[#2161E8] focus:outline-none"
              />
              <span className="text-xs font-mono font-black text-[#15803D] w-20 text-right">
                ₹{(openDenoms.other || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between px-2 py-2 border-t border-[#DFE6F1] text-sm">
            <span className="text-[#475569]">Total</span>
            <div className="flex items-center gap-6 font-mono">
              <span className="text-[#64748B]">{openTotals.noteCount}</span>
              <span className="font-black text-[#10213F]">₹{openTotals.amount.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setOpenDenoms({ ...EMPTY_DENOMS })}
              className="py-2.5 rounded-xl border-2 border-[#CBD5E1] bg-white hover:bg-slate-50 text-[#15294D] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="submit"
              className="py-2.5 rounded-xl bg-[#2161E8] hover:bg-[#174FC5] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Submit
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
