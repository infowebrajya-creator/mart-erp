import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Boxes, AlertTriangle, TrendingUp, IndianRupee, 
  RefreshCw, PackageCheck, Camera, FileText, SlidersHorizontal, Trash2, ShieldCheck, Barcode,
  Zap, Search, Plus, Minus, ChevronDown, History, Layers, MoreHorizontal
} from 'lucide-react';
import {
  IosLargeTitleBar,
  IosInsetGroup,
  IosListRow,
  IosSegmentedControl,
  IosSearchField,
  IosBottomSheet,
  IosActionMenu,
  IosEmptyState,
} from '../ios';
import { useProductStore } from '../../store/useProductStore';
import { useBatchStore } from '../../store/useBatchStore';
import { useSalesStore } from '../../store/useSalesStore';
import { db } from '../../lib/db';
import { getSupabaseClient } from '../../lib/supabase';
import { auditAndReconcileAllStock } from '../../lib/stockAuditEngine';
import { StockMovement } from '../../types';
import type { Product, Supplier } from '../../types';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Card } from '../common/Card';
import { formatCurrency, formatDate, matchesProductFreeText } from '../../utils/formatters';
import { PurchaseBillScannerModal } from './PurchaseBillScannerModal';
import { PurchaseInvoicesModal } from './PurchaseInvoicesModal';
import { ReorderAssistantModal } from './ReorderAssistantModal';
import { VendorDirectoryModal } from './VendorDirectoryModal';
import { StockAdjustmentModal } from './StockAdjustmentModal';
import { StockTakeModal } from './StockTakeModal';
import { ProductBarcodeModal } from './ProductBarcodeModal';
import { QuickRestockModal } from './QuickRestockModal';
import { InventoryChangeLogModal } from './InventoryChangeLogModal';
import { ProductBatchesModal } from './ProductBatchesModal';
import { PurchasesModal } from './PurchasesModal';
import { ScanStockCardModal } from './ScanStockCardModal';
import { QuickStockExcelModal } from './QuickStockExcelModal';
import { useBarcodeGun } from '../../hooks/useBarcodeGun';
import { useSettingsStore } from '../../store/useSettingsStore';

