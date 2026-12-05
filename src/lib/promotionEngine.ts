import type {
  AppliedPromotionSnapshot,
  InvoiceItem,
  Product,
  Promotion,
  PromotionRedemption,
  PromotionStatus,
} from '../types';
import { calculateItemTaxes } from './taxCalculator';

export function getEffectivePromotionStatus(promo: Promotion, now: Date = new Date()): PromotionStatus {
  if (promo.status === 'draft' || promo.status === 'paused') return promo.status;

  const todayStr = now.toLocaleDateString('en-CA');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const timeStr = `${hh}:${mm}`;

  if (todayStr > promo.endDate || (todayStr === promo.endDate && timeStr > (promo.endTime || '23:59'))) {
    return 'expired';
  }
  if (todayStr < promo.startDate || (todayStr === promo.startDate && timeStr < (promo.startTime || '00:00'))) {
    return 'scheduled';
  }
  return 'active';
}

export function isPromotionActiveNow(promo: Promotion, now: Date = new Date()): boolean {
  if (promo.status === 'draft' || promo.status === 'paused' || promo.status === 'expired') {
    return false;
  }
  const effective = getEffectivePromotionStatus(promo, now);
  if (effective !== 'active') return false;

  const day = now.getDay(); // 0 = Sun, 6 = Sat
  const isWeekend = day === 0 || day === 6;
  if (promo.conditions.dayFilter === 'weekdays' && isWeekend) return false;
  if (promo.conditions.dayFilter === 'weekends' && !isWeekend) return false;

  return true;
}

function isCustomerEligible(
  promo: Promotion,
  customerId: string | undefined,
  redemptions: PromotionRedemption[]
): boolean {
  const { conditions } = promo;
  if (conditions.customerScope === 'selected') {
    if (!customerId || !conditions.customerIds.includes(customerId)) {
      return false;
    }
  }

  if (conditions.maxRedemptions !== undefined && conditions.maxRedemptions !== null) {
    const usedTotal = redemptions.filter((r) => r.promotionId === promo.id).length;
    if (usedTotal >= conditions.maxRedemptions) return false;
  }

  if (
    conditions.maxRedemptionsPerCustomer !== undefined &&
    conditions.maxRedemptionsPerCustomer !== null &&
    customerId
  ) {
    const usedByCustomer = redemptions.filter(
      (r) => r.promotionId === promo.id && r.customerId === customerId
    ).length;
    if (usedByCustomer >= conditions.maxRedemptionsPerCustomer) return false;
  }

  return true;
}

function isProductEligible(promo: Promotion, product: Product, item: InvoiceItem): boolean {
  if (promo.excludedProductIds.includes(product.id)) return false;

  if (promo.conditions.excludeAlreadyDiscounted) {
    const hasManualDisc =
      (item.addlDiscountPct || 0) > 0 ||
      (item.schemeDiscountPct || 0) > 0 && !item.appliedPromoId;
    if (hasManualDisc) return false;
  }

  const hasExplicitProducts = promo.productIds.length > 0;
  const hasCategories = promo.conditions.categories.length > 0;
  const hasBrands = promo.conditions.brands.length > 0;

  if (!hasExplicitProducts && !hasCategories && !hasBrands) {
    return true;
  }

  const matchProd = hasExplicitProducts && promo.productIds.includes(product.id);
  const matchCat =
    hasCategories &&
    promo.conditions.categories.some(
      (c) => c.trim().toLowerCase() === (product.category || '').trim().toLowerCase()
    );
  const matchBrand =
    hasBrands &&
    Boolean(product.brand) &&
    promo.conditions.brands.some(
      (b) => b.trim().toLowerCase() === (product.brand || '').trim().toLowerCase()
    );

  return matchProd || matchCat || matchBrand;
}

export interface CartPromoEvaluationResult {
  updatedItems: InvoiceItem[];
  billDiscountAmount: number;
  billDiscountPct: number;
  appliedPromotions: AppliedPromotionSnapshot[];
  bannerMessages: string[];
  nudgeMessages: string[];
  totalPromoSavings: number;
}

