import { create } from 'zustand';
import type { InvoiceItem, Product, ProductBatch, PaymentMode, InvoiceType, DraftInvoice, Invoice, UnitType, AppliedPromotionSnapshot } from '../types';
import type { CartPromoEvaluationResult } from '../lib/promotionEngine';
import { calculateItemTaxes } from '../lib/taxCalculator';
import { db } from '../lib/db';

export interface BillingCartSlot {
  id: string;
  label: string;
  isReturn?: boolean;
  customerName: string;
  customerMobile: string;
  customerGstin: string;
  customerAddress: string;
  invoiceType: InvoiceType;
  items: InvoiceItem[];
  paymentMode: PaymentMode;
  paidAmount: number;
  billDiscountAmount: number;
  billDiscountPct: number;
  freightAmount: number;
  isInterstate: boolean;
  notes: string;
  promoCode: string;
  appliedPromotions: AppliedPromotionSnapshot[];
  promoBanners: string[];
  promoNudges: string[];
  cashTenderedInput: string;
  onlineTenderedInput: string;
  keepChangeInWallet: boolean;
  autoApplyWallet: boolean;
  redeemLoyaltyPoints: boolean;
  returnRefundMode: 'cash' | 'wallet';
  idempotencyKey: string;
}

interface BillingState {
  customerName: string;
  customerMobile: string;
  customerGstin: string;
  customerAddress: string;
  invoiceType: InvoiceType;
  items: InvoiceItem[];
  paymentMode: PaymentMode;
  paidAmount: number;
  billDiscountAmount: number;
  billDiscountPct: number;
  freightAmount: number;
  isInterstate: boolean;
  notes: string;
  promoCode: string;
  appliedPromotions: AppliedPromotionSnapshot[];
  promoBanners: string[];
  promoNudges: string[];
  cashTenderedInput: string;
  onlineTenderedInput: string;
  keepChangeInWallet: boolean;
  autoApplyWallet: boolean;
  redeemLoyaltyPoints: boolean;
  returnRefundMode: 'cash' | 'wallet';
  idempotencyKey: string;
  restrictZeroStockBilling: boolean;
  defaultInvoiceType: InvoiceType;
  isReturnMode: boolean;
  carts: BillingCartSlot[];
  activeCartId: string;

  // Actions
  switchCart: (cartId: string) => void;
  addNewCart: () => void;
  closeCart: (cartId: string) => void;
  setCustomerInfo: (name: string, mobile: string, gstin?: string, address?: string) => void;
  setInvoiceType: (type: InvoiceType) => void;
  setPaymentMode: (mode: PaymentMode) => void;
  setPaidAmount: (amount: number) => void;
  setBillDiscountAmount: (amount: number) => void;
  setBillDiscountPct: (pct: number) => void;
  setFreightAmount: (amount: number) => void;
  setIsInterstate: (isInterstate: boolean) => void;
  setNotes: (notes: string) => void;
  setPromoCode: (code: string) => void;
  setCashTenderedInput: (val: string) => void;
  setOnlineTenderedInput: (val: string) => void;
  setKeepChangeInWallet: (val: boolean) => void;
  setAutoApplyWallet: (val: boolean) => void;
  setRedeemLoyaltyPoints: (val: boolean) => void;
  setReturnRefundMode: (mode: 'cash' | 'wallet') => void;
  applyEvaluatedPromotions: (evalRes: CartPromoEvaluationResult) => void;

  addItemByProduct: (product: Product, qty?: number, schemeDiscPct?: number, addlDiscPct?: number, freeQty?: number, remark?: string, serialNumber?: string, batch?: ProductBatch) => { added: boolean; reason?: string };
  addCustomItem: (custom: { name: string; rate: number; mrp?: number; qty?: number; unit?: any; hsnCode?: string; gstRate?: any }) => void;
  updateItemRemark: (itemId: string, remark: string) => void;
  updateItemQty: (itemId: string, qty: number) => boolean;
  updateItemUnit: (itemId: string, newUnit: UnitType) => void;
  updateItemFreeQty: (itemId: string, freeQty: number) => boolean;
  updateItemRate: (itemId: string, saleRate: number) => void;
  updateItemSchemeDiscount: (itemId: string, schemeDiscPct: number) => void;
  updateItemAddlDiscount: (itemId: string, addlDiscPct: number) => void;
  updateItemAddlDiscountFlat: (itemId: string, flatAmount: number) => void;
  setItemAddlDiscountMode: (itemId: string, mode: 'pct' | 'flat') => void;
  removeItem: (itemId: string) => void;
  clearBill: () => void;

