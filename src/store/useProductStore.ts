import { create } from 'zustand';
import type { Product, StockMovement, UnitType, GstRate, TaxType } from '../types';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import { generateInternalEan13Barcode } from '../utils/formatters';
import { computeProductFieldDiff, recordInventoryAuditLog } from '../lib/inventoryAuditLog';
import type { ValidatedImportRow, ImportMode, ImportSummaryResult } from '../lib/importProcessor';

interface ProductState {
  products: Product[];
  customCategories: string[];
  hiddenCategories: string[];
  isLoading: boolean;
  error: string | null;
  searchQuery: string;
  selectedCategory: string;
  statusFilter: 'all' | 'active' | 'inactive';

  // Actions
  setSearchQuery: (query: string) => void;
  setSelectedCategory: (category: string) => void;
  setStatusFilter: (status: 'all' | 'active' | 'inactive') => void;
  findProductsByBarcode: (rawCode: string, activeOnly?: boolean) => Product[];
  addCustomCategory: (name: string) => string;
  renameCategory: (oldName: string, newName: string) => Promise<boolean>;
  deleteCategory: (name: string) => Promise<void>;
  loadProducts: (force?: boolean) => Promise<void>;
  addProduct: (product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Product>;
  updateProduct: (id: string, updates: Partial<Product>) => Promise<void>;
  toggleProductActiveStatus: (id: string) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  adjustStock: (productId: string, quantityChange: number, reason: string) => Promise<void>;
  batchRestock: (items: { productId: string; qtyToAdd: number }[], reason: string) => Promise<number>;
  updateProductStockInMemory: (productId: string, newStock: number) => void;
  upsertProductFromCloud: (product: Product) => Promise<void>;
  removeProductFromCloud: (id: string) => Promise<void>;
  seedDefaultProducts: () => Promise<number>;
  commitBatchImport: (rowsToCommit: ValidatedImportRow[], mode: ImportMode) => Promise<ImportSummaryResult>;
  syncWithSupabase: (forceAll?: boolean) => Promise<{ success: boolean; message: string }>;
}

const LEGACY_DEMO_SKUS = new Set([
  'CLM-NB-172', 'CLM-NB-A4-200', 'REY-TRM-BLU', 'REY-TRM-BLK',
  'HAU-XO-5PKT', 'PEN-ENG-07', 'JK-A4-75GSM', 'B2B-A4-80GSM',
  'FEV-MR-100G', 'FEV-STK-15G', 'FBC-WCP-24', 'CAM-ACR-12',
  'SOL-COB-A4', 'SOL-DSP-20', 'CAS-MJ12D', 'CAM-MDB-BOX',
  'NAT-621-10PKT', 'APS-PLT-10PKT', 'PST-STK-3X3', 'KNG-STP-10D',
  'KNG-PIN-10BOX', 'WND-CEL-1IN', 'FBC-HLT-4SET', 'LUX-MRK-BLK',
  'CAM-WBM-BLU'
]);

export const isDemoStationeryProduct = (p: Partial<Product>) => {
  if (p.id && p.id.startsWith('prod_seed_')) return true;
  const s = (p.sku || '').toUpperCase().trim();
  if (LEGACY_DEMO_SKUS.has(s)) return true;
  if (
    s.startsWith('CLM-NB-') ||
    s.startsWith('REY-TRM-') ||
    s.startsWith('HAU-XO-') ||
    s.startsWith('FEV-MR-') ||
    s.startsWith('FEV-STK-') ||
    s.startsWith('MIG-NEO-') ||
    s.startsWith('SOL-COB-') ||
    s.startsWith('SOL-DSP-') ||
    s.startsWith('JK-A4-') ||
    s.startsWith('B2B-A4-') ||
    s.startsWith('CAM-ACR-') ||
    s.startsWith('CAM-MDB-') ||
    s.startsWith('CAM-WBM-') ||
    s.startsWith('FBC-WCP-') ||
    s.startsWith('FBC-HLT-') ||
    s.startsWith('KNG-STP-') ||
    s.startsWith('KNG-PIN-') ||
    s.startsWith('WND-CEL-') ||
    s.startsWith('LUX-MRK-') ||
    s.startsWith('CAS-MJ12D') ||
    s.startsWith('NAT-621-') ||
    s.startsWith('APS-PLT-')
  ) {
    return true;
  }
  const n = (p.name || '').toLowerCase().trim();
  return (
    n.includes('highlighter') ||
    n.includes('classmate') ||
    n.includes('reynolds') ||
    n.includes('hauser') ||
    n.includes('pentel') ||
    n.includes('copier a4') ||
    n.includes('fevicol') ||
    n.includes('fevistick') ||
    n.includes('faber-castell') ||
    n.includes('kokuyo') ||
    n.includes('solo cobra') ||
    n.includes('solo display') ||
    n.includes('casio mj') ||
    n.includes('mathematical drawing') ||
    n.includes('nataraj') ||
    n.includes('apsara') ||
    n.includes('post-it') ||
    n.includes('kangaro') ||
    n.includes('cello tape') ||
    n.includes('textliner') ||
    n.includes('marker') ||
    n.includes('eraser')
  );
};

export const MART_CATEGORIES = [
  'All Categories',
  'Grocery & Staples',
  'Packaged Foods & Snacks',
  'Dairy & Bakery',
  'Beverages, Tea & Coffee',
  'Personal Care & Hygiene',
  'Household & Cleaning',
  'Spices, Oils & Masalas',
  'Dry Fruits & Nuts',
  'Biscuits & Confectionery',
  'Baby Care',
  'Pooja Needs & Incense',
  'General Merchandise',
  'Uncategorized'
];

export const CLOTHING_CATEGORIES = MART_CATEGORIES;
export const STATIONERY_CATEGORIES = MART_CATEGORIES;

export function getVisibleCategories(
  products: Product[],
  customCategories: string[],
  hiddenCategories: string[],
  includeAllOption = false
): string[] {
  const hiddenSet = new Set(hiddenCategories.map((h) => h.trim().toLowerCase()));
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUnique = (raw?: string) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (key === 'all categories') return;
    if (hiddenSet.has(key) || seen.has(key)) return;
    seen.add(key);
    result.push(trimmed);
  };

  MART_CATEGORIES.forEach(pushUnique);
  customCategories.forEach(pushUnique);
  products.forEach((p) => pushUnique(p.category));

  return includeAllOption ? ['All Categories', ...result] : result;
}

export const INITIAL_STATIONERY_PRODUCTS: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>[] = [];

