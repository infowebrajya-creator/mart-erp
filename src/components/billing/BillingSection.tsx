import React, { useState, useRef, useEffect, useMemo, Suspense, lazy } from 'react';
import { 
  Search, Plus, Trash2, ShoppingBag, ShoppingCart, User, Phone, FileText, StickyNote,
  Save, AlertTriangle, Wifi, WifiOff, CheckCircle2, Printer, Download,
  IndianRupee, QrCode, Keyboard, X, RotateCcw, ScanBarcode, Zap, Info, Truck
} from 'lucide-react';
import { WINDOWS_EXE_URL } from '../../utils/constants';
import { useBillingStore } from '../../store/useBillingStore';
import { useProductStore } from '../../store/useProductStore';
import { useSalesStore } from '../../store/useSalesStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useCustomerStore } from '../../store/useCustomerStore';
import { useAuthStore } from '../../store/useAuthStore';
import { calculateInvoiceTotals } from '../../lib/taxCalculator';
import { ProductPickerModal } from './ProductPickerModal';
import { QuickAddProductModal } from './QuickAddProductModal';
import { AddQuickProductModal } from './AddQuickProductModal';
import { HoldDraftsModal } from './HoldDraftsModal';
import { QuickPayModal } from './QuickPayModal';
import { AddCustomerModal } from './AddCustomerModal';
import { NewBillRemarkModal } from './NewBillRemarkModal';
import { useDeviceTier } from '../../utils/useDeviceTier';
import { useBarcodeGun } from '../../hooks/useBarcodeGun';
const MobileBillingView = lazy(() => import('./MobileBillingView').then(m => ({ default: m.MobileBillingView })));
import { KeyboardBadge } from '../common/KeyboardBadge';
import type { Product, Invoice, InvoiceType, Customer } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { triggerA5Print, triggerInvoicePrint, openWhatsAppReceipt } from '../../lib/print';
import { dispatchWhatsAppReceipt } from '../../lib/whatsappDispatcher';
import { getSupabaseClient } from '../../lib/supabase';
import { useKeyboardShortcuts } from '../../utils/keyboard';
import { playBeep, playError, playCashChime } from '../../utils/audio';
import { db } from '../../lib/db';

interface BillingSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  onOpenAddProductModal: () => void;
}