  // Quotation / Historical Invoice Conversion
  loadInvoiceIntoActiveBill: (inv: Invoice) => void;

  // Draft & Auto-Save Recovery
  drafts: DraftInvoice[];
  loadDrafts: () => Promise<void>;
  saveCurrentAsDraft: (draftName?: string) => Promise<string>;
  loadDraftIntoActiveBill: (draftId: string) => Promise<void>;
  deleteDraft: (draftId: string) => Promise<void>;
  persistActiveCartToIndexedDB: (immediate?: boolean) => Promise<void>;
  restoreActiveCartFromIndexedDB: () => Promise<void>;
}

const generateIdemKey = () => 'idem_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
const createEmptyCartSlot = (id: string, label: string, defaultInvoiceType: InvoiceType = 'simple', isReturn = false): BillingCartSlot => ({
  id,
  label,
  isReturn,
  customerName: '',
  customerMobile: '',
  customerGstin: '',
  customerAddress: '',
  invoiceType: defaultInvoiceType,
  items: [],
  paymentMode: 'cash',
  paidAmount: 0,
  billDiscountAmount: 0,
  billDiscountPct: 0,
  freightAmount: 0,
  isInterstate: false,
  notes: '',
  promoCode: '',
  appliedPromotions: [],
  promoBanners: [],
  promoNudges: [],
  cashTenderedInput: '',
  onlineTenderedInput: '',
  keepChangeInWallet: false,
  autoApplyWallet: true,
  redeemLoyaltyPoints: false,
  returnRefundMode: 'cash',
  idempotencyKey: generateIdemKey()
});

const snapshotActiveIntoSlot = (slot: BillingCartSlot, state: BillingState): BillingCartSlot => ({
  ...slot,
  customerName: state.customerName,
  customerMobile: state.customerMobile,
  customerGstin: state.customerGstin,
  customerAddress: state.customerAddress,
  invoiceType: state.invoiceType,
  items: state.items,
  paymentMode: state.paymentMode,
  paidAmount: state.paidAmount,
  billDiscountAmount: state.billDiscountAmount,
  billDiscountPct: state.billDiscountPct,
  freightAmount: state.freightAmount,
  isInterstate: state.isInterstate,
  notes: state.notes,
  promoCode: state.promoCode,
  appliedPromotions: state.appliedPromotions,
  promoBanners: state.promoBanners,
  promoNudges: state.promoNudges,
  cashTenderedInput: state.cashTenderedInput,
  onlineTenderedInput: state.onlineTenderedInput,
  keepChangeInWallet: state.keepChangeInWallet,
  autoApplyWallet: state.autoApplyWallet,
  redeemLoyaltyPoints: state.redeemLoyaltyPoints,
  returnRefundMode: state.returnRefundMode,
  idempotencyKey: state.idempotencyKey,
});

const extractSlotIntoState = (slot: BillingCartSlot) => ({
  activeCartId: slot.id,
  isReturnMode: Boolean(slot.isReturn),
  customerName: slot.customerName || '',
  customerMobile: slot.customerMobile || '',
  customerGstin: slot.customerGstin || '',
  customerAddress: slot.customerAddress || '',
  invoiceType: slot.invoiceType || 'simple',
  items: slot.items || [],
  paymentMode: slot.paymentMode || 'cash',
  paidAmount: slot.paidAmount || 0,
  billDiscountAmount: slot.billDiscountAmount || 0,
  billDiscountPct: slot.billDiscountPct || 0,
  freightAmount: slot.freightAmount || 0,
  isInterstate: Boolean(slot.isInterstate),
  notes: slot.notes || '',
  promoCode: slot.promoCode || '',
  appliedPromotions: slot.appliedPromotions || [],
  promoBanners: slot.promoBanners || [],
  promoNudges: slot.promoNudges || [],
  cashTenderedInput: slot.cashTenderedInput ?? '',
  onlineTenderedInput: slot.onlineTenderedInput ?? '',
  keepChangeInWallet: Boolean(slot.keepChangeInWallet),
  autoApplyWallet: slot.autoApplyWallet ?? true,
  redeemLoyaltyPoints: Boolean(slot.redeemLoyaltyPoints),
  returnRefundMode: slot.returnRefundMode || 'cash',
  idempotencyKey: slot.idempotencyKey || generateIdemKey(),
});

