import React, { useEffect, useState } from 'react';
import { X, Layers, Check } from 'lucide-react';
import type { Product, ProductBatch } from '../../types';
import { formatCurrency } from '../../utils/formatters';

interface BatchPickerModalProps {
  product: Product | null;
  batches: ProductBatch[];
  onSelect: (batch: ProductBatch) => void;
  onClose: () => void;
}

export const BatchPickerModal: React.FC<BatchPickerModalProps> = ({
  product,
  batches,
  onSelect,
  onClose
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [product?.id]);

  useEffect(() => {
    if (!product || batches.length === 0) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % batches.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + batches.length) % batches.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = batches[selectedIndex] || batches[0];
        if (chosen) onSelect(chosen);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [product, batches, selectedIndex, onSelect, onClose]);

  if (!product) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-[#D8E1EC] shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#2563EB] shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-[#0F172A] truncate">Select MRP Batch</h3>
              <p className="text-[11px] text-[#64748B] truncate">{product.name}</p>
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

        <div className="p-3 space-y-2 max-h-[60vh] overflow-y-auto">
          {batches.map((b, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelect(b)}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                  isSelected
                    ? 'border-[#2563EB] bg-[#EFF6FF] shadow-xs'
                    : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-base text-[#0F172A]">
                      MRP {formatCurrency(b.mrp)}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
                      {b.batchNo}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B] mt-0.5 flex items-center gap-3">
                    <span>
                      Rate: <strong className="font-mono text-[#2563EB]">{formatCurrency(b.salePrice)}</strong>
                    </span>
                    <span>
                      Stock: <strong className="font-mono text-[#0F172A]">{b.stockQty} {product.unit}</strong>
                    </span>
                    {b.expiryDate && (
                      <span className="font-mono text-[10px]">Exp: {b.expiryDate}</span>
                    )}
                  </div>
                </div>
                {isSelected && (
                  <div className="w-6 h-6 rounded-full bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
          <span>Use ↑ ↓ keys & Enter to select</span>
          <button
            type="button"
            onClick={onClose}
            className="font-bold text-[#475569] hover:text-[#0F172A] cursor-pointer"
          >
            Cancel (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
