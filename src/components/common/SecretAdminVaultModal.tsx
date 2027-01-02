import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileJson, Package, Receipt, Users, Trash2, RefreshCw } from 'lucide-react';
import { Modal } from './Modal';
import {
  exportFullLocalBackupJson,
  exportInvoiceHeadersCSV,
  exportMasterFullDataExcel,
  exportProductsCSV,
} from '../../lib/exportProcessor';
import { useProductStore } from '../../store/useProductStore';
import { useSalesStore } from '../../store/useSalesStore';
import { useCustomerStore } from '../../store/useCustomerStore';
import type { Invoice } from '../../types';

export type SecretVaultTab = 'exports' | 'deleted_sales';

interface SecretAdminVaultModalProps {
  isOpen: boolean;
  initialTab: SecretVaultTab;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export const SecretAdminVaultModal: React.FC<SecretAdminVaultModalProps> = ({
  isOpen,
  initialTab,
  onClose,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<SecretVaultTab>(initialTab);
  const [isExportingMaster, setIsExportingMaster] = useState(false);

  // Deleted Sales Archive state
  const fetchDeletedInvoicesFromCloud = useSalesStore((s) => s.fetchDeletedInvoicesFromCloud);
  const [deletedInvoices, setDeletedInvoices] = useState<Invoice[]>([]);
  const [isLoadingDeletedSales, setIsLoadingDeletedSales] = useState(false);
  const [hasLoadedDeleted, setHasLoadedDeleted] = useState(false);
  const [deletedSalesSearch, setDeletedSalesSearch] = useState('');
  const [deletedDateFrom, setDeletedDateFrom] = useState('');
  const [deletedDateTo, setDeletedDateTo] = useState('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (initialTab === 'deleted_sales') {
        void loadDeletedSales();
      }
    } else {
      setHasLoadedDeleted(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (isOpen && activeTab === 'deleted_sales' && !hasLoadedDeleted && !isLoadingDeletedSales) {
      void loadDeletedSales();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isOpen]);

  const loadDeletedSales = async () => {
    setIsLoadingDeletedSales(true);
    try {
      const list = await fetchDeletedInvoicesFromCloud();
      setDeletedInvoices(list);
      setHasLoadedDeleted(true);
    } catch (err: any) {
      onToast('error', 'Load Failed', err?.message || 'Could not load deleted sales from Supabase.');
    } finally {
      setIsLoadingDeletedSales(false);
    }
  };

  const filteredDeletedInvoices = deletedInvoices.filter((inv) => {
    const q = deletedSalesSearch.trim().toLowerCase();
    if (q) {
      const match =
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.customerName || '').toLowerCase().includes(q) ||
        (inv.customerMobile || '').includes(q);
      if (!match) return false;
    }
    if (deletedDateFrom && inv.date < deletedDateFrom) return false;
    if (deletedDateTo && inv.date > deletedDateTo) return false;
    return true;
  });

  const handleExportMasterExcel = async () => {
    setIsExportingMaster(true);
    try {
      const res = await exportMasterFullDataExcel();
      const total = Object.values(res.counts).reduce((a, b) => a + b, 0);
      const now = new Date().toLocaleDateString('en-IN');
      localStorage.setItem('webrajya_last_backup_date', now);
      onToast('success', 'Master Excel Exported', `${total} records exported across 13 sheets.`);
    } catch (err: any) {
      onToast('error', 'Export Failed', err?.message || 'Could not generate Master Excel.');
    } finally {
      setIsExportingMaster(false);
    }
  };

  const handleExportJsonBackup = async () => {
    setIsExportingMaster(true);
    try {
      await exportFullLocalBackupJson();
      const now = new Date().toLocaleDateString('en-IN');
      localStorage.setItem('webrajya_last_backup_date', now);
      onToast('success', 'JSON Backup Exported', 'Complete local + settings snapshot downloaded.');
    } catch (err: any) {
      onToast('error', 'Export Failed', err?.message || 'Could not generate JSON backup.');
    } finally {
      setIsExportingMaster(false);
    }
  };

  const handleExportProductsCsv = () => {
    const products = useProductStore.getState().products;
    if (products.length === 0) {
      onToast('info', 'No Products', 'No products available to export.');
      return;
    }
    exportProductsCSV(products);
    onToast('success', 'Products Exported', `${products.length} products exported to CSV.`);
  };

  const handleExportSalesCsv = () => {
    const invoices = useSalesStore.getState().invoices;
    if (invoices.length === 0) {
      onToast('info', 'No Sales', 'No sales invoices available to export.');
      return;
    }
    exportInvoiceHeadersCSV(invoices);
    onToast('success', 'Sales Exported', `${invoices.length} invoices exported to CSV.`);
  };

  const handleExportCustomersCsv = () => {
    const customers = useCustomerStore.getState().customers;
    if (customers.length === 0) {
      onToast('info', 'No Customers', 'No customers available to export.');
      return;
    }
    const headers = ['Name', 'Mobile', 'GSTIN', 'Address', 'Khata Balance', 'Wallet Balance'];
    const rows = customers.map((c) => [
      `"${(c.name || '').replace(/"/g, '""')}"`,
      c.mobile || '',
      c.gstin || '',
      `"${(c.address || '').replace(/"/g, '""')}"`,
      (c.creditBalance || 0).toFixed(2),
      (c.walletBalance || 0).toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Customers_Khata_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('success', 'Customers Exported', `${customers.length} customers exported to CSV.`);
  };

  const handleExportDeletedSalesCsv = () => {
    const headers = ['Bill No', 'Bill Date', 'Deleted At', 'Customer', 'Mobile', 'Items', 'Mode', 'Net Amount'];
    const rows = filteredDeletedInvoices.map((inv) => [
      inv.invoiceNumber,
      inv.date,
      inv.deletedAt ? new Date(inv.deletedAt).toLocaleString('en-IN') : '',
      `"${(inv.customerName || 'Cash Customer').replace(/"/g, '""')}"`,
      inv.customerMobile || '',
      inv.items?.length || 0,
      inv.paymentMode,
      inv.netPayable.toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Deleted_Sales_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={activeTab === 'exports' ? 'Admin Data Exports' : 'Deleted Sales Archive (Supabase)'}
      subtitle={
        activeTab === 'exports'
          ? 'Centralized export vault for Excel, JSON backups, and CSV reports'
          : 'Bills removed from Sales & counter reports remain preserved here in Supabase'
      }
      maxWidth="4xl"
    >
      <div className="space-y-4">
        {/* Vault Section Switcher */}
        <div className="flex items-center gap-2 border-b border-[#CDD2D6] pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('exports')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'exports'
                ? 'bg-[#1F4E8C] text-white'
                : 'bg-[#F1F5F9] text-[#4C555E] hover:bg-[#E2E8F0]'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            All Exports
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deleted_sales')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'deleted_sales'
                ? 'bg-[#991B1B] text-white'
                : 'bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2]'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Deleted Sales Archive
          </button>
        </div>

        {activeTab === 'exports' ? (
          <div className="space-y-3">
            {/* Master Full Backups */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl border border-[#CDD2D6] bg-[#F8FAFC] flex flex-col justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#E7F6EC] border border-[#15803D]/20 flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-4 h-4 text-[#15803D]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#171B1F]">Master Full Excel (.xlsx)</div>
                    <p className="text-xs text-[#4C555E] mt-0.5">
                      13-sheet workbook covering Products, Sales, Customers, Stock Movements, POs, Expenses &amp; Settings.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isExportingMaster}
                  onClick={() => void handleExportMasterExcel()}
                  className="w-full h-9 px-3 bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isExportingMaster ? 'Exporting...' : 'Download Master Excel'}
                </button>
              </div>

              <div className="p-4 rounded-xl border border-[#CDD2D6] bg-[#F8FAFC] flex flex-col justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#ECF0FF] border border-[#1F4E8C]/20 flex items-center justify-center shrink-0">
                    <FileJson className="w-4 h-4 text-[#1F4E8C]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#171B1F]">Complete JSON Backup (.json)</div>
                    <p className="text-xs text-[#4C555E] mt-0.5">
                      Full machine-readable local snapshot for disaster recovery &amp; restoring via Backup Settings.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isExportingMaster}
                  onClick={() => void handleExportJsonBackup()}
                  className="w-full h-9 px-3 bg-[#1F4E8C] hover:bg-[#163B6B] disabled:opacity-50 text-white rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isExportingMaster ? 'Exporting...' : 'Download JSON Backup'}
                </button>
              </div>
            </div>

            {/* Individual CSV Exports */}
            <div className="border border-[#CDD2D6] rounded-xl divide-y divide-[#E2E8F0] bg-white">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Package className="w-4 h-4 text-[#4C555E]" />
                  <div>
                    <div className="text-xs font-bold text-[#171B1F]">Products &amp; Catalog CSV</div>
                    <div className="text-[11px] text-[#4C555E]">All products, barcodes, MRP, purchase &amp; selling rates</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportProductsCsv}
                  className="h-8 px-3 bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] rounded-lg text-xs font-semibold text-[#171B1F] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Receipt className="w-4 h-4 text-[#4C555E]" />
                  <div>
                    <div className="text-xs font-bold text-[#171B1F]">Sales Invoices CSV</div>
                    <div className="text-[11px] text-[#4C555E]">All active sales bills, totals, payment modes &amp; GST</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportSalesCsv}
                  className="h-8 px-3 bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] rounded-lg text-xs font-semibold text-[#171B1F] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-[#4C555E]" />
                  <div>
                    <div className="text-xs font-bold text-[#171B1F]">Customers &amp; Khata CSV</div>
                    <div className="text-[11px] text-[#4C555E]">Customer directory, mobile numbers &amp; Khata balances</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportCustomersCsv}
                  className="h-8 px-3 bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] rounded-lg text-xs font-semibold text-[#171B1F] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FCA5A5]">
                <div className="text-[11px] font-semibold text-[#991B1B]">Deleted Bills</div>
                <div className="text-lg font-bold text-[#7F1D1D] tabular-nums">{filteredDeletedInvoices.length}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#CDD2D6]">
                <div className="text-[11px] font-semibold text-[#4C555E]">Total Amount</div>
                <div className="text-lg font-bold text-[#171B1F] tabular-nums">
                  ₹{filteredDeletedInvoices.reduce((s, i) => s + (i.netPayable || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#E7F6EC] border border-[#15803D]/30">
                <div className="text-[11px] font-semibold text-[#15803D]">Cash</div>
                <div className="text-lg font-bold text-[#171B1F] tabular-nums">
                  ₹{filteredDeletedInvoices.filter((i) => i.paymentMode === 'cash').reduce((s, i) => s + (i.netPayable || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#ECF0FF] border border-[#1F4E8C]/30">
                <div className="text-[11px] font-semibold text-[#1F4E8C]">UPI / Other</div>
                <div className="text-lg font-bold text-[#171B1F] tabular-nums">
                  ₹{filteredDeletedInvoices.filter((i) => i.paymentMode !== 'cash').reduce((s, i) => s + (i.netPayable || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={deletedSalesSearch}
                onChange={(e) => setDeletedSalesSearch(e.target.value)}
                placeholder="Search bill #, customer, mobile..."
                className="flex-1 min-w-[180px] h-9 px-3 bg-white border border-[#CDD2D6] rounded-lg text-xs text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
              />
              <input
                type="date"
                value={deletedDateFrom}
                onChange={(e) => setDeletedDateFrom(e.target.value)}
                className="h-9 px-2.5 bg-white border border-[#CDD2D6] rounded-lg text-xs text-[#171B1F]"
              />
              <span className="text-xs text-[#4C555E]">to</span>
              <input
                type="date"
                value={deletedDateTo}
                onChange={(e) => setDeletedDateTo(e.target.value)}
                className="h-9 px-2.5 bg-white border border-[#CDD2D6] rounded-lg text-xs text-[#171B1F]"
              />
              <button
                type="button"
                onClick={() => { void loadDeletedSales(); }}
                disabled={isLoadingDeletedSales}
                className="h-9 px-3 bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] rounded-lg text-xs font-semibold text-[#171B1F] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDeletedSales ? 'animate-spin' : ''}`} />
                {isLoadingDeletedSales ? 'Loading...' : 'Refresh'}
              </button>
              <button
                type="button"
                onClick={handleExportDeletedSalesCsv}
                disabled={filteredDeletedInvoices.length === 0}
                className="h-9 px-3 bg-[#1F4E8C] hover:bg-[#163B6B] disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>

            {/* Table */}
            <div className="border border-[#CDD2D6] rounded-lg overflow-auto max-h-[50vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#EDEFF0] text-[#4C555E] sticky top-0">
                  <tr>
                    <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Bill #</th>
                    <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Bill Date</th>
                    <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Deleted At</th>
                    <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Customer</th>
                    <th className="p-2.5 font-semibold border-b border-[#CDD2D6] text-center">Items</th>
                    <th className="p-2.5 font-semibold border-b border-[#CDD2D6]">Mode</th>
                    <th className="p-2.5 font-semibold border-b border-[#CDD2D6] text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {isLoadingDeletedSales ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-[#4C555E]">Loading deleted sales from Supabase...</td>
                    </tr>
                  ) : filteredDeletedInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-[#4C555E]">No deleted sales found.</td>
                    </tr>
                  ) : (
                    filteredDeletedInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-[#F8FAFC]">
                        <td className="p-2.5 font-semibold text-[#991B1B]">{inv.invoiceNumber}</td>
                        <td className="p-2.5 tabular-nums">{inv.date}</td>
                        <td className="p-2.5 tabular-nums text-[#4C555E]">
                          {inv.deletedAt ? new Date(inv.deletedAt).toLocaleString('en-IN') : '—'}
                        </td>
                        <td className="p-2.5">
                          <div className="font-medium text-[#171B1F]">{inv.customerName || 'Cash Customer'}</div>
                          {inv.customerMobile && <div className="text-[11px] text-[#4C555E]">{inv.customerMobile}</div>}
                        </td>
                        <td className="p-2.5 text-center tabular-nums">{inv.items?.length || 0}</td>
                        <td className="p-2.5 uppercase font-medium">{inv.paymentMode}</td>
                        <td className="p-2.5 text-right font-bold tabular-nums">₹{inv.netPayable.toFixed(2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
