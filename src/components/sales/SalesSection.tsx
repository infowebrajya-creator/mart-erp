import React, { useState, useEffect, useMemo } from 'react';
import { 
  Receipt, Search, Printer, Eye, XCircle, Download, RefreshCw, Trash2, Share2, FileCheck, RotateCcw,
  ChevronLeft, ChevronRight, MoreHorizontal
} from 'lucide-react';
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
import { useSalesStore } from '../../store/useSalesStore';
import { useProductStore } from '../../store/useProductStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useBillingStore } from '../../store/useBillingStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Modal } from '../common/Modal';
import { Badge } from '../common/Badge';
import { PinUnlockModal } from '../common/PinUnlockModal';
import { Invoice, PaymentMode, InvoiceType, InvoiceStatus } from '../../types';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { triggerA5Print } from '../../lib/print';
import { dispatchWhatsAppReceipt } from '../../lib/whatsappDispatcher';
import { logComplianceEvent, recordOwnerLeakageAlert } from '../../lib/auditLogger';
import { db } from '../../lib/db';
import { 
  exportProductsCSV, exportInvoiceHeadersCSV, exportInvoiceItemsCSV, 
  exportPaymentsCSV, exportStockMovementsCSV 
} from '../../lib/exportProcessor';
import { ShareReportsModal } from '../caReports/ShareReportsModal';
import { A5PrintPreviewModal } from '../billing/A5PrintPreviewModal';
import { CreditNoteModal } from './CreditNoteModal';

interface SalesSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  onNavigateToBilling?: () => void;
}

