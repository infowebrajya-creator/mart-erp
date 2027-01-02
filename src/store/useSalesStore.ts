import { create } from 'zustand';
import type { Invoice, InvoiceItem, PaymentMode, StockMovement, AuditLog } from '../types';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import { calculateNextInvoiceNumber } from '../utils/formatters';
import { useCustomerStore, toSupabaseCustomerPayload, netCustomerBalances } from './useCustomerStore';
import { useProductStore } from './useProductStore';
import { useBatchStore } from './useBatchStore';
import { useAuthStore } from './useAuthStore';


interface SalesState {
  invoices: Invoice[];
  isLoading: boolean;
  error: string | null;
  searchQuery: string;
  paymentFilter: PaymentMode | 'all';
  dateRange: 'today' | 'yesterday' | 'week' | 'month' | 'all';

  setSearchQuery: (query: string) => void;
  setPaymentFilter: (filter: PaymentMode | 'all') => void;
  setDateRange: (range: 'today' | 'yesterday' | 'week' | 'month' | 'all') => void;

  loadInvoices: (isSilent?: boolean, forceFull?: boolean) => Promise<void>;
  addInvoiceFromCloud: (invoice: Invoice) => Promise<void>;
  removeInvoiceFromCloud: (id: string) => Promise<void>;
  createCompletedInvoice: (
    invoiceData: Omit<Invoice, 'id' | 'invoiceNumber' | 'date' | 'time' | 'status' | 'createdAt'>,
    invoicePrefix?: string
  ) => Promise<Invoice>;
  createCreditNote: (params: {
    originalInvoice: Invoice;
    returnedItems: { item: any; returnQty: number }[];
    returnReason: string;
  }) => Promise<Invoice>;
  recordReturnInvoice: (params: {
    items: InvoiceItem[];
    customerName: string;
    customerMobile: string;
    customerId?: string;
    customerGstin?: string;
    customerAddress?: string;
    refundMode: 'cash' | 'wallet';
    subtotal: number;
    taxAmount: number;
    discountAmount: number;
    roundOff: number;
    netPayable: number;
    notes?: string;
  }) => Promise<Invoice>;
  cancelInvoice: (invoiceId: string, restoreStock?: boolean, reason?: string) => Promise<void>;
  permanentlyDeleteInvoices: (invoiceIds: string[]) => Promise<number>;
  fetchDeletedInvoicesFromCloud: () => Promise<Invoice[]>;
  syncInvoicesWithSupabase: (forceAll?: boolean) => Promise<{ success: boolean; message: string }>;
  clearAllSalesData: (alsoClearSupabase?: boolean) => Promise<void>;
}

let realtimeSubscribed = false;

function mapLocalInvoiceToRemote(inv: Invoice) {
  const cleanNotes = (inv.notes || '').replace(/\[\[meta:[^\]]+\]\]/g, '').trim();
  const metaParts = [`pm=${inv.paymentMode}`, `type=${inv.invoiceType}`, `status=${inv.status}`];
  if (inv.paymentMode === 'split') {
    metaParts.push(`cashAmt=${Number(inv.cashAmount || 0).toFixed(2)}`);
    metaParts.push(`upiAmt=${Number(inv.upiAmount || 0).toFixed(2)}`);
  }
  if ((inv.walletUsed || 0) > 0) {
    metaParts.push(`walletUsed=${Number(inv.walletUsed || 0).toFixed(2)}`);
  }
  if (inv.originalInvoiceNumber) metaParts.push(`origNum=${inv.originalInvoiceNumber}`);
  if (inv.originalInvoiceDate) metaParts.push(`origDate=${inv.originalInvoiceDate}`);
  if (inv.returnReason) metaParts.push(`retReason=${encodeURIComponent(inv.returnReason)}`);
  if (inv.createdBy) metaParts.push(`by=${encodeURIComponent(inv.createdBy)}`);
  if (inv.createdByRole) metaParts.push(`byRole=${inv.createdByRole}`);
  const taggedNotes = `[[meta:${metaParts.join('|')}]] ${cleanNotes}`.trim();

  const invoiceRow = {
    id: inv.id,
    invoice_number: inv.invoiceNumber,
    invoice_date: inv.date,
    invoice_time: inv.time,
    customer_name: inv.customerName || 'Cash Customer',
    customer_mobile: inv.customerMobile || null,
    customer_gstin: inv.customerGstin || null,
    customer_address: inv.customerAddress || null,
    subtotal: inv.subtotal,
    total_discount: inv.totalDiscount,
    total_gst: inv.totalGst,
    cgst_total: inv.cgstTotal,
    sgst_total: inv.sgstTotal,
    igst_total: inv.igstTotal,
    freight_amount: inv.freightAmount,
    round_off: inv.roundOff,
    net_payable: inv.netPayable,
    paid_amount: inv.paidAmount,
    balance_amount: inv.balanceAmount,
    is_interstate: inv.isInterstate || false,
    idempotency_key: inv.idempotencyKey || null,
    transaction_ref: inv.transactionRef || inv.upiReference || null,
    created_by: inv.createdBy || null,
    created_by_role: inv.createdByRole || null,
    applied_promotions: inv.appliedPromotions || [],
    notes: taggedNotes,
    created_at: inv.createdAt
  };

  const itemRows = (inv.items || []).map((it, idx) => ({
    id: `item_${inv.id}_${idx}_${it.productId}`,
    invoice_id: inv.id,
    product_id: it.productId,
    product_name: it.productName,
    sku: it.sku || '',
    barcode: it.barcode || null,
    pack_info: it.pack || null,
    remark: it.remark || null,
    unit: it.unit || 'Pcs',
    qty: it.qty,
    free_qty: it.freeQty || 0,
    unit_rate: it.unitRate,
    mrp: it.mrp || 0,
    scheme_discount_pct: it.schemeDiscountPct || 0,
    addl_discount_pct: it.addlDiscountPct || 0,
    discount_pct: it.discountPct || 0,
    discount_amount: it.discountAmount || 0,
    hsn_code: it.hsnCode || null,
    gst_rate: it.gstRate ?? 12,
    gst_amount: ((it.cgstAmount || 0) + (it.sgstAmount || 0) + (it.igstAmount || 0)) || 0,
    total_amount: it.totalAmount,
    created_at: inv.createdAt
  }));

  return { invoiceRow, itemRows };
}

export async function resolveNextCloudInvoiceNumber(
  client: any,
  localNumbers: string[],
  prefix: string = 'INV-'
): Promise<string> {
  let cloudNumbers: string[] = [];
  if (client) {
    try {
      const fetchPromise = client
        .from('invoices')
        .select('invoice_number')
        .order('created_at', { ascending: false })
        .limit(50);
      const timeoutPromise = new Promise<{ data: null }>((resolve) =>
        setTimeout(() => resolve({ data: null }), 1500)
      );
      const res: any = await Promise.race([fetchPromise, timeoutPromise]);
      if (res?.data && Array.isArray(res.data)) {
        cloudNumbers = res.data.map((r: any) => String(r.invoice_number || '')).filter(Boolean);
      }
    } catch {
      // ignore timeout/offline
    }
  }
  const combined = Array.from(new Set([...localNumbers, ...cloudNumbers]));
  return calculateNextInvoiceNumber(combined, prefix);
}

