import { create } from 'zustand';
import { Customer, LoyaltyTransaction } from '../types';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';

interface CustomerState {
  customers: Customer[];
  isLoading: boolean;
  error: string | null;

  loadCustomers: (isSilent?: boolean) => Promise<void>;
  upsertCustomerFromCloud: (customer: Customer) => Promise<void>;
  removeCustomerFromCloud: (id: string) => Promise<void>;
  addCustomer: (data: Omit<Customer, 'id' | 'createdAt'>) => Promise<Customer>;
  updateCustomer: (id: string, updates: Partial<Customer>) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  findOrCreateCustomer: (name: string, mobile?: string, gstin?: string, address?: string) => Promise<Customer | null>;
  recordCustomerPayment: (customerId: string, amount: number, paymentMode: 'cash' | 'upi', notes?: string) => Promise<void>;
  settleDueWithWallet: (customerId: string) => Promise<number>;
  syncCustomerInMemory: (customer: Customer) => void;
  applyLoyaltyForInvoice: (params: {
    customerId: string;
    invoiceId: string;
    invoiceNumber: string;
    pointsEarned: number;
    pointsRedeemed: number;
  }) => Promise<void>;
  adjustLoyaltyPoints: (customerId: string, deltaPoints: number, note?: string) => Promise<void>;
  loadLoyaltyTransactions: (customerId?: string) => Promise<LoyaltyTransaction[]>;
}

export function netCustomerBalances(creditBalance: number, walletBalance: number): {
  creditBalance: number;
  walletBalance: number;
} {
  const due = Math.max(0, Number(creditBalance || 0));
  const wallet = Math.max(0, Number(walletBalance || 0));
  const net = Number((wallet - due).toFixed(2));
  if (net >= 0) {
    return { creditBalance: 0, walletBalance: net };
  }
  return { creditBalance: Number(Math.abs(net).toFixed(2)), walletBalance: 0 };
}

let customerRealtimeSubscribed = false;

export function toSupabaseCustomerPayload(cust: Partial<Customer>) {
  const payload: Record<string, any> = {
    updated_at: cust.updatedAt || new Date().toISOString()
  };
  if (cust.id !== undefined) payload.id = cust.id;
  if (cust.name !== undefined) payload.name = cust.name.trim();
  if (cust.mobile !== undefined) payload.mobile = cust.mobile?.trim() || null;
  if (cust.gstin !== undefined) payload.gstin = cust.gstin?.trim() || null;
  if (cust.address !== undefined) payload.address = cust.address?.trim() || null;
  if (cust.creditBalance !== undefined) payload.credit_balance = Number(cust.creditBalance) || 0;
  if (cust.walletBalance !== undefined) payload.wallet_balance = Number(cust.walletBalance) || 0;
  if (cust.loyaltyPoints !== undefined) payload.loyalty_points = Number(cust.loyaltyPoints) || 0;
  if (cust.totalPointsEarned !== undefined) payload.total_points_earned = Number(cust.totalPointsEarned) || 0;
  if (cust.totalPointsRedeemed !== undefined) payload.total_points_redeemed = Number(cust.totalPointsRedeemed) || 0;
  if (cust.createdAt !== undefined) payload.created_at = cust.createdAt;
  return payload;
}

export function mapRemoteCustomerToLocal(row: any): Customer {
  const rawDue = Number(row.credit_balance || 0);
  const rawWallet = Number(row.wallet_balance || 0);
  const netted = netCustomerBalances(rawDue, rawWallet);
  return {
    id: String(row.id),
    name: row.name || 'Unnamed Client',
    mobile: row.mobile || '',
    email: '',
    address: row.address || '',
    city: '',
    state: '',
    pincode: '',
    gstin: row.gstin || '',
    creditBalance: netted.creditBalance,
    walletBalance: netted.walletBalance,
    loyaltyPoints: Number(row.loyalty_points || 0),
    totalPointsEarned: Number(row.total_points_earned || 0),
    totalPointsRedeemed: Number(row.total_points_redeemed || 0),
    creditLimit: 0,
    notes: '',
    isActive: true,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString()
  };
}

