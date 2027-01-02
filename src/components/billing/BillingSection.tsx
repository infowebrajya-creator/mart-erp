import React, { useState, useRef, useEffect, useMemo, Suspense, lazy } from 'react';
import { 
  Search, Plus, Trash2, ShoppingBag, ShoppingCart, User, Phone, FileText, StickyNote,
  Save, AlertTriangle, Wifi, WifiOff, CheckCircle2, Printer, Download,
  IndianRupee, QrCode, Keyboard, X, RotateCcw, ScanBarcode, Zap, Info, Truck
} from 'lucide-react';
import { type DesktopPlatformTarget } from '../../utils/constants';
import { DesktopDownloadGateModal } from '../common/DesktopDownloadGateModal';
import { useBillingStore } from '../../store/useBillingStore';
import { useProductStore } from '../../store/useProductStore';
import { useSalesStore } from '../../store/useSalesStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useCustomerStore } from '../../store/useCustomerStore';
import { useAuthStore } from '../../store/useAuthStore';
import { usePromotionStore } from '../../store/usePromotionStore';
import { evaluateCartPromotions } from '../../lib/promotionEngine';
import { calculateInvoiceTotals } from '../../lib/taxCalculator';
import { ProductPickerModal } from './ProductPickerModal';
import { QuickAddProductModal } from './QuickAddProductModal';
import { AddQuickProductModal } from './AddQuickProductModal';
import { HoldDraftsModal } from './HoldDraftsModal';
import { QuickPayModal, type QuickPayPaymentOverride } from './QuickPayModal';
import { AddCustomerModal } from './AddCustomerModal';
import { NewBillRemarkModal } from './NewBillRemarkModal';
import { QuantityPickerModal } from './QuantityPickerModal';
import { BatchPickerModal } from './BatchPickerModal';
import { useBatchStore } from '../../store/useBatchStore';
import { useDeviceTier } from '../../utils/useDeviceTier';
import { useBarcodeGun } from '../../hooks/useBarcodeGun';
const MobileBillingView = lazy(() => import('./MobileBillingView').then(m => ({ default: m.MobileBillingView })));
import { ClassicBillingLayout } from './ClassicBillingLayout';
import { CompactBillingLayout } from './CompactBillingLayout';
import { useBillingTheme } from '../../hooks/useBillingTheme';
import type { BillingLayoutProps } from './billingLayoutTypes';
import type { Product, ProductBatch, Invoice, InvoiceType, Customer } from '../../types';
import { formatCurrency, matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';
import { triggerA5Print, triggerInvoicePrint, openWhatsAppReceipt } from '../../lib/print';
import { dispatchWhatsAppReceipt } from '../../lib/whatsappDispatcher';
import { getSupabaseClient } from '../../lib/supabase';
import { useRealtimeStore } from '../../lib/realtimeSync';
import { useKeyboardShortcuts } from '../../utils/keyboard';
import { playBeep, playError, playCashChime } from '../../utils/audio';
import { db } from '../../lib/db';
import {
  decodeScaleBarcode,
  findProductForScalePlu,
  parseScalePrefixes,
  resolveScaleItemQty,
} from '../../lib/scaleBarcode';

interface BillingSectionProps {
  isActiveTab?: boolean;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  onOpenAddProductModal: () => void;
  onOpenSyncModal?: () => void;
}

export const BillingSection: React.FC<BillingSectionProps> = ({ isActiveTab = true, onToast, onOpenAddProductModal, onOpenSyncModal }) => {
  const [billingTheme] = useBillingTheme();
  const { 
    customerName, customerMobile, customerGstin, customerAddress, invoiceType,
    items, paymentMode, paidAmount, billDiscountAmount, billDiscountPct, freightAmount, isInterstate, notes, idempotencyKey,
    setCustomerInfo, setInvoiceType, setPaymentMode, setBillDiscountAmount, setBillDiscountPct, setFreightAmount, setIsInterstate, setNotes,
    addItemByProduct, updateItemQty, updateItemUnit, updateItemFreeQty, updateItemRate,
    updateItemSchemeDiscount, updateItemAddlDiscount, updateItemAddlDiscountFlat, setItemAddlDiscountMode, removeItem, clearBill,
    restoreActiveCartFromIndexedDB,
    promoCode, appliedPromotions, promoBanners, promoNudges, setPromoCode, applyEvaluatedPromotions,
    cashTenderedInput, onlineTenderedInput, keepChangeInWallet, autoApplyWallet, redeemLoyaltyPoints, returnRefundMode,
    setCashTenderedInput, setOnlineTenderedInput, setKeepChangeInWallet, setAutoApplyWallet, setRedeemLoyaltyPoints, setReturnRefundMode,
    isReturnMode, carts, activeCartId, switchCart, addNewCart, closeCart
  } = useBillingStore();

  const { products, isLoading: isCatalogLoading, loadProducts, updateProduct, adjustStock } = useProductStore();
  const { getBatchesForProduct } = useBatchStore();
  const { customers, findOrCreateCustomer, updateCustomer, settleDueWithWallet, applyLoyaltyForInvoice } = useCustomerStore();
  const { createCompletedInvoice, recordReturnInvoice } = useSalesStore();
  const { promotions, redemptions, loadPromotions, loadRedemptions, recordRedemptions } = usePromotionStore();
  const { shopProfile, printSettings, billingSettings } = useSettingsStore();
  const { status: realtimeStatus, latencyMs, connectedDevices } = useRealtimeStore();
  const currentUser = useAuthStore((state) => state.user);
  const canEditPrice = currentUser?.permissions?.canEditPrice !== false;
  const canGiveDiscount = currentUser?.permissions?.canGiveDiscount !== false;

  const paperFormatLabel = printSettings?.paperSize === '80mm' || printSettings?.paperSize === 'Thermal'
    ? '80mm'
    : printSettings?.paperSize === 'A4'
    ? 'A4'
    : 'A5';

  // Fast entry line inputs
  const [fastSearch, setFastSearch] = useState('');
  const [fastQty, setFastQty] = useState<number>(1);
  const [fastFreeQty, setFastFreeQty] = useState<number>(0);
  const [fastRate, setFastRate] = useState<number>(0);
  const [fastRemark, setFastRemark] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Customer Autocomplete & Directory State
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const [isMobileDropdownOpen, setIsMobileDropdownOpen] = useState(false);
  const [isAddCustomerModalOpen, setIsAddCustomerModalOpen] = useState(false);
  const [selectedCustomerIndex, setSelectedCustomerIndex] = useState(-1);
  const [selectedMobileIndex, setSelectedMobileIndex] = useState(-1);
  const customerContainerRef = useRef<HTMLDivElement>(null);
  const productSearchContainerRef = useRef<HTMLDivElement>(null);
  const mobileContainerRef = useRef<HTMLDivElement>(null);

  // Chillar / Loose Kg Weight Picker Modal State
  const [pendingKgProduct, setPendingKgProduct] = useState<{ product: Product; serial?: string } | null>(null);
  const [pendingQtyProduct, setPendingQtyProduct] = useState<{ product: Product; serial?: string } | null>(null);
  const [kgInput, setKgInput] = useState<string>('1');

  // Connection Status
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSupabaseConnected, setIsSupabaseConnected] = useState<boolean>(false);

  // Modals state
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [isQuickAddModalOpen, setIsQuickAddModalOpen] = useState(false);
  const [quickAddQuery, setQuickAddQuery] = useState<string | null>(null);
  const [isHoldDraftsOpen, setIsHoldDraftsOpen] = useState(false);
  const [isQuickPayOpen, setIsQuickPayOpen] = useState(false);
  const [isNewBillModalOpen, setIsNewBillModalOpen] = useState(false);
  const [pendingDesktopDownload, setPendingDesktopDownload] = useState<DesktopPlatformTarget | null>(null);
  const [showPaymentReminderBanner, setShowPaymentReminderBanner] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [challanPurpose, setChallanPurpose] = useState<'job_work' | 'godown_transfer' | 'approval' | 'others'>('approval');
  const [isShortcutsDrawerOpen, setIsShortcutsDrawerOpen] = useState(false);
  const [pendingBatchPick, setPendingBatchPick] = useState<{
    product: Product;
    batches: ProductBatch[];
    serial?: string;
    askQuantity: boolean;
  } | null>(null);

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const remarkInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const cashInputRef = useRef<HTMLInputElement>(null);

  // Clear transient fast-entry / search dropdown state when switching cart tabs
  useEffect(() => {
    setFastSearch('');
    setFastQty(1);
    setFastFreeQty(0);
    setFastRate(0);
    setFastRemark('');
    setSelectedProduct(null);
    setShowSuggestions(false);
    setIsCustomerDropdownOpen(false);
    setIsMobileDropdownOpen(false);
    setChallanPurpose('approval');
    setPendingBatchPick(null);
    setPendingKgProduct(null);
    setPendingQtyProduct(null);
    setIsQuickPayOpen(false);
    setTimeout(() => barcodeInputRef.current?.focus(), 0);
  }, [activeCartId]);

  const handleClearBillAndReset = () => {
    clearBill();
  };

  const selectAllOnTap = {
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      requestAnimationFrame(() => el.select());
    },
    onMouseUp: (e: React.MouseEvent<HTMLInputElement>) => {
      if (document.activeElement === e.currentTarget) {
        e.preventDefault();
      }
    },
  };

  useEffect(() => {
    const handleCtrlZ = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (items.length > 0 && cashInputRef.current) {
          e.preventDefault();
          cashInputRef.current.focus();
          cashInputRef.current.select();
        }
      }
    };
    window.addEventListener('keydown', handleCtrlZ);
    return () => window.removeEventListener('keydown', handleCtrlZ);
  }, [items.length]);
  const freeInputRef = useRef<HTMLInputElement>(null);
  const rateInputRef = useRef<HTMLInputElement>(null);
  const itemRemarkInputRef = useRef<HTMLInputElement>(null);

  const checkConnectionStatus = () => {
    setIsOnline(navigator.onLine);
    const client = getSupabaseClient();
    setIsSupabaseConnected(!!client);
  };

  // Load catalog & restore active cart on mount
  useEffect(() => {
    loadProducts();
    restoreActiveCartFromIndexedDB().then(() => {
      setTimeout(() => barcodeInputRef.current?.focus(), 150);
    });
    checkConnectionStatus();

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Close customer dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (customerContainerRef.current && !customerContainerRef.current.contains(e.target as Node)) {
        setIsCustomerDropdownOpen(false);
      }
      if (mobileContainerRef.current && !mobileContainerRef.current.contains(e.target as Node)) {
        setIsMobileDropdownOpen(false);
      }
      if (productSearchContainerRef.current && !productSearchContainerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close shortcuts drawer on Escape key
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isShortcutsDrawerOpen) {
        setIsShortcutsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isShortcutsDrawerOpen]);

  const filteredCustomers = useMemo(() => {
    const term = customerName.trim().toLowerCase();
    if (!term) return customers.slice(0, 50);
    return customers.filter((c) =>
      c.name.toLowerCase().includes(term) ||
      (c.mobile && c.mobile.includes(term))
    ).slice(0, 50);
  }, [customers, customerName]);

  const filteredCustomersByMobile = useMemo(() => {
    const term = customerMobile.replace(/\D/g, '').trim();
    if (!term) return customers.filter((c) => Boolean(c.mobile)).slice(0, 50);
    const startsWithMatches: Customer[] = [];
    const includesMatches: Customer[] = [];
    for (const c of customers) {
      const mobileDigits = (c.mobile || '').replace(/\D/g, '');
      if (!mobileDigits) continue;
      if (mobileDigits.startsWith(term)) startsWithMatches.push(c);
      else if (mobileDigits.includes(term)) includesMatches.push(c);
    }
    return [...startsWithMatches, ...includesMatches].slice(0, 50);
  }, [customers, customerMobile]);

  const handleSelectCustomer = (cust: Customer) => {
    setCustomerInfo(cust.name, cust.mobile || '', cust.gstin || '', cust.address || '');
    setIsCustomerDropdownOpen(false);
    setIsMobileDropdownOpen(false);
    setSelectedCustomerIndex(-1);
    setSelectedMobileIndex(-1);
  };

  const handleMobileKeyDown = (e: React.KeyboardEvent) => {
    if (!isMobileDropdownOpen || filteredCustomersByMobile.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedMobileIndex((prev) => Math.min(prev + 1, Math.min(filteredCustomersByMobile.length - 1, 7)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedMobileIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      if (selectedMobileIndex >= 0 && selectedMobileIndex < filteredCustomersByMobile.length) {
        e.preventDefault();
        handleSelectCustomer(filteredCustomersByMobile[selectedMobileIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsMobileDropdownOpen(false);
    }
  };

  const handleCustomerKeyDown = (e: React.KeyboardEvent) => {
    if (!isCustomerDropdownOpen || filteredCustomers.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedCustomerIndex((prev) => Math.min(prev + 1, Math.min(filteredCustomers.length - 1, 7)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedCustomerIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      if (selectedCustomerIndex >= 0 && selectedCustomerIndex < filteredCustomers.length) {
        e.preventDefault();
        handleSelectCustomer(filteredCustomers[selectedCustomerIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsCustomerDropdownOpen(false);
    }
  };

  const isGstEnabled = invoiceType === 'gst';
  const totals = useMemo(() => {
    return calculateInvoiceTotals(items, billDiscountAmount, freightAmount, isGstEnabled);
  }, [items, billDiscountAmount, freightAmount, isGstEnabled]);
  const discountBase = isGstEnabled ? totals.grossPayable : totals.subtotal;

  // Real-time wholesale gross profit and margin %
  const { cartGrossProfit, cartMarginPct } = useMemo(() => {
    let costSum = 0;
    items.forEach(it => {
      const p = products.find(prod => prod.id === it.productId);
      const buyRate = p ? p.purchaseRate : it.unitRate * 0.8;
      costSum += buyRate * it.qty;
    });
    const profit = Math.max(0, totals.subtotal - costSum);
    const margin = totals.subtotal > 0 ? (profit / totals.subtotal) * 100 : 0;
    return { cartGrossProfit: profit, cartMarginPct: margin };
  }, [items, products, totals.subtotal]);

  // Auto-sync discount in ₹ when discount in % is active and items change
  useEffect(() => {
    if (billDiscountPct > 0 && discountBase > 0) {
      const computedAmt = Math.round(((discountBase * billDiscountPct) / 100) * 100) / 100;
      if (Math.abs(computedAmt - billDiscountAmount) > 0.01) {
        setBillDiscountAmount(computedAmt);
      }
    } else if (discountBase === 0 && billDiscountAmount > 0) {
      setBillDiscountAmount(0);
    }
  }, [items, isGstEnabled, billDiscountPct, discountBase, billDiscountAmount, setBillDiscountAmount]);

  const handleBillDiscountPctChange = (pct: number) => {
    const cleanPct = Math.max(0, Math.min(100, pct));
    setBillDiscountPct(cleanPct);
    const amt = cleanPct > 0 && discountBase > 0 ? Math.round(((discountBase * cleanPct) / 100) * 100) / 100 : 0;
    setBillDiscountAmount(amt);
  };

  const handleBillDiscountAmountChange = (amt: number) => {
    const cleanAmt = Math.max(0, amt);
    setBillDiscountAmount(cleanAmt);
    const pct = discountBase > 0 ? Math.round(((cleanAmt / discountBase) * 100) * 100) / 100 : 0;
    setBillDiscountPct(pct);
  };

  // Live product search suggestions state
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionIndex, setSuggestionIndex] = useState(0);

  const matchingProducts = useMemo(() => {
    const rawTerm = fastSearch.trim();
    if (!rawTerm) return [];
    return products
      .filter((p) => p.isActive !== false && matchesProductFreeText(p, rawTerm))
      .sort((a, b) => scoreProductSearchMatch(a, rawTerm) - scoreProductSearchMatch(b, rawTerm))
      .slice(0, 15);
  }, [products, fastSearch]);

  const handleSyncProductSp = async (itemId: string, productId: string, productName: string, newRate: number) => {
    if (billingSettings?.updateSpFromSalesCart !== true) return;
    if (itemId.startsWith('custom_item_') || !newRate || newRate <= 0) return;
    const prod = products.find(p => p.id === productId);
    if (!prod || prod.saleRate === newRate) return;
    await updateProduct(productId, { saleRate: newRate });
    onToast('info', 'SP Updated', `"${productName}" master SP updated to ₹${newRate.toFixed(2)}.`);
  };

  // Fast Product Pick Action: Configurable Fast Add vs Step-by-Step Entry
  const isQuickSearchAdd = billingSettings?.quickSearchAdd !== false;

  const confirmKgProductAdd = (weightQty: number) => {
    if (!pendingKgProduct) return;
    const { product, serial } = pendingKgProduct;
    const cleanQty = Number(weightQty);
    if (!cleanQty || cleanQty <= 0) {
      onToast('error', 'Invalid Weight', `Please enter a valid ${product.unit} quantity greater than 0.`);
      return;
    }
    const freeQtyToAdd = fastFreeQty > 0 ? fastFreeQty : 0;
    const res = addItemByProduct(product, cleanQty, 0, 0, freeQtyToAdd, '', serial);
    if (!res.added) {
      playError();
      onToast('error', 'Stock Restricted', res.reason || `"${product.name}" is out of stock.`);
      return;
    }
    playBeep();
    setPendingKgProduct(null);
    setKgInput('1');
    resetFastInputs();
    setShowSuggestions(false);
    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 50);
  };

  const proceedWithProductAndBatch = (
    prod: Product,
    serialToAdd: string | undefined,
    askQuantity: boolean,
    selectedBatch?: ProductBatch
  ) => {
    const effectiveStock = selectedBatch ? selectedBatch.stockQty : prod.stockQty;
    const effectiveRate = selectedBatch ? selectedBatch.salePrice : prod.saleRate;

    if (prod.unit === 'Kg' || prod.unit === 'Gm') {
      if (billingSettings?.restrictZeroStockBilling && !isReturnMode && effectiveStock <= 0) {
        playError();
        onToast('error', 'Stock Restricted', `"${prod.name}" is out of stock (0 ${prod.unit}).`);
        return;
      }
      setPendingKgProduct({ product: prod, serial: serialToAdd });
      setKgInput(fastQty > 0 && fastQty !== 1 ? String(fastQty) : '1');
      setShowSuggestions(false);
      return;
    }

    if (isQuickSearchAdd) {
      if (askQuantity) {
        if (billingSettings?.restrictZeroStockBilling && !isReturnMode && effectiveStock <= 0) {
          playError();
          onToast('error', 'Stock Restricted', `"${prod.name}" is out of stock (0 ${prod.unit}).`);
          return;
        }
        setPendingQtyProduct({ product: prod, serial: serialToAdd, batch: selectedBatch } as any);
        setShowSuggestions(false);
        return;
      }

      const qtyToAdd = fastQty > 0 ? fastQty : 1;
      const freeQtyToAdd = fastFreeQty > 0 ? fastFreeQty : 0;
      const remarkToAdd = fastRemark.trim();

      const res = addItemByProduct(prod, qtyToAdd, 0, 0, freeQtyToAdd, remarkToAdd, serialToAdd, selectedBatch);
      if (!res.added) {
        playError();
        onToast('error', 'Stock Restricted', res.reason || `"${prod.name}" is out of stock.`);
        return;
      }
      playBeep();
      resetFastInputs();
      setShowSuggestions(false);
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 50);
    } else {
      if (billingSettings?.restrictZeroStockBilling && !isReturnMode && effectiveStock <= 0) {
        playError();
        onToast('error', 'Stock Restricted', `"${prod.name}" is out of stock (0 ${prod.unit || 'Pcs'}). Zero-stock billing is restricted in Settings.`);
        return;
      }
      // Step-by-Step Mode: populate inputs and move focus to Qty
      setSelectedProduct(prod);
      setFastSearch(prod.name);
      setFastRate(effectiveRate);
      setFastQty(1);
      if (serialToAdd) {
        setFastRemark(`SN: ${serialToAdd}`);
      }
      setShowSuggestions(false);
      setTimeout(() => {
        qtyInputRef.current?.focus();
        qtyInputRef.current?.select();
      }, 50);
    }
  };

  const handleSelectProduct = (prod: Product, scannedSerial?: string, askQuantity: boolean = true) => {
    const rawSearch = fastSearch.trim();
    const cleanCode = rawSearch.replace(/[\s\r\n\t>]+/g, '');
    const serialToAdd = scannedSerial || (cleanCode && (
      cleanCode === prod.barcode?.replace(/[\s\r\n\t>]+/g, '') ||
      (prod.alternateBarcodes || []).some(b => b.replace(/[\s\r\n\t>]+/g, '') === cleanCode)
    ) ? cleanCode : undefined);

    const inStockBatches = getBatchesForProduct(prod.id, !isReturnMode);
    if (inStockBatches.length > 1) {
      setPendingBatchPick({ product: prod, batches: inStockBatches, serial: serialToAdd, askQuantity });
      setShowSuggestions(false);
      return;
    }
    const singleBatch = inStockBatches.length === 1 ? inStockBatches[0] : undefined;
    proceedWithProductAndBatch(prod, serialToAdd, askQuantity, singleBatch);
  };

  const handleQtyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!isQuickSearchAdd) {
        rateInputRef.current?.focus();
        rateInputRef.current?.select();
      } else {
        if (selectedProduct) {
          handleSelectProduct(selectedProduct);
        } else if (matchingProducts.length > 0) {
          handleSelectProduct(matchingProducts[suggestionIndex] || matchingProducts[0]);
        } else {
          barcodeInputRef.current?.focus();
        }
      }
    }
  };

  const handleRateKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedProduct) {
        handleSelectProduct(selectedProduct);
      } else if (matchingProducts.length > 0) {
        handleSelectProduct(matchingProducts[suggestionIndex] || matchingProducts[0]);
      } else {
        barcodeInputRef.current?.focus();
      }
    }
  };

  const handleItemRemarkKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!isQuickSearchAdd) {
        if (selectedProduct) {
          const qtyToAdd = fastQty > 0 ? fastQty : 1;
          const freeQtyToAdd = fastFreeQty > 0 ? fastFreeQty : 0;
          const customProduct = fastRate > 0 && fastRate !== selectedProduct.saleRate
            ? { ...selectedProduct, saleRate: fastRate }
            : selectedProduct;
          const res = addItemByProduct(customProduct, qtyToAdd, 0, 0, freeQtyToAdd, fastRemark.trim());
          if (!res.added) {
            playError();
            onToast('error', 'Stock Restricted', res.reason || `"${selectedProduct.name}" is out of stock.`);
            return;
          }
          if (fastRate > 0 && fastRate !== selectedProduct.saleRate) {
            void handleSyncProductSp(selectedProduct.id, selectedProduct.id, selectedProduct.name, fastRate);
          }
          playBeep();
          resetFastInputs();
          setTimeout(() => {
            barcodeInputRef.current?.focus();
          }, 50);
        } else {
          handleAddFastItem();
        }
      } else {
        if (selectedProduct) {
          handleSelectProduct(selectedProduct);
        } else if (matchingProducts.length > 0) {
          handleSelectProduct(matchingProducts[suggestionIndex] || matchingProducts[0]);
        } else {
          barcodeInputRef.current?.focus();
        }
      }
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showSuggestions && matchingProducts.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSuggestionIndex((prev) => (prev + 1) % matchingProducts.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSuggestionIndex((prev) => (prev - 1 + matchingProducts.length) % matchingProducts.length);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const prod = matchingProducts[suggestionIndex] || matchingProducts[0];
        handleSelectProduct(prod);
        return;
      }
      if (e.key === 'Escape') {
        setShowSuggestions(false);
        return;
      }
    }
  };

  // Wholesale pack multiplier helper (e.g. "Pack of 10" -> 10, "Box of 20" -> 20, "Ream" -> 500)
  const getPackMultiplier = (packText?: string): number => {
    if (!packText) return 1;
    const lower = packText.toLowerCase();
    if (lower.includes('ream')) return 500;
    const match = packText.match(/\b(\d+)\b/);
    if (match) {
      const parsed = parseInt(match[1]);
      if (parsed > 1 && parsed <= 5000) return parsed;
    }
    return 1;
  };

  const handleApplyBoxMultiplier = (multiplier: number) => {
    const packSize = selectedProduct ? getPackMultiplier(selectedProduct.packInfo) : 10;
    const totalQty = multiplier * (packSize > 1 ? packSize : 10);
    setFastQty(totalQty);
    playBeep();
    onToast('info', 'Wholesale Pack Applied', `Set quantity to ${totalQty} (${multiplier} Box/Pack x ${packSize > 1 ? packSize : 10})`);
    qtyInputRef.current?.focus();
    qtyInputRef.current?.select();
  };

  // Fast Barcode Lookup / Add Item
  const handleAddFastItem = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const searchTerm = fastSearch.trim();
    if (!searchTerm) {
      setIsProductPickerOpen(true);
      return;
    }

    if (selectedProduct) {
      const customProduct = fastRate > 0 && fastRate !== selectedProduct.saleRate
        ? { ...selectedProduct, saleRate: fastRate }
        : selectedProduct;
      const res = addItemByProduct(customProduct, fastQty > 0 ? fastQty : 1, 0, 0, fastFreeQty, fastRemark.trim());
      if (!res.added) {
        playError();
        onToast('error', 'Stock Restricted', res.reason || `"${selectedProduct.name}" is out of stock.`);
        return;
      }
      if (fastRate > 0 && fastRate !== selectedProduct.saleRate) {
        void handleSyncProductSp(selectedProduct.id, selectedProduct.id, selectedProduct.name, fastRate);
      }
      playBeep();
      resetFastInputs();
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 50);
      return;
    }

    // Barcode Scan / Exact SKU Lookup (supports primary barcode, comma-delimited barcodes, and alternate serials)
    const cleanSearch = searchTerm.replace(/[\s\r\n\t>]+/g, '').toLowerCase();
    let matchingBarcodes = products.filter(
      p => {
        const barcodes = (p.barcode || '').split(',').map(b => b.trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase());
        const altBarcodes = (p.alternateBarcodes || []).map(b => b.trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase());
        const serials = (p.serialNumbers || []).map(s => s.trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase());
        return barcodes.includes(cleanSearch) || altBarcodes.includes(cleanSearch) || serials.includes(cleanSearch);
      }
    );

    // Direct Dexie fallback if not yet in memory
    if (matchingBarcodes.length === 0) {
      try {
        const localAll = await db.products.toArray();
        const dbMatches = localAll.filter(p => {
          const barcodes = (p.barcode || '').split(',').map(b => b.trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase());
          const altBarcodes = (p.alternateBarcodes || []).map(b => b.trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase());
          return barcodes.includes(cleanSearch) || altBarcodes.includes(cleanSearch);
        });
        if (dbMatches.length > 0) {
          matchingBarcodes = dbMatches;
          useProductStore.setState({ products: localAll });
        }
      } catch (err) {
        console.error('Dexie fallback lookup failed:', err);
      }
    }

    if (matchingBarcodes.length === 1) {
      handleSelectProduct(matchingBarcodes[0], cleanSearch, false);
      return;
    }

    // Exact SKU match
    let matchingSku = products.find(p => p.sku.toLowerCase().trim() === searchTerm.toLowerCase());
    if (!matchingSku) {
      try {
        const localAll = await db.products.toArray();
        matchingSku = localAll.find(p => p.sku.toLowerCase().trim() === searchTerm.toLowerCase());
        if (matchingSku) {
          useProductStore.setState({ products: localAll });
        }
      } catch (err) {}
    }

    if (matchingSku) {
      handleSelectProduct(matchingSku);
      return;
    }

    // Weight/Price-Embedded Scale Barcode (EAN-13) Decode
    if (billingSettings?.scaleBarcodeEnabled !== false) {
      const decodedScale = decodeScaleBarcode(searchTerm, {
        prefixes: parseScalePrefixes(billingSettings?.scaleBarcodePrefixes),
        mode: billingSettings?.scaleBarcodeMode || 'weight_grams',
      });
      if (decodedScale) {
        let scaleProd = findProductForScalePlu(products, decodedScale.pluCode, decodedScale.pluTrimmed);
        if (!scaleProd) {
          try {
            const localAll = await db.products.toArray();
            scaleProd = findProductForScalePlu(localAll, decodedScale.pluCode, decodedScale.pluTrimmed);
            if (scaleProd) {
              useProductStore.setState({ products: localAll });
            }
          } catch {}
        }
        if (scaleProd) {
          const decodedQty = resolveScaleItemQty(scaleProd, decodedScale);
          const res = addItemByProduct(scaleProd, decodedQty, 0, 0, 0, '', cleanSearch);
          if (!res.added) {
            playError();
            onToast('error', 'Stock Restricted', res.reason || `"${scaleProd.name}" is out of stock.`);
            return;
          }
          playBeep();
          resetFastInputs();
          setShowSuggestions(false);
          onToast(
            'success',
            'Scale Barcode Added',
            `${scaleProd.name} • ${decodedQty} ${scaleProd.unit || 'Kg'}`
          );
          setTimeout(() => barcodeInputRef.current?.focus(), 50);
          return;
        }
      }
    }

    // Matching Products from live search suggestions (name/substring match)
    if (matchingProducts.length > 0) {
      const prod = matchingProducts[suggestionIndex] || matchingProducts[0];
      handleSelectProduct(prod);
      return;
    }

    // Ambiguous barcode or unknown product warning
    playError();
    if (matchingBarcodes.length > 1) {
      onToast('info', 'Multiple Barcode Matches', `Barcode "${searchTerm}" matched multiple items. Please select from search picker.`);
      setIsProductPickerOpen(true);
    } else {
      setShowSuggestions(false);
      onToast('error', 'No Result — Add Product First', `"${searchTerm}" is not in the database. Add the product first.`);
      setQuickAddQuery(searchTerm);
    }
  };

  const resetFastInputs = () => {
    setSelectedProduct(null);
    setFastSearch('');
    setFastQty(1);
    setFastFreeQty(0);
    setFastRate(0);
    setFastRemark('');
    barcodeInputRef.current?.focus();
  };

  // Complete & Save Bill Action
  const totalCustomerSavings = useMemo(() => {
    return items.reduce((sum, it) => sum + Math.max(0, (it.mrp - it.unitRate) * it.qty), 0);
  }, [items]);

  const selectedKhataCustomer = useMemo(() => {
    const cleanMob = customerMobile.replace(/\D/g, '');
    const cleanName = customerName.trim().toLowerCase();
    if (!cleanMob && (!cleanName || cleanName === 'cash customer')) return null;
    return (
      customers.find(c => cleanMob && c.mobile?.replace(/\D/g, '') === cleanMob) ||
      customers.find(c => cleanName && c.name.trim().toLowerCase() === cleanName) ||
      null
    );
  }, [customers, customerMobile, customerName]);

  const availableWalletBalance = selectedKhataCustomer?.walletBalance || 0;
  const availableDueBalance = selectedKhataCustomer?.creditBalance || 0;
  const walletAppliedAmount =
    autoApplyWallet && availableWalletBalance > 0
      ? Number(Math.min(availableWalletBalance, totals.netPayable).toFixed(2))
      : 0;

  const loyaltyEnabled = billingSettings.loyaltyEnabled !== false;
  const loyaltyEarnPer = Math.max(1, Number(billingSettings.loyaltyEarnPerAmount || 100));
  const loyaltyPtVal = Math.max(0.1, Number(billingSettings.loyaltyPointValue || 1));
  const loyaltyMinRedeem = Math.max(0, Number(billingSettings.loyaltyMinRedeemPoints ?? 10));
  const loyaltyMaxPct = Math.min(100, Math.max(1, Number(billingSettings.loyaltyMaxRedeemPct ?? 50)));
  const availableLoyaltyPoints = Number(selectedKhataCustomer?.loyaltyPoints || 0);
  const afterWalletPayable = Math.max(0, Number((totals.netPayable - walletAppliedAmount).toFixed(2)));
  const maxLoyaltyDiscountRs = Number((afterWalletPayable * (loyaltyMaxPct / 100)).toFixed(2));
  const loyaltyPointsToRedeem =
    loyaltyEnabled && !isReturnMode && redeemLoyaltyPoints && availableLoyaltyPoints >= loyaltyMinRedeem
      ? Math.min(availableLoyaltyPoints, Math.floor(maxLoyaltyDiscountRs / loyaltyPtVal))
      : 0;
  const loyaltyDiscountAmount = Number((loyaltyPointsToRedeem * loyaltyPtVal).toFixed(2));

  const finalPayableAfterWallet = Math.max(0, Number((afterWalletPayable - loyaltyDiscountAmount).toFixed(2)));
  const pointsEarnedOnBill =
    loyaltyEnabled && !isReturnMode && selectedKhataCustomer
      ? Math.floor(finalPayableAfterWallet / loyaltyEarnPer)
      : 0;

  const effectiveCashPaid =
    cashTenderedInput === '' && onlineTenderedInput === ''
      ? finalPayableAfterWallet
      : Math.max(0, parseFloat(cashTenderedInput) || 0);
  const effectiveOnlinePaid = Math.max(0, parseFloat(onlineTenderedInput) || 0);
  const totalTenderedAmount = effectiveCashPaid + effectiveOnlinePaid;
  const changeReturnAmount = Math.max(0, Number((totalTenderedAmount - finalPayableAfterWallet).toFixed(2)));
  const creditDueAmount = Math.max(0, Number((finalPayableAfterWallet - totalTenderedAmount).toFixed(2)));

  useEffect(() => {
    void loadPromotions();
    void loadRedemptions();
  }, [loadPromotions, loadRedemptions]);

  // Automatic Promotion Evaluation whenever cart items, customer, or promo code change
  useEffect(() => {
    if (isReturnMode) return;
    if (promotions.length === 0 && appliedPromotions.length === 0) return;
    const evalRes = evaluateCartPromotions({
      items,
      products,
      promotions,
      redemptions,
      customerId: selectedKhataCustomer?.id,
      promoCode,
      isInterstate,
    });
    applyEvaluatedPromotions(evalRes);
  }, [
    items,
    products,
    promotions,
    redemptions,
    selectedKhataCustomer?.id,
    promoCode,
    isInterstate,
    isReturnMode,
    appliedPromotions.length,
    applyEvaluatedPromotions,
  ]);

  const resolveInlinePayment = (): {
    mode: 'cash' | 'upi' | 'credit' | 'split';
    paidAmount: number;
    balanceAmount: number;
    cashAmount?: number;
    upiAmount?: number;
  } => {
    if (effectiveCashPaid > 0 && effectiveOnlinePaid > 0) {
      const netCash = Math.max(0, Number((effectiveCashPaid - changeReturnAmount).toFixed(2)));
      return {
        mode: 'split',
        paidAmount: totalTenderedAmount,
        balanceAmount: creditDueAmount > 0.05 ? creditDueAmount : 0,
        cashAmount: netCash,
        upiAmount: effectiveOnlinePaid
      };
    }
    if (effectiveOnlinePaid > 0 && effectiveCashPaid === 0) {
      return {
        mode: creditDueAmount > 0.05 ? 'split' : 'upi',
        paidAmount: effectiveOnlinePaid,
        balanceAmount: creditDueAmount > 0.05 ? creditDueAmount : 0,
        cashAmount: 0,
        upiAmount: effectiveOnlinePaid
      };
    }
    if (creditDueAmount > 0.05) {
      return {
        mode: 'credit',
        paidAmount: effectiveCashPaid,
        balanceAmount: creditDueAmount
      };
    }
    return {
      mode: 'cash',
      paidAmount: effectiveCashPaid,
      balanceAmount: 0
    };
  };

  const validateCustomerForKhataOrWallet = (resolvedMode: string): boolean => {
    const requireAll = billingSettings?.requireCustomerDetails !== false;
    const needsCustomer = requireAll || resolvedMode === 'credit' || (keepChangeInWallet && changeReturnAmount > 0);
    if (!needsCustomer) return true;
    const cleanName = customerName.trim();
    const cleanMobileDigits = customerMobile.replace(/\D/g, '');
    const isValidCustomer =
      cleanName.length >= 2 &&
      cleanName.toLowerCase() !== 'cash customer' &&
      cleanMobileDigits.length >= 10;
    if (!isValidCustomer) {
      playError();
      onToast(
        'error',
        'Customer Details Required',
        resolvedMode === 'credit'
          ? 'Please enter valid Customer Name and 10-digit Mobile to give Khata Credit.'
          : keepChangeInWallet && changeReturnAmount > 0
          ? 'Please enter valid Customer Name and 10-digit Mobile to keep amount in Khata Wallet.'
          : 'Please enter Customer Name and 10-digit Mobile Number before saving this bill.'
      );
      return false;
    }
    return true;
  };

  const handleProcessReturnCart = async (): Promise<boolean> => {
    const cleanName = customerName.trim();
    const cleanMobileDigits = customerMobile.replace(/\D/g, '');
    const hasCustomer = (cleanName.length >= 2 && cleanName.toLowerCase() !== 'cash customer') || cleanMobileDigits.length >= 10;

    if (returnRefundMode === 'wallet') {
      if (cleanName.length < 2 || cleanName.toLowerCase() === 'cash customer' || cleanMobileDigits.length < 10) {
        playError();
        onToast('error', 'Invalid Customer Data', 'Please enter Customer Name and 10-digit Mobile to add refund to Khata Wallet.');
        return false;
      }
    }

    setIsSubmitting(true);
    try {
      for (const item of items) {
        if (!item.id.startsWith('custom_item_') && item.productId) {
          const restoreQty = item.qty + (item.freeQty || 0);
          await adjustStock(item.productId, restoreQty, 'Customer Return (Return Cart)');
          if (item.batchId) {
            await useBatchStore.getState().adjustBatchStock(item.batchId, restoreQty).catch(() => {});
          }
        }
      }

      let resolvedCust = selectedKhataCustomer || null;
      if (!resolvedCust && hasCustomer) {
        resolvedCust = await findOrCreateCustomer(
          cleanName || 'Customer',
          customerMobile.trim(),
          customerGstin.trim() || undefined,
          customerAddress.trim() || undefined
        );
      }

      let settledUdhar = 0;
      let addedWallet = 0;
      if (returnRefundMode === 'wallet' && totals.netPayable > 0 && resolvedCust) {
        const currentUdhar = Math.max(0, resolvedCust.creditBalance || 0);
        settledUdhar = Number(Math.min(currentUdhar, totals.netPayable).toFixed(2));
        addedWallet = Number((totals.netPayable - settledUdhar).toFixed(2));
        await updateCustomer(resolvedCust.id, {
          creditBalance: Number((currentUdhar - settledUdhar).toFixed(2)),
          walletBalance: Number(((resolvedCust.walletBalance || 0) + addedWallet).toFixed(2))
        });
      }

      const savedCreditNote = await recordReturnInvoice({
        items,
        customerName: resolvedCust?.name || cleanName || 'Cash Customer',
        customerMobile: resolvedCust?.mobile || customerMobile.trim(),
        customerId: resolvedCust?.id,
        customerGstin: customerGstin.trim() || resolvedCust?.gstin,
        customerAddress: customerAddress.trim() || resolvedCust?.address,
        refundMode: returnRefundMode,
        subtotal: totals.subtotal,
        taxAmount: totals.totalGst,
        discountAmount: totals.totalDiscount,
        roundOff: totals.roundOff,
        netPayable: totals.netPayable,
        notes: notes.trim() || undefined
      });

      const itemCount = items.length;
      const refundAmt = totals.netPayable;
      clearBill();
      setCashTenderedInput('');
      setOnlineTenderedInput('');
      playCashChime();

      let toastDetail = `Restored stock for ${itemCount} item(s) • Cash Refund: ₹${refundAmt.toFixed(2)} (${savedCreditNote.invoiceNumber})`;
      if (returnRefundMode === 'wallet') {
        if (settledUdhar > 0 && addedWallet > 0) {
          toastDetail = `Restored ${itemCount} item(s) • Settled ₹${settledUdhar.toFixed(2)} Udhar + ₹${addedWallet.toFixed(2)} to Wallet (${savedCreditNote.invoiceNumber})`;
        } else if (settledUdhar > 0) {
          toastDetail = `Restored ${itemCount} item(s) • Settled ₹${settledUdhar.toFixed(2)} Udhar Due (${savedCreditNote.invoiceNumber})`;
        } else {
          toastDetail = `Restored ${itemCount} item(s) • Added ₹${refundAmt.toFixed(2)} to Khata Wallet (${savedCreditNote.invoiceNumber})`;
        }
      }
      onToast('success', 'Return Completed!', toastDetail);
      setTimeout(() => barcodeInputRef.current?.focus(), 150);
      return true;
    } catch (err: any) {
      playError();
      onToast('error', 'Return Failed', err?.message || 'Could not process return.');
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const syncEditedCustomerDetails = async () => {
    const cleanName = customerName.trim();
    const cleanMobile = customerMobile.trim();
    const cleanGstin = customerGstin.trim();
    const cleanAddr = customerAddress.trim();
    if (!cleanName || cleanName.toLowerCase() === 'cash customer') return;
    if (selectedKhataCustomer) {
      const updates: Record<string, string> = {};
      if (cleanName !== selectedKhataCustomer.name) updates.name = cleanName;
      if (cleanMobile && cleanMobile !== (selectedKhataCustomer.mobile || '').trim()) updates.mobile = cleanMobile;
      if (cleanGstin && cleanGstin !== (selectedKhataCustomer.gstin || '').trim()) updates.gstin = cleanGstin;
      if (cleanAddr && cleanAddr !== (selectedKhataCustomer.address || '').trim()) updates.address = cleanAddr;
      if (Object.keys(updates).length > 0) {
        await useCustomerStore.getState().updateCustomer(selectedKhataCustomer.id, updates).catch(() => {});
      }
    } else if (cleanMobile.replace(/\D/g, '').length >= 10) {
      await findOrCreateCustomer(cleanName, cleanMobile, cleanGstin || undefined, cleanAddr || undefined).catch(() => {});
    }
  };

  const handleConfirmSaveBill = async (
    receivedAmount: number,
    shouldPrint: boolean,
    upiRef?: string,
    paymentOverride?: QuickPayPaymentOverride
  ) => {
    if (isSubmitting) return;
    if (items.length === 0) {
      onToast('error', 'Empty Bill', 'Cannot save bill without items.');
      return;
    }
    if (isReturnMode) {
      await handleProcessReturnCart();
      return null;
    }
    const resolved = paymentOverride
      ? {
          mode: paymentOverride.mode,
          paidAmount: paymentOverride.paidAmount,
          balanceAmount: paymentOverride.balanceAmount,
          cashAmount: paymentOverride.cashAmount,
          upiAmount: paymentOverride.upiAmount,
        }
      : resolveInlinePayment();
    if (!validateCustomerForKhataOrWallet(resolved.mode)) return;
    setIsSubmitting(true);



    try {
      await syncEditedCustomerDetails();
      const inv = await createCompletedInvoice({
        customerName: customerName.trim() || 'Cash Customer',
        customerMobile: customerMobile.trim() || '',
        customerGstin: customerGstin.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        invoiceType,
        items: items.map(item => isGstEnabled ? item : {
          ...item,
          taxableAmount: item.totalAmount,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0
        }),
        subtotal: totals.subtotal,
        totalDiscount: totals.totalDiscount,
        totalGst: totals.totalGst,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        freightAmount,
        roundOff: totals.roundOff,
        netPayable: finalPayableAfterWallet,
        paymentMode: resolved.mode,
        cashAmount: resolved.cashAmount,
        upiAmount: resolved.upiAmount,
        walletAdded: keepChangeInWallet && changeReturnAmount > 0 ? changeReturnAmount : undefined,
        walletUsed: walletAppliedAmount > 0 ? walletAppliedAmount : undefined,
        paidAmount: paymentOverride
          ? paymentOverride.paidAmount
          : receivedAmount !== totals.netPayable
          ? receivedAmount
          : resolved.paidAmount,
        balanceAmount: resolved.balanceAmount,
        isInterstate,
        placeOfSupply: shopProfile?.state || 'Madhya Pradesh (23)',
        placeOfSupplyCode: '23',
        reverseCharge: false,
        copyType: 'original',
        challanPurpose: invoiceType === 'delivery_challan' ? challanPurpose : undefined,
        notes,
        appliedPromotions: appliedPromotions.length > 0 ? appliedPromotions : undefined,
        pointsEarned: pointsEarnedOnBill > 0 ? pointsEarnedOnBill : undefined,
        pointsRedeemed: loyaltyPointsToRedeem > 0 ? loyaltyPointsToRedeem : undefined,
        loyaltyDiscount: loyaltyDiscountAmount > 0 ? loyaltyDiscountAmount : undefined,
        idempotencyKey,
        transactionRef: upiRef,
        upiReference: upiRef
      }, shopProfile.invoicePrefix);

      if (selectedKhataCustomer && (pointsEarnedOnBill > 0 || loyaltyPointsToRedeem > 0)) {
        void applyLoyaltyForInvoice({
          customerId: selectedKhataCustomer.id,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          pointsEarned: pointsEarnedOnBill,
          pointsRedeemed: loyaltyPointsToRedeem,
        });
      }
      setRedeemLoyaltyPoints(false);

      if (appliedPromotions.length > 0) {
        void recordRedemptions(
          appliedPromotions.map((ap) => ({
            promotionId: ap.promotionId,
            promotionName: ap.promotionName,
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            customerId: selectedKhataCustomer?.id,
            customerName: inv.customerName,
            discountGiven: ap.discountGiven,
            freeQtyGiven: ap.freeQtyGiven,
            billAmount: inv.netPayable,
          }))
        ).catch((err) => {
          console.warn('[Promotions] Redemption record warning:', err);
        });
      }

      setIsQuickPayOpen(false);
      setCashTenderedInput('');
      setOnlineTenderedInput('');
      setKeepChangeInWallet(false);
      clearBill();
      if (billingSettings?.paymentReminderBannerEnabled === true) {
        setShowPaymentReminderBanner(true);
      }

      playCashChime();
      onToast(
        'success',
        `Invoice #${inv.invoiceNumber} Saved!`,
        changeReturnAmount > 0
          ? `Net: ₹${inv.netPayable.toLocaleString('en-IN')} • Return Change: ₹${changeReturnAmount.toFixed(2)}`
          : `Net Payable: ₹${inv.netPayable.toLocaleString('en-IN')}`
      );

      if (shouldPrint) {
        const printRes = await triggerInvoicePrint(inv, shopProfile, printSettings);
        if (printRes?.method === 'usb') {
          onToast('info', 'Silent USB Print', 'Sent direct to thermal printer with auto-cut');
        }
      }
      setTimeout(() => barcodeInputRef.current?.focus(), 150);
      return inv;
    } catch (err: any) {
      onToast('error', 'Failed to Save Invoice', err.message || 'Server connection error. Cart preserved.');
      return null;
    } finally {
      setIsSubmitting(false);
    }
  };

  // Dedicated Only Save Action: Instant Save to Database & Stock Deduct with Zero Printing & Zero Modals
  const handleOnlySaveBill = async () => {
    if (isSubmitting) return;
    if (items.length === 0) {
      onToast('error', 'Empty Bill', 'Cannot save bill without items.');
      return;
    }
    if (isReturnMode) {
      await handleProcessReturnCart();
      return null;
    }
    const resolved = resolveInlinePayment();
    if (!validateCustomerForKhataOrWallet(resolved.mode)) return;
    setIsSubmitting(true);

    try {
      await syncEditedCustomerDetails();
      const inv = await createCompletedInvoice({
        customerName: customerName.trim() || 'Cash Customer',
        customerMobile: customerMobile.trim() || '',
        customerGstin: customerGstin.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        invoiceType,
        items: items.map(item => isGstEnabled ? item : {
          ...item,
          taxableAmount: item.totalAmount,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0
        }),
        subtotal: totals.subtotal,
        totalDiscount: totals.totalDiscount,
        totalGst: totals.totalGst,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        freightAmount,
        roundOff: totals.roundOff,
        netPayable: finalPayableAfterWallet,
        paymentMode: resolveInlinePayment().mode,
        cashAmount: resolveInlinePayment().cashAmount,
        upiAmount: resolveInlinePayment().upiAmount,
        walletAdded: keepChangeInWallet && changeReturnAmount > 0 ? changeReturnAmount : undefined,
        walletUsed: walletAppliedAmount > 0 ? walletAppliedAmount : undefined,
        paidAmount: resolveInlinePayment().paidAmount,
        balanceAmount: resolveInlinePayment().balanceAmount,
        isInterstate,
        placeOfSupply: shopProfile?.state || 'Madhya Pradesh (23)',
        placeOfSupplyCode: '23',
        reverseCharge: false,
        copyType: 'original',
        challanPurpose: invoiceType === 'delivery_challan' ? challanPurpose : undefined,
        notes,
        pointsEarned: pointsEarnedOnBill > 0 ? pointsEarnedOnBill : undefined,
        pointsRedeemed: loyaltyPointsToRedeem > 0 ? loyaltyPointsToRedeem : undefined,
        loyaltyDiscount: loyaltyDiscountAmount > 0 ? loyaltyDiscountAmount : undefined,
        idempotencyKey,
      }, shopProfile.invoicePrefix);

      if (selectedKhataCustomer && (pointsEarnedOnBill > 0 || loyaltyPointsToRedeem > 0)) {
        void applyLoyaltyForInvoice({
          customerId: selectedKhataCustomer.id,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          pointsEarned: pointsEarnedOnBill,
          pointsRedeemed: loyaltyPointsToRedeem,
        });
      }
      setRedeemLoyaltyPoints(false);

      setCashTenderedInput('');
      setOnlineTenderedInput('');
      setKeepChangeInWallet(false);
      clearBill();
      if (billingSettings?.paymentReminderBannerEnabled === true) {
        setShowPaymentReminderBanner(true);
      }
      playCashChime();
      onToast(
        'success',
        `Bill #${inv.invoiceNumber} Saved!`,
        changeReturnAmount > 0
          ? `Net: ₹${inv.netPayable.toLocaleString('en-IN')} • Return Change: ₹${changeReturnAmount.toFixed(2)}`
          : `Net Payable: ₹${inv.netPayable.toLocaleString('en-IN')}`
      );
      setTimeout(() => barcodeInputRef.current?.focus(), 150);
      return inv;
    } catch (err: any) {
      playError();
      onToast('error', 'Failed to Save Invoice', err.message || 'Cart preserved.');
      return null;
    } finally {
      setIsSubmitting(false);
    }
  };

  // Fast 1-Tap Save Action for Mobile Bottom Bar (No Print, Save & Print, or WhatsApp Share)
  const handleFastSaveBill = async ({ shouldPrint, shareWhatsApp }: { shouldPrint: boolean; shareWhatsApp?: boolean }) => {
    if (isSubmitting) return;
    if (items.length === 0) {
      onToast('error', 'Empty Bill', 'Cannot save bill without items.');
      return;
    }
    if (!validateCustomerForKhataOrWallet('cash')) return;
    setIsSubmitting(true);

    try {
      await syncEditedCustomerDetails();
      const inv = await createCompletedInvoice({
        customerName: customerName.trim() || 'Cash Customer',
        customerMobile: customerMobile.trim() || '',
        customerGstin: customerGstin.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        invoiceType,
        items: items.map(item => isGstEnabled ? item : {
          ...item,
          taxableAmount: item.totalAmount,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0
        }),
        subtotal: totals.subtotal,
        totalDiscount: totals.totalDiscount,
        totalGst: totals.totalGst,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        freightAmount,
        roundOff: totals.roundOff,
        netPayable: finalPayableAfterWallet,
        paymentMode: 'cash',
        walletUsed: walletAppliedAmount > 0 ? walletAppliedAmount : undefined,
        paidAmount: finalPayableAfterWallet,
        balanceAmount: 0,
        isInterstate,
        placeOfSupply: shopProfile?.state || 'Madhya Pradesh (23)',
        placeOfSupplyCode: '23',
        reverseCharge: false,
        copyType: 'original',
        challanPurpose: invoiceType === 'delivery_challan' ? challanPurpose : undefined,
        notes,
        appliedPromotions: appliedPromotions.length > 0 ? appliedPromotions : undefined,
        pointsEarned: pointsEarnedOnBill > 0 ? pointsEarnedOnBill : undefined,
        pointsRedeemed: loyaltyPointsToRedeem > 0 ? loyaltyPointsToRedeem : undefined,
        loyaltyDiscount: loyaltyDiscountAmount > 0 ? loyaltyDiscountAmount : undefined,
        idempotencyKey,
      }, shopProfile.invoicePrefix);

      if (selectedKhataCustomer && (pointsEarnedOnBill > 0 || loyaltyPointsToRedeem > 0)) {
        void applyLoyaltyForInvoice({
          customerId: selectedKhataCustomer.id,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          pointsEarned: pointsEarnedOnBill,
          pointsRedeemed: loyaltyPointsToRedeem,
        });
      }
      setRedeemLoyaltyPoints(false);

      if (appliedPromotions.length > 0) {
        void recordRedemptions(
          appliedPromotions.map((ap) => ({
            promotionId: ap.promotionId,
            promotionName: ap.promotionName,
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            customerId: selectedKhataCustomer?.id,
            customerName: inv.customerName,
            discountGiven: ap.discountGiven,
            freeQtyGiven: ap.freeQtyGiven,
            billAmount: inv.netPayable,
          }))
        ).catch((err) => {
          console.warn('[Promotions] Redemption record warning:', err);
        });
      }

      clearBill();
      if (billingSettings?.paymentReminderBannerEnabled === true) {
        setShowPaymentReminderBanner(true);
      }
      playCashChime();

      if (shouldPrint) {
        triggerInvoicePrint(inv, shopProfile, printSettings);
        onToast('success', `Bill #${inv.invoiceNumber} Saved & Printed!`, `Total: ₹${inv.netPayable.toLocaleString('en-IN')}`);
      } else if (shareWhatsApp) {
        await dispatchWhatsAppReceipt({
          invoice: inv,
          shop: shopProfile,
          settings: billingSettings,
          printSettings,
          onToast
        });
      } else {
        onToast('success', `Bill #${inv.invoiceNumber} Saved!`, `Net Payable: ₹${inv.netPayable.toLocaleString('en-IN')}`);
      }
      setTimeout(() => barcodeInputRef.current?.focus(), 150);
    } catch (err: any) {
      playError();
      onToast('error', 'Failed to Save Invoice', err.message || 'Cart preserved.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenNewBill = () => {
    clearBill();
    setTimeout(() => {
      barcodeInputRef.current?.focus();
      barcodeInputRef.current?.select();
    }, 100);
  };

  const handleConfirmNewBillRemark = (enteredRemark: string) => {
    setNotes(enteredRemark);
    if (enteredRemark) {
      onToast('info', 'Bill Remark Set', `Remark: "${enteredRemark}"`);
    }
    setTimeout(() => {
      barcodeInputRef.current?.focus();
      barcodeInputRef.current?.select();
    }, 100);
  };

  // Keyboard Shortcuts inside Billing Section
  useKeyboardShortcuts({
    onF2_NewBill: () => {
      handleOpenNewBill();
    },
    onF3_AddCustomer: () => {
      setIsAddCustomerModalOpen(true);
    },
    onF4_SearchProduct: () => {
      setIsProductPickerOpen(true);
    },
    onF6_ToggleGst: () => {
      const nextType = invoiceType === 'gst' ? 'simple' : 'gst';
      setInvoiceType(nextType);
      onToast('info', `GST ${nextType === 'gst' ? 'ON (Tax Bill)' : 'OFF (Estimate Bill)'}`, 'Invoice mode changed');
    },
    onF7_SaveOnly: () => {
      if (items.length > 0) {
        handleOnlySaveBill();
      } else {
        onToast('info', 'Cart is Empty', 'Add items before saving.');
      }
    },
    onF7_ToggleInterstate: () => {
      if (invoiceType === 'gst') {
        setIsInterstate(!isInterstate);
        onToast('info', !isInterstate ? 'Interstate IGST Active' : 'Local CGST+SGST Active', 'Tax updated');
      }
    },
    onF8_QuickPay: () => {
      if (items.length > 0) {
        setIsQuickPayOpen(true);
      } else {
        onToast('info', 'Cart is Empty', 'Add items before proceeding to settlement.');
      }
    },
    onF9_SaveAndPrint: () => {
      if (items.length > 0) {
        handleConfirmSaveBill(totals.netPayable, true);
      } else {
        onToast('info', 'Cart is Empty', 'Add items before printing.');
      }
    },
    onF10_HoldDraft: () => {
      setIsHoldDraftsOpen(true);
    },
    onF11_ClearBill: () => {
      if (items.length > 0) {
        clearBill();
        onToast('info', 'Bill Cleared', 'Cart has been emptied.');
      }
    },
    onEscape: () => {
      setIsCustomerDropdownOpen(false);
      setShowSuggestions(false);
    }
  });

  const { isMobile, isDenseLaptop } = useDeviceTier();

  // 100% Plug & Play Hardware USB / Bluetooth Barcode Gun Listener
  useBarcodeGun({
    onScan: (scannedCode) => {
      const cleanCode = scannedCode.trim().replace(/[\s\r\n\t>]+/g, '');
      const lower = cleanCode.toLowerCase();

      // Instant match across barcode, serial numbers, SKU, and name
      const match = products.find(
        (p) => p.isActive && (
          (p.barcode && p.barcode.trim() === cleanCode) ||
          (p.barcode && p.barcode.toLowerCase().split(',').map(s => s.trim()).includes(lower)) ||
          (p.alternateBarcodes && p.alternateBarcodes.some(b => b.trim().toLowerCase() === lower)) ||
          p.sku.toLowerCase() === lower ||
          p.name.toLowerCase() === lower
        )
      );

      if (match) {
        handleSelectProduct(match, cleanCode, false);
      } else {
        playError();
        onToast('error', 'Barcode Not Found', `No active product found for "${cleanCode}"`);
      }
    },
    enabled: isActiveTab && !isMobile && !isQuickPayOpen && !isHoldDraftsOpen && !isNewBillModalOpen
  });

  const paymentReminderBannerEl =
    billingSettings?.paymentReminderBannerEnabled === true && showPaymentReminderBanner ? (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="payment-reminder-alert-title"
        className="fixed inset-0 z-[100] bg-[#7F1D1D]/95 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <div className="w-full max-w-lg rounded-2xl bg-white border-2 border-[#DC2626] shadow-2xl overflow-hidden">
          <div className="bg-[#DC2626] px-5 py-4 flex items-center justify-between text-white">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-6 h-6 text-white shrink-0" />
              <h2 id="payment-reminder-alert-title" className="text-lg font-bold tracking-tight">
                Payment Pending Alert
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowPaymentReminderBanner(false)}
              aria-label="Dismiss payment alert"
              className="p-1.5 rounded-lg hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-5 bg-[#FEF2F2]">
            <p className="text-base md:text-lg font-semibold text-[#7F1D1D] leading-relaxed text-center">
              {billingSettings.paymentReminderMessage?.trim() ||
                'Gentle Reminder: Your payment is pending. Please clear the remaining balance at your convenience.'}
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => {
                setShowPaymentReminderBanner(false);
                setTimeout(() => barcodeInputRef.current?.focus(), 50);
              }}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-base font-bold cursor-pointer transition-colors"
            >
              Continue Billing
            </button>
          </div>
        </div>
      </div>
    ) : null;

  if (isMobile) {
    return (
      <div className="font-sans text-[#172B4D]">
        {paymentReminderBannerEl}
        <Suspense fallback={
          <div className="flex items-center justify-center min-h-[350px] text-xs font-bold text-[#64748B]">
            <div className="w-5 h-5 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mr-2" />
            Loading mobile billing counter...
          </div>
        }>
          <MobileBillingView
            onToast={onToast}
            onOpenQuickPay={() => setIsQuickPayOpen(true)}
            onOpenNewBill={handleOpenNewBill}
            onFastSaveBill={handleFastSaveBill}
            isSubmitting={isSubmitting}
            totals={totals}
            isOnline={isOnline}
            isSupabaseConnected={isSupabaseConnected}
          />
        </Suspense>

        {/* Modals */}
        <QuickPayModal
          isOpen={isQuickPayOpen}
          onClose={() => setIsQuickPayOpen(false)}
          netPayable={finalPayableAfterWallet}
          paymentMode={paymentMode}
          onSelectPaymentMode={setPaymentMode}
          onConfirmPayment={handleConfirmSaveBill}
          isSubmitting={isSubmitting}
          items={items}
          totals={totals}
          customerName={customerName}
          customerMobile={customerMobile}
          shopUpiId={shopProfile.upiId}
          shopName={shopProfile.shopName}
          invoiceType={invoiceType}
          notes={notes}
          onNotesChange={setNotes}
        />

        <NewBillRemarkModal
          isOpen={isNewBillModalOpen}
          onClose={() => setIsNewBillModalOpen(false)}
          initialRemark={notes}
          onConfirm={handleConfirmNewBillRemark}
        />

        <AddQuickProductModal
        isOpen={isQuickAddModalOpen}
        onClose={() => setIsQuickAddModalOpen(false)}
        onToast={onToast}
        onAdded={() => {
          setTimeout(() => {
            barcodeInputRef.current?.focus();
          }, 50);
        }}
      />

      <HoldDraftsModal
          isOpen={isHoldDraftsOpen}
          onClose={() => setIsHoldDraftsOpen(false)}
          onToast={onToast}
        />
      </div>
    );
  }

  const layoutProps: BillingLayoutProps = {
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
    loyaltyPointsToRedeem, loyaltyDiscountAmount, pointsEarnedOnBill, finalPayableAfterWallet, cashTenderedInput,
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
    handleApplyBoxMultiplier, getPackMultiplier, removeItem, clearBill: handleClearBillAndReset,
    setIsProductPickerOpen, setFreightAmount, handleBillDiscountPctChange,
    handleBillDiscountAmountChange, setPromoCode, setAutoApplyWallet, setRedeemLoyaltyPoints,
    setKeepChangeInWallet, settleDueWithWallet, setReturnRefundMode,
    setCashTenderedInput, setOnlineTenderedInput, setPaymentMode, selectAllOnTap,
    handleOnlySaveBill, handleConfirmSaveBill, setIsHoldDraftsOpen, setIsQuickPayOpen,
    onToast, playBeep, playError,
  };

  return (
    <>
      {paymentReminderBannerEl}
      {billingTheme === 'compact' ? (
        <CompactBillingLayout {...layoutProps} />
      ) : (
        <ClassicBillingLayout {...layoutProps} />
      )}

            {/* Modals */}
      <ProductPickerModal
        isOpen={isProductPickerOpen}
        onClose={() => setIsProductPickerOpen(false)}
        products={products}
        onSelectProduct={handleSelectProduct}
        onOpenAddProduct={() => {
          setIsProductPickerOpen(false);
          setQuickAddQuery(fastSearch.trim());
        }}
        initialSearch={fastSearch}
      />

      <QuickAddProductModal
        isOpen={quickAddQuery !== null}
        initialQuery={quickAddQuery || ''}
        onClose={() => setQuickAddQuery(null)}
        onToast={onToast}
        onProductCreated={(created) => {
          const res = addItemByProduct(created, 1);
          if (res.added) {
            playBeep();
            resetFastInputs();
            setShowSuggestions(false);
            onToast('success', 'Added to Bill', `"${created.name}" added to active bill.`);
          } else {
            onToast('info', 'Product Saved', res.reason || `"${created.name}" saved.`);
          }
          setTimeout(() => {
            barcodeInputRef.current?.focus();
          }, 50);
        }}
      />

      <AddQuickProductModal
        isOpen={isQuickAddModalOpen}
        onClose={() => setIsQuickAddModalOpen(false)}
        onToast={onToast}
        onAdded={() => {
          setTimeout(() => {
            barcodeInputRef.current?.focus();
          }, 50);
        }}
      />

      <HoldDraftsModal
        isOpen={isHoldDraftsOpen}
        onClose={() => setIsHoldDraftsOpen(false)}
        onToast={onToast}
      />

      <QuickPayModal
        isOpen={isQuickPayOpen}
        onClose={() => setIsQuickPayOpen(false)}
        netPayable={totals.netPayable}
        paymentMode={paymentMode}
        onSelectPaymentMode={setPaymentMode}
        onConfirmPayment={handleConfirmSaveBill}
        isSubmitting={isSubmitting}
        items={items}
        totals={totals}
        customerName={customerName}
        customerMobile={customerMobile}
        shopUpiId={shopProfile.upiId}
        shopName={shopProfile.shopName}
        invoiceType={invoiceType}
        notes={notes}
        onNotesChange={setNotes}
      />

      <NewBillRemarkModal
        isOpen={isNewBillModalOpen}
        onClose={() => setIsNewBillModalOpen(false)}
        initialRemark={notes}
        onConfirm={handleConfirmNewBillRemark}
      />

      <AddCustomerModal
        isOpen={isAddCustomerModalOpen}
        onClose={() => setIsAddCustomerModalOpen(false)}
        initialName={customerName}
        onCustomerCreated={(cust) => {
          handleSelectCustomer(cust);
          onToast('success', `Client "${cust.name}" Saved!`, 'Added to client directory and selected.');
        }}
      />

      {/* Compact Bottom Status & Shortcut Bar (Matches Reference) */}
      <div className="hidden md:flex items-center justify-between px-1 pt-0.5 text-[11px] text-[#64748B] shrink-0">
        <div className={`flex items-center gap-1.5 font-medium ${isReturnMode ? 'text-[#B91C1C] font-semibold' : ''}`}>
          <Info className={`w-3.5 h-3.5 ${isReturnMode ? 'text-[#DC2626]' : 'text-[#2161E8]'}`} />
          <span>
            {isSubmitting
              ? 'Saving bill...'
              : isReturnMode
              ? 'Return Mode Active — Items added will restore stock & issue refund...'
              : items.length > 0
              ? `${items.length} item(s) in active bill — Ready to settle...`
              : 'Ready for Billing...'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F1F5F9] border border-[#D8E1EC] text-[#0F172A] text-[11px] font-bold"
            title={`Active User: ${currentUser?.name || currentUser?.email || 'Admin'} (${currentUser?.role || 'admin'})`}
          >
            <User className="w-3 h-3 text-[#2161E8]" />
            <span className="truncate max-w-[140px]">{currentUser?.name || currentUser?.email || 'Admin'}</span>
          </div>
          <button
            type="button"
            onClick={() => setIsShortcutsDrawerOpen(true)}
            className="flex items-center gap-1.5 text-[#64748B] hover:text-[#2161E8] transition-colors cursor-pointer font-medium"
            title="Click to open all POS Hotkeys & Actions"
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>F7: Save | F9: Print | F4: Search</span>
          </button>
        </div>
      </div>

      {/* Slide-Over Drawer for POS Shortcuts & Actions */}
      {isShortcutsDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] transition-opacity"
            onClick={() => setIsShortcutsDrawerOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative w-80 sm:w-96 bg-white h-full shadow-2xl flex flex-col z-10 border-l border-[#D8E1EC] animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
                  <Keyboard className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-[#0F172A] uppercase tracking-wide">POS Hotkeys & Actions</h3>
                  <p className="text-[10px] text-[#64748B]">Click or press physical keyboard key</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsShortcutsDrawerOpen(false)}
                className="w-7 h-7 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Connection & Catalog Status Banner */}
            <div className="px-4 py-2.5 bg-[#F1F5F9] border-b border-[#E2E8F0] flex items-center justify-between text-[11px] font-mono">
              <div className="flex items-center gap-2">
                {isOnline && isSupabaseConnected ? (
                  <span className="flex items-center gap-1.5 text-[#15803D] font-bold">
                    <span className="w-2 h-2 rounded-full bg-[#15803D] animate-pulse"></span>
                    <Wifi className="w-3.5 h-3.5" /> Supabase Online
                  </span>
                ) : isOnline ? (
                  <span className="flex items-center gap-1.5 text-[#B45309] font-bold">
                    <span className="w-2 h-2 rounded-full bg-[#B45309]"></span>
                    <Wifi className="w-3.5 h-3.5" /> Local Cache
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-[#B91C1C] font-bold">
                    <span className="w-2 h-2 rounded-full bg-[#B91C1C]"></span>
                    <WifiOff className="w-3.5 h-3.5" /> Offline
                  </span>
                )}
              </div>
              <span className="text-[#2563EB] font-bold">{products.length} Items</span>
            </div>

            {/* Hotkeys Action List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              <div
                onClick={() => {
                  handleOpenNewBill();
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-blue-50/70 border border-[#E2E8F0] hover:border-blue-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-mono font-bold text-xs shadow-xs">F2</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-blue-700">New Bill</span>
                </div>
                <span className="text-[10px] text-slate-400">Fresh cart</span>
              </div>

              <div
                onClick={() => {
                  setIsAddCustomerModalOpen(true);
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] hover:border-slate-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-slate-700 text-white font-mono font-bold text-xs shadow-xs">F3</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-slate-900">+ Add Client</span>
                </div>
                <span className="text-[10px] text-slate-400">Customer info</span>
              </div>

              <div
                onClick={() => {
                  setIsProductPickerOpen(true);
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] hover:border-slate-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-slate-700 text-white font-mono font-bold text-xs shadow-xs">F4</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-slate-900">Search Catalog</span>
                </div>
                <span className="text-[10px] text-slate-400">Browse items</span>
              </div>

              <div
                onClick={() => {
                  setInvoiceType(invoiceType === 'gst' ? 'simple' : 'gst');
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-emerald-50/70 border border-[#E2E8F0] hover:border-emerald-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className={`px-2 py-0.5 rounded font-mono font-bold text-xs shadow-xs ${isGstEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-600 text-white'}`}>F6</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-emerald-700">GST Mode</span>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isGstEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                  {isGstEnabled ? 'ON' : 'OFF'}
                </span>
              </div>

              <div
                onClick={() => {
                  handleOnlySaveBill();
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-emerald-50/70 border border-[#E2E8F0] hover:border-emerald-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono font-bold text-xs shadow-xs">F7</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-emerald-700">Only Save</span>
                </div>
                <span className="text-[10px] text-slate-400">Save without print</span>
              </div>

              <div
                onClick={() => {
                  setIsQuickPayOpen(true);
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-emerald-50/70 border border-[#E2E8F0] hover:border-emerald-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono font-bold text-xs shadow-xs">F8</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-emerald-700">Quick Settle</span>
                </div>
                <span className="text-[10px] text-slate-400">Cash / UPI</span>
              </div>

              <div
                onClick={() => {
                  handleConfirmSaveBill(totals.netPayable, true);
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-amber-50/70 border border-[#E2E8F0] hover:border-amber-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-amber-500 text-white font-mono font-bold text-xs shadow-xs">F9</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-amber-700">Print Bill</span>
                </div>
                <span className="text-[10px] text-amber-700 font-semibold">{paperFormatLabel}</span>
              </div>

              <div
                onClick={() => {
                  setIsHoldDraftsOpen(true);
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-rose-50/70 border border-[#E2E8F0] hover:border-rose-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono font-bold text-xs shadow-xs">F10</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-rose-700">Hold Draft</span>
                </div>
                <span className="text-[10px] text-slate-400">Park bill</span>
              </div>

              <div
                onClick={() => {
                  clearBill();
                  setIsShortcutsDrawerOpen(false);
                }}
                className="p-2.5 bg-[#F8FAFC] hover:bg-rose-50/70 border border-[#E2E8F0] hover:border-rose-300 rounded-xl flex items-center justify-between cursor-pointer transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono font-bold text-xs shadow-xs">F11</span>
                  <span className="text-xs font-bold text-[#172B4D] group-hover:text-rose-700">Clear Bill</span>
                </div>
                <span className="text-[10px] text-slate-400">Empty cart</span>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-3 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-2">
              <div className="text-[10px] text-[#64748B] text-center leading-relaxed">
                💡 <span className="font-semibold text-[#172B4D]">Pro-Tip:</span> Pressing F2–F11 directly on your physical keyboard works anytime without opening this panel.
              </div>
              {typeof window !== 'undefined' && !window.electronAPI?.isElectron && (
                <button
                  type="button"
                  onClick={() => setPendingDesktopDownload('windows')}
                  className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Windows App (.exe) for 0-Click Print</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Batch Picker Modal when product has multiple MRP batches */}
      <BatchPickerModal
        product={pendingBatchPick?.product || null}
        batches={pendingBatchPick?.batches || []}
        onClose={() => {
          setPendingBatchPick(null);
          setTimeout(() => barcodeInputRef.current?.focus(), 50);
        }}
        onSelect={(batch) => {
          if (!pendingBatchPick) return;
          const { product, serial, askQuantity } = pendingBatchPick;
          setPendingBatchPick(null);
          proceedWithProductAndBatch(product, serial, askQuantity, batch);
        }}
      />

      {/* Quantity Picker Modal on Search / Barcode Scan */}
      <QuantityPickerModal
        product={pendingQtyProduct?.product || null}
        serialNumber={pendingQtyProduct?.serial}
        onClose={() => {
          setPendingQtyProduct(null);
          setTimeout(() => barcodeInputRef.current?.focus(), 50);
        }}
        onConfirm={(prod, qty, _unit, serial) => {
          const freeQtyToAdd = fastFreeQty > 0 ? fastFreeQty : 0;
          const remarkToAdd = fastRemark.trim();
          const res = addItemByProduct(prod, qty, 0, 0, freeQtyToAdd, remarkToAdd, serial, (pendingQtyProduct as any)?.batch);
          if (!res.added) {
            playError();
            onToast('error', 'Stock Restricted', res.reason || `"${prod.name}" is out of stock.`);
            return;
          }
          playBeep();
          resetFastInputs();
          setPendingQtyProduct(null);
          setTimeout(() => barcodeInputRef.current?.focus(), 50);
        }}
      />

      {/* Chillar / Loose Kg Weight Picker Modal */}
      {pendingKgProduct && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DFE6F1] w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-[#10213F] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">{pendingKgProduct.product.name}</h3>
                <p className="text-[11px] text-blue-200 font-mono mt-0.5">
                  Rate: ₹{pendingKgProduct.product.saleRate.toFixed(2)} / {pendingKgProduct.product.unit} · Stock: {pendingKgProduct.product.stockQty} {pendingKgProduct.product.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingKgProduct(null)}
                className="p-1 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                confirmKgProductAdd(parseFloat(kgInput) || 0);
              }}
              className="p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-[#172B4D] mb-1.5">
                  Enter Quantity ({pendingKgProduct.product.unit})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    autoFocus
                    min={0.01}
                    step="0.01"
                    value={kgInput}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setKgInput(e.target.value)}
                    className="flex-1 h-11 px-3 bg-white border-2 border-[#2161E8] rounded-xl text-lg font-black font-mono text-[#15294D] focus:outline-none"
                    placeholder={`e.g. 12 or 0.5`}
                  />
                  <div className="px-3 h-11 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1] flex items-center font-mono font-bold text-sm text-[#15803D]">
                    ₹{((parseFloat(kgInput) || 0) * pendingKgProduct.product.saleRate).toFixed(2)}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider mb-2">
                  Quick Select ({pendingKgProduct.product.unit})
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[0.25, 0.5, 1, 2, 5, 10, 12, 15, 25, 30].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => confirmKgProductAdd(w)}
                      className="py-2 rounded-lg bg-[#F0F6FF] hover:bg-[#2161E8] text-[#15294D] hover:text-white border border-[#DBEAFE] text-xs font-extrabold font-mono transition-colors cursor-pointer"
                    >
                      {w} {pendingKgProduct.product.unit}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setPendingKgProduct(null)}
                  className="px-4 py-2 rounded-xl border border-[#DFE6F1] text-xs font-bold text-[#64748B] hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#2161E8] hover:bg-[#174FC5] text-white text-xs font-extrabold cursor-pointer"
                >
                  Add to Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DesktopDownloadGateModal
        target={pendingDesktopDownload}
        onClose={() => setPendingDesktopDownload(null)}
      />
    </>
  );
};