async function fetchAllRemoteInvoices(
  client: any,
  gtCreatedAt?: string,
  includeFullArchive: boolean = false
): Promise<any[]> {
  const PAGE_SIZE = 1000;
  const allRows: any[] = [];
  let offset = 0;
  const effectiveSince =
    gtCreatedAt ||
    (includeFullArchive ? undefined : new Date(Date.now() - 90 * 86400000).toISOString());

  while (true) {
    let query = client
      .from('invoices')
      .select('*, invoice_items(*)')
      .order('created_at', { ascending: gtCreatedAt ? true : false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (effectiveSince) {
      query = query.gt('created_at', effectiveSince);
    }

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return allRows;
}

export function mapRemoteInvoiceToLocal(remoteInv: any): Invoice {
  let paymentMode: PaymentMode = 'cash';
  let invoiceType: any = 'gst';
  let status: any = 'completed';
  let originalInvoiceNumber: string | undefined;
  let originalInvoiceDate: string | undefined;
  let returnReason: string | undefined;
  let cashAmount: number | undefined;
  let upiAmount: number | undefined;
  let walletUsed: number | undefined;
  let createdBy: string | undefined = remoteInv.created_by || undefined;
  let createdByRole: any = remoteInv.created_by_role || undefined;
  let deletedAt: string | undefined;
  let cleanNotes = remoteInv.notes || '';

  if (cleanNotes.includes('[[meta:')) {
    const metaMatch = cleanNotes.match(/\[\[meta:([^\]]+)\]\]/);
    if (metaMatch) {
      const parts = metaMatch[1].split('|');
      for (const part of parts) {
        const [k, v] = part.split('=');
        if (k === 'pm' && v) paymentMode = v as PaymentMode;
        if (k === 'type' && v) invoiceType = v;
        if (k === 'status' && v) status = v;
        if (k === 'deletedAt' && v) deletedAt = decodeURIComponent(v);
        if (k === 'origNum' && v) originalInvoiceNumber = v;
        if (k === 'origDate' && v) originalInvoiceDate = v;
        if (k === 'retReason' && v) returnReason = decodeURIComponent(v);
        if (k === 'cashAmt' && v) cashAmount = Number(v) || 0;
        if (k === 'upiAmt' && v) upiAmount = Number(v) || 0;
        if (k === 'walletUsed' && v) walletUsed = Number(v) || 0;
        if (k === 'by' && v && !createdBy) createdBy = decodeURIComponent(v);
        if (k === 'byRole' && v && !createdByRole) createdByRole = v;
      }
      cleanNotes = cleanNotes.replace(/\[\[meta:[^\]]+\]\]/, '').trim();
    }
  } else if (cleanNotes.includes('[[pm:')) {
    const match = cleanNotes.match(/\[\[pm:([a-z]+)\]\]/);
    if (match) paymentMode = match[1] as PaymentMode;
    cleanNotes = cleanNotes.replace(/\[\[pm:[a-z]+\]\]/, '').trim();
  } else if (remoteInv.transaction_ref?.startsWith('UPI') || remoteInv.transaction_ref?.length > 0) {
    paymentMode = 'upi';
  }

  const items = (remoteInv.invoice_items || []).map((it: any) => ({
    id: it.id || `item_${remoteInv.id}_${it.product_id}`,
    productId: it.product_id,
    productName: it.product_name,
    sku: it.sku || '',
    barcode: it.barcode || '',
    hsnCode: it.hsn_code || '4820',
    pack: it.pack_info || '1*1',
    remark: it.remark || '',
    unit: (it.unit as any) || 'Pcs',
    qty: Number(it.qty || 1),
    freeQty: Number(it.free_qty || 0),
    mrp: Number(it.mrp || 0),
    unitRate: Number(it.unit_rate || 0),
    schemeDiscountPct: Number(it.scheme_discount_pct || 0),
    schemeDiscountAmount: 0,
    addlDiscountPct: Number(it.addl_discount_pct || 0),
    addlDiscountAmount: 0,
    discountPct: Number(it.discount_pct || 0),
    discountAmount: Number(it.discount_amount || 0),
    gstRate: Number(it.gst_rate ?? 12) as any,
    taxType: 'inclusive' as any,
    taxableAmount: Number(it.total_amount || 0),
    cgstAmount: Number(it.gst_amount ? it.gst_amount / 2 : 0),
    sgstAmount: Number(it.gst_amount ? it.gst_amount / 2 : 0),
    igstAmount: 0,
    totalAmount: Number(it.total_amount || 0),
    availableStock: 0
  }));

  const createdDate = remoteInv.created_at ? new Date(remoteInv.created_at) : null;
  const localDate = createdDate && !isNaN(createdDate.getTime())
    ? createdDate.toLocaleDateString('en-CA')
    : (remoteInv.invoice_date || new Date().toLocaleDateString('en-CA'));
  const localTime = createdDate && !isNaN(createdDate.getTime())
    ? createdDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
    : (remoteInv.invoice_time || '');

  return {
    id: remoteInv.id,
    invoiceNumber: remoteInv.invoice_number,
    invoiceType,
    date: localDate,
    time: localTime,
    customerName: remoteInv.customer_name || 'Cash Customer',
    customerMobile: remoteInv.customer_mobile || '',
    customerGstin: remoteInv.customer_gstin || undefined,
    customerAddress: remoteInv.customer_address || undefined,
    items,
    subtotal: Number(remoteInv.subtotal || 0),
    totalDiscount: Number(remoteInv.total_discount || 0),
    totalGst: Number(remoteInv.total_gst || 0),
    cgstTotal: Number(remoteInv.cgst_total || 0),
    sgstTotal: Number(remoteInv.sgst_total || 0),
    igstTotal: Number(remoteInv.igst_total || 0),
    freightAmount: Number(remoteInv.freight_amount || 0),
    roundOff: Number(remoteInv.round_off || 0),
    netPayable: Number(remoteInv.net_payable || 0),
    paymentMode,
    cashAmount,
    upiAmount,
    walletUsed,
    paidAmount: Number(remoteInv.paid_amount || 0),
    balanceAmount: Number(remoteInv.balance_amount || 0),
    status,
    isInterstate: Boolean(remoteInv.is_interstate),
    notes: cleanNotes || undefined,
    originalInvoiceNumber,
    originalInvoiceDate,
    returnReason,
    idempotencyKey: remoteInv.idempotency_key || undefined,
    transactionRef: remoteInv.transaction_ref || undefined,
    upiReference: remoteInv.transaction_ref || undefined,
    createdBy,
    createdByRole,
    appliedPromotions: Array.isArray(remoteInv.applied_promotions) ? remoteInv.applied_promotions : undefined,
    createdAt: remoteInv.created_at || new Date().toISOString(),
    deletedAt,
    synced: true
  };
}

async function ensureProductsExistInSupabase(client: any, items: any[]) {
  if (!client || !items || items.length === 0) return;
  try {
    const productIds = Array.from(new Set(items.map((it: any) => it.product_id || it.productId).filter(Boolean)));
    if (productIds.length === 0) return;

    const { data: existing, error } = await client
      .from('products')
      .select('id')
      .in('id', productIds);

    if (error) {
      console.warn('Check products existence error:', error);
      return;
    }

    const existingSet = new Set((existing || []).map((p: any) => p.id));
    const missing = items.filter((it: any) => !existingSet.has(it.product_id || it.productId));

    if (missing.length > 0) {
      const toUpsert = missing.map((it: any) => ({
        id: it.product_id || it.productId,
        sku: it.sku || `SKU-${(it.product_id || it.productId).slice(-6)}`,
        name: it.product_name || it.productName || 'Stationery Item',
        unit: it.unit || 'Pcs',
        mrp: Number(it.mrp || it.unit_rate || it.unitRate || 0),
        sale_rate: Number(it.unit_rate || it.unitRate || 0),
        hsn_code: it.hsn_code || it.hsnCode || '4820',
        gst_rate: Number(it.gst_rate ?? it.gstRate ?? 12),
        category: 'General Supplies',
        is_active: true
      }));

      const { error: upsertErr } = await client.from('products').upsert(toUpsert, { onConflict: 'id' });
      if (upsertErr) {
        console.warn('Upsert missing products error:', upsertErr);
      }
    }
  } catch (e) {
    console.warn('ensureProductsExistInSupabase exception:', e);
  }
}

export const useSalesStore = create<SalesState>((set, get) => ({
  invoices: [],
  isLoading: false,
  error: null,
  searchQuery: '',
  paymentFilter: 'all',
  dateRange: 'all',

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setPaymentFilter: (paymentFilter) => set({ paymentFilter }),
  setDateRange: (dateRange) => set({ dateRange }),

  addInvoiceFromCloud: async (invoice: Invoice) => {
    try {
      if (invoice.status === 'deleted') {
        await get().removeInvoiceFromCloud(invoice.id);
        return;
      }
      await db.invoices.put(invoice).catch(() => {});
      set((state) => {
        const exists = state.invoices.some((i) => i.id === invoice.id);
        const updated = exists
          ? state.invoices.map((i) => (i.id === invoice.id ? invoice : i))
          : [invoice, ...state.invoices];
        return { invoices: updated };
      });
    } catch (err) {
      console.warn('[addInvoiceFromCloud] error:', err);
    }
  },

  removeInvoiceFromCloud: async (id: string) => {
    try {
      await db.invoices.delete(id).catch(() => {});
      set((state) => ({
        invoices: state.invoices.filter((i) => i.id !== id)
      }));
    } catch (err) {
      console.warn('[removeInvoiceFromCloud] error:', err);
    }
  },

  loadInvoices: async (isSilent = false, forceFull = false) => {
    const client = getSupabaseClient();

    // 0ms local hydration from Dexie on cold start (exclude deleted bills)
    const rawLocal = await db.invoices.orderBy('createdAt').reverse().toArray().catch(() => []);
    const initialLocal = rawLocal.filter((inv) => inv.status !== 'deleted');
    if (rawLocal.length !== initialLocal.length) {
      const deletedLocalIds = rawLocal.filter((inv) => inv.status === 'deleted').map((inv) => inv.id);
      await db.invoices.bulkDelete(deletedLocalIds).catch(() => {});
    }
    if (get().invoices.length === 0 && initialLocal.length > 0) {
      set({ invoices: initialLocal, isLoading: false, error: null });
    }

    // 1. Live Online Mode: Incremental Delta Sync when cached + cursor exist, else recent 100
    if (client) {
      if (!isSilent && get().invoices.length === 0) {
        set({ isLoading: true, error: null });
      }
      try {
        const lastSyncRec = !forceFull
          ? await db.keyValueSettings.get('deltaSync_invoices').catch(() => null)
          : null;
        const lastSyncCursor = typeof lastSyncRec?.value === 'string' ? lastSyncRec.value : null;

        if (!forceFull && initialLocal.length > 0 && lastSyncCursor) {
          // 5-minute overlap lookback catches offline/colliding mobile bills that arrived late
          const overlapIso = new Date(
            Math.max(0, new Date(lastSyncCursor).getTime() - 5 * 60 * 1000)
          ).toISOString();
          const deltaInvoices = await fetchAllRemoteInvoices(client, overlapIso).catch(() => null);

          if (deltaInvoices) {
            if (deltaInvoices.length > 0) {
              const mappedDelta = deltaInvoices.map(mapRemoteInvoiceToLocal);
              const activeDelta = mappedDelta.filter((inv) => inv.status !== 'deleted');
              const deletedIds = mappedDelta.filter((inv) => inv.status === 'deleted').map((inv) => inv.id);

              if (activeDelta.length > 0) {
                await db.invoices.bulkPut(activeDelta).catch(() => {});
              }
              if (deletedIds.length > 0) {
                await db.invoices.bulkDelete(deletedIds).catch(() => {});
              }

              const deletedSet = new Set(deletedIds);
              const mergedMap = new Map(
                initialLocal.filter((inv) => !deletedSet.has(inv.id)).map((inv) => [inv.id, inv])
              );
              for (const inv of activeDelta) {
                mergedMap.set(inv.id, inv);
              }
              const mergedList = Array.from(mergedMap.values())
                .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

              set({ invoices: mergedList, isLoading: false, error: null });

              const latestCursor = deltaInvoices[deltaInvoices.length - 1]?.created_at;
              if (latestCursor) {
                await db.keyValueSettings
                  .put({ key: 'deltaSync_invoices', value: latestCursor })
                  .catch(() => {});
              }
            }
            set({ isLoading: false, error: null });
            return;
          }
        }

        let remoteInvoices: any[] | null = null;
        let fetchErr: any = null;
        try {
          remoteInvoices = await fetchAllRemoteInvoices(client);
        } catch (err) {
          fetchErr = err;
        }

        if (!fetchErr && remoteInvoices) {
          const mapped = remoteInvoices
            .map(mapRemoteInvoiceToLocal)
            .filter((inv) => inv.status !== 'deleted');
          // Preserve any local unsynced bills so offline/colliding bills are never wiped
          const remoteIds = new Set(mapped.map((m) => m.id));
          const unsyncedLocal = initialLocal.filter((inv) => inv.synced === false && !remoteIds.has(inv.id));
          const combined = [...unsyncedLocal, ...mapped].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );

          await db.invoices.clear().catch(() => {});
          if (combined.length > 0) {
            await db.invoices.bulkPut(combined).catch(() => {});
          }
          if (remoteInvoices.length > 0) {
            const latestCreatedAt = remoteInvoices[0]?.created_at;
            if (latestCreatedAt) {
              await db.keyValueSettings
                .put({ key: 'deltaSync_invoices', value: latestCreatedAt })
                .catch(() => {});
            }
          }
          set({ invoices: combined, isLoading: false, error: null });
          return;
        }
      } catch (err) {
        console.warn('[useSalesStore] Supabase fetch error:', err);
      }
      set({ isLoading: false });
      return;
    }

    // 2. Test / Offline Fallback (when Supabase client is disabled in unit tests)
    set({ invoices: initialLocal, isLoading: false, error: null });
  },

  createCompletedInvoice: async (invoiceData, invoicePrefix = 'INV-') => {
    // 1. VALIDATION CHECKS
    if (!invoiceData.items || invoiceData.items.length === 0) {
      throw new Error('CANNOT_COMPLETE_SALE: Invoice must contain at least one item.');
    }

    for (const item of invoiceData.items) {
      if (item.qty <= 0) {
        throw new Error(`INVALID_QUANTITY: Item "${item.productName}" quantity must be greater than zero.`);
      }
      if (item.schemeDiscountPct < 0 || item.schemeDiscountPct > 100 || item.addlDiscountPct < 0 || item.addlDiscountPct > 100) {
        throw new Error(`INVALID_DISCOUNT: Item "${item.productName}" discount percentage must be between 0% and 100%.`);
      }
    }

    const billingSettingsRec = await db.keyValueSettings.get('billingSettings').catch(() => null);
    const restrictZeroStockBilling = billingSettingsRec?.value?.restrictZeroStockBilling === true;

    // 2. STOCK AVAILABILITY CHECK (Pre-transaction Guard, only when Restrict Zero Stock Billing is ON)
    if (restrictZeroStockBilling) {
      for (const item of invoiceData.items) {
        const product = await db.products.get(item.productId);
        if (product) {
          const totalDeduct = item.qty + (item.freeQty || 0);
          if (product.stockQty < totalDeduct) {
            throw new Error(`INSUFFICIENT_STOCK: Item "${item.productName}" has only ${product.stockQty} in stock, but ${totalDeduct} requested.`);
          }
        }
      }
    }

    // 3. IDEMPOTENCY CHECK (Local DB)
    if (invoiceData.idempotencyKey) {
      const existing = await db.invoices.where('idempotencyKey').equals(invoiceData.idempotencyKey).first();
      if (existing) {
        console.info(`[Idempotency] Sale already processed for key "${invoiceData.idempotencyKey}". Replaying existing invoice.`);
        return existing;
      }
    }

    // 4. COLLISION-FREE INVOICE NUMBER GENERATION
    const localInvoices = await db.invoices.toArray().catch(() => []);
    const inMemoryInvoices = get().invoices || [];
    const allKnownNumbers = Array.from(new Set([
      ...localInvoices.map((i: any) => i.invoiceNumber),
      ...inMemoryInvoices.map((i: any) => i.invoiceNumber)
    ]));

    let invoiceNumber = await resolveNextCloudInvoiceNumber(
      getSupabaseClient(),
      allKnownNumbers,
      invoicePrefix
    );
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

    const authUser = useAuthStore.getState().user;
    const newInvoice: Invoice = {
      ...invoiceData,
      id: 'inv_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      invoiceNumber,
      date: dateStr,
      time: timeStr,
      status: 'completed',
      createdBy: invoiceData.createdBy || authUser?.name || authUser?.email || 'Admin',
      createdByRole: invoiceData.createdByRole || authUser?.role,
      createdAt: now.toISOString(),
      synced: false
    };

    let resultInvoice: Invoice = newInvoice;
    let touchedCustomerId: string | null = null;
    const custName = (invoiceData.customerName || '').trim();
    const cleanMobile = (invoiceData.customerMobile || '').trim();
    const isNamedCustomer = custName && custName.toLowerCase() !== 'cash customer';

    const localMovements: StockMovement[] = [];

    // 5. LOCAL ATOMIC DEXIE TRANSACTION FIRST (Toyota Instant Counter Guarantee: < 30ms)
    await db.transaction('rw', db.invoices, db.products, db.stockMovements, db.customers, async () => {
      // Re-verify idempotency inside transaction lock
      if (invoiceData.idempotencyKey) {
        const existingInTx = await db.invoices.where('idempotencyKey').equals(invoiceData.idempotencyKey).first();
        if (existingInTx) {
          resultInvoice = existingInTx;
          return;
        }
      }

      // Re-verify stock inside transaction lock only when Restrict Zero Stock Billing is ON
      if (restrictZeroStockBilling) {
        for (const item of newInvoice.items) {
          const product = await db.products.get(item.productId);
          if (product) {
            const totalDeduct = item.qty + (item.freeQty || 0);
            if (product.stockQty < totalDeduct) {
              throw new Error(`INSUFFICIENT_STOCK: Item "${item.productName}" has only ${product.stockQty} in stock, but ${totalDeduct} requested.`);
            }
          }
        }
      }

      await db.invoices.put(newInvoice);

      // Update Khata customer ledger strictly in pure Dexie (no network calls inside IDB transaction)
      if (cleanMobile || isNamedCustomer) {
        let existingCust = cleanMobile
          ? await db.customers.where('mobile').equals(cleanMobile).first()
          : null;
        if (!existingCust && custName) {
          existingCust = await db.customers.where('name').equalsIgnoreCase(custName).first();
        }

        if (existingCust) {
          touchedCustomerId = existingCust.id;
          let newCreditBalance = existingCust.creditBalance || 0;
          let newWalletBalance = existingCust.walletBalance || 0;
          if (invoiceData.paymentMode === 'credit' || (invoiceData.balanceAmount || 0) > 0) {
            const dueToAdd = invoiceData.balanceAmount > 0 ? invoiceData.balanceAmount : invoiceData.netPayable;
            newCreditBalance += dueToAdd;
          }
          if ((invoiceData.walletUsed || 0) > 0) {
            newWalletBalance = Math.max(0, newWalletBalance - Number(invoiceData.walletUsed || 0));
          }
          if ((invoiceData.walletAdded || 0) > 0) {
            newWalletBalance = Number((newWalletBalance + Number(invoiceData.walletAdded || 0)).toFixed(2));
          }
          const netted = netCustomerBalances(newCreditBalance, newWalletBalance);
          const updatedAtIso = now.toISOString();
          await db.customers.update(existingCust.id, {
            creditBalance: netted.creditBalance,
            walletBalance: netted.walletBalance,
            updatedAt: updatedAtIso,
          });
          useCustomerStore.getState().syncCustomerInMemory({
            ...existingCust,
            creditBalance: netted.creditBalance,
            walletBalance: netted.walletBalance,
            updatedAt: updatedAtIso,
          });
        } else {
          touchedCustomerId = 'cust_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
          const dueToAdd = invoiceData.paymentMode === 'credit'
            ? (invoiceData.balanceAmount > 0 ? invoiceData.balanceAmount : invoiceData.netPayable)
            : Math.max(0, Number(invoiceData.balanceAmount || 0));
          const netted = netCustomerBalances(dueToAdd, Number(invoiceData.walletAdded || 0));
          const createdAtIso = now.toISOString();
          const newCustRecord = {
            id: touchedCustomerId,
            name: custName || `Client (${cleanMobile})`,
            mobile: cleanMobile,
            gstin: invoiceData.customerGstin?.trim() || undefined,
            address: invoiceData.customerAddress?.trim() || undefined,
            creditBalance: netted.creditBalance,
            walletBalance: netted.walletBalance,
            isActive: true,
            createdAt: createdAtIso,
            updatedAt: createdAtIso
          };
          await db.customers.put(newCustRecord);
          useCustomerStore.getState().syncCustomerInMemory(newCustRecord);
        }
      }

      for (const item of newInvoice.items) {
        const product = await db.products.get(item.productId);
        if (product) {
          const prevStock = product.stockQty;
          const totalDeduct = item.qty + (item.freeQty || 0);
          const newStock = Math.max(0, prevStock - totalDeduct);

          await db.products.update(product.id, {
            stockQty: newStock,
            updatedAt: now.toISOString(),
            synced: false
          });

          // Instantly update product store in-memory so UI displays new stock without delay
          useProductStore.getState().updateProductStockInMemory(product.id, newStock);

          const movementId = 'sm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
          const movement: StockMovement = {
            id: movementId,
            productId: product.id,
            productName: product.name,
            type: 'sale',
            quantityChange: -totalDeduct,
            previousStock: prevStock,
            newStock,
            reason: `Invoice ${newInvoice.invoiceNumber}`,
            createdAt: now.toISOString(),
            referenceId: newInvoice.id,
            batchId: item.batchId,
            batchNo: item.batchNo
          };
          await db.stockMovements.put(movement);
          localMovements.push(movement);
        }
      }
    });

    // Deduct batch-level stock if items were billed from specific MRP batches
    for (const item of resultInvoice.items) {
      if (item.batchId) {
        const totalDeduct = item.qty + (item.freeQty || 0);
        await useBatchStore.getState().adjustBatchStock(item.batchId, -totalDeduct).catch(() => {});
      }
    }

    // 6. Update in-memory state immediately so UI updates with zero lag
    set((state) => ({
      invoices: [resultInvoice, ...state.invoices.filter((i) => i.id !== resultInvoice.id)]
    }));

    // Refresh customer store in-memory state without blocking
    if (cleanMobile || isNamedCustomer) {
      useCustomerStore.getState().loadCustomers().catch(() => {});
    }

    // 7. Non-blocking asynchronous cloud sync to Supabase
    const client = getSupabaseClient();
    if (client) {
      (async () => {
        try {
          const custToSync = touchedCustomerId
            ? await db.customers.get(touchedCustomerId).catch(() => null)
            : null;
          const customerPayload = custToSync ? toSupabaseCustomerPayload(custToSync) : null;

          await ensureProductsExistInSupabase(client, resultInvoice.items);
          const { invoiceRow, itemRows } = mapLocalInvoiceToRemote(resultInvoice);

          const stockUpdates: any[] = [];
          const movementsToInsert: any[] = [];
          for (const m of localMovements) {
            const p = await db.products.get(m.productId);
            if (p) {
              stockUpdates.push({
                id: p.id,
                stock_qty: p.stockQty,
                updated_at: now.toISOString()
              });
              movementsToInsert.push({
                id: m.id,
                product_id: m.productId,
                product_name: m.productName,
                type: m.type,
                quantity_change: m.quantityChange,
                previous_stock: m.previousStock,
                new_stock: m.newStock,
                reason: m.reason,
                reference_id: m.referenceId,
                created_at: m.createdAt
              });
            }
          }

          // Primary Path: Single-RPC Atomic Checkout (1 API Gateway call instead of 10-30)
          let { error: rpcErr } = await client.rpc('complete_sale_atomic', {
            p_invoice: invoiceRow,
            p_items: itemRows,
            p_stock_updates: stockUpdates,
            p_movements: movementsToInsert,
            p_customer: customerPayload
          });

          // Auto-heal if another counter claimed the same invoice_number at the same instant
          if (rpcErr && (rpcErr.code === '23505' || /invoice_number|duplicate key/i.test(rpcErr.message || ''))) {
            const nextNum = await resolveNextCloudInvoiceNumber(client, [...allKnownNumbers, invoiceNumber], invoicePrefix);
            resultInvoice = { ...resultInvoice, invoiceNumber: nextNum };
            invoiceRow.invoice_number = nextNum;
            await db.invoices.update(resultInvoice.id, { invoiceNumber: nextNum }).catch(() => {});
            set((state) => ({
              invoices: state.invoices.map((i) => (i.id === resultInvoice.id ? { ...i, invoiceNumber: nextNum } : i))
            }));
            const retryRpc = await client.rpc('complete_sale_atomic', {
              p_invoice: invoiceRow,
              p_items: itemRows,
              p_stock_updates: stockUpdates,
              p_movements: movementsToInsert,
              p_customer: customerPayload
            });
            rpcErr = retryRpc.error;
          }

          if (!rpcErr) {
            await db.invoices.update(resultInvoice.id, { synced: true });
            return;
          }

          // Graceful Fallback if RPC is not yet deployed in Supabase
          if (customerPayload) {
            try {
              await client.from('customers').upsert([customerPayload], { onConflict: 'id' });
            } catch (custErr) {
              console.warn('[useSalesStore] Background customer sync warning:', custErr);
            }
          }

          let res = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
          if (res.error && (res.error.code === '23505' || /invoice_number|duplicate key/i.test(res.error.message || ''))) {
            const nextNum = await resolveNextCloudInvoiceNumber(client, [...allKnownNumbers, resultInvoice.invoiceNumber], invoicePrefix);
            resultInvoice = { ...resultInvoice, invoiceNumber: nextNum };
            invoiceRow.invoice_number = nextNum;
            await db.invoices.update(resultInvoice.id, { invoiceNumber: nextNum }).catch(() => {});
            set((state) => ({
              invoices: state.invoices.map((i) => (i.id === resultInvoice.id ? { ...i, invoiceNumber: nextNum } : i))
            }));
            res = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
          }
          if (res.error && (res.error.message?.includes('created_by') || res.error.message?.includes('applied_promotions') || res.error.code === 'PGRST204')) {
            const { created_by: _cb, created_by_role: _cbr, applied_promotions: _ap, ...fallbackInvoiceRow } = invoiceRow as any;
            res = await client.from('invoices').upsert(fallbackInvoiceRow, { onConflict: 'id' });
          }
          if (!res.error) {
            if (itemRows.length > 0) {
              let { error: itemErr } = await client.from('invoice_items').upsert(itemRows, { onConflict: 'id' });
              if (itemErr && (itemErr.message?.includes('remark') || itemErr.code === 'PGRST204')) {
                const fallbackRows = itemRows.map(({ remark, ...rest }: any) => rest);
                await client.from('invoice_items').upsert(fallbackRows, { onConflict: 'id' });
              }
            }
            await db.invoices.update(resultInvoice.id, { synced: true });

            for (const st of stockUpdates) {
              await client.from('products').update({
                stock_qty: st.stock_qty,
                stock_quantity: st.stock_qty,
                updated_at: st.updated_at
              }).eq('id', st.id);
            }
            if (movementsToInsert.length > 0) {
              await client.from('stock_movements').upsert(movementsToInsert, { onConflict: 'id' });
            }
          }
        } catch (syncErr) {
          console.warn('Background Supabase invoice sync warning:', syncErr);
        }
      })();
    }

    return resultInvoice;
  },

  createCreditNote: async ({ originalInvoice, returnedItems, returnReason }) => {
    if (!originalInvoice) {
      throw new Error('Original invoice is required to issue a credit note.');
    }
    const validReturns = returnedItems.filter(r => r.returnQty > 0);
    if (validReturns.length === 0) {
      throw new Error('At least one item must have return quantity greater than 0.');
    }
    for (const r of validReturns) {
      if (r.returnQty > r.item.qty) {
        throw new Error(`Return quantity for "${r.item.productName}" cannot exceed original billed quantity (${r.item.qty}).`);
      }
    }
    if (!returnReason.trim()) {
      throw new Error('Please specify a statutory reason for the sales return / credit note.');
    }

    // 1. Calculate credit items and tax reversals
    const creditItems: any[] = validReturns.map((r, idx) => {
      const ratio = r.returnQty / r.item.qty;
      const taxable = Math.round(r.item.taxableAmount * ratio * 100) / 100;
      const cgst = Math.round((r.item.cgstAmount || 0) * ratio * 100) / 100;
      const sgst = Math.round((r.item.sgstAmount || 0) * ratio * 100) / 100;
      const igst = Math.round((r.item.igstAmount || 0) * ratio * 100) / 100;
      const disc = Math.round((r.item.discountAmount || 0) * ratio * 100) / 100;
      const total = Math.round(r.item.totalAmount * ratio * 100) / 100;

      return {
        ...r.item,
        id: `cn_item_${Date.now()}_${idx}_${r.item.productId}`,
        qty: r.returnQty,
        freeQty: 0,
        taxableAmount: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        discountAmount: disc,
        totalAmount: total,
      };
    });

    const subtotal = creditItems.reduce((acc, it) => acc + it.taxableAmount, 0);
    const cgstTotal = creditItems.reduce((acc, it) => acc + (it.cgstAmount || 0), 0);
    const sgstTotal = creditItems.reduce((acc, it) => acc + (it.sgstAmount || 0), 0);
    const igstTotal = creditItems.reduce((acc, it) => acc + (it.igstAmount || 0), 0);
    const totalGst = cgstTotal + sgstTotal + igstTotal;
    const totalDiscount = creditItems.reduce((acc, it) => acc + (it.discountAmount || 0), 0);
    const rawNet = creditItems.reduce((acc, it) => acc + it.totalAmount, 0);
    const roundedNet = Math.round(rawNet);
    const roundOff = Math.round((roundedNet - rawNet) * 100) / 100;

    // 2. Generate sequential Credit Note number
    const localInvoices = await db.invoices.toArray().catch(() => []);
    const inMemoryInvoices = get().invoices || [];
    const allKnownNumbers = Array.from(new Set([
      ...localInvoices.map((i: any) => i.invoiceNumber),
      ...inMemoryInvoices.map((i: any) => i.invoiceNumber)
    ]));
    const cnNumber = calculateNextInvoiceNumber(allKnownNumbers, 'CN-');

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-CA');
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

    const creditNote: Invoice = {
      id: 'cn_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      invoiceNumber: cnNumber,
      invoiceType: 'credit_note',
      date: dateStr,
      time: timeStr,
      customerName: originalInvoice.customerName || 'Cash Customer',
      customerMobile: originalInvoice.customerMobile || '',
      customerGstin: originalInvoice.customerGstin,
      customerAddress: originalInvoice.customerAddress,
      placeOfSupply: originalInvoice.placeOfSupply || 'Madhya Pradesh (23)',
      placeOfSupplyCode: originalInvoice.placeOfSupplyCode || '23',
      reverseCharge: false,
      copyType: 'original',
      originalInvoiceId: originalInvoice.id,
      originalInvoiceNumber: originalInvoice.invoiceNumber,
      originalInvoiceDate: originalInvoice.date,
      returnReason: returnReason.trim(),
      items: creditItems,
      subtotal,
      totalDiscount,
      totalGst,
      cgstTotal,
      sgstTotal,
      igstTotal,
      freightAmount: 0,
      roundOff,
      netPayable: roundedNet,
      paymentMode: originalInvoice.paymentMode,
      paidAmount: roundedNet,
      balanceAmount: 0,
      status: 'completed',
      isInterstate: originalInvoice.isInterstate || false,
      notes: `Credit Note issued against Original Invoice #${originalInvoice.invoiceNumber} dt. ${originalInvoice.date}. Reason: ${returnReason.trim()}`,
      createdAt: now.toISOString(),
      synced: false
    };

    // 3. Atomic Dexie transaction
    await db.transaction('rw', db.invoices, db.products, db.stockMovements, db.customers, db.auditLogs, async () => {
      await db.invoices.put(creditNote);

      for (const ret of validReturns) {
        const product = await db.products.get(ret.item.productId);
        if (product) {
          const prevStock = product.stockQty;
          const newStock = prevStock + ret.returnQty;

          await db.products.update(product.id, {
            stockQty: newStock,
            updatedAt: now.toISOString(),
            synced: false
          });

          // Instantly update product store in-memory so UI displays restored stock
          useProductStore.getState().updateProductStockInMemory(product.id, newStock);

          const movement: StockMovement = {
            id: 'sm_cn_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
            productId: product.id,
            productName: product.name,
            type: 'return',
            quantityChange: ret.returnQty,
            previousStock: prevStock,
            newStock,
            reason: `Credit Note ${cnNumber} against Inv #${originalInvoice.invoiceNumber}`,
            createdAt: now.toISOString(),
            referenceId: creditNote.id
          };
          await db.stockMovements.put(movement);
        }
      }

      if (originalInvoice.paymentMode === 'credit' && originalInvoice.customerMobile) {
        const customer = await db.customers.where('mobile').equals(originalInvoice.customerMobile).first();
        if (customer && customer.creditBalance) {
          const netted = netCustomerBalances(Math.max(0, customer.creditBalance - roundedNet), customer.walletBalance || 0);
          const updatedAtIso = now.toISOString();
          await db.customers.update(customer.id, {
            creditBalance: netted.creditBalance,
            walletBalance: netted.walletBalance,
            updatedAt: updatedAtIso
          });
          useCustomerStore.getState().syncCustomerInMemory({
            ...customer,
            creditBalance: netted.creditBalance,
            walletBalance: netted.walletBalance,
            updatedAt: updatedAtIso
          });
        }
      }

      const auditEntry: AuditLog = {
        id: 'audit_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        action: 'CREDIT_NOTE_ISSUED',
        tableName: 'invoices',
        recordId: creditNote.id,
        details: {
          creditNoteNumber: cnNumber,
          originalInvoiceNumber: originalInvoice.invoiceNumber,
          originalInvoiceDate: originalInvoice.date,
          netPayable: roundedNet,
          reason: returnReason.trim(),
          itemCount: creditItems.length
        },
        createdAt: now.toISOString()
      };
      await db.auditLogs.put(auditEntry);
    });

    // 4. Update in-memory state
    set((state) => ({
      invoices: [creditNote, ...state.invoices]
    }));

    // 5. Background Supabase sync
    const client = getSupabaseClient();
    if (client) {
      (async () => {
        try {
          await ensureProductsExistInSupabase(client, creditNote.items);
          const { invoiceRow, itemRows } = mapLocalInvoiceToRemote(creditNote);
          let res = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
          if (res.error && (res.error.message?.includes('created_by') || res.error.message?.includes('applied_promotions') || res.error.code === 'PGRST204')) {
            const { created_by: _cb, created_by_role: _cbr, applied_promotions: _ap, ...fallbackInvoiceRow } = invoiceRow as any;
            res = await client.from('invoices').upsert(fallbackInvoiceRow, { onConflict: 'id' });
          }
          if (!res.error) {
            if (itemRows.length > 0) {
              await client.from('invoice_items').upsert(itemRows, { onConflict: 'id' });
            }
            await db.invoices.update(creditNote.id, { synced: true });

            // Push restored stock to Supabase products & movements
            for (const ret of validReturns) {
              const p = await db.products.get(ret.item.productId);
              if (p) {
                await client.from('products').update({
                  stock_qty: p.stockQty,
                  stock_quantity: p.stockQty,
                  updated_at: now.toISOString()
                }).eq('id', p.id);
              }
            }
          }
        } catch (syncErr) {
          console.warn('Background Supabase credit note sync warning:', syncErr);
        }
      })();
    }

    return creditNote;
  },

  recordReturnInvoice: async (params) => {
    const localInvoices = await db.invoices.toArray();
    const inMemoryInvoices = get().invoices || [];
    const allKnownNumbers = Array.from(new Set([
      ...localInvoices.map((i: any) => i.invoiceNumber),
      ...inMemoryInvoices.map((i: any) => i.invoiceNumber)
    ]));
    const client = getSupabaseClient();
    const cnNumber = await resolveNextCloudInvoiceNumber(client, allKnownNumbers, 'CN-');

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-CA');
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    const roundedNet = Number(params.netPayable.toFixed(2));
    const currentUser = useAuthStore.getState().user;

    const cgstTotal = Number((params.taxAmount / 2).toFixed(2));
    const sgstTotal = Number((params.taxAmount - cgstTotal).toFixed(2));

    const creditNote: Invoice = {
      id: 'cn_ret_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      invoiceNumber: cnNumber,
      invoiceType: 'credit_note',
      date: dateStr,
      time: timeStr,
      customerName: params.customerName || 'Cash Customer',
      customerMobile: params.customerMobile || '',
      customerGstin: params.customerGstin,
      customerAddress: params.customerAddress,
      placeOfSupply: 'Madhya Pradesh (23)',
      placeOfSupplyCode: '23',
      reverseCharge: false,
      copyType: 'original',
      returnReason: params.refundMode === 'wallet' ? 'POS Return Cart (Khata Wallet / Udhar Settlement)' : 'POS Return Cart (Cash Refund)',
      items: params.items,
      subtotal: Number(params.subtotal.toFixed(2)),
      totalDiscount: Number(params.discountAmount.toFixed(2)),
      totalGst: Number(params.taxAmount.toFixed(2)),
      cgstTotal,
      sgstTotal,
      igstTotal: 0,
      freightAmount: 0,
      roundOff: Number(params.roundOff.toFixed(2)),
      netPayable: roundedNet,
      paymentMode: params.refundMode === 'wallet' ? 'credit' : 'cash',
      paidAmount: roundedNet,
      balanceAmount: 0,
      status: 'completed',
      isInterstate: false,
      notes: params.notes || (params.refundMode === 'wallet' ? 'POS Return Cart • Credited to Khata / Wallet' : 'POS Return Cart • Cash Refund'),
      createdBy: currentUser?.name || currentUser?.id,
      createdByRole: currentUser?.role,
      createdAt: now.toISOString(),
      synced: false
    };

    await db.transaction('rw', db.invoices, db.auditLogs, async () => {
      await db.invoices.put(creditNote);
      const auditEntry: AuditLog = {
        id: 'audit_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        action: 'RETURN_CART_COMPLETED',
        tableName: 'invoices',
        recordId: creditNote.id,
        details: {
          creditNoteNumber: cnNumber,
          customerName: creditNote.customerName,
          customerMobile: creditNote.customerMobile,
          refundMode: params.refundMode,
          netPayable: roundedNet,
          itemCount: params.items.length
        },
        createdAt: now.toISOString()
      };
      await db.auditLogs.put(auditEntry);
    });

    set((state) => ({
      invoices: [creditNote, ...state.invoices]
    }));

    if (client) {
      (async () => {
        try {
          await ensureProductsExistInSupabase(client, creditNote.items);
          const { invoiceRow, itemRows } = mapLocalInvoiceToRemote(creditNote);
          let res = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
          if (res.error && (res.error.message?.includes('created_by') || res.error.message?.includes('applied_promotions') || res.error.code === 'PGRST204')) {
            const { created_by: _cb, created_by_role: _cbr, applied_promotions: _ap, ...fallbackInvoiceRow } = invoiceRow as any;
            res = await client.from('invoices').upsert(fallbackInvoiceRow, { onConflict: 'id' });
          }
          if (!res.error) {
            if (itemRows.length > 0) {
              await client.from('invoice_items').upsert(itemRows, { onConflict: 'id' });
            }
            await db.invoices.update(creditNote.id, { synced: true });
          }
        } catch (syncErr) {
          console.warn('Background Supabase return invoice sync warning:', syncErr);
        }
      })();
    }

    return creditNote;
  },

  cancelInvoice: async (invoiceId, restoreStock = true, reason = 'Invoice Reversal') => {
    const invoice = await db.invoices.get(invoiceId);
    if (!invoice) return;

    if (invoice.status === 'cancelled') {
      throw new Error('Invoice is already cancelled / reversed.');
    }

    const now = new Date().toISOString();
    const cleanNotes = (invoice.notes || '').replace(/\[\[meta:[^\]]+\]\]/g, '').trim();
    const taggedNotes = `[[meta:pm=${invoice.paymentMode}|type=${invoice.invoiceType}|status=cancelled]] ${cleanNotes}`.trim();

    await db.transaction('rw', db.invoices, db.products, db.stockMovements, db.auditLogs, async () => {
      await db.invoices.update(invoiceId, { 
        status: 'cancelled', 
        notes: taggedNotes,
        synced: false 
      });

      if (restoreStock && invoice.items) {
        for (const item of invoice.items) {
          const product = await db.products.get(item.productId);
          if (product) {
            const prevStock = product.stockQty;
            const totalReturn = item.qty + (item.freeQty || 0);
            const newStock = prevStock + totalReturn;

            await db.products.update(product.id, {
              stockQty: newStock,
              updatedAt: now,
              synced: false
            });

            // Instantly update product store in-memory so UI displays restored stock
            useProductStore.getState().updateProductStockInMemory(product.id, newStock);

            const movement: StockMovement = {
              id: 'sm_cancel_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
              productId: product.id,
              productName: product.name,
              type: 'return',
              quantityChange: totalReturn,
              previousStock: prevStock,
              newStock,
              reason: `Reversal of Invoice ${invoice.invoiceNumber}: ${reason}`,
              createdAt: now,
              referenceId: invoice.id
            };
            await db.stockMovements.put(movement);
          }
        }
      }

      // Record Audit Log Entry
      const auditEntry: AuditLog = {
        id: 'audit_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        action: 'INVOICE_REVERSAL',
        tableName: 'invoices',
        recordId: invoice.id,
        details: {
          invoiceNumber: invoice.invoiceNumber,
          netPayable: invoice.netPayable,
          reason,
          restoredStock: restoreStock
        },
        createdAt: now
      };
      await db.auditLogs.put(auditEntry);
    });

    // Update in-memory state immediately so UI updates with zero lag
    set((state) => ({
      invoices: state.invoices.map((inv) =>
        inv.id === invoiceId
          ? { ...inv, status: 'cancelled', notes: taggedNotes, synced: false }
          : inv
      )
    }));

    const client = getSupabaseClient();
    if (client) {
      try {
        const updatedInv = await db.invoices.get(invoiceId);
        if (updatedInv) {
          const { invoiceRow } = mapLocalInvoiceToRemote(updatedInv);
          const { error } = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
          if (!error) {
            await db.invoices.update(invoiceId, { synced: true });

            if (restoreStock) {
              for (const item of invoice.items) {
                const p = await db.products.get(item.productId);
                if (p) {
                  await client.from('products').update({
                    stock_qty: p.stockQty,
                    stock_quantity: p.stockQty,
                    updated_at: now
                  }).eq('id', p.id);
                }
              }
            }
          }
        }
      } catch (e) {
        console.warn('Failed to sync cancellation to Supabase:', e);
      }
    }
  },

  syncInvoicesWithSupabase: async (forceAll: boolean = false) => {
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, message: 'Supabase not configured' };
    }

    try {
      // 1. Push local invoices to cloud
      const allLocal = await db.invoices.toArray().catch(() => []);
      const unSynced = forceAll ? allLocal : allLocal.filter((i) => !i.synced);
      let pushCount = 0;

      for (const un of unSynced) {
        try {
          await ensureProductsExistInSupabase(client, un.items);
          const { invoiceRow, itemRows } = mapLocalInvoiceToRemote(un);
          const { error: invErr } = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
          if (!invErr) {
            if (itemRows.length > 0) {
              await client.from('invoice_items').upsert(itemRows, { onConflict: 'id' });
            }
            await db.invoices.update(un.id, { synced: true });
            pushCount++;
          }
        } catch (e) {
          console.warn('Failed pushing invoice in batch:', un.id, e);
        }
      }

      // 2. Pull recent remote invoices down from Supabase (or full archive when forceAll=true)
      const remoteInvoices = await fetchAllRemoteInvoices(client, undefined, forceAll);

      if (remoteInvoices && remoteInvoices.length > 0) {
        const allMapped = remoteInvoices.map(mapRemoteInvoiceToLocal);
        const activeMapped = allMapped.filter((inv) => inv.status !== 'deleted');
        const deletedIds = allMapped.filter((inv) => inv.status === 'deleted').map((inv) => inv.id);
        if (activeMapped.length > 0) {
          await db.invoices.bulkPut(activeMapped);
        }
        if (deletedIds.length > 0) {
          await db.invoices.bulkDelete(deletedIds).catch(() => {});
        }
      }

      await get().loadInvoices(false, true);
      return {
        success: true,
        message: `Cloud sync complete! Pushed ${pushCount} local invoices, downloaded ${remoteInvoices?.length || 0} cloud invoices.`
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Invoice sync failed' };
    }
  },

  permanentlyDeleteInvoices: async (invoiceIds) => {
    const uniqueIds = Array.from(new Set(invoiceIds.filter(Boolean)));
    if (uniqueIds.length === 0) return 0;

    const deletedAtIso = new Date().toISOString();
    const client = getSupabaseClient();
    if (client) {
      for (const id of uniqueIds) {
        const localInv =
          get().invoices.find((i) => i.id === id) || (await db.invoices.get(id).catch(() => undefined));
        let taggedNotes = '';
        if (localInv) {
          const { invoiceRow } = mapLocalInvoiceToRemote({
            ...localInv,
            status: 'deleted',
          });
          const rawMeta = invoiceRow.notes || '';
          if (rawMeta.includes('[[meta:')) {
            taggedNotes = rawMeta.replace(
              /\[\[meta:([^\]]+)\]\]/,
              (_m, inner) => `[[meta:${inner}|deletedAt=${encodeURIComponent(deletedAtIso)}]]`
            );
          } else {
            taggedNotes = `[[meta:pm=${localInv.paymentMode}|type=${localInv.invoiceType}|status=deleted|deletedAt=${encodeURIComponent(deletedAtIso)}]] ${rawMeta}`.trim();
          }
        } else {
          taggedNotes = `[[meta:status=deleted|deletedAt=${encodeURIComponent(deletedAtIso)}]]`;
        }

        const { error: updErr } = await client
          .from('invoices')
          .update({ notes: taggedNotes })
          .eq('id', id);
        if (updErr) {
          throw new Error(`Could not archive deleted sale in Supabase: ${updErr.message}`);
        }
      }
    }

    await db.invoices.bulkDelete(uniqueIds);
    const idSet = new Set(uniqueIds);
    set((state) => ({
      invoices: state.invoices.filter((inv) => !idSet.has(inv.id)),
    }));

    return uniqueIds.length;
  },

  fetchDeletedInvoicesFromCloud: async () => {
    const client = getSupabaseClient();
    if (!client) return [];
    const { data, error } = await client
      .from('invoices')
      .select('*, invoice_items(*)')
      .ilike('notes', '%status=deleted%')
      .order('created_at', { ascending: false })
      .limit(1000);
    if (error) {
      throw new Error(error.message || 'Failed to load deleted sales from Supabase');
    }
    return (data || [])
      .map(mapRemoteInvoiceToLocal)
      .filter((inv: Invoice) => inv.status === 'deleted');
  },

  clearAllSalesData: async () => {
    throw new Error(
      'Bulk deletion of finalized invoices is disabled for GST & Income Tax audit compliance. Use Void / Cancel Bill or Credit Note instead.'
    );
  }
}));