const INITIAL_CARTS: BillingCartSlot[] = [
  createEmptyCartSlot('cart_1', 'Billing Cart 1', 'simple'),
  createEmptyCartSlot('cart_2', 'Billing Cart 2', 'simple'),
  createEmptyCartSlot('cart_3', 'Billing Cart 3', 'simple'),
  createEmptyCartSlot('return_cart', 'Return Cart', 'simple', true)
];
let persistCartTimer: any = null;

export const useBillingStore = create<BillingState>((set, get) => ({
  customerName: '',
  customerMobile: '',
  customerGstin: '',
  customerAddress: '',
  invoiceType: 'simple',
  items: [],
  paymentMode: 'cash',
  paidAmount: 0,
  billDiscountAmount: 0,
  billDiscountPct: 0,
  freightAmount: 0,
  isInterstate: false,
  notes: '',
  promoCode: '',
  appliedPromotions: [],
  promoBanners: [],
  promoNudges: [],
  cashTenderedInput: '',
  onlineTenderedInput: '',
  keepChangeInWallet: false,
  autoApplyWallet: true,
  redeemLoyaltyPoints: false,
  returnRefundMode: 'cash',
  idempotencyKey: generateIdemKey(),
  restrictZeroStockBilling: false,
  defaultInvoiceType: 'simple',
  isReturnMode: false,
  carts: INITIAL_CARTS,
  activeCartId: 'cart_1',
  drafts: [],

  switchCart: (cartId: string) => {
    const state = get();
    if (cartId === state.activeCartId) return;
    const target = state.carts.find((c) => c.id === cartId);
    if (!target) return;

    const updatedCarts = state.carts.map((c) =>
      c.id === state.activeCartId ? snapshotActiveIntoSlot(c, state) : c
    );

    set({
      carts: updatedCarts,
      ...extractSlotIntoState(target),
    });
    get().persistActiveCartToIndexedDB(true);
  },

  addNewCart: () => {
    const state = get();
    const usedNums = new Set(
      state.carts
        .filter((c) => !c.isReturn)
        .map((c) => {
          const match = /^Billing Cart (\d+)$/i.exec(c.label || '');
          return match ? parseInt(match[1], 10) : 0;
        })
        .filter((n) => n > 0)
    );
    let nextNum = 1;
    while (usedNums.has(nextNum)) {
      nextNum += 1;
    }
    const newId = `cart_${Date.now()}_${nextNum}`;
    const newSlot = createEmptyCartSlot(newId, `Billing Cart ${nextNum}`, state.defaultInvoiceType || 'simple');

    const updatedCarts = state.carts.map((c) =>
      c.id === state.activeCartId ? snapshotActiveIntoSlot(c, state) : c
    );

    set({
      carts: [...updatedCarts, newSlot],
      ...extractSlotIntoState(newSlot),
    });
    get().persistActiveCartToIndexedDB(true);
  },

  closeCart: (cartId: string) => {
    const state = get();
    if (state.carts.length <= 1) return;
    const idx = state.carts.findIndex((c) => c.id === cartId);
    if (idx < 0) return;

    const remaining = state.carts.filter((c) => c.id !== cartId);
    if (cartId === state.activeCartId) {
      const nextActive = remaining[Math.max(0, idx - 1)];
      set({
        carts: remaining,
        ...extractSlotIntoState(nextActive),
      });
    } else {
      set({ carts: remaining });
    }
    get().persistActiveCartToIndexedDB(true);
  },

  setCustomerInfo: (customerName, customerMobile, customerGstin = '', customerAddress = '') => {
    set({ customerName, customerMobile, customerGstin, customerAddress });
    get().persistActiveCartToIndexedDB();
  },

  setInvoiceType: (invoiceType) => {
    set({ invoiceType });
    get().persistActiveCartToIndexedDB();
  },

  setPaymentMode: (paymentMode) => {
    set({ paymentMode });
    get().persistActiveCartToIndexedDB();
  },

  setPaidAmount: (paidAmount) => {
    set({ paidAmount });
    get().persistActiveCartToIndexedDB();
  },

  setBillDiscountAmount: (billDiscountAmount) => {
    set({ billDiscountAmount });
    get().persistActiveCartToIndexedDB();
  },

  setBillDiscountPct: (billDiscountPct) => {
    set({ billDiscountPct });
    get().persistActiveCartToIndexedDB();
  },

  setFreightAmount: (freightAmount) => {
    set({ freightAmount });
    get().persistActiveCartToIndexedDB();
  },

  setIsInterstate: (isInterstate) => {
    const { items } = get();
    const updatedItems = items.map(item => {
      const taxes = calculateItemTaxes(
        item.qty,
        item.unitRate,
        item.schemeDiscountPct,
        item.addlDiscountPct,
        item.gstRate,
        item.taxType,
        isInterstate
      );
      return { ...item, ...taxes };
    });
    set({ isInterstate, items: updatedItems });
    get().persistActiveCartToIndexedDB();
  },

  setNotes: (notes) => {
    set({ notes });
    get().persistActiveCartToIndexedDB();
  },

  setPromoCode: (promoCode) => {
    set({ promoCode });
    get().persistActiveCartToIndexedDB();
  },

  setCashTenderedInput: (cashTenderedInput) => {
    set({ cashTenderedInput });
    get().persistActiveCartToIndexedDB();
  },

  setOnlineTenderedInput: (onlineTenderedInput) => {
    set({ onlineTenderedInput });
    get().persistActiveCartToIndexedDB();
  },

  setKeepChangeInWallet: (keepChangeInWallet) => {
    set({ keepChangeInWallet });
    get().persistActiveCartToIndexedDB();
  },

  setAutoApplyWallet: (autoApplyWallet) => {
    set({ autoApplyWallet });
    get().persistActiveCartToIndexedDB();
  },

  setRedeemLoyaltyPoints: (redeemLoyaltyPoints) => {
    set({ redeemLoyaltyPoints });
    get().persistActiveCartToIndexedDB();
  },

  setReturnRefundMode: (returnRefundMode) => {
    set({ returnRefundMode });
    get().persistActiveCartToIndexedDB();
  },

  applyEvaluatedPromotions: (evalRes) => {
    const state = get();
    const itemsChanged =
      evalRes.updatedItems.length !== state.items.length ||
      evalRes.updatedItems.some((it, i) => {
        const cur = state.items[i];
        return (
          !cur ||
          it.freeQty !== cur.freeQty ||
          it.unitRate !== cur.unitRate ||
          it.schemeDiscountPct !== cur.schemeDiscountPct ||
          it.appliedPromoId !== cur.appliedPromoId ||
          it.totalAmount !== cur.totalAmount
        );
      });
    const hadPromoBillDiscount = state.appliedPromotions.some((p) => p.scope === 'bill');
    const hasNewPromoBillDiscount =
      evalRes.appliedPromotions.some((p) => p.scope === 'bill') ||
      evalRes.billDiscountAmount > 0 ||
      evalRes.billDiscountPct > 0;
    const shouldSyncBillDisc = hasNewPromoBillDiscount || hadPromoBillDiscount;
    const billDiscChanged =
      shouldSyncBillDisc &&
      (evalRes.billDiscountAmount !== state.billDiscountAmount ||
        evalRes.billDiscountPct !== state.billDiscountPct);
    const sameStringArray = (a: string[], b: string[]) =>
      a.length === b.length && a.every((val, idx) => val === b[idx]);
    const samePromos =
      evalRes.appliedPromotions.length === state.appliedPromotions.length &&
      evalRes.appliedPromotions.every((p, idx) => {
        const cur = state.appliedPromotions[idx];
        return cur && p.promotionId === cur.promotionId && p.discountGiven === cur.discountGiven && p.freeQtyGiven === cur.freeQtyGiven;
      });
    const bannersChanged =
      !sameStringArray(evalRes.bannerMessages, state.promoBanners) ||
      !sameStringArray(evalRes.nudgeMessages, state.promoNudges) ||
      !samePromos;

    if (!itemsChanged && !billDiscChanged && !bannersChanged) return;

    set({
      ...(itemsChanged ? { items: evalRes.updatedItems } : {}),
      ...(shouldSyncBillDisc
        ? {
            billDiscountAmount: evalRes.billDiscountAmount,
            billDiscountPct: evalRes.billDiscountPct,
          }
        : {}),
      appliedPromotions: evalRes.appliedPromotions,
      promoBanners: evalRes.bannerMessages,
      promoNudges: evalRes.nudgeMessages,
    });
  },

  addItemByProduct: (product, qty = 1, schemeDiscPct = 0, addlDiscPct = 0, freeQty = 0, remark = '', serialNumber = '', batch) => {
    const { items, isInterstate, restrictZeroStockBilling, isReturnMode } = get();
    const effectiveStock = batch ? Number(batch.stockQty) : Number(product.stockQty);
    const effectiveMrp = batch ? Number(batch.mrp) : Number(product.mrp);
    const effectiveRate = batch ? Number(batch.salePrice) : Number(product.saleRate);
    const existingIndex = items.findIndex((i) =>
      batch ? (i.productId === product.id && i.batchId === batch.id) : (i.productId === product.id && !i.batchId)
    );

    if (restrictZeroStockBilling && !isReturnMode) {
      if (effectiveStock <= 0) {
        return {
          added: false,
          reason: `"${product.name}"${batch ? ` (MRP ₹${effectiveMrp})` : ''} is out of stock (0 ${product.unit || 'Pcs'}). Zero-stock billing is restricted in Settings.`
        };
      }
      const existing = existingIndex >= 0 ? items[existingIndex] : null;
      const requestedTotal = (existing ? existing.qty + (existing.freeQty || 0) : 0) + qty + freeQty;
      if (requestedTotal > effectiveStock) {
        return {
          added: false,
          reason: `Only ${effectiveStock} ${product.unit || 'Pcs'} of "${product.name}"${batch ? ` (MRP ₹${effectiveMrp})` : ''} available in stock.`
        };
      }
    }

    if (existingIndex >= 0) {
      const existing = items[existingIndex];
      const newQty = existing.qty + qty;
      const taxes = calculateItemTaxes(
        newQty, 
        existing.unitRate, 
        existing.schemeDiscountPct, 
        existing.addlDiscountPct, 
        product.gstRate, 
        product.taxType, 
        isInterstate
      );
      
      const updatedItem: InvoiceItem = {
        ...existing,
        qty: newQty,
        freeQty: existing.freeQty + freeQty,
        remark: remark ? (existing.remark ? `${existing.remark}, ${remark}` : remark) : existing.remark,
        serialNumber: serialNumber ? (existing.serialNumber ? `${existing.serialNumber}, ${serialNumber}` : serialNumber) : existing.serialNumber,
        availableStock: effectiveStock,
        ...taxes
      };
      set({ items: [updatedItem, ...items.filter((_, idx) => idx !== existingIndex)] });
    } else {
      const taxes = calculateItemTaxes(
        qty, 
        effectiveRate, 
        schemeDiscPct, 
        addlDiscPct, 
        product.gstRate, 
        product.taxType, 
        isInterstate
      );

      const newItem: InvoiceItem = {
        id: 'item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        productId: product.id,
        productName: product.name,
        sku: product.sku || '',
        barcode: product.barcode || '',
        serialNumber: serialNumber || '',
        batchId: batch?.id,
        batchNo: batch?.batchNo,
        hsnCode: product.hsnCode || '',
        pack: product.packInfo || '1 Pcs',
        remark: remark || '',
        unit: product.unit,
        qty,
        freeQty,
        mrp: effectiveMrp,
        unitRate: effectiveRate,
        schemeDiscountPct: schemeDiscPct,
        addlDiscountPct: addlDiscPct,
        discountPct: schemeDiscPct + addlDiscPct,
        gstRate: product.gstRate,
        taxType: product.taxType,
        availableStock: effectiveStock,
        ...taxes
      };
      set({ items: [newItem, ...items] });
    }
    get().persistActiveCartToIndexedDB();
    return { added: true };
  },

  addCustomItem: ({ name, rate, mrp, qty = 1, unit = 'Pcs', hsnCode = '9983', gstRate = 12 }) => {
    const { items, isInterstate, invoiceType } = get();
    const effectiveGst = invoiceType === 'gst' ? (gstRate ?? 12) : 0;
    const taxes = calculateItemTaxes(qty, rate, 0, 0, effectiveGst, 'inclusive', isInterstate);

    const newItem: InvoiceItem = {
      id: 'custom_item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      productId: 'custom_' + Date.now(),
      productName: name.trim() || 'Custom Item',
      sku: 'MISC',
      barcode: '',
      hsnCode: hsnCode || '9983',
      pack: '1 Pcs',
      remark: 'Quick Add Item',
      unit: unit || 'Pcs',
      qty,
      freeQty: 0,
      mrp: mrp && mrp > 0 ? mrp : rate,
      unitRate: rate,
      schemeDiscountPct: 0,
      addlDiscountPct: 0,
      discountPct: 0,
      gstRate: effectiveGst,
      taxType: 'inclusive',
      availableStock: 9999,
      ...taxes
    };

    set({ items: [newItem, ...items] });
    get().persistActiveCartToIndexedDB();
  },

  updateItemRemark: (itemId, remark) => {
    const { items } = get();
    const updated = items.map(item => {
      if (item.id === itemId) {
        return { ...item, remark };
      }
      return item;
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
  },

  updateItemQty: (itemId, qty) => {
    if (qty <= 0) {
      get().removeItem(itemId);
      return true;
    }
    const { items, isInterstate, restrictZeroStockBilling, isReturnMode } = get();
    if (restrictZeroStockBilling && !isReturnMode) {
      const target = items.find(item => item.id === itemId);
      if (target && !target.id.startsWith('custom_item_') && (qty + (target.freeQty || 0)) > target.availableStock) {
        return false;
      }
    }
    const updated = items.map(item => {
      if (item.id === itemId) {
        const taxes = calculateItemTaxes(qty, item.unitRate, item.schemeDiscountPct, item.addlDiscountPct, item.gstRate, item.taxType, isInterstate);
        return { ...item, qty, ...taxes };
      }
      return item;
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
    return true;
  },

  updateItemUnit: (itemId, newUnit) => {
    const { items, isInterstate } = get();
    const updated = items.map((item) => {
      if (item.id !== itemId || item.unit === newUnit) return item;

      let nextQty = item.qty;
      let nextRate = item.unitRate;
      let nextMrp = item.mrp;
      let nextAvail = item.availableStock;

      if (item.unit === 'Kg' && newUnit === 'Gm') {
        nextQty = Number((item.qty * 1000).toFixed(2));
        nextRate = Number((item.unitRate / 1000).toFixed(4));
        nextMrp = Number((item.mrp / 1000).toFixed(4));
        nextAvail = Number((item.availableStock * 1000).toFixed(2));
      } else if (item.unit === 'Gm' && newUnit === 'Kg') {
        nextQty = Number((item.qty / 1000).toFixed(3));
        nextRate = Number((item.unitRate * 1000).toFixed(2));
        nextMrp = Number((item.mrp * 1000).toFixed(2));
        nextAvail = Number((item.availableStock / 1000).toFixed(3));
      }

      const taxes = calculateItemTaxes(
        nextQty,
        nextRate,
        item.schemeDiscountPct,
        item.addlDiscountPct,
        item.gstRate,
        item.taxType,
        isInterstate
      );

      return {
        ...item,
        unit: newUnit,
        qty: nextQty,
        unitRate: nextRate,
        mrp: nextMrp,
        availableStock: nextAvail,
        ...taxes,
      };
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
  },

  updateItemFreeQty: (itemId, freeQty) => {
    const { items, restrictZeroStockBilling, isReturnMode } = get();
    const cleanFreeQty = Math.max(0, freeQty);
    if (restrictZeroStockBilling && !isReturnMode) {
      const target = items.find(item => item.id === itemId);
      if (target && !target.id.startsWith('custom_item_') && (target.qty + cleanFreeQty) > target.availableStock) {
        return false;
      }
    }
    const updated = items.map(item => {
      if (item.id === itemId) {
        return { ...item, freeQty: cleanFreeQty };
      }
      return item;
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
    return true;
  },

  updateItemRate: (itemId, saleRate) => {
    const { items, isInterstate } = get();
    const updated = items.map(item => {
      if (item.id === itemId) {
        const taxes = calculateItemTaxes(item.qty, saleRate, item.schemeDiscountPct, item.addlDiscountPct, item.gstRate, item.taxType, isInterstate);
        return { ...item, unitRate: saleRate, ...taxes };
      }
      return item;
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
  },

  updateItemSchemeDiscount: (itemId, schemeDiscountPct) => {
    const { items, isInterstate } = get();
    const updated = items.map(item => {
      if (item.id === itemId) {
        const taxes = calculateItemTaxes(item.qty, item.unitRate, schemeDiscountPct, item.addlDiscountPct, item.gstRate, item.taxType, isInterstate);
        return { ...item, schemeDiscountPct, ...taxes };
      }
      return item;
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
  },

  updateItemAddlDiscount: (itemId, addlDiscountPct) => {
    const { items, isInterstate } = get();
    const cleanPct = Math.max(0, Math.min(100, addlDiscountPct));
    const updated = items.map(item => {
      if (item.id === itemId) {
        const taxes = calculateItemTaxes(item.qty, item.unitRate, item.schemeDiscountPct, cleanPct, item.gstRate, item.taxType, isInterstate);
        return { ...item, addlDiscountPct: cleanPct, addlDiscountMode: 'pct' as const, ...taxes };
      }
      return item;
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
  },

  updateItemAddlDiscountFlat: (itemId, flatAmount) => {
    const { items, isInterstate } = get();
    const updated = items.map(item => {
      if (item.id === itemId) {
        const grossAmount = Math.max(0, item.qty * item.unitRate);
        const schemeAmt = Math.round((grossAmount * (item.schemeDiscountPct / 100)) * 100) / 100;
        const afterScheme = Math.max(0, grossAmount - schemeAmt);
        const clampedFlat = Math.max(0, Math.min(afterScheme, flatAmount));
        const derivedPct = afterScheme > 0 ? Number(((clampedFlat / afterScheme) * 100).toFixed(4)) : 0;
        const taxes = calculateItemTaxes(item.qty, item.unitRate, item.schemeDiscountPct, derivedPct, item.gstRate, item.taxType, isInterstate);
        return {
          ...item,
          addlDiscountPct: derivedPct,
          addlDiscountMode: 'flat' as const,
          ...taxes,
          addlDiscountAmount: Number(clampedFlat.toFixed(2)),
        };
      }
      return item;
    });
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
  },

  setItemAddlDiscountMode: (itemId, mode) => {
    const { items } = get();
    const updated = items.map(item => (item.id === itemId ? { ...item, addlDiscountMode: mode } : item));
    set({ items: updated });
    get().persistActiveCartToIndexedDB();
  },

  removeItem: (itemId) => {
    const { items } = get();
    set({ items: items.filter(i => i.id !== itemId) });
    get().persistActiveCartToIndexedDB();
  },

  clearBill: () => {
    const state = get();
    const defaultType = state.defaultInvoiceType || 'simple';
    const emptySlot = createEmptyCartSlot(
      state.activeCartId,
      state.carts.find((c) => c.id === state.activeCartId)?.label || 'Billing Cart 1',
      defaultType,
      state.isReturnMode
    );
    const updatedCarts = state.carts.map((c) =>
      c.id === state.activeCartId ? emptySlot : c
    );
    set({
      carts: updatedCarts,
      ...extractSlotIntoState(emptySlot),
    });
    get().persistActiveCartToIndexedDB(true);
  },

  loadInvoiceIntoActiveBill: (inv: Invoice) => {
    set({
      customerName: inv.customerName || '',
      customerMobile: inv.customerMobile || '',
      customerGstin: inv.customerGstin || '',
      customerAddress: inv.customerAddress || '',
      invoiceType: 'gst',
      items: inv.items ? JSON.parse(JSON.stringify(inv.items)) : [],
      paymentMode: inv.paymentMode || 'cash',
      paidAmount: 0,
      billDiscountAmount: inv.totalDiscount || 0,
      billDiscountPct: 0,
      freightAmount: inv.freightAmount || 0,
      isInterstate: inv.isInterstate || false,
      notes: inv.notes ? `Quotation #${inv.invoiceNumber} converted: ${inv.notes}` : `Converted from Quotation #${inv.invoiceNumber}`,
      promoCode: '',
      appliedPromotions: [],
      promoBanners: [],
      promoNudges: [],
      cashTenderedInput: '',
      onlineTenderedInput: '',
      keepChangeInWallet: false,
      autoApplyWallet: true,
      redeemLoyaltyPoints: false,
      returnRefundMode: 'cash',
      idempotencyKey: generateIdemKey()
    });
    get().persistActiveCartToIndexedDB(true);
  },

  loadDrafts: async () => {
    const drafts = await db.drafts.orderBy('updatedAt').reverse().toArray();
    set({ drafts });
  },

  saveCurrentAsDraft: async (draftName) => {
    const state = get();
    if (state.items.length === 0) {
      throw new Error('Cannot save empty bill as draft');
    }

    const draftId = 'draft_' + Date.now();
    const name = draftName || (state.customerName ? `Draft for ${state.customerName}` : `Draft ${new Date().toLocaleTimeString('en-IN')}`);
    
    const draft: DraftInvoice = {
      id: draftId,
      draftName: name,
      customerName: state.customerName,
      customerMobile: state.customerMobile,
      customerGstin: state.customerGstin,
      invoiceType: state.invoiceType,
      items: state.items,
      paymentMode: state.paymentMode,
      isInterstate: state.isInterstate,
      notes: state.notes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await db.drafts.put(draft);
    await get().loadDrafts();
    get().clearBill();
    return draftId;
  },

  loadDraftIntoActiveBill: async (draftId) => {
    const draft = await db.drafts.get(draftId);
    if (!draft) return;

    set({
      customerName: draft.customerName || '',
      customerMobile: draft.customerMobile || '',
      customerGstin: draft.customerGstin || '',
      customerAddress: '',
      invoiceType: draft.invoiceType || 'gst',
      items: draft.items || [],
      paymentMode: draft.paymentMode || 'cash',
      paidAmount: 0,
      billDiscountAmount: 0,
      billDiscountPct: 0,
      freightAmount: 0,
      isInterstate: draft.isInterstate || false,
      notes: draft.notes || '',
      promoCode: '',
      appliedPromotions: [],
      promoBanners: [],
      promoNudges: [],
      cashTenderedInput: '',
      onlineTenderedInput: '',
      keepChangeInWallet: false,
      autoApplyWallet: true,
      redeemLoyaltyPoints: false,
      returnRefundMode: 'cash',
      idempotencyKey: generateIdemKey()
    });

    await db.drafts.delete(draftId);
    await get().loadDrafts();
    get().persistActiveCartToIndexedDB();
  },

  deleteDraft: async (draftId) => {
    await db.drafts.delete(draftId);
    await get().loadDrafts();
  },

  persistActiveCartToIndexedDB: async (immediate = false) => {
    if (persistCartTimer) {
      clearTimeout(persistCartTimer);
      persistCartTimer = null;
    }

    const doPersist = async () => {
      const state = get();
      const updatedCarts = state.carts.map((c) =>
        c.id === state.activeCartId ? snapshotActiveIntoSlot(c, state) : c
      );
      const hasAnyContent = updatedCarts.some(
        (c) =>
          c.items.length > 0 ||
          Boolean(c.customerName.trim()) ||
          Boolean(c.customerMobile.trim()) ||
          c.billDiscountAmount > 0 ||
          Boolean(c.cashTenderedInput) ||
          Boolean(c.onlineTenderedInput)
      );
      if (!hasAnyContent) {
        await db.keyValueSettings.delete('activeBillingCart').catch(() => {});
        return;
      }
      const cartData = {
        version: 2,
        activeCartId: state.activeCartId,
        carts: updatedCarts,
        savedAt: new Date().toISOString()
      };
      await db.keyValueSettings.put({ key: 'activeBillingCart', value: cartData }).catch(() => {});
    };

    if (immediate) {
      await doPersist();
    } else {
      persistCartTimer = setTimeout(doPersist, 200);
    }
  },

  restoreActiveCartFromIndexedDB: async () => {
    try {
      const rec = await db.keyValueSettings.get('activeBillingCart');
      const val = rec?.value;
      if (!val) return;

      if (val.version === 2 && Array.isArray(val.carts) && val.carts.length > 0) {
        const defaultType = get().defaultInvoiceType || 'simple';
        const restoredCarts: BillingCartSlot[] = val.carts.map((c: Partial<BillingCartSlot>) => ({
          ...createEmptyCartSlot(c.id || 'cart_1', c.label || 'Billing Cart 1', defaultType, Boolean(c.isReturn)),
          ...c,
          items: Array.isArray(c.items) ? c.items : [],
        }));
        const target =
          restoredCarts.find((c) => c.id === val.activeCartId) || restoredCarts[0];
        set({
          carts: restoredCarts,
          ...extractSlotIntoState(target),
        });
      } else if (val.items && val.items.length > 0) {
        const current = get();
        const patchedSlot: BillingCartSlot = {
          ...createEmptyCartSlot(current.activeCartId, 'Billing Cart 1', current.defaultInvoiceType || 'simple'),
          customerName: val.customerName || '',
          customerMobile: val.customerMobile || '',
          customerGstin: val.customerGstin || '',
          customerAddress: val.customerAddress || '',
          invoiceType: val.invoiceType || current.defaultInvoiceType || 'simple',
          items: val.items || [],
          paymentMode: val.paymentMode || 'cash',
          paidAmount: val.paidAmount || 0,
          billDiscountAmount: val.billDiscountAmount || 0,
          billDiscountPct: val.billDiscountPct || 0,
          freightAmount: val.freightAmount || 0,
          isInterstate: Boolean(val.isInterstate),
          notes: val.notes || '',
          idempotencyKey: val.idempotencyKey || generateIdemKey()
        };
        set({
          carts: current.carts.map((c) => (c.id === current.activeCartId ? patchedSlot : c)),
          ...extractSlotIntoState(patchedSlot),
        });
      }
    } catch (e) {
      console.warn('Failed to restore active cart from IndexedDB:', e);
    }
  }
}));
