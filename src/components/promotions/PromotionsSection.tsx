import React, { useEffect, useMemo, useState } from 'react';
import {
  Tag, Plus, Search, Eye, Edit3, Copy, Power, PowerOff, Trash2,
  BarChart3, ShoppingBag, Sparkles, Clock, CheckCircle2, FileText, AlertCircle
} from 'lucide-react';
import { usePromotionStore } from '../../store/usePromotionStore';
import { useProductStore } from '../../store/useProductStore';
import { useSalesStore } from '../../store/useSalesStore';
import { getEffectivePromotionStatus } from '../../lib/promotionEngine';
import { PromotionFormModal } from './PromotionFormModal';
import { PromotionReportsTab } from './PromotionReportsTab';
import type { Promotion, PromotionScope, PromotionStatus, PromotionType } from '../../types';

interface PromotionsSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

const PROMO_TYPE_LABELS: Record<PromotionType, string> = {
  buy_x_get_y: 'Buy X Get Y Free',
  pct_discount: '% Discount',
  flat_discount: 'Flat ₹ Discount',
  special_price: 'Special Selling Price',
  bill_discount: 'Cart / Bill Offer',
};

const STATUS_BADGE: Record<PromotionStatus, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  scheduled: 'bg-blue-50 text-blue-700 border-blue-200',
  expired: 'bg-slate-100 text-slate-600 border-slate-200',
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  paused: 'bg-orange-50 text-orange-700 border-orange-200',
};

function formatOfferSummary(p: Promotion): string {
  const d = p.discount;
  if (p.promoType === 'buy_x_get_y') {
    return `Buy ${d.buyQty || 1} Get ${d.freeQty || 1} Free`;
  }
  if (p.promoType === 'pct_discount') {
    return `${d.discountValue || 0}% OFF${d.maxDiscountCap ? ` (Max ₹${d.maxDiscountCap})` : ''}`;
  }
  if (p.promoType === 'flat_discount') {
    return `₹${d.discountValue || 0} OFF`;
  }
  if (p.promoType === 'special_price') {
    return `Special ₹${d.specialPrice || 0}`;
  }
  const disc =
    d.discountType === 'flat' ? `₹${d.discountValue || 0} OFF` : `${d.discountValue || 0}% OFF`;
  return `Min ₹${d.minBillAmount || 0} → ${disc}`;
}

