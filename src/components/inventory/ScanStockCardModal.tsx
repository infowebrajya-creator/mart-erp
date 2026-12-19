import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Barcode, Camera, Check, Minus, Plus, PackagePlus } from 'lucide-react';
import { Modal } from '../common/Modal';
import { CameraScannerModal } from '../common/CameraScannerModal';
import { useProductStore, getVisibleCategories } from '../../store/useProductStore';
import { playBeep } from '../../utils/audio';
import type { GstRate, Product, TaxType, UnitType } from '../../types';

interface ScanStockCardModalProps {
  isOpen: boolean;
  initialBarcode?: string;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const ScanStockCardModal: React.FC<ScanStockCardModalProps> = ({
  isOpen,
  initialBarcode = '',
  onClose,
  onToast,
}) => {
  const {
    products,
    customCategories,
    hiddenCategories,
    updateProduct,
    addProduct,
    adjustStock,
  } = useProductStore();

  const visibleCategories = useMemo(
    () => getVisibleCategories(products, customCategories, hiddenCategories, false),
    [products, customCategories, hiddenCategories]
  );

  const [scanInput, setScanInput] = useState('');
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [isNewMode, setIsNewMode] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Editable product fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [mrp, setMrp] = useState('');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [saleRate, setSaleRate] = useState('');

  // +/- Quantity calculator
  const [mode, setMode] = useState<'add' | 'reduce'>('add');
  const [qtyInput, setQtyInput] = useState('');
  const [reason, setReason] = useState('New Stock Inward');

  const scanRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const lookupBarcode = (rawCode: string) => {
    const clean = rawCode.trim().replace(/[\s\r\n\t>]+/g, '');
    setScanInput(clean);
    if (!clean) {
      setMatchedProduct(null);
      setIsNewMode(false);
      return;
    }
    const lower = clean.toLowerCase();
    const found = products.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === lower) ||
        (p.barcode && p.barcode.toLowerCase().split(',').map((s) => s.trim()).includes(lower)) ||
        (p.alternateBarcodes && p.alternateBarcodes.some((b) => b.trim().toLowerCase() === lower)) ||
        p.sku.toLowerCase() === lower
    );

    if (found) {
      setMatchedProduct(found);
      setIsNewMode(false);
      setName(found.name.toUpperCase());
      setCategory(found.category || visibleCategories[0] || 'UNCATEGORIZED');
      setMrp(String(found.mrp || 0));
      setPurchaseRate(String(found.purchaseRate || 0));
      setSaleRate(String(found.saleRate || 0));
      setMode('add');
      setQtyInput('');
      setReason('New Stock Inward');
      setTimeout(() => qtyRef.current?.focus(), 60);
    } else {
      setMatchedProduct(null);
      setIsNewMode(true);
      setName('');
      setCategory(visibleCategories[0] || 'UNCATEGORIZED');
      setMrp('');
      setPurchaseRate('');
      setSaleRate('');
      setMode('add');
      setQtyInput('1');
      setReason('Opening Stock');
      setTimeout(() => nameRef.current?.focus(), 60);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialBarcode.trim()) {
      lookupBarcode(initialBarcode);
    } else {
      setScanInput('');
      setMatchedProduct(null);
      setIsNewMode(false);
      setTimeout(() => scanRef.current?.focus(), 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialBarcode]);

  const existingQty = matchedProduct ? Number(matchedProduct.stockQty || 0) : 0;
  const deltaQty = Math.max(0, Number(qtyInput) || 0);
  const resultingQty =
    mode === 'add'
      ? existingQty + deltaQty
      : Math.max(0, existingQty - deltaQty);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanName = name.trim().toUpperCase();
    const numMrp = Math.max(0, parseFloat(mrp) || 0);
    const numPurchase = Math.max(0, parseFloat(purchaseRate) || 0);
    const numSale = Math.max(0, parseFloat(saleRate) || numMrp);

    if (!cleanName) {
      onToast('error', 'Product Name Required', 'Please enter a product name.');
      return;
    }

