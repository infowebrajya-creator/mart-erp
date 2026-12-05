import { create } from 'zustand';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import { useAuthStore } from './useAuthStore';
import type { Promotion, PromotionRedemption, PromotionStatus } from '../types';

interface PromotionState {
  promotions: Promotion[];
  redemptions: PromotionRedemption[];
  isLoading: boolean;
  loadPromotions: (force?: boolean) => Promise<void>;
  loadRedemptions: () => Promise<void>;
  savePromotion: (promo: Omit<Promotion, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<Promotion>;
  duplicatePromotion: (id: string) => Promise<Promotion | null>;
  setPromotionStatus: (id: string, status: PromotionStatus) => Promise<void>;
  deletePromotion: (id: string) => Promise<void>;
  recordRedemptions: (entries: Omit<PromotionRedemption, 'id' | 'redeemedAt'>[]) => Promise<void>;
}

async function syncPromotionToSupabase(promo: Promotion): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  try {
    const { error: masterErr } = await client.from('promotions').upsert({
      id: promo.id,
      name: promo.name,
      description: promo.description || '',
      code: promo.code || null,
      scope: promo.scope,
      promo_type: promo.promoType,
      status: promo.status,
      start_date: promo.startDate,
      end_date: promo.endDate,
      start_time: promo.startTime || '00:00',
      end_time: promo.endTime || '23:59',
      priority: promo.priority,
      allow_stacking: promo.allowStacking,
      created_by: promo.createdBy || null,
      created_at: promo.createdAt,
      updated_at: promo.updatedAt,
    });
    if (masterErr) return;

    await client.from('promotion_discounts').upsert({
      id: `pd_${promo.id}`,
      promotion_id: promo.id,
      buy_qty: promo.discount.buyQty ?? 1,
      free_qty: promo.discount.freeQty ?? 0,
      max_free_qty_per_bill: promo.discount.maxFreeQtyPerBill ?? null,
      discount_type: promo.discount.discountType ?? null,
      discount_value: promo.discount.discountValue ?? 0,
      max_discount_cap: promo.discount.maxDiscountCap ?? null,
      special_price: promo.discount.specialPrice ?? null,
      applicable_qty: promo.discount.applicableQty ?? null,
      min_bill_amount: promo.discount.minBillAmount ?? 0,
    });

    await client.from('promotion_conditions').upsert({
      id: `pc_${promo.id}`,
      promotion_id: promo.id,
      customer_scope: promo.conditions.customerScope,
      customer_ids: promo.conditions.customerIds || [],
      categories: promo.conditions.categories || [],
      brands: promo.conditions.brands || [],
      min_purchase_qty: promo.conditions.minPurchaseQty ?? 0,
      min_bill_amount: promo.conditions.minBillAmount ?? 0,
      max_redemptions: promo.conditions.maxRedemptions ?? null,
      max_redemptions_per_customer: promo.conditions.maxRedemptionsPerCustomer ?? null,
      day_filter: promo.conditions.dayFilter || 'all',
      exclude_already_discounted: promo.conditions.excludeAlreadyDiscounted,
    });

    await client.from('promotion_products').delete().eq('promotion_id', promo.id);
    const prodRows = [
      ...promo.productIds.map((pid) => ({
        id: `pp_inc_${promo.id}_${pid}`,
        promotion_id: promo.id,
        product_id: pid,
        role: 'include',
      })),
      ...promo.excludedProductIds.map((pid) => ({
        id: `pp_exc_${promo.id}_${pid}`,
        promotion_id: promo.id,
        product_id: pid,
        role: 'exclude',
      })),
    ];
    if (prodRows.length > 0) {
      await client.from('promotion_products').insert(prodRows);
    }

    await db.promotions.update(promo.id, { synced: true }).catch(() => {});
  } catch {
    // ignore if migration not yet applied; local Dexie remains source of truth
  }
}

