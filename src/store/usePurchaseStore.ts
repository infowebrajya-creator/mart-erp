import { create } from 'zustand';
import type { PurchaseInvoice, PurchaseInvoiceItem, Supplier, Product, StockMovement } from '../types';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import { useProductStore } from './useProductStore';
import { useBatchStore } from './useBatchStore';
import { createSuggestedProduct } from '../lib/catalogMatcher';

export type AiVisionProvider = 'gemini' | 'openai';

interface PurchaseState {
  purchaseInvoices: PurchaseInvoice[];
  suppliers: Supplier[];
  isLoading: boolean;
  geminiApiKey: string;
  openaiApiKey: string;
  aiProvider: AiVisionProvider;

  // Actions
  loadPurchases: () => Promise<void>;
  loadSuppliers: () => Promise<void>;
  addSupplier: (data: Omit<Supplier, 'id' | 'createdAt'>) => Promise<Supplier>;
  updateSupplier: (id: string, patch: Partial<Omit<Supplier, 'id' | 'createdAt'>>) => Promise<Supplier>;
  deleteSupplier: (id: string) => Promise<void>;
  addPurchaseFromCloud: (purchase: PurchaseInvoice) => Promise<void>;
  setGeminiApiKey: (key: string) => void;
  setOpenaiApiKey: (key: string) => void;
  setAiProvider: (provider: AiVisionProvider) => void;
  inwardPurchaseInvoice: (params: {
    supplier: {
      name: string;
      mobile?: string;
      gstin?: string;
      address?: string;
      invoiceNumber: string;
      invoiceDate: string;
    };
    items: PurchaseInvoiceItem[];
    billImageUrl?: string;
  }) => Promise<{
    success: boolean;
    invoiceId: string;
    updatedCount: number;
    createdCount: number;
    totalStockAdded: number;
  }>;
  appendItemsToPurchaseInvoice: (
    invoiceId: string,
    newItems: PurchaseInvoiceItem[]
  ) => Promise<PurchaseInvoice>;
}

const STORAGE_API_KEY = 'webrajya_gemini_api_key';
const STORAGE_OPENAI_KEY = 'webrajya_openai_api_key';
const STORAGE_AI_PROVIDER = 'webrajya_ai_provider';
const ENV_API_KEY = (import.meta as any).env?.VITE_GEMINI_API_KEY || '';
const ENV_OPENAI_KEY = (import.meta as any).env?.VITE_OPENAI_API_KEY || '';