    setIsSaving(true);
    try {
      if (matchedProduct) {
        const hasFieldChanges =
          cleanName !== matchedProduct.name ||
          category !== matchedProduct.category ||
          numMrp !== matchedProduct.mrp ||
          numPurchase !== matchedProduct.purchaseRate ||
          numSale !== matchedProduct.saleRate;

        if (hasFieldChanges) {
          await updateProduct(matchedProduct.id, {
            name: cleanName,
            category: category || matchedProduct.category,
            mrp: numMrp,
            purchaseRate: numPurchase,
            saleRate: numSale,
          });
        }

        if (deltaQty > 0) {
          const signedDelta = mode === 'add' ? deltaQty : -Math.min(deltaQty, existingQty);
          if (signedDelta !== 0) {
            await adjustStock(matchedProduct.id, signedDelta, reason || 'Scan Stock Update');
          }
        }

        playBeep();
        onToast(
          'success',
          'Stock Updated',
          `${cleanName}: ${existingQty} ${mode === 'add' ? '+' : '-'} ${deltaQty} = ${resultingQty} ${matchedProduct.unit}`
        );
        onClose();
      } else if (isNewMode) {
        const created = await addProduct({
          sku: '',
          barcode: scanInput.trim(),
          name: cleanName,
          category: category || visibleCategories[0] || 'UNCATEGORIZED',
          packInfo: '1*1',
          unit: 'Pcs' as UnitType,
          mrp: numMrp,
          purchaseRate: numPurchase,
          saleRate: numSale,
          hsnCode: '4820',
          gstRate: 12 as GstRate,
          taxType: 'inclusive' as TaxType,
          stockQty: deltaQty,
          minStockLevel: 5,
          isActive: true,
        });

        playBeep();
        onToast(
          'success',
          'Product & Stock Added',
          `${created.name} created with ${deltaQty} Pcs.`
        );
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Scan Stock Card (+ / -)"
        subtitle="Scan a product barcode to view/edit MRP, name, and add or reduce stock quantity"
        maxWidth="md"
      >
        <form onSubmit={handleSave} className="space-y-4 font-sans text-[#172B4D]">
          {/* Barcode Lookup Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={scanRef}
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !matchedProduct && !isNewMode) {
                    e.preventDefault();
                    lookupBarcode(scanInput);
                  }
                }}
                placeholder="Scan or enter barcode / SKU and press Enter..."
                className="w-full pl-9 pr-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <button
              type="button"
              onClick={() => lookupBarcode(scanInput)}
              className="px-3 py-2 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-extrabold cursor-pointer"
            >
              Find
            </button>
            <button
              type="button"
              onClick={() => setIsCameraOpen(true)}
              className="px-3 py-2 rounded-lg bg-[#10213F] hover:bg-[#192F56] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              title="Scan using camera"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Cam</span>
            </button>
          </div>

          {(matchedProduct || isNewMode) && (
            <>
              {isNewMode && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900 flex items-center gap-2">
                  <PackagePlus className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>New barcode detected! Enter product details & opening stock below.</span>
                </div>
              )}

              {/* Product Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                    Product Name *
                  </label>
                  <input
                    ref={nameRef}
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value.toUpperCase())}
                    placeholder="PRODUCT NAME IN CAPITAL LETTERS"
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-black uppercase text-[#10213F] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold text-[#10213F]"
                  >
                    {visibleCategories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                    MRP (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={mrp}
                    onChange={(e) => setMrp(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-black text-[#10213F]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                    Purchase Rate (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={purchaseRate}
                    onChange={(e) => setPurchaseRate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
                    Selling Rate (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={saleRate}
                    onChange={(e) => setSaleRate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-black text-[#15803D]"
                  />
                </div>
              </div>

              {/* Live + / - Quantity Calculator */}
              <div className="bg-white border-2 border-[#BFDBFE] rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-[#10213F]">
                    {matchedProduct ? 'Stock Quantity Adjustment' : 'Opening Stock Quantity'}
                  </span>
                  {matchedProduct && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] text-xs font-mono font-black">
                      Existing: {existingQty} {matchedProduct.unit}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {matchedProduct && (
                    <div className="grid grid-cols-2 rounded-lg border border-[#CBD5E1] overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('add');
                          setReason('New Stock Inward');
                        }}
                        className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer ${
                          mode === 'add' ? 'bg-[#15803D] text-white' : 'bg-white text-[#475569]'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reduce');
                          setReason('Stock Reduction / Correction');
                        }}
                        className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1 cursor-pointer ${
                          mode === 'reduce' ? 'bg-[#DC2626] text-white' : 'bg-white text-[#475569]'
                        }`}
                      >
                        <Minus className="w-3.5 h-3.5" /> Reduce
                      </button>
                    </div>
                  )}

                  <input
                    ref={qtyRef}
                    type="number"
                    min="0"
                    step="0.01"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    placeholder="Enter qty (e.g. 6)"
                    className="flex-1 px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-sm font-mono font-black text-[#10213F] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                {matchedProduct && (
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-black">
                    <span className="text-[#166534]">Updated Stock Preview:</span>
                    <span className="font-mono text-sm text-[#15803D]">
                      {existingQty} {mode === 'add' ? '+' : '-'} {deltaQty} = {resultingQty} {matchedProduct.unit}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {isSaving ? 'Saving...' : matchedProduct ? 'Save Stock Update' : 'Create Product & Stock'}
                </button>
              </div>
            </>
          )}
        </form>
      </Modal>

      <CameraScannerModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={(code) => {
          setIsCameraOpen(false);
          lookupBarcode(code);
        }}
      />
    </>
  );
};
