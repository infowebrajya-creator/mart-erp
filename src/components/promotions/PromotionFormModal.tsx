import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search, Tag, Users, Calendar, Layers, ShieldCheck, X } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useProductStore } from '../../store/useProductStore';
import { useCustomerStore } from '../../store/useCustomerStore';
import { usePromotionStore } from '../../store/usePromotionStore';
import type {
  Promotion,
  PromotionDayFilter,
  PromotionScope,
  PromotionStatus,
  PromotionType,
} from '../../types';

interface PromotionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingPromotion?: Promotion | null;
  defaultScope?: PromotionScope;
  readOnly?: boolean;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const PromotionFormModal: React.FC<PromotionFormModalProps> = ({
  isOpen,
  onClose,
  editingPromotion,
  defaultScope = 'product',
  readOnly = false,
  onToast,
}) => {
  const { products } = useProductStore();
  const { customers, loadCustomers } = useCustomerStore();
  const { savePromotion } = usePromotionStore();

  const todayStr = new Date().toLocaleDateString('en-CA');
  const nextWeekStr = new Date(Date.now() + 7 * 86400_000).toLocaleDateString('en-CA');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('');
  const [scope, setScope] = useState<PromotionScope>(defaultScope);
  const [promoType, setPromoType] = useState<PromotionType>(
    defaultScope === 'bill' ? 'bill_discount' : 'buy_x_get_y'
  );
  const [status, setStatus] = useState<PromotionStatus>('active');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(nextWeekStr);
  const [startTime, setStartTime] = useState('00:00');
  const [endTime, setEndTime] = useState('23:59');
  const [priority, setPriority] = useState(10);
  const [allowStacking, setAllowStacking] = useState(false);

  // Discount / Offer config
  const [buyQty, setBuyQty] = useState(2);
  const [freeQty, setFreeQty] = useState(1);
  const [maxFreeQtyPerBill, setMaxFreeQtyPerBill] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'flat'>('percentage');
  const [discountValue, setDiscountValue] = useState(10);
  const [maxDiscountCap, setMaxDiscountCap] = useState('');
  const [specialPrice, setSpecialPrice] = useState(0);
  const [applicableQty, setApplicableQty] = useState('');
  const [minBillAmount, setMinBillAmount] = useState(500);

  // Products & Exclusions
  const [productIds, setProductIds] = useState<string[]>([]);
  const [excludedProductIds, setExcludedProductIds] = useState<string[]>([]);
  const [prodSearch, setProdSearch] = useState('');
  const [excSearch, setExcSearch] = useState('');

  // Conditions
  const [customerScope, setCustomerScope] = useState<'all' | 'selected'>('all');
  const [customerIds, setCustomerIds] = useState<string[]>([]);
  const [categoriesText, setCategoriesText] = useState('');
  const [brandsText, setBrandsText] = useState('');
  const [minPurchaseQty, setMinPurchaseQty] = useState('');
  const [maxRedemptions, setMaxRedemptions] = useState('');
  const [maxRedemptionsPerCustomer, setMaxRedemptionsPerCustomer] = useState('');
  const [dayFilter, setDayFilter] = useState<PromotionDayFilter>('all');
  const [excludeAlreadyDiscounted, setExcludeAlreadyDiscounted] = useState(false);

  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen && customers.length === 0) {
      void loadCustomers();
    }
  }, [isOpen, customers.length, loadCustomers]);

  useEffect(() => {
    if (!isOpen) return;
    if (editingPromotion) {
      setName(editingPromotion.name);
      setDescription(editingPromotion.description || '');
      setCode(editingPromotion.code || '');
      setScope(editingPromotion.scope);
      setPromoType(editingPromotion.promoType);
      setStatus(editingPromotion.status);
      setStartDate(editingPromotion.startDate);
      setEndDate(editingPromotion.endDate);
      setStartTime(editingPromotion.startTime || '00:00');
      setEndTime(editingPromotion.endTime || '23:59');
      setPriority(editingPromotion.priority ?? 10);
      setAllowStacking(Boolean(editingPromotion.allowStacking));

      setBuyQty(editingPromotion.discount.buyQty ?? 2);
      setFreeQty(editingPromotion.discount.freeQty ?? 1);
      setMaxFreeQtyPerBill(
        editingPromotion.discount.maxFreeQtyPerBill !== undefined
          ? String(editingPromotion.discount.maxFreeQtyPerBill)
          : ''
      );
      setDiscountType(editingPromotion.discount.discountType || 'percentage');
      setDiscountValue(editingPromotion.discount.discountValue ?? 10);
      setMaxDiscountCap(
        editingPromotion.discount.maxDiscountCap !== undefined
          ? String(editingPromotion.discount.maxDiscountCap)
          : ''
      );
      setSpecialPrice(editingPromotion.discount.specialPrice ?? 0);
      setApplicableQty(
        editingPromotion.discount.applicableQty !== undefined
          ? String(editingPromotion.discount.applicableQty)
          : ''
      );
      setMinBillAmount(editingPromotion.discount.minBillAmount ?? 500);

      setProductIds(editingPromotion.productIds || []);
      setExcludedProductIds(editingPromotion.excludedProductIds || []);
      setCustomerScope(editingPromotion.conditions.customerScope || 'all');
      setCustomerIds(editingPromotion.conditions.customerIds || []);
      setCategoriesText((editingPromotion.conditions.categories || []).join(', '));
      setBrandsText((editingPromotion.conditions.brands || []).join(', '));
      setMinPurchaseQty(
        editingPromotion.conditions.minPurchaseQty !== undefined
          ? String(editingPromotion.conditions.minPurchaseQty)
          : ''
      );
      setMaxRedemptions(
        editingPromotion.conditions.maxRedemptions !== undefined
          ? String(editingPromotion.conditions.maxRedemptions)
          : ''
      );
      setMaxRedemptionsPerCustomer(
        editingPromotion.conditions.maxRedemptionsPerCustomer !== undefined
          ? String(editingPromotion.conditions.maxRedemptionsPerCustomer)
          : ''
      );
      setDayFilter(editingPromotion.conditions.dayFilter || 'all');
      setExcludeAlreadyDiscounted(Boolean(editingPromotion.conditions.excludeAlreadyDiscounted));
    } else {
      setName('');
      setDescription('');
      setCode('');
      setScope(defaultScope);
      setPromoType(defaultScope === 'bill' ? 'bill_discount' : 'buy_x_get_y');
      setStatus('active');
      setStartDate(todayStr);
      setEndDate(nextWeekStr);
      setStartTime('00:00');
      setEndTime('23:59');
      setPriority(10);
      setAllowStacking(false);
      setBuyQty(2);
      setFreeQty(1);
      setMaxFreeQtyPerBill('');
      setDiscountType('percentage');
      setDiscountValue(10);
      setMaxDiscountCap('');
      setSpecialPrice(0);
      setApplicableQty('');
      setMinBillAmount(500);
      setProductIds([]);
      setExcludedProductIds([]);
      setCustomerScope('all');
      setCustomerIds([]);
      setCategoriesText('');
      setBrandsText('');
      setMinPurchaseQty('');
      setMaxRedemptions('');
      setMaxRedemptionsPerCustomer('');
      setDayFilter('all');
      setExcludeAlreadyDiscounted(false);
    }
    setProdSearch('');
    setExcSearch('');
  }, [isOpen, editingPromotion, defaultScope, todayStr, nextWeekStr]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 30);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [products, prodSearch]);

  const filteredExcludeProducts = useMemo(() => {
    const q = excSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 20);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [products, excSearch]);

  const toggleProduct = (id: string) => {
    if (readOnly) return;
    setProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleExcludedProduct = (id: string) => {
    if (readOnly) return;
    setExcludedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleCustomer = (id: string) => {
    if (readOnly) return;
    setCustomerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      onClose();
      return;
    }
    if (!name.trim()) {
      onToast('error', 'Missing Name', 'Please enter a Promotion Name.');
      return;
    }
    if (endDate < startDate) {
      onToast('error', 'Invalid Dates', 'End Date cannot be earlier than Start Date.');
      return;
    }

    setIsSaving(true);
    try {
      await savePromotion({
        id: editingPromotion?.id,
        name: name.trim(),
        description: description.trim(),
        code: code.trim() ? code.trim().toUpperCase() : undefined,
        scope,
        promoType: scope === 'bill' ? 'bill_discount' : promoType,
        status,
        startDate,
        endDate,
        startTime,
        endTime,
        priority: Number(priority) || 10,
        allowStacking,
        productIds: scope === 'bill' ? [] : productIds,
        excludedProductIds,
        discount: {
          buyQty: promoType === 'buy_x_get_y' ? Number(buyQty) || 1 : undefined,
          freeQty: promoType === 'buy_x_get_y' ? Number(freeQty) || 0 : undefined,
          maxFreeQtyPerBill: maxFreeQtyPerBill ? Number(maxFreeQtyPerBill) : undefined,
          discountType:
            scope === 'bill'
              ? discountType
              : promoType === 'pct_discount'
              ? 'percentage'
              : promoType === 'flat_discount'
              ? 'flat'
              : undefined,
          discountValue: Number(discountValue) || 0,
          maxDiscountCap: maxDiscountCap ? Number(maxDiscountCap) : undefined,
          specialPrice: promoType === 'special_price' ? Number(specialPrice) || 0 : undefined,
          applicableQty: applicableQty ? Number(applicableQty) : undefined,
          minBillAmount: scope === 'bill' ? Number(minBillAmount) || 0 : undefined,
        },
        conditions: {
          customerScope,
          customerIds: customerScope === 'selected' ? customerIds : [],
          categories: categoriesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          brands: brandsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          minPurchaseQty: minPurchaseQty ? Number(minPurchaseQty) : undefined,
          minBillAmount: scope === 'bill' ? Number(minBillAmount) || 0 : undefined,
          maxRedemptions: maxRedemptions ? Number(maxRedemptions) : undefined,
          maxRedemptionsPerCustomer: maxRedemptionsPerCustomer ? Number(maxRedemptionsPerCustomer) : undefined,
          dayFilter,
          excludeAlreadyDiscounted,
        },
      });
      onToast('success', editingPromotion ? 'Promotion Updated' : 'Promotion Created', `"${name.trim()}" saved.`);
      onClose();
    } catch (err: any) {
      onToast('error', 'Save Failed', err?.message || 'Unable to save promotion.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={readOnly ? 'View Promotion' : editingPromotion ? 'Edit Promotion' : '+ Create Promotion'}
      subtitle="Configure product offers, cart/bill discounts, schedule, and eligibility rules"
      maxWidth="4xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5 font-sans text-[#172B4D] max-h-[75vh] overflow-y-auto pr-1">
        {/* 1. Basic Information */}
        <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#123B70]">
            <Tag className="w-4 h-4 text-[#2563EB]" />
            <span>Basic Information</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Promotion Name *</label>
              <input
                type="text"
                required
                disabled={readOnly}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Weekend Buy 2 Get 1 Free"
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Promo Code (Optional)</label>
              <input
                type="text"
                disabled={readOnly}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. SAVE10"
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono uppercase focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Description</label>
              <input
                type="text"
                disabled={readOnly}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short offer description for staff..."
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Offer Scope</label>
              <select
                disabled={readOnly}
                value={scope}
                onChange={(e) => {
                  const next = e.target.value as PromotionScope;
                  setScope(next);
                  setPromoType(next === 'bill' ? 'bill_discount' : 'buy_x_get_y');
                }}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold"
              >
                <option value="product">Product-Based Offer</option>
                <option value="bill">Cart / Bill Level Offer</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Status</label>
              <select
                disabled={readOnly}
                value={status}
                onChange={(e) => setStatus(e.target.value as PromotionStatus)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold"
              >
                <option value="active">Active</option>
                <option value="scheduled">Scheduled</option>
                <option value="draft">Draft</option>
                <option value="paused">Paused</option>
              </select>
            </div>
          </div>

          {/* Schedule & Priority */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Start Date
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-9 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">End Date</label>
              <input
                type="date"
                disabled={readOnly}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-9 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Start Time</label>
              <input
                type="time"
                disabled={readOnly}
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-9 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">End Time</label>
              <input
                type="time"
                disabled={readOnly}
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full h-9 px-2 bg-white border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Priority</label>
              <input
                type="number"
                disabled={readOnly}
                value={priority}
                onChange={(e) => setPriority(parseInt(e.target.value) || 0)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
                title="Higher number = higher priority"
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={allowStacking}
                  onChange={(e) => setAllowStacking(e.target.checked)}
                  className="w-4 h-4 accent-[#2563EB]"
                />
                <span>Allow Stacking</span>
              </label>
            </div>
          </div>
        </div>

        {/* 2. Offer Type & Configuration */}
        <div className="p-4 bg-[#F5F9FF] border border-[#BFDBFE] rounded-xl space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#123B70]">
              <Layers className="w-4 h-4 text-[#2563EB]" />
              <span>{scope === 'bill' ? 'Cart / Bill Level Offer Configuration' : 'Product Offer Configuration'}</span>
            </div>

            {scope === 'product' && (
              <select
                disabled={readOnly}
                value={promoType}
                onChange={(e) => setPromoType(e.target.value as PromotionType)}
                className="h-8 px-2.5 bg-white border border-[#93C5FD] rounded-lg text-xs font-extrabold text-[#123B70]"
              >
                <option value="buy_x_get_y">Buy X Get Y Free</option>
                <option value="pct_discount">Percentage Discount (%)</option>
                <option value="flat_discount">Flat Discount (₹)</option>
                <option value="special_price">Special Selling Price (₹)</option>
              </select>
            )}
          </div>

          {scope === 'product' && promoType === 'buy_x_get_y' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Purchase Qty (X)</label>
                <input
                  type="number"
                  min={1}
                  disabled={readOnly}
                  value={buyQty}
                  onChange={(e) => setBuyQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Free Qty (Y)</label>
                <input
                  type="number"
                  min={1}
                  disabled={readOnly}
                  value={freeQty}
                  onChange={(e) => setFreeQty(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Max Free Qty / Bill (Opt.)</label>
                <input
                  type="number"
                  min={1}
                  disabled={readOnly}
                  value={maxFreeQtyPerBill}
                  onChange={(e) => setMaxFreeQtyPerBill(e.target.value)}
                  placeholder="Unlimited"
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
                />
              </div>
            </div>
          )}

          {scope === 'product' && (promoType === 'pct_discount' || promoType === 'flat_discount') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">
                  {promoType === 'pct_discount' ? 'Discount Percentage (%)' : 'Flat Discount Amount (₹)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={readOnly}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Max Discount Cap ₹ (Opt.)</label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={maxDiscountCap}
                  onChange={(e) => setMaxDiscountCap(e.target.value)}
                  placeholder="No cap"
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Min Purchase Qty (Opt.)</label>
                <input
                  type="number"
                  min={1}
                  disabled={readOnly}
                  value={minPurchaseQty}
                  onChange={(e) => setMinPurchaseQty(e.target.value)}
                  placeholder="1"
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
                />
              </div>
            </div>
          )}

          {scope === 'product' && promoType === 'special_price' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Promotional Selling Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={readOnly}
                  value={specialPrice}
                  onChange={(e) => setSpecialPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Applicable Qty / Bill (Opt.)</label>
                <input
                  type="number"
                  min={1}
                  disabled={readOnly}
                  value={applicableQty}
                  onChange={(e) => setApplicableQty(e.target.value)}
                  placeholder="All units"
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
                />
              </div>
            </div>
          )}

          {scope === 'bill' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Minimum Bill Amount (₹)</label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={minBillAmount}
                  onChange={(e) => setMinBillAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Discount Type</label>
                <select
                  disabled={readOnly}
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'percentage' | 'flat')}
                  className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="flat">Flat (₹)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">
                  Discount Value ({discountType === 'percentage' ? '%' : '₹'})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={readOnly}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Max Discount Cap (₹)</label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={maxDiscountCap}
                  onChange={(e) => setMaxDiscountCap(e.target.value)}
                  placeholder="No cap"
                  className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
                />
              </div>
            </div>
          )}

          {/* Product Picker (when Product-Based) */}
          {scope === 'product' && (
            <div className="pt-2 border-t border-[#BFDBFE] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-[#123B70]">
                  Applicable Products ({productIds.length} selected — leave empty to apply by Category/Brand or All)
                </span>
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Search name, SKU, barcode..."
                    className="w-full h-8 pl-8 pr-2 bg-white border border-[#CBD5E1] rounded-lg text-[11px]"
                  />
                </div>
              </div>

              <div className="max-h-36 overflow-y-auto bg-white border border-[#CBD5E1] rounded-lg divide-y divide-[#F1F5F9]">
                {filteredProducts.map((p) => {
                  const selected = productIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() => toggleProduct(p.id)}
                      className={`w-full px-3 py-1.5 text-left flex items-center justify-between text-xs cursor-pointer ${
                        selected ? 'bg-[#EFF6FF] font-bold text-[#1D4ED8]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <span className="truncate">
                        {p.name} <span className="text-[10px] font-mono text-[#64748B]">({p.sku} • ₹{p.saleRate})</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 3. Conditions & Restrictions */}
        <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#123B70]">
            <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
            <span>Conditions & Restrictions</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Categories (comma separated)</label>
              <input
                type="text"
                disabled={readOnly}
                value={categoriesText}
                onChange={(e) => setCategoriesText(e.target.value)}
                placeholder="e.g. Beverages, Snacks"
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Brands (comma separated)</label>
              <input
                type="text"
                disabled={readOnly}
                value={brandsText}
                onChange={(e) => setBrandsText(e.target.value)}
                placeholder="e.g. Amul, Parle"
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Day Applicability</label>
              <select
                disabled={readOnly}
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value as PromotionDayFilter)}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold"
              >
                <option value="all">All Days</option>
                <option value="weekdays">Weekdays Only (Mon–Fri)</option>
                <option value="weekends">Weekends Only (Sat–Sun)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1 flex items-center gap-1">
                <Users className="w-3 h-3" /> Customer Eligibility
              </label>
              <select
                disabled={readOnly}
                value={customerScope}
                onChange={(e) => setCustomerScope(e.target.value as 'all' | 'selected')}
                className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold"
              >
                <option value="all">All Customers</option>
                <option value="selected">Selected Customers Only</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Max Total Redemptions</label>
              <input
                type="number"
                min={1}
                disabled={readOnly}
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(e.target.value)}
                placeholder="Unlimited"
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">Max / Customer</label>
              <input
                type="number"
                min={1}
                disabled={readOnly}
                value={maxRedemptionsPerCustomer}
                onChange={(e) => setMaxRedemptionsPerCustomer(e.target.value)}
                placeholder="Unlimited"
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-lg text-xs font-mono"
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={excludeAlreadyDiscounted}
                  onChange={(e) => setExcludeAlreadyDiscounted(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>Exclude Already Discounted</span>
              </label>
            </div>
          </div>

          {customerScope === 'selected' && (
            <div className="bg-white border border-[#CBD5E1] rounded-lg p-2 max-h-32 overflow-y-auto flex flex-wrap gap-1.5">
              {customers.map((c) => {
                const sel = customerIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={readOnly}
                    onClick={() => toggleCustomer(c.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                      sel
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1]'
                    }`}
                  >
                    {c.name} {c.mobile ? `(${c.mobile})` : ''}
                  </button>
                );
              })}
            </div>
          )}

          {/* Excluded Products */}
          <div className="pt-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#B91C1C]">
                Excluded Products ({excludedProductIds.length})
              </span>
              <input
                type="text"
                value={excSearch}
                onChange={(e) => setExcSearch(e.target.value)}
                placeholder="Search products to exclude..."
                className="h-7 w-52 px-2.5 bg-white border border-[#CBD5E1] rounded-lg text-[11px]"
              />
            </div>
            {excSearch.trim() && (
              <div className="max-h-24 overflow-y-auto bg-white border border-[#FCA5A5] rounded-lg divide-y divide-[#FEF2F2]">
                {filteredExcludeProducts.map((p) => {
                  const exc = excludedProductIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() => toggleExcludedProduct(p.id)}
                      className={`w-full px-3 py-1 text-left flex items-center justify-between text-xs cursor-pointer ${
                        exc ? 'bg-red-50 text-[#B91C1C] font-bold' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span>{p.name}</span>
                      {exc && <X className="w-3.5 h-3.5 text-[#DC2626]" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-[#475569] cursor-pointer"
          >
            {readOnly ? 'Close' : 'Cancel'}
          </button>
          {!readOnly && (
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-lg text-xs font-extrabold bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : editingPromotion ? 'Update Promotion' : 'Save Promotion'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
};
