import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Search, Plus, Package, Edit, Trash2, Download, Upload, 
  AlertTriangle, Eye, Power, ShieldCheck, Camera, Tag, Scan, Layers, Check, X
} from 'lucide-react';
import { useProductStore, getVisibleCategories } from '../../store/useProductStore';
import { useBarcodeGun } from '../../hooks/useBarcodeGun';
import { useBatchStore } from '../../store/useBatchStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { Modal } from '../common/Modal';
import { Badge } from '../common/Badge';
import { ProductDetailModal } from './ProductDetailModal';
import { BulkImportModal } from './BulkImportModal';
import { BarcodeGeneratorModal } from './BarcodeGeneratorModal';
import { PurchaseBillScannerModal } from '../inventory/PurchaseBillScannerModal';
import { ProductBatchesModal } from '../inventory/ProductBatchesModal';
import { CameraScannerModal } from '../common/CameraScannerModal';
import { playBeep, playError } from '../../utils/audio';
import { matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';
import type { Product, UnitType, GstRate, TaxType } from '../../types';
import { ProductSchema } from '../../utils/validation';
import { runProductsImportTestSuite, TestCaseResult } from '../../lib/importTester';

interface ProductsSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  isAddModalOpenFromExternal?: boolean;
  onCloseExternalModal?: () => void;
}

