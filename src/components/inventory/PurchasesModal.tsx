import React, { useEffect, useMemo, useState } from 'react';
import { X, Truck, Upload, Camera, Search, Plus, Trash2, Check, FileText, ChevronDown, PackagePlus, FileSpreadsheet } from 'lucide-react';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { useProductStore } from '../../store/useProductStore';
import { formatCurrency, matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';
import { QuickAddProductModal } from '../billing/QuickAddProductModal';
import { BulkImportModal } from '../products/BulkImportModal';
import { VendorModal } from './VendorModal';
import type { GstRate, Product, PurchaseInvoiceItem, Supplier, UnitType } from '../../types';

interface PurchasesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenScanBill: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const PurchasesModal: React.FC<PurchasesModalProps> = ({
  isOpen,
  onClose,
  onOpenScanBill,
  onToast
}) => {
  const { suppliers, loadSuppliers, purchaseInvoices, loadPurchases, inwardPurchaseInvoice } = usePurchaseStore();
  const { products, commitBatchImport } = useProductStore();

  const [supplierName, setSupplierName] = useState('');
  const [supplierMobile, setSupplierMobile] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [showSupplierList, setShowSupplierList] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState(() => `PUR-${Date.now().toString().slice(-5)}`);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toLocaleDateString('en-CA'));

  const [productQuery, setProductQuery] = useState('');
  const [lines, setLines] = useState<PurchaseInvoiceItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [showNewProdMenu, setShowNewProdMenu] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);
  const [vendorModalState, setVendorModalState] = useState<{ open: boolean; vendor: Supplier | null }>({
    open: false,
    vendor: null,
  });
  const [cashPaidInput, setCashPaidInput] = useState('');
  const [onlinePaidInput, setOnlinePaidInput] = useState('');
  const [showPaymentRow, setShowPaymentRow] = useState(false);

  useEffect(() => {
    if (isOpen) {
      void loadSuppliers();
      void loadPurchases();
    }
  }, [isOpen, loadSuppliers, loadPurchases]);

  const matchingSuppliers = useMemo(() => {
    const q = supplierName.trim().toLowerCase();
    if (!q) return suppliers.slice(0, 8);
    return suppliers
      .filter((s) => s.name.toLowerCase().includes(q) || (s.mobile || '').includes(q) || (s.gstin || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [suppliers, supplierName]);

  const matchingProducts = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return [];
    return products
      .filter((p) => matchesProductFreeText(p, q))
      .sort((a, b) => scoreProductSearchMatch(a, q) - scoreProductSearchMatch(b, q))
      .slice(0, 10);
  }, [products, productQuery]);

  if (!isOpen) return null;

  const handleAddProductLine = (p: Product) => {
    setLines((prev) => [
      ...prev,
      {
        id: 'pi_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        purchaseInvoiceId: '',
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
        gstRate: (p.gstRate ?? 0) as GstRate,
        hsnCode: p.hsnCode || '',
        totalAmount: Math.round(
          (p.purchaseRate || 0) * (1 + Number(p.gstRate ?? 0) / 100) * 100
        ) / 100
      }
    ]);
    setProductQuery('');
  };

  const updateLine = (idx: number, patch: Partial<PurchaseInvoiceItem>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        const billedQty = Math.max(0, Number(next.qty || 0) - Number(next.freeQty || 0));
        const sub = billedQty * Number(next.purchaseRate || 0);
        const gst = sub * (Number(next.gstRate || 0) / 100);
        next.totalAmount = Math.round((sub + gst) * 100) / 100;
        return next;
      })
    );
  };

  const subtotalAmt = Math.round(
    lines.reduce((sum, l) => {
      const billedQty = Math.max(0, Number(l.qty || 0) - Number(l.freeQty || 0));
      return sum + billedQty * Number(l.purchaseRate || 0);
    }, 0) * 100
  ) / 100;
  const totalGstAmt = Math.round(
    lines.reduce((sum, l) => {
      const billedQty = Math.max(0, Number(l.qty || 0) - Number(l.freeQty || 0));
      return sum + billedQty * Number(l.purchaseRate || 0) * (Number(l.gstRate || 0) / 100);
    }, 0) * 100
  ) / 100;
  const grandTotal = Math.round((subtotalAmt + totalGstAmt) * 100) / 100;

  const cashPaidNum = Math.max(0, Number(cashPaidInput || 0));
  const onlinePaidNum = Math.max(0, Number(onlinePaidInput || 0));
  const balanceDueNum = Math.max(0, Math.round((grandTotal - (cashPaidNum + onlinePaidNum)) * 100) / 100);

  const handleSavePurchase = async () => {
    if (!supplierName.trim()) {
      onToast('error', 'Supplier Required', 'Please select or enter a Supplier / Distributor name.');
      return;
    }
    if (!invoiceNumber.trim()) {
      onToast('error', 'Invoice Number Required', 'Please enter the purchase bill/invoice number.');
      return;
    }
    if (lines.length === 0) {
      onToast('error', 'No Items', 'Add at least one item or use Upload / Scan New Invoice.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await inwardPurchaseInvoice({
        supplier: {
          name: supplierName.trim(),
          mobile: supplierMobile.trim() || undefined,
          gstin: supplierGstin.trim() || undefined,
          invoiceNumber: invoiceNumber.trim(),
          invoiceDate
        },
        items: lines.map((l) => ({
          ...l,
          qty: Math.max(0, Number(l.qty || 0) - Number(l.freeQty || 0)),
        })),
        payment: {
          cashPaid: cashPaidNum,
          onlinePaid: onlinePaidNum,
        },
      });
      onToast(
        'success',
        'Purchase Inwarded!',
        `Added ${res.totalStockAdded} units across ${res.updatedCount + res.createdCount} item(s) & updated MRP batches.`
      );
      setLines([]);
      setCashPaidInput('');
      setOnlinePaidInput('');
      setShowPaymentRow(false);
      setInvoiceNumber(`PUR-${Date.now().toString().slice(-5)}`);
      onClose();
    } catch (err: any) {
      onToast('error', 'Purchase Save Failed', err?.message || 'Could not save purchase invoice.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4">
      <div className="bg-white w-screen h-[100dvh] max-h-[100dvh] rounded-none border-0 sm:w-full sm:h-auto sm:max-w-5xl sm:max-h-[92vh] sm:rounded-2xl sm:border border-[#D8E1EC] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#10213F] text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-[#E5AD45]">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black">Purchases & Supplier Inwarding</h3>
              <p className="text-[11px] text-blue-200">Select Supplier, enter items manually or upload/scan invoice</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScanBill();
              }}
              className="px-3.5 py-1.5 bg-[#15803D] hover:bg-[#166534] text-white rounded-lg text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <Upload className="w-3.5 h-3.5" />
              <span>Upload / Scan New Invoice</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {/* Supplier & Invoice Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
            <div className="sm:col-span-4 relative">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[10px] font-bold uppercase text-[#64748B]">
                  Supplier / Distributor Name *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const matched = suppliers.find(
                      (s) => s.name.trim().toLowerCase() === supplierName.trim().toLowerCase()
                    ) || null;
                    setVendorModalState({ open: true, vendor: matched });
                  }}
                  className="text-[10px] font-semibold text-[#2161E8] hover:underline cursor-pointer"
                >
                  {suppliers.some((s) => s.name.trim().toLowerCase() === supplierName.trim().toLowerCase())
                    ? 'Edit Vendor'
                    : '+ Add Vendor'}
                </button>
              </div>
              <input
                type="text"
                value={supplierName}
                onFocus={() => setShowSupplierList(true)}
                onBlur={() => setTimeout(() => setShowSupplierList(false), 180)}
                onChange={(e) => {
                  setSupplierName(e.target.value);
                  setShowSupplierList(true);
                }}
                placeholder="Search or type supplier name..."
                className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
              {showSupplierList && matchingSuppliers.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#D8E1EC] rounded-xl shadow-xl z-30 max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {matchingSuppliers.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onMouseDown={() => {
                        setSupplierName(s.name);
                        setSupplierMobile(s.mobile || '');
                        setSupplierGstin(s.gstin || '');
                        setShowSupplierList(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#EFF6FF] flex items-center justify-between text-xs cursor-pointer"
                    >
                      <span className="font-bold text-[#0F172A]">{s.name}</span>
                      <span className="text-[10px] text-[#64748B] font-mono">{s.mobile || s.gstin || ''}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Supplier Mobile</label>
              <input
                type="text"
                value={supplierMobile}
                onChange={(e) => setSupplierMobile(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Bill / Invoice No *</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-[#64748B] mb-1">Bill Date</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          {/* Product Search Bar + New Product (Manual / CSV) */}
          <div className="relative">
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center bg-white border-2 border-[#BFDBFE] rounded-xl px-3 py-1.5 focus-within:border-[#2563EB]">
                <Search className="w-4 h-4 text-[#2563EB] mr-2 shrink-0" />
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Search product by name or barcode to add to Purchase Memo..."
                  className="w-full text-xs font-semibold text-[#0F172A] focus:outline-none"
                />
              </div>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowNewProdMenu((v) => !v)}
                  className="px-3 py-2 bg-[#0F172A] hover:bg-[#1E293B] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>New Product</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </button>
                {showNewProdMenu && (
                  <div className="absolute right-0 top-full mt-1.5 w-56 bg-white border border-[#D8E1EC] rounded-xl shadow-xl z-40 overflow-hidden divide-y divide-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewProdMenu(false);
                        setIsQuickAddOpen(true);
                      }}
                      className="w-full px-3 py-2.5 text-left hover:bg-[#EFF6FF] flex items-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer"
                    >
                      <PackagePlus className="w-4 h-4 text-[#2563EB] shrink-0" />
                      <span>1. Manual Add New Product</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewProdMenu(false);
                        setIsCsvImportOpen(true);
                      }}
                      className="w-full px-3 py-2.5 text-left hover:bg-[#ECFDF5] flex items-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-[#16A34A] shrink-0" />
                      <span>2. Upload New Product CSV</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {productQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#D8E1EC] rounded-xl shadow-xl z-30 max-h-60 overflow-y-auto divide-y divide-slate-100">
                {matchingProducts.length > 0 ? (
                  matchingProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddProductLine(p)}
                      className="w-full px-3 py-2 text-left hover:bg-[#EFF6FF] flex items-center justify-between text-xs cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-[#0F172A]">{p.name}</div>
                        <div className="text-[10px] text-[#64748B] font-mono">
                          MRP: ₹{p.mrp} • PP: ₹{p.purchaseRate} • Stock: {p.stockQty} {p.unit}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 bg-[#2563EB] text-white rounded-md text-[10px] font-bold flex items-center gap-1">
                        <Plus className="w-3 h-3" /> Add
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#64748B]">No product matching "{productQuery.trim()}"</span>
                    <button
                      type="button"
                      onClick={() => setIsQuickAddOpen(true)}
                      className="px-2.5 py-1.5 bg-[#2563EB] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <PackagePlus className="w-3.5 h-3.5" /> Add "{productQuery.trim()}" as New Product
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Purchase Items Table */}
          <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                  <th className="p-2.5">Product Name</th>
                  <th className="p-2.5 text-right">Qty</th>
                  <th className="p-2.5 text-right">Free</th>
                  <th className="p-2.5 text-right">Pur. Rate (PP)</th>
                  <th className="p-2.5 text-right">MRP</th>
                  <th className="p-2.5 text-right">Sale Rate (SP)</th>
                  <th className="p-2.5 text-right">GST %</th>
                  <th className="p-2.5 text-right">Total</th>
                  <th className="p-2.5 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-[#64748B] text-xs">
                      <FileText className="w-8 h-8 mx-auto mb-1.5 text-[#94A3B8]" />
                      Search products above to create a Purchase Memo, or click <strong>Upload / Scan New Invoice</strong>.
                    </td>
                  </tr>
                ) : (
                  lines.map((row, idx) => (
                    <tr key={row.id} className="hover:bg-[#F8FAFC]">
                      <td className="p-2 font-bold text-[#0F172A] max-w-[200px] truncate">{row.matchedProductName || row.rawName}</td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.qty}
                          onChange={(e) => updateLine(idx, { qty: parseFloat(e.target.value) || 0 })}
                          className="w-16 px-1.5 py-1 border border-[#D8E1EC] rounded text-right font-mono font-bold"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.freeQty || 0}
                          onChange={(e) => updateLine(idx, { freeQty: parseFloat(e.target.value) || 0 })}
                          className="w-14 px-1.5 py-1 border border-[#D8E1EC] rounded text-right font-mono"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.purchaseRate}
                          onChange={(e) => updateLine(idx, { purchaseRate: parseFloat(e.target.value) || 0 })}
                          className="w-20 px-1.5 py-1 border border-[#D8E1EC] rounded text-right font-mono font-bold"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.mrp}
                          onChange={(e) => updateLine(idx, { mrp: parseFloat(e.target.value) || 0 })}
                          className="w-20 px-1.5 py-1 border border-[#D8E1EC] rounded text-right font-mono font-black"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.saleRate || 0}
                          onChange={(e) => updateLine(idx, { saleRate: parseFloat(e.target.value) || 0 })}
                          className="w-20 px-1.5 py-1 border border-[#D8E1EC] rounded text-right font-mono font-bold text-[#2563EB]"
                        />
                      </td>
                      <td className="p-2 text-right font-mono">
                        <select
                          aria-label={`GST % for ${row.matchedProductName || row.rawName}`}
                          value={row.gstRate}
                          onChange={(e) => updateLine(idx, { gstRate: Number(e.target.value) as GstRate })}
                          className="px-1.5 py-1 border border-[#D8E1EC] rounded text-right font-mono font-bold bg-white cursor-pointer"
                        >
                          {[0, 5, 12, 18, 28].map((rate) => (
                            <option key={rate} value={rate}>{rate}%</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2 text-right font-mono font-black text-[#15803D]">{formatCurrency(row.totalAmount)}</td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-[#E11D48] hover:bg-[#FFF1F2] rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Recent Purchase Summary */}
          {purchaseInvoices.length > 0 && (
            <div className="text-[11px] text-[#64748B]">
              Recent Purchase Bills: <strong className="text-[#0F172A]">{purchaseInvoices.length}</strong> recorded
              {purchaseInvoices[0] && ` • Latest: #${purchaseInvoices[0].invoiceNumber} (${purchaseInvoices[0].supplierName})`}
            </div>
          )}
        </div>

        {/* Footer + Payment Option */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-2.5">
          {showPaymentRow && (
            <div className="p-2.5 bg-white border border-[#CBD5E1] rounded-xl flex flex-wrap items-end justify-between gap-2.5">
              <div className="flex flex-wrap items-end gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">Cash Paid ₹</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashPaidInput}
                    onChange={(e) => setCashPaidInput(e.target.value)}
                    placeholder="0"
                    className="w-28 h-8 px-2 border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">Online / UPI Paid ₹</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={onlinePaidInput}
                    onChange={(e) => setOnlinePaidInput(e.target.value)}
                    placeholder="0"
                    className="w-28 h-8 px-2 border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#10213F]"
                  />
                </div>
                <div className="flex items-center gap-1 pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCashPaidInput(String(grandTotal));
                      setOnlinePaidInput('');
                    }}
                    className="px-2 py-1 text-[10px] font-bold bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] rounded cursor-pointer"
                  >
                    Full Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCashPaidInput('');
                      setOnlinePaidInput(String(grandTotal));
                    }}
                    className="px-2 py-1 text-[10px] font-bold bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] rounded cursor-pointer"
                  >
                    Full Online
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCashPaidInput('');
                      setOnlinePaidInput('');
                    }}
                    className="px-2 py-1 text-[10px] font-bold bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] rounded cursor-pointer"
                  >
                    Full Balance
                  </button>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase text-[#64748B]">Balance Added to Vendor</div>
                <div className="text-sm font-black font-mono text-[#DC2626]">{formatCurrency(balanceDueNum)}</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#475569] flex flex-wrap items-center gap-2">
              <span>
                Items: <strong className="font-mono text-[#0F172A]">{lines.length}</strong>
              </span>
              <span>•</span>
              <span>
                Subtotal: <strong className="font-mono text-[#0F172A]">{formatCurrency(subtotalAmt)}</strong>
              </span>
              <span>•</span>
              <span>
                GST: <strong className="font-mono text-[#0F172A]">{formatCurrency(totalGstAmt)}</strong>
              </span>
              <span>•</span>
              <span>
                Grand Total: <strong className="font-mono text-base text-[#15803D]">{formatCurrency(grandTotal)}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPaymentRow((v) => !v)}
                className={`px-3 py-2 border rounded-lg text-xs font-bold cursor-pointer ${
                  showPaymentRow || cashPaidNum > 0 || onlinePaidNum > 0
                    ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                    : 'bg-white border-[#D8E1EC] text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                {cashPaidNum > 0 || onlinePaidNum > 0
                  ? `Paid: ₹${cashPaidNum + onlinePaidNum} (Bal ₹${balanceDueNum})`
                  : 'Payment Option (Cash / Online / Bal)'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-bold text-[#475569] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isSaving || lines.length === 0}
                onClick={handleSavePurchase}
                className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : 'Save Purchase & Inward Stock'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <QuickAddProductModal
        isOpen={isQuickAddOpen}
        initialQuery={productQuery}
        onClose={() => setIsQuickAddOpen(false)}
        onProductCreated={(createdProd) => {
          handleAddProductLine(createdProd);
          setIsQuickAddOpen(false);
        }}
        onToast={onToast}
      />

      <BulkImportModal
        isOpen={isCsvImportOpen}
        onClose={() => setIsCsvImportOpen(false)}
        existingProducts={products}
        onCommitImport={commitBatchImport}
        onToast={onToast}
      />

      <VendorModal
        isOpen={vendorModalState.open}
        vendor={vendorModalState.vendor}
        onClose={() => setVendorModalState({ open: false, vendor: null })}
        onSaved={(saved) => {
          setSupplierName(saved.name);
          setSupplierMobile(saved.mobile || '');
          setSupplierGstin(saved.gstin || '');
        }}
        onToast={onToast}
      />
    </div>
  );
};