let productRealtimeSubscribed = false;

const CUSTOM_CATEGORIES_KEY = 'webrajya_custom_categories';
const HIDDEN_CATEGORIES_KEY = 'webrajya_hidden_categories';

function loadSavedList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === 'string' && c.trim().length > 0) : [];
  } catch {
    return [];
  }
}

async function persistCategoryPrefs(customCategories: string[], hiddenCategories: string[]) {
  try {
    localStorage.setItem(CUSTOM_CATEGORIES_KEY, JSON.stringify(customCategories));
    localStorage.setItem(HIDDEN_CATEGORIES_KEY, JSON.stringify(hiddenCategories));
  } catch {}
  await db.keyValueSettings.put({
    key: 'categoryPrefs',
    value: { customCategories, hiddenCategories, updatedAt: new Date().toISOString() },
  }).catch(() => {});

  const client = getSupabaseClient();
  if (client) {
    try {
      const { data: row } = await client
        .from('store_settings')
        .select('id, billing_settings')
        .limit(1)
        .maybeSingle();
      const nextBillingSettings = {
        ...(row?.billing_settings || {}),
        customCategories,
        hiddenCategories,
      };
      if (row?.id) {
        await client
          .from('store_settings')
          .update({ billing_settings: nextBillingSettings, updated_at: new Date().toISOString() })
          .eq('id', row.id);
      } else {
        await client
          .from('store_settings')
          .insert({ billing_settings: nextBillingSettings, updated_at: new Date().toISOString() });
      }
    } catch (err) {
      console.warn('[useProductStore] Failed to sync category prefs to Supabase:', err);
    }
  }
}

export function normalizeBarcodeKey(raw: string): string {
  return String(raw || '').trim().replace(/[\s\r\n\t>]+/g, '').toLowerCase();
}

const barcodeIndexCache = new WeakMap<Product[], Map<string, Product[]>>();

function getBarcodeIndex(products: Product[]): Map<string, Product[]> {
  const cached = barcodeIndexCache.get(products);
  if (cached) return cached;

  const map = new Map<string, Product[]>();
  const addKey = (key: string, prod: Product) => {
    if (!key) return;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, [prod]);
    } else if (!existing.includes(prod)) {
      existing.push(prod);
    }
  };

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    if (p.barcode) {
      const parts = p.barcode.split(',');
      for (let j = 0; j < parts.length; j++) {
        addKey(normalizeBarcodeKey(parts[j]), p);
      }
    }
    if (p.alternateBarcodes && p.alternateBarcodes.length > 0) {
      for (let j = 0; j < p.alternateBarcodes.length; j++) {
        addKey(normalizeBarcodeKey(p.alternateBarcodes[j]), p);
      }
    }
    if (p.serialNumbers && p.serialNumbers.length > 0) {
      for (let j = 0; j < p.serialNumbers.length; j++) {
        addKey(normalizeBarcodeKey(p.serialNumbers[j]), p);
      }
    }
    if (p.sku) {
      addKey(normalizeBarcodeKey(p.sku), p);
    }
  }

  barcodeIndexCache.set(products, map);
  return map;
}