export const ProductsSection: React.FC<ProductsSectionProps> = ({ 
  onToast, 
  isAddModalOpenFromExternal = false, 
  onCloseExternalModal 
}) => {
  const { 
    products, customCategories, hiddenCategories, isLoading, searchQuery, selectedCategory, statusFilter,
    setSearchQuery, setSelectedCategory, setStatusFilter, addCustomCategory, renameCategory, deleteCategory, loadProducts, addProduct, updateProduct, 
    toggleProductActiveStatus, deleteProduct, adjustStock, seedDefaultProducts, commitBatchImport 
  } = useProductStore();

  const allCategories = useMemo(() => {
    return getVisibleCategories(products, customCategories, hiddenCategories, true);
  }, [customCategories, hiddenCategories, products]);

  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [manageCatInput, setManageCatInput] = useState('');
  const [editingCatName, setEditingCatName] = useState<string | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');
  const [isRenamingCat, setIsRenamingCat] = useState(false);

  const { shopProfile, loadSettings } = useSettingsStore();
  const { batches, loadBatches } = useBatchStore();
  const [batchTargetProduct, setBatchTargetProduct] = useState<Product | null>(null);

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isBarcodeModalOpen, setIsBarcodeModalOpen] = useState(false);
  const [barcodeTargetProduct, setBarcodeTargetProduct] = useState<Product | null>(null);
  
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [stockChangeQty, setStockChangeQty] = useState<number>(10);
  const [stockReason, setStockReason] = useState<string>('New Stock Purchase');
  const [testResults, setTestResults] = useState<TestCaseResult[] | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<'form' | 'catalog'>('form');

  // Form State
  const [formData, setFormData] = useState({
    sku: '',
    barcode: '',
    name: '',
    category: 'Shirts & Casuals',
    packInfo: 'Size L',
    unit: 'Pcs' as UnitType,
    mrp: 699,
    purchaseRate: 350,
    saleRate: 599,
    hsnCode: '6205',
    gstRate: 12 as GstRate,
    taxType: 'inclusive' as TaxType,
    stockQty: 25,
    minStockLevel: 5,
    isActive: true
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  useBarcodeGun({
    onScan: (scannedCode) => {
      const cleanCode = scannedCode.trim().replace(/[\s\r\n\t>]+/g, '');
      if (!cleanCode) return;
      if (isModalOpen) {
        setFormData((prev) => ({ ...prev, barcode: cleanCode }));
        playBeep();
      } else {
        setSearchQuery(cleanCode);
        playBeep();
      }
    },
    enabled: !isManageCategoriesOpen && !isBulkImportOpen && !isDetailModalOpen && !isStockModalOpen && !isBarcodeModalOpen && !isBarcodeScannerOpen && !isScannerOpen
  });

  useEffect(() => {
    if (products.length === 0) {
      loadProducts();
    }
    loadSettings();
  }, []);

  useBarcodeGun({
    onScan: (scannedCode) => {
      const cleanCode = scannedCode.trim().replace(/[\s\r\n\t>]+/g, '');
      if (!cleanCode) return;
      if (isModalOpen) {
        setFormData((prev) => ({ ...prev, barcode: cleanCode }));
        playBeep();
      } else {
        setSearchQuery(cleanCode);
        playBeep();
      }
    },
    enabled: !isManageCategoriesOpen && !isBulkImportOpen && !isDetailModalOpen && !isStockModalOpen && !isBarcodeModalOpen && !isBarcodeScannerOpen && !isScannerOpen
  });

  useEffect(() => {
    if (isAddModalOpenFromExternal) {
      handleOpenAddModal();
    }
  }, [isAddModalOpenFromExternal]);

  const handleOpenAddModal = () => {
    setEditingProduct(null);
    setFormData({
      sku: '',
      barcode: '',
      name: '',
      category: allCategories.find((c) => c !== 'All Categories') || 'Uncategorized',
      packInfo: 'Size L',
      unit: 'Pcs',
      mrp: 699,
      purchaseRate: 350,
      saleRate: 599,
      hsnCode: '6205',
      gstRate: 12,
      taxType: 'inclusive',
      stockQty: 25,
      minStockLevel: 5,
      isActive: true
    });
    setFormErrors({});
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setFormData({
      sku: prod.sku,
      barcode: prod.barcode,
      name: prod.name,
      category: prod.category,
      packInfo: prod.packInfo || '1 Pcs',
      unit: prod.unit,
      mrp: prod.mrp,
      purchaseRate: prod.purchaseRate,
      saleRate: prod.saleRate,
      hsnCode: prod.hsnCode,
      gstRate: prod.gstRate,
      taxType: prod.taxType,
      stockQty: prod.stockQty,
      minStockLevel: prod.minStockLevel,
      isActive: prod.isActive
    });
    setFormErrors({});
    setIsModalOpen(true);
  };

  const handleBarcodeScanned = (scannedCode: string) => {
    const code = scannedCode.trim().replace(/[\s\r\n\t>]+/g, '');
    if (!code) return;

    if (scannerMode === 'form') {
      const existing = products.find(
        p => {
          const b = (p.barcode || '').trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase();
          return b && b === code.toLowerCase() && p.id !== editingProduct?.id;
        }
      );

      setFormData(prev => ({ ...prev, barcode: code }));
      setIsBarcodeScannerOpen(false);

      if (existing) {
        playError();
        setFormErrors(prev => ({
          ...prev,
          barcode: `⚠️ Barcode "${code}" is already assigned to "${existing.name}" (SKU: ${existing.sku}).`
        }));
        onToast('error', 'Duplicate Barcode', `Already assigned to "${existing.name}".`);
      } else {
        playBeep();
        setFormErrors(prev => {
          const next = { ...prev };
          delete next.barcode;
          return next;
        });
        onToast('success', 'Barcode Captured', `Company barcode "${code}" saved to item.`);
        setTimeout(() => {
          nameInputRef.current?.focus();
        }, 200);
      }
    } else {
      // Catalog Quick-Scan: find existing product or pre-fill new product
      setIsBarcodeScannerOpen(false);
      const existing = products.find(
        p => {
          const b = (p.barcode || '').trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase();
          const s = (p.sku || '').trim().toLowerCase();
          return (b && b === code.toLowerCase()) || (s && s === code.toLowerCase());
        }
      );

      if (existing) {
        playBeep();
        setSearchQuery(code);
        setViewingProduct(existing);
        setIsDetailModalOpen(true);
        onToast('info', 'Product Found', `Showing details for "${existing.name}".`);
      } else {
        playBeep();
        setEditingProduct(null);
        setFormData({
          sku: code,
          barcode: code,
          name: '',
          category: 'Shirts & Casuals',
          packInfo: 'Size L',
          unit: 'Pcs',
          mrp: 699,
          purchaseRate: 350,
          saleRate: 599,
          hsnCode: '6205',
          gstRate: 12,
          taxType: 'inclusive',
          stockQty: 25,
          minStockLevel: 5,
          isActive: true
        });
        setFormErrors({});
        setIsModalOpen(true);
        onToast('success', 'New Item Barcode Scanned', `Scanned "${code}". Fill details to create product.`);
        setTimeout(() => {
          nameInputRef.current?.focus();
        }, 250);
      }
    }
  };

  const handleBarcodeInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const code = formData.barcode.trim();
      if (code) {
        const existing = products.find(
          p => p.barcode && p.barcode.toLowerCase().trim() === code.toLowerCase() && p.id !== editingProduct?.id
        );
        if (existing) {
          playError();
          setFormErrors(prev => ({
            ...prev,
            barcode: `⚠️ Barcode "${code}" is already assigned to "${existing.name}".`
          }));
          onToast('error', 'Duplicate Barcode', `Already assigned to "${existing.name}".`);
        } else {
          playBeep();
          setFormErrors(prev => {
            const next = { ...prev };
            delete next.barcode;
            return next;
          });
          onToast('success', 'Barcode Confirmed', `"${code}" ready.`);
          nameInputRef.current?.focus();
        }
      } else {
        nameInputRef.current?.focus();
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = ProductSchema.safeParse(formData);
    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((err) => {
        if (err.path[0]) errors[err.path[0].toString()] = err.message;
      });
      setFormErrors(errors);
      return;
    }

    const cleanBarcode = (formData.barcode || '').trim().replace(/[\s\r\n\t>]+/g, '');
    const effectiveSku = (formData.sku || '').trim() || cleanBarcode;
    // Check duplicate SKU/Barcode against existing
    if (effectiveSku) {
      const existingSku = products.find(p => p.sku.toLowerCase().trim() === effectiveSku.toLowerCase() && p.id !== editingProduct?.id);
      if (existingSku) {
        setFormErrors({ sku: `Internal Code "${effectiveSku}" is already assigned to "${existingSku.name}".` });
        return;
      }
    }

    if (cleanBarcode) {
      const existingBarcode = products.find(p => {
        const b = (p.barcode || '').trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase();
        return b === cleanBarcode.toLowerCase() && p.id !== editingProduct?.id;
      });
      if (existingBarcode) {
        setFormErrors({ barcode: `Barcode "${cleanBarcode}" is already assigned to "${existingBarcode.name}".` });
        return;
      }
    }

    let resolvedCategory = formData.category;
    if (isAddingCategory && newCategoryInput.trim()) {
      const createdCat = addCustomCategory(newCategoryInput.trim());
      if (createdCat) resolvedCategory = createdCat;
    }

    const dataToSave = {
      ...formData,
      category: resolvedCategory,
      sku: effectiveSku,
      barcode: cleanBarcode
    };

    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, dataToSave);
        onToast('success', 'Product Updated', `${formData.name} updated successfully.`);
      } else {
        await addProduct(dataToSave);
        onToast('success', 'Product Created', `${formData.name} added to catalog.`);
      }
      setIsAddingCategory(false);
      setNewCategoryInput('');
      setIsModalOpen(false);
      onCloseExternalModal?.();
    } catch (err: any) {
      onToast('error', 'Failed to save product', err.message);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete ${name}?`)) {
      await deleteProduct(id);
      onToast('info', 'Product Deleted', `${name} removed.`);
    }
  };

  const handleSeed = async () => {
    const count = await seedDefaultProducts();
    onToast('success', 'Catalog Seeded', `Added ${count} popular retail products to catalog.`);
  };

  const handleStockAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockProduct) return;
    try {
      await adjustStock(stockProduct.id, stockChangeQty, stockReason);
      onToast('success', 'Stock Updated', `${stockProduct.name} stock adjusted by ${stockChangeQty > 0 ? '+' : ''}${stockChangeQty}`);
      setIsStockModalOpen(false);
    } catch (err: any) {
      onToast('error', 'Stock Update Failed', err?.message || 'Could not update stock.');
    }
  };

  const handleRunTestSuite = () => {
    const results = runProductsImportTestSuite(products);
    setTestResults(results);
    onToast('info', 'Import Test Suite Complete', 'Executed 6 validation tests on product catalog engine.');
  };

  const exportCSV = () => {
    const headers = ['ID', 'SKU', 'Barcode', 'ProductName', 'Category', 'PackInfo', 'Unit', 'MRP', 'PurchaseRate', 'SellingRate', 'HSNCode', 'GSTRate', 'TaxType', 'StockQuantity', 'LowStockThreshold', 'IsActive'];
    const rows = products.map(p => [
      p.id, `"${p.sku}"`, `"${p.barcode}"`, `"${p.name}"`, `"${p.category}"`, `"${p.packInfo}"`, p.unit, p.mrp, p.purchaseRate, p.saleRate, p.hsnCode, p.gstRate, p.taxType, p.stockQty, p.minStockLevel, p.isActive
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `WebRajya_Products_Catalog_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const [currentPage, setCurrentPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
  const pageSize = 50;

  useBarcodeGun({
    onScan: (scannedCode) => {
      const cleanCode = scannedCode.trim().replace(/[\s\r\n\t>]+/g, '');
      if (!cleanCode) return;
      if (isModalOpen) {
        setFormData((prev) => ({ ...prev, barcode: cleanCode }));
        playBeep();
      } else {
        setSearchQuery(cleanCode);
        playBeep();
      }
    },
    enabled: !isManageCategoriesOpen && !isBulkImportOpen && !isDetailModalOpen && !isStockModalOpen && !isBarcodeModalOpen && !isBarcodeScannerOpen && !isScannerOpen
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 150);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const filteredProducts = useMemo(() => {
    const q = debouncedSearch.trim();
    const list = products.filter((p) => {
      const matchesCategory = selectedCategory === 'All Categories' || p.category === selectedCategory;
      const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? p.isActive : !p.isActive);
      if (!matchesCategory || !matchesStatus) return false;
      if (!q) return true;
      return matchesProductFreeText(p, q);
    });
    if (q) {
      return [...list].sort((a, b) => scoreProductSearchMatch(a, q) - scoreProductSearchMatch(b, q));
    }
    return list;
  }, [products, selectedCategory, statusFilter, debouncedSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));

  useBarcodeGun({
    onScan: (scannedCode) => {
      const cleanCode = scannedCode.trim().replace(/[\s\r\n\t>]+/g, '');
      if (!cleanCode) return;
      if (isModalOpen) {
        setFormData((prev) => ({ ...prev, barcode: cleanCode }));
        playBeep();
      } else {
        setSearchQuery(cleanCode);
        playBeep();
      }
    },
    enabled: !isManageCategoriesOpen && !isBulkImportOpen && !isDetailModalOpen && !isStockModalOpen && !isBarcodeModalOpen && !isBarcodeScannerOpen && !isScannerOpen
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedCategory, statusFilter]);

  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, currentPage, pageSize]);

  return (
    <div className="flex flex-col h-auto md:h-[calc(100vh-4.5rem)] gap-3 font-sans text-[#172B4D] pb-16 md:pb-0">
      {/* Top Header & Actions */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between bg-white border border-[#E2E8F0] rounded-xl p-3 sm:p-4 shrink-0 gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A] tracking-tight flex items-center gap-2">
            <span>Products & Catalog</span>
            <span className="text-xs font-mono tabular-nums font-normal text-[#64748B]">({products.length})</span>
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">Manage barcodes, pricing, GST slabs, and inline stock edits</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto">
          <button
            onClick={handleRunTestSuite}
            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Run 6 import validation safety tests"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#64748B]" /> Tests
          </button>

          <button
            onClick={() => setIsScannerOpen(true)}
            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Scan purchase bill with AI camera"
          >
            <Camera className="w-3.5 h-3.5 text-[#64748B]" /> Scan Bill
          </button>

          <button
            onClick={() => {
              setScannerMode('catalog');
              setIsBarcodeScannerOpen(true);
            }}
            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Scan item barcode to view or quickly create"
          >
            <Scan className="w-3.5 h-3.5 text-[#64748B]" /> Scan Item
          </button>

          <button
            onClick={() => setIsBulkImportOpen(true)}
            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#64748B]" /> Import
          </button>

          <button
            onClick={exportCSV}
            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#64748B]" /> Export
          </button>

          <button
            onClick={() => {
              setBarcodeTargetProduct(null);
              setIsBarcodeModalOpen(true);
            }}
            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Generate and print barcode stickers & price labels"
          >
            <Tag className="w-3.5 h-3.5 text-[#64748B]" /> Labels
          </button>

          <button
            type="button"
            onClick={() => setIsManageCategoriesOpen(true)}
            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Create or delete product categories"
          >
            <Layers className="w-3.5 h-3.5 text-[#64748B]" /> Categories
          </button>

          <button
            onClick={handleOpenAddModal}
            className="px-3.5 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Product
          </button>
        </div>
      </div>

      {/* Test Suite Results Banner */}
      {testResults && (
        <div className="p-3 bg-[#F3E8FF] border border-[#E9D5FF] rounded-xl space-y-2 shrink-0 text-xs">
          <div className="flex items-center justify-between font-bold text-[#7E22CE]">
            <span>Automated Import Test Suite Results ({testResults.filter(t => t.passed).length}/{testResults.length} Passed)</span>
            <button onClick={() => setTestResults(null)} className="text-[#64748B] hover:text-[#172B4D] text-xs font-semibold cursor-pointer">Dismiss</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-[11px]">
            {testResults.map((t, i) => (
              <div key={i} className="p-2 bg-white rounded border border-[#D8E1EC] flex items-center justify-between">
                <span className="truncate pr-1 text-[#172B4D] font-medium">{t.testName}</span>
                <Badge variant={t.passed ? 'emerald' : 'rose'}>{t.passed ? `${t.executionTimeMs}ms` : 'FAIL'}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white border border-[#D8E1EC] rounded-xl p-3 shrink-0 shadow-sm space-y-2.5">
        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-12 md:col-span-6 relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-[#64748B]" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search by Product Name, SKU, Barcode, HSN Code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-12 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-xs font-mono"
            />
            <button
              type="button"
              onClick={() => {
                setScannerMode('catalog');
                setIsBarcodeScannerOpen(true);
              }}
              className="absolute right-1.5 top-1.5 p-1 text-[#64748B] hover:text-[#2563EB] hover:bg-blue-50 rounded-md transition-colors"
              title="Scan item barcode with camera"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          <div className="col-span-6 md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB] font-medium"
            >
              {allCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div className="col-span-6 md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB] font-medium"
            >
              <option value="all">All Statuses (Active & Inactive)</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        {/* Mobile Horizontal Quick Category Touch Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto touch-scroll pb-0.5 no-scrollbar">
          {allCategories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#172B4D] border border-[#E2E8F0]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area: Responsive Mobile Cards + Desktop Dense Table */}
      <div className="flex-1 min-h-0 flex flex-col">
        {/* 1. MOBILE PRODUCT CARDS VIEW (< 768px; tablets >= 768px use Desktop layout) */}
        <div className="md:hidden flex-1 overflow-y-auto space-y-2.5 pb-20">
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-[#D8E1EC] rounded-2xl p-8 text-center text-[#64748B] shadow-xs">
              <Package className="w-10 h-10 mx-auto mb-2 text-[#94A3B8]" />
              <div className="font-bold text-[#172B4D]">No products found</div>
              <button onClick={handleOpenAddModal} className="mt-2 text-xs text-[#2563EB] hover:underline font-bold cursor-pointer">
                + Add New Product
              </button>
            </div>
          ) : (
            paginatedProducts.map((prod) => {
              const isLowStock = prod.stockQty <= prod.minStockLevel;
              const isOut = prod.stockQty <= 0;
              return (
                <div
                  key={prod.id}
                  className={`bg-white border border-[#D8E1EC] rounded-xl p-3 shadow-xs space-y-2 transition-all ${
                    !prod.isActive ? 'opacity-60 bg-[#F8FAFC]' : ''
                  }`}
                >
                  {/* Card Title & Category */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-black text-[#172B4D] leading-snug">
                        {prod.name}
                      </div>
                      <div className="text-[10px] text-[#64748B] font-mono mt-0.5 flex flex-wrap items-center gap-1.5">
                        {prod.barcode && <span className="text-[#2563EB] font-bold">{prod.barcode}</span>}
                        <span>{prod.barcode ? '• ' : ''}{prod.category}</span>
                        <span>• {prod.gstRate}% GST</span>
                      </div>
                    </div>

                    <Badge variant={prod.isActive ? 'emerald' : 'rose'}>
                      {prod.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </div>

                  {/* Pricing & Stock Row */}
                  <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                    <div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-sm font-black text-[#15803D] font-mono">
                          ₹{prod.saleRate.toFixed(2)}
                        </span>
                        {prod.mrp > prod.saleRate && (
                          <span className="text-[10px] text-[#94A3B8] line-through font-mono">
                            MRP ₹{prod.mrp.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-[#64748B] font-mono">
                        Cost: ₹{prod.purchaseRate.toFixed(2)}
                      </span>
                    </div>

                    {/* Stock Pill & Quick Adjust Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setStockProduct(prod);
                        setStockChangeQty(10);
                        setIsStockModalOpen(true);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer active:scale-95 ${
                        isOut
                          ? 'bg-[#FEE2E2] text-[#B91C1C] border border-[#FCA5A5]'
                          : isLowStock
                          ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]'
                          : 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                      }`}
                      title="Adjust Stock"
                    >
                      <span>{prod.stockQty} {prod.unit}</span>
                      {isLowStock && <AlertTriangle className="w-3 h-3 text-[#B45309]" />}
                      <span className="text-[10px] opacity-70 underline ml-0.5">+Edit</span>
                    </button>
                  </div>

                  {/* Action Buttons Row */}
                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-dashed border-gray-100">
                    <button
                      type="button"
                      onClick={() => setBatchTargetProduct(prod)}
                      className="px-2 py-1 bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC] rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                      title="Add / Edit MRP Batches"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Batch</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setBarcodeTargetProduct(prod); setIsBarcodeModalOpen(true); }}
                      className="px-2 py-1 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                      title="Print Barcode Labels"
                    >
                      <Tag className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>Tag</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setViewingProduct(prod); setIsDetailModalOpen(true); }}
                      className="px-2.5 py-1 bg-[#F1F5F9] hover:bg-[#DBEAFE] text-[#172B4D] rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(prod)}
                      className="px-2.5 py-1 bg-[#DBEAFE] hover:bg-[#BFDBFE] text-[#123B70] rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Edit className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleProductActiveStatus(prod.id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        prod.isActive ? 'text-[#64748B] hover:text-[#B91C1C] hover:bg-red-50' : 'text-[#15803D] bg-green-50'
                      }`}
                      title={prod.isActive ? 'Deactivate' : 'Activate'}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(prod.id, prod.name)}
                      className="p-1.5 rounded-lg text-[#E11D48] hover:bg-[#FFF1F2] transition-colors cursor-pointer"
                      title="Delete Product"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* 2. DESKTOP & TABLET DENSE TABLE VIEW (>= 768px) */}
        <div className="hidden md:flex flex-1 bg-white border border-[#D8E1EC] rounded-xl overflow-hidden flex-col min-h-0 shadow-sm">
          <div className="overflow-x-auto overflow-y-auto flex-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] font-medium sticky top-0 border-b border-[#E2E8F0] text-[11px]">
                <tr>
                  <th className="p-3">Barcode</th>
                  <th className="p-3">Product name</th>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-center">GST %</th>
                  <th className="p-3 text-right">MRP</th>
                  <th className="p-3 text-right">Purchase</th>
                  <th className="p-3 text-right">Selling rate</th>
                  <th className="p-3 text-right">Stock</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-16 text-center text-[#64748B]">
                      <Package className="w-10 h-10 mx-auto mb-2 text-[#94A3B8]" />
                      <div className="font-bold text-[#172B4D]">No products found matching criteria</div>
                      <button onClick={handleOpenAddModal} className="mt-2 text-xs text-[#2563EB] hover:underline font-bold cursor-pointer">+ Add New Product</button>
                    </td>
                  </tr>
                ) : (
                  paginatedProducts.map((prod) => {
                    const isLowStock = prod.stockQty <= prod.minStockLevel;
                    const inlineCategories = Array.from(
                      new Set([
                        ...allCategories.filter((c) => c !== 'All Categories'),
                        prod.category || 'Uncategorized',
                      ])
                    );
                    return (
                      <tr key={prod.id} className={`hover:bg-[#F0F6FF] transition-colors ${!prod.isActive ? 'opacity-60 bg-[#F5F9FF]' : ''}`}>
                        <td className="p-3 font-mono font-bold text-[#2563EB]">{prod.barcode || '-'}</td>
                        <td className="p-3 font-semibold text-[#172B4D]">
                          {prod.name}
                          <div className="text-[10px] text-[#64748B] font-mono mt-0.5 font-normal">{prod.packInfo || '1 Pcs'} • Tax: {prod.taxType.toUpperCase()}</div>
                        </td>
                        <td className="p-2">
                          <select
                            aria-label={`Category for ${prod.name}`}
                            value={prod.category || 'Uncategorized'}
                            onChange={async (e) => {
                              const nextCat = e.target.value;
                              if (nextCat === prod.category) return;
                              await updateProduct(prod.id, { category: nextCat });
                              onToast('success', 'Category Updated', `${prod.name} → ${nextCat}`);
                            }}
                            className="max-w-[155px] px-2 py-1 bg-white border border-transparent hover:border-[#CBD5E1] focus:border-[#2563EB] rounded-md text-[11px] font-semibold text-[#475569] focus:outline-none cursor-pointer"
                          >
                            {inlineCategories.map((cat) => (
                              <option key={cat} value={cat}>{cat}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 text-center font-mono">
                          <select
                            aria-label={`GST % for ${prod.name}`}
                            value={prod.gstRate}
                            onChange={async (e) => {
                              const nextGst = Number(e.target.value) as GstRate;
                              if (nextGst === prod.gstRate) return;
                              await updateProduct(prod.id, { gstRate: nextGst });
                              onToast('success', 'GST Updated', `${prod.name} → ${nextGst}%`);
                            }}
                            className="px-1.5 py-0.5 bg-[#ECFEFF] text-[#0E7490] border border-[#A5F3FC] rounded-md text-[11px] font-bold focus:outline-none focus:border-[#2563EB] cursor-pointer"
                          >
                            {[0, 5, 12, 18, 28].map((rate) => (
                              <option key={rate} value={rate}>{rate}%</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 text-right font-mono">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label={`MRP for ${prod.name}`}
                            defaultValue={prod.mrp}
                            key={`mrp_${prod.id}_${prod.mrp}`}
                            onBlur={async (e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              if (val !== prod.mrp) {
                                await updateProduct(prod.id, { mrp: val });
                                onToast('success', 'MRP Updated', `${prod.name} → ₹${val}`);
                              }
                            }}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            className="w-20 px-1.5 py-1 text-right bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-[#CBD5E1] focus:border-[#2563EB] rounded font-mono tabular-nums text-xs text-[#64748B] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </td>
                        <td className="p-2 text-right font-mono">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label={`Purchase Rate for ${prod.name}`}
                            defaultValue={prod.purchaseRate}
                            key={`pr_${prod.id}_${prod.purchaseRate}`}
                            onBlur={async (e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              if (val !== prod.purchaseRate) {
                                await updateProduct(prod.id, { purchaseRate: val });
                                onToast('success', 'Purchase Rate Updated', `${prod.name} → ₹${val}`);
                              }
                            }}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            className="w-20 px-1.5 py-1 text-right bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-[#CBD5E1] focus:border-[#2563EB] rounded font-mono tabular-nums text-xs text-[#64748B] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </td>
                        <td className="p-2 text-right font-mono">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label={`Selling Rate for ${prod.name}`}
                            defaultValue={prod.saleRate}
                            key={`sr_${prod.id}_${prod.saleRate}`}
                            onBlur={async (e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              if (val !== prod.saleRate) {
                                await updateProduct(prod.id, { saleRate: val });
                                onToast('success', 'Selling Rate Updated', `${prod.name} → ₹${val}`);
                              }
                            }}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            className="w-20 px-1.5 py-1 text-right bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-[#CBD5E1] focus:border-[#2563EB] rounded font-mono tabular-nums text-xs font-semibold text-[#15803D] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </td>
                        <td className="p-2 text-right font-mono">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="1"
                              min="0"
                              aria-label={`Stock for ${prod.name}`}
                              defaultValue={prod.stockQty}
                              key={`stk_${prod.id}_${prod.stockQty}`}
                              onBlur={async (e) => {
                                const nextQty = Math.max(0, Number(e.target.value) || 0);
                                const delta = Number((nextQty - prod.stockQty).toFixed(2));
                                if (delta !== 0) {
                                  await adjustStock(prod.id, delta, 'Inline Catalog Edit');
                                  onToast('success', 'Stock Updated', `${prod.name} → ${nextQty} ${prod.unit}`);
                                }
                              }}
                              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                              className={`w-16 px-1.5 py-1 text-right rounded font-mono tabular-nums text-xs font-semibold border focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                isLowStock
                                  ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
                                  : 'bg-[#F8FAFC] text-[#0F172A] border-[#E2E8F0] focus:border-[#2563EB]'
                              }`}
                            />
                            <span className="text-[10px] text-[#64748B]">{prod.unit}</span>
                          </div>
                        </td>
                        <td className="p-2 text-center font-mono">
                          <button
                            type="button"
                            onClick={() => void toggleProductActiveStatus(prod.id)}
                            className="cursor-pointer"
                            title="Click to toggle Active / Inactive"
                          >
                            <Badge variant={prod.isActive ? 'emerald' : 'rose'}>
                              {prod.isActive ? 'ACTIVE' : 'INACTIVE'}
                            </Badge>
                          </button>
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setBatchTargetProduct(prod)}
                              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors cursor-pointer"
                              title="Add / Edit MRP Batches"
                            >
                              <Layers className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => { setBarcodeTargetProduct(prod); setIsBarcodeModalOpen(true); }}
                              className="p-1.5 text-[#64748B] hover:text-[#2563EB] hover:bg-[#EFF6FF] rounded-md transition-colors cursor-pointer"
                              title="Print Barcode Labels"
                            >
                              <Tag className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => { setViewingProduct(prod); setIsDetailModalOpen(true); }}
                              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors cursor-pointer"
                              title="View Detail"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleOpenEditModal(prod)}
                              className="p-1.5 text-[#64748B] hover:text-[#2563EB] hover:bg-[#EFF6FF] rounded-md transition-colors cursor-pointer"
                              title="Edit Product"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => toggleProductActiveStatus(prod.id)}
                              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors cursor-pointer"
                              title={prod.isActive ? 'Deactivate Product' : 'Activate Product'}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(prod.id, prod.name)}
                              className="p-1.5 rounded-md text-[#64748B] hover:text-[#E11D48] hover:bg-[#FFF1F2] transition-colors cursor-pointer"
                              title="Delete Product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Clean Pagination Bar */}
          {filteredProducts.length > pageSize && (
            <div className="bg-white border-t border-[#D8E1EC] px-3.5 py-2 flex items-center justify-between text-xs text-[#64748B] shrink-0 rounded-b-xl">
              <div>
                Showing <span className="font-bold text-[#172B4D]">{(currentPage - 1) * pageSize + 1}</span> to{' '}
                <span className="font-bold text-[#172B4D]">{Math.min(currentPage * pageSize, filteredProducts.length)}</span> of{' '}
                <span className="font-bold text-[#172B4D]">{filteredProducts.length}</span> items
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded border border-[#D8E1EC] font-semibold bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F5F9FF] text-[#172B4D] transition-colors cursor-pointer"
                >
                  Prev
                </button>
                <span className="px-2 font-mono font-bold text-[#172B4D]">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded border border-[#D8E1EC] font-semibold bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F5F9FF] text-[#172B4D] transition-colors cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Product Detail Modal */}
      <ProductDetailModal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        product={viewingProduct}
        onEdit={handleOpenEditModal}
        onToggleActive={toggleProductActiveStatus}
        onPrintBarcode={(prod) => {
          setBarcodeTargetProduct(prod);
          setIsBarcodeModalOpen(true);
        }}
      />

      {/* Bulk Import Modal */}
      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        existingProducts={products}
        onCommitImport={commitBatchImport}
        onToast={onToast}
      />

      {/* AI Purchase Bill Scanner Modal */}
      <PurchaseBillScannerModal
        isOpen={isScannerOpen}
        onClose={() => {
          setIsScannerOpen(false);
          loadProducts(true);
        }}
        onToast={onToast}
      />

      {/* Add / Edit Product Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); onCloseExternalModal?.(); }}
        title={editingProduct ? 'Edit Product Details' : 'Add New Product'}
        subtitle="Specify SKU, barcode, MRP, rates, GST tax slab & stock alert level"
        maxWidth="2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs font-sans">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                Internal Code <span className="text-[#64748B] text-[11px] font-normal">(Same as Barcode if blank)</span>
              </label>
              <input
                type="text"
                value={formData.sku}
                onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#2563EB] font-bold focus:outline-none focus:border-[#2563EB]"
                placeholder="Mirrors Item Barcode"
              />
              {formErrors.sku && <p className="text-[11px] text-[#B91C1C] font-mono mt-0.5">{formErrors.sku}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-[#172B4D]">
                  Item Barcode <span className="text-[#64748B] text-[11px] font-normal">(Auto 200... if blank)</span>
                </label>
                <span className="text-[10px] text-[#64748B] font-medium hidden sm:inline">
                  EAN / UPC / Box code
                </span>
              </div>
              <div className="relative flex items-center">
                <input
                  ref={barcodeInputRef}
                  type="text"
                  value={formData.barcode}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      barcode: nextVal,
                      sku: !prev.sku || prev.sku === prev.barcode ? nextVal : prev.sku,
                    }));
                  }}
                  onKeyDown={handleBarcodeInputKeyDown}
                  className="w-full pl-3 pr-20 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB] transition-colors"
                  placeholder="e.g. 8901030678901"
                />
                <button
                  type="button"
                  onClick={() => {
                    setScannerMode('form');
                    setIsBarcodeScannerOpen(true);
                  }}
                  className="absolute right-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-[#2563EB] border border-blue-200 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer shadow-2xs"
                  title="Scan company barcode on item using camera"
                >
                  <Camera className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Scan</span>
                </button>
              </div>
              {formErrors.barcode ? (
                <p className="text-[11px] text-[#B91C1C] font-mono mt-0.5">{formErrors.barcode}</p>
              ) : (
                <p className="text-[10px] text-[#64748B] mt-0.5">
                  Point camera or zap with USB scanner to capture
                </p>
              )}
            </div>

            <div className="col-span-1 sm:col-span-2">
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                Product Name <span className="text-red-600 font-black">*</span>
              </label>
              <input
                ref={nameInputRef}
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB] font-bold uppercase"
                placeholder="e.g. Cotton Casual Shirt Slim Fit (Size 40)"
              />
              {formErrors.name && <p className="text-[11px] text-[#B91C1C] font-mono mt-0.5">{formErrors.name}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-[#172B4D]">
                  Category <span className="text-red-600 font-black">*</span>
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
                    className="flex-1 px-3 py-2 bg-white border border-[#2563EB] rounded-lg text-xs text-[#172B4D] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const created = addCustomCategory(newCategoryInput);
                      if (created) {
                        setFormData({ ...formData, category: created });
                        onToast('success', 'Category Created', `"${created}" added to categories.`);
                      }
                      setIsAddingCategory(false);
                      setNewCategoryInput('');
                    }}
                    className="px-3 py-2 bg-[#2563EB] text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              ) : (
                <select
                  required
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                >
                  {allCategories.filter(c => c !== 'All Categories').map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                Pack / Size Info <span className="text-[#64748B] text-[11px] font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={formData.packInfo}
                onChange={(e) => setFormData({ ...formData, packInfo: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                placeholder="e.g. Size 32, Size L, Pack of 3"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                Measurement Unit <span className="text-red-600 font-black">*</span>
              </label>
              <select
                required
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value as UnitType })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
              >
                {['Pcs', 'Pkt', 'Box', 'Dozen', 'Ream', 'Set', 'Roll', 'Pad', 'Kg', 'Gm'].map(u => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                MRP (Maximum Retail Price) ₹ <span className="text-[#64748B] text-[11px] font-normal">(Optional)</span>
              </label>
              <input
                type="number"
                step="0.01"
                value={formData.mrp}
                onChange={(e) => setFormData({ ...formData, mrp: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                Purchase Price ₹ <span className="text-[#64748B] text-[11px] font-normal">(Optional)</span>
              </label>
              <input
                type="number"
                step="0.01"
                value={formData.purchaseRate}
                onChange={(e) => setFormData({ ...formData, purchaseRate: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                Selling Rate ₹ <span className="text-red-600 font-black">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={formData.saleRate}
                onChange={(e) => setFormData({ ...formData, saleRate: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#15803D] font-bold focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                HSN Code <span className="text-[#64748B] text-[11px] font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={formData.hsnCode}
                onChange={(e) => setFormData({ ...formData, hsnCode: e.target.value })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                placeholder="e.g. 4820"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                GST Tax Slab <span className="text-red-600 font-black">*</span>
              </label>
              <select
                required
                value={formData.gstRate}
                onChange={(e) => setFormData({ ...formData, gstRate: parseInt(e.target.value) as GstRate })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
              >
                {[0, 5, 12, 18, 28].map(g => (
                  <option key={g} value={g}>{g}% GST</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                {editingProduct ? 'Current Stock Qty' : 'Initial Stock Qty'}{' '}
                <span className="text-[#64748B] text-[11px] font-normal">(Optional)</span>
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={formData.stockQty}
                onChange={(e) => setFormData({ ...formData, stockQty: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">
                Low Stock Threshold <span className="text-[#64748B] text-[11px] font-normal">(Optional)</span>
              </label>
              <input
                type="number"
                value={formData.minStockLevel}
                onChange={(e) => setFormData({ ...formData, minStockLevel: parseInt(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-[#D8E1EC]">
            <div>
              {editingProduct && (
                <button
                  type="button"
                  onClick={() => setBatchTargetProduct(editingProduct)}
                  className="px-3 py-2 bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC] rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    Add / Edit Batch
                    {(() => {
                      const c = batches.filter((b) => b.productId === editingProduct.id && b.isActive !== false).length;
                      return c > 0 ? ` (${c})` : '';
                    })()}
                  </span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setIsModalOpen(false); onCloseExternalModal?.(); }}
                className="px-4 py-2 bg-white hover:bg-[#F5F9FF] text-[#172B4D] border border-[#D8E1EC] rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
              >
                {editingProduct ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Quick Stock Adjustment Modal */}
      <Modal
        isOpen={isStockModalOpen}
        onClose={() => setIsStockModalOpen(false)}
        title={`Adjust Stock - ${stockProduct?.name}`}
        subtitle="Add incoming purchase stock or record physical stock adjustments"
        maxWidth="md"
      >
        {stockProduct && (
          <form onSubmit={handleStockAdjustSubmit} className="space-y-4 font-sans text-xs">
            <div className="p-3 bg-[#F5F9FF] border border-[#D8E1EC] rounded-lg space-y-1">
              <div>Current Stock: <strong className="text-[#15803D] font-mono">{stockProduct.stockQty} {stockProduct.unit}</strong></div>
              <div>Min Alert Level: <span className="text-[#B45309] font-mono">{stockProduct.minStockLevel} {stockProduct.unit}</span></div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">Quantity Change (Use + to add, - to deduct)</label>
              <input
                type="number"
                value={stockChangeQty}
                onChange={(e) => setStockChangeQty(parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-sm font-mono text-[#172B4D] font-bold focus:outline-none focus:border-[#2563EB]"
              />
              <p className="text-[11px] text-[#64748B] mt-1">
                New stock will be: <strong className="text-[#2563EB] font-mono">{stockProduct.stockQty + stockChangeQty} {stockProduct.unit}</strong>
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B4D] mb-1">Reason / Reference Note</label>
              <input
                type="text"
                value={stockReason}
                onChange={(e) => setStockReason(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                placeholder="e.g. Purchase Invoice #451, Stock Audit"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#D8E1EC]">
              <button
                type="button"
                onClick={() => setIsStockModalOpen(false)}
                className="px-4 py-2 bg-white hover:bg-[#F5F9FF] text-[#172B4D] border border-[#D8E1EC] rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#15803D] hover:bg-[#166534] text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Update Stock Now
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Barcode Sticker & Label Generator Modal */}
      <BarcodeGeneratorModal
        isOpen={isBarcodeModalOpen}
        onClose={() => {
          setIsBarcodeModalOpen(false);
          setBarcodeTargetProduct(null);
        }}
        products={products}
        initialProduct={barcodeTargetProduct}
        shopProfile={shopProfile}
        onToast={onToast}
      />

      {/* Item Barcode Camera Scanner */}
      <CameraScannerModal
        isOpen={isBarcodeScannerOpen}
        onClose={() => setIsBarcodeScannerOpen(false)}
        onScan={handleBarcodeScanned}
      />

      {/* Product Multi-MRP Batches Modal */}
      <ProductBatchesModal
        product={batchTargetProduct}
        onClose={() => {
          setBatchTargetProduct(null);
          void loadBatches(true);
        }}
        onToast={onToast}
      />

      {/* Manage Categories Modal (Create, Rename & Delete Categories) */}
      <Modal
        isOpen={isManageCategoriesOpen}
        onClose={() => {
          setIsManageCategoriesOpen(false);
          setEditingCatName(null);
          setEditingCatValue('');
        }}
        title="Manage Product Categories"
        subtitle="Create, rename, or delete product categories"
        maxWidth="md"
      >
        <div className="space-y-4 text-xs font-sans">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={manageCatInput}
              onChange={(e) => setManageCatInput(e.target.value)}
              placeholder="New category name (e.g. Masala & Spices)"
              className="flex-1 px-3 py-2 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              onClick={() => {
                const created = addCustomCategory(manageCatInput);
                if (created) {
                  onToast('success', 'Category Added', `"${created}" is now available.`);
                  setManageCatInput('');
                }
              }}
              className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              + Add
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0] border border-[#D8E1EC] rounded-xl">
            {allCategories
              .filter((c) => c !== 'All Categories')
              .map((cat) => {
                const count = products.filter((p) => p.category === cat).length;
                const isProtected = cat === 'Uncategorized';
                const isEditingThis = editingCatName === cat;

                const submitRename = async () => {
                  const trimmed = editingCatValue.trim();
                  if (!trimmed || trimmed.toLowerCase() === cat.toLowerCase()) {
                    setEditingCatName(null);
                    setEditingCatValue('');
                    return;
                  }
                  setIsRenamingCat(true);
                  try {
                    const ok = await renameCategory(cat, trimmed);
                    if (ok) {
                      onToast('success', 'Category Renamed', `"${cat}" → "${trimmed}" (${count} product(s) updated).`);
                    }
                  } finally {
                    setIsRenamingCat(false);
                    setEditingCatName(null);
                    setEditingCatValue('');
                  }
                };

                return (
                  <div key={cat} className="px-3 py-2 flex items-center justify-between gap-2 bg-white hover:bg-[#F8FAFC]">
                    {isEditingThis ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={editingCatValue}
                          onChange={(e) => setEditingCatValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void submitRename();
                            } else if (e.key === 'Escape') {
                              setEditingCatName(null);
                              setEditingCatValue('');
                            }
                          }}
                          className="flex-1 px-2.5 py-1 bg-white border border-[#2563EB] rounded-lg text-xs font-bold text-[#172B4D] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isRenamingCat}
                          onClick={() => void submitRename()}
                          className="p-1.5 bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer disabled:opacity-50"
                          title="Save category name"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatName(null);
                            setEditingCatValue('');
                          }}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-[#475569] rounded-lg cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className="font-bold text-[#172B4D]">{cat}</div>
                          <div className="text-[10px] text-[#64748B] font-mono">{count} product(s)</div>
                        </div>
                        {!isProtected && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCatName(cat);
                                setEditingCatValue(cat);
                              }}
                              className="p-1.5 text-[#2563EB] hover:bg-[#EFF6FF] rounded-lg cursor-pointer"
                              title={`Rename ${cat}`}
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const msg = count > 0
                                  ? `Delete "${cat}"? Its ${count} product(s) will be moved to "Uncategorized".`
                                  : `Delete category "${cat}"?`;
                                if (!confirm(msg)) return;
                                await deleteCategory(cat);
                                if (selectedCategory === cat) setSelectedCategory('All Categories');
                                onToast('info', 'Category Deleted', `"${cat}" removed.`);
                              }}
                              className="p-1.5 text-[#E11D48] hover:bg-[#FFF1F2] rounded-lg cursor-pointer"
                              title={`Delete ${cat}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      </Modal>
    </div>
  );
};