export const PromotionsSection: React.FC<PromotionsSectionProps> = ({ onToast }) => {
  const {
    promotions,
    redemptions,
    loadPromotions,
    loadRedemptions,
    duplicatePromotion,
    setPromotionStatus,
    deletePromotion,
  } = usePromotionStore();
  const { products, loadProducts } = useProductStore();
  const { invoices, loadInvoices } = useSalesStore();

  const [activeTab, setActiveTab] = useState<'all' | 'bill' | 'reports'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'startDate' | 'name'>('priority');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formScope, setFormScope] = useState<PromotionScope>('product');
  const [editingPromo, setEditingPromo] = useState<Promotion | null>(null);
  const [isViewOnly, setIsViewOnly] = useState(false);

  useEffect(() => {
    void loadPromotions(true);
    void loadRedemptions();
    if (products.length === 0) void loadProducts();
    if (invoices.length === 0) void loadInvoices();
  }, []);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);

  const enrichedPromos = useMemo(() => {
    return promotions.map((p) => ({
      ...p,
      effectiveStatus: getEffectivePromotionStatus(p),
    }));
  }, [promotions]);

  const kpis = useMemo(() => {
    let active = 0;
    let upcoming = 0;
    let expired = 0;
    let draft = 0;
    for (const p of enrichedPromos) {
      if (p.effectiveStatus === 'active') active++;
      else if (p.effectiveStatus === 'scheduled') upcoming++;
      else if (p.effectiveStatus === 'expired') expired++;
      else if (p.effectiveStatus === 'draft') draft++;
    }
    return { total: enrichedPromos.length, active, upcoming, expired, draft };
  }, [enrichedPromos]);

  const filteredPromos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedPromos
      .filter((p) => {
        if (activeTab === 'bill' && p.scope !== 'bill') return false;
        if (statusFilter !== 'all' && p.effectiveStatus !== statusFilter) return false;
        if (typeFilter !== 'all' && p.promoType !== typeFilter) return false;
        if (q) {
          const matchName = p.name.toLowerCase().includes(q);
          const matchCode = (p.code || '').toLowerCase().includes(q);
          if (!matchName && !matchCode) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'startDate') return b.startDate.localeCompare(a.startDate);
        return (b.priority || 0) - (a.priority || 0);
      });
  }, [enrichedPromos, activeTab, statusFilter, typeFilter, searchQuery, sortBy]);

  const handleOpenCreate = (scope: PromotionScope = 'product') => {
    setEditingPromo(null);
    setIsViewOnly(false);
    setFormScope(scope);
    setIsFormOpen(true);
  };

  const handleToggleActive = async (p: Promotion & { effectiveStatus: PromotionStatus }) => {
    const isCurrentlyActive = p.status === 'active' || p.status === 'scheduled';
    const nextStatus: PromotionStatus = isCurrentlyActive ? 'paused' : 'active';
    const actionLabel = isCurrentlyActive ? 'deactivate' : 'activate';
    if (!window.confirm(`Are you sure you want to ${actionLabel} "${p.name}"?`)) return;
    await setPromotionStatus(p.id, nextStatus);
    onToast('success', `Promotion ${isCurrentlyActive ? 'Deactivated' : 'Activated'}`, `"${p.name}" is now ${nextStatus}.`);
  };

  const handleDelete = async (p: Promotion) => {
    if (!window.confirm(`Delete promotion "${p.name}" permanently? Historical invoices will remain intact.`)) return;
    await deletePromotion(p.id);
    onToast('success', 'Promotion Deleted', `"${p.name}" removed.`);
  };

  const handleDuplicate = async (p: Promotion) => {
    await duplicatePromotion(p.id);
    onToast('success', 'Promotion Duplicated', `Created draft copy of "${p.name}".`);
  };

  return (
    <div className="space-y-4 font-sans text-[#172B4D] md:text-[#171B1F]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 md:bg-white md:border md:border-[#CDD2D6] md:p-4">
        <div>
          <h2 className="text-lg sm:text-xl md:text-[22px] md:leading-[28px] md:tracking-[-0.25px] font-black md:font-semibold text-[#10213F] md:text-[#171B1F] flex items-center gap-2">
            <Tag className="w-5 h-5 text-[#2563EB] md:text-[#1F4E8C]" />
            <span>Promotions &amp; Offers</span>
          </h2>
          <p className="text-xs md:text-sm text-[#64748B] md:text-[#4C555E]">
            Manage product offers, Buy X Get Y deals, cart/bill discounts, and promotion performance reports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleOpenCreate(activeTab === 'bill' ? 'bill' : 'product')}
            className="px-4 py-2 md:min-h-[44px] rounded-xl md:rounded-[6px] bg-[#2563EB] md:bg-[#1F4E8C] hover:bg-[#1D4ED8] md:hover:bg-[#163B6B] text-white text-xs md:text-sm font-extrabold md:font-semibold flex items-center gap-1.5 shadow-sm md:shadow-none cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Create Promotion</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 md:gap-3">
        {[
          { label: 'Total Promotions', value: kpis.total, icon: <Sparkles className="w-4 h-4 text-[#2563EB] md:text-[#1F4E8C]" />, bg: 'bg-[#EFF6FF] md:bg-[#ECF0FF]' },
          { label: 'Active', value: kpis.active, icon: <CheckCircle2 className="w-4 h-4 text-[#15803D]" />, bg: 'bg-[#ECFDF5] md:bg-[#E7F6EC]' },
          { label: 'Upcoming', value: kpis.upcoming, icon: <Clock className="w-4 h-4 text-[#0284C7] md:text-[#1F4E8C]" />, bg: 'bg-[#F0F9FF] md:bg-[#ECF0FF]' },
          { label: 'Expired', value: kpis.expired, icon: <AlertCircle className="w-4 h-4 text-[#64748B] md:text-[#4C555E]" />, bg: 'bg-[#F1F5F9] md:bg-[#EDEFF0]' },
          { label: 'Draft', value: kpis.draft, icon: <FileText className="w-4 h-4 text-[#D97706] md:text-[#E8A317]" />, bg: 'bg-[#FFFBEB] md:bg-[#FFEEDA]' },
        ].map((card) => (
          <div key={card.label} className="p-3 md:p-4 bg-white border border-[#D8E1EC] md:border-[#CDD2D6] rounded-xl md:rounded-none flex items-center justify-between shadow-2xs md:shadow-none">
            <div>
              <div className="text-[10px] md:text-xs font-bold md:font-medium uppercase md:normal-case text-[#64748B] md:text-[#4C555E]">{card.label}</div>
              <div className="text-xl md:text-2xl font-black md:font-bold font-mono md:font-sans tabular-nums text-[#10213F] md:text-[#171B1F] mt-0.5">{card.value}</div>
            </div>
            <div className={`p-2 rounded-lg md:rounded-[6px] ${card.bg}`}>{card.icon}</div>
          </div>
        ))}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#D8E1EC] md:border-[#CDD2D6] rounded-xl md:rounded-[6px] p-1.5 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-3.5 py-1.5 rounded-lg md:rounded-[6px] text-xs md:text-sm font-extrabold md:font-semibold flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'all' ? 'bg-[#10213F] md:bg-[#1F4E8C] text-white' : 'text-[#475569] md:text-[#4C555E] hover:bg-slate-100 md:hover:bg-[#EDEFF0]'
          }`}
        >
          <Tag className="w-3.5 h-3.5" /> All Promotions
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bill')}
          className={`px-3.5 py-1.5 rounded-lg md:rounded-[6px] text-xs md:text-sm font-extrabold md:font-semibold flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'bill' ? 'bg-[#10213F] md:bg-[#1F4E8C] text-white' : 'text-[#475569] md:text-[#4C555E] hover:bg-slate-100 md:hover:bg-[#EDEFF0]'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" /> Cart / Bill Level Offers
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className={`px-3.5 py-1.5 rounded-lg md:rounded-[6px] text-xs md:text-sm font-extrabold md:font-semibold flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'reports' ? 'bg-[#10213F] md:bg-[#1F4E8C] text-white' : 'text-[#475569] md:text-[#4C555E] hover:bg-slate-100 md:hover:bg-[#EDEFF0]'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" /> Promotion Reports
        </button>
      </div>

      {activeTab === 'reports' ? (
        <PromotionReportsTab promotions={promotions} redemptions={redemptions} invoices={invoices} />
      ) : (
        <>
          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center gap-2.5 bg-white border border-[#D8E1EC] rounded-xl p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search promotion name or promo code..."
                className="w-full h-9 pl-8 pr-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-bold"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="scheduled">Upcoming</option>
              <option value="expired">Expired</option>
              <option value="draft">Draft</option>
              <option value="paused">Paused</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 px-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-bold"
            >
              <option value="all">All Types</option>
              <option value="buy_x_get_y">Buy X Get Y Free</option>
              <option value="pct_discount">% Discount</option>
              <option value="flat_discount">Flat ₹ Discount</option>
              <option value="special_price">Special Selling Price</option>
              <option value="bill_discount">Cart / Bill Offer</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-9 px-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-bold"
            >
              <option value="priority">Sort: Priority</option>
              <option value="startDate">Sort: Start Date</option>
              <option value="name">Sort: Name (A–Z)</option>
            </select>
          </div>

          {/* Mobile Cards (< 768px) */}
          <div className="md:hidden space-y-2.5 pb-16">
            {filteredPromos.length === 0 ? (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-xs text-[#64748B]">
                No promotions found. Click <strong>+ Create Promotion</strong> to add your first offer.
              </div>
            ) : (
              filteredPromos.map((p) => (
                <div key={p.id} className="bg-white border border-[#E2E8F0] rounded-xl p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#10213F] truncate">{p.name}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        {PROMO_TYPE_LABELS[p.promoType]}{p.code ? ` • Code: ${p.code}` : ''}
                      </div>
                    </div>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border shrink-0 ${
                        STATUS_BADGE[p.effectiveStatus]
                      }`}
                    >
                      {p.effectiveStatus === 'scheduled' ? 'Upcoming' : p.effectiveStatus}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-[#F1F5F9]">
                    <span className="font-mono font-semibold text-[#15803D]">{formatOfferSummary(p)}</span>
                    <span className="font-mono text-[11px] text-[#64748B]">{p.startDate} → {p.endDate}</span>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPromo(p);
                        setIsViewOnly(false);
                        setIsFormOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-medium text-[#334155] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(p)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-medium text-[#334155] cursor-pointer"
                    >
                      {p.status === 'active' || p.status === 'scheduled' ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-medium text-[#DC2626] cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Promotions Table (>= 768px Desktop & Tablet) */}
          <div className="hidden md:block bg-white border border-[#CDD2D6] rounded-none overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#EDEFF0] text-[#4C555E] text-[13px] font-medium border-b border-[#CDD2D6]">
                <tr>
                  <th className="py-2.5 px-3">Promotion name</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Applicable products</th>
                  <th className="py-2.5 px-3">Discount / offer</th>
                  <th className="py-2.5 px-3">Start date</th>
                  <th className="py-2.5 px-3">End date</th>
                  <th className="py-2.5 px-3">Start</th>
                  <th className="py-2.5 px-3">End</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredPromos.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-[#64748B]">
                      No promotions found. Click <strong>+ Create Promotion</strong> to add your first offer.
                    </td>
                  </tr>
                ) : (
                  filteredPromos.map((p) => {
                    const prodSummary =
                      p.scope === 'bill'
                        ? 'Entire Cart / Bill'
                        : p.productIds.length > 0
                        ? `${p.productIds.length} Product(s): ${p.productIds
                            .slice(0, 2)
                            .map((id) => productMap.get(id) || id)
                            .join(', ')}${p.productIds.length > 2 ? '...' : ''}`
                        : p.conditions.categories.length > 0
                        ? `Categories: ${p.conditions.categories.join(', ')}`
                        : 'All Products';

                    return (
                      <tr key={p.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[#10213F]">{p.name}</div>
                          {p.code && (
                            <span className="inline-block mt-0.5 text-[10px] font-mono px-1.5 py-0.2 bg-slate-100 border border-slate-200 rounded">
                              CODE: {p.code}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#334155]">
                          {PROMO_TYPE_LABELS[p.promoType]}
                        </td>
                        <td className="py-2.5 px-3 text-[#475569] max-w-[180px] truncate" title={prodSummary}>
                          {prodSummary}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-extrabold text-[#15803D]">
                          {formatOfferSummary(p)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#64748B]">{p.startDate}</td>
                        <td className="py-2.5 px-3 font-mono text-[#64748B]">{p.endDate}</td>
                        <td className="py-2.5 px-3 font-mono text-[#64748B]">{p.startTime}</td>
                        <td className="py-2.5 px-3 font-mono text-[#64748B]">{p.endTime}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                              STATUS_BADGE[p.effectiveStatus]
                            }`}
                          >
                            {p.effectiveStatus === 'scheduled' ? 'Upcoming' : p.effectiveStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPromo(p);
                                setIsViewOnly(true);
                                setIsFormOpen(true);
                              }}
                              className="p-1.5 rounded hover:bg-slate-100 text-[#475569] cursor-pointer"
                              title="View"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPromo(p);
                                setIsViewOnly(false);
                                setIsFormOpen(true);
                              }}
                              className="p-1.5 rounded hover:bg-blue-50 text-[#2563EB] cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicate(p)}
                              className="p-1.5 rounded hover:bg-purple-50 text-[#7C3AED] cursor-pointer"
                              title="Duplicate"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(p)}
                              className={`p-1.5 rounded cursor-pointer ${
                                p.status === 'active' || p.status === 'scheduled'
                                  ? 'hover:bg-orange-50 text-[#D97706]'
                                  : 'hover:bg-emerald-50 text-[#15803D]'
                              }`}
                              title={p.status === 'active' || p.status === 'scheduled' ? 'Deactivate' : 'Activate'}
                            >
                              {p.status === 'active' || p.status === 'scheduled' ? (
                                <PowerOff className="w-3.5 h-3.5" />
                              ) : (
                                <Power className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(p)}
                              className="p-1.5 rounded hover:bg-red-50 text-[#DC2626] cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        </>
      )}

      <PromotionFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        editingPromotion={editingPromo}
        defaultScope={formScope}
        readOnly={isViewOnly}
        onToast={onToast}
      />
    </div>
  );
};