export const useProductStore = create<ProductState>((set, get) => ({
  products: [],
  findProductsByBarcode: (rawCode, activeOnly = false) => {
    const key = normalizeBarcodeKey(rawCode);
    if (!key) return [];
    const matches = getBarcodeIndex(get().products).get(key) || [];
    return activeOnly ? matches.filter((p) => p.isActive) : matches;
  },
  customCategories: typeof window !== 'undefined' ? loadSavedList(CUSTOM_CATEGORIES_KEY) : [],
  hiddenCategories: typeof window !== 'undefined' ? loadSavedList(HIDDEN_CATEGORIES_KEY) : [],
  isLoading: false,
  error: null,
  searchQuery: '',
  selectedCategory: 'All Categories',
  statusFilter: 'all',

  setSearchQuery: (query) => set({ searchQuery: query }),
  setSelectedCategory: (category) => set({ selectedCategory: category }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  addCustomCategory: (name) => {
    const clean = name.trim().toUpperCase();
    if (!clean) return '';
    const current = get().customCategories;
    const hidden = get().hiddenCategories;
    if (hidden.some((h) => h.toLowerCase() === clean.toLowerCase())) {
      const nextHidden = hidden.filter((h) => h.toLowerCase() !== clean.toLowerCase());
      set({ hiddenCategories: nextHidden });
      void persistCategoryPrefs(current, nextHidden);
    }
    const exists = [...MART_CATEGORIES, ...current].find(
      (c) => c.toLowerCase() === clean.toLowerCase()
    );
    if (exists) return exists;
    const next = [...current, clean];
    set({ customCategories: next });
    void persistCategoryPrefs(next, get().hiddenCategories);
    const client = getSupabaseClient();
    if (client) {
      void client
        .from('categories')
        .upsert({ name: clean }, { onConflict: 'name' })
        .then(() => {}, () => {});
    }
    return clean;
  },
  renameCategory: async (oldName, newName) => {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (
      !cleanOld ||
      !cleanNew ||
      cleanOld === 'All Categories' ||
      cleanOld === 'Uncategorized' ||
      cleanNew === 'All Categories' ||
      cleanOld.toLowerCase() === cleanNew.toLowerCase()
    ) {
      return false;
    }

    const currentCustom = get().customCategories;
    const currentHidden = get().hiddenCategories;

    // Remove newName from hidden if previously hidden
    let nextHidden = currentHidden.filter((h) => h.toLowerCase() !== cleanNew.toLowerCase());
    // If oldName is a built-in default category, hide it so it doesn't reappear alongside newName
    if (MART_CATEGORIES.some((m) => m.toLowerCase() === cleanOld.toLowerCase())) {
      if (!nextHidden.some((h) => h.toLowerCase() === cleanOld.toLowerCase())) {
        nextHidden = [...nextHidden, cleanOld];
      }
    }

    // Replace oldName in customCategories (or append newName if not present)
    const hadOldCustom = currentCustom.some((c) => c.toLowerCase() === cleanOld.toLowerCase());
    let nextCustom = hadOldCustom
      ? currentCustom.map((c) => (c.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : c))
      : [...currentCustom, cleanNew];
    // Deduplicate case-insensitively
    const seen = new Set<string>();
    nextCustom = nextCustom.filter((c) => {
      const k = c.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    const nextSelected =
      get().selectedCategory.toLowerCase() === cleanOld.toLowerCase()
        ? cleanNew
        : get().selectedCategory;

    set({
      customCategories: nextCustom,
      hiddenCategories: nextHidden,
      selectedCategory: nextSelected,
    });
    await persistCategoryPrefs(nextCustom, nextHidden);

    // Update all products using the old category name
    const affected = get().products.filter(
      (p) => (p.category || '').toLowerCase() === cleanOld.toLowerCase()
    );
    for (const p of affected) {
      await get().updateProduct(p.id, { category: cleanNew });
    }

    // Also update categories table in Supabase if present
    const client = getSupabaseClient();
    if (client) {
      await client
        .from('categories')
        .update({ name: cleanNew })
        .ilike('name', cleanOld)
        .then(() => {}, () => {});
    }

    return true;
  },
  deleteCategory: async (name) => {
    const clean = name.trim();
    if (!clean || clean === 'All Categories' || clean === 'Uncategorized') return;
    const nextCustom = get().customCategories.filter((c) => c.toLowerCase() !== clean.toLowerCase());
    const nextHidden = Array.from(new Set([...get().hiddenCategories, clean]));
    set({ customCategories: nextCustom, hiddenCategories: nextHidden });
    await persistCategoryPrefs(nextCustom, nextHidden);

    // Reassign any products in the deleted category to 'Uncategorized'
    const affected = get().products.filter((p) => (p.category || '').toLowerCase() === clean.toLowerCase());
    for (const p of affected) {
      await get().updateProduct(p.id, { category: 'Uncategorized' });
    }

    // Also remove from Supabase categories table if present
    const client = getSupabaseClient();
    if (client) {
      await client
        .from('categories')
        .delete()
        .ilike('name', clean)
        .then(() => {}, () => {});
    }
  },

  updateProductStockInMemory: (productId: string, newStock: number) => {
    set((state) => ({
      products: state.products.map((p) =>
        p.id === productId ? { ...p, stockQty: newStock, updatedAt: new Date().toISOString() } : p
      )
    }));
  },

  loadProducts: async (forceFull = false) => {
    const client = getSupabaseClient();
    const PRODUCT_SELECT_COLUMNS =
      'id,sku,barcode,name,category,pack_info,unit,mrp,purchase_rate,sale_rate,hsn_code,gst_rate,tax_type,stock_qty,min_stock_level,is_active,created_at,updated_at';

    const mapRemoteProduct = (item: any): Product => ({
      id: item.id || item.sku,
      sku: String(item.sku || '').toUpperCase(),
      barcode: item.barcode || '',
      name: String(item.name || item.product_name || '').toUpperCase(),
      category: String(item.category || 'Uncategorized').trim(),
      packInfo: item.pack_info || item.pack || '1*1',
      unit: (item.unit as UnitType) || 'Pcs',
      mrp: Number(item.mrp ?? item.sale_rate ?? 0),
      purchaseRate: Number(item.purchase_rate ?? item.purchase_price ?? 0),
      saleRate: Number(item.sale_rate ?? item.selling_rate ?? 0),
      hsnCode: item.hsn_code || '4820',
      gstRate: (Number(item.gst_rate ?? 12) as GstRate),
      taxType: (item.tax_type as TaxType) || 'inclusive',
      stockQty: Number(item.stock_qty ?? item.stock_quantity ?? 0),
      minStockLevel: Number(item.min_stock_level ?? item.low_stock_threshold ?? 5),
      isActive: item.is_active !== undefined ? Boolean(item.is_active) : true,
      createdAt: item.created_at || new Date().toISOString(),
      updatedAt: item.updated_at || new Date().toISOString(),
      synced: true
    });

    // Hydrate persisted category preferences (Dexie + Supabase store_settings)
    try {
      const localCatPref = await db.keyValueSettings.get('categoryPrefs').catch(() => null);
      if (localCatPref?.value) {
        const cList = Array.isArray(localCatPref.value.customCategories) ? localCatPref.value.customCategories : get().customCategories;
        const hList = Array.isArray(localCatPref.value.hiddenCategories) ? localCatPref.value.hiddenCategories : get().hiddenCategories;
        set({ customCategories: cList, hiddenCategories: hList });
      }
      if (client) {
        const { data: settingsRow } = await client
          .from('store_settings')
          .select('billing_settings')
          .limit(1)
          .maybeSingle();
        const bs = settingsRow?.billing_settings;
        if (bs && (Array.isArray(bs.hiddenCategories) || Array.isArray(bs.customCategories))) {
          const remoteCustom = Array.isArray(bs.customCategories) ? bs.customCategories : get().customCategories;
          const remoteHidden = Array.isArray(bs.hiddenCategories) ? bs.hiddenCategories : get().hiddenCategories;
          set({ customCategories: remoteCustom, hiddenCategories: remoteHidden });
          try {
            localStorage.setItem(CUSTOM_CATEGORIES_KEY, JSON.stringify(remoteCustom));
            localStorage.setItem(HIDDEN_CATEGORIES_KEY, JSON.stringify(remoteHidden));
          } catch {}
        }
      }
    } catch {}

    // 0ms local hydration from Dexie on cold start
    let localProducts: Product[] = await db.products.toArray().catch(() => [] as Product[]);
    localProducts = localProducts
      .filter((p) => !isDemoStationeryProduct(p))
      .map((p) => ({
        ...p,
        name: String(p.name || '').toUpperCase(),
        sku: String(p.sku || '').toUpperCase(),
        category: String(p.category || 'UNCATEGORIZED').toUpperCase(),
      }));
    if (get().products.length === 0 && localProducts.length > 0) {
      set({ products: localProducts, isLoading: false, error: null });
    }

    // 1. Live Online Mode: Delta Sync when local cache + cursor exist, otherwise full lean load
    if (client) {
      if (get().products.length === 0) {
        set({ isLoading: true, error: null });
      }
      try {
        const lastSyncRec = !forceFull
          ? await db.keyValueSettings.get('deltaSync_products').catch(() => null)
          : null;
        const lastSyncCursor = typeof lastSyncRec?.value === 'string' ? lastSyncRec.value : null;

        if (!forceFull && localProducts.length > 0 && lastSyncCursor) {
          const { data: deltaRows, error: deltaErr } = await client
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .gt('updated_at', lastSyncCursor)
            .order('updated_at', { ascending: true });

          if (!deltaErr && deltaRows) {
            if (deltaRows.length > 0) {
              const mappedDelta = deltaRows
                .map(mapRemoteProduct)
                .filter((p) => !isDemoStationeryProduct(p));

              const localMap = new Map(localProducts.map((p) => [p.id, p]));
              const safeDelta = mappedDelta.filter((remoteProd) => {
                const localProd = localMap.get(remoteProd.id);
                if (localProd && localProd.synced === false && localProd.updatedAt > remoteProd.updatedAt) {
                  return false;
                }
                return true;
              });

              if (safeDelta.length > 0) {
                await db.products.bulkPut(safeDelta).catch(() => {});
                for (const p of safeDelta) {
                  localMap.set(p.id, p);
                }
                const mergedList = Array.from(localMap.values()).sort((a, b) =>
                  a.name.localeCompare(b.name)
                );
                set({ products: mergedList, isLoading: false, error: null });
              }

              const latestCursor = deltaRows[deltaRows.length - 1]?.updated_at;
              if (latestCursor) {
                await db.keyValueSettings
                  .put({ key: 'deltaSync_products', value: latestCursor })
                  .catch(() => {});
              }
            }
            set({ isLoading: false, error: null });
            return;
          }
        }

        // Full lean paginated sync (cold start or forced refresh)
        let allData: any[] = [];
        let from = 0;
        const pageSize = 1000;
        let hasMore = true;
        let fetchError: any = null;

        while (hasMore) {
          const { data, error } = await client
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .order('name')
            .range(from, from + pageSize - 1);

          if (error) {
            fetchError = error;
            hasMore = false;
          } else if (!data || data.length === 0) {
            hasMore = false;
          } else {
            allData = allData.concat(data);
            if (data.length < pageSize) {
              hasMore = false;
            } else {
              from += pageSize;
            }
          }
        }

        if (!fetchError) {
          const mappedProducts: Product[] = allData
            .map(mapRemoteProduct)
            .filter((p) => !isDemoStationeryProduct(p));

          // Preserve any local unsynced edits so a forced refresh never wipes offline/in-flight stock updates
          const unsyncedMap = new Map(
            localProducts.filter((p) => p.synced === false).map((p) => [p.id, p])
          );
          const mergedProducts = mappedProducts.map((remoteProd) => {
            const localUnsynced = unsyncedMap.get(remoteProd.id);
            if (localUnsynced && localUnsynced.updatedAt > remoteProd.updatedAt) {
              unsyncedMap.delete(remoteProd.id);
              return localUnsynced;
            }
            unsyncedMap.delete(remoteProd.id);
            return remoteProd;
          });
          for (const leftover of unsyncedMap.values()) {
            mergedProducts.push(leftover);
          }
          mergedProducts.sort((a, b) => a.name.localeCompare(b.name));

          await db.products.clear().catch(() => {});
          if (mergedProducts.length > 0) {
            await db.products.bulkPut(mergedProducts).catch(() => {});
          }
          const maxUpdatedAt = mappedProducts.reduce(
            (max, p) => (p.updatedAt > max ? p.updatedAt : max),
            ''
          );
          if (maxUpdatedAt) {
            await db.keyValueSettings
              .put({ key: 'deltaSync_products', value: maxUpdatedAt })
              .catch(() => {});
          }
          set({ products: mergedProducts, isLoading: false, error: null });
          return;
        }
      } catch (err) {
        console.warn('[useProductStore] Supabase fetch error:', err);
      }
      set({ isLoading: false });
      return;
    }

    // 2. Test / Offline Fallback (when Supabase client is disabled in unit tests)
    set({ products: localProducts, isLoading: false, error: null });
  },

  addProduct: async (prodData) => {
    const now = new Date().toISOString();
    const rawBarcode = (prodData.barcode || '').trim().replace(/[\s\r\n\t>]+/g, '');
    const cleanBarcode = rawBarcode || generateInternalEan13Barcode(get().products.map((p) => p.barcode));
    const cleanSku = ((prodData.sku || '').trim() || cleanBarcode).toUpperCase();
    const cleanAltBarcodes = (prodData.alternateBarcodes || [])
      .map(b => b.trim().replace(/[\s\r\n\t>]+/g, ''))
      .filter(Boolean);
    const newProduct: Product = {
      ...prodData,
      name: (prodData.name || '').trim().toUpperCase(),
      category: (prodData.category || 'UNCATEGORIZED').trim().toUpperCase(),
      sku: cleanSku,
      barcode: cleanBarcode,
      alternateBarcodes: cleanAltBarcodes,
      id: 'prod_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      createdAt: now,
      updatedAt: now,
      synced: false
    };

    // 1. Immediately store in local Dexie IndexedDB
    await db.products.put(newProduct);

    // 2. Immediately update in-memory state so product appears with 0ms lag
    set((state) => ({
      products: [newProduct, ...state.products.filter(p => p.id !== newProduct.id)]
    }));

    // 3. Immediately Push to Supabase Cloud
    const client = getSupabaseClient();
    if (client) {
      try {
        const payload = {
          id: newProduct.id,
          sku: newProduct.sku,
          barcode: newProduct.barcode || null,
          alternate_barcodes: cleanAltBarcodes,
          name: newProduct.name,
          category: newProduct.category || 'General Merchandise',
          pack_info: newProduct.packInfo || '1*1',
          unit: newProduct.unit || 'Pcs',
          mrp: Number(newProduct.mrp) || 0,
          purchase_rate: Number(newProduct.purchaseRate) || 0,
          purchase_price: Number(newProduct.purchaseRate) || 0,
          sale_rate: Number(newProduct.saleRate) || 0,
          selling_rate: Number(newProduct.saleRate) || 0,
          hsn_code: newProduct.hsnCode || '6205',
          gst_rate: Number(newProduct.gstRate ?? 12),
          tax_type: newProduct.taxType || 'inclusive',
          stock_qty: Number(newProduct.stockQty) || 0,
          stock_quantity: Number(newProduct.stockQty) || 0,
          min_stock_level: Number(newProduct.minStockLevel) || 5,
          low_stock_threshold: Number(newProduct.minStockLevel) || 5,
          is_active: newProduct.isActive !== false,
          created_at: now,
          updated_at: now
        };

        const { error } = await client.from('products').upsert(payload, { onConflict: 'id' });
        if (!error) {
          await db.products.update(newProduct.id, { synced: true }).catch(() => {});
          newProduct.synced = true;
          set((state) => ({
            products: state.products.map(p => p.id === newProduct.id ? { ...p, synced: true } : p)
          }));
        } else {
          console.warn('[addProduct] Supabase insert warning:', error.message);
        }
      } catch (err) {
        console.warn('[addProduct] Supabase connection error:', err);
      }
    }

    if (newProduct.stockQty > 0) {
      const openMov: StockMovement = {
        id: 'sm_open_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        productId: newProduct.id,
        productName: newProduct.name,
        type: 'adjustment',
        quantityChange: newProduct.stockQty,
        previousStock: 0,
        newStock: newProduct.stockQty,
        reason: 'Opening Stock',
        createdAt: now
      };
      await db.stockMovements.put(openMov).catch(() => {});
      if (client) {
        void Promise.resolve(
          client.from('stock_movements').insert({
            id: openMov.id,
            product_id: openMov.productId,
            product_name: openMov.productName,
            type: openMov.type,
            quantity_change: openMov.quantityChange,
            previous_stock: openMov.previousStock,
            new_stock: openMov.newStock,
            reason: openMov.reason,
            created_at: openMov.createdAt
          })
        ).catch(() => {});
      }
    }

    await recordInventoryAuditLog({
      action: 'INVENTORY_PRODUCT_CREATE',
      recordId: newProduct.id,
      productName: newProduct.name,
      sku: newProduct.sku,
      changes: {
        stockQty: { old: 0, new: newProduct.stockQty },
        saleRate: { old: 0, new: newProduct.saleRate },
        mrp: { old: 0, new: newProduct.mrp },
      },
      reason: 'New product created',
    });

    return newProduct;
  },

  updateProduct: async (id, updates) => {
    const existing = await db.products.get(id);
    if (!existing) return;

    const cleanBarcode = updates.barcode !== undefined 
      ? (updates.barcode || '').trim().replace(/[\s\r\n\t>]+/g, '')
      : existing.barcode;
    const cleanAltBarcodes = updates.alternateBarcodes !== undefined
      ? (updates.alternateBarcodes || []).map(b => b.trim().replace(/[\s\r\n\t>]+/g, '')).filter(Boolean)
      : existing.alternateBarcodes;

    const now = new Date().toISOString();
    const normalizedUpdates: Partial<Product> = { ...updates };
    if (normalizedUpdates.name !== undefined) {
      normalizedUpdates.name = normalizedUpdates.name.trim().toUpperCase();
    }
    if (normalizedUpdates.sku !== undefined) {
      normalizedUpdates.sku = normalizedUpdates.sku.trim().toUpperCase();
    }
    if (normalizedUpdates.category !== undefined) {
      normalizedUpdates.category = normalizedUpdates.category.trim().toUpperCase();
    }

    const updated: Product = {
      ...existing,
      ...normalizedUpdates,
      barcode: cleanBarcode,
      alternateBarcodes: cleanAltBarcodes,
      updatedAt: now,
      synced: false
    };

    await db.products.put(updated);
    set((state) => ({
      products: state.products.map(p => p.id === id ? updated : p)
    }));

    // Keep single-batch stock in sync when product stockQty is edited directly
    if (updates.stockQty !== undefined) {
      const prodBatches = await db.productBatches.where('productId').equals(id).toArray().catch(() => []);
      const activeBatches = prodBatches.filter((b) => b.isActive !== false);
      if (activeBatches.length === 1) {
        await db.productBatches.update(activeBatches[0].id, {
          stockQty: Number(updates.stockQty),
          updatedAt: now,
          synced: false
        }).catch(() => {});
      }
    }

    const client = getSupabaseClient();
    if (client) {
      try {
        const corePayload: Record<string, any> = {
          updated_at: now
        };
        if (updates.name !== undefined) corePayload.name = updates.name;
        if (updates.sku !== undefined) corePayload.sku = updates.sku;
        if (updates.barcode !== undefined) corePayload.barcode = cleanBarcode || null;
        if (updates.category !== undefined) corePayload.category = updates.category;
        if (updates.packInfo !== undefined) corePayload.pack_info = updates.packInfo;
        if (updates.unit !== undefined) corePayload.unit = updates.unit;
        if (updates.mrp !== undefined) corePayload.mrp = Number(updates.mrp);
        if (updates.purchaseRate !== undefined) corePayload.purchase_rate = Number(updates.purchaseRate);
        if (updates.saleRate !== undefined) corePayload.sale_rate = Number(updates.saleRate);
        if (updates.hsnCode !== undefined) corePayload.hsn_code = updates.hsnCode;
        if (updates.gstRate !== undefined) corePayload.gst_rate = Number(updates.gstRate);
        if (updates.taxType !== undefined) corePayload.tax_type = updates.taxType;
        if (updates.stockQty !== undefined) corePayload.stock_qty = Number(updates.stockQty);
        if (updates.minStockLevel !== undefined) corePayload.min_stock_level = Number(updates.minStockLevel);
        if (updates.isActive !== undefined) corePayload.is_active = updates.isActive;

        const fullPayload: Record<string, any> = { ...corePayload };
        if (updates.alternateBarcodes !== undefined) fullPayload.alternate_barcodes = cleanAltBarcodes || [];
        if (updates.purchaseRate !== undefined) fullPayload.purchase_price = Number(updates.purchaseRate);
        if (updates.saleRate !== undefined) fullPayload.selling_rate = Number(updates.saleRate);
        if (updates.stockQty !== undefined) fullPayload.stock_quantity = Number(updates.stockQty);
        if (updates.minStockLevel !== undefined) fullPayload.low_stock_threshold = Number(updates.minStockLevel);

        let res = await client.from('products').update(fullPayload).eq('id', id).select('id');
        if (res.error && (res.error.code === 'PGRST204' || res.error.message?.includes('column'))) {
          res = await client.from('products').update(corePayload).eq('id', id).select('id');
        }
        if (res.error && updates.category !== undefined) {
          res = await client
            .from('products')
            .update({ category: updates.category, updated_at: now })
            .eq('id', id)
            .select('id');
        }

        // If product row wasn't in Supabase yet (0 rows updated), upsert the full record
        if (!res.error && (!res.data || res.data.length === 0)) {
          const upsertPayload = {
            id: updated.id,
            sku: updated.sku,
            barcode: updated.barcode || null,
            name: updated.name,
            category: updated.category,
            pack_info: updated.packInfo || '1*1',
            unit: updated.unit || 'Pcs',
            mrp: Number(updated.mrp) || 0,
            purchase_rate: Number(updated.purchaseRate) || 0,
            sale_rate: Number(updated.saleRate) || 0,
            hsn_code: updated.hsnCode || '4820',
            gst_rate: Number(updated.gstRate) || 0,
            tax_type: updated.taxType || 'inclusive',
            stock_qty: Number(updated.stockQty) || 0,
            min_stock_level: Number(updated.minStockLevel) || 5,
            is_active: updated.isActive !== false,
            created_at: updated.createdAt || now,
            updated_at: now
          };
          res = await client.from('products').upsert(upsertPayload, { onConflict: 'id' }).select('id');
        }

        if (!res.error) {
          await db.products.update(id, { synced: true }).catch(() => {});
          set((state) => ({
            products: state.products.map(p => p.id === id ? { ...p, synced: true } : p)
          }));
        } else {
          console.warn('[updateProduct] Supabase update warning:', res.error.message);
        }
      } catch (err) {
        console.warn('[updateProduct] Supabase error:', err);
      }
    }
    if (updates.stockQty !== undefined && updates.stockQty !== existing.stockQty) {
      const diffQty = Number(updates.stockQty) - Number(existing.stockQty);
      const editMov: StockMovement = {
        id: 'sm_edit_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        productId: id,
        productName: updated.name,
        type: 'adjustment',
        quantityChange: diffQty,
        previousStock: existing.stockQty,
        newStock: updated.stockQty,
        reason: 'Product Edit Stock Update',
        createdAt: now
      };
      await db.stockMovements.put(editMov).catch(() => {});
      if (client) {
        void Promise.resolve(
          client.from('stock_movements').insert({
            id: editMov.id,
            product_id: editMov.productId,
            product_name: editMov.productName,
            type: editMov.type,
            quantity_change: editMov.quantityChange,
            previous_stock: editMov.previousStock,
            new_stock: editMov.newStock,
            reason: editMov.reason,
            created_at: editMov.createdAt
          })
        ).catch(() => {});
      }
    }

    const fieldDiff = computeProductFieldDiff(existing, updated);
    if (Object.keys(fieldDiff).length > 0) {
      await recordInventoryAuditLog({
        action: 'INVENTORY_PRODUCT_UPDATE',
        recordId: id,
        productName: updated.name,
        sku: updated.sku,
        changes: fieldDiff,
        reason: 'Product / inventory record updated',
      });
    }
  },

  toggleProductActiveStatus: async (id) => {
    const existing = await db.products.get(id);
    if (!existing) return;

    const newStatus = !existing.isActive;
    const now = new Date().toISOString();
    await db.products.update(id, {
      isActive: newStatus,
      updatedAt: now,
      synced: false
    });
    set((state) => ({
      products: state.products.map(p => p.id === id ? { ...p, isActive: newStatus, updatedAt: now } : p)
    }));

    const client = getSupabaseClient();
    if (client) {
      try {
        await client.from('products').update({ is_active: newStatus, updated_at: now }).eq('id', id);
      } catch (_) {}
    }

    await recordInventoryAuditLog({
      action: 'INVENTORY_STATUS_TOGGLE',
      recordId: id,
      productName: existing.name,
      sku: existing.sku,
      changes: { isActive: { old: existing.isActive, new: newStatus } },
      reason: newStatus ? 'Product activated' : 'Product deactivated',
    });
  },

  deleteProduct: async (id) => {
    const existing = await db.products.get(id);
    await db.products.delete(id);
    set((state) => ({
      products: state.products.filter(p => p.id !== id)
    }));

    const client = getSupabaseClient();
    if (client) {
      try {
        await client.from('products').delete().eq('id', id);
      } catch (err) {
        console.warn('[deleteProduct] Supabase error:', err);
      }
    }

    if (existing) {
      await recordInventoryAuditLog({
        action: 'INVENTORY_PRODUCT_DELETE',
        recordId: id,
        productName: existing.name,
        sku: existing.sku,
        changes: { stockQty: { old: existing.stockQty, new: 0 } },
        reason: 'Product deleted',
      });
    }
  },

  adjustStock: async (productId, quantityChange, reason) => {
    const product = await db.products.get(productId);
    if (!product) return;

    const previousStock = product.stockQty;
    const newStock = Math.max(0, previousStock + quantityChange);
    const now = new Date().toISOString();

    const movement: StockMovement = {
      id: 'sm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      productId,
      productName: product.name,
      type: 'adjustment',
      quantityChange,
      previousStock,
      newStock,
      reason,
      createdAt: now
    };

    await db.transaction('rw', db.products, db.stockMovements, async () => {
      await db.products.update(productId, {
        stockQty: newStock,
        updatedAt: now,
        synced: false
      });
      await db.stockMovements.put(movement);
    });

    set((state) => ({
      products: state.products.map(p => p.id === productId ? { ...p, stockQty: newStock, updatedAt: now } : p)
    }));

    // Keep single-batch stock in sync when adjusting product stock directly
    const prodBatches = await db.productBatches.where('productId').equals(productId).toArray().catch(() => []);
    const activeBatches = prodBatches.filter((b) => b.isActive !== false);
    if (activeBatches.length === 1) {
      await db.productBatches.update(activeBatches[0].id, {
        stockQty: newStock,
        updatedAt: now,
        synced: false
      }).catch(() => {});
    }

    const client = getSupabaseClient();
    if (client) {
      try {
        let res = await client.from('products').update({
          stock_qty: newStock,
          stock_quantity: newStock,
          updated_at: now
        }).eq('id', productId).select('id');

        if (res.error && (res.error.code === 'PGRST204' || res.error.message?.includes('column'))) {
          res = await client.from('products').update({
            stock_qty: newStock,
            updated_at: now
          }).eq('id', productId).select('id');
        }

        if (!res.error && (!res.data || res.data.length === 0)) {
          res = await client.from('products').upsert({
            id: product.id,
            sku: product.sku,
            barcode: product.barcode || null,
            name: product.name,
            category: product.category,
            pack_info: product.packInfo || '1*1',
            unit: product.unit || 'Pcs',
            mrp: Number(product.mrp) || 0,
            purchase_rate: Number(product.purchaseRate) || 0,
            sale_rate: Number(product.saleRate) || 0,
            hsn_code: product.hsnCode || '4820',
            gst_rate: Number(product.gstRate) || 0,
            tax_type: product.taxType || 'inclusive',
            stock_qty: newStock,
            min_stock_level: Number(product.minStockLevel) || 5,
            is_active: product.isActive !== false,
            created_at: product.createdAt || now,
            updated_at: now
          }, { onConflict: 'id' }).select('id');
        }

        if (!res.error) {
          await db.products.update(productId, { synced: true }).catch(() => {});
        } else {
          console.warn('[adjustStock] Supabase update warning:', res.error.message);
        }

        await client.from('stock_movements').insert({
          id: movement.id,
          product_id: movement.productId,
          product_name: movement.productName,
          type: movement.type,
          quantity_change: movement.quantityChange,
          previous_stock: movement.previousStock,
          new_stock: movement.newStock,
          reason: movement.reason,
          created_at: movement.createdAt
        });
      } catch (err) {
        console.warn('[adjustStock] Supabase error:', err);
      }
    }

    await recordInventoryAuditLog({
      action: 'INVENTORY_STOCK_ADJUST',
      recordId: productId,
      productName: product.name,
      sku: product.sku,
      changes: {
        stockQty: { old: previousStock, new: newStock },
      },
      reason: reason || 'Manual stock adjustment',
    });

    get().syncWithSupabase().catch(() => {});
  },

  batchRestock: async (items, reason) => {
    const validItems = items.filter((it) => it.qtyToAdd > 0);
    if (validItems.length === 0) return 0;

    const now = new Date().toISOString();
    const updatedProducts: Product[] = [];
    const movements: StockMovement[] = [];

    await db.transaction('rw', db.products, db.stockMovements, async () => {
      for (const item of validItems) {
        const product = await db.products.get(item.productId);
        if (!product) continue;

        const previousStock = product.stockQty;
        const newStock = Math.max(0, previousStock + item.qtyToAdd);

        const updated: Product = {
          ...product,
          stockQty: newStock,
          updatedAt: now,
          synced: false
        };
        await db.products.put(updated);
        updatedProducts.push(updated);

        const movement: StockMovement = {
          id: `sm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          productId: product.id,
          productName: product.name,
          type: 'purchase',
          quantityChange: item.qtyToAdd,
          previousStock,
          newStock,
          reason: reason || 'Quick Scan Restock',
          createdAt: now
        };
        await db.stockMovements.put(movement);
        movements.push(movement);
      }
    });

    if (updatedProducts.length === 0) return 0;

    const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
    set((state) => ({
      products: state.products.map((p) => updatedMap.get(p.id) || p)
    }));

    for (const mov of movements) {
      const prod = updatedMap.get(mov.productId);
      await recordInventoryAuditLog({
        action: 'INVENTORY_BATCH_RESTOCK',
        recordId: mov.productId,
        productName: mov.productName,
        sku: prod?.sku,
        changes: {
          stockQty: { old: mov.previousStock, new: mov.newStock },
        },
        reason: mov.reason || 'Quick Scan Restock',
      });
    }

    const client = getSupabaseClient();
    if (client) {
      try {
        const prodPayloads = updatedProducts.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          barcode: p.barcode || null,
          category: p.category,
          mrp: p.mrp,
          purchase_rate: p.purchaseRate,
          sale_rate: p.saleRate,
          stock_qty: p.stockQty,
          stock_quantity: p.stockQty,
          updated_at: now
        }));
        const { error: prodErr } = await client
          .from('products')
          .upsert(prodPayloads, { onConflict: 'id' });
        if (prodErr) throw new Error(prodErr.message);

        const movPayloads = movements.map((m) => ({
          product_id: m.productId,
          product_name: m.productName,
          type: m.type,
          quantity_change: m.quantityChange,
          previous_stock: m.previousStock,
          new_stock: m.newStock,
          reason: m.reason,
          created_at: m.createdAt
        }));
        const { error: movErr } = await client.from('stock_movements').insert(movPayloads);
        if (movErr) console.warn('[batchRestock] stock_movements sync note:', movErr.message);
      } catch (err) {
        console.warn('[batchRestock] Supabase sync error:', err);
        throw err;
      }
    }

    return updatedProducts.length;
  },

  upsertProductFromCloud: async (product: Product) => {
    try {
      await db.products.put(product).catch(() => {});
      set((state) => {
        const existingIdx = state.products.findIndex((p) => p.id === product.id);
        if (existingIdx >= 0) {
          const updated = [...state.products];
          updated[existingIdx] = product;
          return { products: updated };
        }
        return { products: [product, ...state.products] };
      });
    } catch (err) {
      console.warn('[upsertProductFromCloud] error:', err);
    }
  },

  removeProductFromCloud: async (id: string) => {
    try {
      await db.products.delete(id).catch(() => {});
      set((state) => ({
        products: state.products.filter((p) => p.id !== id)
      }));
    } catch (err) {
      console.warn('[removeProductFromCloud] error:', err);
    }
  },

  seedDefaultProducts: async () => {
    const now = new Date().toISOString();
    const productsToInsert: Product[] = INITIAL_STATIONERY_PRODUCTS.map((item, index) => ({
      ...item,
      id: `prod_seed_${index + 100}`,
      createdAt: now,
      updatedAt: now,
      synced: false
    }));

    await db.products.bulkPut(productsToInsert);
    await get().loadProducts(true);
    return productsToInsert.length;
  },

  commitBatchImport: async (rowsToCommit, mode) => {
    const now = new Date().toISOString();
    const existingMap = new Map<string, Product>();
    const currentProducts = await db.products.toArray();
    currentProducts.forEach(p => existingMap.set(p.sku.toLowerCase().trim(), p));

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    const productsToSave: Product[] = [];
    const stockMovements: StockMovement[] = [];
    const expiryBatchesToCreate: Array<{
      productId: string;
      mrp: number;
      purchaseRate: number;
      saleRate: number;
      stockQty: number;
      expiryDate: string;
    }> = [];

    await db.transaction('rw', db.products, db.stockMovements, async () => {
      for (const row of rowsToCommit) {
        if (row.status === 'error') {
          failedCount++;
          continue;
        }

        const parsed = row.parsedProduct;
        const skuKey = (parsed.sku || '').toLowerCase().trim();
        const existing = existingMap.get(skuKey);

        if (existing) {
          if (mode === 'CREATE_ONLY') {
            skippedCount++;
            continue;
          }

          let updatedProd: Product;
          if (mode === 'UPDATE_PRICES_ONLY') {
            updatedProd = {
              ...existing,
              mrp: parsed.mrp !== undefined ? parsed.mrp : existing.mrp,
              purchaseRate: parsed.purchaseRate !== undefined ? parsed.purchaseRate : existing.purchaseRate,
              saleRate: parsed.saleRate !== undefined ? parsed.saleRate : existing.saleRate,
              gstRate: parsed.gstRate !== undefined ? parsed.gstRate : existing.gstRate,
              updatedAt: now,
              synced: false
            };
          } else {
            updatedProd = {
              ...existing,
              name: parsed.name || existing.name,
              barcode: parsed.barcode !== undefined ? parsed.barcode : existing.barcode,
              category: parsed.category || existing.category,
              packInfo: parsed.packInfo || existing.packInfo,
              unit: parsed.unit || existing.unit,
              mrp: parsed.mrp !== undefined ? parsed.mrp : existing.mrp,
              purchaseRate: parsed.purchaseRate !== undefined ? parsed.purchaseRate : existing.purchaseRate,
              saleRate: parsed.saleRate !== undefined ? parsed.saleRate : existing.saleRate,
              hsnCode: parsed.hsnCode !== undefined ? parsed.hsnCode : existing.hsnCode,
              gstRate: parsed.gstRate !== undefined ? parsed.gstRate : existing.gstRate,
              taxType: parsed.taxType || existing.taxType,
              stockQty: parsed.stockQty !== undefined ? parsed.stockQty : existing.stockQty,
              minStockLevel: parsed.minStockLevel !== undefined ? parsed.minStockLevel : existing.minStockLevel,
              isActive: parsed.isActive !== undefined ? parsed.isActive : existing.isActive,
              updatedAt: now,
              synced: false
            };
          }

          productsToSave.push(updatedProd);
          if (row.expiryDate && (updatedProd.stockQty || 0) > 0) {
            expiryBatchesToCreate.push({
              productId: updatedProd.id,
              mrp: updatedProd.mrp,
              purchaseRate: updatedProd.purchaseRate,
              saleRate: updatedProd.saleRate,
              stockQty: parsed.stockQty !== undefined ? parsed.stockQty : updatedProd.stockQty,
              expiryDate: row.expiryDate,
            });
          }
          updatedCount++;
        } else {
          if (mode === 'UPDATE_PRICES_ONLY') {
            skippedCount++;
            continue;
          }

          const newProd: Product = {
            id: 'prod_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
            sku: parsed.sku || `SKU-${Date.now()}`,
            barcode: parsed.barcode || '',
            name: parsed.name || 'New Product',
            category: parsed.category || 'General Supplies',
            packInfo: parsed.packInfo || '1 Pcs',
            unit: parsed.unit || 'Pcs',
            mrp: parsed.mrp || 0,
            purchaseRate: parsed.purchaseRate || 0,
            saleRate: parsed.saleRate || 0,
            hsnCode: parsed.hsnCode || '',
            gstRate: parsed.gstRate ?? 12,
            taxType: parsed.taxType || 'inclusive',
            stockQty: parsed.stockQty || 0,
            minStockLevel: parsed.minStockLevel || 10,
            isActive: parsed.isActive !== undefined ? parsed.isActive : true,
            createdAt: now,
            updatedAt: now,
            synced: false
          };

          productsToSave.push(newProd);
          if (row.expiryDate && newProd.stockQty > 0) {
            expiryBatchesToCreate.push({
              productId: newProd.id,
              mrp: newProd.mrp,
              purchaseRate: newProd.purchaseRate,
              saleRate: newProd.saleRate,
              stockQty: newProd.stockQty,
              expiryDate: row.expiryDate,
            });
          }
          createdCount++;

          if (newProd.stockQty > 0) {
            stockMovements.push({
              id: 'sm_imp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
              productId: newProd.id,
              productName: newProd.name,
              type: 'purchase',
              quantityChange: newProd.stockQty,
              previousStock: 0,
              newStock: newProd.stockQty,
              reason: 'Bulk Import Initial Stock',
              createdAt: now
            });
          }
        }
      }

      if (productsToSave.length > 0) {
        await db.products.bulkPut(productsToSave);
      }
      if (stockMovements.length > 0) {
        await db.stockMovements.bulkPut(stockMovements);
      }
    });

    await get().loadProducts(true);

    if (expiryBatchesToCreate.length > 0) {
      try {
        const { useBatchStore } = await import('./useBatchStore');
        const upsertBatch = useBatchStore.getState().upsertBatch;
        for (const b of expiryBatchesToCreate) {
          await upsertBatch({
            productId: b.productId,
            batchNo: `EXP-${b.expiryDate}`,
            mrp: b.mrp,
            purchasePrice: b.purchaseRate,
            salePrice: b.saleRate,
            stockQty: b.stockQty,
            expiryDate: b.expiryDate,
          });
        }
      } catch {}
    }

    return {
      totalRows: rowsToCommit.length,
      createdCount,
      updatedCount,
      skippedCount,
      failedCount,
      errors: []
    };
  },

  syncWithSupabase: async (forceAll: boolean = false) => {
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, message: 'Supabase is not configured. Go to Settings to set URL and Key.' };
    }

    try {
      const allLocal = await db.products.toArray().catch(() => []);
      const realLocal = allLocal.filter(p => !isDemoStationeryProduct(p));
      const unSynced = forceAll ? realLocal : realLocal.filter(p => !p.synced);
      if (unSynced.length === 0) {
        return { success: true, message: 'All products are already in sync with Supabase.' };
      }

      const payload = unSynced.map((p) => ({
        id: p.id,
        sku: p.sku,
        barcode: p.barcode || null,
        name: p.name,
        category: p.category || 'General Supplies',
        category_id: p.categoryId || null,
        pack_info: p.packInfo || '1*1',
        unit: p.unit || 'Pcs',
        mrp: Number(p.mrp || 0),
        purchase_rate: Number(p.purchaseRate || 0),
        purchase_price: Number(p.purchaseRate || 0),
        sale_rate: Number(p.saleRate || 0),
        selling_rate: Number(p.saleRate || 0),
        hsn_code: p.hsnCode || '4820',
        gst_rate: Number(p.gstRate ?? 12),
        tax_type: p.taxType || 'inclusive',
        stock_qty: Number(p.stockQty || 0),
        stock_quantity: Number(p.stockQty || 0),
        min_stock_level: Number(p.minStockLevel || 5),
        low_stock_threshold: Number(p.minStockLevel || 5),
        is_active: p.isActive !== false,
        created_at: p.createdAt || new Date().toISOString(),
        updated_at: p.updatedAt || new Date().toISOString()
      }));

      const { error } = await client.from('products').upsert(payload, { onConflict: 'id' });

      if (error) {
        return { success: false, message: `Supabase Sync Error: ${error.message}` };
      }

      await db.transaction('rw', db.products, async () => {
        for (const p of unSynced) {
          await db.products.update(p.id, { synced: true });
        }
      });

      await get().loadProducts(true);
      return { success: true, message: `Successfully synced ${unSynced.length} products to Supabase!` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Sync failed.' };
    }
  }
}));