export function evaluateCartPromotions(params: {
  items: InvoiceItem[];
  products: Product[];
  promotions: Promotion[];
  redemptions?: PromotionRedemption[];
  customerId?: string;
  promoCode?: string;
  isInterstate?: boolean;
  now?: Date;
}): CartPromoEvaluationResult {
  const {
    items,
    products,
    promotions,
    redemptions = [],
    customerId,
    promoCode = '',
    isInterstate = false,
    now = new Date(),
  } = params;

  const cleanCode = promoCode.trim().toLowerCase();
  const productMap = new Map(products.map((p) => [p.id, p]));

  const activePromos = promotions
    .filter((p) => isPromotionActiveNow(p, now))
    .filter((p) => !p.code || p.code.trim().toLowerCase() === cleanCode)
    .filter((p) => isCustomerEligible(p, customerId, redemptions))
    .sort((a, b) => (b.priority || 0) - (a.priority || 0));

  const productPromos = activePromos.filter((p) => p.scope === 'product');
  const billPromos = activePromos.filter((p) => p.scope === 'bill');

  const appliedMap = new Map<string, AppliedPromotionSnapshot>();
  const bannerSet = new Set<string>();
  const nudgeSet = new Set<string>();

  const updatedItems: InvoiceItem[] = items.map((item) => {
    const baseRate = item.originalUnitRate ?? item.unitRate;
    const prod = productMap.get(item.productId);
    if (!prod || item.id.startsWith('custom_item_')) {
      return item;
    }

    const eligible = productPromos.filter((p) => {
      if (!isProductEligible(p, prod, item)) return false;
      const minQty = p.conditions.minPurchaseQty || 0;
      return item.qty >= minQty;
    });

    if (eligible.length === 0) {
      // Clear previously auto-applied promo if no longer eligible
      if (item.appliedPromoId) {
        const calc = calculateItemTaxes(
          item.qty,
          baseRate,
          0,
          item.addlDiscountPct,
          item.gstRate,
          item.taxType,
          isInterstate
        );
        return {
          ...item,
          unitRate: baseRate,
          originalUnitRate: undefined,
          freeQty: 0,
          schemeDiscountPct: 0,
          appliedPromoId: undefined,
          appliedPromoName: undefined,
          promoBadge: undefined,
          ...calc,
          discountPct: item.addlDiscountPct,
        };
      }
      return item;
    }

    // Score each eligible promotion to resolve conflicts by priority then highest savings
    type Candidate = {
      promo: Promotion;
      savings: number;
      freeQty: number;
      schemePct: number;
      newUnitRate: number;
      badge: string;
      banner: string;
    };

    const candidates: Candidate[] = [];
    for (const promo of eligible) {
      const d = promo.discount;
      if (promo.promoType === 'buy_x_get_y') {
        const buyX = Math.max(1, Number(d.buyQty || 1));
        const getY = Math.max(0, Number(d.freeQty || 0));
        if (item.qty >= buyX && getY > 0) {
          let free = Math.floor(item.qty / buyX) * getY;
          if (d.maxFreeQtyPerBill && d.maxFreeQtyPerBill > 0) {
            free = Math.min(free, d.maxFreeQtyPerBill);
          }
          const maxStockFree = Math.max(0, (item.availableStock || prod.stockQty) - item.qty);
          if (prod.stockQty > 0) {
            free = Math.min(free, Math.max(0, Math.floor(maxStockFree)));
          }
          if (free > 0) {
            candidates.push({
              promo,
              savings: free * baseRate,
              freeQty: free,
              schemePct: 0,
              newUnitRate: baseRate,
              badge: `BUY ${buyX} GET ${getY} FREE`,
              banner: `BUY ${buyX} GET ${getY} FREE APPLIED`,
            });
          }
        }
      } else if (promo.promoType === 'pct_discount') {
        const pct = Math.max(0, Math.min(100, Number(d.discountValue || 0)));
        if (pct > 0) {
          const lineGross = item.qty * baseRate;
          let discAmt = (lineGross * pct) / 100;
          if (d.maxDiscountCap && d.maxDiscountCap > 0) {
            discAmt = Math.min(discAmt, d.maxDiscountCap);
          }
          const effectivePct = lineGross > 0 ? Number(((discAmt / lineGross) * 100).toFixed(4)) : 0;
          candidates.push({
            promo,
            savings: discAmt,
            freeQty: 0,
            schemePct: effectivePct,
            newUnitRate: baseRate,
            badge: `${pct}% OFF`,
            banner: `${pct}% PRODUCT DISCOUNT APPLIED`,
          });
        }
      } else if (promo.promoType === 'flat_discount') {
        const flat = Math.max(0, Number(d.discountValue || 0));
        if (flat > 0) {
          const lineGross = item.qty * baseRate;
          const totalFlat = Math.min(lineGross, flat * item.qty);
          const effectivePct = lineGross > 0 ? Number(((totalFlat / lineGross) * 100).toFixed(4)) : 0;
          candidates.push({
            promo,
            savings: totalFlat,
            freeQty: 0,
            schemePct: effectivePct,
            newUnitRate: baseRate,
            badge: `₹${flat} OFF`,
            banner: `₹${flat} PRODUCT DISCOUNT APPLIED`,
          });
        }
      } else if (promo.promoType === 'special_price') {
        const sp = Number(d.specialPrice ?? baseRate);
        if (sp >= 0 && sp < baseRate) {
          const appQty = d.applicableQty && d.applicableQty > 0 ? Math.min(item.qty, d.applicableQty) : item.qty;
          const totalSavings = (baseRate - sp) * appQty;
          const blendedRate = Number(((baseRate * (item.qty - appQty) + sp * appQty) / item.qty).toFixed(2));
          candidates.push({
            promo,
            savings: totalSavings,
            freeQty: 0,
            schemePct: 0,
            newUnitRate: blendedRate,
            badge: `OFFER ₹${sp}`,
            banner: `SPECIAL PRICE ₹${sp} APPLIED (${promo.name})`,
          });
        }
      }
    }

    if (candidates.length === 0) return item;

    // Highest priority first, then highest savings
    candidates.sort((a, b) => {
      if (b.promo.priority !== a.promo.priority) return b.promo.priority - a.promo.priority;
      return b.savings - a.savings;
    });

    const winner = candidates[0];
    const calc = calculateItemTaxes(
      item.qty,
      winner.newUnitRate,
      winner.schemePct,
      item.addlDiscountPct,
      item.gstRate,
      item.taxType,
      isInterstate
    );

    bannerSet.add(winner.banner);
    const existingSnap = appliedMap.get(winner.promo.id);
    appliedMap.set(winner.promo.id, {
      promotionId: winner.promo.id,
      promotionName: winner.promo.name,
      code: winner.promo.code,
      scope: winner.promo.scope,
      promoType: winner.promo.promoType,
      discountGiven: Number(((existingSnap?.discountGiven || 0) + winner.savings).toFixed(2)),
      freeQtyGiven: (existingSnap?.freeQtyGiven || 0) + winner.freeQty,
      message: winner.banner,
    });

    return {
      ...item,
      originalUnitRate: baseRate,
      unitRate: winner.newUnitRate,
      freeQty: winner.freeQty,
      schemeDiscountPct: winner.schemePct,
      appliedPromoId: winner.promo.id,
      appliedPromoName: winner.promo.name,
      promoBadge: winner.badge,
      ...calc,
      discountPct: Number((winner.schemePct + item.addlDiscountPct).toFixed(2)),
    };
  });

  // Evaluate Cart / Bill Level Offers
  const eligibleSubtotal = updatedItems.reduce((sum, it) => sum + it.totalAmount, 0);
  let billDiscountAmount = 0;
  let billDiscountPct = 0;

  type BillCandidate = {
    promo: Promotion;
    discountAmt: number;
    pct: number;
  };
  const billCandidates: BillCandidate[] = [];

  for (const promo of billPromos) {
    const minBill = Number(promo.discount.minBillAmount || promo.conditions.minBillAmount || 0);
    if (eligibleSubtotal >= minBill && eligibleSubtotal > 0) {
      const val = Number(promo.discount.discountValue || 0);
      let disc =
        promo.discount.discountType === 'flat'
          ? Math.min(eligibleSubtotal, val)
          : (eligibleSubtotal * Math.min(100, val)) / 100;

      if (promo.discount.maxDiscountCap && promo.discount.maxDiscountCap > 0) {
        disc = Math.min(disc, promo.discount.maxDiscountCap);
      }
      disc = Math.round(disc * 100) / 100;
      if (disc > 0) {
        billCandidates.push({
          promo,
          discountAmt: disc,
          pct: promo.discount.discountType === 'percentage' ? val : 0,
        });
      }
    } else if (minBill > eligibleSubtotal && eligibleSubtotal > 0) {
      const gap = Math.ceil(minBill - eligibleSubtotal);
      if (gap > 0 && gap <= minBill * 0.5) {
        const label =
          promo.discount.discountType === 'flat'
            ? `₹${promo.discount.discountValue} OFF`
            : `${promo.discount.discountValue}% DISCOUNT`;
        nudgeSet.add(`ADD ₹${gap} MORE TO UNLOCK ${label}`);
      }
    }
  }

  if (billCandidates.length > 0) {
    billCandidates.sort((a, b) => {
      if (b.promo.priority !== a.promo.priority) return b.promo.priority - a.promo.priority;
      return b.discountAmt - a.discountAmt;
    });

    const chosenBills = billCandidates[0].promo.allowStacking
      ? billCandidates.filter((c) => c.promo.allowStacking || c === billCandidates[0])
      : [billCandidates[0]];

    for (const c of chosenBills) {
      billDiscountAmount = Math.min(eligibleSubtotal, Number((billDiscountAmount + c.discountAmt).toFixed(2)));
      const msg = `CONGRATULATIONS! YOU SAVED ₹${c.discountAmt.toFixed(0)} (${c.promo.name})`;
      bannerSet.add(msg);
      appliedMap.set(c.promo.id, {
        promotionId: c.promo.id,
        promotionName: c.promo.name,
        code: c.promo.code,
        scope: 'bill',
        promoType: c.promo.promoType,
        discountGiven: c.discountAmt,
        freeQtyGiven: 0,
        message: msg,
      });
    }
    if (chosenBills.length === 1 && chosenBills[0].pct > 0 && !chosenBills[0].promo.discount.maxDiscountCap) {
      billDiscountPct = chosenBills[0].pct;
    }
  }

  const appliedPromotions = Array.from(appliedMap.values());
  const totalPromoSavings = appliedPromotions.reduce((s, p) => s + p.discountGiven, 0);

  return {
    updatedItems,
    billDiscountAmount,
    billDiscountPct,
    appliedPromotions,
    bannerMessages: Array.from(bannerSet),
    nudgeMessages: Array.from(nudgeSet),
    totalPromoSavings: Number(totalPromoSavings.toFixed(2)),
  };
}
