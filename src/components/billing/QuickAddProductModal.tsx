import React, { useEffect, useMemo, useState } from 'react';
import { PackagePlus, Barcode, IndianRupee } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useProductStore, MART_CATEGORIES } from '../../store/useProductStore';
import type { GstRate, Product } from '../../types';

interface QuickAddProductModalProps {
  isOpen: boolean;
  initialQuery: string;
  onClose: () => void;
  onProductCreated: (product: Product) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const isLikelyBarcodeOrCode = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return /^[0-9]{4,}$/.test(trimmed) || /^[A-Za-z0-9_-]{5,}$/.test(trimmed);
};

export const QuickAddProductModal: React.FC<QuickAddProductModalProps> = ({
  isOpen,
  initialQuery,
  onClose,
  onProductCreated,
  onToast
}) => {
  const { products, customCategories, addCustomCategory, addProduct } = useProductStore();

  const allCategories = useMemo(() => {
    const merged = new Set<string>([
      ...MART_CATEGORIES.filter((c) => c !== 'All Categories'),
      ...customCategories,
      ...products.map((p) => p.category).filter(Boolean)
    ]);
    return Array.from(merged);
  }, [customCategories, products]);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('General Merchandise');
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [barcode, setBarcode] = useState('');
  const [sku, setSku] = useState('');
  const [saleRate, setSaleRate] = useState('');
  const [mrp, setMrp] = useState('');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [gstRate, setGstRate] = useState<GstRate>(5);
  const [stockQty, setStockQty] = useState('1');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = initialQuery.trim();
    if (isLikelyBarcodeOrCode(trimmed)) {
      setBarcode(trimmed);
      setName('');
    } else {
      setName(trimmed);
      setBarcode('');
    }
    setSku('');
    setCategory('General Merchandise');
    setIsAddingCategory(false);
    setNewCategoryInput('');
    setSaleRate('');
    setMrp('');
    setPurchaseRate('');
    setGstRate(5);
    setStockQty('1');
    setIsSaving(false);
  }, [isOpen, initialQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanName = name.trim();
    const parsedSaleRate = parseFloat(saleRate) || 0;
    const parsedMrp = parseFloat(mrp) || parsedSaleRate;
    const parsedPurchaseRate = parseFloat(purchaseRate) || 0;
    const parsedStock = parseFloat(stockQty);

    if (!cleanName) {
      onToast('error', 'Name Required', 'Please enter the product name.');
      return;
    }
    if (parsedSaleRate <= 0) {
      onToast('error', 'Selling Price Required', 'Please enter a valid Selling Rate (SP).');
      return;
    }

    setIsSaving(true);
    try {
      let resolvedCategory = category || 'General Merchandise';
      if (isAddingCategory && newCategoryInput.trim()) {
        const createdCat = addCustomCategory(newCategoryInput.trim());
        if (createdCat) resolvedCategory = createdCat;
      }
      const cleanBarcode = barcode.trim().replace(/[\s\r\n\t>]+/g, '');
      const cleanSku = sku.trim() || cleanBarcode || `SKU-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const created = await addProduct({
        sku: cleanSku,
        barcode: cleanBarcode,
        name: cleanName,
        category: resolvedCategory,
        packInfo: '1*1',
        unit: 'Pcs',
        mrp: parsedMrp,
        purchaseRate: parsedPurchaseRate,
        saleRate: parsedSaleRate,
        hsnCode: '2106',
        gstRate,
        taxType: 'inclusive',
        stockQty: Number.isFinite(parsedStock) ? parsedStock : 1,
        minStockLevel: 5,
        isActive: true
      });
      onToast('success', 'Product Added', `"${created.name}" saved to database.`);
      onProductCreated(created);
      onClose();
    } catch (err: any) {
      onToast('error', 'Save Failed', err?.message || 'Could not save product.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add Product First"
      subtitle="Product not found in database — add it now and continue billing"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 font-sans text-[#172B4D]">
        <div>
          <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
            Product Name *
          </label>
          <input
            type="text"
            autoFocus={!isLikelyBarcodeOrCode(initialQuery)}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Amul Butter 100g"
            className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-semibold focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold uppercase text-[#475569]">
              Category *
            </label>
            <button
              type="button"
              onClick={() => {
                setIsAddingCategory((prev) => !prev);
                setNewCategoryInput('');
              }}
              className="text-[11px] font-bold text-[#2563EB] hover:underline cursor-pointer"
            >
              {isAddingCategory ? 'Cancel' : '+ New Category'}
            </button>
          </div>
          {isAddingCategory ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                placeholder="Enter new category name..."
                autoFocus
                className="flex-1 h-10 px-3 bg-white border border-[#2563EB] rounded-lg text-sm font-semibold focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const created = addCustomCategory(newCategoryInput);
                  if (created) {
                    setCategory(created);
                    onToast('success', 'Category Created', `"${created}" added to categories.`);
                  }
                  setIsAddingCategory(false);
                  setNewCategoryInput('');
                }}
                className="h-10 px-3.5 bg-[#2563EB] text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Add
              </button>
            </div>
          ) : (
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-semibold text-[#172B4D] focus:border-[#2563EB] focus:outline-none"
            >
              {allCategories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1 flex items-center gap-1">
              <Barcode className="w-3.5 h-3.5 text-[#2563EB]" />
              Barcode
            </label>
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Scanned barcode"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono font-semibold focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              SKU (Optional)
            </label>
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="Auto-generated if blank"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1 flex items-center gap-1">
              <IndianRupee className="w-3 h-3 text-[#15803D]" />
              Selling Rate (SP) *
            </label>
            <input
              type="number"
              step="0.01"
              autoFocus={isLikelyBarcodeOrCode(initialQuery)}
              value={saleRate}
              onChange={(e) => setSaleRate(e.target.value)}
              placeholder="0.00"
              className="w-full h-10 px-3 bg-white border-2 border-[#93C5FD] rounded-lg text-sm font-mono font-black focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              MRP
            </label>
            <input
              type="number"
              step="0.01"
              value={mrp}
              onChange={(e) => setMrp(e.target.value)}
              placeholder="Same as SP"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              Purchase Rate
            </label>
            <input
              type="number"
              step="0.01"
              value={purchaseRate}
              onChange={(e) => setPurchaseRate(e.target.value)}
              placeholder="0.00"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              GST %
            </label>
            <select
              value={gstRate}
              onChange={(e) => setGstRate(Number(e.target.value) as GstRate)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-semibold focus:border-[#2563EB] focus:outline-none"
            >
              <option value={0}>0% (Exempt)</option>
              <option value={5}>5%</option>
              <option value={12}>12%</option>
              <option value={18}>18%</option>
              <option value={28}>28%</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
              Opening Stock
            </label>
            <input
              type="number"
              step="0.001"
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-lg text-sm font-mono font-bold focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold text-[#475569] bg-slate-100 hover:bg-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] flex items-center gap-1.5 shadow-sm disabled:opacity-60 cursor-pointer"
          >
            <PackagePlus className="w-4 h-4" />
            {isSaving ? 'Saving...' : 'Save & Add to Bill'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
