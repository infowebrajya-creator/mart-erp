import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Package, Check } from 'lucide-react';
import { Modal } from '../common/Modal';
import type { Product, UnitType } from '../../types';

interface QuantityPickerModalProps {
  product: Product | null;
  serialNumber?: string;
  onClose: () => void;
  onConfirm: (product: Product, qty: number, unit: UnitType, serialNumber?: string) => void;
}

export const QuantityPickerModal: React.FC<QuantityPickerModalProps> = ({
  product,
  serialNumber,
  onClose,
  onConfirm,
}) => {
  const [qtyInput, setQtyInput] = useState<string>('1');
  const [unit, setUnit] = useState<UnitType>('Pcs');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!product) return;
    setQtyInput('1');
    setUnit(product.unit || 'Pcs');
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => clearTimeout(t);
  }, [product]);

  if (!product) return null;

  const isWeight = product.unit === 'Kg' || product.unit === 'Gm';
  const parsedQty = Math.max(isWeight ? 0.01 : 1, parseFloat(qtyInput) || (isWeight ? 0.01 : 1));
  const quickChips = isWeight ? [0.25, 0.5, 1, 2, 5] : [1, 2, 5, 10, 12];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(product, parsedQty, unit, serialNumber);
  };

  return (
    <Modal
      isOpen={Boolean(product)}
      onClose={onClose}
      title="Select Quantity"
      subtitle={product.name}
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4 font-sans text-[#172B4D]">
        {/* Product Summary Pill */}
        <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#10213F] truncate">{product.name}</div>
            <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
              SKU: {product.sku} • Stock: <strong className={product.stockQty <= 0 ? 'text-[#DC2626]' : 'text-[#15803D]'}>{product.stockQty} {product.unit}</strong>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-sm font-black font-mono text-[#15803D]">₹{product.saleRate.toFixed(2)}</div>
            <div className="text-sm font-black font-mono text-[#0F172A]">MRP: ₹{product.mrp.toFixed(2)}</div>
          </div>
        </div>

        {/* Quantity Stepper + Input */}
        <div>
          <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1.5">
            Quantity ({unit})
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const step = isWeight ? 0.5 : 1;
                const next = Math.max(isWeight ? 0.1 : 1, Number((parsedQty - step).toFixed(2)));
                setQtyInput(String(next));
              }}
              className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 border border-[#CBD5E1] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <Minus className="w-4 h-4 text-[#172B4D]" />
            </button>
            <input
              ref={inputRef}
              type="number"
              inputMode="decimal"
              step={isWeight ? '0.01' : '1'}
              min={isWeight ? 0.01 : 1}
              value={qtyInput}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setQtyInput(e.target.value)}
              className="flex-1 h-11 px-3 bg-white border-2 border-[#2563EB] rounded-xl text-center font-mono font-black text-lg text-[#10213F] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const step = isWeight ? 0.5 : 1;
                const next = Number((parsedQty + step).toFixed(2));
                setQtyInput(String(next));
              }}
              className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 border border-[#CBD5E1] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4 text-[#172B4D]" />
            </button>
          </div>
        </div>

        {/* Quick Quantity Chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {quickChips.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQtyInput(String(q))}
              className={`flex-1 min-w-[48px] py-1.5 rounded-lg border text-xs font-mono font-extrabold cursor-pointer transition-colors ${
                Number(qtyInput) === q
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white hover:bg-[#EFF6FF] text-[#172B4D] border-[#CBD5E1]'
              }`}
            >
              {q} {unit}
            </button>
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-[#475569] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Add {parsedQty} {unit} to Bill</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