function readStorageStr(key: string, fallback = ''): string {
  if (typeof window === 'undefined') return fallback;
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

export const usePurchaseStore = create<PurchaseState>((set, get) => ({
  purchaseInvoices: [],
  suppliers: [],
  isLoading: false,
  geminiApiKey: ENV_API_KEY,
  openaiApiKey: ENV_OPENAI_KEY,
  aiProvider: 'gemini' as AiVisionProvider,

  loadPurchases: async () => {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data: cloudInvoices, error: invErr } = await client
          .from('purchase_invoices')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300);

        if (!invErr && Array.isArray(cloudInvoices) && cloudInvoices.length > 0) {
          const ids = cloudInvoices.map((r: any) => String(r.id));
          const { data: cloudItems } = await client
            .from('purchase_invoice_items')
            .select('*')
            .in('purchase_invoice_id', ids);

          const itemsByInv = new Map<string, PurchaseInvoiceItem[]>();
          for (const it of (cloudItems || []) as any[]) {
            const invId = String(it.purchase_invoice_id || '');
            if (!itemsByInv.has(invId)) itemsByInv.set(invId, []);
            itemsByInv.get(invId)!.push({
              id: String(it.id),
              purchaseInvoiceId: invId,
              productId: it.product_id || undefined,
              rawName: String(it.raw_name || ''),
              matchedProductName: it.matched_product_name || undefined,
              isNewProduct: false,
              qty: Number(it.qty || 0),
              freeQty: Number(it.free_qty || 0),
              unit: (it.unit || 'Pcs') as PurchaseInvoiceItem['unit'],
              purchaseRate: Number(it.purchase_rate || 0),
              mrp: Number(it.mrp || 0),
              saleRate: Number(it.sale_rate || 0),
              gstRate: Number(it.gst_rate || 0) as PurchaseInvoiceItem['gstRate'],
              hsnCode: it.hsn_code || undefined,
              totalAmount: Number(it.total_amount || 0),
            });
          }

          for (const row of cloudInvoices as any[]) {
            const existingLocal = await db.purchaseInvoices.get(String(row.id));
            const cloudRowItems = itemsByInv.get(String(row.id)) || [];
            const mapped: PurchaseInvoice = {
              id: String(row.id),
              supplierName: String(row.supplier_name || ''),
              supplierGstin: row.supplier_gstin || undefined,
              invoiceNumber: String(row.invoice_number || ''),
              invoiceDate: String(row.invoice_date || ''),
              totalItems: Number(row.total_items || cloudRowItems.length || 0),
              subtotal: Number(row.subtotal || 0),
              totalGst: Number(row.total_gst || 0),
              grandTotal: Number(row.grand_total || 0),
              billImageUrl: row.bill_image_url || existingLocal?.billImageUrl || undefined,
              status: (row.status || 'completed') as PurchaseInvoice['status'],
              items: cloudRowItems.length > 0 ? cloudRowItems : (existingLocal?.items || []),
              createdAt: String(row.created_at || new Date().toISOString()),
              synced: true,
            };
            await db.purchaseInvoices.put(mapped);
          }
        }
      }

      const records = await db.purchaseInvoices.orderBy('createdAt').reverse().toArray();
      set({ purchaseInvoices: records });
    } catch (err) {
      console.error('Failed to load purchase invoices:', err);
      const records = await db.purchaseInvoices.orderBy('createdAt').reverse().toArray().catch(() => []);
      set({ purchaseInvoices: records });
    }
  },

  loadSuppliers: async () => {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data: cloudSuppliers, error: supErr } = await client
          .from('suppliers')
          .select('*')
          .order('name', { ascending: true });

        if (!supErr && Array.isArray(cloudSuppliers)) {
          for (const row of cloudSuppliers as any[]) {
            const existingLocal = await db.suppliers.get(String(row.id));
            await db.suppliers.put({
              id: String(row.id),
              name: String(row.name || ''),
              mobile: row.mobile || existingLocal?.mobile || undefined,
              gstin: row.gstin || existingLocal?.gstin || undefined,
              address: row.address || existingLocal?.address || undefined,
              email: existingLocal?.email,
              contactPerson: existingLocal?.contactPerson,
              notes: existingLocal?.notes,
              balancePayable: Number(row.balance_payable ?? existingLocal?.balancePayable ?? 0),
              createdAt: String(row.created_at || existingLocal?.createdAt || new Date().toISOString()),
            });
          }
        }
      }

      const records = await db.suppliers.orderBy('name').toArray();
      set({ suppliers: records });
    } catch (err) {
      console.error('Failed to load suppliers:', err);
      const records = await db.suppliers.orderBy('name').toArray().catch(() => []);
      set({ suppliers: records });
    }
  },

  addSupplier: async (data) => {
    const cleanName = data.name.trim();
    if (!cleanName) throw new Error('Vendor name is required.');
    const existing = await db.suppliers
      .filter((s) => s.name.trim().toLowerCase() === cleanName.toLowerCase())
      .first();
    if (existing) {
      throw new Error(`Vendor "${cleanName}" already exists.`);
    }

    const now = new Date().toISOString();
    const newSupplier: Supplier = {
      id: `sup_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: cleanName,
      mobile: data.mobile?.trim() || undefined,
      gstin: data.gstin?.trim().toUpperCase() || undefined,
      address: data.address?.trim() || undefined,
      email: data.email?.trim() || undefined,
      contactPerson: data.contactPerson?.trim() || undefined,
      notes: data.notes?.trim() || undefined,
      balancePayable: Number(data.balancePayable || 0),
      createdAt: now,
    };

    await db.suppliers.put(newSupplier);
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from('suppliers').upsert({
        id: newSupplier.id,
        name: newSupplier.name,
        mobile: newSupplier.mobile || null,
        gstin: newSupplier.gstin || null,
        address: newSupplier.address || null,
        balance_payable: newSupplier.balancePayable,
        created_at: now,
        updated_at: now,
      }, { onConflict: 'name' });
      if (error) {
        console.warn('Supabase supplier upsert warning:', error.message);
      }
    }

    const records = await db.suppliers.orderBy('name').toArray();
    set({ suppliers: records });
    return newSupplier;
  },

  updateSupplier: async (id, patch) => {
    const existing = await db.suppliers.get(id);
    if (!existing) throw new Error('Vendor not found.');

    const cleanName = (patch.name !== undefined ? patch.name : existing.name).trim();
    if (!cleanName) throw new Error('Vendor name is required.');

    const updated: Supplier = {
      ...existing,
      ...patch,
      name: cleanName,
      mobile: patch.mobile !== undefined ? (patch.mobile.trim() || undefined) : existing.mobile,
      gstin: patch.gstin !== undefined ? (patch.gstin.trim().toUpperCase() || undefined) : existing.gstin,
      address: patch.address !== undefined ? (patch.address.trim() || undefined) : existing.address,
      email: patch.email !== undefined ? (patch.email.trim() || undefined) : existing.email,
      contactPerson: patch.contactPerson !== undefined ? (patch.contactPerson.trim() || undefined) : existing.contactPerson,
      notes: patch.notes !== undefined ? (patch.notes.trim() || undefined) : existing.notes,
      balancePayable: patch.balancePayable !== undefined ? Number(patch.balancePayable || 0) : existing.balancePayable,
    };

    await db.suppliers.put(updated);
    const client = getSupabaseClient();
    if (client) {
      const now = new Date().toISOString();
      const { error } = await client.from('suppliers').upsert({
        id: updated.id,
        name: updated.name,
        mobile: updated.mobile || null,
        gstin: updated.gstin || null,
        address: updated.address || null,
        balance_payable: updated.balancePayable,
        updated_at: now,
      }, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase supplier update warning:', error.message);
      }
    }

    const records = await db.suppliers.orderBy('name').toArray();
    set({ suppliers: records });
    return updated;
  },

  deleteSupplier: async (id) => {
    await db.suppliers.delete(id);
    const client = getSupabaseClient();
    if (client) {
      await client.from('suppliers').delete().eq('id', id);
    }
    const records = await db.suppliers.orderBy('name').toArray();
    set({ suppliers: records });
  },

  setGeminiApiKey: (key: string) => {
    const clean = key.trim();
    try { localStorage.removeItem(STORAGE_API_KEY); } catch {}
    set({ geminiApiKey: clean });
  },

  setOpenaiApiKey: (key: string) => {
    const clean = key.trim();
    try { localStorage.removeItem(STORAGE_OPENAI_KEY); } catch {}
    set({ openaiApiKey: clean });
  },

  setAiProvider: (aiProvider: AiVisionProvider) => {
    try { localStorage.removeItem(STORAGE_AI_PROVIDER); } catch {}
    set({ aiProvider });
  },

  inwardPurchaseInvoice: async ({ supplier, items, billImageUrl }) => {
    const client = getSupabaseClient();
    const now = new Date().toISOString();
    const invoiceId = `pinv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    let updatedCount = 0;
    let createdCount = 0;
    let totalStockAdded = 0;

    let subtotal = 0;
    let totalGst = 0;

    // Check duplicate invoice from the same supplier
    const existingInvoices = await db.purchaseInvoices
      .where('invoiceNumber')
      .equals(supplier.invoiceNumber)
      .toArray()
      .catch(() => []);

    const isDuplicate = existingInvoices.some(
      inv => inv.supplierName.trim().toLowerCase() === supplier.name.trim().toLowerCase()
    );

    if (isDuplicate) {
      throw new Error(`Invoice #${supplier.invoiceNumber} from "${supplier.name}" has already been inwarded.`);
    }

    const processedItems: PurchaseInvoiceItem[] = [];
    const batchTargets: {
      productId: string;
      mrp: number;
      purchasePrice: number;
      salePrice: number;
      qtyToAdd: number;
      previousProductStock: number;
    }[] = [];

    // Atomic Dexie Transaction
    await db.transaction('rw', [db.products, db.stockMovements, db.purchaseInvoices, db.suppliers], async () => {

      for (const item of items) {
        const totalQty = Number(item.qty || 0) + Number(item.freeQty || 0);
        totalStockAdded += totalQty;

        const lineSubtotal = Number(item.qty || 0) * Number(item.purchaseRate || 0);
        const lineGst = lineSubtotal * (Number(item.gstRate || 0) / 100);
        subtotal += lineSubtotal;
        totalGst += lineGst;

        let targetProductId = item.productId;

        if (item.isNewProduct || !targetProductId) {
          // Create new product
          const suggested = createSuggestedProduct(item.rawName, {
            purchaseRate: item.purchaseRate,
            mrp: item.mrp,
            gstRate: item.gstRate,
            hsnCode: item.hsnCode,
            unit: item.unit
          });

          const newProduct: Product = {
            ...suggested,
            id: `prod_pur_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            name: item.matchedProductName || item.rawName,
            stockQty: totalQty,
            purchaseRate: item.purchaseRate,
            mrp: item.mrp || suggested.mrp,
            saleRate: item.saleRate || suggested.saleRate,
            createdAt: now,
            updatedAt: now,
            synced: false
          };

          await db.products.put(newProduct);
          targetProductId = newProduct.id;
          createdCount++;

          batchTargets.push({
            productId: targetProductId,
            mrp: newProduct.mrp,
            purchasePrice: newProduct.purchaseRate || 0,
            salePrice: newProduct.saleRate || 0,
            qtyToAdd: totalQty,
            previousProductStock: 0
          });

          // Movement log
          const movement: StockMovement = {
            id: `sm_pur_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            productId: targetProductId,
            productName: newProduct.name,
            type: 'purchase',
            quantityChange: totalQty,
            previousStock: 0,
            newStock: totalQty,
            reason: `Purchase Inward: Bill #${supplier.invoiceNumber} from ${supplier.name}${item.freeQty ? ` (${item.qty} + ${item.freeQty} Free)` : ''}`,
            createdAt: now
          };
          await db.stockMovements.put(movement);
        } else {
          // Increment stock on existing product
          const existing = await db.products.get(targetProductId);
          if (existing) {
            const previousStock = existing.stockQty;
            const newStock = previousStock + totalQty;

            const updatedProduct: Product = {
              ...existing,
              stockQty: newStock,
              purchaseRate: item.purchaseRate,
              mrp: item.mrp > 0 ? item.mrp : existing.mrp,
              saleRate: item.saleRate && item.saleRate > 0 ? item.saleRate : existing.saleRate,
              updatedAt: now,
              synced: false
            };

            await db.products.put(updatedProduct);
            updatedCount++;

            batchTargets.push({
              productId: targetProductId,
              mrp: updatedProduct.mrp,
              purchasePrice: item.purchaseRate > 0 ? item.purchaseRate : (existing.purchaseRate || 0),
              salePrice: updatedProduct.saleRate || 0,
              qtyToAdd: totalQty,
              previousProductStock: previousStock
            });

            // Movement log
            const movement: StockMovement = {
              id: `sm_pur_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              productId: targetProductId,
              productName: existing.name,
              type: 'purchase',
              quantityChange: totalQty,
              previousStock,
              newStock,
              reason: `Purchase Inward: Bill #${supplier.invoiceNumber} from ${supplier.name}${item.freeQty ? ` (${item.qty} + ${item.freeQty} Free)` : ''}`,
              createdAt: now
            };
            await db.stockMovements.put(movement);
          }
        }

        processedItems.push({
          ...item,
          productId: targetProductId,
          purchaseInvoiceId: invoiceId,
          totalAmount: Math.round((lineSubtotal + lineGst) * 100) / 100
        });
      }

      const grandTotal = Math.round((subtotal + totalGst) * 100) / 100;

      // Save Purchase Invoice
      const purchaseInvoice: PurchaseInvoice = {
        id: invoiceId,
        supplierName: supplier.name,
        supplierGstin: supplier.gstin,
        invoiceNumber: supplier.invoiceNumber,
        invoiceDate: supplier.invoiceDate,
        totalItems: processedItems.length,
        subtotal: Math.round(subtotal * 100) / 100,
        totalGst: Math.round(totalGst * 100) / 100,
        grandTotal,
        billImageUrl,
        status: 'completed',
        items: processedItems,
        createdAt: now,
        synced: false
      };
      await db.purchaseInvoices.put(purchaseInvoice);

      // Upsert Supplier
      const existingSuppliers = await db.suppliers.where('name').equals(supplier.name).toArray().catch(() => []);
      if (existingSuppliers.length > 0) {
        const s = existingSuppliers[0];
        await db.suppliers.update(s.id, {
          mobile: supplier.mobile || s.mobile,
          gstin: supplier.gstin || s.gstin,
          address: supplier.address || s.address,
          balancePayable: (s.balancePayable || 0) + grandTotal
        });
      } else {
        const newSupplier: Supplier = {
          id: `sup_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          name: supplier.name,
          mobile: supplier.mobile,
          gstin: supplier.gstin,
          address: supplier.address,
          balancePayable: grandTotal,
          createdAt: now
        };
        await db.suppliers.put(newSupplier);
      }
    });

    // Refresh products catalog in memory immediately (0ms delay)
    for (const bt of batchTargets) {
      await useBatchStore.getState().addOrIncrementBatchForPurchase(bt);
    }
    await useProductStore.getState().loadProducts(true);
    await get().loadPurchases();
    await get().loadSuppliers();

    // Direct Cloud Write Pipeline: Await Supabase storage (online-first, minimal payload)
    if (client) {
      // Never store raw Base64 image data in Postgres; only store short URLs if present
      const safeCloudImageUrl =
        billImageUrl && !billImageUrl.startsWith('data:') ? billImageUrl : null;

      const savedSupplier = await db.suppliers.where('name').equals(supplier.name).first();

      const { error: supErr } = await client.from('suppliers').upsert({
        id: savedSupplier?.id || `sup_${Date.now()}`,
        name: supplier.name,
        mobile: supplier.mobile || null,
        gstin: supplier.gstin || null,
        address: supplier.address || null,
        balance_payable: savedSupplier?.balancePayable ?? 0,
        updated_at: now
      }, { onConflict: 'name' });
      if (supErr) throw new Error(`Supabase supplier sync failed: ${supErr.message}`);

      const { error: invErr } = await client.from('purchase_invoices').upsert({
        id: invoiceId,
        supplier_name: supplier.name,
        supplier_gstin: supplier.gstin || null,
        invoice_number: supplier.invoiceNumber,
        invoice_date: supplier.invoiceDate,
        total_items: items.length,
        subtotal: Math.round(subtotal * 100) / 100,
        total_gst: Math.round(totalGst * 100) / 100,
        grand_total: Math.round((subtotal + totalGst) * 100) / 100,
        bill_image_url: safeCloudImageUrl,
        status: 'completed',
        created_at: now,
        updated_at: now
      }, { onConflict: 'id' });
      if (invErr) throw new Error(`Supabase purchase invoice sync failed: ${invErr.message}`);

      if (processedItems.length > 0) {
        const { error: itemsErr } = await client.from('purchase_invoice_items').upsert(
          processedItems.map((it) => ({
            id: it.id,
            purchase_invoice_id: invoiceId,
            product_id: it.productId || null,
            raw_name: it.rawName,
            matched_product_name: it.matchedProductName || null,
            qty: Number(it.qty || 0),
            free_qty: Number(it.freeQty || 0),
            unit: it.unit || 'Pcs',
            purchase_rate: Number(it.purchaseRate || 0),
            mrp: Number(it.mrp || 0),
            sale_rate: Number(it.saleRate || 0),
            gst_rate: Number(it.gstRate || 0),
            hsn_code: it.hsnCode || null,
            total_amount: Number(it.totalAmount || 0),
          })),
          { onConflict: 'id' }
        );
        if (itemsErr) console.warn('Supabase purchase items sync warning:', itemsErr.message);
      }

      const productsToUpsert = [];
      for (const item of processedItems) {
        if (item.productId) {
          const prod = await db.products.get(item.productId);
          if (prod) {
            productsToUpsert.push({
              id: prod.id,
              sku: prod.sku,
              name: prod.name,
              barcode: prod.barcode || null,
              category: prod.category,
              mrp: prod.mrp,
              purchase_rate: prod.purchaseRate,
              sale_rate: prod.saleRate,
              stock_qty: prod.stockQty,
              stock_quantity: prod.stockQty,
              updated_at: now
            });
          }
        }
      }
      if (productsToUpsert.length > 0) {
        const { error: prodErr } = await client
          .from('products')
          .upsert(productsToUpsert, { onConflict: 'id' });
        if (prodErr) throw new Error(`Supabase product stock sync failed: ${prodErr.message}`);
      }

      // Push purchase stock movements to Supabase for multi-device audit log
      const movementsToPush = [];
      for (const item of processedItems) {
        const totalQty = Number(item.qty || 0) + Number(item.freeQty || 0);
        if (item.productId) {
          movementsToPush.push({
            product_id: item.productId,
            product_name: item.matchedProductName || item.rawName,
            type: 'purchase',
            quantity_change: totalQty,
            previous_stock: 0,
            new_stock: totalQty,
            reason: `Purchase Inward: Bill #${supplier.invoiceNumber} from ${supplier.name}${item.freeQty ? ` (${item.qty} + ${item.freeQty} Free)` : ''}`,
            reference_id: invoiceId,
            created_at: now
          });
        }
      }
      if (movementsToPush.length > 0) {
        const { error: movErr } = await client.from('stock_movements').insert(movementsToPush);
        if (movErr) throw new Error(`Supabase stock movement sync failed: ${movErr.message}`);
      }

      await db.purchaseInvoices.update(invoiceId, { synced: true }).catch(() => {});
    }

    return {
      success: true,
      invoiceId,
      updatedCount,
      createdCount,
      totalStockAdded
    };
  },

  appendItemsToPurchaseInvoice: async (invoiceId, newItems) => {
    if (!newItems || newItems.length === 0) {
      throw new Error('Add at least one item to update the invoice.');
    }
    const existingInv = await db.purchaseInvoices.get(invoiceId);
    if (!existingInv) {
      throw new Error('Purchase invoice not found.');
    }

    const now = new Date().toISOString();
    let addedSubtotal = 0;
    let addedGst = 0;
    const processedNewItems: PurchaseInvoiceItem[] = [];
    const batchTargets: {
      productId: string;
      mrp: number;
      purchasePrice: number;
      salePrice: number;
      qtyToAdd: number;
      previousProductStock: number;
    }[] = [];
    const movementsToInsert: StockMovement[] = [];

    await db.transaction('rw', [db.products, db.stockMovements, db.purchaseInvoices], async () => {
      for (const item of newItems) {
        const totalQty = Number(item.qty || 0) + Number(item.freeQty || 0);
        const lineSubtotal = Number(item.qty || 0) * Number(item.purchaseRate || 0);
        const lineGst = lineSubtotal * (Number(item.gstRate || 0) / 100);
        addedSubtotal += lineSubtotal;
        addedGst += lineGst;

        const targetProductId = item.productId;
        if (targetProductId) {
          const existingProd = await db.products.get(targetProductId);
          if (existingProd) {
            const prevStock = existingProd.stockQty;
            const newStock = prevStock + totalQty;
            await db.products.put({
              ...existingProd,
              stockQty: newStock,
              purchaseRate: item.purchaseRate > 0 ? item.purchaseRate : existingProd.purchaseRate,
              mrp: item.mrp > 0 ? item.mrp : existingProd.mrp,
              saleRate: item.saleRate && item.saleRate > 0 ? item.saleRate : existingProd.saleRate,
              updatedAt: now,
              synced: false,
            });
            batchTargets.push({
              productId: targetProductId,
              mrp: item.mrp > 0 ? item.mrp : existingProd.mrp,
              purchasePrice: item.purchaseRate > 0 ? item.purchaseRate : (existingProd.purchaseRate || 0),
              salePrice: item.saleRate && item.saleRate > 0 ? item.saleRate : existingProd.saleRate,
              qtyToAdd: totalQty,
              previousProductStock: prevStock,
            });
            movementsToInsert.push({
              id: `sm_pur_add_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              productId: targetProductId,
              productName: existingProd.name,
              type: 'purchase',
              quantityChange: totalQty,
              previousStock: prevStock,
              newStock,
              reason: `Purchase Edit (+Item): Bill #${existingInv.invoiceNumber} from ${existingInv.supplierName}`,
              createdAt: now,
            });
          }
        }

        processedNewItems.push({
          ...item,
          purchaseInvoiceId: invoiceId,
          totalAmount: Math.round((lineSubtotal + lineGst) * 100) / 100,
        });
      }

      if (movementsToInsert.length > 0) {
        await db.stockMovements.bulkPut(movementsToInsert);
      }

      const combinedItems = [...existingInv.items, ...processedNewItems];
      const nextSubtotal = Math.round((Number(existingInv.subtotal || 0) + addedSubtotal) * 100) / 100;
      const nextGst = Math.round((Number(existingInv.totalGst || 0) + addedGst) * 100) / 100;
      const nextGrandTotal = Math.round((nextSubtotal + nextGst) * 100) / 100;

      await db.purchaseInvoices.put({
        ...existingInv,
        items: combinedItems,
        totalItems: combinedItems.length,
        subtotal: nextSubtotal,
        totalGst: nextGst,
        grandTotal: nextGrandTotal,
        synced: false,
      });
    });

    for (const bt of batchTargets) {
      await useBatchStore.getState().addOrIncrementBatchForPurchase(bt);
    }
    await useProductStore.getState().loadProducts(true);
    await get().loadPurchases();

    const updatedInvoice = (await db.purchaseInvoices.get(invoiceId)) || existingInv;
    const client = getSupabaseClient();
    if (client) {
      try {
        await client
          .from('purchase_invoices')
          .update({
            total_items: updatedInvoice.totalItems,
            subtotal: updatedInvoice.subtotal,
            total_gst: updatedInvoice.totalGst,
            grand_total: updatedInvoice.grandTotal,
            updated_at: now,
          })
          .eq('id', invoiceId);

        const prodsToSync = [];
        for (const it of processedNewItems) {
          if (it.productId) {
            const p = await db.products.get(it.productId);
            if (p) {
              prodsToSync.push({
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
                updated_at: now,
              });
            }
          }
        }
        if (prodsToSync.length > 0) {
          await client.from('products').upsert(prodsToSync, { onConflict: 'id' });
        }
        if (movementsToInsert.length > 0) {
          await client.from('stock_movements').insert(
            movementsToInsert.map((m) => ({
              product_id: m.productId,
              product_name: m.productName,
              type: m.type,
              quantity_change: m.quantityChange,
              previous_stock: m.previousStock,
              new_stock: m.newStock,
              reason: m.reason,
              reference_id: invoiceId,
              created_at: now,
            }))
          );
        }
        await db.purchaseInvoices.update(invoiceId, { synced: true }).catch(() => {});
      } catch (err) {
        console.warn('[usePurchaseStore] appendItemsToPurchaseInvoice cloud sync note:', err);
      }
    }

    return updatedInvoice;
  },

  addPurchaseFromCloud: async (purchase: PurchaseInvoice) => {
    try {
      await db.purchaseInvoices.put(purchase).catch(() => {});
      set((state) => {
        const exists = state.purchaseInvoices.some((p) => p.id === purchase.id);
        const updated = exists
          ? state.purchaseInvoices.map((p) => (p.id === purchase.id ? purchase : p))
          : [purchase, ...state.purchaseInvoices];
        return { purchaseInvoices: updated };
      });
    } catch (err) {
      console.warn('[addPurchaseFromCloud] error:', err);
    }
  }
}));
