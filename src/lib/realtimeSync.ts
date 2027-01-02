import { create } from 'zustand';
import { getSupabaseClient } from './supabase';
import { db } from './db';
import { useProductStore } from '../store/useProductStore';
import { useSalesStore, mapRemoteInvoiceToLocal, resolveNextCloudInvoiceNumber } from '../store/useSalesStore';
import { useCustomerStore, mapRemoteCustomerToLocal, toSupabaseCustomerPayload } from '../store/useCustomerStore';
import { usePurchaseStore } from '../store/usePurchaseStore';
import { useAuthStore } from '../store/useAuthStore';
import { ROLE_PERMISSION_PRESETS } from '../store/useStaffStore';
import type { Product, Customer, Invoice, UnitType, GstRate, TaxType, StockMovement, PurchaseInvoice } from '../types';

export type RealtimeStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface LiveDeviceInfo {
  deviceId: string;
  deviceName: string;
  deviceType: 'mobile' | 'tablet' | 'counter_pc';
  osBrowser: string;
  userName: string;
  userRole: string;
  permissions: string[];
  onlineAt: string;
  isCurrentDevice: boolean;
}

const DEVICE_ID_KEY = 'webrajya_device_id';
const DEVICE_NAME_KEY = 'webrajya_device_name';

export function getPersistentDeviceId(): string {
  if (typeof window === 'undefined') return 'server-device';
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function detectDeviceType(): 'mobile' | 'tablet' | 'counter_pc' {
  if (typeof window === 'undefined') return 'counter_pc';
  const w = window.innerWidth;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'counter_pc';
}

export function detectOsBrowser(): string {
  if (typeof navigator === 'undefined') return 'Unknown';
  const ua = navigator.userAgent || '';
  let os = 'Desktop';
  if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${os} • ${browser}`;
}

export function getDeviceLabel(): string {
  if (typeof window === 'undefined') return 'Counter PC';
  const saved = localStorage.getItem(DEVICE_NAME_KEY);
  if (saved && saved.trim()) return saved.trim();
  const type = detectDeviceType();
  const os = detectOsBrowser().split(' • ')[0];
  return type === 'mobile' ? `Mobile (${os})` : type === 'tablet' ? `Tablet (${os})` : `Counter PC (${os})`;
}

export function setDeviceLabel(name: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = name.trim();
  if (trimmed) {
    localStorage.setItem(DEVICE_NAME_KEY, trimmed);
  } else {
    localStorage.removeItem(DEVICE_NAME_KEY);
  }
  void updateRealtimePresence();
}

export function getUserPermissionLabels(): string[] {
  const user = useAuthStore.getState().user;
  if (!user) return [];
  const perms = user.permissions || ROLE_PERMISSION_PRESETS[user.role || 'admin'];
  const labels: string[] = [];
  if (perms.billing !== false) labels.push('Invoicing');
  if (perms.products !== false) labels.push('Products');
  if (perms.inventory !== false) labels.push('Stock');
  if (perms.customers !== false) labels.push('Khata');
  if (perms.sales !== false) labels.push('Sales');
  if (perms.promotions !== false) labels.push('Offers');
  if (perms.settings) labels.push('Settings');
  if (perms.canEditPrice) labels.push('Edit Price');
  if (perms.canGiveDiscount) labels.push('Discount');
  return labels;
}

function buildPresencePayload() {
  const user = useAuthStore.getState().user;
  return {
    deviceId: getPersistentDeviceId(),
    deviceName: getDeviceLabel(),
    deviceType: detectDeviceType(),
    osBrowser: detectOsBrowser(),
    userName: user?.name || user?.email || 'Guest',
    userRole: user?.role || 'staff',
    permissions: getUserPermissionLabels(),
    onlineAt: new Date().toISOString()
  };
}

export async function updateRealtimePresence() {
  if (activeChannel && useRealtimeStore.getState().status === 'connected') {
    try {
      await activeChannel.track(buildPresencePayload());
    } catch (_) {}
  }
}

export async function requestAllDevicesPresence() {
  if (activeChannel && useRealtimeStore.getState().status === 'connected') {
    try {
      await activeChannel.track(buildPresencePayload());
      await activeChannel.send({
        type: 'broadcast',
        event: 'request_presence',
        payload: { ts: Date.now() }
      });
    } catch (_) {}
  }
}

interface RealtimeStoreState {
  status: RealtimeStatus;
  isOnline: boolean;
  connectedDevices: number;
  activeDevices: LiveDeviceInfo[];
  lastSyncTime: string | null;
  latencyMs: number | null;
  errorMessage: string | null;
  pendingOfflineCount: number;

  // Actions
  setStatus: (status: RealtimeStatus) => void;
  setConnectedDevices: (count: number) => void;
  setActiveDevices: (devices: LiveDeviceInfo[]) => void;
  setLastSyncTime: (time: string) => void;
  setLatency: (ms: number) => void;
  setError: (msg: string | null) => void;
  setPendingOfflineCount: (count: number) => void;
}

export const useRealtimeStore = create<RealtimeStoreState>((set) => ({
  status: 'disconnected',
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  connectedDevices: 1,
  activeDevices: [],
  lastSyncTime: null,
  latencyMs: null,
  errorMessage: null,
  pendingOfflineCount: 0,

  setStatus: (status) => set({ status, isOnline: status === 'connected' }),
  setConnectedDevices: (connectedDevices) => set({ connectedDevices: Math.max(1, connectedDevices) }),
  setActiveDevices: (activeDevices) => set({ activeDevices, connectedDevices: Math.max(1, activeDevices.length) }),
  setLastSyncTime: (lastSyncTime) => set({ lastSyncTime }),
  setLatency: (latencyMs) => set({ latencyMs }),
  setError: (errorMessage) => set({ errorMessage }),
  setPendingOfflineCount: (pendingOfflineCount) => set({ pendingOfflineCount })
}));

let activeChannel: any = null;
let isInitializing = false;
let heartbeatInterval: any = null;
let isFlushingBuffer = false;
let hasRegisteredNetworkListeners = false;

/**
 * Maps a Supabase products row to local Product format
 */
export function mapSupabaseRowToProduct(row: any): Product {
  return {
    id: String(row.id),
    sku: String(row.sku || ''),
    barcode: String(row.barcode || ''),
    alternateBarcodes: Array.isArray(row.alternate_barcodes) ? row.alternate_barcodes.map(String) : [],
    name: String(row.name || 'Untitled Item'),
    category: String(row.category || 'General'),
    categoryId: row.category_id ? String(row.category_id) : undefined,
    packInfo: String(row.pack_info || '1*1'),
    unit: (row.unit || 'Pcs') as UnitType,
    mrp: Number(row.mrp || 0),
    purchaseRate: Number(row.purchase_rate ?? row.purchase_price ?? 0),
    saleRate: Number(row.sale_rate ?? row.selling_rate ?? row.selling_price ?? row.mrp ?? 0),
    hsnCode: String(row.hsn_code || '6205'),
    gstRate: Number(row.gst_rate ?? 12) as GstRate,
    taxType: (row.tax_type || 'inclusive') as TaxType,
    stockQty: Number(row.stock_qty ?? row.stock_quantity ?? 0),
    minStockLevel: Number(row.min_stock_level ?? row.low_stock_threshold ?? 5),
    isActive: row.is_active !== false,
    synced: true,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString()
  };
}

/**
 * Flushes any pending offline transactions buffered in Dexie up to Supabase.
 * Triggered automatically upon WebSocket connect/reconnect.
 */
export async function refreshPendingOfflineCount(): Promise<number> {
  const [remInv, remProd, remExp, remAtt, remBatch] = await Promise.all([
    db.invoices.filter((i) => !i.synced).count().catch(() => 0),
    db.products.filter((p) => p.synced === false).count().catch(() => 0),
    db.shopExpenses.filter((e) => e.synced === false).count().catch(() => 0),
    db.staffAttendance.filter((a) => a.synced === false).count().catch(() => 0),
    db.productBatches.filter((b) => b.synced === false).count().catch(() => 0),
  ]);
  const total = remInv + remProd + remExp + remAtt + remBatch;
  useRealtimeStore.getState().setPendingOfflineCount(total);
  return total;
}

/**
 * Flushes any queued offline mutations (invoices, products, expenses, attendance, batches)
 */
export async function flushOfflineBuffer() {
  if (isFlushingBuffer) return;
  const client = getSupabaseClient();
  if (!client) return;

  isFlushingBuffer = true;
  try {
    // 1. Check unsynced invoices
    const unsyncedInvoices = await db.invoices.filter((i) => !i.synced).toArray().catch(() => []);
    useRealtimeStore.getState().setPendingOfflineCount(unsyncedInvoices.length);

    for (const inv of unsyncedInvoices) {
      try {
        const cleanNotes = (inv.notes || '').replace(/\[\[meta:[^\]]+\]\]/g, '').trim();
        const metaParts = [`pm=${inv.paymentMode}`, `type=${inv.invoiceType}`, `status=${inv.status}`];
        if (inv.originalInvoiceNumber) metaParts.push(`origNum=${inv.originalInvoiceNumber}`);
        if (inv.originalInvoiceDate) metaParts.push(`origDate=${inv.originalInvoiceDate}`);
        if (inv.returnReason) metaParts.push(`retReason=${encodeURIComponent(inv.returnReason)}`);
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

        let { error: invErr } = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
        if (invErr && (invErr.code === '23505' || /invoice_number|duplicate key/i.test(invErr.message || ''))) {
          const prefixMatch = String(inv.invoiceNumber || '').match(/^([A-Za-z-]+)\d{2}-\d+$/);
          const inferredPrefix = prefixMatch ? prefixMatch[1] : 'SM-';
          const nextNum = await resolveNextCloudInvoiceNumber(client, [inv.invoiceNumber], inferredPrefix);
          invoiceRow.invoice_number = nextNum;
          await db.invoices.update(inv.id, { invoiceNumber: nextNum }).catch(() => {});
          const retry = await client.from('invoices').upsert(invoiceRow, { onConflict: 'id' });
          invErr = retry.error;
        }
        if (!invErr) {
          if (itemRows.length > 0) {
            let { error: itemErr } = await client.from('invoice_items').upsert(itemRows, { onConflict: 'id' });
            if (itemErr && (itemErr.message?.includes('remark') || itemErr.code === 'PGRST204')) {
              const fallbackRows = itemRows.map(({ remark, ...rest }: any) => rest);
              await client.from('invoice_items').upsert(fallbackRows, { onConflict: 'id' });
            }
          }
          await db.invoices.update(inv.id, { synced: true });
        }
      } catch (err) {
        console.warn('[flushOfflineBuffer] Invoice flush notice:', err);
      }
    }

    // 2. Check unsynced products
    const unsyncedProducts = await db.products.filter((p) => p.synced === false).toArray().catch(() => []);
    for (const prod of unsyncedProducts) {
      try {
        await client.from('products').upsert({
          id: prod.id,
          sku: prod.sku,
          barcode: prod.barcode || null,
          name: prod.name,
          category: prod.category || 'General Supplies',
          unit: prod.unit || 'Pcs',
          mrp: Number(prod.mrp) || 0,
          purchase_rate: Number(prod.purchaseRate) || 0,
          sale_rate: Number(prod.saleRate) || 0,
          hsn_code: prod.hsnCode || '4820',
          gst_rate: Number(prod.gstRate ?? 12),
          stock_qty: Number(prod.stockQty) || 0,
          stock_quantity: Number(prod.stockQty) || 0,
          min_stock_level: Number(prod.minStockLevel) || 5,
          is_active: prod.isActive !== false,
          updated_at: prod.updatedAt
        }, { onConflict: 'id' });
        await db.products.update(prod.id, { synced: true });
      } catch (prodErr) {
        console.warn('[flushOfflineBuffer] Product flush notice:', prodErr);
      }
    }

    // 3. Flush unsynced shop expenses
    const unsyncedExpenses = await db.shopExpenses.filter((e) => e.synced === false).toArray().catch(() => []);
    for (const exp of unsyncedExpenses) {
      try {
        const { error: expErr } = await client.from('shop_expenses').upsert({
          id: exp.id,
          session_id: exp.sessionId || null,
          staff_id: exp.staffId || null,
          staff_name: exp.staffName || null,
          category: exp.category,
          description: exp.description,
          amount: exp.amount,
          payment_mode: exp.paymentMode || 'cash',
          expense_date: exp.date || exp.createdAt.slice(0, 10),
          time: exp.time,
          created_at: exp.createdAt
        }, { onConflict: 'id' });
        if (!expErr) {
          await db.shopExpenses.update(exp.id, { synced: true });
        }
      } catch (expFlushErr) {
        console.warn('[flushOfflineBuffer] Expense flush notice:', expFlushErr);
      }
    }

    // 4. Flush unsynced staff attendance
    const unsyncedAttendance = await db.staffAttendance.filter((a) => a.synced === false).toArray().catch(() => []);
    for (const att of unsyncedAttendance) {
      try {
        const { error: attErr } = await client.from('staff_attendance').upsert({
          id: att.id,
          staff_id: att.staffId,
          staff_name: att.staffName,
          attendance_date: att.date,
          status: att.status,
          shift_start: att.shiftStart || null,
          shift_end: att.shiftEnd || null,
          notes: att.notes || '',
          marked_by: att.markedBy || null,
          updated_at: att.updatedAt
        }, { onConflict: 'staff_id,attendance_date' });
        if (!attErr) {
          await db.staffAttendance.update(att.id, { synced: true });
        }
      } catch (attFlushErr) {
        console.warn('[flushOfflineBuffer] Attendance flush notice:', attFlushErr);
      }
    }

    // 5. Flush unsynced product batches
    const unsyncedBatches = await db.productBatches.filter((b) => b.synced === false).toArray().catch(() => []);
    for (const batch of unsyncedBatches) {
      try {
        const { error: batchErr } = await client.from('product_batches').upsert({
          id: batch.id,
          product_id: batch.productId,
          batch_no: batch.batchNo || 'DEFAULT',
          mrp: Number(batch.mrp ?? 0),
          purchase_price: Number(batch.purchasePrice ?? 0),
          sale_price: Number(batch.salePrice ?? 0),
          wholesale_price: batch.wholesalePrice != null ? Number(batch.wholesalePrice) : null,
          stock_qty: Number(batch.stockQty ?? 0),
          expiry_date: batch.expiryDate || null,
          is_active: batch.isActive !== false,
          updated_at: batch.updatedAt
        }, { onConflict: 'id' });
        if (!batchErr) {
          await db.productBatches.update(batch.id, { synced: true });
        }
      } catch (batchFlushErr) {
        console.warn('[flushOfflineBuffer] Batch flush notice:', batchFlushErr);
      }
    }

    await refreshPendingOfflineCount();
  } finally {
    isFlushingBuffer = false;
  }
}

/**
 * Measures real-time round-trip latency to Supabase
 */
export async function measureRealtimeLatency() {
  const client = getSupabaseClient();
  if (!client) return;

  try {
    const start = performance.now();
    await client.from('store_settings').select('id').limit(1).maybeSingle();
    const elapsed = Math.round(performance.now() - start);
    if (elapsed > 0 && elapsed < 2000) {
      useRealtimeStore.getState().setLatency(elapsed);
    }
  } catch (_) {
    // Silent suppression
  }
}

/**
 * Initializes the unified multi-device Supabase Realtime WebSocket subscription.
 * Runs on app start and reconnects automatically.
 */
export function initializeRealtimeLiveSync() {
  if (typeof window === 'undefined') return;
  if (isInitializing) return;

  const client = getSupabaseClient();
  if (!client) {
    useRealtimeStore.getState().setStatus('disconnected');
    return;
  }

  isInitializing = true;
  useRealtimeStore.getState().setStatus('connecting');

  // Tear down existing channel if any
  if (activeChannel) {
    try {
      client.removeChannel(activeChannel);
    } catch (_) {}
    activeChannel = null;
  }

  try {
    const channelName = 'store-realtime-channel';
    const myDeviceId = getPersistentDeviceId();
    const channel = client.channel(channelName, {
      config: {
        presence: { key: myDeviceId }
      }
    });

    // 1. PRODUCTS LIVE SYNC (Stock deductions, price updates, new products)
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'products' },
      async (payload: any) => {
        try {
          const startTime = performance.now();
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id);
            if (oldId) {
              await useProductStore.getState().removeProductFromCloud(oldId);
            }
          } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new;
            if (row && row.id) {
              const mapped = mapSupabaseRowToProduct(row);
              await useProductStore.getState().upsertProductFromCloud(mapped);
            }
          }

          const latency = Math.round(performance.now() - startTime);
          if (latency > 0) useRealtimeStore.getState().setLatency(latency);
          useRealtimeStore.getState().setLastSyncTime(new Date().toLocaleTimeString('en-IN'));
        } catch (err) {
          console.error('[Realtime Products Error]:', err);
        }
      }
    );

    // 2. INVOICES LIVE SYNC (New bills completed on other counters appear live)
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'invoices' },
      async (payload: any) => {
        try {
          if (payload.eventType === 'DELETE') {
            const oldId = payload.old?.id;
            if (oldId) {
              await useSalesStore.getState().removeInvoiceFromCloud(oldId);
            }
          } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new;
            if (row && row.id) {
              // Fetch complete invoice including items from Supabase
              const { data: fullInvoice } = await client
                .from('invoices')
                .select('*, invoice_items(*)')
                .eq('id', row.id)
                .maybeSingle();

              if (fullInvoice) {
                const mapped = mapRemoteInvoiceToLocal(fullInvoice);
                await useSalesStore.getState().addInvoiceFromCloud(mapped);
                useRealtimeStore.getState().setLastSyncTime(new Date().toLocaleTimeString('en-IN'));
              }
            }
          }
        } catch (err) {
          console.error('[Realtime Invoices Error]:', err);
        }
      }
    );

    // 3. CUSTOMERS LIVE SYNC (Khata balance payments reflected across devices)
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'customers' },
      async (payload: any) => {
        try {
          if (payload.eventType === 'DELETE') {
            const oldId = String(payload.old?.id);
            if (oldId) {
              await useCustomerStore.getState().removeCustomerFromCloud(oldId);
            }
          } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new;
            if (row && row.id) {
              const customer = mapRemoteCustomerToLocal(row);
              await useCustomerStore.getState().upsertCustomerFromCloud(customer);
            }
          }
          useRealtimeStore.getState().setLastSyncTime(new Date().toLocaleTimeString('en-IN'));
        } catch (err) {
          console.error('[Realtime Customers Error]:', err);
        }
      }
    );

    // 4. STOCK MOVEMENTS LIVE AUDIT
    channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'stock_movements' },
      async (payload: any) => {
        try {
          const row = payload.new;
          if (row && row.id) {
            const movement: StockMovement = {
              id: String(row.id),
              productId: String(row.product_id),
              productName: String(row.product_name || ''),
              type: (row.type || 'sale') as any,
              quantityChange: Number(row.quantity_change || 0),
              previousStock: Number(row.previous_stock || 0),
              newStock: Number(row.new_stock || 0),
              reason: row.reason || '',
              referenceId: row.reference_id || undefined,
              createdAt: row.created_at || new Date().toISOString()
            };
            await db.stockMovements.put(movement).catch(() => {});
          }
        } catch (err) {
          console.error('[Realtime Stock Movement Error]:', err);
        }
      }
    );

    // 5. PURCHASE INVOICES LIVE SYNC (Instant inwarding updates across counters)
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'purchase_invoices' },
      async (payload: any) => {
        try {
          if (payload.eventType === 'DELETE') {
            if (payload.old?.id) {
              await db.purchaseInvoices.delete(payload.old.id).catch(() => {});
              usePurchaseStore.setState((s) => ({
                purchaseInvoices: s.purchaseInvoices.filter((p) => p.id !== payload.old.id)
              }));
            }
          } else if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new;
            if (row && row.id) {
              const purchase: PurchaseInvoice = {
                id: String(row.id),
                supplierName: row.supplier_name || '',
                supplierGstin: row.supplier_gstin || undefined,
                invoiceNumber: row.invoice_number || '',
                invoiceDate: row.invoice_date || '',
                totalItems: Number(row.total_items || 0),
                subtotal: Number(row.subtotal || 0),
                totalGst: Number(row.total_gst || 0),
                grandTotal: Number(row.grand_total || 0),
                billImageUrl: row.bill_image_url || undefined,
                status: (row.status || 'completed') as any,
                items: [],
                createdAt: row.created_at || new Date().toISOString(),
                synced: true
              };
              await usePurchaseStore.getState().addPurchaseFromCloud(purchase);
            }
          }
          useRealtimeStore.getState().setLastSyncTime(new Date().toLocaleTimeString('en-IN'));
        } catch (err) {
          console.error('[Realtime Purchase Invoices Error]:', err);
        }
      }
    );

    // 6. MULTI-DEVICE PRESENCE (Tracks active counter devices, users & permissions)
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const myId = getPersistentDeviceId();
      const deviceMap = new Map<string, LiveDeviceInfo>();

      for (const [key, presences] of Object.entries(state)) {
        const list = Array.isArray(presences) ? presences : [];
        const latest: any = list[list.length - 1];
        if (!latest) continue;
        const devId = latest.deviceId || key;
        const isLegacyTab = !latest.userName;
        deviceMap.set(devId, {
          deviceId: devId,
          deviceName: latest.deviceName || (isLegacyTab ? (latest.deviceType === 'mobile' ? 'Mobile (Old Tab)' : 'Counter (Old Tab)') : 'Counter Device'),
          deviceType: latest.deviceType || 'counter_pc',
          osBrowser: latest.osBrowser || (isLegacyTab ? 'Needs page refresh' : 'Browser'),
          userName: latest.userName || 'Pending Refresh (Old Tab)',
          userRole: latest.userRole || 'staff',
          permissions: Array.isArray(latest.permissions) ? latest.permissions : [],
          onlineAt: latest.onlineAt || new Date().toISOString(),
          isCurrentDevice: devId === myId
        });
      }

      const sortedDevices = Array.from(deviceMap.values()).sort((a, b) => {
        if (a.isCurrentDevice !== b.isCurrentDevice) return a.isCurrentDevice ? -1 : 1;
        return b.onlineAt.localeCompare(a.onlineAt);
      });
      useRealtimeStore.getState().setActiveDevices(sortedDevices);
    });

    channel.on('broadcast', { event: 'request_presence' }, () => {
      void updateRealtimePresence();
    });

    // 7. SUBSCRIBE & CHANNEL STATUS
    channel.subscribe(async (status: string) => {
      isInitializing = false;
      if (status === 'SUBSCRIBED') {
        useRealtimeStore.getState().setStatus('connected');
        useRealtimeStore.getState().setError(null);
        useRealtimeStore.getState().setLastSyncTime(new Date().toLocaleTimeString('en-IN'));

        // Track self in presence with full device, user, and permissions details
        await channel.track(buildPresencePayload());

        // Flush any pending offline transactions buffered locally
        flushOfflineBuffer().catch(() => {});

        // Measure initial latency
        measureRealtimeLatency().catch(() => {});
      } else if (status === 'TIMED_OUT' || status === 'CLOSED') {
        useRealtimeStore.getState().setStatus('reconnecting');
      } else if (status === 'CHANNEL_ERROR') {
        useRealtimeStore.getState().setStatus('error');
        useRealtimeStore.getState().setError('Realtime channel error');
      }
    });

    activeChannel = channel;

    // Low-frequency 5-minute latency check + 60s outbox retry when unsynced records exist
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    let tickCount = 0;
    heartbeatInterval = setInterval(() => {
      tickCount += 1;
      const online = typeof navigator === 'undefined' || navigator.onLine;
      void refreshPendingOfflineCount().then((cnt) => {
        if (online && cnt > 0) {
          flushOfflineBuffer().catch(() => {});
        }
      });
      if (
        tickCount % 10 === 0 &&
        useRealtimeStore.getState().status === 'connected' &&
        (typeof document === 'undefined' || document.visibilityState === 'visible')
      ) {
        measureRealtimeLatency().catch(() => {});
      }
    }, 60_000);

    // Register browser online/offline listeners once
    if (!hasRegisteredNetworkListeners && typeof window !== 'undefined') {
      hasRegisteredNetworkListeners = true;
      window.addEventListener('online', () => {
        initializeRealtimeLiveSync();
        flushOfflineBuffer().catch(() => {});
      });
      window.addEventListener('offline', () => {
        useRealtimeStore.getState().setStatus('disconnected');
        void refreshPendingOfflineCount();
      });
    }

  } catch (err: any) {
    isInitializing = false;
    useRealtimeStore.getState().setStatus('error');
    useRealtimeStore.getState().setError(err?.message || 'Failed to connect to Supabase Realtime');
  }
}