export const useCustomerStore = create<CustomerState>((set, get) => ({
  customers: [],
  isLoading: false,
  error: null,

  upsertCustomerFromCloud: async (customer: Customer) => {
    try {
      if (customer.name.toLowerCase() === 'cash customer' && (!customer.creditBalance || customer.creditBalance === 0)) {
        return;
      }
      await db.customers.put(customer).catch(() => {});
      set((state) => {
        const idx = state.customers.findIndex((c) => c.id === customer.id);
        const nextList = idx >= 0
          ? state.customers.map((c) => (c.id === customer.id ? customer : c))
          : [customer, ...state.customers];

        return {
          customers: nextList.sort((a, b) => {
            const balDiff = (b.creditBalance || 0) - (a.creditBalance || 0);
            if (balDiff !== 0) return balDiff;
            return a.name.localeCompare(b.name);
          })
        };
      });
    } catch (err) {
      console.warn('[upsertCustomerFromCloud] error:', err);
    }
  },

  removeCustomerFromCloud: async (id: string) => {
    try {
      await db.customers.delete(id).catch(() => {});
      set((state) => ({
        customers: state.customers.filter((c) => c.id !== id)
      }));
    } catch (err) {
      console.warn('[removeCustomerFromCloud] error:', err);
    }
  },

  loadCustomers: async (isSilent = false) => {
    if (!isSilent && get().customers.length === 0) {
      set({ isLoading: true, error: null });
    }
    try {
      // 1. Poka-Yoke: Auto-clean any dummy 'Cash Customer' records with zero credit balance
      await db.customers.filter(c => c.name.toLowerCase() === 'cash customer' && (!c.creditBalance || c.creditBalance === 0)).delete();

      // 2. Load all local records from Dexie (excluding Cash Customer)
      const rawCustomers = await db.customers
        .filter(c => c.name.toLowerCase() !== 'cash customer')
        .toArray();

      // Sort: customers with outstanding udhar at the top, then alphabetically
      const localCustomers = rawCustomers.sort((a, b) => {
        const balDiff = (b.creditBalance || 0) - (a.creditBalance || 0);
        if (balDiff !== 0) return balDiff;
        return a.name.localeCompare(b.name);
      });

      // Display locally cached customers on initial cold start only (0ms instant UI)
      // Never flash intermediate local state during background auto-refresh
      if (get().customers.length === 0 && localCustomers.length > 0) {
        set({ customers: localCustomers });
      }

      // 3. Fetch from Supabase PostgreSQL (Delta Sync when cached + cursor exist, else full lean load)
      const client = getSupabaseClient();
      const CUSTOMER_SELECT_COLUMNS =
        'id,name,mobile,address,gstin,credit_balance,wallet_balance,created_at,updated_at';

      if (client) {
        const lastSyncRec = await db.keyValueSettings.get('deltaSync_customers').catch(() => null);
        const lastSyncCursor = typeof lastSyncRec?.value === 'string' ? lastSyncRec.value : null;

        if (localCustomers.length > 0 && lastSyncCursor) {
          const { data: deltaData, error: deltaErr } = await client
            .from('customers')
            .select(CUSTOMER_SELECT_COLUMNS)
            .gt('updated_at', lastSyncCursor)
            .order('updated_at', { ascending: true });

          if (!deltaErr && deltaData) {
            if (deltaData.length > 0) {
              const mappedDelta: Customer[] = deltaData
                .filter((row: any) => (row.name || '').toLowerCase() !== 'cash customer')
                .map((row: any) => ({ ...mapRemoteCustomerToLocal(row), synced: true }));

              if (mappedDelta.length > 0) {
                await db.customers.bulkPut(mappedDelta).catch(() => {});
                const mergedMap = new Map(localCustomers.map((c) => [c.id, c]));
                for (const c of mappedDelta) {
                  mergedMap.set(c.id, c);
                }
                const mergedList = Array.from(mergedMap.values()).sort((a, b) => {
                  const balDiff = (b.creditBalance || 0) - (a.creditBalance || 0);
                  if (balDiff !== 0) return balDiff;
                  return a.name.localeCompare(b.name);
                });
                set({ customers: mergedList, isLoading: false });
              }

              const latestCursor = deltaData[deltaData.length - 1]?.updated_at;
              if (latestCursor) {
                await db.keyValueSettings
                  .put({ key: 'deltaSync_customers', value: latestCursor })
                  .catch(() => {});
              }
            }
            return;
          }
        }

        const { data, error } = await client
          .from('customers')
          .select(CUSTOMER_SELECT_COLUMNS)
          .order('credit_balance', { ascending: false });

        if (error) {
          if (!isSilent) console.warn('[useCustomerStore] Supabase fetch error:', error.message);
        } else if (data) {
          const remoteList: Customer[] = data
            .filter((row: any) => (row.name || '').toLowerCase() !== 'cash customer')
            .map((row: any) => ({ ...mapRemoteCustomerToLocal(row), synced: true }));

          const remoteMap = new Map(remoteList.map((r) => [r.id, r]));

          // Purge stale local test artifacts and any customer deleted from Supabase
          const isTestCust = (c: Customer) =>
            c.name === 'Buyer 1' ||
            c.name === 'Buyer 2' ||
            c.name === 'Double Clicker' ||
            c.name === 'Return Customer' ||
            c.name === 'Ramesh Kumar' ||
            c.name === 'Priya Sharma';

          const staleCustomers = localCustomers.filter((c) => isTestCust(c) || !remoteMap.has(c.id));
          if (staleCustomers.length > 0) {
            await db.customers.bulkDelete(staleCustomers.map((s) => s.id)).catch(() => {});
          }

          // Overwrite local Dexie with verified remote list
          if (remoteList.length > 0) {
            await db.customers.bulkPut(remoteList);
          } else {
            await db.customers.clear().catch(() => {});
          }

          const maxUpdatedAt = remoteList.reduce(
            (max, c) => ((c.updatedAt || '') > max ? (c.updatedAt || '') : max),
            ''
          );
          if (maxUpdatedAt) {
            await db.keyValueSettings
              .put({ key: 'deltaSync_customers', value: maxUpdatedAt })
              .catch(() => {});
          }

          remoteList.sort((a, b) => {
            const balDiff = (b.creditBalance || 0) - (a.creditBalance || 0);
            if (balDiff !== 0) return balDiff;
            return a.name.localeCompare(b.name);
          });

          // Only trigger state update if customer list actually changed to prevent screen flickering
          const currentList = get().customers;
          const hasChanged = currentList.length !== remoteList.length || 
            remoteList.some((c, i) => {
              const prev = currentList[i];
              return !prev || prev.id !== c.id || prev.name !== c.name || prev.creditBalance !== c.creditBalance || prev.walletBalance !== c.walletBalance || prev.mobile !== c.mobile;
            });

          if (hasChanged) {
            set({ customers: remoteList, isLoading: false });
          } else {
            set({ isLoading: false });
          }
        }
      }
    } catch (err: any) {
      if (!isSilent) {
        console.error('[useCustomerStore] Failed to load customers:', err);
        set({ error: err.message || 'Failed to load customers' });
      }
    } finally {
      if (!isSilent) {
        set({ isLoading: false });
      }
    }
  },

  addCustomer: async (customerData) => {
    const cleanName = customerData.name.trim();
    const cleanMobile = (customerData.mobile || '').trim();

    // Check if customer already exists in Dexie before inserting
    let existing = cleanMobile 
      ? await db.customers.where('mobile').equals(cleanMobile).first()
      : null;

    if (!existing) {
      existing = await db.customers.where('name').equalsIgnoreCase(cleanName).first();
    }

    if (existing) {
      // Customer already exists, update and return existing record without duplicating
      const updated: Customer = {
        ...existing,
        mobile: existing.mobile || cleanMobile || '',
        gstin: existing.gstin || customerData.gstin || undefined,
        address: existing.address || customerData.address || undefined,
        creditBalance: (existing.creditBalance || 0) + (customerData.creditBalance || 0),
        updatedAt: new Date().toISOString()
      };
      await db.customers.put(updated);
      set((state) => ({
        customers: state.customers.map((c) => (c.id === existing.id ? updated : c))
      }));

      // Cloud sync update to Supabase
      const client = getSupabaseClient();
      if (client) {
        try {
          await client
            .from('customers')
            .upsert(toSupabaseCustomerPayload(updated), { onConflict: 'id' });
        } catch (err) {
          console.warn('[useCustomerStore] Supabase upsert error on existing:', err);
        }
      }

      return updated;
    }

    const now = new Date().toISOString();
    const newId = 'cust_' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString());

    const newCustomer: Customer = {
      ...customerData,
      name: cleanName,
      mobile: cleanMobile || '',
      id: newId,
      createdAt: now,
      updatedAt: now,
      creditBalance: customerData.creditBalance || 0,
      isActive: customerData.isActive !== false
    };

    // 1. Save to local Dexie immediately (0ms UI latency)
    await db.customers.put(newCustomer);
    set((state) => ({ customers: [...state.customers, newCustomer].sort((a, b) => a.name.localeCompare(b.name)) }));

    // 2. Save to Supabase Cloud with clean schema
    const client = getSupabaseClient();
    if (client) {
      try {
        const payload = toSupabaseCustomerPayload(newCustomer);
        const { error } = await client.from('customers').insert([payload]);

        if (error) {
          console.warn('[useCustomerStore] Supabase insert warning:', error.message);
        }
      } catch (err) {
        console.warn('[useCustomerStore] Supabase connection error on addCustomer:', err);
      }
    }

    return newCustomer;
  },

  updateCustomer: async (id, updates) => {
    const now = new Date().toISOString();
    const existing = await db.customers.get(id);
    if (!existing) return;

    const updated: Customer = {
      ...existing,
      ...updates,
      updatedAt: now
    };

    await db.customers.put(updated);
    set((state) => ({
      customers: state.customers.map((c) => (c.id === id ? updated : c))
    }));

    const client = getSupabaseClient();
    if (client) {
      try {
        const payload: Record<string, any> = { updated_at: now };
        if (updates.name !== undefined) payload.name = updates.name.trim();
        if (updates.mobile !== undefined) payload.mobile = updates.mobile?.trim() || null;
        if (updates.address !== undefined) payload.address = updates.address?.trim() || null;
        if (updates.gstin !== undefined) payload.gstin = updates.gstin?.trim() || null;
        if (updates.creditBalance !== undefined) payload.credit_balance = Number(updates.creditBalance) || 0;

        await client.from('customers').update(payload).eq('id', id);
      } catch (err) {
        console.warn('[useCustomerStore] Supabase update warning:', err);
      }
    }
  },

  deleteCustomer: async (id) => {
    await db.customers.delete(id);
    set((state) => ({
      customers: state.customers.filter((c) => c.id !== id)
    }));

    const client = getSupabaseClient();
    if (client) {
      try {
        await client.from('customers').delete().eq('id', id);
      } catch (err) {
        console.warn('[useCustomerStore] Supabase delete warning:', err);
      }
    }
  },

  findOrCreateCustomer: async (name, mobile = '', gstin = '', address = '') => {
    const cleanName = name.trim();
    if (!cleanName || cleanName.toLowerCase() === 'cash customer') {
      return null;
    }

    const cleanMobile = mobile.trim();

    // 1. Check in Dexie directly
    let existing = cleanMobile
      ? await db.customers.where('mobile').equals(cleanMobile).first()
      : null;

    if (!existing) {
      existing = await db.customers.where('name').equalsIgnoreCase(cleanName).first();
    }

    // 2. Also check Zustand in-memory state
    if (!existing) {
      const { customers } = get();
      existing = cleanMobile 
        ? customers.find((c) => c.mobile && c.mobile.trim() === cleanMobile) || null
        : null;
      if (!existing) {
        existing = customers.find((c) => c.name.toLowerCase() === cleanName.toLowerCase()) || null;
      }
    }

    if (existing) {
      // Update modified details if provided on invoice
      let needsUpdate = false;
      const updates: Partial<Customer> = {};
      if (cleanName && cleanName.toLowerCase() !== 'cash customer' && cleanName !== existing.name) {
        updates.name = cleanName;
        needsUpdate = true;
      }
      if (cleanMobile && cleanMobile !== (existing.mobile || '').trim()) {
        updates.mobile = cleanMobile;
        needsUpdate = true;
      }
      if (gstin.trim() && gstin.trim() !== (existing.gstin || '').trim()) {
        updates.gstin = gstin.trim();
        needsUpdate = true;
      }
      if (address.trim() && address.trim() !== (existing.address || '').trim()) {
        updates.address = address.trim();
        needsUpdate = true;
      }
      if (needsUpdate) {
        await get().updateCustomer(existing.id, updates);
        return { ...existing, ...updates };
      }
      return existing;
    }

    // Auto-create customer
    return await get().addCustomer({
      name: cleanName,
      mobile: cleanMobile || '',
      gstin: gstin.trim() || undefined,
      address: address.trim() || undefined,
      creditBalance: 0,
      isActive: true
    });
  },

  syncCustomerInMemory: (customer) => {
    const netted = netCustomerBalances(customer.creditBalance || 0, customer.walletBalance || 0);
    const normalized: Customer = { ...customer, ...netted };
    set((state) => {
      const exists = state.customers.some((c) => c.id === normalized.id);
      const next = exists
        ? state.customers.map((c) => (c.id === normalized.id ? normalized : c))
        : [normalized, ...state.customers];
      return { customers: next };
    });
  },

  recordCustomerPayment: async (customerId, amount, paymentMode, notes = '') => {
    const existing = await db.customers.get(customerId);
    if (!existing) return;

    const prevBalance = existing.creditBalance || 0;
    const prevWallet = existing.walletBalance || 0;
    // Net payment against Udhar first; any excess automatically goes into Wallet (Advance)
    const netted = netCustomerBalances(prevBalance, prevWallet + Math.max(0, amount));
    await get().updateCustomer(customerId, {
      creditBalance: netted.creditBalance,
      walletBalance: netted.walletBalance,
    });

    // Record Audit Log Entry for Khata reconciliation
    await db.auditLogs.put({
      id: 'audit_pay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      action: 'CUSTOMER_PAYMENT_RECEIVED',
      tableName: 'customers',
      recordId: customerId,
      details: {
        customerName: existing.name,
        amountReceived: amount,
        paymentMode,
        previousBalance: prevBalance,
        previousWallet: prevWallet,
        newBalance: netted.creditBalance,
        newWallet: netted.walletBalance,
        notes
      },
      createdAt: new Date().toISOString()
    });
  },

  settleDueWithWallet: async (customerId) => {
    const existing = await db.customers.get(customerId);
    if (!existing) return 0;

    const currentDue = Math.max(0, existing.creditBalance || 0);
    const currentWallet = Math.max(0, existing.walletBalance || 0);
    const settledAmount = Number(Math.min(currentDue, currentWallet).toFixed(2));
    if (settledAmount <= 0) return 0;

    await get().updateCustomer(customerId, {
      creditBalance: Number((currentDue - settledAmount).toFixed(2)),
      walletBalance: Number((currentWallet - settledAmount).toFixed(2))
    });

    await db.auditLogs.put({
      id: 'audit_wsettle_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      action: 'CUSTOMER_WALLET_DUE_SETTLED',
      tableName: 'customers',
      recordId: customerId,
      details: {
        customerName: existing.name,
        settledAmount,
        previousDue: currentDue,
        previousWallet: currentWallet,
        newDue: Number((currentDue - settledAmount).toFixed(2)),
        newWallet: Number((currentWallet - settledAmount).toFixed(2))
      },
      createdAt: new Date().toISOString()
    });

    return settledAmount;
  },

  applyLoyaltyForInvoice: async ({ customerId, invoiceId, invoiceNumber, pointsEarned, pointsRedeemed }) => {
    const existing = await db.customers.get(customerId);
    if (!existing) return;

    const now = new Date().toISOString();
    const curPts = Math.max(0, Number(existing.loyaltyPoints || 0));
    const afterRedeem = Math.max(0, Number((curPts - Math.max(0, pointsRedeemed)).toFixed(2)));
    const nextPts = Number((afterRedeem + Math.max(0, pointsEarned)).toFixed(2));
    const nextEarned = Number((Number(existing.totalPointsEarned || 0) + Math.max(0, pointsEarned)).toFixed(2));
    const nextRedeemed = Number((Number(existing.totalPointsRedeemed || 0) + Math.max(0, pointsRedeemed)).toFixed(2));

    await get().updateCustomer(customerId, {
      loyaltyPoints: nextPts,
      totalPointsEarned: nextEarned,
      totalPointsRedeemed: nextRedeemed,
    });

    const client = getSupabaseClient();
    if (client) {
      try {
        await client
          .from('customers')
          .update({
            loyalty_points: nextPts,
            total_points_earned: nextEarned,
            total_points_redeemed: nextRedeemed,
            updated_at: now,
          })
          .eq('id', customerId);
      } catch {
        // ignore if column migration not yet run
      }
    }

    const txRows: LoyaltyTransaction[] = [];
    if (pointsRedeemed > 0) {
      txRows.push({
        id: `loy_red_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        customerId,
        invoiceId,
        type: 'redeem',
        points: -Math.abs(pointsRedeemed),
        balanceAfter: afterRedeem,
        note: `Redeemed on Bill #${invoiceNumber}`,
        createdAt: now,
      });
    }
    if (pointsEarned > 0) {
      txRows.push({
        id: `loy_earn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        customerId,
        invoiceId,
        type: 'earn',
        points: Math.abs(pointsEarned),
        balanceAfter: nextPts,
        note: `Earned on Bill #${invoiceNumber}`,
        createdAt: now,
      });
    }

    if (txRows.length > 0) {
      await db.loyaltyTransactions.bulkPut(txRows);
      if (client) {
        try {
          await client.from('loyalty_transactions').upsert(
            txRows.map((t) => ({
              id: t.id,
              customer_id: t.customerId,
              invoice_id: t.invoiceId || null,
              type: t.type,
              points: t.points,
              balance_after: t.balanceAfter,
              note: t.note || '',
              created_at: t.createdAt,
            }))
          );
        } catch {
          // ignore offline sync error
        }
      }
    }
  },

  adjustLoyaltyPoints: async (customerId, deltaPoints, note = 'Manual adjustment') => {
    const existing = await db.customers.get(customerId);
    if (!existing) return;
    const now = new Date().toISOString();
    const curPts = Math.max(0, Number(existing.loyaltyPoints || 0));
    const nextPts = Math.max(0, Number((curPts + deltaPoints).toFixed(2)));
    const nextEarned =
      deltaPoints > 0
        ? Number((Number(existing.totalPointsEarned || 0) + deltaPoints).toFixed(2))
        : Number(existing.totalPointsEarned || 0);

    await get().updateCustomer(customerId, {
      loyaltyPoints: nextPts,
      totalPointsEarned: nextEarned,
    });

    const tx: LoyaltyTransaction = {
      id: `loy_adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      customerId,
      type: 'adjust',
      points: deltaPoints,
      balanceAfter: nextPts,
      note,
      createdAt: now,
    };
    await db.loyaltyTransactions.put(tx);

    const client = getSupabaseClient();
    if (client) {
      try {
        await client
          .from('customers')
          .update({
            loyalty_points: nextPts,
            total_points_earned: nextEarned,
            updated_at: now,
          })
          .eq('id', customerId);
        await client.from('loyalty_transactions').upsert({
          id: tx.id,
          customer_id: tx.customerId,
          invoice_id: null,
          type: tx.type,
          points: tx.points,
          balance_after: tx.balanceAfter,
          note: tx.note || '',
          created_at: tx.createdAt,
        });
      } catch {
        // ignore offline sync error
      }
    }
  },

  loadLoyaltyTransactions: async (customerId?: string) => {
    try {
      const client = getSupabaseClient();
      if (client) {
        let q = client.from('loyalty_transactions').select('*').order('created_at', { ascending: false }).limit(200);
        if (customerId) q = q.eq('customer_id', customerId);
        const { data, error } = await q;
        if (!error && Array.isArray(data)) {
          for (const row of data as any[]) {
            await db.loyaltyTransactions.put({
              id: String(row.id),
              customerId: String(row.customer_id),
              invoiceId: row.invoice_id || undefined,
              type: (row.type || 'earn') as LoyaltyTransaction['type'],
              points: Number(row.points || 0),
              balanceAfter: Number(row.balance_after || 0),
              note: row.note || undefined,
              createdAt: String(row.created_at || new Date().toISOString()),
            });
          }
        }
      }
      const list = customerId
        ? await db.loyaltyTransactions.where('customerId').equals(customerId).reverse().toArray()
        : await db.loyaltyTransactions.orderBy('createdAt').reverse().toArray();
      return list;
    } catch {
      const fallback = await db.loyaltyTransactions.toArray().catch(() => []);
      return customerId ? fallback.filter((t) => t.customerId === customerId) : fallback;
    }
  }
}));
