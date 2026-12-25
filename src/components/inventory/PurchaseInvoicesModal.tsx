import React, { useState, useEffect, useMemo } from 'react';
import { FileText, Package, X, Eye, Edit, Plus, Search, Trash2, Check } from 'lucide-react';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { useProductStore } from '../../store/useProductStore';
import type { GstRate, Product, PurchaseInvoice, PurchaseInvoiceItem, UnitType } from '../../types';
import { formatCurrency, matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';

interface PurchaseInvoicesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PurchaseInvoicesModal: React.FC<PurchaseInvoicesModalProps> = ({
  isOpen,
  onClose
}) => {
  const { purchaseInvoices, loadPurchases, appendItemsToPurchaseInvoice } = usePurchaseStore();
  const { products } = useProductStore();
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoice | null>(null);
  const [isEditingInvoice, setIsEditingInvoice] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [pendingItems, setPendingItems] = useState<PurchaseInvoiceItem[]>([]);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadPurchases();
      setIsEditingInvoice(false);
      setPendingItems([]);
      setAddQuery('');
      setEditError(null);
    }
  }, [isOpen]);

  const matchingProducts = useMemo(() => {
    const q = addQuery.trim();
    if (!q) return [];
    return products
      .filter((p) => matchesProductFreeText(p, q))
      .sort((a, b) => scoreProductSearchMatch(a, q) - scoreProductSearchMatch(b, q))
      .slice(0, 8);
  }, [products, addQuery]);

  if (!isOpen) return null;

  const handleAddPendingProduct = (p: Product) => {
    setPendingItems((prev) => [
      ...prev,
      {
        id: 'pi_add_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        purchaseInvoiceId: selectedInvoice?.id || '',
        productId: p.id,
        rawName: p.name,
        matchedProductName: p.name,
        isNewProduct: false,
        qty: 1,
        freeQty: 0,
        unit: (p.unit || 'Pcs') as UnitType,
        purchaseRate: p.purchaseRate || 0,
        mrp: p.mrp || p.saleRate || 0,
        saleRate: p.saleRate || p.mrp || 0,
        gstRate: (p.gstRate || 0) as GstRate,
        hsnCode: p.hsnCode || '',
        totalAmount: p.purchaseRate || 0,
      },
    ]);
    setAddQuery('');
  };

  const updatePendingLine = (idx: number, patch: Partial<PurchaseInvoiceItem>) => {
    setPendingItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        const sub = Number(next.qty || 0) * Number(next.purchaseRate || 0);
        const gst = sub * (Number(next.gstRate || 0) / 100);
        next.totalAmount = Math.round((sub + gst) * 100) / 100;
        return next;
      })
    );
  };

  const handleSaveAddedItems = async () => {
    if (!selectedInvoice || pendingItems.length === 0) return;
    setIsSavingEdit(true);
    setEditError(null);
    try {
      const updated = await appendItemsToPurchaseInvoice(selectedInvoice.id, pendingItems);
      setSelectedInvoice(updated);
      setPendingItems([]);
      setIsEditingInvoice(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to add items');
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs font-sans text-[#172B4D] animate-in fade-in duration-200">
      <div className="bg-white w-screen h-[100dvh] max-h-[100dvh] rounded-none border-0 sm:w-full sm:h-auto sm:max-w-3xl sm:max-h-[85vh] sm:rounded-2xl sm:border border-[#D8E1EC] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-3 sm:p-4 bg-[#F5F9FF] border-b border-[#D8E1EC] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-[#2563EB] text-white rounded-xl">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#172B4D]">
                Purchase Invoices & Inward History
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Track all incoming supplier bills and stock additions
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-white rounded-lg border border-transparent hover:border-[#D8E1EC] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 min-h-0">
          {selectedInvoice ? (
            /* Invoice Details Subview */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedInvoice(null);
                    setIsEditingInvoice(false);
                    setPendingItems([]);
                    setEditError(null);
                  }}
                  className="text-xs font-bold text-[#2563EB] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  ← Back to All Purchase Invoices
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingInvoice((v) => !v);
                    setEditError(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isEditingInvoice
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] border border-[#BFDBFE]'
                  }`}
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>{isEditingInvoice ? 'Cancel Add' : 'Edit / Add More Products'}</span>
                </button>
              </div>

              {isEditingInvoice && (
                <div className="p-3 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl space-y-3">
                  <div className="text-xs font-extrabold text-[#1E3A8A]">
                    Add More Products to Bill #{selectedInvoice.invoiceNumber}
                  </div>
                  <div className="relative">
                    <div className="flex items-center bg-white border border-[#93C5FD] rounded-lg px-2.5 py-1.5">
                      <Search className="w-4 h-4 text-[#2563EB] mr-2 shrink-0" />
                      <input
                        type="text"
                        value={addQuery}
                        onChange={(e) => setAddQuery(e.target.value)}
                        placeholder="Search product by name or barcode to add..."
                        className="w-full text-xs font-semibold text-[#0F172A] focus:outline-none"
                      />
                    </div>
                    {matchingProducts.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#D8E1EC] rounded-xl shadow-xl z-30 max-h-52 overflow-y-auto divide-y divide-slate-100">
                        {matchingProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleAddPendingProduct(p)}
                            className="w-full px-3 py-2 text-left hover:bg-[#EFF6FF] flex items-center justify-between text-xs cursor-pointer"
                          >
                            <div>
                              <div className="font-bold text-[#0F172A]">{p.name}</div>
                              <div className="text-[10px] text-[#64748B] font-mono">
                                MRP: ₹{p.mrp} • PP: ₹{p.purchaseRate} • Stock: {p.stockQty} {p.unit}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 bg-[#2563EB] text-white rounded text-[10px] font-bold flex items-center gap-1">
                              <Plus className="w-3 h-3" /> Add
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {pendingItems.length > 0 && (
                    <div className="bg-white border border-[#D8E1EC] rounded-lg overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-[#F1F5F9] text-[10px] font-bold uppercase text-[#475569]">
                          <tr>
                            <th className="p-2">Product</th>
                            <th className="p-2 text-right">Qty</th>
                            <th className="p-2 text-right">Free</th>
                            <th className="p-2 text-right">Pur. Rate</th>
                            <th className="p-2 text-right">MRP</th>
                            <th className="p-2 text-right">GST %</th>
                            <th className="p-2 text-right">Total</th>
                            <th className="p-2 text-center">Del</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pendingItems.map((row, idx) => (
                            <tr key={row.id}>
                              <td className="p-2 font-bold text-[#0F172A]">{row.matchedProductName || row.rawName}</td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  min="1"
                                  value={row.qty}
                                  onChange={(e) => updatePendingLine(idx, { qty: Math.max(0, Number(e.target.value) || 0) })}
                                  className="w-14 px-1.5 py-0.5 border border-[#CBD5E1] rounded text-right font-mono"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  min="0"
                                  value={row.freeQty || 0}
                                  onChange={(e) => updatePendingLine(idx, { freeQty: Math.max(0, Number(e.target.value) || 0) })}
                                  className="w-12 px-1.5 py-0.5 border border-[#CBD5E1] rounded text-right font-mono"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={row.purchaseRate}
                                  onChange={(e) => updatePendingLine(idx, { purchaseRate: Math.max(0, Number(e.target.value) || 0) })}
                                  className="w-16 px-1.5 py-0.5 border border-[#CBD5E1] rounded text-right font-mono"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={row.mrp}
                                  onChange={(e) => updatePendingLine(idx, { mrp: Math.max(0, Number(e.target.value) || 0) })}
                                  className="w-16 px-1.5 py-0.5 border border-[#CBD5E1] rounded text-right font-mono"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <select
                                  value={row.gstRate}
                                  onChange={(e) => updatePendingLine(idx, { gstRate: Number(e.target.value) as GstRate })}
                                  className="px-1.5 py-0.5 border border-[#CBD5E1] rounded font-mono bg-white cursor-pointer"
                                >
                                  {[0, 5, 12, 18, 28].map((rate) => (
                                    <option key={rate} value={rate}>{rate}%</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-2 text-right font-mono font-bold text-[#15803D]">
                                {formatCurrency(row.totalAmount)}
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => setPendingItems((prev) => prev.filter((_, i) => i !== idx))}
                                  className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {editError && (
                    <div className="text-xs font-bold text-red-600">{editError}</div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSavingEdit || pendingItems.length === 0}
                      onClick={handleSaveAddedItems}
                      className="px-3.5 py-1.5 bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isSavingEdit ? 'Saving...' : `Save & Add ${pendingItems.length} Item(s) to Invoice`}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="p-3 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-[#172B4D]">{selectedInvoice.supplierName}</div>
                  <div className="text-xs text-[#64748B] font-mono mt-0.5">
                    Bill #{selectedInvoice.invoiceNumber} • Date: {selectedInvoice.invoiceDate}
                  </div>
                  {selectedInvoice.supplierGstin && (
                    <div className="text-[10px] text-[#64748B] font-mono">
                      GSTIN: {selectedInvoice.supplierGstin}
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <div className="text-xs text-[#64748B] uppercase font-bold">Total Inward Amount</div>
                  <div className="text-lg font-black text-[#15803D] font-mono">
                    {formatCurrency(selectedInvoice.grandTotal)}
                  </div>
                  <div className="text-[10px] text-[#64748B] font-mono">
                    Subtotal: {formatCurrency(selectedInvoice.subtotal)} | GST: {formatCurrency(selectedInvoice.totalGst)}
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="bg-white border border-[#D8E1EC] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F1F5F9] text-[#172B4D] uppercase font-bold text-[11px] border-b border-[#D8E1EC]">
                    <tr>
                      <th className="p-2.5">Item Description</th>
                      <th className="p-2.5 text-right">Qty</th>
                      <th className="p-2.5 text-right">Free Qty</th>
                      <th className="p-2.5 text-right">Rate</th>
                      <th className="p-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] font-mono">
                    {selectedInvoice.items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-[#F8FAFC]">
                        <td className="p-2.5 font-sans">
                          <div className="font-bold text-[#172B4D]">{item.matchedProductName || item.rawName}</div>
                          <div className="text-[10px] text-[#64748B] font-mono">
                            HSN: {item.hsnCode || '-'} • GST: {item.gstRate}%
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-bold text-[#172B4D]">{item.qty} {item.unit}</td>
                        <td className="p-2.5 text-right text-[#15803D]">{item.freeQty ? `+${item.freeQty}` : '-'}</td>
                        <td className="p-2.5 text-right text-[#64748B]">₹{item.purchaseRate}</td>
                        <td className="p-2.5 text-right font-bold text-[#172B4D]">{formatCurrency(item.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Invoices List */
            <div>
              {purchaseInvoices.length === 0 ? (
                <div className="py-12 text-center text-[#64748B] space-y-2">
                  <Package className="w-10 h-10 mx-auto text-[#94A3B8]" />
                  <div className="text-sm font-bold text-[#172B4D]">No purchase bills recorded yet</div>
                  <p className="text-xs">
                    Scan your first supplier invoice using the AI Bill Scanner to build purchase history.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {purchaseInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      onClick={() => setSelectedInvoice(inv)}
                      className="p-3 bg-white hover:bg-[#F8FAFC] border border-[#D8E1EC] hover:border-[#2563EB] rounded-xl flex items-center justify-between cursor-pointer transition-all shadow-2xs group"
                    >
                      <div className="min-w-0 flex-1 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#172B4D] group-hover:text-[#2563EB] transition-colors truncate">
                            {inv.supplierName}
                          </span>
                          <span className="text-[10px] font-mono bg-[#DBEAFE] text-[#1E40AF] px-1.5 py-0.2 rounded font-bold">
                            #{inv.invoiceNumber}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#64748B] font-mono mt-0.5">
                          Date: {inv.invoiceDate} • {inv.totalItems} line items
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-3">
                        <div>
                          <div className="text-xs font-black text-[#15803D] font-mono">
                            {formatCurrency(inv.grandTotal)}
                          </div>
                          <div className="text-[9px] text-[#64748B]">Inwarded</div>
                        </div>
                        <Eye className="w-4 h-4 text-[#64748B] group-hover:text-[#2563EB] transition-colors" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