export const usePromotionStore = create<PromotionState>((set, get) => ({
  promotions: [],
  redemptions: [],
  isLoading: false,

  loadPromotions: async (_force = false) => {
    const localList = await db.promotions.toArray().catch(() => [] as Promotion[]);
    if (localList.length > 0 && get().promotions.length === 0) {
      set({ promotions: localList });
    }

    const client = getSupabaseClient();
    if (!client) {
      set({ promotions: localList, isLoading: false });
      return;
    }

    set({ isLoading: localList.length === 0 });
    try {
      const [{ data: masters }, { data: discounts }, { data: conditions }, { data: prodLinks }] =
        await Promise.all([
          client.from('promotions').select('*').order('priority', { ascending: false }),
          client.from('promotion_discounts').select('*'),
          client.from('promotion_conditions').select('*'),
          client.from('promotion_products').select('*'),
        ]);

      if (masters && Array.isArray(masters)) {
        const discMap = new Map((discounts || []).map((d: any) => [d.promotion_id, d]));
        const condMap = new Map((conditions || []).map((c: any) => [c.promotion_id, c]));
        const incMap = new Map<string, string[]>();
        const excMap = new Map<string, string[]>();
        for (const row of prodLinks || []) {
          const target = row.role === 'exclude' ? excMap : incMap;
          const arr = target.get(row.promotion_id) || [];
          arr.push(row.product_id);
          target.set(row.promotion_id, arr);
        }

        const mapped: Promotion[] = masters.map((m: any) => {
          const d = discMap.get(m.id) || {};
          const c = condMap.get(m.id) || {};
          return {
            id: m.id,
            name: m.name,
            description: m.description || '',
            code: m.code || undefined,
            scope: m.scope || 'product',
            promoType: m.promo_type,
            status: m.status || 'draft',
            startDate: m.start_date,
            endDate: m.end_date,
            startTime: m.start_time || '00:00',
            endTime: m.end_time || '23:59',
            priority: Number(m.priority ?? 10),
            allowStacking: Boolean(m.allow_stacking),
            productIds: incMap.get(m.id) || [],
            excludedProductIds: excMap.get(m.id) || [],
            discount: {
              buyQty: d.buy_qty !== undefined ? Number(d.buy_qty) : undefined,
              freeQty: d.free_qty !== undefined ? Number(d.free_qty) : undefined,
              maxFreeQtyPerBill: d.max_free_qty_per_bill !== null && d.max_free_qty_per_bill !== undefined ? Number(d.max_free_qty_per_bill) : undefined,
              discountType: d.discount_type || undefined,
              discountValue: d.discount_value !== undefined ? Number(d.discount_value) : undefined,
              maxDiscountCap: d.max_discount_cap !== null && d.max_discount_cap !== undefined ? Number(d.max_discount_cap) : undefined,
              specialPrice: d.special_price !== null && d.special_price !== undefined ? Number(d.special_price) : undefined,
              applicableQty: d.applicable_qty !== null && d.applicable_qty !== undefined ? Number(d.applicable_qty) : undefined,
              minBillAmount: d.min_bill_amount !== undefined ? Number(d.min_bill_amount) : undefined,
            },
            conditions: {
              customerScope: c.customer_scope || 'all',
              customerIds: Array.isArray(c.customer_ids) ? c.customer_ids : [],
              categories: Array.isArray(c.categories) ? c.categories : [],
              brands: Array.isArray(c.brands) ? c.brands : [],
              minPurchaseQty: c.min_purchase_qty !== undefined ? Number(c.min_purchase_qty) : undefined,
              minBillAmount: c.min_bill_amount !== undefined ? Number(c.min_bill_amount) : undefined,
              maxRedemptions: c.max_redemptions !== null && c.max_redemptions !== undefined ? Number(c.max_redemptions) : undefined,
              maxRedemptionsPerCustomer: c.max_redemptions_per_customer !== null && c.max_redemptions_per_customer !== undefined ? Number(c.max_redemptions_per_customer) : undefined,
              dayFilter: c.day_filter || 'all',
              excludeAlreadyDiscounted: Boolean(c.exclude_already_discounted),
            },
            createdBy: m.created_by || undefined,
            createdAt: m.created_at,
            updatedAt: m.updated_at,
            synced: true,
          };
        });

        await db.promotions.clear().catch(() => {});
        if (mapped.length > 0) {
          await db.promotions.bulkPut(mapped).catch(() => {});
        }
        set({ promotions: mapped, isLoading: false });
        return;
      }
    } catch {
      // Fallback to local
    }
    set({ promotions: localList, isLoading: false });
  },

  loadRedemptions: async () => {
    const local = await db.promotionRedemptions.toArray().catch(() => [] as PromotionRedemption[]);
    const client = getSupabaseClient();
    if (!client) {
      set({ redemptions: local });
      return;
    }
    try {
      const { data } = await client
        .from('promotion_redemptions')
        .select('*')
        .order('redeemed_at', { ascending: false })
        .limit(1000);
      if (data && Array.isArray(data)) {
        const mapped: PromotionRedemption[] = data.map((r: any) => ({
          id: r.id,
          promotionId: r.promotion_id,
          promotionName: r.promotion_name,
          invoiceId: r.invoice_id,
          invoiceNumber: r.invoice_number,
          customerId: r.customer_id || undefined,
          customerName: r.customer_name || undefined,
          discountGiven: Number(r.discount_given || 0),
          freeQtyGiven: Number(r.free_qty_given || 0),
          billAmount: Number(r.bill_amount || 0),
          redeemedAt: r.redeemed_at,
        }));
        await db.promotionRedemptions.bulkPut(mapped).catch(() => {});
        set({ redemptions: mapped });
        return;
      }
    } catch {
      // ignore
    }
    set({ redemptions: local });
  },

  savePromotion: async (input) => {
    const now = new Date().toISOString();
    const user = useAuthStore.getState().user;
    const existing = input.id ? get().promotions.find((p) => p.id === input.id) : undefined;
    const promo: Promotion = {
      ...input,
      id: input.id || `promo_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdBy: existing?.createdBy || user?.name || 'Admin',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      synced: false,
    };

    await db.promotions.put(promo);
    set((state) => ({
      promotions: existing
        ? state.promotions.map((p) => (p.id === promo.id ? promo : p))
        : [promo, ...state.promotions],
    }));

    void syncPromotionToSupabase(promo);
    return promo;
  },

  duplicatePromotion: async (id) => {
    const src = get().promotions.find((p) => p.id === id);
    if (!src) return null;
    const { id: _id, createdAt: _ca, updatedAt: _ua, ...rest } = src;
    return get().savePromotion({
      ...rest,
      name: `${src.name} (Copy)`,
      status: 'draft',
    });
  },

  setPromotionStatus: async (id, status) => {
    const target = get().promotions.find((p) => p.id === id);
    if (!target) return;
    const updated: Promotion = { ...target, status, updatedAt: new Date().toISOString(), synced: false };
    await db.promotions.put(updated);
    set((state) => ({
      promotions: state.promotions.map((p) => (p.id === id ? updated : p)),
    }));
    void syncPromotionToSupabase(updated);
  },

  deletePromotion: async (id) => {
    await db.promotions.delete(id);
    set((state) => ({
      promotions: state.promotions.filter((p) => p.id !== id),
    }));
    const client = getSupabaseClient();
    if (client) {
      void Promise.resolve(client.from('promotions').delete().eq('id', id)).catch(() => {});
    }
  },

  recordRedemptions: async (entries) => {
    if (entries.length === 0) return;
    const now = new Date().toISOString();
    const rows: PromotionRedemption[] = entries.map((e) => ({
      ...e,
      id: `pr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      redeemedAt: now,
    }));

    await db.promotionRedemptions.bulkPut(rows).catch(() => {});
    set((state) => ({ redemptions: [...rows, ...state.redemptions] }));

    const client = getSupabaseClient();
    if (client) {
      const rpcPayload = rows.map((r) => ({
        id: r.id,
        promotion_id: r.promotionId,
        invoice_id: r.invoiceId,
        invoice_number: r.invoiceNumber,
        customer_id: r.customerId || '',
        customer_name: r.customerName || '',
        discount_given: r.discountGiven,
        free_qty_given: r.freeQtyGiven,
        bill_amount: r.billAmount,
      }));
      const { error } = await client.rpc('validate_and_record_promotions', {
        p_redemptions: rpcPayload,
      });
      if (error && !/function|does not exist/i.test(error.message)) {
        throw new Error(error.message);
      }
    }
  },
}));
