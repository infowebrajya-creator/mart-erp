import { create } from 'zustand';
import type { ProductBatch } from '../types';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import { useProductStore } from './useProductStore';

function mapRemoteBatchToLocal(row: any): ProductBatch {
  return {
    id: row.id,
    productId: row.product_id,
    batchNo: row.batch_no || 'DEFAULT',
    mrp: Number(row.mrp ?? 0),
    purchasePrice: Number(row.purchase_price ?? 0),
    salePrice: Number(row.sale_price ?? 0),
    wholesalePrice: row.wholesale_price != null ? Number(row.wholesale_price) : undefined,
    stockQty: Number(row.stock_qty ?? 0),
    expiryDate: row.expiry_date || undefined,
    isActive: row.is_active !== false,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
    synced: true
  };
}

function mapLocalBatchToRemote(b: ProductBatch) {
  return {
    id: b.id,
    product_id: b.productId,
    batch_no: b.batchNo || 'DEFAULT',
    mrp: Number(b.mrp ?? 0),
    purchase_price: Number(b.purchasePrice ?? 0),
    sale_price: Number(b.salePrice ?? 0),
    wholesale_price: b.wholesalePrice != null ? Number(b.wholesalePrice) : null,
    stock_qty: Number(b.stockQty ?? 0),
    expiry_date: b.expiryDate || null,
    is_active: b.isActive !== false,
    created_at: b.createdAt,
    updated_at: b.updatedAt
  };
}

async function reconcileProductStockFromBatches(productId: string) {
  const allForProduct = await db.productBatches.where('productId').equals(productId).toArray();
  const activeBatches = allForProduct.filter((b) => b.isActive !== false);
  if (activeBatches.length === 0) return;

  const totalStock = Number(activeBatches.reduce((sum, b) => sum + Math.max(0, Number(b.stockQty || 0)), 0).toFixed(3));
  const now = new Date().toISOString();

  await db.products.update(productId, {
    stockQty: totalStock,
    updatedAt: now,
    synced: false
  });
  useProductStore.getState().updateProductStockInMemory(productId, totalStock);

  const client = getSupabaseClient();
  if (client) {
    client
      .from('products')
      .update({ stock_qty: totalStock, stock_quantity: totalStock, updated_at: now })
      .eq('id', productId)
      .then(() => {});
  }
}

interface BatchState {
  batches: ProductBatch[];
  isLoading: boolean;

  loadBatches: (isSilent?: boolean) => Promise<void>;
  getBatchesForProduct: (productId: string, onlyInStock?: boolean) => ProductBatch[];
  upsertBatch: (input: {
    id?: string;
    productId: string;
    batchNo?: string;
    mrp: number;
    purchasePrice: number;
    salePrice: number;
    wholesalePrice?: number;
    stockQty: number;
    expiryDate?: string;
    isActive?: boolean;
  }) => Promise<ProductBatch>;
  addOrIncrementBatchForPurchase: (params: {
    productId: string;
    mrp: number;
    purchasePrice: number;
    salePrice: number;
    wholesalePrice?: number;
    qtyToAdd: number;
    batchNo?: string;
    expiryDate?: string;
    previousProductStock?: number;
  }) => Promise<ProductBatch>;
  adjustBatchStock: (batchId: string, quantityChange: number) => Promise<void>;
  deleteBatch: (batchId: string) => Promise<void>;
}

