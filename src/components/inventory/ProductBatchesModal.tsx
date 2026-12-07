import React, { useState } from 'react';
import { X, Plus, Layers, Trash2, Check, Edit2 } from 'lucide-react';
import type { Product, ProductBatch } from '../../types';
import { useBatchStore } from '../../store/useBatchStore';
import { formatCurrency } from '../../utils/formatters';

interface ProductBatchesModalProps {
  product: Product | null;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const ProductBatchesModal: React.FC<ProductBatchesModalProps> = ({
  product,
  onClose,
  onToast
}) => {
  const { batches, upsertBatch, deleteBatch } = useBatchStore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [batchNo, setBatchNo] = useState('');
  const [mrp, setMrp] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [stockQty, setStockQty] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  if (!product) return null;

  const productBatches = batches
    .filter((b) => b.productId === product.id && b.isActive !== false)
    .sort((a, b) => a.mrp - b.mrp || a.createdAt.localeCompare(b.createdAt));

  const totalBatchStock = productBatches.reduce((sum, b) => sum + Number(b.stockQty || 0), 0);

  const resetForm = () => {
    setEditingId(null);
    setBatchNo('');
    setMrp('');
    setPurchasePrice(String(product.purchaseRate || ''));
    setSalePrice('');
    setStockQty('');
    setExpiryDate('');
  };

  const handleStartEdit = (b: ProductBatch) => {
    setEditingId(b.id);
    setBatchNo(b.batchNo);
    setMrp(String(b.mrp));
    setPurchasePrice(String(b.purchasePrice));
    setSalePrice(String(b.salePrice));
    setStockQty(String(b.stockQty));
    setExpiryDate(b.expiryDate || '');
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const mrpVal = Number(mrp);
    const saleVal = Number(salePrice);
    const purVal = Number(purchasePrice || 0);
    const qtyVal = Number(stockQty || 0);

    if (isNaN(mrpVal) || mrpVal <= 0) {
      onToast('error', 'Invalid MRP', 'Please enter a valid MRP greater than 0.');
      return;
    }
    if (isNaN(saleVal) || saleVal <= 0) {
      onToast('error', 'Invalid Sale Rate', 'Please enter a valid Selling Rate greater than 0.');
      return;
    }
    if (isNaN(qtyVal) || qtyVal < 0) {
      onToast('error', 'Invalid Stock Qty', 'Stock quantity cannot be negative.');
      return;
    }

    setIsSaving(true);
    try {
      await upsertBatch({
        id: editingId || undefined,
        productId: product.id,
        batchNo: batchNo.trim() || `MRP-${mrpVal}`,
        mrp: mrpVal,
        purchasePrice: purVal,
        salePrice: saleVal,
        stockQty: qtyVal,
        expiryDate: expiryDate.trim() || undefined,
        isActive: true
      });
      onToast('success', editingId ? 'Batch Updated' : 'Batch Added', `${product.name} • MRP ₹${mrpVal} saved.`);
      resetForm();
    } catch (err: any) {
      onToast('error', 'Batch Save Failed', err?.message || 'Could not save batch.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (b: ProductBatch) => {
    setIsSaving(true);
    try {
      await deleteBatch(b.id);
      if (editingId === b.id) resetForm();
      onToast('info', 'Batch Removed', `Removed batch ${b.batchNo} (MRP ₹${b.mrp}).`);
    } catch (err: any) {
      onToast('error', 'Delete Failed', err?.message || 'Could not delete batch.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-[#D8E1EC] shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#2563EB] shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-[#0F172A] truncate">MRP Batches — {product.name}</h3>
              <p className="text-[11px] text-[#64748B]">
                Default MRP: <span className="font-mono font-bold text-[#0F172A]">{formatCurrency(product.mrp)}</span> • Total Stock:{' '}
                <span className="font-mono font-bold text-[#2563EB]">
                  {productBatches.length > 0 ? totalBatchStock : product.stockQty} {product.unit}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0]/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Existing Batches */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Active Batches ({productBatches.length})
              </h4>
              {productBatches.length === 0 && (
                <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md font-medium">
                  No batches yet — existing stock ({product.stockQty}) will auto-seed on first new MRP batch
                </span>
              )}
            </div>

            {productBatches.length > 0 && (
              <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      <th className="p-2.5">Batch</th>
                      <th className="p-2.5 text-right">MRP</th>
                      <th className="p-2.5 text-right">Sale Rate</th>
                      <th className="p-2.5 text-right">Pur. Rate</th>
                      <th className="p-2.5 text-right">Stock</th>
                      <th className="p-2.5 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {productBatches.map((b) => (
                      <tr key={b.id} className="hover:bg-[#F8FAFC]">
                        <td className="p-2.5">
                          <div className="font-bold text-[#0F172A]">{b.batchNo}</div>
                          {b.expiryDate && (
                            <div className="text-[10px] text-[#64748B] font-mono">Exp: {b.expiryDate}</div>
                          )}
                        </td>
                        <td className="p-2.5 text-right font-mono font-black text-sm text-[#0F172A]">
                          {formatCurrency(b.mrp)}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-[#2563EB]">
                          {formatCurrency(b.salePrice)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-[#64748B]">
                          {formatCurrency(b.purchasePrice)}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-[#0F172A]">
                          {b.stockQty} <span className="text-[10px] font-sans font-normal text-[#64748B]">{product.unit}</span>
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(b)}
                              className="p-1.5 rounded-lg text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
                              title="Edit batch"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleDelete(b)}
                              className="p-1.5 rounded-lg text-[#E11D48] hover:bg-[#FFF1F2] cursor-pointer disabled:opacity-40"
                              title="Delete batch"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Add / Edit Form */}
          <form onSubmit={handleSaveBatch} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-[#0F172A] flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
                {editingId ? 'Edit Batch' : 'Add New MRP Batch'}
              </h4>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-bold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">MRP (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={mrp}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMrp(val);
                    if (!salePrice) setSalePrice(val);
                  }}
                  placeholder="e.g. 100"
                  className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Sale Rate (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  placeholder="e.g. 90"
                  className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Stock Qty *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  placeholder="e.g. 12"
                  className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Purchase Rate (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Batch No</label>
                <input
                  type="text"
                  value={batchNo}
                  onChange={(e) => setBatchNo(e.target.value)}
                  placeholder="Auto (MRP-xxx)"
                  className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Expiry Date</label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {editingId ? 'Update Batch' : 'Add Batch'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
