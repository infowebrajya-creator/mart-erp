import React, { useEffect, useMemo, useState } from 'react';
import { Download, History, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { Modal } from '../common/Modal';
import type { AuditLog } from '../../types';
import {
  downloadInventoryChangeLogCsv,
  fetchInventoryAuditLogs,
  formatChangesSummary,
} from '../../lib/inventoryAuditLog';

interface InventoryChangeLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const ACTION_LABELS: Record<string, string> = {
  INVENTORY_PRODUCT_CREATE: 'Product Added',
  INVENTORY_PRODUCT_UPDATE: 'Record Edited',
  INVENTORY_PRODUCT_DELETE: 'Product Deleted',
  INVENTORY_STATUS_TOGGLE: 'Status Toggled',
  INVENTORY_STOCK_ADJUST: 'Stock Adjusted',
  INVENTORY_BATCH_RESTOCK: 'Quick Restock',
};

export const InventoryChangeLogModal: React.FC<InventoryChangeLogModalProps> = ({
  isOpen,
  onClose,
  onToast,
}) => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [nonAdminOnly, setNonAdminOnly] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadLogs = async () => {
    setIsLoading(true);
    try {
      const data = await fetchInventoryAuditLogs();
      setLogs(data);
    } catch (err: any) {
      onToast('error', 'Failed to load change log', err?.message || 'Unable to fetch audit logs.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadLogs();
    }
  }, [isOpen]);

  const filteredLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    return logs.filter((log) => {
      const details = log.details || {};
      const role = String(log.userRole || details.changedByRole || '').toLowerCase();
      if (nonAdminOnly && role === 'admin') return false;

      const createdMs = new Date(log.createdAt).getTime();
      if (fromMs !== null && createdMs < fromMs) return false;
      if (toMs !== null && createdMs > toMs) return false;

      if (q) {
        const staffName = String(log.createdBy || details.changedByName || '').toLowerCase();
        const prodName = String(details.productName || '').toLowerCase();
        const sku = String(details.sku || '').toLowerCase();
        const reason = String(details.reason || '').toLowerCase();
        const summary = formatChangesSummary(log).toLowerCase();
        if (
          !staffName.includes(q) &&
          !prodName.includes(q) &&
          !sku.includes(q) &&
          !reason.includes(q) &&
          !summary.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [logs, nonAdminOnly, searchText, fromDate, toDate]);

  const handleDownload = () => {
    if (filteredLogs.length === 0) {
      onToast('info', 'No Records', 'No matching inventory change logs to download.');
      return;
    }
    const prefix = nonAdminOnly ? 'inventory-non-admin-changelog' : 'inventory-full-changelog';
    downloadInventoryChangeLogCsv(filteredLogs, prefix);
    onToast('success', 'Report Downloaded', `Exported ${filteredLogs.length} change log record(s) to CSV.`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Inventory Change Log Report"
      subtitle="Track and download inventory/product changes made by staff"
      maxWidth="4xl"
    >
      <div className="space-y-4 font-sans text-[#172B4D]">
        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search product, SKU, staff, reason..."
                className="w-full h-9 pl-8 pr-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium"
              title="From Date"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-medium"
              title="To Date"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={nonAdminOnly}
                onChange={(e) => setNonAdminOnly(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-600 cursor-pointer"
              />
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              <span>Non-Admin Only</span>
            </label>

            <button
              type="button"
              onClick={loadLogs}
              disabled={isLoading}
              className="h-9 px-3 rounded-lg bg-white border border-[#CBD5E1] hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="h-9 px-3.5 rounded-lg bg-[#0F766E] hover:bg-[#0D6960] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV ({filteredLogs.length})</span>
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="border border-[#E2E8F0] rounded-xl overflow-hidden max-h-[55vh] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F1F5F9] text-[#475569] uppercase text-[10px] font-extrabold sticky top-0 z-10">
              <tr>
                <th className="py-2.5 px-3">Date & Time</th>
                <th className="py-2.5 px-3">Changed By</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3">Changes (Old → New)</th>
                <th className="py-2.5 px-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] bg-white">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#64748B]">
                    Loading inventory change logs...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#64748B]">
                    <div className="flex flex-col items-center gap-1.5">
                      <History className="w-6 h-6 text-[#94A3B8]" />
                      <span className="font-semibold">
                        {nonAdminOnly
                          ? 'No non-admin inventory changes found for the selected filters.'
                          : 'No inventory change logs recorded yet.'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const details = log.details || {};
                  const staffName = log.createdBy || details.changedByName || 'Unknown';
                  const role = String(log.userRole || details.changedByRole || 'staff').toUpperCase();
                  const isStaff = role !== 'ADMIN';
                  return (
                    <tr key={log.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#475569] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-[#0F172A]">{staffName}</div>
                        <span
                          className={`inline-block mt-0.5 text-[10px] px-1.5 py-0.2 rounded font-extrabold ${
                            isStaff
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-purple-50 text-purple-700 border border-purple-200'
                          }`}
                        >
                          {role}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#1E293B] whitespace-nowrap">
                        {ACTION_LABELS[log.action] || log.action}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#0F172A]">{details.productName || log.recordId}</div>
                        {details.sku && (
                          <div className="text-[10px] font-mono text-[#64748B]">SKU: {details.sku}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#0F172A] max-w-[260px] break-words">
                        {formatChangesSummary(log)}
                      </td>
                      <td className="py-2.5 px-3 text-[#475569] max-w-[180px] break-words">
                        {details.reason || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
};