export const BillingSection: React.FC<BillingSectionProps> = ({ onToast, onOpenAddProductModal }) => {
  const { 
    customerName, customerMobile, customerGstin, customerAddress, invoiceType,
    items, paymentMode, paidAmount, billDiscountAmount, billDiscountPct, freightAmount, isInterstate, notes, idempotencyKey,
    setCustomerInfo, setInvoiceType, setPaymentMode, setBillDiscountAmount, setBillDiscountPct, setFreightAmount, setIsInterstate, setNotes,
    addItemByProduct, updateItemQty, updateItemFreeQty, updateItemRate, updateItemRemark,
    updateItemSchemeDiscount, updateItemAddlDiscount, removeItem, clearBill,
    restoreActiveCartFromIndexedDB,
    isReturnMode, carts, activeCartId, switchCart, addNewCart, closeCart
  } = useBillingStore();

  const { products, isLoading: isCatalogLoading, loadProducts, updateProduct, adjustStock } = useProductStore();
  const { customers, findOrCreateCustomer, updateCustomer } = useCustomerStore();
  const { createCompletedInvoice } = useSalesStore();
  const { shopProfile, printSettings, billingSettings } = useSettingsStore();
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
  const [isAddCustomerModalOpen, setIsAddCustomerModalOpen] = useState(false);
  const [selectedCustomerIndex, setSelectedCustomerIndex] = useState(-1);
  const customerContainerRef = useRef<HTMLDivElement>(null);

  // Connection Status
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSupabaseConnected, setIsSupabaseConnected] = useState<boolean>(false);

  // Modals state
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [isQuickAddModalOpen, setIsQuickAddModalOpen] = useState(false);
  const [quickAddQuery, setQuickAddQuery] = useState<string | null>(null);
  const [cashTenderedInput, setCashTenderedInput] = useState<string>('');
  const [onlineTenderedInput, setOnlineTenderedInput] = useState<string>('');
  const [keepChangeInWallet, setKeepChangeInWallet] = useState<boolean>(false);
  const [autoApplyWallet, setAutoApplyWallet] = useState<boolean>(true);
  const [returnRefundMode, setReturnRefundMode] = useState<'cash' | 'wallet'>('cash');
  const [isHoldDraftsOpen, setIsHoldDraftsOpen] = useState(false);
  const [isQuickPayOpen, setIsQuickPayOpen] = useState(false);
  const [isNewBillModalOpen, setIsNewBillModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [challanPurpose, setChallanPurpose] = useState<'job_work' | 'godown_transfer' | 'approval' | 'others'>('approval');
  const [isShortcutsDrawerOpen, setIsShortcutsDrawerOpen] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const remarkInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const cashInputRef = useRef<HTMLInputElement>(null);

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

  const handleSelectCustomer = (cust: Customer) => {
    setCustomerInfo(cust.name, cust.mobile || '', cust.gstin || '', cust.address || '');
    setIsCustomerDropdownOpen(false);
    setSelectedCustomerIndex(-1);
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
    const rawTerm = fastSearch.trim().toLowerCase();
    if (!rawTerm) return [];
    const cleanTerm = rawTerm.replace(/[\s\r\n\t>]+/g, '');
    return products.filter(p => {
      const pBarcode = (p.barcode || '').trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase();
      const altBarcodes = (p.alternateBarcodes || []).map(b => b.trim().toLowerCase());
      const serials = (p.serialNumbers || []).map(s => s.trim().toLowerCase());
      return (
        p.name.toLowerCase().includes(rawTerm) ||
        p.sku.toLowerCase().includes(rawTerm) ||
        (pBarcode && (pBarcode.includes(cleanTerm) || cleanTerm.includes(pBarcode))) ||
        altBarcodes.some(b => b.includes(cleanTerm) || cleanTerm.includes(b)) ||
        serials.some(s => s.includes(cleanTerm) || cleanTerm.includes(s))
      );
    }).slice(0, 15);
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

  const handleSelectProduct = (prod: Product, scannedSerial?: string) => {
    const rawSearch = fastSearch.trim();
    const cleanCode = rawSearch.replace(/[\s\r\n\t>]+/g, '');
    const serialToAdd = scannedSerial || (cleanCode && (
      cleanCode === prod.barcode?.replace(/[\s\r\n\t>]+/g, '') ||
      (prod.alternateBarcodes || []).some(b => b.replace(/[\s\r\n\t>]+/g, '') === cleanCode)
    ) ? cleanCode : undefined);

    if (isQuickSearchAdd) {
      // Instant Mode: Qty, Free, Rate, and Remark are purely optional
      const qtyToAdd = fastQty > 0 ? fastQty : 1;
      const freeQtyToAdd = fastFreeQty > 0 ? fastFreeQty : 0;
      const remarkToAdd = fastRemark.trim();

      const res = addItemByProduct(prod, qtyToAdd, 0, 0, freeQtyToAdd, remarkToAdd, serialToAdd);
      if (!res.added) {
        playError();
        onToast('error', 'Stock Restricted', res.reason || `"${prod.name}" is out of stock.`);
        return;
      }
      playBeep();
      resetFastInputs();
      setShowSuggestions(false);
      onToast('success', 'Product Added', `Added ${qtyToAdd > 1 ? `${qtyToAdd}x ` : ''}"${prod.name}"${serialToAdd ? ` (SN: ${serialToAdd})` : ''} to bill.`);
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 50);
    } else {
      if (billingSettings?.restrictZeroStockBilling && prod.stockQty <= 0) {
        playError();
        onToast('error', 'Stock Restricted', `"${prod.name}" is out of stock (0 ${prod.unit || 'Pcs'}). Zero-stock billing is restricted in Settings.`);
        return;
      }
      // Step-by-Step Mode: populate inputs and move focus to Qty
      setSelectedProduct(prod);
      setFastSearch(prod.name);
      setFastRate(prod.saleRate);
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
      if (!isQuickSearchAdd) {
        itemRemarkInputRef.current?.focus();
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
          onToast('success', 'Product Added', `Added ${qtyToAdd > 1 ? `${qtyToAdd}x ` : ''}"${selectedProduct.name}" to bill.`);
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
      onToast('success', 'Product Added', `Added "${selectedProduct.name}" to bill.`);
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
      handleSelectProduct(matchingBarcodes[0], cleanSearch);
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
  const walletAppliedAmount =
    autoApplyWallet && availableWalletBalance > 0
      ? Number(Math.min(availableWalletBalance, totals.netPayable).toFixed(2))
      : 0;
  const finalPayableAfterWallet = Math.max(0, Number((totals.netPayable - walletAppliedAmount).toFixed(2)));

  const effectiveCashPaid =
    cashTenderedInput === '' && onlineTenderedInput === ''
      ? finalPayableAfterWallet
      : Math.max(0, parseFloat(cashTenderedInput) || 0);
  const effectiveOnlinePaid = Math.max(0, parseFloat(onlineTenderedInput) || 0);
  const totalTenderedAmount = effectiveCashPaid + effectiveOnlinePaid;
  const changeReturnAmount = Math.max(0, Number((totalTenderedAmount - finalPayableAfterWallet).toFixed(2)));
  const creditDueAmount = Math.max(0, Number((finalPayableAfterWallet - totalTenderedAmount).toFixed(2)));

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
        balanceAmount: 0,
        cashAmount: netCash,
        upiAmount: effectiveOnlinePaid
      };
    }
    if (effectiveOnlinePaid > 0 && effectiveCashPaid === 0) {
      return {
        mode: 'upi',
        paidAmount: effectiveOnlinePaid,
        balanceAmount: 0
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
    const needsCustomer = resolvedMode === 'credit' || (keepChangeInWallet && changeReturnAmount > 0);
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
        'Invalid Customer Data',
        resolvedMode === 'credit'
          ? 'Please enter valid Customer Name and 10-digit Mobile to give Khata Credit.'
          : 'Please enter valid Customer Name and 10-digit Mobile to keep amount in Khata Wallet.'
      );
      return false;
    }
    return true;
  };

  const handleProcessReturnCart = async (): Promise<boolean> => {
    if (returnRefundMode === 'wallet') {
      const cleanName = customerName.trim();
      const cleanMobileDigits = customerMobile.replace(/\D/g, '');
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
        }
      }

      if (returnRefundMode === 'wallet' && totals.netPayable > 0) {
        const cust = await findOrCreateCustomer(customerName.trim(), customerMobile.trim(), customerGstin.trim() || undefined, customerAddress.trim() || undefined);
        if (cust) {
          await updateCustomer(cust.id, {
            walletBalance: Number(((cust.walletBalance || 0) + totals.netPayable).toFixed(2))
          });
        }
      }

      const itemCount = items.length;
      const refundAmt = totals.netPayable;
      clearBill();
      setCashTenderedInput('');
      setOnlineTenderedInput('');
      playCashChime();
      onToast(
        'success',
        'Return Completed!',
        returnRefundMode === 'wallet'
          ? `Restored stock for ${itemCount} item(s) • Added ₹${refundAmt.toFixed(2)} to Khata Wallet.`
          : `Restored stock for ${itemCount} item(s) • Cash Refund: ₹${refundAmt.toFixed(2)}`
      );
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

  const handleConfirmSaveBill = async (receivedAmount: number, shouldPrint: boolean, upiRef?: string) => {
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
        paidAmount: receivedAmount !== totals.netPayable ? receivedAmount : resolved.paidAmount,
        balanceAmount: resolved.balanceAmount,
        isInterstate,
        placeOfSupply: shopProfile?.state || 'Madhya Pradesh (23)',
        placeOfSupplyCode: '23',
        reverseCharge: false,
        copyType: 'original',
        challanPurpose: invoiceType === 'delivery_challan' ? challanPurpose : undefined,
        notes,
        idempotencyKey,
        transactionRef: upiRef,
        upiReference: upiRef
      }, shopProfile.invoicePrefix);

      setIsQuickPayOpen(false);
      setCashTenderedInput('');
      setOnlineTenderedInput('');
      setKeepChangeInWallet(false);
      clearBill();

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
        idempotencyKey,
      }, shopProfile.invoicePrefix);

      setCashTenderedInput('');
      setOnlineTenderedInput('');
      setKeepChangeInWallet(false);
      clearBill();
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
    setIsSubmitting(true);

    try {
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
        netPayable: totals.netPayable,
        paymentMode: 'cash',
        paidAmount: totals.netPayable,
        balanceAmount: 0,
        isInterstate,
        placeOfSupply: shopProfile?.state || 'Madhya Pradesh (23)',
        placeOfSupplyCode: '23',
        reverseCharge: false,
        copyType: 'original',
        challanPurpose: invoiceType === 'delivery_challan' ? challanPurpose : undefined,
        notes,
        idempotencyKey,
      }, shopProfile.invoicePrefix);

      clearBill();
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
        handleSelectProduct(match, cleanCode);
      } else {
        playError();
        onToast('error', 'Barcode Not Found', `No active product found for "${cleanCode}"`);
      }
    },
    enabled: !isMobile && !isQuickPayOpen && !isHoldDraftsOpen && !isNewBillModalOpen
  });

  if (isMobile) {
    return (
      <div className="font-sans text-[#172B4D]">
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
            totals={totals}
            isOnline={isOnline}
            isSupabaseConnected={isSupabaseConnected}
          />
        </Suspense>

        {/* Modals */}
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

  return (
    <div className={`flex flex-col ${isDenseLaptop ? 'h-[calc(100vh-5.4rem)] gap-2' : 'h-[calc(100vh-6rem)] gap-2.5'} text-[#15294D] transition-colors ${
      isReturnMode ? 'bg-red-50/80 p-2 rounded-[10px] border-2 border-red-300' : ''
    }`}>
      {/* Multiple Billing Carts Tab Bar */}
      {billingSettings?.enableMultipleBillingCarts !== false && (
      <div className="flex items-center gap-2 overflow-x-auto shrink-0 pb-0.5">
        {carts.map((cart) => {
          const isActive = cart.id === activeCartId;
          const count = isActive ? items.length : cart.items.length;
          const displayCustomer = isActive ? customerName : cart.customerName;
          const isRet = Boolean(cart.isReturn);
          return (
            <div
              key={cart.id}
              onClick={() => switchCart(cart.id)}
              className={`group flex items-center gap-2 px-3.5 py-2 rounded-[8px] border text-[13px] font-semibold cursor-pointer transition-colors shrink-0 select-none ${
                isActive
                  ? isRet
                    ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                    : 'bg-[#2161E8] text-white border-[#2161E8]'
                  : isRet
                  ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FCA5A5] hover:bg-[#FECACA]'
                  : 'bg-white text-[#15294D] border-[#DFE6F1] hover:bg-[#F3F6FC]'
              }`}
            >
              {isRet ? (
                <RotateCcw className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#DC2626]'}`} />
              ) : (
                <ShoppingCart className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#15294D]'}`} />
              )}
              <span>{displayCustomer ? `${cart.label} (${displayCustomer})` : cart.label}</span>
              {count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[11px] tabular-nums font-semibold ${
                  isRet
                    ? isActive
                      ? 'bg-white text-[#B91C1C]'
                      : 'bg-[#DC2626] text-white'
                    : isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-[#E8F0FF] text-[#2161E8]'
                }`}>
                  {count}
                </span>
              )}
              {carts.length > 1 && !isRet && (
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
          className="px-3.5 py-2 rounded-[8px] bg-white hover:bg-[#E8F0FF] border border-[#DFE6F1] text-[#2161E8] text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          title="Open another billing cart"
        >
          <Plus className="w-4 h-4 text-[#2161E8]" />
          New Cart
        </button>
      </div>
      )}

      {/* Customer Info & Bill Type Row */}
      <div className={`grid grid-cols-12 gap-2 rounded-[10px] p-2.5 shrink-0 items-center transition-colors ${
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
                  {cust.creditBalance > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                      Khata: ₹{cust.creditBalance.toFixed(2)}
                    </span>
                  )}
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

        {/* Mobile Number */}
        <div className={`col-span-2 h-9 flex items-center gap-2 border rounded-[7px] px-2.5 ${
          isReturnMode
            ? 'bg-white border-red-200 focus-within:border-[#DC2626] focus-within:ring-1 focus-within:ring-[#DC2626]'
            : 'bg-white border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-1 focus-within:ring-[#2161E8]'
        }`}>
          <Phone className={`w-4 h-4 shrink-0 ${isReturnMode ? 'text-[#DC2626]' : 'text-[#2161E8]'}`} />
          <input
            type="text"
            placeholder="Mobile (10 Digits)..."
            value={customerMobile}
            onChange={(e) => setCustomerInfo(customerName, e.target.value, customerGstin, customerAddress)}
            className="w-full bg-transparent text-[13px] text-[#15294D] placeholder-[#64748B] focus:outline-none tabular-nums"
          />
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

      {/* Prominent Barcode / Search Fast Add Form - Reference Proportions (50/8/8/9/14/10) */}
      <form onSubmit={handleAddFastItem} className={`grid grid-cols-12 lg:grid-cols-[minmax(0,50fr)_minmax(0,8fr)_minmax(0,8fr)_minmax(0,9fr)_minmax(0,14fr)_minmax(0,10fr)] gap-2 border rounded-[10px] p-2.5 items-center shrink-0 transition-colors ${
        isReturnMode ? 'bg-red-100/80 border-2 border-[#EF4444]' : 'bg-white border-[#DFE6F1]'
      }`}>
        <div className="col-span-6 lg:col-span-1 relative">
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
            <div className="absolute left-0 w-[680px] max-w-[90vw] top-full mt-2 bg-white border-2 border-[#FCA5A5] rounded-2xl shadow-2xl z-50 p-5 flex items-center justify-between gap-4">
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
              min={1}
              value={fastQty}
              onChange={(e) => setFastQty(parseInt(e.target.value) || 1)}
              onKeyDown={handleQtyKeyDown}
              onFocus={(e) => e.target.select()}
              className="w-full bg-transparent text-[13px] tabular-nums text-[#15294D] font-semibold focus:outline-none"
            />
          </div>
          {/* Wholesale Box / Pack Quick Switcher */}
          {selectedProduct && (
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
            onFocus={(e) => e.target.select()}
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
            onFocus={(e) => e.target.select()}
            className="w-full bg-transparent text-[13px] tabular-nums text-[#15294D] font-semibold focus:outline-none"
          />
        </div>

        {/* Optional Item Remark Input */}
        <div className="col-span-2 lg:col-span-1 h-11 flex items-center gap-1.5 bg-white border border-[#DFE6F1] focus-within:border-[#2161E8] focus-within:ring-2 focus-within:ring-[#2161E8]/20 rounded-[7px] px-2.5 py-1 transition-all">
          <input
            ref={itemRemarkInputRef}
            type="text"
            placeholder="REMARK..."
            value={fastRemark}
            onChange={(e) => setFastRemark(e.target.value)}
            onKeyDown={handleItemRemarkKeyDown}
            className="w-full bg-transparent text-[13px] font-medium text-[#15294D] focus:outline-none placeholder:text-[#64748B]"
            title="Optional item remark (e.g. 10th EM, Damaged, Sample)"
          />
        </div>

        <div className="col-span-1">
          <button
            type="submit"
            className={`w-full h-11 text-white rounded-[8px] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              isReturnMode ? 'bg-[#DC2626] hover:bg-[#B91C1C]' : 'bg-[#2161E8] hover:bg-[#174FC5]'
            }`}
          >
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
      </form>

      {/* Main Billing Split: Dense Product Table & Right Totals Panel */}
      <div className="grid grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Left Marg ERP Dense Product Entry Table */}
        <div className={`col-span-9 rounded-[10px] overflow-hidden flex flex-col transition-colors ${
          isReturnMode ? 'bg-red-50/40 border-2 border-red-300' : 'bg-white border border-[#DFE6F1]'
        }`}>
          <div className={`px-3.5 py-2.5 border-b flex items-center justify-between ${
            isReturnMode ? 'bg-[#DC2626] border-[#B91C1C]' : 'bg-[#10213F] border-[#0B1830]'
          }`}>
            <h3 className="text-[13px] font-semibold text-white uppercase tracking-wider flex items-center gap-2">
              {isReturnMode ? (
                <RotateCcw className="w-4 h-4 text-white" />
              ) : (
                <ShoppingBag className="w-4 h-4 text-[#E5AD45]" />
              )}
              {isReturnMode ? `Return Items Table (${items.length} Items)` : `Product Entry Table (${items.length} Items)`}
            </h3>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsQuickAddModalOpen(true)}
                className={`px-3 py-1 rounded-[7px] text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isReturnMode
                    ? 'bg-white hover:bg-red-50 text-[#B91C1C] border border-red-200'
                    : 'bg-[#0B1830] hover:bg-[#192F56] text-white border border-white/15'
                }`}
                title="Add unidentified / unlisted item directly to bill"
              >
                <Zap className={`w-3.5 h-3.5 ${isReturnMode ? 'text-[#B91C1C]' : 'text-[#E5AD45]'}`} /> Quick Add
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

          <div className="flex-1 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className={`font-semibold border-b sticky top-0 uppercase tracking-wider text-[12px] ${
                isReturnMode
                  ? 'bg-red-100 text-[#7F1D1D] border-red-300'
                  : 'bg-[#F8FAFC] text-[#15294D] border-[#DFE6F1]'
              }`}>
                <tr>
                  <th className="py-2.5 px-3 text-center w-10">S.</th>
                  <th className="py-2.5 px-3">Product Description</th>
                  <th className="py-2.5 px-2 text-center w-20">Pack</th>
                  <th className="py-2.5 px-2 text-center w-28">Remark</th>
                  <th className="py-2.5 px-2 text-center w-24">Qty.</th>
                  <th className="py-2.5 px-2 text-center w-20">Free</th>
                  <th className="py-2.5 px-2 text-right w-28">Rate (₹)</th>
                  <th className="py-2.5 px-2 text-right w-20">MRP</th>
                  <th className="py-2.5 px-2 text-center w-16" title="Discount %">%</th>
                  <th className="py-2.5 px-3 text-right w-32">Amount (₹)</th>
                  <th className="py-2.5 px-2 text-center w-10">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-16 text-center text-[#64748B]">
                      <div className={`w-16 h-16 rounded-full mx-auto mb-3 flex items-center justify-center ${
                        isReturnMode ? 'bg-red-100 text-[#DC2626]' : 'bg-[#E8F0FF] text-[#2161E8]'
                      }`}>
                        {isReturnMode ? <RotateCcw className="w-7 h-7" /> : <ShoppingCart className="w-7 h-7" />}
                      </div>
                      <div className={`font-semibold text-[15px] ${isReturnMode ? 'text-[#991B1B]' : 'text-[#15294D]'}`}>
                        {isReturnMode ? 'No return items added' : 'No items in bill'}
                      </div>
                      <div className={`text-[12px] mt-1 ${isReturnMode ? 'text-[#B91C1C]/80' : 'text-[#64748B]'}`}>
                        Scan barcode or press F4 to search product catalog
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsProductPickerOpen(true)}
                        className={`mt-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[7px] border text-[12px] font-semibold cursor-pointer transition-colors ${
                          isReturnMode
                            ? 'bg-white border-red-300 text-[#B91C1C] hover:bg-red-50'
                            : 'bg-[#F8FAFC] border-[#DFE6F1] text-[#15294D] hover:bg-[#E8F0FF] hover:text-[#2161E8]'
                        }`}
                      >
                        <span className="px-1.5 py-0.5 rounded bg-[#E8F0FF] text-[#2161E8] font-mono text-[11px] font-bold">F4</span>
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
                        {/* Serial Number */}
                        <td className="py-3 px-3 text-center font-mono font-bold text-sm text-[#475569]">{index + 1}</td>
                        
                        {/* Product Name & Qty Remaining */}
                        <td className="py-3 px-3">
                          <div className="font-extrabold text-sm text-[#0F172A] leading-snug">{item.productName}</div>
                          {(() => {
                            const liveProd = products.find(p => p.id === item.productId);
                            const baseStock = liveProd ? liveProd.stockQty : item.availableStock;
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
                                {item.serialNumber && (
                                  <span className="bg-blue-50 text-blue-700 font-extrabold text-[10px] px-1.5 py-0.5 rounded border border-blue-200 shadow-2xs">
                                    SN: {item.serialNumber}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* Pack */}
                        <td className="py-3 px-2 text-center font-mono font-bold text-xs text-[#334155]">{item.pack}</td>

                        {/* Remark (Optional - Editable) */}
                        <td className="py-3 px-2 text-center">
                          <input
                            type="text"
                            placeholder="-"
                            value={item.remark || ''}
                            onChange={(e) => updateItemRemark(item.id, e.target.value)}
                            className="w-24 h-9 px-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-center text-[#1E293B] text-xs font-semibold shadow-2xs focus:border-[#2563EB] focus:outline-none placeholder:text-[#94A3B8]"
                            title="Optional item remark (prints on invoice)"
                          />
                        </td>

                        {/* Quantity (Editable) */}
                        <td className="py-3 px-2 text-center font-mono">
                          <input
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) => {
                              const nextQty = parseInt(e.target.value) || 1;
                              const ok = updateItemQty(item.id, nextQty);
                              if (!ok) {
                                playError();
                                onToast('error', 'Stock Limit Reached', `Only ${item.availableStock} ${item.unit} available in stock.`);
                              }
                            }}
                            className="w-18 h-9 px-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-center text-[#15803D] text-base font-black font-mono shadow-2xs focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none"
                          />
                        </td>

                        {/* Free Quantity (Editable) */}
                        <td className="py-3 px-2 text-center font-mono">
                          <input
                            type="number"
                            min={0}
                            value={item.freeQty}
                            onChange={(e) => {
                              const nextFree = parseInt(e.target.value) || 0;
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
                          <input
                            type="number"
                            step="0.01"
                            disabled={!canEditPrice}
                            value={item.unitRate}
                            onChange={(e) => updateItemRate(item.id, parseFloat(e.target.value) || 0)}
                            onBlur={(e) => void handleSyncProductSp(item.id, item.productId, item.productName, parseFloat(e.target.value) || 0)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            title={!canEditPrice ? 'Price editing disabled for your role' : billingSettings?.updateSpFromSalesCart ? 'Editing SP will also update master product SP' : 'Selling rate for this bill'}
                            className="w-24 h-9 px-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#0F172A] text-base font-black font-mono shadow-2xs focus:border-[#2563EB] focus:outline-none disabled:bg-slate-100 disabled:text-[#64748B] disabled:cursor-not-allowed"
                          />
                        </td>

                        {/* MRP (Snapshot) */}
                        <td className="py-3 px-2 text-right font-mono font-bold text-xs text-[#64748B]">₹{item.mrp}</td>

                        {/* Addl Disc % (Editable) */}
                        <td className="py-3 px-2 text-center font-mono">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!canGiveDiscount}
                            value={item.addlDiscountPct}
                            onChange={(e) => updateItemAddlDiscount(item.id, parseFloat(e.target.value) || 0)}
                            title={!canGiveDiscount ? 'Discount editing disabled for your role' : 'Additional discount %'}
                            className="w-14 h-9 px-1 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-center text-[#B45309] text-sm font-black font-mono shadow-2xs focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none disabled:bg-slate-100 disabled:text-[#64748B] disabled:cursor-not-allowed"
                          />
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

        {/* Right Totals Panel */}
        <div className={`col-span-3 rounded-[10px] overflow-hidden flex flex-col justify-between transition-colors ${
          isReturnMode ? 'bg-red-50/50 border-2 border-red-300' : 'bg-white border border-[#DFE6F1]'
        }`}>
          <div>
            <div className={`px-3.5 py-2.5 flex items-center justify-between border-b ${
              isReturnMode ? 'bg-[#991B1B] border-[#7F1D1D]' : 'bg-[#10213F] border-[#0B1830]'
            }`}>
              <h3 className="text-[13px] font-semibold text-white uppercase tracking-wider flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#E5AD45]" />
                {isReturnMode ? 'Return Summary' : 'Bill Summary'}
              </h3>
              <button
                type="button"
                onClick={() => setInvoiceType(invoiceType === 'gst' ? 'simple' : 'gst')}
                className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                  isGstEnabled
                    ? 'bg-[#159B55] text-white border-[#159B55] hover:bg-[#128347]'
                    : 'bg-[#0B1830] text-white/90 border-white/20 hover:bg-[#192F56]'
                }`}
                title={isGstEnabled ? 'Click to turn GST OFF' : 'Click to turn GST ON'}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isGstEnabled ? 'bg-white' : 'bg-slate-400'}`}></span>
                <span>{isGstEnabled ? 'GST: ON' : 'GST: OFF'}</span>
              </button>
            </div>

            <div className="p-3.5 space-y-2 text-[13px]">
              <div className="flex justify-between items-center text-[#64748B]">
                <span className="font-medium text-[#15294D]">{isGstEnabled ? 'Taxable Subtotal:' : 'Item Subtotal:'}</span>
                <span className="text-[#15294D] tabular-nums font-semibold">₹{totals.subtotal.toFixed(2)}</span>
              </div>

              {totals.totalDiscount > 0 && (
                <div className="flex justify-between items-center text-[#15803D]">
                  <span className="font-semibold">Total Discount:</span>
                  <span className="font-mono font-bold text-sm">- ₹{totals.totalDiscount.toFixed(2)}</span>
                </div>
              )}

              {totalCustomerSavings > 0 && (
                <div className="flex justify-between items-center text-[#15803D] text-xs font-bold">
                  <span>Customer Savings (MRP − SP):</span>
                  <span className="font-mono font-black">₹{totalCustomerSavings.toFixed(2)}</span>
                </div>
              )}

              {isGstEnabled ? (
                isInterstate ? (
                  <div className="flex justify-between items-center text-[#475569]">
                    <span className="font-medium">IGST Total:</span>
                    <span className="text-[#0F172A] font-mono font-bold text-sm">₹{totals.igstTotal.toFixed(2)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between items-center text-[#475569]">
                      <span className="font-medium">CGST:</span>
                      <span className="text-[#0F172A] font-mono font-bold text-sm">₹{totals.cgstTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-[#475569]">
                      <span className="font-medium">SGST:</span>
                      <span className="text-[#0F172A] font-mono font-bold text-sm">₹{totals.sgstTotal.toFixed(2)}</span>
                    </div>
                  </>
                )
              ) : (
                <div className="flex justify-between items-center text-[#94A3B8] italic py-0.5">
                  <span className="text-xs">GST (Tax Amount):</span>
                  <span className="font-mono font-bold text-xs bg-gray-100 text-[#64748B] px-2 py-0.5 rounded border border-gray-200">
                    OFF (₹0.00)
                  </span>
                </div>
              )}

              {/* Editable Freight Amount */}
              <div className="flex justify-between items-center text-[#475569]">
                <span className="font-medium">Freight / Delivery:</span>
                <input
                  type="number"
                  min={0}
                  value={freightAmount || ''}
                  onChange={(e) => setFreightAmount(parseFloat(e.target.value) || 0)}
                  className="w-20 h-8 px-2 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#0F172A] text-sm font-mono font-bold focus:border-[#2563EB] focus:outline-none"
                  placeholder="0"
                />
              </div>

              {/* Editable Bill Level Final Discount: Dual % and ₹ */}
              <div className="space-y-1.5 py-0.5">
                <div className="flex justify-between items-center text-[#475569]">
                  <div className="flex flex-col">
                    <span className="font-semibold text-sm text-[#172B4D]">Final Discount:</span>
                    <span className="text-[10px] text-[#64748B]">
                      {billDiscountPct > 0 ? `${billDiscountPct}% applied` : 'Enter in % or ₹'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {/* % input */}
                    <div className="relative flex items-center" title="Final Discount in %">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        value={billDiscountPct > 0 ? billDiscountPct : ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          handleBillDiscountPctChange(val === '' ? 0 : (parseFloat(val) || 0));
                        }}
                        className="w-16 h-8 pl-1.5 pr-5 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#15803D] text-sm font-mono font-black focus:border-[#2563EB] focus:outline-none"
                        placeholder="0"
                      />
                      <span className="absolute right-1.5 text-xs font-bold text-[#64748B] pointer-events-none select-none">%</span>
                    </div>

                    {/* ₹ input */}
                    <div className="relative flex items-center" title="Discount Amount in ₹">
                      <span className="absolute left-1.5 text-xs font-bold text-[#64748B] pointer-events-none select-none">₹</span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={billDiscountAmount > 0 ? billDiscountAmount : ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          handleBillDiscountAmountChange(val === '' ? 0 : (parseFloat(val) || 0));
                        }}
                        className="w-20 h-8 pl-4 pr-1.5 py-1 bg-white border-2 border-[#CBD5E1] rounded-lg text-right text-[#15803D] text-sm font-mono font-black focus:border-[#2563EB] focus:outline-none"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center text-[#64748B] pt-1 border-t border-dashed border-[#DFE6F1]">
                <span className="font-medium text-[#15294D]">Round Off:</span>
                <span className="text-[#15294D] tabular-nums font-semibold">{totals.roundOff >= 0 ? '+' : ''}₹{totals.roundOff.toFixed(2)}</span>
              </div>
            </div>

            {/* Rule 46(e) Statutory B2C Alert for Bills >= ₹50,000 */}
            {totals.netPayable >= 50000 && !customerGstin && (!customerAddress || !customerName || customerName.trim().toLowerCase() === 'cash customer') && (
              <div className="mx-3.5 p-2.5 bg-amber-50 border border-amber-300 rounded-[8px] text-amber-900 text-xs my-1.5 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-[11px] leading-tight">
                  <span className="font-semibold">GST Rule 46(e) Compliance Alert:</span> For unregistered supplies of ₹50,000 or more, recording Customer Name, Delivery Address, and State is mandatory on the Tax Invoice.
                </div>
              </div>
            )}

            {/* Wallet Balance Auto-Deduction Row (when Khata customer has Wallet balance) */}
            {availableWalletBalance > 0 && (
              <div className="mx-3.5 p-2.5 bg-[#E8F0FF] border border-[#C7DAFF] rounded-[8px] space-y-1 text-xs mb-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-semibold text-[#15294D]">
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

            {/* Grand Net Payable / Return Refund Highlight */}
            <div className={`mx-3.5 p-3 border rounded-[8px] text-center my-2 ${
              isReturnMode ? 'bg-red-100 border-red-400' : 'bg-[#E8F0FF] border-[#C7DAFF]'
            }`}>
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${
                isReturnMode ? 'text-[#991B1B]' : 'text-[#15294D]'
              }`}>
                {isReturnMode
                  ? 'Total Return Refund'
                  : walletAppliedAmount > 0
                  ? 'Net Payable (After Wallet)'
                  : 'Net Payable Grand Total'}
              </span>
              <div className={`text-[32px] xl:text-[34px] font-bold tabular-nums mt-0.5 leading-tight tracking-tight ${
                isReturnMode ? 'text-[#DC2626]' : 'text-[#10213F]'
              }`}>
                {formatCurrency(isReturnMode ? totals.netPayable : finalPayableAfterWallet)}
              </div>
            </div>

            {/* Real-time Wholesale Margin & Profit Indicator */}
            {items.length > 0 && (
              <div className="mx-3.5 flex items-center justify-between px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-[7px] text-[12px] mb-2">
                <span className="font-semibold text-emerald-800">Est. Profit Margin:</span>
                <span className="tabular-nums font-bold text-emerald-700">
                  +₹{cartGrossProfit.toFixed(0)} ({cartMarginPct.toFixed(1)}%)
                </span>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="px-3.5 pb-3.5 space-y-2 pt-2 border-t border-[#DFE6F1]">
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
            {/* ── EDITABLE CASH + ONLINE PAYMENT BOX (WITH AUTO CHANGE & CREDIT) ── */}
            <div className="border border-[#DFE6F1] rounded-[8px] overflow-hidden bg-white">
              <div className="px-3 py-1.5 bg-[#10213F] text-white flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                <span>Customer Payment</span>
                {(cashTenderedInput !== '' || onlineTenderedInput !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setCashTenderedInput('');
                      setOnlineTenderedInput('');
                      setPaymentMode('cash');
                    }}
                    className="text-[10px] font-semibold text-blue-200 hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div className="p-2.5 space-y-2">

              {/* Cash Row */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCashTenderedInput(String(finalPayableAfterWallet));
                    setOnlineTenderedInput('0');
                    setPaymentMode('cash');
                  }}
                  className="text-xs font-extrabold text-[#15803D] hover:underline cursor-pointer shrink-0 flex items-center gap-1"
                  title="Click to fill full amount in Cash (Ctrl+Z)"
                >
                  <span>Cash (₹)</span>
                  <span className="text-[9px] font-mono text-[#64748B] font-bold">(Ctrl+Z)</span>
                </button>
                <input
                  ref={cashInputRef}
                  type="number"
                  step="0.01"
                  min={0}
                  disabled={items.length === 0}
                  value={cashTenderedInput}
                  onChange={(e) => {
                    setCashTenderedInput(e.target.value);
                    if (onlineTenderedInput === '') setOnlineTenderedInput('0');
                  }}
                  placeholder={items.length > 0 ? finalPayableAfterWallet.toFixed(0) : '0'}
                  className="w-28 h-8 px-2.5 bg-white border-2 border-[#CBD5E1] rounded-lg text-right font-mono font-black text-sm text-[#15803D] focus:border-[#2563EB] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              {/* Online / UPI Row */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOnlineTenderedInput(String(finalPayableAfterWallet));
                    setCashTenderedInput('0');
                    setPaymentMode('upi');
                  }}
                  className="text-xs font-extrabold text-[#6D28D9] hover:underline cursor-pointer shrink-0"
                  title="Click to fill full amount in Online / UPI"
                >
                  Online / UPI (₹)
                </button>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  disabled={items.length === 0}
                  value={onlineTenderedInput}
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
                    {changeReturnAmount > 0 ? (keepChangeInWallet ? 'Wallet Deposit' : 'Change (Return to Customer)') : 'Change'}
                  </span>
                  <span className={`font-black ${changeReturnAmount > 0 ? 'text-[#15803D] text-sm' : 'text-[#64748B]'}`}>
                    ₹{changeReturnAmount.toFixed(2)}
                  </span>
                </div>
                {changeReturnAmount > 0 && (
                  <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] cursor-pointer font-sans">
                    <span className="text-[11px] font-bold text-[#1E3A8A]">
                      Keep ₹{changeReturnAmount.toFixed(2)} in Khata Wallet
                    </span>
                    <input
                      type="checkbox"
                      checked={keepChangeInWallet}
                      onChange={(e) => setKeepChangeInWallet(e.target.checked)}
                      className="w-4 h-4 rounded border-[#93C5FD] text-[#2563EB] cursor-pointer"
                    />
                  </label>
                )}
                <div className="flex items-center justify-between px-2">
                  <span className="font-sans font-semibold text-[#64748B]">Credit (Khata)</span>
                  <span className={`font-bold tabular-nums ${creditDueAmount > 0 ? 'text-[#E5484D]' : 'text-[#15294D]'}`}>
                    ₹{creditDueAmount.toFixed(2)}
                  </span>
                </div>
              </div>
              </div>
            </div>

            {/* ONLY SAVE Button - High Visibility for Fast Retail Checkout */}
            <button
              type="button"
              onClick={handleOnlySaveBill}
              disabled={items.length === 0 || isSubmitting}
              className="w-full py-2.5 bg-[#159B55] hover:bg-[#128347] disabled:opacity-50 text-white rounded-[8px] text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              title="Save bill directly without printing [F7]"
            >
              <Save className="w-4 h-4" /> Only Save [F7]
            </button>

            <button
              type="button"
              onClick={() => handleConfirmSaveBill(totals.netPayable, true)}
              disabled={items.length === 0 || isSubmitting}
              className="w-full py-2.5 bg-[#2161E8] hover:bg-[#174FC5] disabled:opacity-50 text-white rounded-[8px] text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              title={`Save bill and print paper receipt [F9]`}
            >
              <Printer className="w-4 h-4" /> Save & Print {paperFormatLabel} [F9]
            </button>

            {billingSettings?.showQuickSettleButton === true && (
              <button
                type="button"
                onClick={() => setIsQuickPayOpen(true)}
                disabled={items.length === 0 || isSubmitting}
                className="w-full py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.99] disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer hover:shadow-md"
              >
                <CheckCircle2 className="w-4 h-4" /> Quick Settle [F8]
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsHoldDraftsOpen(true)}
              className="w-full py-2 bg-white hover:bg-[#F8FAFC] text-[#172B4D] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors border-2 border-[#D8E1EC] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#B45309]" /> Hold Draft [F10]
            </button>
            </>
            )}
          </div>
        </div>
      </div>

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
                <a
                  href={WINDOWS_EXE_URL}
                  className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Windows App (.exe) for 0-Click Print</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
