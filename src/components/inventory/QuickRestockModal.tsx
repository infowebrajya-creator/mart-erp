import React, { useState, useEffect, useRef } from 'react';
import { Barcode, Camera, Check, Plus, Minus, Trash2, X, Zap, Search } from 'lucide-react';
import type { Product } from '../../types';
import { useProductStore } from '../../store/useProductStore';
import { CameraScannerModal } from '../common/CameraScannerModal';

interface QuickRestockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

interface RestockLine {
  product: Product;
  qtyToAdd: number;
}

const cleanCode = (val: string) => val.trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase();

export const QuickRestockModal: React.FC<QuickRestockModalProps> = ({
  isOpen,
  onClose,
  onToast
}) => {
  const { products, batchRestock } = useProductStore();
  const [scanInput, setScanInput] = useState('');
  const [reason, setReason] = useState('Quick Scan Restock');
  const [lines, setLines] = useState<RestockLine[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const scanRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setScanInput('');
      setReason('Quick Scan Restock');
      setLines([]);
      setTimeout(() => scanRef.current?.focus(), 60);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const findProductByCode = (raw: string): Product | undefined => {
    const code = cleanCode(raw);
    if (!code) return undefined;
    return products.find((p) => {
      if (cleanCode(p.barcode || '') === code) return true;
      if (cleanCode(p.sku || '') === code) return true;
      return (p.alternateBarcodes || []).some((b) => cleanCode(b) === code);
    });
  };

  const addOrIncrementProduct = (prod: Product) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product.id === prod.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qtyToAdd: copy[idx].qtyToAdd + 1 };
        return copy;
      }
      return [{ product: prod, qtyToAdd: 1 }, ...prev];
    });
    setScanInput('');
    setTimeout(() => scanRef.current?.focus(), 20);
  };

  const handleScanSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = scanInput.trim();
    if (!trimmed) return;

    const exact = findProductByCode(trimmed);
    if (exact) {
      addOrIncrementProduct(exact);
      return;
    }

    const q = trimmed.toLowerCase();
    const matches = products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
    );
    if (matches.length === 1) {
      addOrIncrementProduct(matches[0]);
    } else if (matches.length === 0) {
      onToast('error', 'Product Not Found', `No item matched "${trimmed}".`);
      setScanInput('');
    }
  };

  const handleCameraScan = (code: string) => {
    setIsCameraOpen(false);
    const prod = findProductByCode(code);
    if (prod) {
      addOrIncrementProduct(prod);
      onToast('success', 'Scanned', `Added ${prod.name}`);
    } else {
      onToast('error', 'Unknown Barcode', `No product has barcode "${code}".`);
    }
  };

  const updateLineQty = (productId: string, qty: number) => {
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, qtyToAdd: Math.max(1, qty) } : l))
    );
  };

  const removeLine = (productId: string) => {
    setLines((prev) => prev.filter((l) => l.product.id !== productId));
  };

  const totalUnits = lines.reduce((sum, l) => sum + l.qtyToAdd, 0);

  const handleSaveAll = async () => {
    if (lines.length === 0) return;
    setIsSaving(true);
    try {
      const count = await batchRestock(
        lines.map((l) => ({ productId: l.product.id, qtyToAdd: l.qtyToAdd })),
        reason.trim() || 'Quick Scan Restock'
      );
      onToast('success', 'Restock Saved', `Updated ${count} SKU(s) (+${totalUnits} units) in Supabase.`);
      onClose();
    } catch (err: any) {
      onToast('error', 'Restock Failed', err?.message || 'Could not save batch restock.');
    } finally {
      setIsSaving(false);
    }
  };

  const searchResults =
    scanInput.trim().length >= 2
      ? products
          .filter((p) => {
            const q = scanInput.trim().toLowerCase();
            return (
              p.name.toLowerCase().includes(q) ||
              p.sku.toLowerCase().includes(q) ||
              (p.barcode && p.barcode.toLowerCase().includes(q))
            );
          })
          .slice(0, 6)
      : [];

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/65 backdrop-blur-xs font-sans text-[#172B4D]">
        <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl border border-[#D8E1EC] overflow-hidden">
          <div className="p-3.5 sm:p-4 bg-[#F5F9FF] border-b border-[#D8E1EC] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-[#059669] text-white rounded-xl">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#172B4D]">
                  Quick Scan-to-Restock (Batch Mode)
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Scan items continuously with USB gun or camera, then save all in one click
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[#64748B] hover:text-[#172B4D] hover:bg-white rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 sm:p-4 space-y-3 flex-1 overflow-y-auto">
            {/* Scan / Search Bar */}
            <form onSubmit={handleScanSubmit} className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={scanRef}
                  type="text"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Scan barcode or type product name + Enter..."
                  className="w-full pl-9 pr-3 py-2 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl text-xs font-mono font-bold text-[#172B4D] focus:outline-none focus:border-[#059669] focus:bg-white"
                />
                {searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#D8E1EC] rounded-xl shadow-xl z-20 max-h-52 overflow-y-auto divide-y divide-slate-100">
                    {searchResults.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addOrIncrementProduct(p)}
                        className="w-full px-3 py-2 text-left hover:bg-[#F0FDF4] flex items-center justify-between gap-2 text-xs cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#172B4D] truncate">{p.name}</div>
                          <div className="text-[10px] text-[#64748B] font-mono">
                            SKU: {p.sku} {p.barcode ? `• ${p.barcode}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono font-bold text-[#059669] shrink-0">
                          Stock: {p.stockQty}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsCameraOpen(true)}
                className="px-3 py-2 bg-[#DBEAFE] hover:bg-[#BFDBFE] text-[#1E40AF] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Camera className="w-4 h-4" /> Scan
              </button>
            </form>

            {/* Optional Note */}
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-bold text-[#64748B] uppercase shrink-0">Note:</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Morning Shelf Restock"
                className="flex-1 px-2.5 py-1 bg-[#F8FAFC] border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#059669]"
              />
            </div>

            {/* Scanned Batch List */}
            {lines.length === 0 ? (
              <div className="py-10 text-center border-2 border-dashed border-[#D8E1EC] rounded-xl text-xs text-[#64748B] space-y-1.5">
                <Barcode className="w-8 h-8 text-[#94A3B8] mx-auto" />
                <div className="font-bold text-[#172B4D]">Ready for Scanning</div>
                <p>Scan any product barcode to add it to this restock batch.</p>
              </div>
            ) : (
              <div className="border border-[#D8E1EC] rounded-xl overflow-hidden divide-y divide-[#E2E8F0]">
                {lines.map(({ product, qtyToAdd }) => (
                  <div key={product.id} className="p-2.5 bg-white flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#172B4D] truncate">{product.name}</div>
                      <div className="text-[10px] font-mono text-[#64748B]">
                        Current: {product.stockQty} {product.unit} →{' '}
                        <span className="font-bold text-[#059669]">
                          New: {product.stockQty + qtyToAdd} {product.unit}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateLineQty(product.id, qtyToAdd - 1)}
                        className="w-7 h-7 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={qtyToAdd}
                        onChange={(e) => updateLineQty(product.id, parseInt(e.target.value) || 1)}
                        className="w-14 px-1.5 py-1 text-center font-mono text-xs font-black border border-[#D8E1EC] rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => updateLineQty(product.id, qtyToAdd + 1)}
                        className="w-7 h-7 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLine(product.id)}
                        className="p-1.5 text-[#64748B] hover:text-rose-600 cursor-pointer ml-1"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-3.5 bg-[#F5F9FF] border-t border-[#D8E1EC] flex items-center justify-between gap-2 shrink-0">
            <div className="text-xs font-mono text-[#64748B]">
              <strong className="text-[#172B4D]">{lines.length}</strong> SKUs •{' '}
              <strong className="text-[#059669]">+{totalUnits}</strong> Units
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 bg-white border border-[#D8E1EC] rounded-xl text-xs font-bold text-[#64748B] hover:text-[#172B4D] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={isSaving || lines.length === 0}
                className="px-4 py-2 bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Check className="w-4 h-4" /> {isSaving ? 'Saving...' : `Save All (+${totalUnits} Units)`}
              </button>
            </div>
          </div>
        </div>
      </div>

      <CameraScannerModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={handleCameraScan}
        continuous={true}
      />
    </>
  );
};
