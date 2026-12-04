import React, { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import { useBillingStore } from '../../store/useBillingStore';
import type { UnitType } from '../../types';

interface AddQuickProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdded?: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const UOM_OPTIONS: { label: string; value: UnitType }[] = [
  { label: 'PC', value: 'Pcs' },
  { label: 'PKT', value: 'Pkt' },
  { label: 'BOX', value: 'Box' },
  { label: 'DOZ', value: 'Dozen' },
  { label: 'SET', value: 'Set' },
  { label: 'ROLL', value: 'Roll' },
  { label: 'PAD', value: 'Pad' },
  { label: 'KG', value: 'Kg' },
  { label: 'GM', value: 'Gm' }
];

export const AddQuickProductModal: React.FC<AddQuickProductModalProps> = ({
  isOpen,
  onClose,
  onAdded,
  onToast
}) => {
  const { addCustomItem } = useBillingStore();

  const [name, setName] = useState('');
  const [unit, setUnit] = useState<UnitType>('Pcs');
  const [qty, setQty] = useState('1');
  const [mrp, setMrp] = useState('');
  const [salePrice, setSalePrice] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setUnit('Pcs');
    setQty('1');
    setMrp('');
    setSalePrice('');
  }, [isOpen]);

  const handleDone = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || 'Quick Item';
    const parsedQty = parseFloat(qty) || 1;
    const parsedSp = parseFloat(salePrice) || 0;
    const parsedMrp = parseFloat(mrp) || parsedSp;

    if (parsedQty <= 0) {
      onToast('error', 'Invalid Quantity', 'Quantity must be greater than 0.');
      return;
    }
    if (parsedSp <= 0) {
      onToast('error', 'Sale Price Required', 'Please enter a valid Sale Price.');
      return;
    }

    addCustomItem({
      name: cleanName,
      rate: parsedSp,
      mrp: parsedMrp,
      qty: parsedQty,
      unit,
      gstRate: 0
    });

    onToast('success', 'Quick Item Added', `Added ${parsedQty} ${unit} "${cleanName}" (₹${parsedSp})`);
    onAdded?.();
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add Quick Add Product"
      maxWidth="sm"
    >
      <form onSubmit={handleDone} className="space-y-4 font-sans text-[#172B4D]">
        <div>
          <label className="block text-xs font-bold text-[#334155] mb-1">Name</label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter item name (e.g. Loose Item)"
            className="w-full h-10 px-3 bg-white border-2 border-[#CBD5E1] rounded-lg text-sm font-semibold focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">UOM</label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as UnitType)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-bold focus:border-[#2563EB] focus:outline-none"
            >
              {UOM_OPTIONS.map((u) => (
                <option key={u.label} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">Quantity</label>
            <input
              type="number"
              step="any"
              min="0.001"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono font-bold focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">MRP</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={mrp}
              onChange={(e) => setMrp(e.target.value)}
              placeholder="Optional"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">Sale Price *</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="0.00"
              className="w-full h-10 px-3 bg-white border-2 border-[#93C5FD] rounded-lg text-sm font-mono font-black focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <button
            type="submit"
            className="h-10 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-extrabold shadow-xs cursor-pointer"
          >
            Done
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-extrabold shadow-xs cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
};
