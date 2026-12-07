import React, { useEffect, useMemo } from 'react';
import { BarChart3, Boxes, Download, FileSpreadsheet, IndianRupee, Receipt, Users, ArrowRight, History } from 'lucide-react';
import { Modal } from './Modal';
import { useSalesStore } from '../../store/useSalesStore';
import { useProductStore } from '../../store/useProductStore';
import { useCustomerStore } from '../../store/useCustomerStore';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { formatCurrency } from '../../utils/formatters';

interface EssentialReportsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (section: 'sales' | 'inventory' | 'customers') => void;
  onOpenCaReports: () => void;
  onOpenCashRegister: () => void;
  onOpenInventoryChangeLog?: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const EssentialReportsModal: React.FC<EssentialReportsModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenCaReports,
  onOpenCashRegister,
  onOpenInventoryChangeLog,
  onToast,
}) => {
  const { invoices } = useSalesStore();
  const { products } = useProductStore();
  const { customers } = useCustomerStore();
  const { suppliers, loadSuppliers } = usePurchaseStore();

  useEffect(() => {
    if (isOpen) {
      void loadSuppliers();
    }
  }, [isOpen, loadSuppliers]);

  const todayStr = new Date().toLocaleDateString('en-CA');

  const summary = useMemo(() => {
    const todayCompleted = invoices.filter(
      (i) => i.date === todayStr && i.status === 'completed' && i.invoiceType !== 'quotation'
    );
    const todaySales = todayCompleted.reduce((s, i) => s + i.netPayable, 0);
    const costMap = new Map(products.map((p) => [p.id, Number(p.purchaseRate || 0)]));
    let todayCost = 0;
    for (const inv of todayCompleted) {
      for (const it of inv.items || []) {
        todayCost += (Number(it.qty || 0) + Number(it.freeQty || 0)) * (costMap.get(it.productId) || 0);
      }
    }
    const todayProfit = todaySales - todayCost;

    const lowStockCount = products.filter(
      (p) => p.isActive !== false && p.stockQty <= p.minStockLevel
    ).length;

    const totalCustomerDue = customers.reduce((s, c) => s + Number(c.creditBalance || 0), 0);
    const totalSupplierDue = suppliers.reduce((s, sup) => s + Number(sup.balancePayable || 0), 0);

    return {
      todayBills: todayCompleted.length,
      todaySales,
      todayProfit,
      lowStockCount,
      totalCustomerDue,
      totalSupplierDue,
    };
  }, [invoices, products, customers, suppliers, todayStr]);

  const downloadLowStockCsv = () => {
    const lowItems = products.filter((p) => p.isActive !== false && p.stockQty <= p.minStockLevel);
    const headers = ['Product Name', 'SKU', 'Current Stock', 'Min Stock Level', 'Purchase Rate'];
    const rows = lowItems.map((p) => [
      `"${p.name.replace(/"/g, '""')}"`,
      `"${p.sku}"`,
      p.stockQty,
      p.minStockLevel,
      p.purchaseRate.toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `low-stock-reorder-${todayStr}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('success', 'Low Stock Exported', `Exported ${lowItems.length} item(s).`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Daily & Essential Reports"
      subtitle="The 5 essential reports for daily retail operations"
      maxWidth="2xl"
    >
      <div className="space-y-2.5 font-sans text-[#172B4D]">
        {/* 1. Daily Sales & Cash Closing */}
        <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-[#10213F]">1. Daily Sales & Cash Closing</div>
              <div className="text-[11px] text-[#64748B]">
                Today: <strong className="text-[#15803D]">{formatCurrency(summary.todaySales)}</strong> ({summary.todayBills} bills)
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCashRegister();
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-extrabold cursor-pointer"
            >
              Cash Closing
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('sales');
              }}
              className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <span>Sales</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 2. Gross Profit Report */}
        <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#0F766E] flex items-center justify-center shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-[#10213F]">2. Gross Profit Report</div>
              <div className="text-[11px] text-[#64748B]">
                Today&apos;s Profit: <strong className={summary.todayProfit >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'}>{formatCurrency(summary.todayProfit)}</strong>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('sales');
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D6960] text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>View Profit</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {/* 3. Low Stock / Reorder List */}
        <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#D97706] flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-[#10213F]">3. Low Stock / Reorder List</div>
              <div className="text-[11px] text-[#64748B]">
                <strong className="text-[#D97706]">{summary.lowStockCount}</strong> item(s) at or below minimum stock
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={downloadLowStockCsv}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] hover:bg-slate-50 text-[#172B4D] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" /> CSV
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('inventory');
              }}
              className="px-3 py-1.5 rounded-lg bg-[#10213F] hover:bg-[#1E293B] text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <span>Stock</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 4. Customer Khata & Supplier Payables */}
        <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-[#DC2626] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-[#10213F]">4. Customer Khata & Supplier Payables</div>
              <div className="text-[11px] text-[#64748B]">
                Customer Due: <strong className="text-[#DC2626]">{formatCurrency(summary.totalCustomerDue)}</strong> • Supplier Payable: <strong className="text-[#B45309]">{formatCurrency(summary.totalSupplierDue)}</strong>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('customers');
            }}
            className="px-3 py-1.5 rounded-lg bg-[#10213F] hover:bg-[#1E293B] text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>Open Khata</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {/* 5. GST Tax Summary */}
        <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-green-100 text-[#15803D] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-[#10213F]">5. GST Tax Summary (CA Pack)</div>
              <div className="text-[11px] text-[#64748B]">
                Monthly GSTR-1 / Tax summary in Excel & PDF
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCaReports();
            }}
            className="px-3 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <BarChart3 className="w-3 h-3" />
            <span>Open GST Reports</span>
          </button>
        </div>

        {/* 6. Inventory Change Log */}
        {onOpenInventoryChangeLog && (
          <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-[#D97706] flex items-center justify-center shrink-0">
                <History className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-[#10213F]">6. Inventory Change Log</div>
                <div className="text-[11px] text-[#64748B]">
                  Staff stock/rate edits audit trail & CSV export
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenInventoryChangeLog();
              }}
              className="px-3 py-1.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-[11px] font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Open Change Log</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
