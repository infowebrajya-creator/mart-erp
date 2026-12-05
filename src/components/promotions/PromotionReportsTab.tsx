import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { Invoice, Promotion, PromotionRedemption } from '../../types';
import { formatCurrency } from '../../utils/formatters';

interface PromotionReportsTabProps {
  promotions: Promotion[];
  redemptions: PromotionRedemption[];
  invoices: Invoice[];
}

export const PromotionReportsTab: React.FC<PromotionReportsTabProps> = ({
  promotions,
  redemptions,
  invoices,
}) => {
  const [searchText, setSearchText] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const invoiceMap = useMemo(() => new Map(invoices.map((i) => [i.id, i])), [invoices]);

  const rows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    return promotions
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .map((promo) => {
        const matchingRedemptions = redemptions.filter((r) => {
          if (r.promotionId !== promo.id) return false;
          const t = new Date(r.redeemedAt).getTime();
          if (fromMs !== null && t < fromMs) return false;
          if (toMs !== null && t > toMs) return false;
          return true;
        });

        const txSet = new Set<string>();
        const custSet = new Set<string>();
        let totalDiscount = 0;
        let totalSales = 0;
        let totalProductsSold = 0;

        for (const r of matchingRedemptions) {
          txSet.add(r.invoiceId);
          if (r.customerId || r.customerName) {
            custSet.add(r.customerId || r.customerName || '');
          }
          totalDiscount += Number(r.discountGiven || 0);
          totalSales += Number(r.billAmount || 0);
          const inv = invoiceMap.get(r.invoiceId);
          if (inv) {
            totalProductsSold += inv.items.reduce(
              (s, it) => s + Number(it.qty || 0) + Number(it.freeQty || 0),
              0
            );
          } else {
            totalProductsSold += Number(r.freeQtyGiven || 0);
          }
        }

        return {
          promotionId: promo.id,
          name: promo.name,
          totalTransactions: txSet.size,
          totalProductsSold,
          totalDiscountGiven: totalDiscount,
          totalSalesGenerated: totalSales,
          startDate: promo.startDate,
          endDate: promo.endDate,
          customersBenefited: custSet.size,
        };
      });
  }, [promotions, redemptions, invoiceMap, searchText, fromDate, toDate]);

  const handleExportCsv = () => {
    const headers = [
      'Promotion Name',
      'Total Transactions',
      'Total Products Sold',
      'Total Discount Given',
      'Total Sales Generated',
      'Start Date',
      'End Date',
      'Customers Benefited',
    ];
    const csvRows = rows.map((r) => [
      `"${r.name.replace(/"/g, '""')}"`,
      r.totalTransactions,
      r.totalProductsSold,
      r.totalDiscountGiven.toFixed(2),
      r.totalSalesGenerated.toFixed(2),
      r.startDate,
      r.endDate,
      r.customersBenefited,
    ]);
    const csv = [headers.join(','), ...csvRows.map((c) => c.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `promotion-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-[#D8E1EC] rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter by promotion name..."
              className="w-full h-9 pl-8 pr-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs"
            />
          </div>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-9 px-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-9 px-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs"
          />
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="h-9 px-3.5 rounded-lg bg-[#0F766E] hover:bg-[#0D6960] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Report CSV</span>
        </button>
      </div>

      <div className="bg-white border border-[#D8E1EC] rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-[#F8FAFC] text-[#475569] uppercase text-[10px] font-extrabold border-b border-[#E2E8F0]">
            <tr>
              <th className="py-2.5 px-3">Promotion Name</th>
              <th className="py-2.5 px-3 text-right">Transactions</th>
              <th className="py-2.5 px-3 text-right">Products Sold</th>
              <th className="py-2.5 px-3 text-right">Discount Given</th>
              <th className="py-2.5 px-3 text-right">Sales Generated</th>
              <th className="py-2.5 px-3">Start Date</th>
              <th className="py-2.5 px-3">End Date</th>
              <th className="py-2.5 px-3 text-right">Customers Benefited</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#64748B]">
                  No promotion performance data available.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.promotionId} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-bold text-[#172B4D]">{r.name}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{r.totalTransactions}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{r.totalProductsSold}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#DC2626]">
                    {formatCurrency(r.totalDiscountGiven)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#15803D]">
                    {formatCurrency(r.totalSalesGenerated)}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[#64748B]">{r.startDate}</td>
                  <td className="py-2.5 px-3 font-mono text-[#64748B]">{r.endDate}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold">{r.customersBenefited}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
