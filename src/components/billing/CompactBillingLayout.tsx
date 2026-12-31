import React from 'react';
import {
  Search, Plus, Trash2, User, Phone, FileText, StickyNote,
  Save, Wifi, WifiOff, CheckCircle2, Printer, X, RotateCcw,
  Zap, Truck, IndianRupee
} from 'lucide-react';
import { NumericCellInput } from '../common/NumericCellInput';
import { formatCurrency } from '../../utils/formatters';
import type { BillingLayoutProps } from './billingLayoutTypes';
import type { InvoiceType, UnitType } from '../../types';

export const CompactBillingLayout: React.FC<BillingLayoutProps> = (props) => {
  const {
    isReturnMode, carts, activeCartId, items, products, promotions,
    customerName, customerMobile, customerGstin, customerAddress, notes, challanPurpose,
    invoiceType, isInterstate, isGstEnabled, billingSettings, realtimeStatus, latencyMs,
    connectedDevices, currentUser, fastSearch, fastQty, fastFreeQty, fastRate,
    suggestionIndex, showSuggestions, matchingProducts, selectedProduct,
    isCustomerDropdownOpen, filteredCustomers, selectedCustomerIndex,
    isMobileDropdownOpen, filteredCustomersByMobile, selectedMobileIndex,
    selectedKhataCustomer, canEditPrice, canGiveDiscount, totals,
    cartGrossProfit, cartMarginPct, freightAmount, billDiscountPct, billDiscountAmount,
    promoCode, promoBanners, promoNudges, availableDueBalance, availableWalletBalance,
    autoApplyWallet, walletAppliedAmount, availableLoyaltyPoints, redeemLoyaltyPoints,
    loyaltyPointsToRedeem, loyaltyDiscountAmount, pointsEarnedOnBill,
    finalPayableAfterWallet, cashTenderedInput,
    onlineTenderedInput, effectiveCashPaid, effectiveOnlinePaid, changeReturnAmount,
    keepChangeInWallet, creditDueAmount, returnRefundMode, isSubmitting, paperFormatLabel,
    customerContainerRef, mobileContainerRef, productSearchContainerRef, barcodeInputRef,
    qtyInputRef, freeInputRef, rateInputRef, remarkInputRef, cashInputRef,
    switchCart, closeCart, addNewCart, onOpenSyncModal, setCustomerInfo,
    setIsCustomerDropdownOpen, handleCustomerKeyDown, handleSelectCustomer,
    setIsMobileDropdownOpen, handleMobileKeyDown, setSelectedMobileIndex,
    setIsAddCustomerModalOpen, setIsNewBillModalOpen, setNotes, setChallanPurpose,
    setInvoiceType, setIsInterstate, setFastSearch, setShowSuggestions,
    setSuggestionIndex, handleSearchKeyDown, handleSelectProduct, setSelectedProduct,
    setFastQty, setFastFreeQty, setFastRate, handleQtyKeyDown, handleRateKeyDown,
    handleAddFastItem, setIsQuickAddModalOpen, setQuickAddQuery, updateItemQty,
    updateItemFreeQty, updateItemUnit, updateItemRate, updateItemAddlDiscount,
    updateItemAddlDiscountFlat, setItemAddlDiscountMode, handleSyncProductSp,
    handleApplyBoxMultiplier, getPackMultiplier, removeItem, clearBill,
    setIsProductPickerOpen, setFreightAmount, handleBillDiscountPctChange,
    handleBillDiscountAmountChange, setPromoCode, setAutoApplyWallet, setRedeemLoyaltyPoints,
    setKeepChangeInWallet, settleDueWithWallet, setReturnRefundMode,
    setCashTenderedInput, setOnlineTenderedInput, selectAllOnTap,
    handleOnlySaveBill, handleConfirmSaveBill, setIsHoldDraftsOpen, setIsQuickPayOpen,
    onToast, playError,
  } = props;

  const totalUnits = Number(
    items.reduce((sum, item) => sum + item.qty + (item.freeQty || 0), 0).toFixed(2)
  );

  const isFullCashSelected =
    items.length > 0 &&
    effectiveCashPaid >= finalPayableAfterWallet - 0.01 &&
    effectiveOnlinePaid === 0 &&
    finalPayableAfterWallet > 0;
  const isFullUpiSelected =
    items.length > 0 &&
    effectiveOnlinePaid >= finalPayableAfterWallet - 0.01 &&
    effectiveCashPaid === 0 &&
    finalPayableAfterWallet > 0;
  const isKhataSelected =
    items.length > 0 &&
    effectiveCashPaid === 0 &&
    effectiveOnlinePaid === 0 &&
    finalPayableAfterWallet > 0;

  return (
    <div
      className={`flex flex-col h-[calc(100dvh-4.6rem)] overflow-hidden gap-2 text-[#15294D] ${
        isReturnMode ? 'bg-red-50/70 p-2 rounded-xl border border-red-300' : ''
      }`}
    >
      {/* Main 2-Column Split: Left Workspace + Right Payment Sidebar */}
      <div className="flex-1 min-h-0 flex gap-2.5 overflow-hidden">
        {/* LEFT WORKSPACE */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0 gap-2 overflow-hidden">
          {/* Row 1: Cart Tabs & Live Status */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {billingSettings?.enableMultipleBillingCarts !== false &&
                carts
                  .filter((c) => !c.isReturn)
                  .map((cart) => {
                    const isActive = cart.id === activeCartId;
                    const count = isActive ? items.length : cart.items.length;
                    const displayCustomer = isActive ? customerName : cart.customerName;
                    return (
                      <div
                        key={cart.id}
                        onClick={() => switchCart(cart.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors shrink-0 select-none ${
                          isActive
                            ? 'bg-[#2161E8] text-white border-[#2161E8]'
                            : 'bg-white text-[#10213F] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span className="truncate max-w-[130px]">
                          {displayCustomer ? `${cart.label} (${displayCustomer})` : cart.label}
                        </span>
                        {count > 0 && (
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                              isActive ? 'bg-white/20 text-white' : 'bg-[#EFF6FF] text-[#2161E8]'
                            }`}
                          >
                            {count}
                          </span>
                        )}
                        {carts.filter((c) => !c.isReturn).length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              closeCart(cart.id);
                            }}
                            className={`rounded p-0.5 cursor-pointer ${
                              isActive ? 'hover:bg-white/20 text-white/90' : 'hover:bg-slate-100 text-[#64748B]'
                            }`}
                            title="Close cart"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}

              {billingSettings?.enableMultipleBillingCarts !== false && (
                <button
                  type="button"
                  onClick={() => addNewCart()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#10213F] cursor-pointer shrink-0"
                  title="Open another billing cart"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenSyncModal}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer hover:bg-white/80 transition-colors"
                title="Click to inspect multi-device sync"
              >
                {realtimeStatus === 'connected' ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-[#159B55]" />
                    <span className="text-[#159B55] tabular-nums">
                      Live {latencyMs !== null ? `${latencyMs} ms` : ''} · {connectedDevices}
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-[#64748B]" />
                    <span className="text-[#64748B]">Offline</span>
                  </>
                )}
              </button>

              {currentUser && (
                <span className="px-2.5 py-1 bg-white border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#10213F]">
                  {currentUser.fullName || currentUser.username || 'Cashier'}
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  const existingReturn = carts.find((c) => c.isReturn);
                  if (existingReturn && existingReturn.id === activeCartId) {
                    const firstSale = carts.find((c) => !c.isReturn);
                    if (firstSale) switchCart(firstSale.id);
                  } else if (existingReturn) {
                    switchCart(existingReturn.id);
                  } else {
                    addNewCart({ isReturn: true });
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  isReturnMode
                    ? 'bg-[#DC2626] text-white border-[#DC2626]'
                    : 'bg-white text-[#DC2626] border-[#FCA5A5] hover:bg-red-50'
                }`}
                title="Toggle Return Cart"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isReturnMode ? 'Exit return' : 'Return cart'}</span>
              </button>
            </div>
          </div>

          {/* Row 2: Customer, Mobile, GSTIN, Remark & GST/Simple Toggle */}
          <div key={`customer-${activeCartId}`} className="bg-white border border-[#E2E8F0] rounded-xl p-2 shrink-0 space-y-1.5">
            <div className="flex items-center gap-1.5">
              {/* Customer Name + Add Button */}
              <div className="relative flex-[1.2] min-w-0 flex items-center gap-1" ref={customerContainerRef}>
                <div className="flex-1 h-8 flex items-center gap-1.5 bg-white border border-[#CBD5E1] focus-within:border-[#2161E8] rounded-lg px-2.5">
                  <User className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <input
                    type="text"
                    placeholder="Customer name"
                    value={customerName}
                    onFocus={() => setIsCustomerDropdownOpen(true)}
                    onChange={(e) => {
                      setCustomerInfo(e.target.value, customerMobile, customerGstin, customerAddress);
                      setIsCustomerDropdownOpen(true);
                    }}
                    onKeyDown={handleCustomerKeyDown}
                    className="w-full min-w-0 bg-transparent text-xs text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddCustomerModalOpen(true)}
                  title="Add New Contact / Client"
                  className="w-8 h-8 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#10213F] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>

                {isCustomerDropdownOpen && filteredCustomers.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#E2E8F0] rounded-xl shadow-xl z-50 max-h-56 overflow-y-auto divide-y divide-gray-100">
                    {filteredCustomers.slice(0, 8).map((cust, idx) => (
                      <div
                        key={cust.id}
                        onClick={() => handleSelectCustomer(cust)}
                        className={`p-2 hover:bg-[#F8FAFC] cursor-pointer flex items-center justify-between text-xs ${
                          idx === selectedCustomerIndex ? 'bg-[#EFF6FF]' : ''
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-medium text-[#10213F] truncate">{cust.name}</div>
                          {cust.mobile && <div className="text-[11px] text-[#64748B]">{cust.mobile}</div>}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {cust.creditBalance > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200 tabular-nums">
                              Due: ₹{cust.creditBalance.toFixed(0)}
                            </span>
                          )}
                          {(cust.walletBalance || 0) > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-[#15803D] border border-emerald-200 tabular-nums">
                              Wal: ₹{(cust.walletBalance || 0).toFixed(0)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Mobile */}
              <div className="relative flex-1 min-w-0" ref={mobileContainerRef}>
                <div className="h-8 flex items-center gap-1.5 bg-white border border-[#CBD5E1] focus-within:border-[#2161E8] rounded-lg px-2.5">
                  <Phone className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <input
                    type="text"
                    placeholder="Mobile (10 digits)"
                    value={customerMobile}
                    onFocus={() => setIsMobileDropdownOpen(true)}
                    onChange={(e) => {
                      setCustomerInfo(customerName, e.target.value, customerGstin, customerAddress);
                      setIsMobileDropdownOpen(true);
                      setSelectedMobileIndex(0);
                    }}
                    onKeyDown={handleMobileKeyDown}
                    className="w-full min-w-0 bg-transparent text-xs font-mono text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                  />
                </div>
                {isMobileDropdownOpen && filteredCustomersByMobile.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#E2E8F0] rounded-xl shadow-xl z-50 max-h-56 overflow-y-auto divide-y divide-gray-100">
                    {filteredCustomersByMobile.slice(0, 8).map((cust, idx) => (
                      <div
                        key={cust.id}
                        onClick={() => handleSelectCustomer(cust)}
                        className={`p-2 hover:bg-[#F8FAFC] cursor-pointer flex items-center justify-between text-xs ${
                          idx === selectedMobileIndex ? 'bg-[#EFF6FF]' : ''
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-mono font-medium text-[#2161E8]">{cust.mobile}</div>
                          <div className="text-[11px] text-[#64748B] truncate">{cust.name}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* GSTIN */}
              <div className="flex-1 min-w-0 h-8 flex items-center gap-1.5 bg-white border border-[#CBD5E1] focus-within:border-[#2161E8] rounded-lg px-2.5">
                <FileText className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                <input
                  type="text"
                  placeholder="GSTIN (optional)"
                  value={customerGstin}
                  onChange={(e) => setCustomerInfo(customerName, customerMobile, e.target.value.toUpperCase(), customerAddress)}
                  className="w-full min-w-0 bg-transparent text-xs text-[#10213F] placeholder-[#94A3B8] focus:outline-none uppercase"
                />
              </div>

              {/* Bill Remark */}
              <div className="flex-[1.1] min-w-0 h-8 flex items-center gap-1.5 bg-white border border-[#CBD5E1] focus-within:border-[#2161E8] rounded-lg px-2.5">
                <button
                  type="button"
                  onClick={() => setIsNewBillModalOpen(true)}
                  title="Quick remark suggestions"
                  className="text-[#64748B] hover:text-[#2161E8] cursor-pointer shrink-0"
                >
                  <StickyNote className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={remarkInputRef}
                  type="text"
                  placeholder="Bill remark"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full min-w-0 bg-transparent text-xs text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                />
                {notes && (
                  <button
                    type="button"
                    onClick={() => setNotes('')}
                    className="text-[#64748B] hover:text-[#DC2626] text-xs px-0.5 cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>

              {/* Bill Type Pill */}
              <div className="inline-flex bg-[#F8FAFC] border border-[#E2E8F0] p-0.5 rounded-lg text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setInvoiceType('gst')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    invoiceType === 'gst' ? 'bg-[#2161E8] text-white' : 'text-[#475569] hover:text-[#10213F]'
                  }`}
                >
                  GST
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceType('simple')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    invoiceType === 'simple' ? 'bg-[#2161E8] text-white' : 'text-[#475569] hover:text-[#10213F]'
                  }`}
                >
                  Simple
                </button>
                {billingSettings?.showAdvancedModes && (
                  <>
                    {billingSettings?.enableBillOfSupply && (
                      <button
                        type="button"
                        onClick={() => setInvoiceType('bill_of_supply')}
                        className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                          invoiceType === 'bill_of_supply' ? 'bg-[#2161E8] text-white' : 'text-[#475569]'
                        }`}
                      >
                        B.O.S
                      </button>
                    )}
                    {billingSettings?.enableDeliveryChallan && (
                      <button
                        type="button"
                        onClick={() => setInvoiceType('delivery_challan')}
                        className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                          invoiceType === 'delivery_challan' ? 'bg-[#2161E8] text-white' : 'text-[#475569]'
                        }`}
                      >
                        Challan
                      </button>
                    )}
                    {billingSettings?.enableEstimate && (
                      <button
                        type="button"
                        onClick={() => setInvoiceType('quotation')}
                        className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                          invoiceType === 'quotation' ? 'bg-[#D97706] text-white' : 'text-[#475569]'
                        }`}
                      >
                        Estimate
                      </button>
                    )}
                  </>
                )}
              </div>

              {isGstEnabled && billingSettings?.enableIgst !== false && (
                <label className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isInterstate}
                    onChange={(e) => setIsInterstate(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-[#2161E8]"
                  />
                  <span>IGST</span>
                </label>
              )}
            </div>

            {/* Optional Customer Khata / Challan / Promo Strip */}
            {(selectedKhataCustomer || invoiceType === 'delivery_challan' || promoBanners.length > 0 || promoNudges.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F1F5F9] text-[11px]">
                <div className="flex items-center gap-2 flex-wrap">
                  {selectedKhataCustomer && (
                    <>
                      <span className="font-medium text-[#10213F]">{selectedKhataCustomer.name}</span>
                      {availableDueBalance > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200 tabular-nums">
                          Due: ₹{availableDueBalance.toFixed(2)}
                        </span>
                      )}
                      {availableWalletBalance > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[#15803D] border border-emerald-200 tabular-nums">
                          Wallet: ₹{availableWalletBalance.toFixed(2)}
                        </span>
                      )}
                      {availableDueBalance > 0 && availableWalletBalance > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const settled = await settleDueWithWallet(selectedKhataCustomer.id);
                            if (settled > 0) {
                              onToast('success', 'Due Settled with Wallet', `Adjusted ₹${settled.toFixed(2)}`);
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-[#10213F] text-white text-[10px] font-medium cursor-pointer"
                        >
                          Adjust Due
                        </button>
                      )}
                    </>
                  )}
                  {invoiceType === 'delivery_challan' && (
                    <select
                      value={challanPurpose}
                      onChange={(e) => setChallanPurpose(e.target.value as 'job_work' | 'godown_transfer' | 'approval' | 'others')}
                      className="px-2 py-0.5 border border-[#CBD5E1] rounded bg-white text-[11px]"
                    >
                      <option value="job_work">Job Work</option>
                      <option value="godown_transfer">Godown Transfer</option>
                      <option value="approval">On Approval</option>
                      <option value="others">Others</option>
                    </select>
                  )}
                </div>
                {(promoBanners.length > 0 || promoNudges.length > 0) && (
                  <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                    <Zap className="w-3 h-3" />
                    <span>{promoBanners[0] || promoNudges[0]}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Row 3: Fast Barcode / Product Search Bar */}
          <div
            className="bg-white border-2 border-[#2161E8] rounded-xl p-1.5 flex items-center gap-1.5 shrink-0 relative"
            ref={productSearchContainerRef}
          >
            <div className="relative flex-1 min-w-0 flex items-center">
              <Search className="w-4 h-4 text-[#64748B] ml-2 shrink-0" />
              <input
                ref={barcodeInputRef}
                type="text"
                value={fastSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setFastSearch(val);
                  setShowSuggestions(val.trim().length > 0);
                  setSuggestionIndex(0);
                  if (selectedProduct && val !== selectedProduct.name) {
                    setSelectedProduct(null);
                  }
                }}
                onFocus={() => {
                  if (fastSearch.trim().length > 0) setShowSuggestions(true);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Scan barcode or type name / SKU [Enter / F4]"
                className="w-full h-8 px-2 bg-transparent text-xs sm:text-[13px] text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
              />
            </div>

            {selectedProduct && getPackMultiplier(selectedProduct.packInfo) > 1 && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleApplyBoxMultiplier(1)}
                  className="px-2 py-1 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#2161E8] rounded text-[11px] font-medium cursor-pointer"
                >
                  1 Box ({getPackMultiplier(selectedProduct.packInfo)})
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="h-8 px-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center gap-1">
                <span className="text-[11px] text-[#64748B]">Qty</span>
                <input
                  ref={qtyInputRef}
                  type="number"
                  min={0.01}
                  step="any"
                  value={fastQty || ''}
                  onFocus={selectAllOnTap.onFocus}
                  onMouseUp={selectAllOnTap.onMouseUp}
                  onChange={(e) => setFastQty(parseFloat(e.target.value) || 0)}
                  onKeyDown={handleQtyKeyDown}
                  className="w-10 bg-transparent text-xs font-mono font-medium text-[#10213F] text-center focus:outline-none"
                />
              </div>

              <div className="h-8 px-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center gap-1">
                <span className="text-[11px] text-[#64748B]">Free</span>
                <input
                  ref={freeInputRef}
                  type="number"
                  min={0}
                  step="any"
                  value={fastFreeQty || 0}
                  onFocus={selectAllOnTap.onFocus}
                  onMouseUp={selectAllOnTap.onMouseUp}
                  onChange={(e) => setFastFreeQty(parseFloat(e.target.value) || 0)}
                  className="w-8 bg-transparent text-xs font-mono font-medium text-[#10213F] text-center focus:outline-none"
                />
              </div>

              <div className="h-8 px-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center gap-1">
                <span className="text-[11px] text-[#64748B]">Rate ₹</span>
                <input
                  ref={rateInputRef}
                  type="number"
                  min={0}
                  step="any"
                  value={fastRate || ''}
                  disabled={!canEditPrice}
                  onFocus={selectAllOnTap.onFocus}
                  onMouseUp={selectAllOnTap.onMouseUp}
                  onChange={(e) => setFastRate(parseFloat(e.target.value) || 0)}
                  onKeyDown={handleRateKeyDown}
                  className="w-12 bg-transparent text-xs font-mono font-medium text-[#10213F] text-center focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleAddFastItem}
                className="h-8 px-3.5 bg-[#2161E8] hover:bg-[#174FC5] text-white rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {/* Product Search Dropdown */}
            {showSuggestions && fastSearch.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#E2E8F0] rounded-xl shadow-xl z-50 max-h-64 overflow-y-auto divide-y divide-gray-100">
                {matchingProducts.length === 0 ? (
                  <div className="p-3 text-center text-xs text-[#64748B] flex items-center justify-center gap-3">
                    <span>No match for "{fastSearch.trim()}"</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSuggestions(false);
                        setQuickAddQuery(fastSearch.trim());
                      }}
                      className="px-2.5 py-1 bg-[#2161E8] text-white rounded-md text-xs font-medium cursor-pointer"
                    >
                      + Quick Add Product
                    </button>
                  </div>
                ) : (
                  matchingProducts.slice(0, 12).map((prod, idx) => (
                    <div
                      key={prod.id}
                      onClick={() => handleSelectProduct(prod)}
                      className={`px-3 py-2 cursor-pointer flex items-center justify-between text-xs ${
                        idx === suggestionIndex ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="min-w-0 pr-3">
                        <div className="font-medium text-[#10213F] truncate">{prod.name}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {prod.barcode || prod.sku} · {prod.category}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                        <span className="text-[11px] text-[#64748B]">Stock: {prod.stockQty}</span>
                        <span className="font-semibold text-[#15803D]">₹{prod.saleRate.toFixed(2)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Row 4: Main Item Table (ONLY scrollable region) */}
          <div className="flex-1 min-h-0 bg-white border border-[#E2E8F0] rounded-xl flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#10213F] text-white sticky top-0 z-10">
                  <tr>
                    <th className="py-2 px-3 w-10 font-medium">#</th>
                    <th className="py-2 px-3 font-medium">Product</th>
                    <th className="py-2 px-2 w-20 text-center font-medium">Qty</th>
                    <th className="py-2 px-2 w-16 text-center font-medium">Free</th>
                    <th className="py-2 px-2 w-24 text-right font-medium">Rate ₹</th>
                    <th className="py-2 px-2 w-20 text-right font-medium">MRP</th>
                    <th className="py-2 px-2 w-24 text-center font-medium">Disc</th>
                    <th className="py-2 px-3 w-24 text-right font-medium">Amount ₹</th>
                    <th className="py-2 px-2 w-12 text-center font-medium">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-16 text-center text-xs text-[#64748B]">
                        No items. Scan a barcode to begin.
                      </td>
                    </tr>
                  ) : (
                    items.map((item, idx) => {
                      const prod = products.find((p) => p.id === item.productId);
                      const isPct = item.addlDiscountMode !== 'flat';
                      return (
                        <tr key={item.id} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="py-1.5 px-3 text-[#64748B] tabular-nums">{idx + 1}</td>
                          <td className="py-1.5 px-3 min-w-0">
                            <div className="font-medium text-[#10213F] truncate max-w-[260px] xl:max-w-[340px]">
                              {item.productName}
                            </div>
                            <div className="text-[10px] text-[#64748B] flex items-center gap-2">
                              {isGstEnabled && <span>GST {item.gstRate}%</span>}
                              {item.serialNumber && <span className="font-mono">SN: {item.serialNumber}</span>}
                              {prod && prod.saleRate !== item.unitRate && canEditPrice && (
                                <button
                                  type="button"
                                  onClick={() => void handleSyncProductSp(item.id, item.productId, item.productName, item.unitRate)}
                                  className="text-[#2161E8] hover:underline cursor-pointer"
                                  title="Update master Selling Price"
                                >
                                  Save SP
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <div className="inline-flex items-center gap-1">
                              <NumericCellInput
                                value={item.qty}
                                min={0.01}
                                fallbackValue={1}
                                onCommit={(nextQty) => {
                                  const ok = updateItemQty(item.id, nextQty);
                                  if (!ok) {
                                    playError();
                                    onToast('error', 'Stock Limit Reached', `Only ${item.availableStock} ${item.unit} available.`);
                                  }
                                }}
                                className="w-14 h-7 px-1.5 bg-white border border-[#CBD5E1] rounded text-center text-xs font-mono text-[#10213F] focus:border-[#2161E8] focus:outline-none"
                              />
                              <select
                                value={item.unit}
                                onChange={(e) => updateItemUnit(item.id, e.target.value as UnitType)}
                                className="h-7 px-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[10px] text-[#475569] cursor-pointer"
                              >
                                {(['Pcs', 'Pkt', 'Box', 'Dozen', 'Set', 'Kg', 'Gm'] as UnitType[]).map((u) => (
                                  <option key={u} value={u}>{u}</option>
                                ))}
                              </select>
                            </div>
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <NumericCellInput
                              value={item.freeQty}
                              min={0}
                              fallbackValue={0}
                              onCommit={(nextFree) => {
                                const ok = updateItemFreeQty(item.id, nextFree);
                                if (!ok) {
                                  playError();
                                  onToast('error', 'Stock Limit Reached', `Only ${item.availableStock} ${item.unit} available.`);
                                }
                              }}
                              className="w-12 h-7 px-1 bg-white border border-[#CBD5E1] rounded text-center text-xs font-mono text-[#2161E8] focus:border-[#2161E8] focus:outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <NumericCellInput
                              value={item.unitRate}
                              min={0}
                              step="0.01"
                              allowDecimal
                              fallbackValue={0}
                              disabled={!canEditPrice}
                              onCommit={(nextRate) => updateItemRate(item.id, nextRate)}
                              onBlurCommit={(val) => void handleSyncProductSp(item.id, item.productId, item.productName, val)}
                              className="w-18 h-7 px-1.5 bg-white border border-[#CBD5E1] rounded text-right text-xs font-mono text-[#10213F] focus:border-[#2161E8] focus:outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[#64748B]">
                            ₹{item.mrp.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <div className="inline-flex items-center gap-0.5">
                              <NumericCellInput
                                value={isPct ? item.addlDiscountPct : item.addlDiscountAmount}
                                min={0}
                                fallbackValue={0}
                                disabled={!canGiveDiscount}
                                onCommit={(val) =>
                                  isPct ? updateItemAddlDiscount(item.id, val) : updateItemAddlDiscountFlat(item.id, val)
                                }
                                className="w-12 h-7 px-1 bg-white border border-[#CBD5E1] rounded text-center text-xs font-mono text-[#10213F] focus:border-[#2161E8] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={!canGiveDiscount}
                                onClick={() => setItemAddlDiscountMode(item.id, isPct ? 'flat' : 'pct')}
                                className="h-7 px-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[10px] text-[#475569] cursor-pointer"
                              >
                                {isPct ? '%' : '₹'}
                              </button>
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-semibold tabular-nums text-[#10213F]">
                            ₹{item.totalAmount.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              className="p-1 text-[#94A3B8] hover:text-[#DC2626] rounded cursor-pointer"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer Strip */}
            <div className="px-3 py-2 bg-white border-t border-[#E2E8F0] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsProductPickerOpen(true)}
                  className="px-2.5 py-1 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#10213F] cursor-pointer"
                >
                  Product search (F4)
                </button>
                <button
                  type="button"
                  onClick={() => setIsQuickAddModalOpen(true)}
                  className="px-2.5 py-1 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#10213F] cursor-pointer"
                >
                  Quick add
                </button>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={clearBill}
                    className="px-2.5 py-1 bg-white hover:bg-red-50 border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#DC2626] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs">
                {items.length > 0 && (
                  <span className="text-emerald-700 font-medium tabular-nums">
                    Margin: +₹{cartGrossProfit.toFixed(0)} ({cartMarginPct.toFixed(1)}%)
                  </span>
                )}
                <span className="font-semibold text-[#10213F] tabular-nums">
                  Items / Qty: {items.length} / {totalUnits}
                </span>
              </div>
            </div>
          </div>

          {/* Row 5: Bottom Summary Strip */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-3 py-2 flex items-center justify-between gap-3 shrink-0 text-xs">
            <div className="flex items-center gap-4">
              <div>
                <div className="text-[11px] text-[#64748B]">Subtotal</div>
                <div className="text-[11px] text-[#64748B]">GST</div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="font-semibold text-[#10213F]">₹{totals.subtotal.toFixed(2)}</div>
                <button
                  type="button"
                  onClick={() => setInvoiceType((isGstEnabled ? 'simple' : 'gst') as InvoiceType)}
                  className={`text-[11px] font-medium cursor-pointer ${
                    isGstEnabled ? 'text-[#15803D]' : 'text-[#64748B]'
                  }`}
                  title="Click to toggle GST"
                >
                  {isGstEnabled
                    ? `₹${(totals.cgstTotal + totals.sgstTotal + totals.igstTotal).toFixed(2)}`
                    : 'Off'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[#64748B]">Round off</span>
              <span className="font-mono font-semibold tabular-nums text-[#10213F]">
                {totals.roundOff >= 0 ? `+₹${totals.roundOff.toFixed(2)}` : `-₹${Math.abs(totals.roundOff).toFixed(2)}`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-[#64748B]" />
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={freightAmount || ''}
                  onFocus={selectAllOnTap.onFocus}
                  onMouseUp={selectAllOnTap.onMouseUp}
                  onChange={(e) => setFreightAmount(parseFloat(e.target.value) || 0)}
                  placeholder="Freight ₹"
                  className="w-20 bg-transparent text-xs font-mono text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                />
              </div>

              <div className="h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  disabled={!canGiveDiscount}
                  value={billDiscountPct || ''}
                  onFocus={selectAllOnTap.onFocus}
                  onMouseUp={selectAllOnTap.onMouseUp}
                  onChange={(e) => handleBillDiscountPctChange(parseFloat(e.target.value) || 0)}
                  placeholder="Discount %"
                  className="w-20 bg-transparent text-xs font-mono text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                />
              </div>

              <div className="h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  step="any"
                  disabled={!canGiveDiscount}
                  value={billDiscountAmount || ''}
                  onFocus={selectAllOnTap.onFocus}
                  onMouseUp={selectAllOnTap.onMouseUp}
                  onChange={(e) => handleBillDiscountAmountChange(parseFloat(e.target.value) || 0)}
                  placeholder="Discount ₹"
                  className="w-20 bg-transparent text-xs font-mono text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                />
              </div>

              {promotions.length > 0 && (
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="Promo"
                  className="w-20 h-8 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono uppercase text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                />
              )}
            </div>
          </div>
        </div>

        {/* RIGHT PAYMENT SIDEBAR */}
        <div key={`sidebar-${activeCartId}`} className="w-[310px] xl:w-[330px] shrink-0 bg-white border border-[#E2E8F0] rounded-xl p-2.5 flex flex-col justify-between gap-2 overflow-hidden">
          <div className="space-y-2.5">
            {/* Dark Navy NET PAYABLE Card */}
            <div
              className={`rounded-xl px-4 py-3 text-right ${
                isReturnMode ? 'bg-[#991B1B]' : 'bg-[#10213F]'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-300">
                {isReturnMode ? 'Total return refund' : walletAppliedAmount > 0 ? 'Net payable (after wallet)' : 'Net payable'}
              </div>
              <div className="text-3xl xl:text-[34px] font-bold text-[#E5AD45] tabular-nums leading-tight mt-0.5">
                {formatCurrency(isReturnMode ? totals.netPayable : finalPayableAfterWallet)}
              </div>
            </div>

            {/* Wallet Auto-Apply Toggle */}
            {!isReturnMode && availableWalletBalance > 0 && (
              <label className="flex items-center justify-between px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs cursor-pointer">
                <span className="font-medium text-[#15803D]">
                  Use Wallet (₹{availableWalletBalance.toFixed(2)})
                </span>
                <input
                  type="checkbox"
                  checked={autoApplyWallet}
                  onChange={(e) => setAutoApplyWallet(e.target.checked)}
                  className="w-3.5 h-3.5 text-[#15803D] rounded"
                />
              </label>
            )}

            {/* Royalty / Loyalty Points Toggle */}
            {!isReturnMode && selectedKhataCustomer && (availableLoyaltyPoints > 0 || pointsEarnedOnBill > 0) && (
              <div className="px-2.5 py-1.5 bg-[#FEFCE8] border border-[#FDE047] rounded-lg text-xs space-y-0.5">
                {availableLoyaltyPoints > 0 && (
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="font-medium text-[#854D0E]">
                      Redeem Points ({availableLoyaltyPoints} pts)
                    </span>
                    <input
                      type="checkbox"
                      checked={redeemLoyaltyPoints}
                      onChange={(e) => setRedeemLoyaltyPoints(e.target.checked)}
                      className="w-3.5 h-3.5 text-[#CA8A04] rounded"
                    />
                  </label>
                )}
                {loyaltyDiscountAmount > 0 && (
                  <div className="flex items-center justify-between font-mono font-semibold text-[#15803D] text-[11px]">
                    <span>Points Discount ({loyaltyPointsToRedeem} pts)</span>
                    <span>-₹{loyaltyDiscountAmount.toFixed(2)}</span>
                  </div>
                )}
                {pointsEarnedOnBill > 0 && (
                  <div className="flex items-center justify-between text-[11px] text-[#854D0E]">
                    <span>Points Earned</span>
                    <span className="font-mono font-semibold">+{pointsEarnedOnBill} pts</span>
                  </div>
                )}
              </div>
            )}

            {isReturnMode ? (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl space-y-2">
                <div className="text-xs font-medium text-[#991B1B]">Return Settlement Mode</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setReturnRefundMode('cash')}
                    className={`py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                      returnRefundMode === 'cash'
                        ? 'bg-[#DC2626] text-white border-[#DC2626]'
                        : 'bg-white text-[#991B1B] border-red-200'
                    }`}
                  >
                    Cash Refund
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnRefundMode('wallet')}
                    className={`py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                      returnRefundMode === 'wallet'
                        ? 'bg-[#2161E8] text-white border-[#2161E8]'
                        : 'bg-white text-[#2161E8] border-blue-200'
                    }`}
                  >
                    Khata Wallet
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Full Cash / Full UPI / Khata 3-Way Selector (preserves red highlight) */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCashTenderedInput(finalPayableAfterWallet.toFixed(2));
                      setOnlineTenderedInput('');
                    }}
                    className={`py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      isFullCashSelected
                        ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                        : 'bg-white text-[#10213F] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    Full cash
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOnlineTenderedInput(finalPayableAfterWallet.toFixed(2));
                      setCashTenderedInput('');
                    }}
                    className={`py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      isFullUpiSelected
                        ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                        : 'bg-white text-[#10213F] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    Full UPI
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCashTenderedInput('');
                      setOnlineTenderedInput('');
                    }}
                    className={`py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      isKhataSelected
                        ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                        : 'bg-white text-[#10213F] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    Khata
                  </button>
                </div>

                {/* Cash & UPI Inputs */}
                <div className="space-y-2">
                  <input
                    ref={cashInputRef}
                    type="number"
                    min={0}
                    step="any"
                    value={cashTenderedInput}
                    onFocus={selectAllOnTap.onFocus}
                    onMouseUp={selectAllOnTap.onMouseUp}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                    placeholder="Cash ₹ (Ctrl+Z)"
                    className="w-full h-9 px-3 bg-white border border-[#CBD5E1] focus:border-[#2161E8] rounded-lg text-xs font-mono text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={onlineTenderedInput}
                    onFocus={selectAllOnTap.onFocus}
                    onMouseUp={selectAllOnTap.onMouseUp}
                    onChange={(e) => setOnlineTenderedInput(e.target.value)}
                    placeholder="Online / UPI ₹"
                    className="w-full h-9 px-3 bg-white border border-[#CBD5E1] focus:border-[#2161E8] rounded-lg text-xs font-mono text-[#10213F] placeholder-[#94A3B8] focus:outline-none"
                  />
                </div>

                {/* Change & Credit Rows */}
                <div className="space-y-1 text-xs pt-0.5">
                  <div className="flex items-center justify-between text-[#475569]">
                    <span>Change</span>
                    <span className="font-mono font-semibold tabular-nums text-[#10213F]">
                      ₹{changeReturnAmount.toFixed(2)}
                    </span>
                  </div>
                  {changeReturnAmount > 0 && selectedKhataCustomer && (
                    <label className="flex items-center justify-between text-[11px] text-[#15803D] cursor-pointer">
                      <span>Keep change in Khata Wallet</span>
                      <input
                        type="checkbox"
                        checked={keepChangeInWallet}
                        onChange={(e) => setKeepChangeInWallet(e.target.checked)}
                        className="w-3.5 h-3.5 rounded"
                      />
                    </label>
                  )}
                  <div className={`flex items-center justify-between ${creditDueAmount > 0 ? 'text-[#DC2626] font-medium' : 'text-[#475569]'}`}>
                    <span>Credit (Khata)</span>
                    <span className="font-mono font-semibold tabular-nums">
                      ₹{creditDueAmount.toFixed(2)}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Bottom Action Buttons */}
          <div className="space-y-2 pt-2 border-t border-[#F1F5F9]">
            {isReturnMode ? (
              <button
                type="button"
                onClick={handleOnlySaveBill}
                disabled={items.length === 0 || isSubmitting}
                className="w-full py-3 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Complete Return & Restore Stock [F7]</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleConfirmSaveBill(totals.netPayable, true)}
                  disabled={items.length === 0 || isSubmitting}
                  className="w-full py-3 bg-[#2161E8] hover:bg-[#174FC5] disabled:opacity-50 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  title="Save bill and print receipt [F9]"
                >
                  <Printer className="w-4 h-4" />
                  <span>Save & Print {paperFormatLabel} [F9]</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleOnlySaveBill}
                    disabled={items.length === 0 || isSubmitting}
                    className="py-2.5 bg-[#159B55] hover:bg-[#128347] disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    title="Save bill without printing [F7]"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Only Save [F7]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsHoldDraftsOpen(true)}
                    className="py-2.5 bg-white hover:bg-[#F8FAFC] text-[#10213F] border border-[#CBD5E1] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    title="Hold bill as draft [F10]"
                  >
                    <span>Hold [F10]</span>
                  </button>
                </div>

                {billingSettings?.showQuickSettleButton === true && (
                  <button
                    type="button"
                    onClick={() => setIsQuickPayOpen(true)}
                    disabled={items.length === 0 || isSubmitting}
                    className="w-full py-2 bg-[#10213F] hover:bg-[#192F56] disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    <span>Quick Settle [F8]</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
