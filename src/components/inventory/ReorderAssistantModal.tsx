import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  PackageCheck, Send, Download, Printer, Trash2, Plus, Search,
  Phone, Building2, RotateCcw, AlertTriangle, Save, CheckCircle2, EyeOff, ArrowLeft, Package, Edit3
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { GstRate, Product, PurchaseOrder, PurchaseOrderItem, ShopProfile, Supplier } from '../../types';
import { formatCurrency, matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';

interface ReorderItem {
  product: Product;
  orderQty: number;
  freeQty: number;
  mrp: number;
  hsnCode: string;
  purchaseRate: number;
  discountMode: 'pct' | 'flat';
  discountValue: number;
  gstRate: GstRate;
}

interface ReorderAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  shopProfile: ShopProfile;
  initialVendor?: Supplier | null;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const PO_COUNTER_KEY = 'webrajya_po_counter';

function readNextPoNumber(): number {
  try {
    const raw = localStorage.getItem(PO_COUNTER_KEY);
    const num = raw ? parseInt(raw, 10) : 1;
    return Number.isFinite(num) && num >= 1 ? num : 1;
  } catch {
    return 1;
  }
}

function savePoCounter(nextNum: number): void {
  try {
    localStorage.setItem(PO_COUNTER_KEY, String(Math.max(1, nextNum)));
  } catch {
    // Ignore storage errors
  }
}

function calcLineTotals(item: ReorderItem, isTaxHidden = false) {
  const gross = Number(item.orderQty || 0) * Number(item.purchaseRate || 0);
  const discAmt =
    item.discountMode === 'pct'
      ? (gross * Math.min(100, Math.max(0, Number(item.discountValue || 0)))) / 100
      : Math.min(gross, Math.max(0, Number(item.discountValue || 0)));
  const taxable = Math.max(0, gross - discAmt);
  const gstAmt = isTaxHidden ? 0 : taxable * (Number(item.gstRate || 0) / 100);
  const total = Math.round((taxable + gstAmt) * 100) / 100;
  return { taxable, gstAmt, discAmt, total };
}

function productToReorderItem(prod: Product, defaultQty = 1): ReorderItem {
  return {
    product: prod,
    orderQty: defaultQty,
    freeQty: 0,
    mrp: Number(prod.mrp || 0),
    hsnCode: prod.hsnCode || '',
    purchaseRate: Number(prod.purchaseRate || 0),
    discountMode: 'pct',
    discountValue: 0,
    gstRate: (prod.gstRate ?? 0) as GstRate,
  };
}

export const ReorderAssistantModal: React.FC<ReorderAssistantModalProps> = ({
  isOpen,
  onClose,
  products,
  shopProfile,
  initialVendor,
  onToast,
}) => {
  const {
    suppliers,
    vendorProducts,
    purchaseOrders,
    loadSuppliers,
    loadVendorProducts,
    loadPurchaseOrders,
    savePurchaseOrder,
    receivePurchaseOrder,
    deletePurchaseOrder,
  } = usePurchaseStore();

  const [activeMode, setActiveMode] = useState<'create' | 'list'>('create');
  const [editingPo, setEditingPo] = useState<PurchaseOrder | null>(null);
  const [poNumber, setPoNumber] = useState<string>(() => `PO-${readNextPoNumber()}`);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | undefined>(undefined);
  const [vendorName, setVendorName] = useState('');
  const [vendorMobile, setVendorMobile] = useState('');
  const [isTaxHidden, setIsTaxHidden] = useState(false);
  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [orderItems, setOrderItems] = useState<ReorderItem[]>([]);
  const [isSavingPo, setIsSavingPo] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const handleDeletePo = async (po: PurchaseOrder) => {
    const hasReceived = po.status === 'partial' || po.status === 'received';
    const msg = hasReceived
      ? `Delete ${po.poNumber} (${po.supplierName})? Note: Stock and payments already received for this PO will remain in inventory/ledger.`
      : `Delete ${po.poNumber} (${po.supplierName})? This cannot be undone.`;
    if (!window.confirm(msg)) return;
    try {
      await deletePurchaseOrder(po.id);
      if (editingPo?.id === po.id) setEditingPo(null);
      if (receivingPo?.id === po.id) setReceivingPo(null);
      onToast('success', 'PO Deleted', `${po.poNumber} removed.`);
    } catch (err: any) {
      onToast('error', 'Delete Failed', err?.message || 'Could not delete PO.');
    }
  };

  // Receive Stock state (in 'list' tab)
  const [poFilterVendor, setPoFilterVendor] = useState('all');
  const [poFilterStatus, setPoFilterStatus] = useState<'all' | 'ordered' | 'partial' | 'received'>('all');
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [receiveLines, setReceiveLines] = useState<
    Array<{
      productId: string;
      productName: string;
      orderedQty: number;
      alreadyReceived: number;
      receiveNowQty: number;
      freeQty: number;
      purchaseRate: number;
      mrp: number;
      hsnCode: string;
      discountMode: 'pct' | 'flat';
      discountValue: number;
      gstRate: GstRate;
    }>
  >([]);
  const [recvCashPaid, setRecvCashPaid] = useState('');
  const [recvOnlinePaid, setRecvOnlinePaid] = useState('');
  const [recvTaxHidden, setRecvTaxHidden] = useState(false);
  const [isSubmittingReceive, setIsSubmittingReceive] = useState(false);

  const focusProductSearch = () => {
    searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    searchInputRef.current?.focus();
  };

  // Every time modal opens, start a fresh PO with the next sequential PO number
  useEffect(() => {
    if (isOpen) {
      void loadSuppliers();
      void loadVendorProducts();
      void loadPurchaseOrders();
      setOrderItems([]);
      setSearchQuery('');
      setEditingPo(null);
      setPoNumber(`PO-${readNextPoNumber()}`);
      setReceivingPo(null);
      if (initialVendor) {
        setSelectedSupplierId(initialVendor.id);
        setVendorName(initialVendor.name);
        setVendorMobile(initialVendor.mobile || '');
        setActiveMode('create');
      }
    }
  }, [isOpen, initialVendor, loadSuppliers, loadVendorProducts, loadPurchaseOrders]);

  const matchingVendors = useMemo(() => {
    const q = vendorName.trim().toLowerCase();
    if (!q) return suppliers.slice(0, 8);
    return suppliers
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.mobile || '').includes(q) ||
          (s.gstin || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [suppliers, vendorName]);

  const searchResults = useMemo(() => {
    const term = searchQuery.trim();
    if (!term) return [];
    return products
      .filter((p) => matchesProductFreeText(p, term))
      .sort((a, b) => scoreProductSearchMatch(a, term) - scoreProductSearchMatch(b, term))
      .slice(0, 8);
  }, [products, searchQuery]);

  const handleStartNewPO = () => {
    const next = readNextPoNumber() + 1;
    savePoCounter(next);
    setEditingPo(null);
    setPoNumber(`PO-${next}`);
    setOrderItems([]);
    setSearchQuery('');
    onToast('info', `Started ${`PO-${next}`}`, 'Fresh purchase order ready.');
  };

  const handleLoadLowStock = () => {
    const lowItems = products
      .filter((p) => p.isActive && p.stockQty <= p.minStockLevel)
      .slice(0, 100)
      .map((p) => {
        const suggested = Math.max(1, p.minStockLevel * 2 - Math.max(0, p.stockQty));
        return productToReorderItem(p, suggested);
      });
    setOrderItems(lowItems);
    onToast('info', 'Low Stock Loaded', `Loaded ${lowItems.length} low-stock item(s) into ${poNumber}.`);
  };

  const handleAddItem = (prod: Product) => {
    setOrderItems((prev) => {
      const exists = prev.find((item) => item.product.id === prod.id);
      if (exists) {
        return prev.map((item) =>
          item.product.id === prod.id ? { ...item, orderQty: item.orderQty + 1 } : item
        );
      }
      return [...prev, productToReorderItem(prod, 1)];
    });
    setSearchQuery('');
  };

  const updateItem = (id: string, patch: Partial<ReorderItem>) => {
    setOrderItems((prev) =>
      prev.map((item) => (item.product.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    setOrderItems((prev) => prev.filter((item) => item.product.id !== id));
  };

  const summary = useMemo(() => {
    let subtotal = 0;
    let totalGst = 0;
    let totalDiscount = 0;
    let grandTotal = 0;
    let totalUnits = 0;

    for (const it of orderItems) {
      const calc = calcLineTotals(it, isTaxHidden);
      subtotal += calc.taxable;
      totalGst += calc.gstAmt;
      totalDiscount += calc.discAmt;
      grandTotal += calc.total;
      totalUnits += Number(it.orderQty || 0) + Number(it.freeQty || 0);
    }

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      totalGst: Math.round(totalGst * 100) / 100,
      totalDiscount: Math.round(totalDiscount * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100,
      totalUnits: Number(totalUnits.toFixed(2)),
    };
  }, [orderItems, isTaxHidden]);

  const selectedVendorProductCount = useMemo(() => {
    if (!selectedSupplierId) return 0;
    return vendorProducts.filter((vp) => vp.supplierId === selectedSupplierId).length;
  }, [vendorProducts, selectedSupplierId]);

  const openPoCount = useMemo(
    () => purchaseOrders.filter((p) => p.status === 'ordered' || p.status === 'partial').length,
    [purchaseOrders]
  );

  const filteredSavedPos = useMemo(() => {
    return purchaseOrders.filter((po) => {
      if (poFilterVendor !== 'all' && po.supplierId !== poFilterVendor && po.supplierName !== poFilterVendor) {
        return false;
      }
      if (poFilterStatus !== 'all' && po.status !== poFilterStatus) return false;
      return true;
    });
  }, [purchaseOrders, poFilterVendor, poFilterStatus]);

  const handleLoadVendorProducts = () => {
    if (!selectedSupplierId) return;
    const vProds = vendorProducts.filter((vp) => vp.supplierId === selectedSupplierId);
    const items: ReorderItem[] = [];
    for (const vp of vProds) {
      const prod = products.find((p) => p.id === vp.productId);
      if (!prod) continue;
      items.push({
        product: prod,
        orderQty: Math.max(1, prod.minStockLevel > prod.stockQty ? prod.minStockLevel * 2 - Math.max(0, prod.stockQty) : 1),
        freeQty: 0,
        mrp: vp.lastMrp || Number(prod.mrp || 0),
        hsnCode: vp.hsnCode || prod.hsnCode || '',
        purchaseRate: vp.lastPurchaseRate || Number(prod.purchaseRate || 0),
        discountMode: 'pct',
        discountValue: vp.lastDiscountPct || 0,
        gstRate: (vp.lastGstRate ?? prod.gstRate ?? 0) as GstRate,
      });
    }
    setOrderItems(items);
    onToast('info', 'Vendor Products Loaded', `Loaded ${items.length} product(s) from ${vendorName}'s catalog.`);
  };

  const openReceiveScreen = (po: PurchaseOrder) => {
    setReceivingPo(po);
    setRecvTaxHidden(Boolean(po.isTaxHidden));
    setRecvCashPaid('');
    setRecvOnlinePaid('');
    setReceiveLines(
      po.items.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        orderedQty: it.orderedQty,
        alreadyReceived: it.receivedQty || 0,
        receiveNowQty: Math.max(0, it.orderedQty - (it.receivedQty || 0)),
        freeQty: it.freeQty || 0,
        purchaseRate: it.purchaseRate || 0,
        mrp: it.mrp || 0,
        hsnCode: it.hsnCode || '',
        discountMode: it.discountMode || 'pct',
        discountValue: it.discountValue || 0,
        gstRate: it.gstRate || 0,
      }))
    );
  };

  const openEditPoScreen = (po: PurchaseOrder) => {
    setEditingPo(po);
    setReceivingPo(null);
    setPoNumber(po.poNumber);
    setSelectedSupplierId(po.supplierId);
    setVendorName(po.supplierName);
    setVendorMobile(po.supplierMobile || '');
    setIsTaxHidden(Boolean(po.isTaxHidden));
    setSearchQuery('');

    const mapped: ReorderItem[] = po.items.map((it) => {
      const prod =
        products.find((p) => p.id === it.productId) ||
        ({
          id: it.productId,
          sku: it.sku || '',
          barcode: it.barcode || '',
          name: it.productName,
          category: 'General',
          unit: it.unit || 'Pcs',
          mrp: it.mrp || 0,
          purchaseRate: it.purchaseRate || 0,
          saleRate: it.mrp || 0,
          gstRate: it.gstRate || 0,
          hsnCode: it.hsnCode || '',
          taxType: 'inclusive',
          stockQty: 0,
          minStockLevel: 5,
          isActive: true,
          createdAt: po.createdAt,
          updatedAt: po.updatedAt,
        } as Product);

      return {
        product: prod,
        orderQty: it.orderedQty,
        freeQty: it.freeQty || 0,
        mrp: it.mrp || prod.mrp || 0,
        hsnCode: it.hsnCode || prod.hsnCode || '',
        purchaseRate: it.purchaseRate || prod.purchaseRate || 0,
        discountMode: it.discountMode || 'pct',
        discountValue: it.discountValue || 0,
        gstRate: (it.gstRate ?? prod.gstRate ?? 0) as GstRate,
      };
    });

    setOrderItems(mapped);
    setActiveMode('create');
  };

  const handleSavePoToDb = async (openReceiveAfter = false) => {
    if (orderItems.length === 0) {
      onToast('error', 'No Items', 'Add at least one item to save the Purchase Order.');
      return;
    }
    if (!vendorName.trim()) {
      onToast('error', 'Vendor Required', 'Select or enter a Supplier / Vendor name.');
      return;
    }
    setIsSavingPo(true);
    try {
      if (!editingPo) {
        advanceCounterIfNeeded();
      }
      const prevRecvMap = new Map(
        (editingPo?.items || []).map((it) => [it.productId, it.receivedQty || 0])
      );
      const poItems: PurchaseOrderItem[] = orderItems.map((it) => {
        const calc = calcLineTotals(it, isTaxHidden);
        return {
          productId: it.product.id,
          productName: it.product.name,
          sku: it.product.sku,
          barcode: it.product.barcode,
          unit: it.product.unit,
          orderedQty: it.orderQty,
          receivedQty: prevRecvMap.get(it.product.id) || 0,
          freeQty: it.freeQty,
          mrp: it.mrp,
          hsnCode: it.hsnCode,
          purchaseRate: it.purchaseRate,
          discountMode: it.discountMode,
          discountValue: it.discountValue,
          gstRate: isTaxHidden ? 0 : it.gstRate,
          total: calc.total,
        };
      });

      const prevCash = Number(editingPo?.cashPaid || 0);
      const prevOnline = Number(editingPo?.onlinePaid || 0);
      const anyRecv = poItems.some((it) => (it.receivedQty || 0) > 0);
      const allRecv = poItems.length > 0 && poItems.every((it) => (it.receivedQty || 0) >= it.orderedQty);
      const nextStatus: PurchaseOrder['status'] = allRecv ? 'received' : anyRecv ? 'partial' : 'ordered';

      const saved = await savePurchaseOrder({
        id: editingPo?.id,
        poNumber: poNumber.trim() || `PO-${readNextPoNumber()}`,
        supplierId: selectedSupplierId,
        supplierName: vendorName.trim(),
        supplierMobile: vendorMobile.trim() || undefined,
        status: nextStatus,
        isTaxHidden,
        items: poItems,
        subtotal: summary.subtotal,
        totalGst: summary.totalGst,
        grandTotal: summary.grandTotal,
        cashPaid: prevCash,
        onlinePaid: prevOnline,
        balanceDue: Math.max(0, Math.round((summary.grandTotal - (prevCash + prevOnline)) * 100) / 100),
        receivedAt: editingPo?.receivedAt,
      });

      onToast(
        'success',
        editingPo ? `${saved.poNumber} Updated` : `${saved.poNumber} Saved`,
        editingPo ? 'Quantities and items updated in the same PO.' : 'Purchase order saved to database & linked to vendor.'
      );
      setEditingPo(null);
      setOrderItems([]);
      setPoNumber(`PO-${readNextPoNumber()}`);
      setActiveMode('list');
      if (openReceiveAfter) {
        openReceiveScreen(saved);
      }
    } catch (err: any) {
      onToast('error', 'Save PO Failed', err?.message || 'Could not save purchase order.');
    } finally {
      setIsSavingPo(false);
    }
  };

  const receiveTotals = useMemo(() => {
    let subtotal = 0;
    let totalGst = 0;
    for (const ln of receiveLines) {
      const totalRecvQty = Number(ln.alreadyReceived || 0) + Number(ln.receiveNowQty || 0);
      const gross = totalRecvQty * Number(ln.purchaseRate || 0);
      const disc =
        ln.discountMode === 'pct'
          ? (gross * Math.min(100, Math.max(0, Number(ln.discountValue || 0)))) / 100
          : Math.min(gross, Math.max(0, Number(ln.discountValue || 0)));
      const taxable = Math.max(0, gross - disc);
      const gst = recvTaxHidden ? 0 : taxable * (Number(ln.gstRate || 0) / 100);
      subtotal += taxable;
      totalGst += gst;
    }
    const grandTotal = Math.round((subtotal + totalGst) * 100) / 100;
    const prevPaid = Number(receivingPo?.cashPaid || 0) + Number(receivingPo?.onlinePaid || 0);
    const cashNow = Math.max(0, Number(recvCashPaid || 0));
    const onlineNow = Math.max(0, Number(recvOnlinePaid || 0));
    const balanceDue = Math.max(0, Math.round((grandTotal - (prevPaid + cashNow + onlineNow)) * 100) / 100);
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      totalGst: Math.round(totalGst * 100) / 100,
      grandTotal,
      balanceDue,
    };
  }, [receiveLines, recvTaxHidden, recvCashPaid, recvOnlinePaid, receivingPo]);

  const handleSubmitReceive = async () => {
    if (!receivingPo) return;
    setIsSubmittingReceive(true);
    try {
      const updated = await receivePurchaseOrder({
        poId: receivingPo.id,
        receivedItems: receiveLines.map((ln) => ({
          productId: ln.productId,
          receiveNowQty: ln.receiveNowQty,
          freeQty: ln.freeQty,
          purchaseRate: ln.purchaseRate,
          mrp: ln.mrp,
          hsnCode: ln.hsnCode,
          discountMode: ln.discountMode,
          discountValue: ln.discountValue,
          gstRate: ln.gstRate,
        })),
        cashPaid: Number(recvCashPaid || 0),
        onlinePaid: Number(recvOnlinePaid || 0),
        isTaxHidden: recvTaxHidden,
      });
      onToast(
        'success',
        `${updated.poNumber} Stock Updated`,
        'Received quantities added to available stock, vendor catalog, and payment ledger.'
      );
      setReceivingPo(null);
    } catch (err: any) {
      onToast('error', 'Receive Failed', err?.message || 'Could not receive PO.');
    } finally {
      setIsSubmittingReceive(false);
    }
  };

  const advanceCounterIfNeeded = () => {
    const match = /^PO-(\d+)$/i.exec(poNumber.trim());
    if (match) {
      const current = parseInt(match[1], 10);
      if (Number.isFinite(current) && current >= readNextPoNumber()) {
        savePoCounter(current + 1);
      }
    }
  };

  // Send PO via WhatsApp
  const handleSendWhatsApp = () => {
    if (orderItems.length === 0) {
      onToast('info', 'No Items', 'Add at least one item to generate Purchase Order.');
      return;
    }

    advanceCounterIfNeeded();
    const cleanPhone = vendorMobile.replace(/\D/g, '');
    const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    const messageLines = [
      `📦 *PURCHASE ORDER (${poNumber})*`,
      `*Store:* ${shopProfile.shopName.toUpperCase()}`,
      `*Vendor:* ${vendorName || 'Distributor'}`,
      `*Date:* ${new Date().toLocaleDateString('en-IN')}`,
      `--------------------------------`,
      ...orderItems.map((it, idx) => {
        return `${idx + 1}. *${it.product.name}* — Qty: ${it.orderQty} ${it.product.unit || 'Pcs'} | MRP: ₹${it.mrp.toFixed(2)} | Pur. Price: ₹${it.purchaseRate.toFixed(2)}`;
      }),
      `--------------------------------`,
      `Total Items: ${orderItems.length} | Total Qty: ${summary.totalUnits}`,
      `Please confirm stock availability. Thank you!`,
    ]
      .filter(Boolean)
      .join('\n');

    const waUrl = targetPhone
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(messageLines)}`
      : `https://wa.me/?text=${encodeURIComponent(messageLines)}`;

    window.open(waUrl, '_blank');
    onToast('success', 'WhatsApp PO Ready', `Opening WhatsApp for ${poNumber}.`);
  };

  // Export PO to CSV
  const handleExportCSV = () => {
    if (orderItems.length === 0) return;
    advanceCounterIfNeeded();

    const headers = [
      'PONumber', 'SNo', 'ProductName', 'SKU', 'Barcode', 'HSN', 'MRP',
      'CurrentStock', 'OrderQty', 'FreeQty', 'Unit', 'PurchasePrice',
      'Discount', 'GSTRate', 'TaxableAmount', 'GSTAmount', 'TotalAmount',
    ];
    const rows = orderItems.map((it, idx) => {
      const calc = calcLineTotals(it);
      return [
        `"${poNumber}"`,
        idx + 1,
        `"${it.product.name.replace(/"/g, '""')}"`,
        `"${it.product.sku}"`,
        `"${it.product.barcode || ''}"`,
        `"${it.hsnCode}"`,
        it.mrp.toFixed(2),
        it.product.stockQty,
        it.orderQty,
        it.freeQty,
        it.product.unit || 'Pcs',
        it.purchaseRate.toFixed(2),
        calc.discAmt.toFixed(2),
        `${it.gstRate}%`,
        calc.taxable.toFixed(2),
        calc.gstAmt.toFixed(2),
        calc.total.toFixed(2),
      ];
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${poNumber}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('success', 'PO Exported', `${poNumber} downloaded in CSV format.`);
  };

  // Print PO Sheet
  const handlePrintPO = () => {
    if (orderItems.length === 0) return;
    advanceCounterIfNeeded();
    const printWin = window.open('', '_blank');
    if (!printWin) return;

    const itemsHtml = orderItems
      .map((it, idx) => {
        const calc = calcLineTotals(it);
        return `
      <tr>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">${idx + 1}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-weight: 600;">${it.product.name}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-family: monospace;">${it.hsnCode || '-'}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: right;">₹${it.mrp.toFixed(2)}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: right; font-weight: 700;">${it.orderQty} ${it.product.unit || 'Pcs'}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: right;">${it.freeQty || 0}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: right;">₹${it.purchaseRate.toFixed(2)}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: right;">₹${calc.discAmt.toFixed(2)}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: center;">${it.gstRate}%</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; text-align: right; font-weight: 700;">₹${calc.total.toFixed(2)}</td>
      </tr>
    `;
      })
      .join('');

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Purchase Order ${poNumber} - ${shopProfile.shopName}</title>
        <style>
          body { font-family: system-ui, sans-serif; font-size: 12px; margin: 24px; color: #1e293b; }
          .hdr { border-bottom: 2px solid #10213F; padding-bottom: 8px; margin-bottom: 16px; }
          .title { font-size: 18px; font-weight: 800; color: #10213F; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th { background: #f1f5f9; padding: 6px; border: 1px solid #cbd5e1; text-align: left; font-size: 11px; }
          .summary { margin-top: 16px; text-align: right; font-size: 13px; font-weight: 700; }
        </style>
      </head>
      <body>
        <div class="hdr">
          <div class="title">PURCHASE ORDER (${poNumber})</div>
          <div><strong>${shopProfile.shopName}</strong> | ${shopProfile.address} | Phone: ${shopProfile.phone || 'N/A'}</div>
          <div>Date: ${new Date().toLocaleDateString('en-IN')} | Vendor: ${vendorName || 'Distributor'} ${vendorMobile ? `(${vendorMobile})` : ''}</div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="text-align: center;">#</th>
              <th>Product Name</th>
              <th>HSN</th>
              <th style="text-align: right;">MRP</th>
              <th style="text-align: right;">Qty</th>
              <th style="text-align: right;">Free</th>
              <th style="text-align: right;">Pur. Price</th>
              <th style="text-align: right;">Disc</th>
              <th style="text-align: center;">GST</th>
              <th style="text-align: right;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div class="summary">
          Items: ${orderItems.length} | Units: ${summary.totalUnits} | Taxable: ₹${summary.subtotal.toFixed(2)} | GST: ₹${summary.totalGst.toFixed(2)} | Grand Total: ₹${summary.grandTotal.toLocaleString('en-IN')}
        </div>

        <script>
          window.onload = function() { setTimeout(function() { window.print(); }, 250); };
        </script>
      </body>
      </html>
    `;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Purchase Order (PO) Builder"
      subtitle="Every PO starts fresh with sequential numbering, master data auto-fill, and full inline editing"
      maxWidth="5xl"
    >
      <div className="space-y-3.5">
        {/* Mode Switcher + Tax Saving Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
          <div className="inline-flex bg-[#F1F5F9] p-1 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setActiveMode('create');
                setReceivingPo(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeMode === 'create' ? 'bg-white text-[#10213F] shadow-xs' : 'text-[#64748B] hover:text-[#10213F]'
              }`}
            >
              {editingPo ? `Editing ${editingPo.poNumber}` : 'Create New PO'}
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('list')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeMode === 'list' ? 'bg-white text-[#10213F] shadow-xs' : 'text-[#64748B] hover:text-[#10213F]'
              }`}
            >
              <span>Supplier POs &amp; Receive Stock</span>
              {openPoCount > 0 && (
                <span className="px-1.5 py-0.2 bg-[#2161E8] text-white rounded-full text-[10px] font-mono">
                  {openPoCount}
                </span>
              )}
            </button>
          </div>

          {activeMode === 'create' && (
            <button
              type="button"
              onClick={() => setIsTaxHidden((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isTaxHidden
                  ? 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]'
                  : 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1] hover:bg-white'
              }`}
              title="Exclude this PO from GST / Tax reports (Tax-Saving mode)"
            >
              <EyeOff className="w-3.5 h-3.5" />
              {isTaxHidden ? 'Hide from Tax: ON (0% GST)' : 'Tax Mode: Normal GST'}
            </button>
          )}
        </div>

        {activeMode === 'list' ? (
          receivingPo ? (
            /* Editable Receive Stock Screen */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl">
                <div className="flex items-center gap-2.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setReceivingPo(null)}
                    leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
                  >
                    Back
                  </Button>
                  <div>
                    <div className="text-xs font-bold text-[#10213F]">
                      Receive Stock — {receivingPo.poNumber} ({receivingPo.supplierName})
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      Edit received quantities, rates, and payment split before saving to inventory.
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEditPoScreen(receivingPo)}
                    leftIcon={<Edit3 className="w-3.5 h-3.5 text-[#2161E8]" />}
                  >
                    Edit / Add Qty
                  </Button>
                  <button
                    type="button"
                    onClick={() => setRecvTaxHidden((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      recvTaxHidden
                        ? 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]'
                        : 'bg-white text-[#475569] border-[#CBD5E1]'
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    {recvTaxHidden ? 'Hide from Tax: ON' : 'Normal GST'}
                  </button>
                </div>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                <div className="max-h-[38vh] overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                    <thead className="bg-[#10213F] text-white sticky top-0 text-[11px]">
                      <tr>
                        <th className="py-2 px-2.5 font-medium">Product</th>
                        <th className="py-2 px-2 font-medium text-center">Ordered</th>
                        <th className="py-2 px-2 font-medium text-center">Already Recv</th>
                        <th className="py-2 px-2 font-medium text-center w-24">Receive Now</th>
                        <th className="py-2 px-2 font-medium text-center w-20">Free Qty</th>
                        <th className="py-2 px-2 font-medium text-right w-24">Pur. Price ₹</th>
                        <th className="py-2 px-2 font-medium text-right w-24">MRP ₹</th>
                        <th className="py-2 px-2 font-medium text-center w-20">GST %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {receiveLines.map((ln, idx) => (
                        <tr key={ln.productId} className="hover:bg-[#F8FAFC]">
                          <td className="py-2 px-2.5 font-medium text-[#10213F]">{ln.productName}</td>
                          <td className="py-2 px-2 text-center font-mono">{ln.orderedQty}</td>
                          <td className="py-2 px-2 text-center font-mono text-[#64748B]">{ln.alreadyReceived}</td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={ln.receiveNowQty}
                              onChange={(e) =>
                                setReceiveLines((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, receiveNowQty: Math.max(0, Number(e.target.value) || 0) } : r
                                  )
                                )
                              }
                              className="w-20 h-7 px-1.5 text-center font-mono font-bold border-2 border-[#2161E8] rounded bg-[#EFF6FF] text-[#10213F]"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={ln.freeQty}
                              onChange={(e) =>
                                setReceiveLines((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, freeQty: Math.max(0, Number(e.target.value) || 0) } : r
                                  )
                                )
                              }
                              className="w-16 h-7 px-1.5 text-center font-mono border border-[#CBD5E1] rounded bg-white"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={ln.purchaseRate}
                              onChange={(e) =>
                                setReceiveLines((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, purchaseRate: Math.max(0, Number(e.target.value) || 0) } : r
                                  )
                                )
                              }
                              className="w-20 h-7 px-1.5 text-right font-mono border border-[#CBD5E1] rounded bg-white"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={ln.mrp}
                              onChange={(e) =>
                                setReceiveLines((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, mrp: Math.max(0, Number(e.target.value) || 0) } : r
                                  )
                                )
                              }
                              className="w-20 h-7 px-1.5 text-right font-mono border border-[#CBD5E1] rounded bg-white"
                            />
                          </td>
                          <td className="py-2 px-2 text-center font-mono">
                            {recvTaxHidden ? '0%' : `${ln.gstRate}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payment Split Box: Cash / Online / Balance */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl items-end">
                <div className="md:col-span-3">
                  <label className="text-[11px] font-medium text-[#475569]">Cash Paid ₹</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={recvCashPaid}
                    onChange={(e) => setRecvCashPaid(e.target.value)}
                    placeholder="0"
                    className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-semibold text-[#10213F]"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="text-[11px] font-medium text-[#475569]">Online / UPI Paid ₹</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={recvOnlinePaid}
                    onChange={(e) => setRecvOnlinePaid(e.target.value)}
                    placeholder="0"
                    className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-semibold text-[#10213F]"
                  />
                </div>
                <div className="md:col-span-3">
                  <div className="text-[11px] font-medium text-[#64748B]">Balance Added to Vendor</div>
                  <div className="text-base font-bold font-mono text-[#DC2626]">
                    {formatCurrency(receiveTotals.balanceDue)}
                  </div>
                  <div className="text-[10px] text-[#64748B]">
                    PO Total: {formatCurrency(receiveTotals.grandTotal)}
                  </div>
                </div>
                <div className="md:col-span-3 flex justify-end">
                  <Button
                    variant="success"
                    size="md"
                    onClick={handleSubmitReceive}
                    disabled={isSubmittingReceive}
                    leftIcon={<CheckCircle2 className="w-4 h-4" />}
                  >
                    {isSubmittingReceive ? 'Updating Stock...' : 'Submit & Update Stock'}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            /* Saved POs List */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={poFilterVendor}
                  onChange={(e) => setPoFilterVendor(e.target.value)}
                  className="h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F]"
                >
                  <option value="all">All Vendors ({suppliers.length})</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <div className="inline-flex bg-[#F1F5F9] p-0.5 rounded-lg">
                  {(['all', 'ordered', 'partial', 'received'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setPoFilterStatus(st)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${
                        poFilterStatus === st ? 'bg-white text-[#10213F] shadow-2xs' : 'text-[#64748B]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden max-h-[50vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#10213F] text-white sticky top-0 text-[11px]">
                    <tr>
                      <th className="py-2 px-3 font-medium">PO #</th>
                      <th className="py-2 px-3 font-medium">Supplier / Vendor</th>
                      <th className="py-2 px-3 font-medium text-center">Items</th>
                      <th className="py-2 px-3 font-medium text-right">Total ₹</th>
                      <th className="py-2 px-3 font-medium text-right">Paid (Cash+Online)</th>
                      <th className="py-2 px-3 font-medium text-right">Balance</th>
                      <th className="py-2 px-3 font-medium text-center">Status</th>
                      <th className="py-2 px-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredSavedPos.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-xs text-[#64748B]">
                          No saved purchase orders yet. Create a PO and click "Save PO".
                        </td>
                      </tr>
                    ) : (
                      filteredSavedPos.map((po) => (
                        <tr key={po.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-3 font-mono font-bold text-[#10213F]">
                            {po.poNumber}
                            {po.isTaxHidden && (
                              <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309]">
                                Tax-Saving
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-[#10213F]">{po.supplierName}</td>
                          <td className="py-2.5 px-3 text-center font-mono">{po.items.length}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatCurrency(po.grandTotal)}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-[#15803D]">
                            {formatCurrency((po.cashPaid || 0) + (po.onlinePaid || 0))}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[#DC2626]">
                            {formatCurrency(po.balanceDue || 0)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                po.status === 'received'
                                  ? 'bg-[#DCFCE7] text-[#15803D]'
                                  : po.status === 'partial'
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-[#EFF6FF] text-[#2161E8]'
                              }`}
                            >
                              {po.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEditPoScreen(po)}
                                leftIcon={<Edit3 className="w-3 h-3" />}
                              >
                                Edit / Add Qty
                              </Button>
                              <Button
                                variant={po.status === 'received' ? 'outline' : 'primary'}
                                size="sm"
                                onClick={() => openReceiveScreen(po)}
                              >
                                {po.status === 'received' ? 'View / Recv' : 'Receive Stock'}
                              </Button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePo(po)}
                                title={`Delete ${po.poNumber}`}
                                aria-label={`Delete ${po.poNumber}`}
                                className="p-2 rounded-[6px] border border-[#E2E8F0] text-[#C62828] hover:bg-[#FFEDEA] hover:border-[#C62828] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : (
          <>
            {/* Top Summary & Vendor Details */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl items-end">
          <div className="md:col-span-2 space-y-1">
            <label className="text-[11px] font-medium text-[#475569]">PO Number</label>
            <input
              type="text"
              value={poNumber}
              onChange={(e) => setPoNumber(e.target.value)}
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-semibold text-[#10213F] focus:outline-none focus:border-[#2161E8]"
            />
          </div>

          <div className="md:col-span-4 space-y-1 relative">
            <label className="text-[11px] font-medium text-[#475569] flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-[#2161E8]" /> Supplier / Vendor
            </label>
            <input
              type="text"
              value={vendorName}
              onFocus={() => setShowVendorDropdown(true)}
              onBlur={() => setTimeout(() => setShowVendorDropdown(false), 180)}
              onChange={(e) => {
                setVendorName(e.target.value);
                setSelectedSupplierId(undefined);
                setShowVendorDropdown(true);
              }}
              placeholder="Select or type vendor name..."
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F] focus:outline-none focus:border-[#2161E8]"
            />
            {showVendorDropdown && matchingVendors.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#E2E8F0] rounded-xl shadow-xl z-30 max-h-44 overflow-y-auto divide-y divide-slate-100">
                {matchingVendors.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={() => {
                      setSelectedSupplierId(s.id);
                      setVendorName(s.name);
                      setVendorMobile(s.mobile || '');
                      setShowVendorDropdown(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[#F8FAFC] flex items-center justify-between text-xs cursor-pointer"
                  >
                    <span className="font-medium text-[#10213F]">{s.name}</span>
                    <span className="text-[11px] text-[#64748B] font-mono">{s.mobile || s.gstin || ''}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-medium text-[#475569] flex items-center gap-1">
              <Phone className="w-3.5 h-3.5 text-[#15803D]" /> Vendor Phone
            </label>
            <input
              type="tel"
              value={vendorMobile}
              onChange={(e) => setVendorMobile(e.target.value)}
              placeholder="10-digit mobile"
              className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono text-[#10213F] focus:outline-none focus:border-[#2161E8]"
            />
          </div>

          <div className="md:col-span-3 text-right">
            <div className="text-[11px] font-medium text-[#64748B]">Estimated PO Total</div>
            <div className="text-lg font-bold text-[#15803D] font-mono tabular-nums">
              {formatCurrency(summary.grandTotal)}
            </div>
            <div className="text-[11px] text-[#64748B] tabular-nums">
              {orderItems.length} items · {summary.totalUnits} units · GST {formatCurrency(summary.totalGst)}
            </div>
          </div>
        </div>

        {/* Search + Quick Actions Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#64748B]" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search & add product by name, SKU, barcode, or HSN..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-3 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#10213F] placeholder-[#94A3B8] focus:outline-none focus:border-[#2161E8]"
            />

            {searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-10 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-30 max-h-56 overflow-y-auto divide-y divide-[#F1F5F9]">
                {searchResults.map((prod) => (
                  <div
                    key={prod.id}
                    onClick={() => handleAddItem(prod)}
                    className="p-2.5 hover:bg-[#F8FAFC] cursor-pointer flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-medium text-[#10213F] truncate">{prod.name}</div>
                      <div className="text-[11px] text-[#64748B]">
                        MRP ₹{prod.mrp} · Pur ₹{prod.purchaseRate} · GST {prod.gstRate}% · HSN {prod.hsnCode || '-'} · Stock: {prod.stockQty}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="px-2.5 py-1 bg-[#2161E8] text-white rounded-md text-[11px] font-medium shrink-0 flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedSupplierId && selectedVendorProductCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleLoadVendorProducts}
                leftIcon={<Package className="w-3.5 h-3.5 text-[#2161E8]" />}
              >
                Load Vendor Items ({selectedVendorProductCount})
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleLoadLowStock}
              leftIcon={<AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" />}
            >
              Load Low Stock
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOrderItems([])}
              disabled={orderItems.length === 0}
              leftIcon={<Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />}
            >
              Clear Items
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleStartNewPO}
              leftIcon={<RotateCcw className="w-3.5 h-3.5 text-[#64748B]" />}
            >
              New PO
            </Button>
          </div>
        </div>

        {/* Editable PO Items Table */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="max-h-[48vh] overflow-x-auto overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[920px]">
              <thead className="bg-[#10213F] text-white sticky top-0 text-[11px]">
                <tr>
                  <th className="py-2 px-2.5 font-medium w-8 text-center">#</th>
                  <th className="py-2 px-2.5 font-medium">Item</th>
                  <th className="py-2 px-2 font-medium text-right w-20">MRP ₹</th>
                  <th className="py-2 px-2 font-medium w-22">HSN</th>
                  <th className="py-2 px-2 font-medium text-center w-20">Qty</th>
                  <th className="py-2 px-2 font-medium text-center w-16">Free</th>
                  <th className="py-2 px-2 font-medium text-right w-24">Pur. Price ₹</th>
                  <th className="py-2 px-2 font-medium text-center w-26">Discount</th>
                  <th className="py-2 px-2 font-medium text-center w-20">GST %</th>
                  <th className="py-2 px-2.5 font-medium text-right w-24">Total ₹</th>
                  <th className="py-2 px-2 font-medium text-center w-10">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {orderItems.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center text-xs text-[#64748B]">
                      <PackageCheck className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
                      <div className="font-medium text-[#10213F]">{poNumber} is ready</div>
                      <p className="mt-0.5 mb-3">Search &amp; add items above, or click below to add products.</p>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={focusProductSearch}
                        leftIcon={<Plus className="w-3.5 h-3.5" />}
                      >
                        Add Product
                      </Button>
                    </td>
                  </tr>
                ) : (
                  orderItems.map((item, idx) => {
                    const calc = calcLineTotals(item);
                    return (
                      <tr key={item.product.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2 px-2.5 text-center text-[#64748B] tabular-nums">{idx + 1}</td>
                        <td className="py-2 px-2.5">
                          <div className="font-medium text-[#10213F] truncate max-w-[200px]">
                            {item.product.name}
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            Stock: {item.product.stockQty} {item.product.unit || 'Pcs'}
                          </div>
                        </td>

                        {/* MRP */}
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.mrp}
                            onChange={(e) => updateItem(item.product.id, { mrp: parseFloat(e.target.value) || 0 })}
                            className="w-18 h-7 px-1.5 bg-white border border-[#CBD5E1] rounded text-right font-mono text-xs"
                          />
                        </td>

                        {/* HSN */}
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={item.hsnCode}
                            onChange={(e) => updateItem(item.product.id, { hsnCode: e.target.value })}
                            placeholder="HSN"
                            className="w-20 h-7 px-1.5 bg-white border border-[#CBD5E1] rounded font-mono text-xs"
                          />
                        </td>

                        {/* Order Qty */}
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={item.orderQty}
                            onChange={(e) =>
                              updateItem(item.product.id, { orderQty: Math.max(0.01, parseFloat(e.target.value) || 1) })
                            }
                            className="w-16 h-7 px-1.5 bg-white border border-[#CBD5E1] rounded text-center font-mono text-xs font-semibold"
                          />
                        </td>

                        {/* Free Qty */}
                        <td className="py-2 px-2 text-center">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.freeQty}
                            onChange={(e) =>
                              updateItem(item.product.id, { freeQty: Math.max(0, parseFloat(e.target.value) || 0) })
                            }
                            className="w-14 h-7 px-1 bg-white border border-[#CBD5E1] rounded text-center font-mono text-xs text-[#2161E8]"
                          />
                        </td>

                        {/* Purchase Price */}
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.purchaseRate}
                            onChange={(e) =>
                              updateItem(item.product.id, { purchaseRate: Math.max(0, parseFloat(e.target.value) || 0) })
                            }
                            className="w-20 h-7 px-1.5 bg-white border border-[#CBD5E1] rounded text-right font-mono text-xs"
                          />
                        </td>

                        {/* Discount */}
                        <td className="py-2 px-2 text-center">
                          <div className="inline-flex items-center gap-0.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.discountValue}
                              onChange={(e) =>
                                updateItem(item.product.id, { discountValue: Math.max(0, parseFloat(e.target.value) || 0) })
                              }
                              className="w-14 h-7 px-1 bg-white border border-[#CBD5E1] rounded text-center font-mono text-xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateItem(item.product.id, {
                                  discountMode: item.discountMode === 'pct' ? 'flat' : 'pct',
                                })
                              }
                              className="h-7 px-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[10px] text-[#475569] cursor-pointer"
                            >
                              {item.discountMode === 'pct' ? '%' : '₹'}
                            </button>
                          </div>
                        </td>

                        {/* GST % */}
                        <td className="py-2 px-2 text-center">
                          <select
                            value={item.gstRate}
                            onChange={(e) => updateItem(item.product.id, { gstRate: Number(e.target.value) as GstRate })}
                            className="h-7 px-1 bg-white border border-[#CBD5E1] rounded font-mono text-xs"
                          >
                            {[0, 5, 12, 18, 28].map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Total */}
                        <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums text-[#10213F]">
                          ₹{calc.total.toFixed(2)}
                        </td>

                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.product.id)}
                            className="p-1 text-[#DC2626] hover:bg-red-50 rounded cursor-pointer"
                            title="Remove from PO"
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
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={focusProductSearch}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              Add Product
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setOrderItems([])}
              disabled={orderItems.length === 0}
              leftIcon={<Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />}
            >
              Clear Items
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              disabled={orderItems.length === 0}
              leftIcon={<Download className="w-3.5 h-3.5 text-[#64748B]" />}
            >
              Export CSV
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handlePrintPO}
              disabled={orderItems.length === 0}
              leftIcon={<Printer className="w-3.5 h-3.5 text-[#64748B]" />}
            >
              Print PO Sheet
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleSavePoToDb(false)}
              disabled={orderItems.length === 0 || isSavingPo}
              leftIcon={<Save className="w-3.5 h-3.5 text-[#2161E8]" />}
            >
              {isSavingPo ? 'Saving...' : editingPo ? 'Update PO' : 'Save PO'}
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleSavePoToDb(true)}
              disabled={orderItems.length === 0 || isSavingPo}
              leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
            >
              {editingPo ? 'Update & Receive' : 'Save & Receive'}
            </Button>

            <Button
              variant="success"
              size="md"
              onClick={handleSendWhatsApp}
              disabled={orderItems.length === 0}
              leftIcon={<Send className="w-3.5 h-3.5" />}
            >
              WhatsApp PO
            </Button>
          </div>
        </div>
          </>
        )}
      </div>
    </Modal>
  );
};
