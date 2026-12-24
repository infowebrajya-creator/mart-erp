import React, { useMemo, useState } from 'react';
import { Download, Upload, FileSpreadsheet, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useProductStore } from '../../store/useProductStore';
import { useBatchStore } from '../../store/useBatchStore';
import {
  downloadQuickStockExpiryTemplateXlsx,
  parseQuickStockExcel,
  type QuickStockExcelRow,
} from '../../lib/importProcessor';

interface QuickStockExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const QuickStockExcelModal: React.FC<QuickStockExcelModalProps> = ({
  isOpen,
  onClose,
  onToast,
}) => {
  const { products, updateProduct, adjustStock } = useProductStore();
  const { upsertBatch } = useBatchStore();

  const [rows, setRows] = useState<QuickStockExcelRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [stockUpdateMode, setStockUpdateMode] = useState<'set' | 'add'>('set');
  const [isProcessing, setIsProcessing] = useState(false);

  const matchedRows = useMemo(() => rows.filter((r) => r.status === 'matched'), [rows]);
  const skippedRows = useMemo(() => rows.filter((r) => r.status !== 'matched'), [rows]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const parsed = await parseQuickStockExcel(file, products);
      setRows(parsed);
      onToast(
        'info',
        'Excel Parsed',
        `Matched ${parsed.filter((r) => r.status === 'matched').length} of ${parsed.length} row(s).`
      );
    } catch (err: any) {
      onToast('error', 'Read Failed', err?.message || 'Could not read Excel file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCommit = async () => {
    if (matchedRows.length === 0 || isProcessing) return;
    setIsProcessing(true);
    let updatedCount = 0;

    try {
      for (const row of matchedRows) {
        const prod = row.matchedProduct;
        if (!prod) continue;

        const nextMrp = row.mrp !== undefined ? row.mrp : prod.mrp;
        const nextPurchase = row.purchaseRate !== undefined ? row.purchaseRate : prod.purchaseRate;
        const nextSale = row.saleRate !== undefined ? row.saleRate : prod.saleRate;

        if (
          nextMrp !== prod.mrp ||
          nextPurchase !== prod.purchaseRate ||
          nextSale !== prod.saleRate
        ) {
          await updateProduct(prod.id, {
            mrp: nextMrp,
            purchaseRate: nextPurchase,
            saleRate: nextSale,
          });
        }

        const currentStock = Number(prod.stockQty || 0);
        const delta =
          stockUpdateMode === 'set'
            ? Number((row.stockQty - currentStock).toFixed(3))
            : Number(row.stockQty || 0);

        if (delta !== 0) {
          await adjustStock(prod.id, delta, `Quick Stock Excel (${fileName || 'Upload'})`);
        }

        if (row.expiryDate || (row.mrp !== undefined && row.mrp !== prod.mrp)) {
          await upsertBatch({
            productId: prod.id,
            batchNo: row.expiryDate ? `EXP-${row.expiryDate}` : `MRP-${nextMrp}`,
            mrp: nextMrp,
            purchasePrice: nextPurchase,
            salePrice: nextSale,
            stockQty: Math.max(0, stockUpdateMode === 'set' ? row.stockQty : currentStock + row.stockQty),
            expiryDate: row.expiryDate,
            isActive: true,
          });
        }

        updatedCount++;
      }

      onToast('success', 'Stock Updated', `Updated ${updatedCount} product(s) from Excel.`);
      setRows([]);
      setFileName('');
      onClose();
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Quick Stock & Expiry Excel (6 Columns)"
      subtitle="Upload Barcode, MRP, Purchase Rate, Selling Rate, Stock Qty & Expiry Date"
      maxWidth="4xl"
    >
      <div className="space-y-4 font-sans text-[#172B4D]">
        {/* Step 1: Download Templates & Upload */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-2.5">
            <div className="text-xs font-black text-[#92400E] flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4" />
              1. Download 6-Column Excel Template
            </div>
            <p className="text-[11px] text-[#78350F]">
              Columns: <strong>Barcode, MRP, Purchase Rate, Selling Rate, Stock Qty, Expiry Date</strong>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadQuickStockExpiryTemplateXlsx(products, false);
                  onToast('success', 'Template Downloaded', 'Blank 6-column Excel downloaded.');
                }}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#F59E0B] text-[#92400E] hover:bg-[#FEF3C7] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Blank Template
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadQuickStockExpiryTemplateXlsx(products, true);
                  onToast('success', 'Catalog Sheet Downloaded', 'Pre-filled Excel with your existing barcodes downloaded.');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Pre-filled Barcodes
              </button>
            </div>
          </div>

          <label className="p-3.5 bg-[#F5F9FF] border-2 border-dashed border-[#93C5FD] hover:border-[#2563EB] rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors">
            <Upload className="w-6 h-6 text-[#2563EB] mb-1" />
            <span className="text-xs font-black text-[#10213F]">
              {fileName ? `Selected: ${fileName}` : '2. Click to Upload Filled Excel (.xlsx / .csv)'}
            </span>
            <span className="text-[10px] text-[#64748B] mt-0.5">
              Matches Barcode automatically & previews Stock + Expiry updates
            </span>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
          </label>
        </div>

        {/* Step 2: Preview Table */}
        {rows.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <div className="flex items-center gap-3">
                <span className="text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Matched: {matchedRows.length}
                </span>
                {skippedRows.length > 0 && (
                  <span className="text-amber-700 flex items-center gap-1">
                    <AlertTriangle className="w-4 h-4" /> Not Found / Invalid: {skippedRows.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setStockUpdateMode('set')}
                    className={`px-2.5 py-1 rounded-md font-extrabold cursor-pointer ${
                      stockUpdateMode === 'set' ? 'bg-[#2563EB] text-white' : 'text-slate-600'
                    }`}
                  >
                    Set Final Qty
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockUpdateMode('add')}
                    className={`px-2.5 py-1 rounded-md font-extrabold cursor-pointer ${
                      stockUpdateMode === 'add' ? 'bg-[#059669] text-white' : 'text-slate-600'
                    }`}
                  >
                    Add (+ Qty)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRows([]);
                    setFileName('');
                  }}
                  className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-auto border border-[#CBD5E1] rounded-xl">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-[#F1F5F9] text-[#334155] sticky top-0">
                  <tr>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1]">Row</th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1]">Barcode</th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1]">Product Name</th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1] text-right">MRP</th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1] text-right">Purchase</th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1] text-right">Selling</th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1] text-right">
                      {stockUpdateMode === 'set' ? 'Stock (Old → New)' : '+ Stock Qty'}
                    </th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1]">Expiry Date</th>
                    <th className="px-2.5 py-2 border-b border-[#CBD5E1]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {rows.map((r) => (
                    <tr key={r.rowNumber} className={r.status === 'matched' ? 'bg-white' : 'bg-rose-50/60'}>
                      <td className="px-2.5 py-1.5 font-mono">{r.rowNumber}</td>
                      <td className="px-2.5 py-1.5 font-mono font-bold">{r.barcode || '-'}</td>
                      <td className="px-2.5 py-1.5 font-bold text-[#10213F]">
                        {r.matchedProduct ? r.matchedProduct.name : <span className="text-rose-700">{r.error}</span>}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{r.mrp !== undefined ? `₹${r.mrp}` : '-'}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{r.purchaseRate !== undefined ? `₹${r.purchaseRate}` : '-'}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{r.saleRate !== undefined ? `₹${r.saleRate}` : '-'}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-black text-emerald-700">
                        {r.matchedProduct && stockUpdateMode === 'set'
                          ? `${r.matchedProduct.stockQty} → ${r.stockQty}`
                          : r.stockQty > 0
                          ? `+${r.stockQty}`
                          : r.stockQty}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono">{r.expiryDate || '-'}</td>
                      <td className="px-2.5 py-1.5">
                        {r.status === 'matched' ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">Ready</span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">Skipped</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#475569] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={matchedRows.length === 0 || isProcessing}
                onClick={() => void handleCommit()}
                className="px-5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {isProcessing ? 'Updating Stock...' : `Update ${matchedRows.length} Product(s)`}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
