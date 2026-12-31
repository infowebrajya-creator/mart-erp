import React from 'react';
import {
  Search, Plus, Trash2, ShoppingBag, ShoppingCart, User, Phone, FileText, StickyNote,
  Save, AlertTriangle, Wifi, WifiOff, CheckCircle2, Printer, QrCode, X, RotateCcw,
  ScanBarcode, Zap, Info, Truck, IndianRupee
} from 'lucide-react';
import { KeyboardBadge } from '../common/KeyboardBadge';
import { NumericCellInput } from '../common/NumericCellInput';
import { formatCurrency } from '../../utils/formatters';
import type { BillingLayoutProps } from './billingLayoutTypes';

export const ClassicBillingLayout: React.FC<BillingLayoutProps> = (props) => {
  const {
    isDenseLaptop, isReturnMode, carts, activeCartId, items, products, promotions,
    customerName, customerMobile, customerGstin, customerAddress, notes, challanPurpose,
    invoiceType, isInterstate, isGstEnabled, billingSettings, realtimeStatus, latencyMs,
    connectedDevices, currentUser, fastSearch, fastQty, fastFreeQty, fastRate,
    suggestionIndex, showSuggestions, matchingProducts, selectedProduct,
    isCustomerDropdownOpen, filteredCustomers, selectedCustomerIndex,
    isMobileDropdownOpen, filteredCustomersByMobile, selectedMobileIndex,
    selectedKhataCustomer, canEditPrice, canGiveDiscount, totals, totalCustomerSavings,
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
    setCashTenderedInput, setOnlineTenderedInput, setPaymentMode, selectAllOnTap,
    handleOnlySaveBill, handleConfirmSaveBill, setIsHoldDraftsOpen, setIsQuickPayOpen,
    onToast, playBeep, playError,
  } = props;

  return (
    <div className={`pos-classic-theme flex flex-col ${isDenseLaptop ? 'h-[calc(100vh-5.4rem)] gap-2' : 'h-[calc(100vh-6rem)] gap-2.5'} text-[#171B1F] transition-colors ${
      isReturnMode ? 'bg-red-50/80 p-2 rounded-[10px] border-2 border-red-300' : ''
    }`}>
      {/* Multiple Billing Carts Tab Bar */}
      {billingSettings?.enableMultipleBillingCarts !== false && (
      <div className="flex items-center gap-2 overflow-x-auto shrink-0 pb-0.5">
        {carts.filter((c) => !c.isReturn).map((cart) => {
          const isActive = cart.id === activeCartId;
          const count = isActive ? items.length : cart.items.length;
          const displayCustomer = isActive ? customerName : cart.customerName;
          return (
            <div
              key={cart.id}
              onClick={() => switchCart(cart.id)}
              className={`group flex items-center gap-2 px-3.5 py-2 rounded-[6px] border text-[13px] font-medium cursor-pointer transition-colors duration-[80ms] shrink-0 select-none ${
                isActive
                  ? 'bg-[#1F4E8C] text-white border-[#1F4E8C] font-semibold'
                  : 'bg-white text-[#171B1F] border-[#CDD2D6] hover:bg-[#EDEFF0]'
              }`}
            >
              <ShoppingCart className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#15294D]'}`} />
              <span>{displayCustomer ? `${cart.label} (${displayCustomer})` : cart.label}</span>
              {count > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#DC2626] text-white text-[11px] tabular-nums font-extrabold flex items-center justify-center shadow-2xs">
                  {count}
                </span>
              )}
              {carts.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeCart(cart.id);
                  }}
                  className={`p-0.5 rounded cursor-pointer transition-colors ${
                    isActive
                      ? 'text-white/85 hover:text-white hover:bg-white/15'
                      : 'text-[#64748B] hover:text-[#E5484D] hover:bg-black/5'
                  }`}
                  title="Close Cart Tab"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => addNewCart()}
          className="px-3.5 py-2 rounded-[6px] bg-white hover:bg-[#ECF0FF] border border-[#CDD2D6] text-[#1F4E8C] text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors duration-[80ms]"
          title="Open another billing cart"
        >
          <Plus className="w-4 h-4 text-[#1F4E8C]" />
          New Cart
        </button>

        {/* Live Sync, Active User & Return Cart pinned to the right side */}
        <div className="ml-auto flex items-center gap-2 shrink-0">
          {realtimeStatus === 'connected' ? (
            <button
              type="button"
              onClick={() => onOpenSyncModal?.()}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium px-3 min-h-[38px] rounded-[6px] bg-[#E7F6EC] text-[#171B1F] border border-[#15803D] hover:opacity-90 transition-colors cursor-pointer tabular-nums"
              title={`Supabase Realtime Live Sync Active • ${connectedDevices} device(s) live • Latency: ${latencyMs || 45}ms • Click for multi-device status`}
            >
              <span className="w-2 h-2 rounded-none bg-[#15803D]" />
              <span>Live</span>
              <span className="text-[13px]">({latencyMs || 45}ms)</span>
              {connectedDevices > 1 && (
                <span className="text-[#15803D] text-[13px] font-semibold">
                  · {connectedDevices}
                </span>
              )}
            </button>
          ) : realtimeStatus === 'connecting' || realtimeStatus === 'reconnecting' ? (
            <button
              type="button"
              onClick={() => onOpenSyncModal?.()}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium px-3 min-h-[38px] rounded-[6px] bg-[#FFEEDA] text-[#171B1F] border border-[#E8A317] hover:opacity-90 transition-colors cursor-pointer"
              title="Connecting to Supabase Realtime WebSocket..."
            >
              <span className="w-2 h-2 rounded-none bg-[#E8A317]" />
              <span>Syncing...</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSyncModal?.()}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium px-3 min-h-[38px] rounded-[6px] bg-[#EDEFF0] text-[#4C555E] border border-[#CDD2D6] hover:bg-white transition-colors cursor-pointer"
              title="Local Database Active (Offline Buffer Ready) • Click for sync status"
            >
              <span className="w-2 h-2 rounded-none bg-[#1F4E8C]" />
              <span>Ready</span>
            </button>
          )}

          <div
            className="flex items-center gap-1.5 px-3 min-h-[38px] rounded-[6px] bg-[#EDEFF0] border border-[#CDD2D6] text-[#171B1F] text-[13px] font-medium max-w-[190px]"
            title={`Logged in as ${currentUser?.name || currentUser?.email || 'Admin'} (${currentUser?.role || 'admin'})`}
          >
            <User className="w-4 h-4 text-[#4C555E] shrink-0" />
            <span className="truncate">{currentUser?.name || currentUser?.email || 'Admin'}</span>
          </div>

          {carts.filter((c) => Boolean(c.isReturn)).map((cart) => {
            const isActive = cart.id === activeCartId;
            const count = isActive ? items.length : cart.items.length;
            const displayCustomer = isActive ? customerName : cart.customerName;
            return (
              <div
                key={cart.id}
                onClick={() => switchCart(cart.id)}
                className={`group flex items-center gap-2 px-3 min-h-[38px] rounded-[6px] border text-[13px] font-medium cursor-pointer transition-colors shrink-0 select-none ${
                  isActive
                    ? 'bg-[#C62828] text-white border-[#C62828]'
                    : 'bg-[#FFEDEA] text-[#C62828] border-[#C62828] hover:opacity-90'
                }`}
              >
                <RotateCcw className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#DC2626]'}`} />
                <span>{displayCustomer ? `${cart.label} (${displayCustomer})` : cart.label}</span>
                {count > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[11px] tabular-nums font-semibold ${
                    isActive
                      ? 'bg-white text-[#B91C1C]'
                      : 'bg-[#DC2626] text-white'
                  }`}>
                    {count}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* Customer Info & Bill Type Row */}
      <div key={`customer-${activeCartId}`} className={`grid grid-cols-12 gap-2 rounded-[10px] p-2.5 shrink-0 items-center transition-colors ${
        isReturnMode ? 'bg-red-50 border-2 border-red-300' : 'bg-white border border-[#DFE6F1]'
      }`}>
        {/* Customer Autocomplete Input + Add Customer Button */}
        <div className="relative col-span-3 flex items-center gap-1.5" ref={customerContainerRef}>
          <div className={`flex-1 h-9 flex items-center gap-2 rounded-[7px] px-2.5 border ${
            isReturnMode
              ? 'bg-white border-red-200 focus-within:border-[#DC2626] focus-within:ring-1 focus-within:ring-[#DC2626]'
              : 'bg-white border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-1 focus-within:ring-[#2161E8]'
          }`}>
            <User className={`w-4 h-4 shrink-0 ${isReturnMode ? 'text-[#DC2626]' : 'text-[#2161E8]'}`} />
            <input
              type="text"
              placeholder="Customer Name..."
              value={customerName}
              onFocus={() => setIsCustomerDropdownOpen(true)}
              onChange={(e) => {
                setCustomerInfo(e.target.value, customerMobile, customerGstin, customerAddress);
                setIsCustomerDropdownOpen(true);
              }}
              onKeyDown={handleCustomerKeyDown}
              className="w-full bg-transparent text-[13px] text-[#15294D] placeholder-[#64748B] focus:outline-none font-medium"
            />
          </div>
          <button
            type="button"
            onClick={() => setIsAddCustomerModalOpen(true)}
            title="Add New Contact / Client"
            className={`w-9 h-9 rounded-[7px] border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              isReturnMode
                ? 'bg-white border-red-200 hover:bg-red-100 text-[#DC2626]'
                : 'bg-white border-[#DFE6F1] hover:bg-[#E8F0FF] text-[#2161E8]'
            }`}
          >
            <Plus className="w-4 h-4" />
          </button>

          {/* Autocomplete Dropdown Menu */}
          {isCustomerDropdownOpen && filteredCustomers.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#D8E1EC] rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto divide-y divide-gray-100 animate-in fade-in duration-100">
              {filteredCustomers.slice(0, 8).map((cust, idx) => (
                <div
                  key={cust.id}
                  onClick={() => handleSelectCustomer(cust)}
                  className={`p-2.5 hover:bg-[#F5F9FF] cursor-pointer flex items-center justify-between transition-colors ${
                    idx === selectedCustomerIndex ? 'bg-[#DBEAFE]/60' : ''
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-xs text-[#172B4D] truncate">{cust.name}</div>
                    <div className="text-[11px] text-[#64748B] flex items-center gap-2 mt-0.5 truncate">
                      {cust.mobile && <span>📱 {cust.mobile}</span>}
                      {cust.address && <span className="truncate max-w-[140px]">📍 {cust.address}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {cust.creditBalance > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200">
                        Due: ₹{cust.creditBalance.toFixed(2)}
                      </span>
                    )}
                    {(cust.walletBalance || 0) > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-[#15803D] border border-emerald-200">
                        Wal: ₹{(cust.walletBalance || 0).toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
              <div
                onClick={() => {
                  setIsCustomerDropdownOpen(false);
                  setIsAddCustomerModalOpen(true);
                }}
                className="p-2 bg-[#F5F9FF] hover:bg-[#DBEAFE] text-[#2563EB] font-bold text-xs text-center cursor-pointer transition-colors"
              >
                + Add "{customerName || 'New Client'}" as New Contact
              </div>
            </div>
          )}
        </div>

        {/* Mobile Number with Contact Search Dropdown */}
        <div className="relative col-span-2" ref={mobileContainerRef}>
          <div className={`h-9 flex items-center gap-2 border rounded-[7px] px-2.5 ${
            isReturnMode
              ? 'bg-white border-red-200 focus-within:border-[#DC2626] focus-within:ring-1 focus-within:ring-[#DC2626]'
              : 'bg-white border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-1 focus-within:ring-[#2161E8]'
          }`}>
            <Phone className={`w-4 h-4 shrink-0 ${isReturnMode ? 'text-[#DC2626]' : 'text-[#2161E8]'}`} />
            <input
              type="text"
              placeholder="Mobile (10 Digits)..."
              value={customerMobile}
              onFocus={() => setIsMobileDropdownOpen(true)}
              onChange={(e) => {
                setCustomerInfo(customerName, e.target.value, customerGstin, customerAddress);
                setIsMobileDropdownOpen(true);
                setSelectedMobileIndex(0);
              }}
              onKeyDown={handleMobileKeyDown}
              className="w-full bg-transparent text-[13px] text-[#15294D] placeholder-[#64748B] focus:outline-none tabular-nums"
            />
          </div>

          {isMobileDropdownOpen && filteredCustomersByMobile.length > 0 && (
            <div className="absolute left-0 w-72 top-full mt-1 bg-white border border-[#D8E1EC] rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto divide-y divide-gray-100 animate-in fade-in duration-100">
              {filteredCustomersByMobile.slice(0, 8).map((cust, idx) => (
                <div
                  key={cust.id}
                  onClick={() => handleSelectCustomer(cust)}
                  className={`p-2.5 hover:bg-[#F5F9FF] cursor-pointer flex items-center justify-between transition-colors ${
                    idx === selectedMobileIndex ? 'bg-[#DBEAFE]/60' : ''
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-xs text-[#172B4D] truncate">{cust.name}</div>
                    <div className="text-[11px] text-[#2161E8] font-mono font-semibold flex items-center gap-2 mt-0.5">
                      <span>📱 {cust.mobile}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {cust.creditBalance > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-[#DC2626] border border-red-200">
                        Due: ₹{cust.creditBalance.toFixed(0)}
                      </span>
                    )}
                    {(cust.walletBalance || 0) > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-[#15803D] border border-emerald-200">
                        Wal: ₹{(cust.walletBalance || 0).toFixed(0)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Customer GSTIN */}
        <div className={`col-span-2 h-9 flex items-center gap-2 border rounded-[7px] px-2.5 ${
          isReturnMode
            ? 'bg-white border-red-200 focus-within:border-[#DC2626] focus-within:ring-1 focus-within:ring-[#DC2626]'
            : 'bg-white border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-1 focus-within:ring-[#2161E8]'
        }`}>
          <FileText className={`w-4 h-4 shrink-0 ${isReturnMode ? 'text-[#DC2626]' : 'text-[#2161E8]'}`} />
          <input
            type="text"
            placeholder="GSTIN (OPTIONAL)..."
            value={customerGstin}
            onChange={(e) => setCustomerInfo(customerName, customerMobile, e.target.value.toUpperCase(), customerAddress)}
            className="w-full bg-transparent text-[13px] text-[#15294D] placeholder-[#64748B] focus:outline-none uppercase"
          />
        </div>

        {/* Bill Remark / Narration */}
        <div className={`col-span-3 h-9 flex items-center gap-2 border rounded-[7px] px-2.5 ${
          isReturnMode
            ? 'bg-white border-red-200 focus-within:border-[#DC2626] focus-within:ring-1 focus-within:ring-[#DC2626]'
            : 'bg-white border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-1 focus-within:ring-[#2161E8]'
        }`}>
          <button
            type="button"
            onClick={() => setIsNewBillModalOpen(true)}
            title="Click for quick remark suggestions (Optional)"
            className={`p-0.5 rounded cursor-pointer ${
              isReturnMode ? 'text-[#DC2626] hover:text-[#B91C1C]' : 'text-[#2161E8] hover:text-[#174FC5]'
            }`}
          >
            <StickyNote className="w-4 h-4 shrink-0" />
          </button>
          <input
            ref={remarkInputRef}
            type="text"
            placeholder="Bill Remark (Optional)..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full bg-transparent text-[13px] text-[#15294D] placeholder-[#64748B] focus:outline-none font-medium"
          />
          {notes && (
            <button
              type="button"
              onClick={() => setNotes('')}
              className="text-[#64748B] hover:text-[#E5484D] text-xs font-bold px-1"
              title="Clear Remark"
            >
              ×
            </button>
          )}
        </div>

        {/* Bill Type Selector: GST / Simple / Estimate (Quotation) */}
        <div className="col-span-2 flex items-center justify-end gap-1.5">
          <div className="inline-flex bg-white border border-[#DFE6F1] p-0.5 rounded-[8px] text-[12px] font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setInvoiceType('gst')}
              className={`px-3 py-1 rounded-[6px] transition-colors cursor-pointer ${
                invoiceType === 'gst' ? 'bg-[#2161E8] text-white' : 'text-[#15294D] hover:bg-[#F3F6FC]'
              }`}
              title="GST Tax Invoice (CGST + SGST or IGST)"
            >
              GST
            </button>
            <button
              type="button"
              onClick={() => setInvoiceType('simple')}
              className={`px-3 py-1 rounded-[6px] transition-colors cursor-pointer ${
                invoiceType === 'simple' ? 'bg-[#2161E8] text-white' : 'text-[#15294D] hover:bg-[#F3F6FC]'
              }`}
              title="Simple Retail Cash Memo"
            >
              Simple
            </button>

            {/* Advanced statutory modes: Only displayed when enabled in Settings */}
            {billingSettings?.showAdvancedModes && (
              <>
                {billingSettings.enableBos && (
                  <button
                    type="button"
                    onClick={() => setInvoiceType('bill_of_supply')}
                    className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                      invoiceType === 'bill_of_supply' ? 'bg-[#0284C7] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                    }`}
                    title="Bill of Supply (Rule 49 - Composition Scheme / Exempt Supplies)"
                  >
                    B.O.S
                  </button>
                )}
                {billingSettings.enableChallan && (
                  <button
                    type="button"
                    onClick={() => setInvoiceType('delivery_challan')}
                    className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                      invoiceType === 'delivery_challan' ? 'bg-[#7C3AED] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                    }`}
                    title="Delivery Challan (Rule 55 - Job Work / Stock Transfer without Sale)"
                  >
                    Challan
                  </button>
                )}
                {billingSettings.enableEstimate && (
                  <button
                    type="button"
                    onClick={() => setInvoiceType('quotation')}
                    className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                      invoiceType === 'quotation' ? 'bg-[#D97706] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'
                    }`}
                    title="Formal Price Quotation / Institutional Estimate"
                  >
                    Estimate
                  </button>
                )}
              </>
            )}

            {/* If currently set to an advanced mode not displayed, show an indicator badge */}
            {!billingSettings?.showAdvancedModes && invoiceType !== 'gst' && invoiceType !== 'simple' && (
              <span className="px-2 py-1 rounded bg-[#E0E7FF] text-[#3730A3] text-[10px] font-bold">
                {invoiceType === 'bill_of_supply' ? 'B.O.S' : invoiceType === 'delivery_challan' ? 'Challan' : 'Estimate'}
              </span>
            )}
          </div>

          {invoiceType === 'delivery_challan' && (
            <select
              value={challanPurpose}
              onChange={(e) => setChallanPurpose(e.target.value as any)}
              className="text-[10px] font-bold bg-purple-50 text-purple-900 border border-purple-300 rounded px-1.5 py-1 focus:outline-none cursor-pointer"
              title="Rule 55 Challan Statutory Purpose"
            >
              <option value="approval">Supply on Approval</option>
              <option value="job_work">Job Work</option>
              <option value="godown_transfer">Godown Transfer</option>
              <option value="others">Other Transportation</option>
            </select>
          )}

          {isGstEnabled && (billingSettings?.enableIgst !== false) && (
            <label className="flex items-center gap-1 text-[11px] text-[#172B4D] font-bold cursor-pointer select-none shrink-0" title="Interstate IGST">
              <input
                type="checkbox"
                checked={isInterstate}
                onChange={(e) => setIsInterstate(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-[#D8E1EC] text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
              />
              <span>IGST</span>
            </label>
          )}
        </div>
      </div>

      {/* Selected Customer Unified Khata Balance Strip (Due / Wallet auto-netted) */}
      {selectedKhataCustomer && (availableDueBalance > 0 || availableWalletBalance > 0) && (() => {
        const netWalletMinusDue = Number((availableWalletBalance - availableDueBalance).toFixed(2));
        const isAdvance = netWalletMinusDue > 0;
        const displayAmt = Math.abs(netWalletMinusDue);
        return (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#F8FAFC] border border-[#D8E1EC] rounded-[9px] text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-bold text-[#0F172A]">
                Khata ({selectedKhataCustomer.name}):
              </span>
              <span className={`font-mono font-black px-2.5 py-0.5 rounded border ${
                isAdvance
                  ? 'bg-emerald-50 text-[#15803D] border-emerald-200'
                  : 'bg-red-50 text-[#DC2626] border-red-200'
              }`}>
                {isAdvance ? `Wallet (Advance): ₹${displayAmt.toFixed(2)}` : `Due (Udhar): ₹${displayAmt.toFixed(2)}`}
              </span>
            </div>
          {availableDueBalance > 0 && availableWalletBalance > 0 && (
            <button
              type="button"
              onClick={async () => {
                const settled = await settleDueWithWallet(selectedKhataCustomer.id);
                if (settled > 0) {
                  onToast('success', 'Due Settled with Wallet', `Adjusted ₹${settled.toFixed(2)} from Wallet against ${selectedKhataCustomer.name}'s Due.`);
                }
              }}
              className="px-2.5 py-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-md text-[11px] font-bold cursor-pointer transition-colors"
            >
              Adjust Wallet → Due (₹{Math.min(availableDueBalance, availableWalletBalance).toFixed(2)})
            </button>
          )}
        </div>
        );
      })()}

      {/* Prominent Barcode / Search Fast Add Form */}
      <form onSubmit={handleAddFastItem} className={`grid grid-cols-12 lg:grid-cols-[minmax(0,56fr)_minmax(0,10fr)_minmax(0,10fr)_minmax(0,12fr)_minmax(0,12fr)] gap-2 border rounded-[10px] p-2.5 items-center shrink-0 transition-colors ${
        isReturnMode ? 'bg-red-100/80 border-2 border-[#EF4444]' : 'bg-white border-[#DFE6F1]'
      }`}>
        <div ref={productSearchContainerRef} className="col-span-6 lg:col-span-1 relative">
          <ScanBarcode className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${isReturnMode ? 'text-[#DC2626]' : 'text-[#2161E8]'}`} />
          <input
            ref={barcodeInputRef}
            type="text"
            placeholder={isReturnMode ? 'Scan Barcode or Type Return Product Name / SKU [Enter / F4]...' : 'Scan Barcode or Type Product Name / SKU [Enter / F4]...'}
            value={fastSearch}
            onChange={(e) => {
              const val = e.target.value;
              setFastSearch(val);
              setSelectedProduct(null);
              setSuggestionIndex(0);
              setShowSuggestions(val.trim().length > 0);
            }}
            onFocus={() => {
              if (fastSearch.trim().length > 0) setShowSuggestions(true);
            }}
            onKeyDown={handleSearchKeyDown}
            className={`w-full h-11 pl-9 pr-10 bg-white border rounded-[7px] text-[13px] text-[#15294D] placeholder-[#64748B] focus:outline-none focus:ring-2 font-medium ${
              isReturnMode
                ? 'border-red-300 focus:border-[#DC2626] focus:ring-[#DC2626]/20'
                : 'border-[#DFE6F1] focus:border-[#2161E8] focus:ring-[#2161E8]/20'
            }`}
          />
          <button
            type="button"
            onClick={() => setIsProductPickerOpen(true)}
            className={`absolute right-2.5 top-1/2 -translate-y-1/2 transition-colors p-1 cursor-pointer ${
              isReturnMode ? 'text-[#DC2626] hover:text-[#B91C1C]' : 'text-[#64748B] hover:text-[#2161E8]'
            }`}
            title="Browse Product Catalog (F4)"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* High-Visibility Screen-Spanning Product Suggestions Overlay */}
          {showSuggestions && fastSearch.trim().length > 0 && matchingProducts.length === 0 && (
            <div className="absolute left-0 w-[680px] max-w-[90vw] top-full mt-2 bg-white border-2 border-[#FCA5A5] rounded-2xl shadow-2xl z-50 p-5 pr-10 flex items-center justify-between gap-4">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setShowSuggestions(false);
                }}
                className="absolute top-2.5 right-2.5 p-1 rounded-lg text-[#94A3B8] hover:text-[#15294D] hover:bg-slate-100 cursor-pointer transition-colors"
                title="Close"
                aria-label="Close no result message"
              >
                <X className="w-4 h-4" />
              </button>
              <div>
                <div className="text-sm font-extrabold text-[#B91C1C]">
                  No result found for "{fastSearch.trim()}"
                </div>
                <div className="text-xs text-[#64748B] mt-0.5">
                  This product/barcode is not in your database. Add it first to bill it.
                </div>
              </div>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setShowSuggestions(false);
                  setQuickAddQuery(fastSearch.trim());
                }}
                className="shrink-0 px-4 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold rounded-xl flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Product First
              </button>
            </div>
          )}
          {showSuggestions && matchingProducts.length > 0 && (
            <div className="absolute left-0 w-[1000px] max-w-[90vw] top-full mt-2 bg-white border-2 border-[#2563EB] rounded-2xl shadow-2xl z-50 max-h-[520px] overflow-y-auto">
              <div className="px-5 py-3 bg-[#123B70] text-white text-xs font-extrabold uppercase tracking-wider flex justify-between items-center rounded-t-xl sticky top-0 z-10 shadow-sm border-b border-[#0D2D56]">
                <span className="flex items-center gap-2.5 text-sm">
                  <Search className="w-4 h-4 text-[#60A5FA]" />
                  Matching Products ({matchingProducts.length})
                </span>
                <span className="text-xs text-blue-200 font-mono font-bold bg-white/10 px-3 py-1 rounded-md border border-white/10">
                  Use ↑↓ Arrow Keys & Press Enter to Select
                </span>
              </div>
              <ul className="divide-y divide-[#E2E8F0]">
                {matchingProducts.map((prod, idx) => {
                  const isHighlighted = idx === suggestionIndex;
                  return (
                    <li
                      key={prod.id}
                      onClick={() => handleSelectProduct(prod)}
                      onMouseEnter={() => setSuggestionIndex(idx)}
                      className={`px-5 py-3.5 cursor-pointer flex items-center justify-between transition-all ${
                        isHighlighted
                          ? 'bg-[#DBEAFE] border-l-6 border-[#2563EB] font-black text-[#123B70] shadow-xs'
                          : 'hover:bg-[#F0F6FF]'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 truncate pr-4">
                        <span className="px-3 py-1 text-xs font-mono font-black bg-[#2563EB] text-white rounded-md shrink-0 shadow-2xs">
                          {prod.sku}
                        </span>
                        <span className="text-[#172B4D] font-extrabold text-base truncate tracking-tight">{prod.name}</span>
                        {prod.category && (
                          <span className="hidden sm:inline-block px-2.5 py-0.5 text-[11px] font-medium text-[#64748B] bg-slate-100 rounded border border-slate-200 shrink-0">
                            {prod.category}
                          </span>
                        )}
                      </div>
                      <div className="shrink-0 flex items-center gap-4 font-mono">
                        {billingSettings?.restrictZeroStockBilling && prod.stockQty <= 0 && (
                          <span className="text-xs text-[#DC2626] font-black bg-red-50 border border-red-200 px-2.5 py-1 rounded-md uppercase">
                            Out of Stock
                          </span>
                        )}
                        <span className="text-xs text-[#172B4D] font-extrabold bg-blue-50 border border-blue-200 px-3 py-1 rounded-md">
                          Pack: {prod.packInfo || '1*1'}
                        </span>
                        <span className="text-base font-black text-[#15803D] bg-emerald-50 border-2 border-emerald-300 px-3.5 py-1 rounded-lg shadow-2xs">
                          ₹{prod.saleRate.toFixed(2)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="col-span-1 h-11 flex flex-col justify-center bg-white border border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-2 focus-within:ring-[#2161E8]/20 rounded-[7px] px-2.5 py-1 transition-all relative">
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-[#64748B] font-semibold uppercase">QTY:</span>
            <input
              ref={qtyInputRef}
              type="number"
              min={0.01}
              step="0.01"
              value={fastQty}
              onChange={(e) => setFastQty(parseFloat(e.target.value) || 1)}
              onKeyDown={handleQtyKeyDown}
              {...selectAllOnTap}
              className="w-full bg-transparent text-[13px] tabular-nums text-[#15294D] font-semibold focus:outline-none"
            />
          </div>
          {/* Wholesale Box / Pack Quick Switcher or Kg Chillar Quick Chips */}
          {selectedProduct && (selectedProduct.unit === 'Kg' || selectedProduct.unit === 'Gm') ? (
            <div className="flex items-center gap-1 mt-0.5 overflow-hidden">
              {[0.5, 1, 5, 12, 15].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setFastQty(w)}
                  className="text-[9px] font-black px-1 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 cursor-pointer transition-colors"
                >
                  {w}Kg
                </button>
              ))}
            </div>
          ) : selectedProduct && (
            <div className="flex items-center gap-1 mt-0.5 overflow-hidden">
              <button
                type="button"
                onClick={() => handleApplyBoxMultiplier(1)}
                className="text-[9px] font-black px-1 rounded bg-blue-50 text-[#2563EB] hover:bg-blue-100 border border-blue-200 cursor-pointer transition-colors"
                title={`Set 1 Box/Pack (${getPackMultiplier(selectedProduct.packInfo)} pcs)`}
              >
                1 Box
              </button>
              <button
                type="button"
                onClick={() => handleApplyBoxMultiplier(5)}
                className="text-[9px] font-black px-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 cursor-pointer transition-colors"
                title={`Set 5 Boxes/Packs (${getPackMultiplier(selectedProduct.packInfo) * 5} pcs)`}
              >
                5 Box
              </button>
            </div>
          )}
        </div>

        <div className="col-span-1 h-11 flex items-center gap-1 bg-white border border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-2 focus-within:ring-[#2161E8]/20 rounded-[7px] px-2.5 py-1 transition-all">
          <span className="text-[11px] text-[#64748B] font-semibold uppercase">FREE:</span>
          <input
            ref={freeInputRef}
            type="number"
            min={0}
            value={fastFreeQty}
            onChange={(e) => setFastFreeQty(parseInt(e.target.value) || 0)}
            {...selectAllOnTap}
            className="w-full bg-transparent text-[13px] tabular-nums text-[#15294D] font-semibold focus:outline-none"
          />
        </div>

        <div className="col-span-1 h-11 flex items-center gap-1 bg-white border border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-2 focus-within:ring-[#2161E8]/20 rounded-[7px] px-2.5 py-1 transition-all">
          <span className="text-[11px] text-[#64748B] font-semibold uppercase shrink-0">RATE: ₹</span>
          <input
            ref={rateInputRef}
            type="number"
            step="0.01"
            value={fastRate}
            onChange={(e) => setFastRate(parseFloat(e.target.value) || 0)}
            onKeyDown={handleRateKeyDown}
            {...selectAllOnTap}
            className="w-full bg-transparent text-[13px] tabular-nums text-[#15294D] font-semibold focus:outline-none"
          />
        </div>

        <div className="col-span-1">
          <button
            type="submit"
            className={`w-full h-11 text-white rounded-[6px] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors duration-[80ms] cursor-pointer ${
              isReturnMode ? 'bg-[#C62828] hover:bg-[#A61E1E]' : 'bg-[#1F4E8C] hover:bg-[#183E70]'
            }`}
          >
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
      </form>

      {/* Main Billing Split: Left (Product Table + Bottom Bill Summary) & Right (Customer Payment & Actions) */}
      <div className="grid grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Left Column: Scrollable Product Table + Compact Bottom Bill Summary */}
        <div className="col-span-9 min-h-0 h-full flex flex-col gap-2.5">
        <div className={`flex-1 min-h-0 rounded-none overflow-hidden flex flex-col transition-colors ${
          isReturnMode ? 'bg-[#FFEDEA]/40 border border-[#C62828]' : 'bg-white border border-[#CDD2D6]'
        }`}>
          <div className={`px-3.5 py-2.5 border-b flex items-center justify-between shrink-0 ${
            isReturnMode ? 'bg-[#C62828] border-[#A61E1E] text-white' : 'bg-white border-[#CDD2D6] text-[#171B1F]'
          }`}>
            <h3 className={`text-[15px] font-semibold flex items-center gap-2 ${isReturnMode ? 'text-white' : 'text-[#171B1F]'}`}>
              {isReturnMode ? (
                <RotateCcw className="w-4 h-4 text-white" />
              ) : (
                <ShoppingBag className="w-4 h-4 text-[#4C555E]" />
              )}
              {isReturnMode ? `Return items table (${items.length} items)` : `Product entry table (${items.length} items)`}
            </h3>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsQuickAddModalOpen(true)}
                className={`px-3 min-h-[36px] rounded-[6px] text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isReturnMode
                    ? 'bg-white hover:bg-red-50 text-[#C62828] border border-[#C62828]'
                    : 'bg-white hover:bg-[#EDEFF0] text-[#171B1F] border border-[#CDD2D6]'
                }`}
                title="Add unidentified / unlisted item directly to bill"
              >
                <Zap className={`w-4 h-4 ${isReturnMode ? 'text-[#C62828]' : 'text-[#E8A317]'}`} /> Quick add
              </button>
              {items.length > 0 && (
                <button
                  onClick={() => clearBill()}
                  className="text-[12px] text-red-200 hover:text-white font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {isReturnMode ? 'Clear Return' : 'Clear Bill'}
                </button>
              )}
            </div>
          </div>

          {/* Live Promotions Banner & Promo Code Bar */}
          {(promoBanners.length > 0 || promoNudges.length > 0 || promotions.some((p) => p.code)) && (
            <div className="px-3.5 py-2 bg-gradient-to-r from-[#ECFDF5] via-[#F0FDF4] to-[#FEFCE8] border-b border-[#BBF7D0] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {promoBanners.map((msg, idx) => (
                  <span
                    key={`pb-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#15803D] text-white font-extrabold text-[11px] shadow-2xs"
                  >
                    {msg}
                  </span>
                ))}
                {promoNudges.map((nudge, idx) => (
                  <span
                    key={`pn-${idx}`}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] font-extrabold text-[11px]"
                  >
                    {nudge}
                  </span>
                ))}
              </div>
              {promotions.some((p) => p.code) && (
                <div className="flex items-center gap-1.5 ml-auto">
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="Promo Code..."
                    className="h-7 w-28 px-2 bg-white border border-[#CBD5E1] rounded-md text-[11px] font-mono uppercase focus:border-[#15803D] focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex-1 overflow-y-auto min-h-0">
            <table className="w-full text-left border-collapse">
              <thead className={`font-medium border-b sticky top-0 z-10 text-[13px] ${
                isReturnMode
                  ? 'bg-[#FFEDEA] text-[#C62828] border-[#C62828]'
                  : 'bg-white text-[#4C555E] border-[#CDD2D6]'
              }`}>
                <tr>
                  <th className="py-2.5 px-3">Product description</th>
                  <th className="py-2.5 px-2 text-center w-24">Qty</th>
                  <th className="py-2.5 px-2 text-center w-20">Free</th>
                  <th className="py-2.5 px-2 text-right w-28">Rate (₹)</th>
                  <th className="py-2.5 px-2 text-right w-20">MRP</th>
                  <th className="py-2.5 px-2 text-center w-24" title="Discount (% or ₹)">Disc</th>
                  <th className="py-2.5 px-3 text-right w-32">Amount (₹)</th>
                  <th className="py-2.5 px-2 text-center w-10">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-16 text-center text-[#4C555E]">
                      <div className={`w-12 h-12 rounded-[6px] mx-auto mb-3 flex items-center justify-center ${
                        isReturnMode ? 'bg-[#FFEDEA] text-[#C62828]' : 'bg-[#ECF0FF] text-[#1F4E8C]'
                      }`}>
                        {isReturnMode ? <RotateCcw className="w-6 h-6" /> : <ShoppingCart className="w-6 h-6" />}
                      </div>
                      <div className={`font-semibold text-[16px] ${isReturnMode ? 'text-[#C62828]' : 'text-[#171B1F]'}`}>
                        {isReturnMode ? 'No return items added' : 'No items in bill'}
                      </div>
                      <div className={`text-[13px] mt-1 ${isReturnMode ? 'text-[#C62828]/80' : 'text-[#4C555E]'}`}>
                        Scan barcode or press F4 to search product catalog
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsProductPickerOpen(true)}
                        className={`mt-4 inline-flex items-center gap-2 px-3.5 min-h-[40px] rounded-[6px] border text-[13px] font-medium cursor-pointer transition-colors ${
                          isReturnMode
                            ? 'bg-white border-[#C62828] text-[#C62828] hover:bg-[#FFEDEA]'
                            : 'bg-white border-[#CDD2D6] text-[#171B1F] hover:bg-[#EDEFF0]'
                        }`}
                      >
                        <span className="px-1.5 py-0.5 rounded-[6px] bg-[#ECF0FF] text-[#1F4E8C] text-[12px] font-semibold">F4</span>
                        <span>Product Search</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  items.map((item, index) => {
                    const isExceededStock = item.qty > item.availableStock;
                    return (
                      <tr 
                        key={item.id} 
                        className={`hover:bg-[#F0F6FF] transition-colors ${
                          isExceededStock ? 'bg-[#FEF2F2]' : index % 2 === 0 ? 'bg-white' : 'bg-[#FAFCEF]/30'
                        }`}
                      >
                        {/* Product Name & Qty Remaining */}
                        <td className="py-3 px-3">
                          <div className="font-extrabold text-sm text-[#0F172A] leading-snug">{item.productName}</div>
                          {(() => {
                            const liveProd = products.find(p => p.id === item.productId);
                            const rawBaseStock = liveProd ? liveProd.stockQty : item.availableStock;
                            const baseStock =
                              liveProd?.unit === 'Kg' && item.unit === 'Gm'
                                ? rawBaseStock * 1000
                                : liveProd?.unit === 'Gm' && item.unit === 'Kg'
                                ? rawBaseStock / 1000
                                : rawBaseStock;
                            const remainingQty = item.id.startsWith('custom_item_')
                              ? null
                              : Number((baseStock - item.qty - (item.freeQty || 0)).toFixed(3));
                            return (
                              <div className="text-xs font-mono mt-0.5 font-semibold flex items-center gap-1.5 flex-wrap">
                                {remainingQty !== null ? (
                                  <span className={
                                    remainingQty <= 0
                                      ? 'text-[#DC2626] font-extrabold'
                                      : remainingQty <= 5
                                      ? 'text-[#D97706] font-bold'
                                      : 'text-[#15803D] font-bold'
                                  }>
                                    Qty Remaining: {remainingQty} {item.unit}
                                  </span>
                                ) : (
                                  <span className="text-[#64748B]">Quick Item</span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* Quantity + Inline Unit Switcher (PC v / KG v / GM v) */}
                        <td className="py-3 px-2 text-center font-mono">
                          <div className="inline-flex items-center gap-1">
                            <NumericCellInput
                              value={item.qty}
                              min={item.unit === 'Kg' || item.unit === 'Gm' ? 0.01 : 1}
                              step={item.unit === 'Kg' || item.unit === 'Gm' ? '0.01' : '1'}
                              allowDecimal={item.unit === 'Kg' || item.unit === 'Gm'}
                              fallbackValue={1}
                              onCommit={(nextQty) => {
                                const ok = updateItemQty(item.id, nextQty);
                                if (!ok) {
                                  playError();
                                  onToast('error', 'Stock Limit Reached', `Only ${item.availableStock} ${item.unit} available in stock.`);
                                }
                              }}
                              className="w-16 h-9 px-1.5 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-center text-[#15803D] text-base font-black font-mono shadow-2xs focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
                            />
                            <select
                              value={item.unit}
                              onChange={(e) => updateItemUnit(item.id, e.target.value as any)}
                              title="Change unit (e.g. Kg ↔ Gm)"
                              className="h-9 px-1 bg-[#F8FAFC] hover:bg-[#E8F0FF] border border-[#CBD5E1] rounded-lg text-[11px] font-black text-[#15294D] uppercase cursor-pointer focus:border-[#2563EB] focus:outline-none"
                            >
                              {['Pcs', 'Kg', 'Gm', 'Pkt', 'Box', 'Dozen', 'Ream', 'Set', 'Roll', 'Pad'].map((u) => (
                                <option key={u} value={u}>
                                  {u === 'Pcs' ? 'PC' : u.toUpperCase()}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>

                        {/* Free Quantity (Editable) */}
                        <td className="py-3 px-2 text-center font-mono">
                          <NumericCellInput
                            value={item.freeQty}
                            min={0}
                            fallbackValue={0}
                            onCommit={(nextFree) => {
                              const ok = updateItemFreeQty(item.id, nextFree);
                              if (!ok) {
                                playError();
                                onToast('error', 'Stock Limit Reached', `Only ${item.availableStock} ${item.unit} available in stock.`);
                              }
                            }}
                            className="w-14 h-9 px-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-center text-[#2563EB] text-base font-black font-mono shadow-2xs focus:border-[#2563EB] focus:outline-none"
                          />
                        </td>

                        {/* Rate (Editable) */}
                        <td className="py-3 px-2 text-right font-mono">
                          <NumericCellInput
                            value={item.unitRate}
                            min={0}
                            step="0.01"
                            allowDecimal
                            fallbackValue={0}
                            disabled={!canEditPrice}
                            onCommit={(val) => updateItemRate(item.id, val)}
                            onBlurCommit={(val) => void handleSyncProductSp(item.id, item.productId, item.productName, val)}
                            title={!canEditPrice ? 'Price editing disabled for your role' : billingSettings?.updateSpFromSalesCart ? 'Editing SP will also update master product SP' : 'Selling rate for this bill'}
                            className="w-24 h-9 px-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#0F172A] text-base font-black font-mono shadow-2xs focus:border-[#2563EB] focus:outline-none disabled:bg-slate-100 disabled:text-[#64748B] disabled:cursor-not-allowed"
                          />
                        </td>

                        {/* MRP (Snapshot) */}
                        <td className="py-3 px-2 text-right font-mono font-black text-base text-[#0F172A]">₹{item.mrp}</td>

                        {/* Addl Disc (% or ₹ toggle) */}
                        <td className="py-3 px-2 text-center font-mono">
                          <div className="inline-flex items-center gap-1">
                            <NumericCellInput
                              value={(item.addlDiscountMode || 'pct') === 'flat' ? item.addlDiscountAmount : item.addlDiscountPct}
                              min={0}
                              max={(item.addlDiscountMode || 'pct') === 'pct' ? 100 : undefined}
                              step="0.01"
                              allowDecimal
                              fallbackValue={0}
                              disabled={!canGiveDiscount}
                              onCommit={(val) => {
                                if ((item.addlDiscountMode || 'pct') === 'flat') {
                                  updateItemAddlDiscountFlat(item.id, val);
                                } else {
                                  updateItemAddlDiscount(item.id, val);
                                }
                              }}
                              title={!canGiveDiscount ? 'Discount editing disabled for your role' : (item.addlDiscountMode || 'pct') === 'flat' ? 'Discount in ₹' : 'Discount in %'}
                              className="w-14 h-9 px-1 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-center text-[#B45309] text-sm font-black font-mono shadow-2xs focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none disabled:bg-slate-100 disabled:text-[#64748B] disabled:cursor-not-allowed"
                            />
                            <button
                              type="button"
                              disabled={!canGiveDiscount}
                              onClick={() => {
                                const nextMode = (item.addlDiscountMode || 'pct') === 'pct' ? 'flat' : 'pct';
                                setItemAddlDiscountMode(item.id, nextMode);
                              }}
                              title="Switch between % and ₹ discount"
                              className="h-9 px-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#E8F0FF] text-[11px] font-extrabold text-[#15294D] cursor-pointer disabled:opacity-50"
                            >
                              {(item.addlDiscountMode || 'pct') === 'flat' ? '₹' : '%'}
                            </button>
                          </div>
                        </td>

                        {/* Final Line Amount */}
                        <td className="py-3 px-3 text-right font-mono font-black text-base text-[#123B70] tracking-tight">
                          ₹{item.totalAmount.toFixed(2)}
                        </td>

                        {/* Remove Action */}
                        <td className="py-3 px-2 text-center">
                          <button
                            onClick={() => removeItem(item.id)}
                            className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] rounded-lg hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                            title="Remove Line Item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom Bill Summary Card (Below Product Entry Table) */}
        <div className={`shrink-0 rounded-[10px] overflow-hidden transition-colors ${
          isReturnMode ? 'bg-red-50/60 border-2 border-red-300' : 'bg-white border border-[#DFE6F1]'
        }`}>
          <div className={`px-3.5 py-2 flex items-center justify-between border-b ${
            isReturnMode ? 'bg-[#C62828] border-[#A61E1E] text-white' : 'bg-white border-[#CDD2D6] text-[#171B1F]'
          }`}>
            <div className="flex items-center gap-3">
              <h3 className={`text-[13px] font-semibold flex items-center gap-2 ${isReturnMode ? 'text-white' : 'text-[#171B1F]'}`}>
                <FileText className={`w-3.5 h-3.5 ${isReturnMode ? 'text-white' : 'text-[#4C555E]'}`} />
                {isReturnMode ? 'Return summary' : 'Bill summary'}
              </h3>
              {items.length > 0 && (
                <span className="px-2 py-0.5 rounded-[6px] bg-[#E7F6EC] border border-[#15803D]/25 text-[#15803D] text-[11px] font-semibold tabular-nums">
                  Est. Margin: +₹{cartGrossProfit.toFixed(0)} ({cartMarginPct.toFixed(1)}%)
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setInvoiceType(invoiceType === 'gst' ? 'simple' : 'gst')}
              className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                isGstEnabled
                  ? 'bg-[#E7F6EC] text-[#15803D] border-[#15803D]/30 hover:bg-[#DCFCE7]'
                  : 'bg-[#EDEFF0] text-[#4C555E] border-[#CDD2D6] hover:bg-[#E2E5E7]'
              }`}
              title={isGstEnabled ? 'Click to turn GST OFF' : 'Click to turn GST ON'}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isGstEnabled ? 'bg-[#15803D]' : 'bg-[#4C555E]'}`}></span>
              <span>{isGstEnabled ? 'GST: ON' : 'GST: OFF'}</span>
            </button>
          </div>

          <div className="px-3.5 py-2.5 grid grid-cols-12 gap-3 items-center text-[12px]">
            {/* Subtotal & Savings */}
            <div className="col-span-3 space-y-1">
              <div className="flex justify-between items-center">
                <span className="font-medium text-[#64748B]">{isGstEnabled ? 'Taxable Subtotal:' : 'Item Subtotal:'}</span>
                <span className="text-[#15294D] tabular-nums font-bold">₹{totals.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="font-black text-[#10213F]">ITEMS / QTY:</span>
                <span className="text-[#10213F] tabular-nums font-black">
                  {items.length} / {Number(items.reduce((sum, item) => sum + item.qty + (item.freeQty || 0), 0).toFixed(2))}
                </span>
              </div>
              {totals.totalDiscount > 0 && (
                <div className="flex justify-between items-center text-[#15803D]">
                  <span className="font-semibold">Item Discount:</span>
                  <span className="font-mono font-bold">- ₹{totals.totalDiscount.toFixed(2)}</span>
                </div>
              )}
              {totalCustomerSavings > 0 && (
                <div className="flex justify-between items-center text-[#15803D] text-[11px] font-bold">
                  <span>Savings (MRP − SP):</span>
                  <span className="font-mono">₹{totalCustomerSavings.toFixed(2)}</span>
                </div>
              )}
            </div>

            {/* GST & Round Off */}
            <div className="col-span-3 space-y-1 border-l border-[#E2E8F0] pl-3">
              {isGstEnabled ? (
                isInterstate ? (
                  <div className="flex justify-between items-center text-[#475569]">
                    <span className="font-medium">IGST Total:</span>
                    <span className="text-[#0F172A] font-mono font-bold">₹{totals.igstTotal.toFixed(2)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between items-center text-[#475569]">
                    <span className="font-medium">CGST + SGST:</span>
                    <span className="text-[#0F172A] font-mono font-bold">₹{(totals.cgstTotal + totals.sgstTotal).toFixed(2)}</span>
                  </div>
                )
              ) : (
                <div className="flex justify-between items-center text-[#94A3B8]">
                  <span>GST (Tax):</span>
                  <span className="font-mono font-bold text-[11px] bg-gray-100 text-[#64748B] px-1.5 py-0.5 rounded border border-gray-200">
                    OFF (₹0.00)
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center text-[#64748B]">
                <span className="font-medium text-[#15294D]">Round Off:</span>
                <span className="text-[#15294D] tabular-nums font-semibold">{totals.roundOff >= 0 ? '+' : ''}₹{totals.roundOff.toFixed(2)}</span>
              </div>
            </div>

            {/* Freight / Delivery */}
            <div className="col-span-2 border-l border-[#E2E8F0] pl-3 flex flex-col gap-1">
              <span className="font-medium text-[#64748B] text-[11px]">Freight / Delivery (₹)</span>
              <input
                type="number"
                min={0}
                value={freightAmount || ''}
                {...selectAllOnTap}
                onChange={(e) => setFreightAmount(parseFloat(e.target.value) || 0)}
                className="w-full h-8 px-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#0F172A] text-xs font-mono font-bold focus:border-[#2563EB] focus:outline-none"
                placeholder="0"
              />
            </div>

            {/* Final Discount (% and ₹) */}
            <div key={`discount-${activeCartId}`} className="col-span-4 border-l border-[#E2E8F0] pl-3 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#172B4D] text-[11px]">Final Discount</span>
                <span className="text-[10px] text-[#64748B]">
                  {billDiscountPct > 0 ? `${billDiscountPct}% applied` : '% or ₹'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1 flex items-center" title="Final Discount in %">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={billDiscountPct > 0 ? billDiscountPct : ''}
                    {...selectAllOnTap}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleBillDiscountPctChange(val === '' ? 0 : (parseFloat(val) || 0));
                    }}
                    className="w-full h-8 pl-2 pr-5 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#15803D] text-xs font-mono font-black focus:border-[#2563EB] focus:outline-none"
                    placeholder="0"
                  />
                  <span className="absolute right-1.5 text-[11px] font-bold text-[#64748B] pointer-events-none select-none">%</span>
                </div>
                <div className="relative flex-1 flex items-center" title="Discount Amount in ₹">
                  <span className="absolute left-1.5 text-[11px] font-bold text-[#64748B] pointer-events-none select-none">₹</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={billDiscountAmount > 0 ? billDiscountAmount : ''}
                    {...selectAllOnTap}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleBillDiscountAmountChange(val === '' ? 0 : (parseFloat(val) || 0));
                    }}
                    className="w-full h-8 pl-4 pr-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#15803D] text-xs font-mono font-black focus:border-[#2563EB] focus:outline-none"
                    placeholder="0"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Rule 46(e) Statutory B2C Alert for Bills >= ₹50,000 */}
          {totals.netPayable >= 50000 && !customerGstin && (!customerAddress || !customerName || customerName.trim().toLowerCase() === 'cash customer') && (
            <div className="mx-3.5 mb-2.5 p-2 bg-amber-50 border border-amber-300 rounded-[8px] text-amber-900 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <div className="text-[11px] leading-tight">
                <span className="font-semibold">GST Rule 46(e) Compliance Alert:</span> For unregistered supplies of ₹50,000 or more, recording Customer Name, Delivery Address, and State is mandatory on the Tax Invoice.
              </div>
            </div>
          )}
        </div>
        </div>

        {/* Right Clean Payment & Settlement Panel */}
        <div className={`col-span-3 min-h-0 h-full rounded-[6px] overflow-hidden flex flex-col transition-colors ${
          isReturnMode ? 'bg-[#FFEDEA]/50 border border-[#C62828]' : 'bg-white border border-[#CDD2D6]'
        }`}>
          <div className={`px-3.5 py-2.5 flex items-center justify-between border-b shrink-0 ${
            isReturnMode ? 'bg-[#C62828] border-[#A61E1E] text-white' : 'bg-white border-[#CDD2D6] text-[#171B1F]'
          }`}>
            <h3 className={`text-[14px] font-semibold flex items-center gap-2 ${isReturnMode ? 'text-white' : 'text-[#171B1F]'}`}>
              <IndianRupee className={`w-4 h-4 ${isReturnMode ? 'text-white' : 'text-[#4C555E]'}`} />
              {isReturnMode ? 'Return settlement' : 'Payment & settle'}
            </h3>
            <span className={`text-[12px] font-medium tabular-nums ${isReturnMode ? 'text-white/90' : 'text-[#4C555E]'}`}>
              {items.length} {items.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0 p-3 space-y-2.5">
            {/* Previous Due (Udhar) Alert Row */}
            {availableDueBalance > 0 && (
              <div className="p-2 bg-red-50 border border-red-200 rounded-[8px] flex items-center justify-between text-xs">
                <span className="font-bold text-[#991B1B]">Previous Due (Udhar):</span>
                <span className="font-mono font-black text-[#DC2626]">₹{availableDueBalance.toFixed(2)}</span>
              </div>
            )}

            {/* Wallet Balance Auto-Deduction Row (when Khata customer has Wallet balance) */}
            {availableWalletBalance > 0 && (
              <div className="p-2 bg-[#E8F0FF] border border-[#C7DAFF] rounded-[8px] space-y-1 text-xs">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-bold text-[#15294D]">
                    Adjust Wallet (Avail: ₹{availableWalletBalance.toFixed(2)})
                  </span>
                  <input
                    type="checkbox"
                    checked={autoApplyWallet}
                    onChange={(e) => setAutoApplyWallet(e.target.checked)}
                    className="w-4 h-4 rounded border-[#93C5FD] text-[#2563EB] cursor-pointer"
                  />
                </label>
                {walletAppliedAmount > 0 && (
                  <div className="flex items-center justify-between font-mono font-black text-[#15803D]">
                    <span className="font-sans">Wallet Minus:</span>
                    <span>- ₹{walletAppliedAmount.toFixed(2)}</span>
                  </div>
                )}
              </div>
            )}

            {/* Royalty / Loyalty Points Row */}
            {!isReturnMode && selectedKhataCustomer && (availableLoyaltyPoints > 0 || pointsEarnedOnBill > 0) && (
              <div className="p-2 bg-[#FEFCE8] border border-[#FDE047] rounded-[8px] space-y-1 text-xs">
                {availableLoyaltyPoints > 0 && (
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="font-bold text-[#854D0E]">
                      Redeem Points ({availableLoyaltyPoints} pts)
                    </span>
                    <input
                      type="checkbox"
                      checked={redeemLoyaltyPoints}
                      onChange={(e) => setRedeemLoyaltyPoints(e.target.checked)}
                      className="w-4 h-4 rounded border-[#FACC15] text-[#CA8A04] cursor-pointer"
                    />
                  </label>
                )}
                {loyaltyDiscountAmount > 0 && (
                  <div className="flex items-center justify-between font-mono font-black text-[#15803D]">
                    <span className="font-sans">Points Used ({loyaltyPointsToRedeem} pts):</span>
                    <span>- ₹{loyaltyDiscountAmount.toFixed(2)}</span>
                  </div>
                )}
                {pointsEarnedOnBill > 0 && (
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#854D0E]">
                    <span>Points Earned on Bill:</span>
                    <span className="font-mono font-bold">+{pointsEarnedOnBill} pts</span>
                  </div>
                )}
              </div>
            )}

            {/* Grand Net Payable / Return Refund Highlight */}
            <div className={`p-3 border rounded-[6px] text-center ${
              isReturnMode ? 'bg-[#FFEDEA] border-[#C62828]/40' : 'bg-[#ECF0FF] border-[#CDD2D6]'
            }`}>
              <span className={`text-[12px] font-medium ${
                isReturnMode ? 'text-[#C62828]' : 'text-[#4C555E]'
              }`}>
                {isReturnMode
                  ? 'Total return refund'
                  : walletAppliedAmount > 0
                  ? 'Net payable (after wallet)'
                  : 'Net payable grand total'}
              </span>
              <div className={`text-[32px] font-bold tabular-nums leading-[36px] tracking-[-0.5px] mt-0.5 ${
                isReturnMode ? 'text-[#C62828]' : 'text-[#171B1F]'
              }`}>
                {formatCurrency(isReturnMode ? totals.netPayable : finalPayableAfterWallet)}
              </div>
            </div>

            {isReturnMode ? (
              <div className="p-3 bg-red-100/80 border-2 border-red-300 rounded-xl space-y-2.5">
                <div className="text-[11px] font-extrabold text-[#991B1B] uppercase tracking-wider">
                  Return Settlement Mode
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReturnRefundMode('cash')}
                    className={`py-2 rounded-lg text-xs font-black border-2 cursor-pointer transition-all ${
                      returnRefundMode === 'cash'
                        ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                        : 'bg-white text-[#991B1B] border-red-300 hover:bg-red-50'
                    }`}
                  >
                    Cash Refund
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnRefundMode('wallet')}
                    className={`py-2 rounded-lg text-xs font-black border-2 cursor-pointer transition-all ${
                      returnRefundMode === 'wallet'
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-[#1D4ED8] border-blue-300 hover:bg-blue-50'
                    }`}
                  >
                    Add to Khata Wallet
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleOnlySaveBill}
                  disabled={items.length === 0 || isSubmitting}
                  className="w-full py-3.5 bg-[#DC2626] hover:bg-[#B91C1C] active:scale-[0.99] disabled:opacity-50 text-white rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Complete Return & Restore Stock [F7]
                </button>
              </div>
            ) : (
            <>
            {/* ── CLEAN QUICK-SETTLE + CASH / UPI PANEL ── */}
            {/* 1-Tap Payment Mode + Cash / Online Inputs */}
            <div key={`tender-${activeCartId}`} className="border border-[#DFE6F1] rounded-[8px] bg-[#F8FAFC] p-2.5 space-y-2">
              {/* 1-Tap Payment Mode Selector */}
              <div className="grid grid-cols-3 gap-1.5">
                {(() => {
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
                    creditDueAmount > 0.05 &&
                    effectiveCashPaid === 0 &&
                    effectiveOnlinePaid === 0;

                  return (
                    <>
                      <button
                        type="button"
                        disabled={items.length === 0}
                        onClick={() => {
                          setCashTenderedInput(String(finalPayableAfterWallet));
                          setOnlineTenderedInput('0');
                          setPaymentMode('cash');
                        }}
                        className={`min-h-[38px] rounded-[6px] border text-[13px] font-medium cursor-pointer disabled:opacity-50 transition-colors ${
                          isFullCashSelected
                            ? 'bg-[#15803D] text-white border-[#15803D]'
                            : 'border-[#15803D] bg-[#E7F6EC] hover:opacity-90 text-[#15803D]'
                        }`}
                      >
                        Full Cash
                      </button>
                      <button
                        type="button"
                        disabled={items.length === 0}
                        onClick={() => {
                          setOnlineTenderedInput(String(finalPayableAfterWallet));
                          setCashTenderedInput('0');
                          setPaymentMode('upi');
                        }}
                        className={`min-h-[38px] rounded-[6px] border text-[13px] font-medium cursor-pointer disabled:opacity-50 transition-colors ${
                          isFullUpiSelected
                            ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                            : 'border-[#1F4E8C] bg-[#ECF0FF] hover:opacity-90 text-[#1F4E8C]'
                        }`}
                      >
                        Full UPI
                      </button>
                      <button
                        type="button"
                        disabled={items.length === 0}
                        onClick={() => {
                          setCashTenderedInput('0');
                          setOnlineTenderedInput('0');
                          setPaymentMode('credit');
                        }}
                        className={`min-h-[38px] rounded-[6px] border text-[13px] font-medium cursor-pointer disabled:opacity-50 transition-colors ${
                          isKhataSelected
                            ? 'bg-[#E8A317] text-[#171B1F] border-[#E8A317]'
                            : 'border-[#E8A317] bg-[#FFEEDA] hover:opacity-90 text-[#171B1F]'
                        }`}
                      >
                        Khata
                      </button>
                    </>
                  );
                })()}
              </div>

              {/* Cash Row */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#15803D] shrink-0">
                  Cash (₹) <span className="text-[9px] font-mono text-[#64748B]">(Ctrl+Z)</span>
                </span>
                <input
                  ref={cashInputRef}
                  type="number"
                  step="0.01"
                  min={0}
                  disabled={items.length === 0}
                  value={cashTenderedInput}
                  {...selectAllOnTap}
                  onChange={(e) => {
                    setCashTenderedInput(e.target.value);
                    if (onlineTenderedInput === '') setOnlineTenderedInput('0');
                  }}
                  placeholder={items.length > 0 ? finalPayableAfterWallet.toFixed(0) : '0'}
                  className="w-28 h-8 px-2.5 bg-white border-2 border-[#CBD5E1] rounded-lg text-right font-mono font-black text-sm text-[#15803D] focus:border-[#2563EB] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              {/* Quick Cash Note Chips */}
              {items.length > 0 && (
                <div className="flex items-center gap-1">
                  {[50, 100, 200, 500].map((note) => (
                    <button
                      key={note}
                      type="button"
                      onClick={() => {
                        setCashTenderedInput(String(note));
                        if (onlineTenderedInput === '') setOnlineTenderedInput('0');
                      }}
                      className="flex-1 py-1 rounded bg-white hover:bg-[#E8F0FF] border border-[#CBD5E1] text-[10px] font-mono font-extrabold text-[#15294D] cursor-pointer transition-colors"
                    >
                      ₹{note}
                    </button>
                  ))}
                </div>
              )}

              {/* Online / UPI Row */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#6D28D9] shrink-0">
                  Online / UPI (₹)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  disabled={items.length === 0}
                  value={onlineTenderedInput}
                  {...selectAllOnTap}
                  onChange={(e) => {
                    setOnlineTenderedInput(e.target.value);
                    if (cashTenderedInput === '') setCashTenderedInput('0');
                  }}
                  placeholder="0"
                  className="w-28 h-8 px-2.5 bg-white border-2 border-[#CBD5E1] rounded-lg text-right font-mono font-black text-sm text-[#6D28D9] focus:border-[#2563EB] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              {/* Change & Credit Auto Rows */}
              <div className="pt-1.5 border-t border-[#E2E8F0] space-y-1 text-xs font-mono">
                <div className={`flex items-center justify-between px-2 py-1 rounded-lg ${changeReturnAmount > 0 ? 'bg-emerald-50 border border-emerald-200' : ''}`}>
                  <span className="font-sans font-bold text-[#475569]">
                    {changeReturnAmount > 0
                      ? keepChangeInWallet
                        ? (availableDueBalance > 0 ? 'Settle Due / Wallet' : 'Wallet Deposit')
                        : 'Return Change'
                      : 'Change'}
                  </span>
                  <span className={`font-black ${changeReturnAmount > 0 ? 'text-[#15803D] text-sm' : 'text-[#64748B]'}`}>
                    ₹{changeReturnAmount.toFixed(2)}
                  </span>
                </div>
                {changeReturnAmount > 0 && (
                  <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] cursor-pointer font-sans">
                    <span className="text-[11px] font-bold text-[#1E3A8A]">
                      {availableDueBalance > 0
                        ? `Settle ₹${Math.min(availableDueBalance, changeReturnAmount).toFixed(2)} Due${changeReturnAmount > availableDueBalance ? ` + ₹${(changeReturnAmount - availableDueBalance).toFixed(2)} Wallet` : ''}`
                        : `Keep ₹${changeReturnAmount.toFixed(2)} in Khata Wallet`}
                    </span>
                    <input
                      type="checkbox"
                      checked={keepChangeInWallet}
                      onChange={(e) => setKeepChangeInWallet(e.target.checked)}
                      className="w-4 h-4 rounded border-[#93C5FD] text-[#2563EB] cursor-pointer"
                    />
                  </label>
                )}
                <div className={`flex items-center justify-between px-2 py-1 rounded-lg ${creditDueAmount > 0 ? 'bg-red-50 border border-red-200' : ''}`}>
                  <span className="font-sans font-bold text-[#475569]">Credit (Khata)</span>
                  <span className={`font-black tabular-nums ${creditDueAmount > 0 ? 'text-[#E5484D] text-sm' : 'text-[#15294D]'}`}>
                    ₹{creditDueAmount.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            {/* Primary Action: Save & Print [F9] */}
            <button
              type="button"
              onClick={() => handleConfirmSaveBill(totals.netPayable, true)}
              disabled={items.length === 0 || isSubmitting}
              className="w-full py-2.5 bg-[#1F4E8C] hover:bg-[#183E70] disabled:opacity-50 text-white rounded-[6px] text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors duration-[80ms] cursor-pointer"
              title={`Save bill and print paper receipt [F9]`}
            >
              <Printer className="w-4 h-4" /> Save & Print {paperFormatLabel} [F9]
            </button>

            {/* Secondary Actions Row: Only Save [F7] + Hold Draft [F10] */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleOnlySaveBill}
                disabled={items.length === 0 || isSubmitting}
                className="py-2 bg-[#15803D] hover:bg-[#116831] disabled:opacity-50 text-white rounded-[6px] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors duration-[80ms] cursor-pointer"
                title="Save bill directly without printing [F7]"
              >
                <Save className="w-3.5 h-3.5" /> Only Save [F7]
              </button>

              <button
                type="button"
                onClick={() => setIsHoldDraftsOpen(true)}
                className="py-2 bg-white hover:bg-[#F8FAFC] text-[#172B4D] rounded-[8px] text-[12px] font-extrabold flex items-center justify-center gap-1.5 transition-colors border-2 border-[#D8E1EC] cursor-pointer"
                title="Hold bill as draft [F10]"
              >
                <Save className="w-3.5 h-3.5 text-[#B45309]" /> Hold [F10]
              </button>
            </div>

            {billingSettings?.showQuickSettleButton === true && (
              <button
                type="button"
                onClick={() => setIsQuickPayOpen(true)}
                disabled={items.length === 0 || isSubmitting}
                className="w-full py-2 bg-[#10213F] hover:bg-[#192F56] disabled:opacity-50 text-white rounded-[8px] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Quick Settle [F8]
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
