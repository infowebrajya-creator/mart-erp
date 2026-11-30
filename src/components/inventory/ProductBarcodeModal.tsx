import React, { useState, useEffect, useRef } from 'react';
import { Barcode, Camera, Plus, Trash2, X, Check, AlertTriangle } from 'lucide-react';
import type { Product } from '../../types';
import { useProductStore } from '../../store/useProductStore';
import { CameraScannerModal } from '../common/CameraScannerModal';

interface ProductBarcodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const cleanCode = (val: string) => val.trim().replace(/[\s\r\n\t>]+/g, '');

export const ProductBarcodeModal: React.FC<ProductBarcodeModalProps> = ({
  isOpen,
  onClose,
  product,
  onToast
}) => {
  const { products, updateProduct } = useProductStore();
  const [primaryBarcode, setPrimaryBarcode] = useState('');
  const [altBarcodes, setAltBarcodes] = useState<string[]>([]);
  const [newAltInput, setNewAltInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [scanTarget, setScanTarget] = useState<'primary' | 'alt' | null>(null);

  const primaryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && product) {
      setPrimaryBarcode(product.barcode || '');
      setAltBarcodes(product.alternateBarcodes || []);
      setNewAltInput('');
      setErrorMsg(null);
      setTimeout(() => primaryInputRef.current?.focus(), 60);
    }
  }, [isOpen, product]);

  if (!isOpen || !product) return null;

  const findDuplicateProduct = (code: string): Product | undefined => {
    const normalized = cleanCode(code).toLowerCase();
    if (!normalized) return undefined;
    return products.find((p) => {
      if (p.id === product.id) return false;
      const pPrimary = cleanCode(p.barcode || '').toLowerCase();
      if (pPrimary === normalized) return true;
      return (p.alternateBarcodes || []).some(
        (b) => cleanCode(b).toLowerCase() === normalized
      );
    });
  };

  const handleAddAlternate = (rawCode?: string) => {
    const code = cleanCode(rawCode ?? newAltInput);
    if (!code) return;

    if (cleanCode(primaryBarcode).toLowerCase() === code.toLowerCase()) {
      setErrorMsg(`"${code}" is already set as the primary barcode.`);
      return;
    }
    if (altBarcodes.some((b) => b.toLowerCase() === code.toLowerCase())) {
      setErrorMsg(`"${code}" is already in the alternate barcodes list.`);
      return;
    }

    const dup = findDuplicateProduct(code);
    if (dup) {
      setErrorMsg(`Barcode "${code}" is already assigned to "${dup.name}" (SKU: ${dup.sku}).`);
      return;
    }

    setErrorMsg(null);
    setAltBarcodes((prev) => [...prev, code]);
    setNewAltInput('');
  };

  const handleRemoveAlternate = (code: string) => {
    setAltBarcodes((prev) => prev.filter((b) => b !== code));
  };

  const handleCameraScan = (scanned: string) => {
    const code = cleanCode(scanned);
    const target = scanTarget;
    setScanTarget(null);
    if (!code) return;

    const dup = findDuplicateProduct(code);
    if (dup) {
      setErrorMsg(`Barcode "${code}" is already assigned to "${dup.name}" (SKU: ${dup.sku}).`);
      return;
    }

    setErrorMsg(null);
    if (target === 'primary') {
      setPrimaryBarcode(code);
      onToast('success', 'Barcode Scanned', `Captured "${code}" for ${product.name}`);
    } else if (target === 'alt') {
      handleAddAlternate(code);
    }
  };

  const handleSave = async () => {
    const cleanedPrimary = cleanCode(primaryBarcode);
    if (cleanedPrimary) {
      const dup = findDuplicateProduct(cleanedPrimary);
      if (dup) {
        setErrorMsg(`Barcode "${cleanedPrimary}" is already assigned to "${dup.name}" (SKU: ${dup.sku}).`);
        return;
      }
    }

    const cleanedAlts = altBarcodes
      .map(cleanCode)
      .filter((b) => b && b.toLowerCase() !== cleanedPrimary.toLowerCase());

    setIsSaving(true);
    try {
      await updateProduct(product.id, {
        barcode: cleanedPrimary,
        alternateBarcodes: cleanedAlts
      });
      onToast('success', 'Barcode Updated', `Saved product barcode for ${product.name}`);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save barcode.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs font-sans text-[#172B4D]">
        <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-[#D8E1EC] overflow-hidden">
          <div className="p-4 bg-[#F5F9FF] border-b border-[#D8E1EC] flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-[#2563EB] text-white rounded-xl shrink-0">
                <Barcode className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-[#172B4D] truncate">
                  Edit Product Barcode
                </h3>
                <p className="text-[11px] text-[#64748B] truncate">
                  {product.name} • SKU: <span className="font-mono">{product.sku}</span>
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

          <div className="p-4 space-y-4">
            {/* Primary Manufacturer Barcode */}
            <div>
              <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">
                Product Barcode (Scan with USB Gun or Camera)
              </label>
              <div className="flex items-center gap-2">
                <input
                  ref={primaryInputRef}
                  type="text"
                  value={primaryBarcode}
                  onChange={(e) => {
                    setPrimaryBarcode(e.target.value);
                    setErrorMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSave();
                    }
                  }}
                  placeholder="Scan or type product EAN / UPC..."
                  className="flex-1 px-3 py-2 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl text-xs font-mono font-bold text-[#172B4D] focus:outline-none focus:border-[#2563EB] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setScanTarget('primary')}
                  className="px-3 py-2 bg-[#DBEAFE] hover:bg-[#BFDBFE] text-[#1E40AF] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  title="Scan barcode with camera"
                >
                  <Camera className="w-4 h-4" /> Scan
                </button>
              </div>
            </div>

            {/* Alternate Manufacturer Barcodes */}
            <div>
              <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">
                Extra / Alternate Barcodes ({altBarcodes.length})
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newAltInput}
                  onChange={(e) => {
                    setNewAltInput(e.target.value);
                    setErrorMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddAlternate();
                    }
                  }}
                  placeholder="Add another pack/batch barcode..."
                  className="flex-1 px-3 py-1.5 bg-[#F8FAFC] border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => handleAddAlternate()}
                  className="px-2.5 py-1.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#172B4D] rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
                <button
                  type="button"
                  onClick={() => setScanTarget('alt')}
                  className="p-1.5 bg-[#DBEAFE] hover:bg-[#BFDBFE] text-[#1E40AF] rounded-lg cursor-pointer shrink-0"
                  title="Scan alternate barcode with camera"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              {altBarcodes.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {altBarcodes.map((code) => (
                    <span
                      key={code}
                      className="inline-flex items-center gap-1.5 px-2 py-1 bg-[#F1F5F9] border border-[#D8E1EC] rounded-lg text-[11px] font-mono font-bold text-[#172B4D]"
                    >
                      {code}
                      <button
                        type="button"
                        onClick={() => handleRemoveAlternate(code)}
                        className="text-[#64748B] hover:text-rose-600 cursor-pointer"
                        title="Remove"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <div className="p-3.5 bg-[#F5F9FF] border-t border-[#D8E1EC] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setPrimaryBarcode('');
                setAltBarcodes([]);
                setErrorMsg(null);
              }}
              className="px-3 py-1.5 text-xs font-bold text-[#64748B] hover:text-rose-600 cursor-pointer"
            >
              Clear All
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 bg-white border border-[#D8E1EC] rounded-xl text-xs font-bold text-[#64748B] hover:text-[#172B4D] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="px-4 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Check className="w-3.5 h-3.5" /> {isSaving ? 'Saving...' : 'Save Barcode'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <CameraScannerModal
        isOpen={scanTarget !== null}
        onClose={() => setScanTarget(null)}
        onScan={handleCameraScan}
      />
    </>
  );
};