interface InventorySectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const InventorySection: React.FC<InventorySectionProps> = ({ onToast }) => {
  const { products, loadProducts, adjustStock } = useProductStore();
  const { batches, loadBatches } = useBatchStore();
  const { invoices, loadInvoices } = useSalesStore();
  const { shopProfile, loadSettings } = useSettingsStore();
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out' | 'dead'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isQuickRestockOpen, setIsQuickRestockOpen] = useState(false);
  const [isInvoicesModalOpen, setIsInvoicesModalOpen] = useState(false);
  const [isReorderOpen, setIsReorderOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [barcodeTarget, setBarcodeTarget] = useState<Product | null>(null);
  const [batchTarget, setBatchTarget] = useState<Product | null>(null);
  const [isStockTakeOpen, setIsStockTakeOpen] = useState(false);
  const [isChangeLogOpen, setIsChangeLogOpen] = useState(false);
  const [isPurchasesOpen, setIsPurchasesOpen] = useState(false);
  const [isVendorsOpen, setIsVendorsOpen] = useState(false);
  const [poInitialVendor, setPoInitialVendor] = useState<Supplier | null>(null);
  const [isQuickStockExcelOpen, setIsQuickStockExcelOpen] = useState(false);
  const [scanStockState, setScanStockState] = useState<{ open: boolean; barcode: string }>({
    open: false,
    barcode: '',
  });
  const [inventoryTab, setInventoryTab] = useState<'stock' | 'valuation'>('stock');
  const [isAuditing, setIsAuditing] = useState(false);
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlineQtyInput, setInlineQtyInput] = useState('');
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<'add' | 'audit' | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [valPage, setValPage] = useState(1);
  const [mobileMoreMenuOpen, setMobileMoreMenuOpen] = useState(false);
  const [mobileAddMenuOpen, setMobileAddMenuOpen] = useState(false);
  const [selectedMobileProduct, setSelectedMobileProduct] = useState<Product | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useBarcodeGun({
    onScan: (scannedCode) => {
      const clean = scannedCode.trim().replace(/[\s\r\n\t>]+/g, '');
      if (!clean) return;
      setScanStockState({ open: true, barcode: clean });
    },
    enabled:
      !scanStockState.open &&
      !isScannerOpen &&
      !isQuickRestockOpen &&
      !isInvoicesModalOpen &&
      !isReorderOpen &&
      !adjustTarget &&
      !barcodeTarget &&
      !batchTarget &&
      !isStockTakeOpen &&
      !isChangeLogOpen &&
      !isPurchasesOpen &&
      !isQuickStockExcelOpen,
  });

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 150);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [stockFilter, categoryFilter, pageSize]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (products.length === 0) loadProducts();
    if (batches.length === 0) loadBatches();
    if (invoices.length === 0) loadInvoices();
    loadMovements();
    loadSettings();

    const handleOpenModal = (e: any) => {
      const type = e.detail;
      if (type === 'bill_scanner') setIsScannerOpen(true);
      if (type === 'stock_take') setIsStockTakeOpen(true);
      if (type === 'reorder_assistant') setIsReorderOpen(true);
    };
    window.addEventListener('open-inventory-modal', handleOpenModal);
    return () => window.removeEventListener('open-inventory-modal', handleOpenModal);
  }, []);

  const loadMovements = async () => {
    // 1. Instant local load
    let logs = await db.stockMovements.orderBy('createdAt').reverse().limit(50).toArray().catch(() => []);

    // 2. Cross-check with purchase invoices: ensure all inwarded items appear in the audit movements
    try {
      const purchases = await db.purchaseInvoices.toArray().catch(() => []);
      if (purchases.length > 0) {
        const existingRefReasons = new Set(logs.map(l => `${l.productName}_${l.reason}`));
        let addedAny = false;

        for (const p of purchases) {
          if (Array.isArray(p.items)) {
            for (const item of p.items) {
              const pName = item.matchedProductName || item.rawName;
              const reason = `Purchase Inward: Bill #${p.invoiceNumber} from ${p.supplierName}${item.freeQty ? ` (${item.qty} + ${item.freeQty} Free)` : ''}`;
              const key = `${pName}_${reason}`;

              if (!existingRefReasons.has(key)) {
                const totalQty = Number(item.qty || 0) + Number(item.freeQty || 0);
                const movement: StockMovement = {
                  id: `sm_pur_${p.id}_${item.productId || Math.random().toString(36).substring(2, 6)}`,
                  productId: item.productId || 'unknown',
                  productName: pName,
                  type: 'purchase',
                  quantityChange: totalQty,
                  previousStock: 0,
                  newStock: totalQty,
                  reason,
                  referenceId: p.id,
                  createdAt: p.createdAt || p.invoiceDate || new Date().toISOString()
                };
                await db.stockMovements.put(movement).catch(() => {});
                existingRefReasons.add(key);
                addedAny = true;
              }
            }
          }
        }
        if (addedAny) {
          logs = await db.stockMovements.orderBy('createdAt').reverse().limit(50).toArray().catch(() => []);
        }
      }
    } catch (_) {}

    // 3. Supabase Cloud Sync: Fetch recent cloud movements
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data: cloudLogs } = await client
          .from('stock_movements')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50);

        if (cloudLogs && cloudLogs.length > 0) {
          for (const row of cloudLogs) {
            const m: StockMovement = {
              id: row.id,
              productId: row.product_id,
              productName: row.product_name,
              type: row.type,
              quantityChange: Number(row.quantity_change),
              previousStock: Number(row.previous_stock),
              newStock: Number(row.new_stock),
              reason: row.reason,
              referenceId: row.reference_id,
              createdAt: row.created_at
            };
            await db.stockMovements.put(m).catch(() => {});
          }
          logs = await db.stockMovements.orderBy('createdAt').reverse().limit(50).toArray().catch(() => []);
        } else if (logs.length > 0) {
          // Cloud has 0 movements, push local movements up so deployed/remote counters see history
          const toPush = logs.slice(0, 50).map(m => ({
            id: m.id,
            product_id: m.productId,
            product_name: m.productName,
            type: m.type,
            quantity_change: Number(m.quantityChange),
            previous_stock: Number(m.previousStock || 0),
            new_stock: Number(m.newStock || 0),
            reason: m.reason,
            reference_id: m.referenceId || null,
            created_at: m.createdAt
          }));
          await client.from('stock_movements').upsert(toPush, { onConflict: 'id' });
        }
      }
    } catch (_) {}

    // 4. Clean up any duplicate movements by unique key (product + change + reason + reference)
    const uniqueMap = new Map<string, StockMovement>();
    const duplicateIdsToDelete: string[] = [];

    for (const log of logs) {
      const dedupKey = `${log.productName}_${log.quantityChange}_${log.reason}_${log.referenceId || ''}_${log.createdAt.slice(0, 16)}`;
      if (uniqueMap.has(dedupKey)) {
        duplicateIdsToDelete.push(log.id);
      } else {
        uniqueMap.set(dedupKey, log);
      }
    }

    if (duplicateIdsToDelete.length > 0) {
      await db.stockMovements.bulkDelete(duplicateIdsToDelete).catch(() => {});
    }

    setMovements(Array.from(uniqueMap.values()));
  };

  const handleClearMovements = async () => {
    if (window.confirm('Clear all stock movement logs?')) {
      await db.stockMovements.clear();
      const client = getSupabaseClient();
      if (client) {
        try {
          await client.from('stock_movements').delete().neq('id', 'all_rows_delete');
        } catch (_) {}
      }
      setMovements([]);
      onToast('success', 'Logs cleared', 'All stock movement logs have been deleted.');
    }
  };

  const handleAuditAndReconcile = async () => {
    setIsAuditing(true);
    try {
      const res = await auditAndReconcileAllStock();
      await loadProducts(true);
      await loadMovements();
      if (res.mismatchesFound > 0) {
        onToast(
          'success',
          'Stock Reconciled!',
          `Fixed ${res.mismatchesFound} product mismatch(es). All stocks now 100% align with audit logs.`
        );
      } else {
        onToast(
          'success',
          'Audit Passed (100% Match)',
          `All ${res.totalAudited} product stocks perfectly match inward and outward movement logs.`
        );
      }
    } catch (err: any) {
      onToast('error', 'Audit Failed', err.message || 'Unable to reconcile stocks');
    } finally {
      setIsAuditing(false);
    }
  };

  const lowStockItems = useMemo(
    () => products.filter(p => p.stockQty > 0 && p.stockQty <= p.minStockLevel),
    [products]
  );
  const outOfStockItems = useMemo(
    () => products.filter(p => p.stockQty <= 0),
    [products]
  );

  // Dead Stock calculation: active stock > 0 with no sale in the last 30 days
  const thirtyDaysAgoMs = useMemo(() => Date.now() - 30 * 24 * 60 * 60 * 1000, [invoices.length]);
  const lastSoldMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of invoices) {
      if (inv.status === 'cancelled' || inv.invoiceType === 'quotation') continue;
      const invTime = new Date(inv.createdAt || inv.date).getTime();
      if (!Number.isFinite(invTime)) continue;
      for (const item of inv.items || []) {
        const prev = map.get(item.productId) || 0;
        if (invTime > prev) map.set(item.productId, invTime);
      }
    }
    return map;
  }, [invoices]);

  const deadStockItems = useMemo(
    () =>
      products.filter(p => {
        if (p.stockQty <= 0) return false;
        const lastSold = lastSoldMap.get(p.id);
        return !lastSold || lastSold < thirtyDaysAgoMs;
      }),
    [products, lastSoldMap, thirtyDaysAgoMs]
  );

  const categories = useMemo(
    () => Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort(),
    [products]
  );

  const batchCountByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of batches) {
      if (b.isActive === false) continue;
      map.set(b.productId, (map.get(b.productId) || 0) + 1);
    }
    return map;
  }, [batches]);

  const handleInlineStep = async (product: Product, delta: number) => {
    if (savingRowId === product.id) return;
    if (product.stockQty + delta < 0) return;
    setSavingRowId(product.id);
    try {
      await adjustStock(product.id, delta, 'Inline quick stock edit');
      loadMovements();
    } catch (err: any) {
      onToast('error', 'Update Failed', err?.message || 'Could not update stock');
    } finally {
      setSavingRowId(null);
    }
  };

  const handleInlineDirectSave = async (product: Product) => {
    const parsed = parseFloat(inlineQtyInput);
    setInlineEditingId(null);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed === product.stockQty) return;
    setSavingRowId(product.id);
    try {
      await adjustStock(product.id, parsed - product.stockQty, 'Inline quick stock edit');
      loadMovements();
    } catch (err: any) {
      onToast('error', 'Update Failed', err?.message || 'Could not update stock');
    } finally {
      setSavingRowId(null);
    }
  };

  const { totalCostValuation, totalMrpValuation } = useMemo(() => {
    let cost = 0;
    let mrp = 0;
    for (const p of products) {
      cost += p.purchaseRate * p.stockQty;
      mrp += p.mrp * p.stockQty;
    }
    return { totalCostValuation: cost, totalMrpValuation: mrp };
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      if (stockFilter === 'low' && !(p.stockQty > 0 && p.stockQty <= p.minStockLevel)) return false;
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (stockFilter === 'dead') {
        if (p.stockQty <= 0) return false;
        const lastSold = lastSoldMap.get(p.id);
        if (lastSold && lastSold >= thirtyDaysAgoMs) return false;
      }
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (debouncedSearch.trim() && !matchesProductFreeText(p, debouncedSearch)) {
        return false;
      }
      return true;
    });
  }, [products, stockFilter, categoryFilter, debouncedSearch, lastSoldMap, thirtyDaysAgoMs]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, safePage, pageSize]);

  const valuationProducts = useMemo(
    () =>
      products
        .filter(p => p.stockQty > 0)
        .sort((a, b) => b.purchaseRate * b.stockQty - a.purchaseRate * a.stockQty),
    [products]
  );
  const valTotalPages = Math.max(1, Math.ceil(valuationProducts.length / pageSize));
  const safeValPage = Math.min(valPage, valTotalPages);
  const paginatedValuation = useMemo(() => {
    const start = (safeValPage - 1) * pageSize;
    return valuationProducts.slice(start, start + pageSize);
  }, [valuationProducts, safeValPage, pageSize]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] gap-3 font-sans text-[#172B4D] pb-28 md:pb-4">
      {/* ===================================================================== */}
      {/* MOBILE iOS 27 VIEW (< 768px)                                          */}
      {/* ===================================================================== */}
      <div className="md:hidden space-y-4">
        <IosLargeTitleBar
          title="Stock"
          leadingAction={
            <button
              type="button"
              onClick={() => setMobileMoreMenuOpen(true)}
              aria-label="Stock actions"
              className="w-11 h-11 rounded-full bg-[rgba(118,118,128,0.12)] text-[#0066CC] flex items-center justify-center cursor-pointer"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>
          }
          trailingActions={
            <button
              type="button"
              onClick={() => setMobileAddMenuOpen(true)}
              aria-label="Add stock"
              className="w-11 h-11 rounded-full bg-[#0066CC] text-white flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>
          }
        >
          <IosSearchField
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search"
            trailingAction={
              <button
                type="button"
                onClick={() => setScanStockState({ open: true, barcode: '' })}
                aria-label="Scan barcode"
                className="w-10 h-10 rounded-full text-[#0066CC] flex items-center justify-center cursor-pointer"
              >
                <Barcode className="w-5 h-5" />
              </button>
            }
          />

          {inventoryTab === 'stock' && (
            <>
              <IosSegmentedControl
                value={stockFilter}
                onChange={setStockFilter}
                options={[
                  { id: 'all', label: `All (${products.length})` },
                  { id: 'low', label: `Low (${lowStockItems.length})` },
                  { id: 'out', label: `Out (${outOfStockItems.length})` },
                  { id: 'dead', label: `30d+ (${deadStockItems.length})` },
                ]}
              />

              {categories.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 bg-white text-black rounded-[14px] text-[15px] border-0 focus:outline-none"
                  >
                    <option value="ALL">All categories ({categories.length})</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}
        </IosLargeTitleBar>

        {/* Summary Inset Group */}
        <IosInsetGroup>
          <IosListRow
            title="Total items"
            subtitle={
              lowStockItems.length + outOfStockItems.length > 0
                ? `${lowStockItems.length} low, ${outOfStockItems.length} out of stock`
                : 'All items healthy'
            }
            trailing={
              <span className="text-[17px] font-semibold text-black tabular-nums">
                {products.length.toLocaleString('en-IN')}
              </span>
            }
          />
          <IosListRow
            title={inventoryTab === 'valuation' ? 'Back to stock list' : 'Stock valuation'}
            subtitle={`Retail MRP ${formatCurrency(totalMrpValuation, false)}`}
            trailing={
              <span className="text-[17px] font-semibold text-[#15803D] tabular-nums">
                {formatCurrency(totalCostValuation, false)}
              </span>
            }
            showChevron
            onClick={() => setInventoryTab(inventoryTab === 'stock' ? 'valuation' : 'stock')}
          />
        </IosInsetGroup>

        {/* Main Content: Stock List or Valuation List */}
        {inventoryTab === 'stock' ? (
          filteredProducts.length === 0 ? (
            <IosEmptyState
              icon={<Boxes className="w-6 h-6" />}
              title={products.length === 0 ? 'No stock yet' : 'No matching items'}
              description={
                products.length === 0
                  ? 'Add stock from a purchase bill, quick restock, or Excel sheet.'
                  : 'Try a different search or filter.'
              }
              actionLabel={products.length === 0 ? 'Add stock' : 'Clear filters'}
              onAction={() => {
                if (products.length === 0) {
                  setMobileAddMenuOpen(true);
                } else {
                  setSearchQuery('');
                  setCategoryFilter('ALL');
                  setStockFilter('all');
                }
              }}
            />
          ) : (
            <>
              <IosInsetGroup
                header={`${filteredProducts.length.toLocaleString('en-IN')} items`}
              >
                {paginatedProducts.map((p) => {
                  const isOut = p.stockQty <= 0;
                  const isLow = p.stockQty > 0 && p.stockQty <= p.minStockLevel;
                  const statusLabel = isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock';
                  const statusColor = isOut
                    ? 'text-[#D70015]'
                    : isLow
                    ? 'text-[#D97706]'
                    : 'text-[#15803D]';
                  return (
                    <IosListRow
                      key={p.id}
                      title={p.name}
                      subtitle={`${p.category} · Min ${p.minStockLevel} ${p.unit}`}
                      trailing={
                        <div className="text-right tabular-nums">
                          <div className="text-[17px] font-semibold text-black">
                            {p.stockQty} {p.unit}
                          </div>
                          <div className={`text-[12px] font-medium ${statusColor}`}>
                            {statusLabel}
                          </div>
                        </div>
                      }
                      showChevron
                      onClick={() => setSelectedMobileProduct(p)}
                    />
                  );
                })}
              </IosInsetGroup>

              {totalPages > 1 && (
                <div className="flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="min-h-[44px] px-4 rounded-full bg-white text-[#0066CC] text-[15px] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="text-[15px] text-[rgba(60,60,67,0.68)] tabular-nums">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="min-h-[44px] px-4 rounded-full bg-white text-[#0066CC] text-[15px] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )
        ) : (
          <IosInsetGroup header="Valuation report">
            <IosListRow
              title="Purchase cost"
              trailing={
                <span className="text-[17px] font-semibold text-black tabular-nums">
                  {formatCurrency(totalCostValuation)}
                </span>
              }
            />
            <IosListRow
              title="Retail MRP"
              trailing={
                <span className="text-[17px] font-semibold text-black tabular-nums">
                  {formatCurrency(totalMrpValuation)}
                </span>
              }
            />
            <IosListRow
              title="Estimated profit"
              trailing={
                <span className="text-[17px] font-semibold text-[#15803D] tabular-nums">
                  {formatCurrency(Math.max(0, totalMrpValuation - totalCostValuation))}
                </span>
              }
            />
            {paginatedValuation.slice(0, 20).map((p) => {
              const cost = p.purchaseRate * p.stockQty;
              const mrpTotal = p.mrp * p.stockQty;
              return (
                <IosListRow
                  key={p.id}
                  title={p.name}
                  subtitle={`${p.stockQty} ${p.unit} · Cost ₹${p.purchaseRate.toFixed(0)}`}
                  trailing={
                    <div className="text-right tabular-nums">
                      <div className="text-[15px] font-semibold text-black">
                        {formatCurrency(cost)}
                      </div>
                      <div className="text-[12px] text-[rgba(60,60,67,0.68)]">
                        MRP {formatCurrency(mrpTotal)}
                      </div>
                    </div>
                  }
                />
              );
            })}
          </IosInsetGroup>
        )}
      </div>

      {/* Mobile Bottom Sheet for Selected Item */}
      <IosBottomSheet
        isOpen={Boolean(selectedMobileProduct)}
        onClose={() => setSelectedMobileProduct(null)}
        title={selectedMobileProduct?.name}
        subtitle={
          selectedMobileProduct
            ? `${selectedMobileProduct.category}${selectedMobileProduct.barcode ? ` · ${selectedMobileProduct.barcode}` : ''}`
            : undefined
        }
        detent="auto"
      >
        {selectedMobileProduct && (() => {
          const liveProd = products.find((x) => x.id === selectedMobileProduct.id) || selectedMobileProduct;
          const bCount = batchCountByProductId.get(liveProd.id) || 0;
          return (
            <div className="space-y-4">
              <IosInsetGroup>
                <IosListRow
                  title="Current stock"
                  subtitle={`Minimum level ${liveProd.minStockLevel} ${liveProd.unit}`}
                  trailing={
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingRowId === liveProd.id || liveProd.stockQty <= 0}
                        onClick={() => handleInlineStep(liveProd, -1)}
                        aria-label="Decrease stock by 1"
                        className="w-11 h-11 rounded-full bg-[rgba(118,118,128,0.12)] text-black flex items-center justify-center disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="w-5 h-5" />
                      </button>
                      <span className="min-w-[56px] text-center text-[17px] font-semibold text-black tabular-nums">
                        {liveProd.stockQty} {liveProd.unit}
                      </span>
                      <button
                        type="button"
                        disabled={savingRowId === liveProd.id}
                        onClick={() => handleInlineStep(liveProd, 1)}
                        aria-label="Increase stock by 1"
                        className="w-11 h-11 rounded-full bg-[rgba(118,118,128,0.12)] text-[#0066CC] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                    </div>
                  }
                />
              </IosInsetGroup>

              <IosInsetGroup>
                <IosListRow
                  title="Adjust stock"
                  subtitle="Add or remove with reason"
                  leading={<SlidersHorizontal className="w-5 h-5 text-[#0066CC]" />}
                  showChevron
                  onClick={() => {
                    setSelectedMobileProduct(null);
                    setAdjustTarget(liveProd);
                  }}
                />
                <IosListRow
                  title="MRP batches"
                  subtitle={bCount > 0 ? `${bCount} active batch(es)` : 'Manage batch pricing & expiry'}
                  leading={<Layers className="w-5 h-5 text-[#0066CC]" />}
                  showChevron
                  onClick={() => {
                    setSelectedMobileProduct(null);
                    setBatchTarget(liveProd);
                  }}
                />
                <IosListRow
                  title="Edit barcode"
                  subtitle={liveProd.barcode || 'Assign or update barcode'}
                  leading={<Barcode className="w-5 h-5 text-[#0066CC]" />}
                  showChevron
                  onClick={() => {
                    setSelectedMobileProduct(null);
                    setBarcodeTarget(liveProd);
                  }}
                />
              </IosInsetGroup>
            </div>
          );
        })()}
      </IosBottomSheet>

      {/* Mobile Action Menus */}
      <IosActionMenu
        isOpen={mobileAddMenuOpen}
        onClose={() => setMobileAddMenuOpen(false)}
        title="Add stock"
        items={[
          {
            id: 'scan-bill',
            label: 'Scan purchase bill',
            subtitle: 'Camera, PDF, or ChatGPT SQL',
            icon: <Camera className="w-5 h-5" />,
            onSelect: () => setIsScannerOpen(true),
          },
          {
            id: 'quick-restock',
            label: 'Quick restock',
            subtitle: 'Fast barcode batch without bill',
            icon: <Zap className="w-5 h-5" />,
            onSelect: () => setIsQuickRestockOpen(true),
          },
          {
            id: 'quick-excel',
            label: 'Quick stock Excel',
            subtitle: 'Barcode, MRP, rates, qty, expiry',
            icon: <FileText className="w-5 h-5" />,
            onSelect: () => setIsQuickStockExcelOpen(true),
          },
          {
            id: 'inward-bills',
            label: 'Inward bills',
            subtitle: 'View saved purchase history',
            icon: <FileText className="w-5 h-5" />,
            onSelect: () => setIsInvoicesModalOpen(true),
          },
        ]}
      />

      <IosActionMenu
        isOpen={mobileMoreMenuOpen}
        onClose={() => setMobileMoreMenuOpen(false)}
        title="Stock options"
        items={[
          {
            id: 'vendors',
            label: 'Vendors & Product Lists',
            onSelect: () => setIsVendorsOpen(true),
          },
          {
            id: 'purchases',
            label: 'Purchases',
            subtitle: 'Supplier bills & purchase memos',
            icon: <FileText className="w-5 h-5" />,
            onSelect: () => setIsPurchasesOpen(true),
          },
          {
            id: 'reorder',
            label: `Reorder PO${lowStockItems.length + outOfStockItems.length > 0 ? ` (${lowStockItems.length + outOfStockItems.length})` : ''}`,
            subtitle: 'Low-stock reorder assistant',
            icon: <AlertTriangle className="w-5 h-5" />,
            onSelect: () => setIsReorderOpen(true),
          },
          {
            id: 'scan-stock',
            label: 'Scan stock',
            subtitle: 'Scan barcode to view MRP & adjust',
            icon: <Barcode className="w-5 h-5" />,
            onSelect: () => setScanStockState({ open: true, barcode: '' }),
          },
          {
            id: 'stock-take',
            label: 'Stock take',
            subtitle: 'Physical shelf count audit',
            icon: <PackageCheck className="w-5 h-5" />,
            onSelect: () => setIsStockTakeOpen(true),
          },
          {
            id: 'reconcile',
            label: isAuditing ? 'Reconciling...' : 'Reconcile stock',
            subtitle: 'Auto-fix stock balance drift',
            icon: <ShieldCheck className="w-5 h-5" />,
            disabled: isAuditing,
            onSelect: () => { void handleAuditAndReconcile(); },
          },
          {
            id: 'change-log',
            label: 'Change log report',
            subtitle: 'Audit edits & CSV export',
            icon: <History className="w-5 h-5" />,
            onSelect: () => setIsChangeLogOpen(true),
          },
          {
            id: 'toggle-valuation',
            label: inventoryTab === 'stock' ? 'Valuation report' : 'Stock balances',
            subtitle: inventoryTab === 'stock' ? 'View cost & MRP valuation' : 'Return to stock list',
            icon: <IndianRupee className="w-5 h-5" />,
            onSelect: () => setInventoryTab(inventoryTab === 'stock' ? 'valuation' : 'stock'),
          },
        ]}
      />

      {/* ===================================================================== */}
      {/* DESKTOP & TABLET VIEW (>= 768px — UNTOUCHED)                          */}
      {/* ===================================================================== */}
      {/* Header Actions Bar */}
      <Card padding="md" className="hidden md:flex flex-col sm:flex-row items-stretch sm:items-center justify-between shadow-none rounded-none border-[#CDD2D6] shrink-0 gap-3">
        <div>
          <h2 className="text-[22px] leading-[28px] tracking-[-0.25px] font-semibold text-[#171B1F]">
            Retail Inventory &amp; Valuation
          </h2>
          <p className="text-sm text-[#4C555E] mt-0.5">
            Monitor stock balances, cost valuation, and supplier purchase bills.
          </p>
        </div>

        <div ref={menuContainerRef} className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setOpenMenu(null);
              setIsVendorsOpen(true);
            }}
            leftIcon={<FileText className="w-3.5 h-3.5 text-[#2161E8]" />}
            title="Vendor Database, Vendor Product Catalogs & Balance Payments"
          >
            Vendors
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setOpenMenu(null);
              setIsPurchasesOpen(true);
            }}
            leftIcon={<FileText className="w-3.5 h-3.5 text-[#64748B]" />}
            title="Select Supplier, Create Purchase Memo or Upload/Scan Invoice"
          >
            Purchases
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setOpenMenu(null);
              setIsReorderOpen(true);
            }}
            leftIcon={<AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" />}
            title="Open Smart Low-Stock Reorder PO Assistant"
          >
            <span>Reorder PO</span>
            {lowStockItems.length + outOfStockItems.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-semibold text-[#B45309]">
                {lowStockItems.length + outOfStockItems.length}
              </span>
            )}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setScanStockState({ open: true, barcode: '' })}
            leftIcon={<Barcode className="w-3.5 h-3.5 text-[#64748B]" />}
            title="Scan barcode to view MRP & add/reduce stock"
          >
            Scan Stock
          </Button>

          {/* Primary Action: Add Stock */}
          <div className="relative">
            <Button
              variant="primary"
              size="sm"
              fullWidth
              onClick={() => setOpenMenu((prev) => (prev === 'add' ? null : 'add'))}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              rightIcon={<ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'add' ? 'rotate-180' : ''}`} />}
            >
              Add Stock
            </Button>
            {openMenu === 'add' && (
              <div className="absolute right-0 top-full mt-1.5 w-56 bg-white border border-[#D8E1EC] rounded-xl shadow-xl p-1.5 z-30 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setIsScannerOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#EFF6FF] flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <div>
                    <div className="font-bold text-[#172B4D]">Scan Purchase Bill</div>
                    <div className="text-[10px] text-[#64748B]">Camera, PDF, or ChatGPT SQL</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setIsQuickRestockOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#ECFDF5] flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <Zap className="w-4 h-4 text-[#059669] shrink-0" />
                  <div>
                    <div className="font-bold text-[#172B4D]">Quick Restock</div>
                    <div className="text-[10px] text-[#64748B]">Fast barcode batch (no bill)</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setIsQuickStockExcelOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#FFFBEB] flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#D97706] shrink-0" />
                  <div>
                    <div className="font-bold text-[#172B4D]">Quick Stock Excel (6-Col)</div>
                    <div className="text-[10px] text-[#64748B]">Barcode, MRP, Rates, Qty, Expiry</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setIsInvoicesModalOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#F8FAFC] flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#64748B] shrink-0" />
                  <div>
                    <div className="font-bold text-[#172B4D]">Inward Bills</div>
                    <div className="text-[10px] text-[#64748B]">View saved purchase history</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* 3. Stock Audit & Corrections Dropdown */}
          <div className="relative flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'audit' ? null : 'audit'))}
              className="w-full px-3 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Stock Audit</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'audit' ? 'rotate-180' : ''}`} />
            </button>
            {openMenu === 'audit' && (
              <div className="absolute right-0 top-full mt-1.5 w-56 bg-white border border-[#D8E1EC] rounded-xl shadow-xl p-1.5 z-30 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setAdjustTarget(filteredProducts[0] ?? null);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#F5F3FF] flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#7C3AED] shrink-0" />
                  <div>
                    <div className="font-bold text-[#172B4D]">Adjust Stock</div>
                    <div className="text-[10px] text-[#64748B]">Single-item +/- with reason</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setIsStockTakeOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#F0FDFA] flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <PackageCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <div>
                    <div className="font-bold text-[#172B4D]">Stock Take</div>
                    <div className="text-[10px] text-[#64748B]">Physical shelf count audit</div>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isAuditing}
                  onClick={() => {
                    setOpenMenu(null);
                    handleAuditAndReconcile();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#F0F9FF] disabled:opacity-50 flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <ShieldCheck className={`w-4 h-4 text-[#0284C7] shrink-0 ${isAuditing ? 'animate-spin' : ''}`} />
                  <div>
                    <div className="font-bold text-[#172B4D]">{isAuditing ? 'Auditing...' : 'Reconcile Stock'}</div>
                    <div className="text-[10px] text-[#64748B]">Auto-fix stock balance drift</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setIsChangeLogOpen(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left hover:bg-[#FFFBEB] flex items-center gap-2.5 text-xs cursor-pointer"
                >
                  <History className="w-4 h-4 text-[#D97706] shrink-0" />
                  <div>
                    <div className="font-bold text-[#172B4D]">Change Log Report</div>
                    <div className="text-[10px] text-[#64748B]">Non-Admin edits & CSV export</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Metrics Row - Clean Ledger Stats */}
      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
        <Card padding="md" className="flex flex-col justify-between rounded-none border-[#CDD2D6] shadow-none">
          <span className="text-sm font-medium text-[#4C555E]">Total items</span>
          <div className="mt-1.5">
            <div className="text-[32px] leading-[36px] tracking-[-0.5px] font-bold text-[#171B1F] tabular-nums flex items-baseline gap-1.5">
              <span>{products.length.toLocaleString('en-IN')}</span>
              <span className="text-sm font-normal text-[#4C555E]">SKUs</span>
            </div>
            <p className="text-xs text-[#4C555E] mt-1 truncate">Active product catalog</p>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between rounded-none border-[#CDD2D6] shadow-none">
          <span className="text-sm font-medium text-[#4C555E]">Low stock</span>
          <div className="mt-1.5">
            <div className="text-[32px] leading-[36px] tracking-[-0.5px] font-bold text-[#171B1F] tabular-nums flex items-baseline gap-1.5">
              <span>{lowStockItems.length.toLocaleString('en-IN')}</span>
              <span className="text-sm font-normal text-[#4C555E]">items</span>
            </div>
            <p className="text-xs text-[#4C555E] mt-1 truncate">Below reorder minimum</p>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between rounded-none border-[#CDD2D6] shadow-none">
          <span className="text-sm font-medium text-[#4C555E]">Out of stock</span>
          <div className="mt-1.5">
            <div className="text-[32px] leading-[36px] tracking-[-0.5px] font-bold text-[#C62828] tabular-nums flex items-baseline gap-1.5">
              <span>{outOfStockItems.length.toLocaleString('en-IN')}</span>
              <span className="text-sm font-normal text-[#4C555E]">items</span>
            </div>
            <p className="text-xs text-[#4C555E] mt-1 truncate">Requires replenishment</p>
          </div>
        </Card>

        <Card padding="md" className="flex flex-col justify-between rounded-none border-[#CDD2D6] shadow-none">
          <span className="text-sm font-medium text-[#4C555E] truncate">Stock valuation</span>
          <div className="mt-1.5 min-w-0">
            <div
              className="text-[32px] leading-[36px] tracking-[-0.5px] font-bold text-[#15803D] tabular-nums truncate"
              title={`Cost Valuation: ${formatCurrency(totalCostValuation, true)}`}
            >
              {formatCurrency(totalCostValuation, false)}
            </div>
            <p
              className="text-sm text-[#4C555E] mt-1 tabular-nums truncate"
              title={`Retail MRP: ${formatCurrency(totalMrpValuation, true)}`}
            >
              MRP {formatCurrency(totalMrpValuation, false)}
            </p>
          </div>
        </Card>
      </div>

      {/* Main Content Split: Stock List & Movement Log */}
      <div className="hidden md:grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Stock Status Table & Valuation Tab */}
        <div className="col-span-1 lg:col-span-9 bg-white border border-[#CDD2D6] rounded-none overflow-hidden flex flex-col self-start">
          <div className="p-4 bg-white border-b border-[#CDD2D6] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => setInventoryTab('stock')}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-[6px] font-medium border transition-all cursor-pointer whitespace-nowrap ${
                  inventoryTab === 'stock'
                    ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                    : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'
                }`}
              >
                <Boxes className="w-4 h-4 shrink-0" />
                <span>Stock Balances</span>
              </button>
              <button
                type="button"
                onClick={() => setInventoryTab('valuation')}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-[6px] font-medium border transition-all cursor-pointer whitespace-nowrap ${
                  inventoryTab === 'valuation'
                    ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]'
                    : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'
                }`}
              >
                <IndianRupee className="w-4 h-4 shrink-0" />
                <span>Valuation Report</span>
              </button>
            </div>

            {inventoryTab === 'stock' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs self-stretch sm:self-auto justify-between">
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={`px-2.5 py-1.5 rounded-[6px] border transition-colors font-medium cursor-pointer text-center flex-1 sm:flex-initial tabular-nums ${stockFilter === 'all' ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]' : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'}`}
                >
                  All ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('low')}
                  className={`px-2.5 py-1.5 rounded-[6px] border transition-colors font-medium cursor-pointer text-center flex-1 sm:flex-initial tabular-nums ${stockFilter === 'low' ? 'bg-[#E8A317] text-[#171B1F] border-[#E8A317]' : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'}`}
                >
                  Low ({lowStockItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('out')}
                  className={`px-2.5 py-1.5 rounded-[6px] border transition-colors font-medium cursor-pointer text-center flex-1 sm:flex-initial tabular-nums ${stockFilter === 'out' ? 'bg-[#C62828] text-white border-[#C62828]' : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'}`}
                >
                  Out ({outOfStockItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('dead')}
                  className={`px-2.5 py-1.5 rounded-[6px] border transition-colors font-medium cursor-pointer text-center flex-1 sm:flex-initial tabular-nums ${stockFilter === 'dead' ? 'bg-[#171B1F] text-white border-[#171B1F]' : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'}`}
                  title="Items in stock with zero sales in the last 30 days"
                >
                  Dead 30d+ ({deadStockItems.length})
                </button>
              </div>
            )}
          </div>

          {/* Search & Category Filter Bar */}
          {inventoryTab === 'stock' && (
            <div className="px-4 py-2.5 bg-white border-b border-[#CDD2D6] flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <div className="flex-1">
                <Input
                  type="text"
                  inputSize="sm"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search item name, SKU, or scan barcode..."
                  leftIcon={<Search className="w-4 h-4" />}
                  className="text-sm rounded-[6px] border-[#CDD2D6]"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 px-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm font-normal text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
              >
                <option value="ALL">All Categories ({categories.length})</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          )}

          {inventoryTab === 'stock' ? (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-y-auto max-h-[360px]">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-[#EDEFF0] text-[#4C555E] font-medium sticky top-0 border-b border-[#CDD2D6] text-[13px]">
                    <tr>
                      <th className="p-2.5">Item name</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5 text-right">Current stock</th>
                      <th className="p-2.5 text-right">Min level</th>
                      <th className="p-2.5 text-center">Status</th>
                      <th className="p-2.5 text-center">Actions</th>
                    </tr>
                  </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                    {paginatedProducts.map((p) => {
                      const isOut = p.stockQty <= 0;
                      const isLow = p.stockQty > 0 && p.stockQty <= p.minStockLevel;
                      const lastSoldTs = lastSoldMap.get(p.id);
                      const daysSinceSale = lastSoldTs ? Math.floor((Date.now() - lastSoldTs) / (24 * 60 * 60 * 1000)) : null;
                      const isSavingRow = savingRowId === p.id;
                      return (
                        <tr key={p.id} className="hover:bg-[#F0F6FF] transition-colors">
                          <td className="p-2.5 font-semibold text-[#172B4D]">
                            <div>{p.name}</div>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              {p.barcode && (
                                <div className="text-[10px] font-mono text-[#64748B] flex items-center gap-1">
                                  <Barcode className="w-3 h-3 text-[#2563EB]" />
                                  <span>{p.barcode}</span>
                                  {p.alternateBarcodes && p.alternateBarcodes.length > 0 && (
                                    <span className="text-[9px] bg-[#DBEAFE] text-[#1E40AF] px-1 rounded font-bold">
                                      +{p.alternateBarcodes.length}
                                    </span>
                                  )}
                                </div>
                              )}
                              {stockFilter === 'dead' && (
                                <span className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded font-bold">
                                  {daysSinceSale !== null ? `${daysSinceSale}d no sale` : 'Never sold'} • Value {formatCurrency(p.purchaseRate * p.stockQty)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 text-[#64748B] text-[11px]">{p.category}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-[#172B4D]">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                disabled={isSavingRow || p.stockQty <= 0}
                                onClick={() => handleInlineStep(p, -1)}
                                className="w-6 h-6 rounded bg-[#F1F5F9] hover:bg-[#E2E8F0] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                                title="Decrease by 1"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              {inlineEditingId === p.id ? (
                                <input
                                  type="number"
                                  min={0}
                                  autoFocus
                                  value={inlineQtyInput}
                                  onChange={(e) => setInlineQtyInput(e.target.value)}
                                  onBlur={() => handleInlineDirectSave(p)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleInlineDirectSave(p);
                                    if (e.key === 'Escape') setInlineEditingId(null);
                                  }}
                                  className="w-16 px-1.5 py-0.5 text-right font-mono text-xs font-black border border-[#2563EB] rounded bg-white"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineEditingId(p.id);
                                    setInlineQtyInput(String(p.stockQty));
                                  }}
                                  className="min-w-[44px] px-1.5 py-0.5 rounded hover:bg-[#DBEAFE] text-right cursor-pointer"
                                  title="Click to type exact stock quantity"
                                >
                                  {p.stockQty} <span className="font-sans font-normal text-[10px] text-[#64748B]">{p.unit}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isSavingRow}
                                onClick={() => handleInlineStep(p, 1)}
                                className="w-6 h-6 rounded bg-[#F1F5F9] hover:bg-[#E2E8F0] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                                title="Increase by 1"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="p-2.5 text-right font-mono text-[#64748B]">{p.minStockLevel} {p.unit}</td>
                          <td className="p-2.5 text-center whitespace-nowrap">
                            {isOut ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#B91C1C]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" />
                                Out of stock
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#B45309]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#B45309]" />
                                Low stock
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#15803D]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" />
                                Healthy
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setBatchTarget(p)}
                                className="px-2.5 py-1 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-[11px] font-medium cursor-pointer transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                title={`Manage MRP batches for ${p.name}`}
                              >
                                <Layers className="w-3 h-3 text-[#64748B]" />
                                <span>Batch</span>
                                {(() => {
                                  const bCount = batchCountByProductId.get(p.id) || 0;
                                  return bCount > 0 ? (
                                    <span className="font-mono text-[10px] text-[#15803D] font-semibold">({bCount})</span>
                                  ) : null;
                                })()}
                              </button>
                              <button
                                type="button"
                                onClick={() => setBarcodeTarget(p)}
                                className="px-2.5 py-1 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-[11px] font-medium cursor-pointer transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                title={`Edit barcode for ${p.name}`}
                              >
                                <Barcode className="w-3 h-3 text-[#64748B]" /> Barcode
                              </button>
                              <button
                                type="button"
                                onClick={() => setAdjustTarget(p)}
                                className="px-2.5 py-1 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap"
                                title={`Adjust stock for ${p.name}`}
                              >
                                ± Adjust
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List View */}
              <div className="block md:hidden p-2.5 space-y-2 overflow-y-auto max-h-[calc(100vh-22rem)] min-h-[220px]">
                {paginatedProducts.map((p) => {
                  const isOut = p.stockQty <= 0;
                  const isLow = p.stockQty > 0 && p.stockQty <= p.minStockLevel;
                  return (
                    <Card key={p.id} padding="sm" className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 pr-1">
                        <div className="text-xs font-semibold text-[#10213F] truncate">{p.name}</div>
                        <div className="text-[11px] text-[#64748B] mt-0.5 truncate">
                          {p.category} • <span className="font-mono tabular-nums">Min: {p.minStockLevel} {p.unit}</span>
                        </div>
                        {p.barcode && (
                          <div className="text-[10px] font-mono text-[#2161E8] mt-0.5 truncate">
                            Barcode: {p.barcode}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0 flex flex-col items-end gap-1">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={savingRowId === p.id || p.stockQty <= 0}
                            onClick={() => handleInlineStep(p, -1)}
                            className="w-6 h-6 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[#10213F] disabled:opacity-40 flex items-center justify-center font-semibold cursor-pointer"
                          >
                            -
                          </button>
                          <div className="text-xs font-mono font-bold tabular-nums text-[#10213F] min-w-[44px] text-center">
                            {p.stockQty} <span className="font-sans font-normal text-[10px] text-[#64748B]">{p.unit}</span>
                          </div>
                          <button
                            type="button"
                            disabled={savingRowId === p.id}
                            onClick={() => handleInlineStep(p, 1)}
                            className="w-6 h-6 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[#10213F] disabled:opacity-40 flex items-center justify-center font-semibold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        {isOut ? (
                          <span className="text-[9px] min-w-[36px] text-center px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold border border-red-200">OUT</span>
                        ) : isLow ? (
                          <span className="text-[9px] min-w-[36px] text-center px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold border border-amber-200">LOW</span>
                        ) : (
                          <span className="text-[9px] min-w-[36px] text-center px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold border border-emerald-200">OK</span>
                        )}
                        <div className="flex items-center gap-1 mt-0.5">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => setBatchTarget(p)}
                            className="h-6 px-2 text-[10px]"
                          >
                            Batch{(() => {
                              const c = batchCountByProductId.get(p.id) || 0;
                              return c > 0 ? ` (${c})` : '';
                            })()}
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => setBarcodeTarget(p)}
                            className="h-6 px-2 text-[10px]"
                          >
                            Barcode
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => setAdjustTarget(p)}
                            className="h-6 px-2 text-[10px]"
                          >
                            ± Adjust
                          </Button>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>

              {filteredProducts.length > 0 && (
                <div className="px-3 py-2 bg-[#F8FAFC] border-t border-[#D8E1EC] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#64748B]">
                    Showing <strong className="text-[#172B4D]">{(safePage - 1) * pageSize + 1}</strong>–<strong className="text-[#172B4D]">{Math.min(safePage * pageSize, filteredProducts.length)}</strong> of <strong className="text-[#172B4D]">{filteredProducts.length}</strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      className="px-2 py-1 bg-white border border-[#D8E1EC] rounded-lg text-xs font-bold text-[#172B4D] cursor-pointer"
                    >
                      <option value={25}>25 / pg</option>
                      <option value={50}>50 / pg</option>
                      <option value={100}>100 / pg</option>
                    </select>
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1 bg-white border border-[#D8E1EC] rounded-lg font-bold text-[#172B4D] disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <span className="px-1.5 font-bold tabular-nums text-[#172B4D]">{safePage}/{totalPages}</span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="px-2.5 py-1 bg-white border border-[#D8E1EC] rounded-lg font-bold text-[#172B4D] disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Valuation Report View */
            <div className="flex-1 overflow-y-auto max-h-[500px] p-3 space-y-3">
              {/* Valuation Summary Header */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex sm:block items-center justify-between text-left sm:text-center min-w-0">
                  <div className="text-[11px] sm:text-[10px] font-bold text-blue-600 uppercase">Purchase Cost</div>
                  <div className="text-base sm:text-lg font-black text-blue-900 tabular-nums sm:mt-0.5 truncate">
                    {formatCurrency(totalCostValuation)}
                  </div>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex sm:block items-center justify-between text-left sm:text-center min-w-0">
                  <div className="text-[11px] sm:text-[10px] font-bold text-emerald-600 uppercase">Retail MRP</div>
                  <div className="text-base sm:text-lg font-black text-emerald-900 tabular-nums sm:mt-0.5 truncate">
                    {formatCurrency(totalMrpValuation)}
                  </div>
                </div>
                <div className="p-3 bg-violet-50 border border-violet-200 rounded-xl flex sm:block items-center justify-between text-left sm:text-center min-w-0">
                  <div className="text-[11px] sm:text-[10px] font-bold text-violet-600 uppercase">Potential Profit</div>
                  <div className="text-base sm:text-lg font-black text-violet-900 tabular-nums sm:mt-0.5 truncate">
                    {formatCurrency(Math.max(0, totalMrpValuation - totalCostValuation))}
                  </div>
                </div>
              </div>

              {/* Valuation Detailed Table */}
              <div className="hidden md:block border border-[#CDD2D6] rounded-none overflow-hidden">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-[#EDEFF0] text-[#4C555E] font-medium sticky top-0 border-b border-[#CDD2D6] text-[13px]">
                    <tr>
                      <th className="p-2">Item</th>
                      <th className="p-2 text-right">In Stock</th>
                      <th className="p-2 text-right">Cost Rate</th>
                      <th className="p-2 text-right">Sale Rate</th>
                      <th className="p-2 text-right">Total Cost</th>
                      <th className="p-2 text-right">Total MRP</th>
                      <th className="p-2 text-right">Est. Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {paginatedValuation.map((p) => {
                        const cost = p.purchaseRate * p.stockQty;
                        const mrp = p.mrp * p.stockQty;
                        const profit = mrp - cost;
                        return (
                          <tr key={p.id} className="hover:bg-[#F0F6FF] transition-colors">
                            <td className="p-2">
                              <div className="font-bold text-[#172B4D] truncate max-w-[160px]">{p.name}</div>
                              <div className="text-[10px] text-[#64748B] font-mono">{p.sku}</div>
                            </td>
                            <td className="p-2 text-right font-mono font-bold text-[#172B4D]">{p.stockQty} {p.unit}</td>
                            <td className="p-2 text-right font-mono text-[#64748B]">₹{p.purchaseRate.toFixed(2)}</td>
                            <td className="p-2 text-right font-mono text-[#64748B]">₹{p.saleRate.toFixed(2)}</td>
                            <td className="p-2 text-right font-mono font-bold text-blue-700">₹{cost.toFixed(0)}</td>
                            <td className="p-2 text-right font-mono font-bold text-emerald-700">₹{mrp.toFixed(0)}</td>
                            <td className="p-2 text-right font-mono font-black text-violet-700">
                              +₹{profit.toFixed(0)}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Valuation Cards */}
              <div className="block md:hidden space-y-2">
                {paginatedValuation.map((p) => {
                    const cost = p.purchaseRate * p.stockQty;
                    const mrp = p.mrp * p.stockQty;
                    return (
                      <div key={p.id} className="p-2.5 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl text-xs space-y-1">
                        <div className="font-bold text-[#172B4D] truncate">{p.name}</div>
                        <div className="flex items-center justify-between font-mono text-[11px] text-[#64748B]">
                          <span>Stock: <strong>{p.stockQty} {p.unit}</strong></span>
                          <span>Cost: <strong className="text-blue-700">₹{cost.toFixed(0)}</strong></span>
                          <span>MRP: <strong className="text-emerald-700">₹{mrp.toFixed(0)}</strong></span>
                        </div>
                      </div>
                    );
                  })}
              </div>

              {valuationProducts.length > pageSize && (
                <div className="px-3 py-2 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#64748B]">
                    Showing <strong className="text-[#172B4D]">{(safeValPage - 1) * pageSize + 1}</strong>–<strong className="text-[#172B4D]">{Math.min(safeValPage * pageSize, valuationProducts.length)}</strong> of <strong className="text-[#172B4D]">{valuationProducts.length}</strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeValPage <= 1}
                      onClick={() => setValPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1 bg-white border border-[#D8E1EC] rounded-lg font-bold text-[#172B4D] disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <span className="px-1.5 font-bold tabular-nums text-[#172B4D]">{safeValPage}/{valTotalPages}</span>
                    <button
                      type="button"
                      disabled={safeValPage >= valTotalPages}
                      onClick={() => setValPage((p) => Math.min(valTotalPages, p + 1))}
                      className="px-2.5 py-1 bg-white border border-[#D8E1EC] rounded-lg font-bold text-[#172B4D] disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Stock Movement History Log */}
        <div className="col-span-1 lg:col-span-3 bg-white border border-[#CDD2D6] rounded-none overflow-hidden flex flex-col self-start">
          <div className="p-3 bg-white border-b border-[#CDD2D6] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#171B1F] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#1F4E8C]" /> Recent stock movements
            </h3>
            <div className="flex items-center gap-1">
              {movements.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearMovements}
                  className="text-[#64748B] hover:text-[#B91C1C] p-1 rounded hover:bg-[#FEF2F2] cursor-pointer transition-colors"
                  title="Clear all stock movement logs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={loadMovements}
                className="text-[#64748B] hover:text-[#0F172A] p-1 rounded hover:bg-white border border-transparent hover:border-[#E2E8F0] cursor-pointer"
                title="Refresh logs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-[340px] lg:max-h-[360px] overflow-y-auto p-2.5 space-y-1.5 text-xs">
            {movements.length === 0 ? (
              <div className="py-12 text-center text-[#64748B] text-xs">
                No stock movement logs recorded yet.
              </div>
            ) : (
              movements.map((m) => {
                const matchedProd = products.find((p) => p.id === m.productId);
                return (
                  <div key={m.id} className="p-2.5 bg-[#EDEFF0]/40 border border-[#CDD2D6] rounded-none space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#171B1F] truncate">{m.productName}</span>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className={`font-semibold ${m.quantityChange > 0 ? 'text-[#15803D]' : 'text-[#C62828]'}`}>
                          {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                        </span>
                        {matchedProd && (
                          <span className="px-1.5 py-0.5 rounded-[4px] bg-white border border-[#CDD2D6] text-[11px] font-medium text-[#171B1F]">
                            Total: {matchedProd.stockQty} {matchedProd.unit}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#4C555E]">
                      <span className="truncate">{m.reason}</span>
                      <span className="tabular-nums whitespace-nowrap shrink-0">{formatDate(m.createdAt)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* AI Purchase Bill Scanner Modal */}
      <PurchaseBillScannerModal
        isOpen={isScannerOpen}
        onClose={() => {
          setIsScannerOpen(false);
          loadProducts(true);
    loadBatches(true);
          loadMovements();
        }}
        onToast={onToast}
      />

      {/* Past Purchase Invoices History Modal */}
      <PurchaseInvoicesModal
        isOpen={isInvoicesModalOpen}
        onClose={() => setIsInvoicesModalOpen(false)}
      />

      {/* Smart Low-Stock Reorder PO Assistant Modal */}
      <ReorderAssistantModal
        isOpen={isReorderOpen}
        onClose={() => {
          setIsReorderOpen(false);
          setPoInitialVendor(null);
        }}
        products={products}
        shopProfile={shopProfile}
        initialVendor={poInitialVendor}
        onToast={onToast}
      />

      {/* Vendor Database & Product Catalog Modal */}
      <VendorDirectoryModal
        isOpen={isVendorsOpen}
        onClose={() => setIsVendorsOpen(false)}
        onCreatePoForVendor={(sup) => {
          setPoInitialVendor(sup);
          setIsReorderOpen(true);
        }}
        onToast={onToast}
      />

      {/* Stock Adjustment Modal */}
      <ProductBatchesModal
        product={batchTarget}
        onClose={() => setBatchTarget(null)}
        onToast={onToast}
      />

      <StockAdjustmentModal
        isOpen={!!adjustTarget}
        onClose={() => {
          setAdjustTarget(null);
          loadProducts(true);
    loadBatches(true);
          loadMovements();
        }}
        product={adjustTarget}
        onToast={onToast}
      />

      {/* Stock Take Modal */}
      <StockTakeModal
        isOpen={isStockTakeOpen}
        onClose={() => {
          setIsStockTakeOpen(false);
          loadProducts(true);
    loadBatches(true);
          loadMovements();
        }}
        onToast={onToast}
      />

      {/* Per-Product Barcode Edit Modal */}
      <ProductBarcodeModal
        isOpen={!!barcodeTarget}
        onClose={() => {
          setBarcodeTarget(null);
          loadProducts(true);
    loadBatches(true);
        }}
        product={barcodeTarget}
        onToast={onToast}
      />

      {/* Quick Scan-to-Restock Batch Modal */}
      <QuickRestockModal
        isOpen={isQuickRestockOpen}
        onClose={() => {
          setIsQuickRestockOpen(false);
          loadProducts(true);
    loadBatches(true);
          loadMovements();
        }}
        onToast={onToast}
      />

      {/* Inventory Change Log Report Modal */}
      <InventoryChangeLogModal
        isOpen={isChangeLogOpen}
        onClose={() => setIsChangeLogOpen(false)}
        onToast={onToast}
      />

      <PurchasesModal
        isOpen={isPurchasesOpen}
        onClose={() => {
          setIsPurchasesOpen(false);
          loadProducts(true);
          loadBatches(true);
          loadMovements();
        }}
        onOpenScanBill={() => setIsScannerOpen(true)}
        onToast={onToast}
      />

      <ScanStockCardModal
        isOpen={scanStockState.open}
        initialBarcode={scanStockState.barcode}
        onClose={() => {
          setScanStockState({ open: false, barcode: '' });
          loadProducts(true);
          loadMovements();
        }}
        onToast={onToast}
      />

      <QuickStockExcelModal
        isOpen={isQuickStockExcelOpen}
        onClose={() => {
          setIsQuickStockExcelOpen(false);
          loadProducts(true);
          loadBatches(true);
          loadMovements();
        }}
        onToast={onToast}
      />
    </div>
  );
};