export const SalesSection: React.FC<SalesSectionProps> = ({ onToast, onNavigateToBilling }) => {
  const { loadInvoiceIntoActiveBill } = useBillingStore();
  const currentUser = useAuthStore((s) => s.user);
  const canViewProfit =
    currentUser?.role === 'admin' ||
    currentUser?.role === 'manager' ||
    Boolean(currentUser?.permissions?.canExportData);
  const { 
    invoices, isLoading, searchQuery, paymentFilter, dateRange, 
    setSearchQuery, setPaymentFilter, setDateRange, loadInvoices, cancelInvoice,
    permanentlyDeleteInvoices, syncInvoicesWithSupabase
  } = useSalesStore();

  const { products, loadProducts } = useProductStore();
  const { shopProfile, printSettings, billingSettings } = useSettingsStore();

  // Additional Filter State
  const [billTypeFilter, setBillTypeFilter] = useState<InvoiceType | 'all'>('all');
  const [mobileMoreMenuOpen, setMobileMoreMenuOpen] = useState(false);
  const [mobileSheetInvoice, setMobileSheetInvoice] = useState<Invoice | null>(null);
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'all'>('all');
  const [isSyncing, setIsSyncing] = useState(false);

  // Modals state
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isReversalModalOpen, setIsReversalModalOpen] = useState(false);
  const [reversalReasonCode, setReversalReasonCode] = useState<'Customer Cancelled' | 'Wrong Entry' | 'Duplicate Bill' | 'Test Bill'>('Customer Cancelled');
  const [reversalReason, setReversalReason] = useState('');
  const [reversalApprovedBy, setReversalApprovedBy] = useState<string | undefined>(undefined);
  const [isSubmittingReversal, setIsSubmittingReversal] = useState(false);
  const [pendingReprintInvoice, setPendingReprintInvoice] = useState<Invoice | null>(null);
  const [reprintCounts, setReprintCounts] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('webrajya_reprint_counts');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isShareReportsModalOpen, setIsShareReportsModalOpen] = useState(false);
  const [isCreditNoteModalOpen, setIsCreditNoteModalOpen] = useState(false);
  const [pendingReversalInvoice, setPendingReversalInvoice] = useState<Invoice | null>(null);
  const [pendingDeleteInvoice, setPendingDeleteInvoice] = useState<Invoice | null>(null);
  const [creditNoteTargetInvoice, setCreditNoteTargetInvoice] = useState<Invoice | null>(null);

  const SALES_DELETE_PASSWORD_HASH =
    '7b234870b8d35fe1d3be1caa8be9e506637e8479861511210661b2d04cb2cc66';
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const handleSyncSupabase = async () => {
    setIsSyncing(true);
    try {
      const res = await syncInvoicesWithSupabase();
      await loadInvoices(false, true);
      if (res.success) {
        onToast('success', 'Cloud Synced', res.message);
      } else {
        onToast('info', 'Supabase Notice', res.message);
      }
    } catch (e: any) {
      onToast('error', 'Sync Failed', e?.message || 'Failed to sync with Supabase.');
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (invoices.length === 0) {
      loadInvoices();
    }
    if (products.length === 0) {
      loadProducts();
    }
  }, []);

  const todayStr = new Date().toLocaleDateString('en-CA');
  const isDateToday = (d: string) => d === todayStr;

  // Filter Invoices (Memoized)
  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNum = inv.invoiceNumber.toLowerCase().includes(q);
        const matchCust = inv.customerName.toLowerCase().includes(q);
        const matchMobile = inv.customerMobile?.includes(q);
        const matchNotes = inv.notes?.toLowerCase().includes(q);
        const matchBilledBy = inv.createdBy?.toLowerCase().includes(q);
        if (!matchNum && !matchCust && !matchMobile && !matchNotes && !matchBilledBy) return false;
      }

      // Payment Filter
      if (paymentFilter !== 'all' && inv.paymentMode !== paymentFilter) return false;

      // Bill Type Filter
      if (billTypeFilter !== 'all' && inv.invoiceType !== billTypeFilter) return false;

      // Status Filter
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;

      // Date Range Filter
      if (dateRange !== 'all') {
        const invDate = new Date(inv.date);
        const now = new Date();
        now.setHours(0, 0, 0, 0);

        if (dateRange === 'today') {
          if (!isDateToday(inv.date)) return false;
        } else if (dateRange === 'yesterday') {
          const yest = new Date(now);
          yest.setDate(now.getDate() - 1);
          const yestStr = yest.toLocaleDateString('en-CA');
          if (inv.date !== yestStr) return false;
        } else if (dateRange === 'week') {
          const weekAgo = new Date(now);
          weekAgo.setDate(now.getDate() - 7);
          if (invDate < weekAgo) return false;
        } else if (dateRange === 'month') {
          const monthAgo = new Date(now);
          monthAgo.setDate(now.getDate() - 30);
          if (invDate < monthAgo) return false;
        }
      }

      return true;
    });
  }, [invoices, searchQuery, paymentFilter, billTypeFilter, statusFilter, dateRange, todayStr]);

  // Scalable Client-side Pagination for ultra-fast rendering on mobile & desktop
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, paymentFilter, billTypeFilter, statusFilter, dateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const paginatedInvoices = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredInvoices.slice(start, start + pageSize);
  }, [filteredInvoices, currentPage, pageSize]);

  // Compute Operational Dashboard Stats based on active selection (Memoized)
  const stats = useMemo(() => {
    const activeStatsInvoices = dateRange === 'today'
      ? invoices.filter(i => isDateToday(i.date))
      : filteredInvoices;

    const todayCompleted = activeStatsInvoices.filter(i => i.status === 'completed' && i.invoiceType !== 'quotation');
    const todayCompletedSalesAmt = todayCompleted.reduce((sum, i) => sum + i.netPayable, 0);

    const todayCashAmt = todayCompleted.reduce((sum, i) => {
      if (i.paymentMode === 'cash') return sum + i.paidAmount;
      if (i.paymentMode === 'split') return sum + Number(i.cashAmount || 0);
      return sum;
    }, 0);

    const todayUpiAmt = todayCompleted.reduce((sum, i) => {
      if (i.paymentMode === 'upi') return sum + i.paidAmount;
      if (i.paymentMode === 'split') return sum + Number(i.upiAmount || 0);
      return sum;
    }, 0);

    const todayCompletedCount = todayCompleted.length;

    const todayCancelled = activeStatsInvoices.filter(i => i.status === 'cancelled');
    const todayCancelledCount = todayCancelled.length;
    const todayCancelledAmt = todayCancelled.reduce((sum, i) => sum + i.netPayable, 0);

    const quotationInvoices = activeStatsInvoices.filter(i => i.invoiceType === 'quotation');
    const quotationCount = quotationInvoices.length;
    const quotationAmt = quotationInvoices.reduce((sum, i) => sum + i.netPayable, 0);

    const costMap = new Map(products.map((p) => [p.id, Number(p.purchaseRate || 0)]));
    let totalCost = 0;
    for (const inv of todayCompleted) {
      for (const it of inv.items || []) {
        const unitCost = costMap.get(it.productId) || 0;
        totalCost += (Number(it.qty || 0) + Number(it.freeQty || 0)) * unitCost;
      }
    }
    const grossProfit = todayCompletedSalesAmt - totalCost;
    const grossMarginPct = todayCompletedSalesAmt > 0 ? (grossProfit / todayCompletedSalesAmt) * 100 : 0;

    return {
      todayCompleted,
      todayCompletedSalesAmt,
      todayCashAmt,
      todayUpiAmt,
      todayCompletedCount,
      todayCancelled,
      todayCancelledCount,
      todayCancelledAmt,
      quotationCount,
      quotationAmt,
      totalCost,
      grossProfit,
      grossMarginPct
    };
  }, [invoices, filteredInvoices, dateRange, todayStr, products]);

  const {
    todayCompleted,
    todayCompletedSalesAmt,
    todayCashAmt,
    todayUpiAmt,
    todayCompletedCount,
    todayCancelled,
    todayCancelledCount,
    todayCancelledAmt,
    quotationCount,
    quotationAmt,
    grossProfit,
    grossMarginPct
  } = stats;

  const handleConvertToBill = (inv: Invoice) => {
    if (inv.invoiceType !== 'quotation') {
      onToast('error', 'Action Blocked', 'Settled bills cannot be edited directly. Issue a Credit Note or Void with reason.');
      return;
    }
    loadInvoiceIntoActiveBill(inv);
    onToast('success', 'Quotation Converted', `Quotation #${inv.invoiceNumber} loaded into active invoice.`);
    if (onNavigateToBilling) {
      onNavigateToBilling();
    }
  };

  const executeReprint = (inv: Invoice, approvedBy?: string) => {
    const nextCount = (reprintCounts[inv.id] || 0) + 1;
    const updatedCounts = { ...reprintCounts, [inv.id]: nextCount };
    setReprintCounts(updatedCounts);
    try {
      localStorage.setItem('webrajya_reprint_counts', JSON.stringify(updatedCounts));
    } catch {}

    void logComplianceEvent({
      action: nextCount > 2 ? 'REPRINT_OVERRIDE' : 'REPRINT_INVOICE',
      recordId: inv.id,
      newPayload: { invoiceNumber: inv.invoiceNumber, reprintCount: nextCount },
      userId: currentUser?.id,
      userName: currentUser?.name || 'Staff',
      userRole: currentUser?.role || 'staff',
      approvedBy,
      reasonNote: `Reprint #${nextCount}`,
    });

    if (nextCount > 2) {
      recordOwnerLeakageAlert({
        action: 'REPRINT_OVERRIDE',
        recordId: inv.invoiceNumber,
        summary: `Bill #${inv.invoiceNumber} reprinted ${nextCount} times`,
        staffName: currentUser?.name || 'Staff',
        approvedBy,
      });
    }

    setPreviewInvoice(inv);
    setIsPreviewModalOpen(true);
  };

  const handleReprintA5 = (inv: Invoice) => {
    const currentCount = reprintCounts[inv.id] || 0;
    const hasAdminPin = Boolean(billingSettings?.adminPinHash);
    if (currentCount >= 2 && currentUser?.role !== 'admin' && hasAdminPin) {
      setPendingReprintInvoice(inv);
      return;
    }
    executeReprint(inv, currentUser?.role === 'admin' ? currentUser.name : undefined);
  };

  const handleOpenCreditNote = (inv: Invoice) => {
    setCreditNoteTargetInvoice(inv);
    setIsCreditNoteModalOpen(true);
  };

  const handleCreditNoteSuccess = (cn: Invoice) => {
    setIsDetailModalOpen(false);
    setPreviewInvoice(cn);
    setIsPreviewModalOpen(true);
  };

  const handleOpenReversal = (inv: Invoice) => {
    const canCancel = currentUser?.role === 'admin' || Boolean(currentUser?.permissions?.canCancelInvoice);
    const hasAdminPin = Boolean(billingSettings?.adminPinHash);

    if (!canCancel && !hasAdminPin) {
      onToast('error', 'Permission Denied', 'Only Admin or authorized staff can cancel/reverse invoices.');
      return;
    }

    if (currentUser?.role !== 'admin' && hasAdminPin) {
      setPendingReversalInvoice(inv);
      return;
    }

    setSelectedInvoice(inv);
    setReversalReasonCode('Customer Cancelled');
    setReversalReason('');
    setReversalApprovedBy(currentUser?.role === 'admin' ? currentUser.name : undefined);
    setIsReversalModalOpen(true);
  };

  const handleConfirmReversal = async () => {
    if (!selectedInvoice) return;
    if (!reversalReason.trim()) {
      onToast('error', 'Reason Required', 'Please enter a valid reason note for voiding this invoice.');
      return;
    }

    const fullReason = `[${reversalReasonCode}] ${reversalReason.trim()}`;
    setIsSubmittingReversal(true);
    try {
      await cancelInvoice(selectedInvoice.id, true, fullReason);
      await logComplianceEvent({
        action: 'INVOICE_CANCELLED',
        recordId: selectedInvoice.id,
        originalPayload: {
          invoiceNumber: selectedInvoice.invoiceNumber,
          netPayable: selectedInvoice.netPayable,
          paymentMode: selectedInvoice.paymentMode,
          status: selectedInvoice.status,
        },
        newPayload: {
          status: 'cancelled',
          reasonCode: reversalReasonCode,
        },
        userId: currentUser?.id,
        userName: currentUser?.name || 'Staff',
        userRole: currentUser?.role || 'staff',
        approvedBy: reversalApprovedBy || currentUser?.name,
        reasonCode: reversalReasonCode,
        reasonNote: reversalReason.trim(),
      });
      recordOwnerLeakageAlert({
        action: 'INVOICE_CANCELLED',
        recordId: selectedInvoice.invoiceNumber,
        summary: `Voided Bill #${selectedInvoice.invoiceNumber} (₹${selectedInvoice.netPayable}) — ${fullReason}`,
        staffName: currentUser?.name || 'Staff',
        approvedBy: reversalApprovedBy,
      });
      onToast('success', 'Invoice Voided & Audited', `Invoice #${selectedInvoice.invoiceNumber} marked CANCELLED. Stock restored & immutable audit log written.`);
      setIsReversalModalOpen(false);
      setIsDetailModalOpen(false);
    } catch (err: any) {
      onToast('error', 'Reversal Failed', err.message || 'Error executing invoice reversal.');
    } finally {
      setIsSubmittingReversal(false);
    }
  };

  const handleShareWhatsApp = async (inv: Invoice) => {
    await dispatchWhatsAppReceipt({
      invoice: inv,
      shop: shopProfile,
      settings: billingSettings,
      printSettings,
      onToast
    });
  };

  const handleExportStockMovements = async () => {
    const movements = await db.stockMovements.orderBy('createdAt').reverse().toArray();
    exportStockMovementsCSV(movements);
    onToast('success', 'Export Complete', `Exported ${movements.length} stock movement records.`);
  };

  const datePresets: { id: 'today' | 'yesterday' | 'week' | 'month' | 'all'; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'week', label: 'Last 7 Days' },
    { id: 'month', label: 'This Month' },
    { id: 'all', label: 'All Dates' }
  ];

  return (
    <div className="flex flex-col h-auto md:h-[calc(100vh-4.5rem)] gap-3 font-sans text-[#172B4D] pb-24 md:pb-0">
      {/* ===================================================================== */}
      {/* MOBILE iOS 27 VIEW (< 768px)                                          */}
      {/* ===================================================================== */}
      <div className="md:hidden space-y-4">
        <IosLargeTitleBar
          title="Sales"
          leadingAction={
            <button
              type="button"
              onClick={() => setMobileMoreMenuOpen(true)}
              aria-label="Sales options"
              className="w-11 h-11 rounded-full bg-[rgba(118,118,128,0.12)] text-[#0066CC] flex items-center justify-center cursor-pointer"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>
          }
          trailingActions={
            <button
              type="button"
              onClick={() => setIsShareReportsModalOpen(true)}
              aria-label="Share with CA"
              className="w-11 h-11 rounded-full bg-[#0066CC] text-white flex items-center justify-center cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
            </button>
          }
        >
          <IosSearchField
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search"
          />

          <IosSegmentedControl
            value={dateRange}
            onChange={setDateRange}
            options={[
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yest.' },
              { id: 'week', label: '7d' },
              { id: 'month', label: 'Month' },
              { id: 'all', label: 'All' },
            ]}
          />

          <IosSegmentedControl
            value={paymentFilter}
            onChange={setPaymentFilter}
            options={[
              { id: 'all', label: 'All pay' },
              { id: 'cash', label: 'Cash' },
              { id: 'upi', label: 'UPI' },
              { id: 'credit', label: 'Credit' },
            ]}
          />
        </IosLargeTitleBar>

        {/* Summary Inset Group */}
        <IosInsetGroup>
          <IosListRow
            title={dateRange === 'today' ? "Today's sales" : dateRange === 'all' ? 'Total sales' : 'Period sales'}
            subtitle={`${todayCompletedCount} bills · Cash ${formatCurrency(todayCashAmt, false)} · UPI ${formatCurrency(todayUpiAmt, false)}`}
            trailing={
              <span className="text-[17px] font-semibold text-[#15803D] tabular-nums">
                {formatCurrency(todayCompletedSalesAmt, false)}
              </span>
            }
          />
          {canViewProfit && (
            <IosListRow
              title="Gross profit"
              subtitle={`Margin ${grossMarginPct.toFixed(1)}%`}
              trailing={
                <span className={`text-[17px] font-semibold tabular-nums ${grossProfit >= 0 ? 'text-[#15803D]' : 'text-[#D70015]'}`}>
                  {formatCurrency(grossProfit, false)}
                </span>
              }
            />
          )}
          {todayCancelledCount > 0 && (
            <IosListRow
              title="Cancelled"
              subtitle={`${todayCancelledCount} bill(s)`}
              trailing={
                <span className="text-[17px] font-semibold text-[#D70015] tabular-nums">
                  {formatCurrency(todayCancelledAmt, false)}
                </span>
              }
            />
          )}
        </IosInsetGroup>

        {/* Invoices List */}
        {filteredInvoices.length === 0 ? (
          <IosEmptyState
            icon={<Receipt className="w-6 h-6" />}
            title="No bills found"
            description="Try a different date range, payment mode, or search query."
            actionLabel="Reset filters"
            onAction={() => {
              setSearchQuery('');
              setDateRange('all');
              setPaymentFilter('all');
              setBillTypeFilter('all');
            }}
          />
        ) : (
          <>
            <IosInsetGroup header={`${filteredInvoices.length} bills`}>
              {paginatedInvoices.map((inv) => {
                const isCancelled = inv.status !== 'completed';
                const payLabel = inv.paymentMode === 'upi' ? 'UPI' : inv.paymentMode.charAt(0).toUpperCase() + inv.paymentMode.slice(1);
                return (
                  <IosListRow
                    key={inv.id}
                    title={inv.customerName || 'Cash customer'}
                    subtitle={`${inv.invoiceNumber} · ${formatDate(inv.date)} ${inv.time || ''} · ${payLabel}`}
                    trailing={
                      <div className="text-right tabular-nums">
                        <div className={`text-[17px] font-semibold ${isCancelled ? 'text-[#D70015] line-through' : 'text-black'}`}>
                          {formatCurrency(inv.netPayable)}
                        </div>
                        <div className={`text-[12px] ${isCancelled ? 'text-[#D70015]' : 'text-[rgba(60,60,67,0.68)]'}`}>
                          {isCancelled ? 'Cancelled' : `${inv.items.length} item${inv.items.length === 1 ? '' : 's'}`}
                        </div>
                      </div>
                    }
                    showChevron
                    onClick={() => setMobileSheetInvoice(inv)}
                  />
                );
              })}
            </IosInsetGroup>

            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="min-h-[44px] px-4 rounded-full bg-white text-[#0066CC] text-[15px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="text-[15px] text-[rgba(60,60,67,0.68)] tabular-nums">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[44px] px-4 rounded-full bg-white text-[#0066CC] text-[15px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Mobile Bill Detail Bottom Sheet */}
      {mobileSheetInvoice && (
        <IosBottomSheet
          isOpen={Boolean(mobileSheetInvoice)}
          onClose={() => setMobileSheetInvoice(null)}
          title={mobileSheetInvoice.invoiceNumber}
          subtitle={`${mobileSheetInvoice.customerName || 'Cash customer'} · ${formatDate(mobileSheetInvoice.date)}`}
          detent="auto"
        >
          <div className="space-y-4">
            <IosInsetGroup>
              <IosListRow
                title="Net amount"
                subtitle={`${mobileSheetInvoice.items.length} item(s) · ${mobileSheetInvoice.paymentMode === 'upi' ? 'UPI' : mobileSheetInvoice.paymentMode}`}
                trailing={
                  <span className="text-[20px] font-bold text-black tabular-nums">
                    {formatCurrency(mobileSheetInvoice.netPayable)}
                  </span>
                }
              />
            </IosInsetGroup>

            <IosInsetGroup>
              <IosListRow
                title="View bill details"
                leading={<Eye className="w-5 h-5 text-[#0066CC]" />}
                showChevron
                onClick={() => {
                  const inv = mobileSheetInvoice;
                  setMobileSheetInvoice(null);
                  setSelectedInvoice(inv);
                  setIsDetailModalOpen(true);
                }}
              />
              <IosListRow
                title="Print A5 bill"
                leading={<Printer className="w-5 h-5 text-[#0066CC]" />}
                showChevron
                onClick={() => {
                  const inv = mobileSheetInvoice;
                  setMobileSheetInvoice(null);
                  handleReprintA5(inv);
                }}
              />
              <IosListRow
                title="Share on WhatsApp"
                leading={<Share2 className="w-5 h-5 text-[#0066CC]" />}
                showChevron
                onClick={() => {
                  const inv = mobileSheetInvoice;
                  setMobileSheetInvoice(null);
                  handleShareWhatsApp(inv);
                }}
              />
              {mobileSheetInvoice.invoiceType === 'quotation' && (
                <IosListRow
                  title="Convert quotation to bill"
                  leading={<FileCheck className="w-5 h-5 text-[#0066CC]" />}
                  showChevron
                  onClick={() => {
                    const inv = mobileSheetInvoice;
                    setMobileSheetInvoice(null);
                    handleConvertToBill(inv);
                  }}
                />
              )}
            </IosInsetGroup>

            {mobileSheetInvoice.status === 'completed' && (
              <IosInsetGroup>
                <IosListRow
                  title="Cancel or reverse bill"
                  destructive
                  onClick={() => {
                    const inv = mobileSheetInvoice;
                    setMobileSheetInvoice(null);
                    handleOpenReversal(inv);
                  }}
                />
              </IosInsetGroup>
            )}

            <IosInsetGroup>
              <IosListRow
                title="Delete sale permanently"
                leading={<Trash2 className="w-5 h-5 text-[#D70015]" />}
                destructive
                  onClick={() => {
                  const inv = mobileSheetInvoice;
                  setMobileSheetInvoice(null);
                  setPendingDeleteInvoice(inv);
                }}
              />
            </IosInsetGroup>
          </div>
        </IosBottomSheet>
      )}

      {/* Mobile Sales Options Menu */}
      <IosActionMenu
        isOpen={mobileMoreMenuOpen}
        onClose={() => setMobileMoreMenuOpen(false)}
        title="Sales options"
        items={[
          {
            id: 'sync-cloud',
            label: isSyncing || isLoading ? 'Syncing...' : 'Sync cloud bills',
            subtitle: 'Fetch latest invoices from Supabase',
            icon: <RefreshCw className="w-5 h-5" />,
            disabled: isSyncing || isLoading,
            onSelect: () => { void handleSyncSupabase(); },
          },
          {
            id: 'export-csv',
            label: 'Export CSV',
            subtitle: 'Download filtered bills',
            icon: <Download className="w-5 h-5" />,
            onSelect: () => setIsExportModalOpen(true),
          },
          {
            id: 'share-ca',
            label: 'Share with CA',
            subtitle: 'Prepare Excel & PDF tax reports',
            icon: <Share2 className="w-5 h-5" />,
            onSelect: () => setIsShareReportsModalOpen(true),
          },
        ]}
      />

      {/* ===================================================================== */}
      {/* DESKTOP & TABLET VIEW (>= 768px — UNTOUCHED)                          */}
      {/* ===================================================================== */}
      {/* Top Reporting Dashboard Stats - Calm Ledger Strip */}
      <div className={`hidden md:grid sm:grid-cols-3 ${canViewProfit ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3 shrink-0 font-sans overflow-x-auto touch-scroll pb-1 no-scrollbar`}>
        <div className="min-w-[150px] flex-1 p-4 bg-white border border-[#CDD2D6] rounded-none shrink-0 flex flex-col justify-between">
          <div className="text-sm text-[#4C555E] font-medium">
            {dateRange === 'today' ? "Today's sales" : dateRange === 'all' ? 'Total sales' : 'Period sales'}
          </div>
          <div className="text-2xl font-bold text-[#15803D] tabular-nums mt-1 truncate" title={formatCurrency(todayCompletedSalesAmt, true)}>
            {formatCurrency(todayCompletedSalesAmt, false)}
          </div>
          <div className="text-xs text-[#4C555E] mt-1 tabular-nums">{todayCompletedCount} bill(s)</div>
        </div>

        {canViewProfit && (
          <div className="min-w-[150px] flex-1 p-4 bg-white border border-[#CDD2D6] rounded-none shrink-0 flex flex-col justify-between">
            <div className="text-sm text-[#4C555E] font-medium">Gross profit</div>
            <div
              className={`text-2xl font-bold tabular-nums mt-1 truncate ${
                grossProfit >= 0 ? 'text-[#15803D]' : 'text-[#C62828]'
              }`}
              title={formatCurrency(grossProfit, true)}
            >
              {formatCurrency(grossProfit, false)}
            </div>
            <div className="text-xs text-[#4C555E] tabular-nums mt-1">
              Margin {grossMarginPct.toFixed(1)}%
            </div>
          </div>
        )}

        <div className="min-w-[140px] flex-1 p-4 bg-white border border-[#CDD2D6] rounded-none shrink-0 flex flex-col justify-between">
          <div className="text-sm text-[#4C555E] font-medium">Cash in hand</div>
          <div className="text-2xl font-bold text-[#171B1F] tabular-nums mt-1 truncate" title={formatCurrency(todayCashAmt, true)}>
            {formatCurrency(todayCashAmt, false)}
          </div>
          <div className="text-xs text-[#4C555E] mt-1">Cash tender</div>
        </div>

        <div className="min-w-[140px] flex-1 p-4 bg-white border border-[#CDD2D6] rounded-none shrink-0 flex flex-col justify-between">
          <div className="text-sm text-[#4C555E] font-medium">UPI collected</div>
          <div className="text-2xl font-bold text-[#1F4E8C] tabular-nums mt-1 truncate" title={formatCurrency(todayUpiAmt, true)}>
            {formatCurrency(todayUpiAmt, false)}
          </div>
          <div className="text-xs text-[#4C555E] mt-1">UPI / QR total</div>
        </div>

        <div className="min-w-[120px] flex-1 p-4 bg-white border border-[#CDD2D6] rounded-none shrink-0 flex flex-col justify-between">
          <div className="text-sm text-[#4C555E] font-medium">Completed</div>
          <div className="text-2xl font-bold text-[#171B1F] tabular-nums mt-1">
            {todayCompletedCount}
          </div>
          <div className="text-xs text-[#4C555E] mt-1">Transactions</div>
        </div>

        <div className="min-w-[140px] flex-1 p-4 bg-white border border-[#CDD2D6] rounded-none shrink-0 flex flex-col justify-between">
          <div className="text-sm text-[#4C555E] font-medium">Cancelled</div>
          <div className="text-2xl font-bold text-[#C62828] tabular-nums mt-1 truncate" title={formatCurrency(todayCancelledAmt, true)}>
            {formatCurrency(todayCancelledAmt, false)}
          </div>
          <div className="text-xs text-[#4C555E] tabular-nums mt-1">{todayCancelledCount} bill(s)</div>
        </div>
      </div>

      {/* Main Container */}
      <div className="hidden md:flex flex-1 bg-white border border-[#CDD2D6] rounded-none p-4 flex-col min-h-0 space-y-3">
        {/* Filters Bar & Quick Date Chips */}
        <div className="space-y-2.5 pb-3 border-b border-[#CDD2D6]">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#4C555E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Invoice #, Customer, User or Remark..."
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
              />
            </div>

            {/* Quick Actions (Sync & Export) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleSyncSupabase}
                disabled={isSyncing || isLoading}
                className="px-3 min-h-[40px] bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] text-[#171B1F] rounded-[6px] text-sm font-medium flex items-center gap-1.5 cursor-pointer"
                title="Sync sales with Supabase cloud"
              >
                <RefreshCw className={`w-4 h-4 text-[#1F4E8C] ${isSyncing || isLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{isSyncing ? 'Syncing...' : 'Sync Cloud'}</span>
              </button>

              <button
                onClick={() => setIsExportModalOpen(true)}
                className="px-3 min-h-[40px] bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] text-[#171B1F] rounded-[6px] text-sm font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#4C555E]" />
                <span>Export CSV</span>
              </button>

              <button
                onClick={() => setIsShareReportsModalOpen(true)}
                className="px-3.5 min-h-[40px] bg-[#1F4E8C] hover:bg-[#163B6B] text-white border border-[#1F4E8C] rounded-[6px] text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Prepare and share Excel & PDF reports with your Chartered Accountant"
              >
                <Share2 className="w-4 h-4" />
                <span>Share with CA</span>
              </button>
            </div>
          </div>

          {/* Quick Date, Payment & Document Type Filter Chips (2 clean rows so nothing clips) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 overflow-x-auto touch-scroll pb-0.5 no-scrollbar">
              {datePresets.map((dp) => {
                const isSelected = dateRange === dp.id;
                return (
                  <button
                    key={dp.id}
                    type="button"
                    onClick={() => setDateRange(dp.id)}
                    className={`px-3 py-1.5 rounded-[6px] text-xs font-medium whitespace-nowrap transition-all shrink-0 cursor-pointer border ${
                      isSelected
                        ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                        : 'bg-white text-[#4C555E] hover:bg-[#EDEFF0] border-[#CDD2D6]'
                    }`}
                  >
                    {dp.label}
                  </button>
                );
              })}

              <div className="h-4 w-px bg-[#CDD2D6] mx-1 shrink-0" />

              {/* Payment Filters Chips */}
              {(['all', 'cash', 'upi', 'credit'] as const).map((pm) => {
                const isSelected = paymentFilter === pm;
                const label = pm === 'all' ? 'All Pay' : pm === 'upi' ? 'UPI' : pm.charAt(0).toUpperCase() + pm.slice(1);
                return (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setPaymentFilter(pm)}
                    className={`px-3 py-1.5 rounded-[6px] text-xs font-medium whitespace-nowrap transition-all shrink-0 cursor-pointer border ${
                      isSelected
                        ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                        : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Document Type Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto touch-scroll pb-0.5 no-scrollbar">
              {([
                { id: 'all', label: 'All Types' },
                { id: 'gst', label: 'GST Tax' },
                { id: 'bill_of_supply', label: 'Bill of Supply' },
                { id: 'delivery_challan', label: 'Challan' },
                { id: 'credit_note', label: 'Credit Note' },
                { id: 'simple', label: 'Simple' },
                { id: 'quotation', label: 'Quotations' }
              ] as const).map((bt) => {
                const isSelected = billTypeFilter === bt.id;
                return (
                  <button
                    key={bt.id}
                    type="button"
                    onClick={() => setBillTypeFilter(bt.id as any)}
                    className={`px-2.5 py-1 rounded-[6px] text-xs font-medium whitespace-nowrap transition-all shrink-0 cursor-pointer border ${
                      isSelected
                        ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                        : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'
                    }`}
                  >
                    {bt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 1. MOBILE INVOICE CARDS VIEW (< 768px; tablets >= 768px use Desktop layout) */}
        <div className="md:hidden flex-1 overflow-y-auto space-y-2.5 pb-20">
          {filteredInvoices.length === 0 ? (
            <div className="py-12 text-center text-[#64748B]">
              <Receipt className="w-10 h-10 mx-auto mb-2 text-[#94A3B8]" />
              <div className="font-bold text-[#172B4D]">No invoices found</div>
              <div className="text-xs text-[#94A3B8] mt-0.5">Try changing the date filter or search query</div>
            </div>
          ) : (
            paginatedInvoices.map((inv) => (
              <div
                key={inv.id}
                className="bg-white border border-[#D8E1EC] rounded-xl p-3 shadow-xs space-y-2.5 transition-all"
              >
                {/* Header: Invoice # + Status */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-sm text-[#2563EB]">
                        #{inv.invoiceNumber}
                      </span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold uppercase ${
                        inv.invoiceType === 'gst'
                          ? 'bg-[#DBEAFE] text-[#123B70]'
                          : inv.invoiceType === 'credit_note'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : inv.invoiceType === 'bill_of_supply'
                          ? 'bg-purple-100 text-purple-800'
                          : inv.invoiceType === 'delivery_challan'
                          ? 'bg-orange-100 text-orange-800'
                          : inv.invoiceType === 'quotation'
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-gray-100 text-gray-700'
                      }`}>
                        {inv.invoiceType === 'gst' ? 'GST' : inv.invoiceType === 'credit_note' ? 'Credit Note' : inv.invoiceType === 'bill_of_supply' ? 'B.O.S' : inv.invoiceType === 'delivery_challan' ? 'Challan' : inv.invoiceType === 'quotation' ? 'Quotation' : 'Simple'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] font-mono mt-0.5">
                      {formatDate(inv.date)} • {inv.time || ''}
                      {inv.createdBy && (
                        <span className="ml-1.5 text-[#172B4D] font-sans font-semibold">
                          • By {inv.createdBy}
                        </span>
                      )}
                    </div>
                  </div>

                  <Badge variant={inv.status === 'completed' ? 'emerald' : 'rose'}>
                    {inv.status === 'completed' ? 'PAID' : 'CANCELLED'}
                  </Badge>
                </div>

                {/* Customer & Remark Info */}
                <div className="flex items-center justify-between text-xs bg-[#F8FAFC] p-2 rounded-lg border border-[#E2E8F0]">
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-[#172B4D] truncate">
                      {inv.customerName || 'Cash Customer'}
                    </div>
                    {inv.customerMobile && (
                      <div className="text-[10px] text-[#64748B] font-mono">
                        📱 {inv.customerMobile}
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="uppercase text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#172B4D]">
                      {inv.paymentMode}
                    </span>
                  </div>
                </div>

                {inv.notes && (
                  <div className="text-[11px] font-medium text-[#B45309] bg-[#FFFBEB] px-2 py-1 rounded border border-[#FDE68A] truncate">
                    📝 {inv.notes}
                  </div>
                )}

                {/* Amount & Touch Actions Row */}
                <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                  <div>
                    <div className="text-[10px] text-[#64748B] font-mono">
                      {inv.items.length} item(s)
                    </div>
                    <div className="text-base font-black text-[#15803D] font-mono leading-tight">
                      {formatCurrency(inv.netPayable, inv.netPayable % 1 !== 0)}
                    </div>
                  </div>

                  {/* Mobile Action Buttons */}
                  <div className="flex items-center gap-1.5">
                    {/* Convert Quotation to Active Bill */}
                    {inv.invoiceType === 'quotation' && (
                      <button
                        type="button"
                        onClick={() => handleConvertToBill(inv)}
                        className="px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-xs font-bold flex items-center gap-1 active:scale-95 shadow-2xs cursor-pointer"
                        title="Load quotation to create live invoice"
                      >
                        <FileCheck className="w-4 h-4 text-amber-600" />
                        <span>Bill</span>
                      </button>
                    )}

                    {/* WhatsApp Share Button */}
                    <button
                      type="button"
                      onClick={() => handleShareWhatsApp(inv)}
                      className="p-2 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] rounded-lg transition-colors active:scale-95 cursor-pointer"
                      title="Share WhatsApp Receipt"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>

                    {/* Print A5 Button */}
                    <button
                      type="button"
                      onClick={() => handleReprintA5(inv)}
                      className="p-2 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] rounded-lg transition-colors active:scale-95 cursor-pointer"
                      title="Print A5 Bill"
                    >
                      <Printer className="w-4 h-4" />
                    </button>

                    {/* View Details */}
                    <button
                      type="button"
                      onClick={() => { setSelectedInvoice(inv); setIsDetailModalOpen(true); }}
                      className="p-2 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] rounded-lg transition-colors active:scale-95 cursor-pointer"
                      title="View Bill Details"
                    >
                      <Eye className="w-4 h-4" />
                    </button>

                    {/* Cancel Sale */}
                    {inv.status === 'completed' && (
                      <button
                        type="button"
                        onClick={() => handleOpenReversal(inv)}
                        className="p-2 bg-white hover:bg-[#FEF2F2] border border-[#E2E8F0] hover:border-[#FECACA] text-[#B91C1C] rounded-lg transition-colors active:scale-95 cursor-pointer"
                        title="Cancel / Reverse"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* 2. DESKTOP & TABLET DENSE TABLE VIEW (>= 768px) */}
        <div className="hidden md:block flex-1 overflow-x-auto overflow-y-auto bg-white rounded-none border border-[#CDD2D6]">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-[#EDEFF0] text-[#4C555E] font-medium sticky top-0 border-b border-[#CDD2D6] text-[13px] z-10">
              <tr>
                <th className="py-2.5 px-3">Invoice #</th>
                <th className="py-2.5 px-3">Bill type</th>
                <th className="py-2.5 px-3">Date &amp; time</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Billed by</th>
                <th className="py-2.5 px-3">Remark</th>
                <th className="py-2.5 px-3 text-center">Payment</th>
                <th className="py-2.5 px-3 text-right">Items</th>
                <th className="py-2.5 px-3 text-right">Net amount</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CDD2D6]">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-16 text-center text-[#4C555E]">
                    <Receipt className="w-10 h-10 mx-auto mb-2 text-[#9AA3AC]" />
                    <div className="font-semibold text-[#171B1F]">No invoices found matching current criteria</div>
                  </td>
                </tr>
              ) : (
                paginatedInvoices.map((inv) => (
                  <tr key={inv.id} className="odd:bg-white even:bg-[#EDEFF0]/30 hover:bg-[#ECF0FF]/50 transition-colors">
                    <td className="p-3 font-semibold text-[#1F4E8C] tabular-nums">{inv.invoiceNumber}</td>
                    <td className="p-3 text-xs">
                      <span className="px-2 py-0.5 rounded-[6px] font-medium bg-[#EDEFF0] text-[#4C555E] border border-[#CDD2D6]">
                        {inv.invoiceType === 'gst' ? 'GST' : inv.invoiceType === 'credit_note' ? 'Credit Note' : inv.invoiceType === 'bill_of_supply' ? 'B.O.S' : inv.invoiceType === 'delivery_challan' ? 'Challan' : inv.invoiceType === 'quotation' ? 'Quotation' : 'Simple'}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[#64748B] tabular-nums">{formatDate(inv.date)} {inv.time}</td>
                    <td className="p-3 font-medium text-[#10213F]">
                      <div>{inv.customerName || 'Cash Customer'}</div>
                      {inv.customerMobile && <div className="text-[11px] text-[#64748B] font-mono font-normal">{inv.customerMobile}</div>}
                    </td>
                    <td className="p-3">
                      {inv.createdBy ? (
                        <div>
                          <div className="font-medium text-[#10213F]">{inv.createdBy}</div>
                          {inv.createdByRole && (
                            <div className="text-[10px] text-[#64748B] capitalize">
                              {inv.createdByRole.toLowerCase()}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#94A3B8] font-mono text-xs">—</span>
                      )}
                    </td>
                    <td className="p-3">
                      {inv.notes ? (
                        <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A] max-w-[170px] truncate" title={inv.notes}>
                          {inv.notes}
                        </span>
                      ) : (
                        <span className="text-[#94A3B8] font-mono text-xs">—</span>
                      )}
                    </td>
                    <td className="p-3 text-center text-xs">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] capitalize">
                        {inv.paymentMode === 'upi' ? 'UPI' : inv.paymentMode}
                      </span>
                      {inv.paymentMode === 'split' && (
                        <div className="text-[10px] text-[#475569] font-mono tabular-nums mt-0.5">
                          ₹{Number(inv.cashAmount || 0).toFixed(0)} Cash + ₹{Number(inv.upiAmount || 0).toFixed(0)} UPI
                        </div>
                      )}
                      {inv.transactionRef && <div className="text-[10px] text-[#64748B] mt-0.5 truncate max-w-[100px]" title={inv.transactionRef}>Ref: {inv.transactionRef}</div>}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-[#10213F]">{inv.items.length}</td>
                    <td className="p-3 text-right font-mono font-semibold tabular-nums text-[#15803D]">₹{inv.netPayable.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-center">
                      {inv.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#15803D]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" />
                          Completed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#B91C1C]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" />
                          Cancelled
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {inv.invoiceType === 'quotation' && (
                          <button
                            onClick={() => handleConvertToBill(inv)}
                            className="px-2 py-1 text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            title="Convert quotation into active invoice"
                          >
                            <FileCheck className="w-3.5 h-3.5 text-amber-600" />
                            <span>Convert</span>
                          </button>
                        )}

                        <button
                          onClick={() => handleShareWhatsApp(inv)}
                          className="p-1.5 text-[#64748B] hover:text-[#15803D] rounded hover:bg-[#DCFCE7] transition-colors cursor-pointer"
                          title="Share WhatsApp Receipt"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => { setSelectedInvoice(inv); setIsDetailModalOpen(true); }}
                          className="p-1.5 text-[#64748B] hover:text-[#2563EB] rounded hover:bg-[#DBEAFE] transition-colors cursor-pointer"
                          title="View Saved Invoice Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleReprintA5(inv)}
                          className="p-1.5 text-[#64748B] hover:text-[#15803D] rounded hover:bg-[#DCFCE7] transition-colors cursor-pointer"
                          title="Reprint A5 Invoice"
                        >
                          <Printer className="w-4 h-4" />
                        </button>

                        {inv.status === 'completed' && (
                          <button
                            onClick={() => handleOpenReversal(inv)}
                            className="p-1.5 text-[#64748B] hover:text-[#B91C1C] rounded hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                            title="Reverse / Cancel Sale"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setPendingDeleteInvoice(inv)}
                          className="p-1.5 text-[#64748B] hover:text-[#C62828] rounded hover:bg-[#FFEDEA] transition-colors cursor-pointer"
                          title="Delete Sale Permanently"
                          aria-label={`Delete ${inv.invoiceNumber}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Scalable Mobile & Desktop Pagination Footer */}
        {filteredInvoices.length > 0 && (
          <div className="px-3 py-2 border-t border-[#D8E1EC] bg-[#F8FAFC] flex flex-wrap items-center justify-between text-xs text-[#64748B] gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <span>
                Showing <span className="font-bold text-[#172B4D]">{(currentPage - 1) * pageSize + 1}</span> to{' '}
                <span className="font-bold text-[#172B4D]">{Math.min(currentPage * pageSize, filteredInvoices.length)}</span> of{' '}
                <span className="font-bold text-[#172B4D]">{filteredInvoices.length}</span> bills
              </span>
              <div className="hidden sm:flex items-center gap-1 text-[11px]">
                <span className="text-[#94A3B8]">| Per page:</span>
                {[25, 50, 100].map((sz) => (
                  <button
                    key={sz}
                    onClick={() => { setPageSize(sz); setCurrentPage(1); }}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${pageSize === sz ? 'bg-[#2563EB] text-white font-bold' : 'hover:bg-slate-200 text-slate-700'}`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-[#D8E1EC] font-semibold bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F5F9FF] text-[#172B4D] transition-colors cursor-pointer flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 font-mono font-bold text-[#172B4D]">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-[#D8E1EC] font-semibold bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F5F9FF] text-[#172B4D] transition-colors cursor-pointer flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Invoice Details Modal */}
      <Modal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        title={`Saved Invoice Details #${selectedInvoice?.invoiceNumber}`}
        subtitle="Saved line items, historical snapshots, and authoritative totals"
        maxWidth="3xl"
      >
        {selectedInvoice && (
          <div className="space-y-4 font-sans text-xs text-[#172B4D]">
            <div className="grid grid-cols-2 gap-3 p-3 bg-[#F5F9FF] border border-[#D8E1EC] rounded-lg font-mono">
              <div>
                <div>Customer Name: <strong className="text-[#172B4D]">{selectedInvoice.customerName}</strong></div>
                <div>Mobile: <span className="text-[#64748B]">{selectedInvoice.customerMobile || 'N/A'}</span></div>
                {selectedInvoice.customerGstin && <div>GSTIN: <span className="text-[#172B4D]">{selectedInvoice.customerGstin}</span></div>}
              </div>
              <div>
                <div>Date & Time: <span className="text-[#172B4D]">{selectedInvoice.date} {selectedInvoice.time}</span></div>
                <div>Document Type: <strong className={`uppercase ${
                  selectedInvoice.invoiceType === 'credit_note' ? 'text-emerald-700' :
                  selectedInvoice.invoiceType === 'bill_of_supply' ? 'text-purple-700' :
                  selectedInvoice.invoiceType === 'delivery_challan' ? 'text-orange-700' :
                  selectedInvoice.invoiceType === 'quotation' ? 'text-amber-600' : 'text-[#2563EB]'
                }`}>
                  {selectedInvoice.invoiceType === 'gst' ? 'GST Tax Invoice' :
                   selectedInvoice.invoiceType === 'credit_note' ? 'GST Credit Note' :
                   selectedInvoice.invoiceType === 'bill_of_supply' ? 'Bill of Supply' :
                   selectedInvoice.invoiceType === 'delivery_challan' ? 'Delivery Challan' :
                   selectedInvoice.invoiceType === 'quotation' ? 'Quotation / Estimate' : 'Simple Bill'}
                </strong></div>
                <div>Payment Mode: <strong className="text-[#15803D] uppercase">{selectedInvoice.paymentMode}</strong></div>
                <div>Billed By: <strong className="text-[#172B4D]">{selectedInvoice.createdBy || '—'}</strong>{selectedInvoice.createdByRole ? ` (${selectedInvoice.createdByRole.toUpperCase()})` : ''}</div>
                {selectedInvoice.transactionRef && <div>Transaction Ref / UTR: <span className="text-[#B45309]">{selectedInvoice.transactionRef}</span></div>}
              </div>

              {selectedInvoice.originalInvoiceNumber && (
                <div className="col-span-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <div className="text-[10px] font-bold uppercase text-emerald-800">Linked Original Invoice (CGST Rule 53):</div>
                  <div className="text-xs font-bold text-emerald-950 mt-0.5">
                    Invoice #{selectedInvoice.originalInvoiceNumber} {selectedInvoice.originalInvoiceDate ? `dated ${formatDate(selectedInvoice.originalInvoiceDate)}` : ''}
                    {selectedInvoice.returnReason ? ` • Reason: ${selectedInvoice.returnReason}` : ''}
                  </div>
                </div>
              )}

              {selectedInvoice.notes && (
                <div className="col-span-2 p-2.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg">
                  <div className="text-[10px] font-bold uppercase text-[#92400E]">Bill Remark / Narration:</div>
                  <div className="text-xs font-bold text-[#78350F] mt-0.5">{selectedInvoice.notes}</div>
                </div>
              )}
            </div>

            {/* Item Table */}
            <div className="overflow-x-auto border border-[#D8E1EC] rounded-lg bg-white">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-[#F1F5F9] text-[#172B4D] uppercase font-bold border-b border-[#D8E1EC]">
                  <tr>
                    <th className="p-2">Product</th>
                    <th className="p-2 text-center">Remark (Pack/HSN)</th>
                    <th className="p-2 text-center">Qty</th>
                    <th className="p-2 text-center">Free</th>
                    <th className="p-2 text-right">Rate</th>
                    <th className="p-2 text-right">MRP</th>
                    <th className="p-2 text-center">Disc %</th>
                    <th className="p-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {selectedInvoice.items.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td className="p-2 text-[#172B4D] font-semibold">{item.productName}</td>
                      <td className="p-2 text-center text-[#64748B] text-[10px] font-mono">{item.pack} {item.hsnCode ? `| HSN:${item.hsnCode}` : ''}</td>
                      <td className="p-2 text-center text-[#15803D] font-bold font-mono">{item.qty} {item.unit}</td>
                      <td className="p-2 text-center text-[#B45309] font-mono">{item.freeQty > 0 ? item.freeQty : '-'}</td>
                      <td className="p-2 text-right font-mono">₹{item.unitRate.toFixed(2)}</td>
                      <td className="p-2 text-right text-[#64748B] font-mono">₹{item.mrp.toFixed(2)}</td>
                      <td className="p-2 text-center font-mono">{item.discountPct}%</td>
                      <td className="p-2 text-right font-bold text-[#123B70] font-mono">₹{item.totalAmount.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Authoritative Totals */}
            <div className="p-3 bg-[#F5F9FF] border border-[#D8E1EC] rounded-lg space-y-1 text-right text-xs font-mono">
              <div className="flex justify-between text-[#64748B]"><span>Taxable Subtotal:</span><span>₹{selectedInvoice.subtotal.toFixed(2)}</span></div>
              {selectedInvoice.totalDiscount > 0 && <div className="flex justify-between text-[#15803D]"><span>Total Discount:</span><span>- ₹{selectedInvoice.totalDiscount.toFixed(2)}</span></div>}
              {selectedInvoice.isInterstate ? (
                <div className="flex justify-between text-[#64748B]"><span>IGST Total:</span><span>₹{selectedInvoice.igstTotal.toFixed(2)}</span></div>
              ) : (
                <>
                  <div className="flex justify-between text-[#64748B]"><span>CGST Total:</span><span>₹{selectedInvoice.cgstTotal.toFixed(2)}</span></div>
                  <div className="flex justify-between text-[#64748B]"><span>SGST Total:</span><span>₹{selectedInvoice.sgstTotal.toFixed(2)}</span></div>
                </>
              )}
              {selectedInvoice.freightAmount > 0 && <div className="flex justify-between text-[#64748B]"><span>Freight Overhead:</span><span>₹{selectedInvoice.freightAmount.toFixed(2)}</span></div>}
              <div className="flex justify-between text-[#64748B]"><span>Round Off:</span><span>{selectedInvoice.roundOff >= 0 ? '+' : ''}₹{selectedInvoice.roundOff.toFixed(2)}</span></div>
              <div className="flex justify-between text-base font-extrabold text-[#123B70] pt-1 border-t border-[#D8E1EC] mt-1">
                <span>NET PAYABLE (SAVED):</span>
                <span>{formatCurrency(selectedInvoice.netPayable)}</span>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex flex-wrap items-center justify-between pt-3 border-t border-[#D8E1EC] gap-2">
              <div className="flex items-center gap-2">
                {selectedInvoice.status === 'completed' && selectedInvoice.invoiceType !== 'credit_note' && selectedInvoice.invoiceType !== 'quotation' && (
                  <button
                    type="button"
                    onClick={() => handleOpenCreditNote(selectedInvoice)}
                    className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Issue GST Credit Note / Sales Return against this invoice"
                  >
                    <RotateCcw className="w-4 h-4 text-emerald-600" /> Issue Credit Note / Return
                  </button>
                )}

                {selectedInvoice.status === 'completed' ? (
                  <button
                    type="button"
                    onClick={() => handleOpenReversal(selectedInvoice)}
                    className="px-3 py-2 bg-[#FEE2E2] hover:bg-[#FECDD3] text-[#B91C1C] border border-[#FCA5A5] rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" /> Cancel / Reverse
                  </button>
                ) : (
                  <Badge variant="rose">CANCELLED / REVERSED</Badge>
                )}
              </div>
              
              <div className="flex items-center gap-2">
                {selectedInvoice.invoiceType === 'quotation' && (
                  <button
                    type="button"
                    onClick={() => {
                      handleConvertToBill(selectedInvoice);
                      setIsDetailModalOpen(false);
                    }}
                    className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-lg text-xs font-black flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    title="Load quotation to invoice customer"
                  >
                    <FileCheck className="w-4 h-4" /> Convert to Active Bill
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleReprintA5(selectedInvoice)}
                  className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print / Share Invoice
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Controlled Invoice Reversal Modal */}
      <Modal
        isOpen={isReversalModalOpen}
        onClose={() => setIsReversalModalOpen(false)}
        title={`Confirm Reversal - Invoice #${selectedInvoice?.invoiceNumber}`}
        subtitle="Stock restoration & audit trail recording workflow"
        maxWidth="lg"
      >
        <div className="space-y-4 font-sans text-xs">
          <div className="p-3 bg-[#FEE2E2] border border-[#FCA5A5] rounded-lg text-xs text-[#B91C1C]">
            <strong>Warning:</strong> Reversing an invoice will restore the product stock quantities in database, set invoice status to <code>cancelled</code>, and write an immutable audit log record.
          </div>

          <div>
            <label className="block text-xs font-bold text-[#172B4D] mb-1">
              Standardized Void Reason <span className="text-red-600 font-black">*</span>
            </label>
            <select
              value={reversalReasonCode}
              onChange={(e) => setReversalReasonCode(e.target.value as any)}
              className="w-full mb-2.5 px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-bold text-[#172B4D] focus:outline-none focus:border-[#B91C1C]"
            >
              <option value="Customer Cancelled">Customer Cancelled</option>
              <option value="Wrong Entry">Wrong Entry</option>
              <option value="Duplicate Bill">Duplicate Bill</option>
              <option value="Test Bill">Test Bill</option>
            </select>
            <label className="block text-xs font-bold text-[#172B4D] mb-1">Reason Note / Explanation *</label>
            <textarea
              rows={3}
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="e.g. Customer returned merchandise / Billed wrong item by cashier..."
              className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#B91C1C]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSubmittingReversal}
              onClick={() => setIsReversalModalOpen(false)}
              className="px-4 py-2 bg-white hover:bg-[#F5F9FF] text-[#172B4D] border border-[#D8E1EC] rounded-lg text-xs font-semibold cursor-pointer"
            >
              Back
            </button>

            <button
              type="button"
              disabled={isSubmittingReversal}
              onClick={handleConfirmReversal}
              className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
            >
              {isSubmittingReversal ? 'Processing Reversal...' : 'Confirm Reversal & Restore Stock'}
            </button>
          </div>
        </div>
      </Modal>

      {/* CSV Data Export Modal */}
      <Modal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        title="Export Operational Data (CSV)"
        subtitle="Export sales, products, payments and stock ledger reports"
        maxWidth="lg"
      >
        <div className="space-y-3 font-sans text-xs">
          <div className="p-3 bg-[#F5F9FF] border border-[#D8E1EC] rounded-lg text-xs text-[#64748B]">
            Select a report to download in standard CSV format suitable for Microsoft Excel or accounting audit.
          </div>

          <div className="grid grid-cols-1 gap-2">
            <button
              onClick={() => { setIsExportModalOpen(false); setIsShareReportsModalOpen(true); }}
              className="p-3 bg-gradient-to-r from-[#EFF6FF] to-[#DBEAFE]/40 border-2 border-[#3B82F6] rounded-xl text-left flex items-center justify-between text-xs transition-all cursor-pointer shadow-xs hover:border-[#1D4ED8]"
            >
              <div>
                <div className="font-black text-[#1E3A8A] flex items-center gap-1.5">
                  <span>★ Share Reports Pack with CA (Excel & PDF)</span>
                  <span className="text-[9px] font-bold bg-[#2563EB] text-white px-1.5 py-0.2 rounded">Recommended</span>
                </div>
                <div className="text-[11px] text-[#475569] mt-0.5">Generate multi-sheet workbook, rate-wise GST matrix, customer/supplier ledgers, and share on WhatsApp.</div>
              </div>
              <Share2 className="w-4 h-4 text-[#2563EB] shrink-0 ml-2" />
            </button>

            <button
              onClick={() => {
                const costMap = new Map(products.map((p) => [p.id, Number(p.purchaseRate || 0)]));
                const headers = ['Date', 'Invoice #', 'Customer', 'Sales Revenue', 'Purchase Cost', 'Gross Profit', 'Margin %'];
                const csvRows = todayCompleted.map((inv) => {
                  const cost = (inv.items || []).reduce(
                    (s, it) => s + (Number(it.qty || 0) + Number(it.freeQty || 0)) * (costMap.get(it.productId) || 0),
                    0
                  );
                  const profit = inv.netPayable - cost;
                  const margin = inv.netPayable > 0 ? (profit / inv.netPayable) * 100 : 0;
                  return [
                    inv.date,
                    inv.invoiceNumber,
                    `"${(inv.customerName || 'Cash Customer').replace(/"/g, '""')}"`,
                    inv.netPayable.toFixed(2),
                    cost.toFixed(2),
                    profit.toFixed(2),
                    margin.toFixed(1),
                  ];
                });
                const csv = [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\n');
                const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `gross-profit-report-${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                onToast('success', 'Gross Profit Exported', `Exported ${todayCompleted.length} bills.`);
              }}
              className="p-3 bg-white hover:bg-[#ECFDF5] border border-[#BBF7D0] rounded-xl text-left flex items-center justify-between text-xs transition-colors cursor-pointer shadow-xs"
            >
              <div>
                <div className="font-bold text-[#0F766E]">Gross Profit & Margin Report CSV</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">Bill-wise Sales Revenue, Purchase Cost, Gross Profit, and Margin %.</div>
              </div>
              <Download className="w-4 h-4 text-[#0F766E] shrink-0 ml-2" />
            </button>

            <button
              onClick={() => { exportInvoiceHeadersCSV(filteredInvoices); onToast('success', 'CSV Exported', `Exported ${filteredInvoices.length} invoice headers.`); }}
              className="p-3 bg-white hover:bg-[#F0F6FF] border border-[#D8E1EC] rounded-xl text-left flex items-center justify-between text-xs transition-colors cursor-pointer shadow-xs"
            >
              <div>
                <div className="font-bold text-[#15803D]">1. Invoice Summary Headers CSV</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">Includes invoice numbers, totals, discounts, taxes, customer details, payment modes.</div>
              </div>
              <Download className="w-4 h-4 text-[#15803D] shrink-0 ml-2" />
            </button>

            <button
              onClick={() => { exportInvoiceItemsCSV(filteredInvoices); onToast('success', 'CSV Exported', 'Exported invoice line items.'); }}
              className="p-3 bg-white hover:bg-[#F0F6FF] border border-[#D8E1EC] rounded-xl text-left flex items-center justify-between text-xs transition-colors cursor-pointer shadow-xs"
            >
              <div>
                <div className="font-bold text-[#2563EB]">2. Invoice Line Items Detailed CSV</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">Includes item-level snapshots, quantities, free quantities, rates, MRPs, item discounts, GST breakdown.</div>
              </div>
              <Download className="w-4 h-4 text-[#2563EB] shrink-0 ml-2" />
            </button>

            <button
              onClick={() => { exportPaymentsCSV(filteredInvoices); onToast('success', 'CSV Exported', 'Exported payment log report.'); }}
              className="p-3 bg-white hover:bg-[#F0F6FF] border border-[#D8E1EC] rounded-xl text-left flex items-center justify-between text-xs transition-colors cursor-pointer shadow-xs"
            >
              <div>
                <div className="font-bold text-[#B45309]">3. Payments Log CSV</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">Includes payment methods (Cash, UPI), paid amounts, and UTR transaction references.</div>
              </div>
              <Download className="w-4 h-4 text-[#B45309] shrink-0 ml-2" />
            </button>

            <button
              onClick={() => { exportProductsCSV(products); onToast('success', 'CSV Exported', `Exported ${products.length} product records.`); }}
              className="p-3 bg-white hover:bg-[#F0F6FF] border border-[#D8E1EC] rounded-xl text-left flex items-center justify-between text-xs transition-colors cursor-pointer shadow-xs"
            >
              <div>
                <div className="font-bold text-[#0369A1]">4. Products Catalogue CSV</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">Includes SKUs, barcodes, names, MRPs, selling rates, GST rates, HSN codes, stock quantities.</div>
              </div>
              <Download className="w-4 h-4 text-[#0369A1] shrink-0 ml-2" />
            </button>

            <button
              onClick={handleExportStockMovements}
              className="p-3 bg-white hover:bg-[#F0F6FF] border border-[#D8E1EC] rounded-xl text-left flex items-center justify-between text-xs transition-colors cursor-pointer shadow-xs"
            >
              <div>
                <div className="font-bold text-[#B91C1C]">5. Stock Movements Audit Ledger CSV</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">Includes full stock audit history (sales, returns, adjustments, previous & new stock).</div>
              </div>
              <Download className="w-4 h-4 text-[#B91C1C] shrink-0 ml-2" />
            </button>
          </div>
        </div>
      </Modal>

      {/* Share Reports with CA Dedicated Modal */}
      <ShareReportsModal
        isOpen={isShareReportsModalOpen}
        onClose={() => setIsShareReportsModalOpen(false)}
        onToast={onToast}
      />

      {/* Statutory Credit Note / Sales Return Modal (CGST Rule 53) */}
      <CreditNoteModal
        isOpen={isCreditNoteModalOpen}
        onClose={() => {
          setIsCreditNoteModalOpen(false);
          setCreditNoteTargetInvoice(null);
        }}
        invoice={creditNoteTargetInvoice}
        onSuccess={handleCreditNoteSuccess}
        onToast={onToast}
      />

      {/* Universal Print & Share Preview Modal */}
      <A5PrintPreviewModal
        isOpen={isPreviewModalOpen}
        onClose={() => {
          setIsPreviewModalOpen(false);
          setPreviewInvoice(null);
        }}
        invoice={previewInvoice}
        shopProfile={shopProfile}
        printSettings={printSettings}
      />

      {/* Manager / Admin PIN Override for Invoice Reversal */}
      <PinUnlockModal
        isOpen={pendingReversalInvoice !== null}
        title="Admin PIN Override Required"
        subtitle="Enter Admin PIN to authorize invoice cancellation & stock reversal"
        expectedPinHash={billingSettings?.adminPinHash || ''}
        onClose={() => setPendingReversalInvoice(null)}
        onSuccess={() => {
          const target = pendingReversalInvoice;
          setPendingReversalInvoice(null);
          if (target) {
            setSelectedInvoice(target);
            setReversalReasonCode('Customer Cancelled');
            setReversalReason('');
            setReversalApprovedBy('Admin PIN Override');
            setIsReversalModalOpen(true);
          }
        }}
      />

      {/* Manager / Admin PIN Override for >2 Reprints */}
      <PinUnlockModal
        isOpen={pendingReprintInvoice !== null}
        title="Manager PIN Required for Reprint"
        subtitle="Settled bill has already been printed twice. Enter Admin PIN to authorize reprint."
        expectedPinHash={billingSettings?.adminPinHash || ''}
        onClose={() => setPendingReprintInvoice(null)}
        onSuccess={() => {
          const target = pendingReprintInvoice;
          setPendingReprintInvoice(null);
          if (target) {
            executeReprint(target, 'Admin PIN Override');
          }
        }}
      />

      {/* Admin Password Gate for Permanent Sales Deletion (00000) */}
      <PinUnlockModal
        isOpen={pendingDeleteInvoice !== null}
        title="Admin Password Required"
        subtitle={
          pendingDeleteInvoice
            ? `Permanently delete ${pendingDeleteInvoice.invoiceNumber} from database`
            : 'Permanently delete sale from database'
        }
        description="Deleted sales are removed directly from the database and excluded from all reports."
        inputLabel="Admin Password"
        maxLength={12}
        expectedPinHash={SALES_DELETE_PASSWORD_HASH}
        onClose={() => setPendingDeleteInvoice(null)}
        onSuccess={async () => {
          const target = pendingDeleteInvoice;
          setPendingDeleteInvoice(null);
          if (!target) return;
          try {
            const count = await permanentlyDeleteInvoices([target.id]);
            onToast(
              'success',
              'Sale Deleted',
              `${count} sale record removed permanently from database.`
            );
          } catch (err: any) {
            onToast('error', 'Delete Failed', err?.message || 'Could not delete sale.');
          }
        }}
      />
    </div>
  );
};