export const useBatchStore = create<BatchState>((set, get) => ({
  batches: [],
  isLoading: false,

  loadBatches: async (isSilent = false) => {
    if (!isSilent) set({ isLoading: true });
    try {
      const localBatches = await db.productBatches.toArray();
      set({ batches: localBatches, isLoading: false });

      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client
          .from('product_batches')
          .select('*')
          .order('created_at', { ascending: true });

        if (!error && data) {
          const remoteBatches = data.map(mapRemoteBatchToLocal);
          if (remoteBatches.length > 0) {
            await db.productBatches.bulkPut(remoteBatches);
          }
          const merged = await db.productBatches.toArray();
          set({ batches: merged });
        }
      }
    } catch (err) {
      console.warn('Batch load warning:', err);
      set({ isLoading: false });
    }
  },

  getBatchesForProduct: (productId, onlyInStock = false) => {
    const all = get().batches.filter((b) => b.productId === productId && b.isActive !== false);
    const filtered = onlyInStock ? all.filter((b) => Number(b.stockQty) > 0) : all;
    return filtered.sort((a, b) => a.mrp - b.mrp || a.createdAt.localeCompare(b.createdAt));
  },

  upsertBatch: async (input) => {
    const now = new Date().toISOString();
    const existingBatches = await db.productBatches.where('productId').equals(input.productId).toArray();

    // If this is the first batch being created for a product that already has stock,
    // preserve the existing stock under a legacy batch if the new batch has a different MRP.
    if (!input.id && existingBatches.length === 0) {
      const parent = await db.products.get(input.productId);
      if (parent && parent.stockQty > 0 && Math.abs((parent.mrp || 0) - input.mrp) >= 0.01) {
        const seedBatch: ProductBatch = {
          id: 'batch_' + Date.now() + '_seed',
          productId: parent.id,
          batchNo: `MRP-${parent.mrp || 0}`,
          mrp: Number(parent.mrp || 0),
          purchasePrice: Number(parent.purchaseRate || 0),
          salePrice: Number(parent.saleRate || 0),
          stockQty: Number(parent.stockQty),
          isActive: true,
          createdAt: now,
          updatedAt: now,
          synced: false
        };
        await db.productBatches.put(seedBatch);
        const client = getSupabaseClient();
        if (client) {
          client.from('product_batches').upsert(mapLocalBatchToRemote(seedBatch), { onConflict: 'id' }).then(() => {});
        }
      }
    }

    const existing = input.id ? await db.productBatches.get(input.id) : undefined;
    const batch: ProductBatch = {
      id: input.id || 'batch_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      productId: input.productId,
      batchNo: (input.batchNo || existing?.batchNo || `MRP-${input.mrp}`).trim(),
      mrp: Number(input.mrp || 0),
      purchasePrice: Number(input.purchasePrice || 0),
      salePrice: Number(input.salePrice || 0),
      wholesalePrice: input.wholesalePrice != null ? Number(input.wholesalePrice) : existing?.wholesalePrice,
      stockQty: Math.max(0, Number(input.stockQty || 0)),
      expiryDate: input.expiryDate ?? existing?.expiryDate,
      isActive: input.isActive !== false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      synced: false
    };

    await db.productBatches.put(batch);
    const allBatches = await db.productBatches.toArray();
    set({ batches: allBatches });
    await reconcileProductStockFromBatches(batch.productId);

    const client = getSupabaseClient();
    if (client) {
      client
        .from('product_batches')
        .upsert(mapLocalBatchToRemote(batch), { onConflict: 'id' })
        .then(({ error }) => {
          if (!error) db.productBatches.update(batch.id, { synced: true });
        });
    }

    return batch;
  },

  addOrIncrementBatchForPurchase: async (params) => {
    const now = new Date().toISOString();
    const existingBatches = await db.productBatches.where('productId').equals(params.productId).toArray();
    const activeBatches = existingBatches.filter((b) => b.isActive !== false);

    // If product had pre-existing stock before batches were ever used, seed it first
    if (activeBatches.length === 0 && (params.previousProductStock ?? 0) > 0) {
      const parent = await db.products.get(params.productId);
      const prevStock = Number(params.previousProductStock ?? 0);
      if (parent && Math.abs((parent.mrp || 0) - params.mrp) >= 0.01) {
        const seedBatch: ProductBatch = {
          id: 'batch_' + Date.now() + '_seed',
          productId: parent.id,
          batchNo: `MRP-${parent.mrp || 0}`,
          mrp: Number(parent.mrp || 0),
          purchasePrice: Number(parent.purchaseRate || 0),
          salePrice: Number(parent.saleRate || 0),
          stockQty: prevStock,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          synced: false
        };
        await db.productBatches.put(seedBatch);
        activeBatches.push(seedBatch);
        const client = getSupabaseClient();
        if (client) {
          client.from('product_batches').upsert(mapLocalBatchToRemote(seedBatch), { onConflict: 'id' }).then(() => {});
        }
      }
    }

    const matchingBatch = activeBatches.find((b) => Math.abs(Number(b.mrp) - Number(params.mrp)) < 0.01);
    if (matchingBatch) {
      return await get().upsertBatch({
        id: matchingBatch.id,
        productId: params.productId,
        batchNo: params.batchNo || matchingBatch.batchNo,
        mrp: params.mrp,
        purchasePrice: params.purchasePrice > 0 ? params.purchasePrice : matchingBatch.purchasePrice,
        salePrice: params.salePrice > 0 ? params.salePrice : matchingBatch.salePrice,
        wholesalePrice: params.wholesalePrice ?? matchingBatch.wholesalePrice,
        stockQty: Number(matchingBatch.stockQty) + Number(params.qtyToAdd),
        expiryDate: params.expiryDate || matchingBatch.expiryDate,
        isActive: true
      });
    }

    // Also include previousProductStock if same MRP and no batches existed yet
    const baseQty = activeBatches.length === 0 ? Math.max(0, Number(params.previousProductStock || 0)) : 0;
    return await get().upsertBatch({
      productId: params.productId,
      batchNo: params.batchNo || `MRP-${params.mrp}`,
      mrp: params.mrp,
      purchasePrice: params.purchasePrice,
      salePrice: params.salePrice,
      wholesalePrice: params.wholesalePrice,
      stockQty: baseQty + Number(params.qtyToAdd),
      expiryDate: params.expiryDate,
      isActive: true
    });
  },

  adjustBatchStock: async (batchId, quantityChange) => {
    const batch = await db.productBatches.get(batchId);
    if (!batch) return;
    const now = new Date().toISOString();
    const newQty = Math.max(0, Number((Number(batch.stockQty) + Number(quantityChange)).toFixed(3)));
    const updated: ProductBatch = { ...batch, stockQty: newQty, updatedAt: now, synced: false };

    await db.productBatches.put(updated);
    set((state) => ({
      batches: state.batches.map((b) => (b.id === batchId ? updated : b))
    }));
    await reconcileProductStockFromBatches(batch.productId);

    const client = getSupabaseClient();
    if (client) {
      client
        .from('product_batches')
        .upsert(mapLocalBatchToRemote(updated), { onConflict: 'id' })
        .then(({ error }) => {
          if (!error) db.productBatches.update(batchId, { synced: true });
        });
    }
  },

  deleteBatch: async (batchId) => {
    const batch = await db.productBatches.get(batchId);
    if (!batch) return;
    await db.productBatches.delete(batchId);
    set((state) => ({
      batches: state.batches.filter((b) => b.id !== batchId)
    }));
    await reconcileProductStockFromBatches(batch.productId);

    const client = getSupabaseClient();
    if (client) {
      client.from('product_batches').delete().eq('id', batchId).then(() => {});
    }
  }
}));
