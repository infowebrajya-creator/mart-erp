import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2, Plus, Search, Phone, Edit3, Trash2, Package, Wallet,
  ClipboardList, CheckCircle2, X
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { VendorModal } from './VendorModal';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { useProductStore } from '../../store/useProductStore';
import { formatCurrency, matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';
import type { Product, Supplier } from '../../types';

interface VendorDirectoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreatePoForVendor?: (supplier: Supplier) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const VendorDirectoryModal: React.FC<VendorDirectoryModalProps> = ({
  isOpen,
  onClose,
  onCreatePoForVendor,
  onToast,
}) => {
  const {
    suppliers,
    vendorProducts,
    vendorPayments,
    loadSuppliers,
    loadVendorProducts,
    loadVendorPayments,
    upsertVendorProduct,
    removeVendorProduct,
    recordVendorPayment,
  } = usePurchaseStore();
  const { products } = useProductStore();

  const [vendorSearch, setVendorSearch] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [vendorModalState, setVendorModalState] = useState<{ open: boolean; vendor: Supplier | null }>({
    open: false,
    vendor: null,
  });

  // Payment settlement state
  const [showPayBox, setShowPayBox] = useState(false);
  const [payCash, setPayCash] = useState('');
  const [payOnline, setPayOnline] = useState('');
  const [payNote, setPayNote] = useState('');
  const [isPaying, setIsPaying] = useState(false);

  useEffect(() => {
    if (isOpen) {
      void loadSuppliers();
      void loadVendorProducts();
      void loadVendorPayments();
    }
  }, [isOpen, loadSuppliers, loadVendorProducts, loadVendorPayments]);

  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.mobile || '').includes(q) ||
        (s.gstin || '').toLowerCase().includes(q) ||
        (s.contactPerson || '').toLowerCase().includes(q)
    );
  }, [suppliers, vendorSearch]);

  const selectedVendor = useMemo(
    () => suppliers.find((s) => s.id === selectedVendorId) || filteredVendors[0] || null,
    [suppliers, selectedVendorId, filteredVendors]
  );

  const selectedVendorProducts = useMemo(() => {
    if (!selectedVendor) return [];
    return vendorProducts.filter((vp) => vp.supplierId === selectedVendor.id);
  }, [vendorProducts, selectedVendor]);

  const selectedVendorPayments = useMemo(() => {
    if (!selectedVendor) return [];
    return vendorPayments.filter((p) => p.supplierId === selectedVendor.id).slice(0, 10);
  }, [vendorPayments, selectedVendor]);

  const productSearchResults = useMemo(() => {
    const q = productSearch.trim();
    if (!q) return [];
    return products
      .filter((p) => matchesProductFreeText(p, q))
      .sort((a, b) => scoreProductSearchMatch(a, q) - scoreProductSearchMatch(b, q))
      .slice(0, 8);
  }, [products, productSearch]);

  const vendorProductCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const vp of vendorProducts) {
      m.set(vp.supplierId, (m.get(vp.supplierId) || 0) + 1);
    }
    return m;
  }, [vendorProducts]);

  const handleLinkProduct = async (prod: Product) => {
    if (!selectedVendor) return;
    await upsertVendorProduct({
      supplierId: selectedVendor.id,
      product: prod,
      purchaseRate: prod.purchaseRate,
      mrp: prod.mrp,
      gstRate: prod.gstRate,
      addSuppliedQty: 0,
    });
    setProductSearch('');
    onToast('success', 'Product Added to Vendor', `"${prod.name}" saved to ${selectedVendor.name}'s product list.`);
  };

  const handlePayBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendor) return;
    const cash = Math.max(0, Number(payCash || 0));
    const online = Math.max(0, Number(payOnline || 0));
    if (cash + online <= 0) {
      onToast('error', 'Enter Payment Amount', 'Enter Cash or Online amount to settle.');
      return;
    }
    setIsPaying(true);
    try {
      await recordVendorPayment({
        supplierId: selectedVendor.id,
        cashAmount: cash,
        onlineAmount: online,
        note: payNote || 'Vendor balance payment',
      });
      setPayCash('');
      setPayOnline('');
      setPayNote('');
      setShowPayBox(false);
      onToast('success', 'Payment Recorded', `Paid ${formatCurrency(cash + online)} to ${selectedVendor.name}.`);
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Vendor Database & Product Catalog"
        subtitle="Manage vendor details, each vendor's separate product list, and cash / online / balance payments"
        maxWidth="5xl"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-[480px]">
          {/* Left Pane: Vendors List */}
          <div className="md:col-span-4 flex flex-col border border-[#E2E8F0] rounded-xl bg-[#F8FAFC] overflow-hidden">
            <div className="p-2.5 border-b border-[#E2E8F0] bg-white space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#10213F]">
                  Vendors ({suppliers.length})
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setVendorModalState({ open: true, vendor: null })}
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                >
                  New Vendor
                </Button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                  placeholder="Search vendor name, phone, GSTIN..."
                  className="w-full h-8 pl-8 pr-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs text-[#10213F] focus:outline-none focus:border-[#2161E8]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#E2E8F0] max-h-[56vh]">
              {filteredVendors.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No vendors found. Click "New Vendor" to add one.
                </div>
              ) : (
                filteredVendors.map((v) => {
                  const active = selectedVendor?.id === v.id;
                  const count = vendorProductCountMap.get(v.id) || 0;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVendorId(v.id);
                        setShowPayBox(false);
                      }}
                      className={`w-full text-left p-3 transition-colors cursor-pointer ${
                        active ? 'bg-[#EFF6FF] border-l-4 border-l-[#2161E8]' : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-xs text-[#10213F] truncate">{v.name}</div>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569] shrink-0">
                          {count} items
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-1 text-[11px] text-[#64748B]">
                        <span className="truncate">{v.mobile || v.gstin || 'No phone'}</span>
                        {Number(v.balancePayable || 0) > 0 && (
                          <span className="font-mono font-semibold text-[#DC2626] shrink-0">
                            Bal: {formatCurrency(v.balancePayable)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Vendor Details + Vendor Product List */}
          <div className="md:col-span-8 flex flex-col space-y-3">
            {!selectedVendor ? (
              <div className="flex-1 border border-dashed border-[#CBD5E1] rounded-xl flex flex-col items-center justify-center p-8 text-center text-xs text-[#64748B]">
                <Building2 className="w-8 h-8 text-[#94A3B8] mb-2" />
                <div className="font-semibold text-[#10213F]">Select or Add a Vendor</div>
                <p className="mt-1">Every vendor stores its own product catalog, rates, and payment balance.</p>
              </div>
            ) : (
              <>
                {/* Vendor Header Card */}
                <div className="p-3.5 bg-white border border-[#E2E8F0] rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-[#10213F]">{selectedVendor.name}</h3>
                        {selectedVendor.gstin && (
                          <span className="text-[10px] font-mono px-2 py-0.5 bg-[#F1F5F9] text-[#334155] rounded">
                            GSTIN: {selectedVendor.gstin}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-3 mt-1">
                        {selectedVendor.mobile && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3" /> {selectedVendor.mobile}
                          </span>
                        )}
                        {selectedVendor.contactPerson && <span>Contact: {selectedVendor.contactPerson}</span>}
                        {selectedVendor.address && <span>{selectedVendor.address}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setVendorModalState({ open: true, vendor: selectedVendor })}
                        leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                      >
                        Edit
                      </Button>
                      {onCreatePoForVendor && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            onClose();
                            onCreatePoForVendor(selectedVendor);
                          }}
                          leftIcon={<ClipboardList className="w-3.5 h-3.5" />}
                        >
                          Create PO
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Balance + Pay Action */}
                  <div className="pt-2 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-[#DC2626]" />
                      <span className="text-xs text-[#475569]">Balance Payable:</span>
                      <span className="text-sm font-bold font-mono text-[#DC2626]">
                        {formatCurrency(selectedVendor.balancePayable || 0)}
                      </span>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowPayBox((prev) => !prev)}
                    >
                      {showPayBox ? 'Close Payment' : 'Pay Balance (Cash / Online)'}
                    </Button>
                  </div>

                  {showPayBox && (
                    <form onSubmit={handlePayBalance} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] font-medium text-[#475569]">Cash Paid ₹</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={payCash}
                            onChange={(e) => setPayCash(e.target.value)}
                            placeholder="0"
                            className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-medium text-[#475569]">Online / UPI Paid ₹</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={payOnline}
                            onChange={(e) => setPayOnline(e.target.value)}
                            placeholder="0"
                            className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-medium text-[#475569]">Note</label>
                          <input
                            type="text"
                            value={payNote}
                            onChange={(e) => setPayNote(e.target.value)}
                            placeholder="Ref / Bill no..."
                            className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded text-xs"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => setShowPayBox(false)}>
                          Cancel
                        </Button>
                        <Button type="submit" variant="success" size="sm" disabled={isPaying} leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}>
                          {isPaying ? 'Saving...' : 'Save Payment'}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Vendor's Separate Product List */}
                <div className="p-3.5 bg-white border border-[#E2E8F0] rounded-xl space-y-2.5 flex-1 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#10213F] flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-[#2161E8]" />
                      Products Supplied by {selectedVendor.name} ({selectedVendorProducts.length})
                    </div>
                  </div>

                  {/* Add Product to this Vendor */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Add product to this vendor's database (search name, SKU, barcode)..."
                      className="w-full h-8 pl-8 pr-8 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs text-[#10213F] focus:outline-none focus:border-[#2161E8]"
                    />
                    {productSearch && (
                      <button
                        type="button"
                        onClick={() => setProductSearch('')}
                        className="absolute right-2 top-2 text-[#64748B] hover:text-[#10213F]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {productSearchResults.length > 0 && (
                      <div className="absolute left-0 right-0 top-9 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-30 max-h-48 overflow-y-auto divide-y divide-[#F1F5F9]">
                        {productSearchResults.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => void handleLinkProduct(p)}
                            className="w-full px-3 py-2 text-left hover:bg-[#F8FAFC] flex items-center justify-between text-xs cursor-pointer"
                          >
                            <div className="min-w-0 pr-2">
                              <div className="font-medium text-[#10213F] truncate">{p.name}</div>
                              <div className="text-[10px] text-[#64748B]">
                                Pur ₹{p.purchaseRate} · MRP ₹{p.mrp} · GST {p.gstRate}%
                              </div>
                            </div>
                            <span className="px-2 py-0.5 bg-[#2161E8] text-white rounded text-[10px] font-medium shrink-0">
                              + Link
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Vendor Product Table */}
                  <div className="border border-[#E2E8F0] rounded-lg overflow-hidden flex-1 max-h-[30vh] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#10213F] text-white sticky top-0 text-[11px]">
                        <tr>
                          <th className="py-2 px-2.5 font-medium">Product</th>
                          <th className="py-2 px-2 font-medium text-right">Last Pur. ₹</th>
                          <th className="py-2 px-2 font-medium text-right">MRP ₹</th>
                          <th className="py-2 px-2 font-medium text-center">GST</th>
                          <th className="py-2 px-2 font-medium text-right">Supplied Qty</th>
                          <th className="py-2 px-2 font-medium text-center w-10">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {selectedVendorProducts.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-[#64748B]">
                              No products linked to this vendor yet. Search above or create/receive a PO for this vendor.
                            </td>
                          </tr>
                        ) : (
                          selectedVendorProducts.map((vp) => (
                            <tr key={vp.id} className="hover:bg-[#F8FAFC]">
                              <td className="py-2 px-2.5">
                                <div className="font-medium text-[#10213F]">{vp.productName}</div>
                                <div className="text-[10px] text-[#64748B] font-mono">
                                  {vp.sku || vp.barcode || ''} {vp.hsnCode ? `· HSN ${vp.hsnCode}` : ''}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums">₹{vp.lastPurchaseRate.toFixed(2)}</td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums">₹{vp.lastMrp.toFixed(2)}</td>
                              <td className="py-2 px-2 text-center font-mono">{vp.lastGstRate}%</td>
                              <td className="py-2 px-2 text-right font-mono font-semibold text-[#15803D]">
                                {vp.totalQtySupplied}
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => void removeVendorProduct(vp.id)}
                                  className="p-1 text-[#DC2626] hover:bg-red-50 rounded cursor-pointer"
                                  title="Remove from vendor list"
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

                  {/* Recent Payments */}
                  {selectedVendorPayments.length > 0 && (
                    <div className="pt-1">
                      <div className="text-[11px] font-semibold text-[#475569] mb-1">Recent Payments</div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedVendorPayments.slice(0, 4).map((pay) => (
                          <span
                            key={pay.id}
                            className="text-[10px] px-2 py-1 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] font-mono"
                          >
                            {pay.paymentDate}: Cash ₹{pay.cashAmount} + Online ₹{pay.onlineAmount}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </Modal>

      <VendorModal
        isOpen={vendorModalState.open}
        vendor={vendorModalState.vendor}
        onClose={() => setVendorModalState({ open: false, vendor: null })}
        onSaved={(saved) => setSelectedVendorId(saved.id)}
        onToast={onToast}
      />
    </>
  );
};
