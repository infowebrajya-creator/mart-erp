import React, { useState, useEffect, useMemo } from 'react';
import { 
  Users, AlertCircle, IndianRupee, Search, 
  Plus, Share2, Download, Phone, 
  ArrowDownRight, X,
  ChevronLeft, ChevronRight, Receipt, Wallet, BookOpen, UserCheck, TrendingUp, Edit2, Trash2, MoreHorizontal
} from 'lucide-react';
import {
  IosLargeTitleBar,
  IosInsetGroup,
  IosListRow,
  IosSegmentedControl,
  IosSearchField,
  IosBottomSheet,
  IosActionMenu,
  IosEmptyState,
} from '../ios';
import { useCustomerStore } from '../../store/useCustomerStore';
import { useSalesStore } from '../../store/useSalesStore';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { db } from '../../lib/db';
import { getSupabaseClient } from '../../lib/supabase';
import { Customer, Supplier } from '../../types';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { VendorModal } from '../inventory/VendorModal';

interface CustomersSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const CustomersSection: React.FC<CustomersSectionProps> = ({ onToast }) => {
  const { customers, loadCustomers, addCustomer, updateCustomer, deleteCustomer, recordCustomerPayment, settleDueWithWallet } = useCustomerStore();
  const { invoices, loadInvoices } = useSalesStore();
  const { suppliers, loadSuppliers } = usePurchaseStore();
  const shopProfile = useSettingsStore((state) => state.shopProfile);

  const [ledgerTab, setLedgerTab] = useState<'customers' | 'suppliers'>('customers');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'due'>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [mobileMoreMenuOpen, setMobileMoreMenuOpen] = useState(false);
  const [mobileSheetCustomerId, setMobileSheetCustomerId] = useState<string | null>(null);
  const [vendorModalState, setVendorModalState] = useState<{ open: boolean; vendor: Supplier | null }>({
    open: false,
    vendor: null,
  });
  const [detailTab, setDetailTab] = useState<'summary' | 'bills' | 'wallet' | 'ledger' | 'details'>('summary');
  
  // Payment Collection Modal State
  const [selectedCustForPayment, setSelectedCustForPayment] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState<'cash' | 'upi'>('cash');
  const [payNotes, setPayNotes] = useState('');
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);

  // New Customer Modal State
  const [isNewCustModalOpen, setIsNewCustModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newGstin, setNewGstin] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newInitialCredit, setNewInitialCredit] = useState(0);

  // Edit Customer & Total Due Modal State
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editGstin, setEditGstin] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCreditBalance, setEditCreditBalance] = useState(0);
  const [editWalletBalance, setEditWalletBalance] = useState(0);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const handleOpenEditCustomer = (cust: Customer) => {
    setEditingCustomer(cust);
    setEditName(cust.name);
    setEditMobile(cust.mobile || '');
    setEditGstin(cust.gstin || '');
    setEditAddress(cust.address || '');
    setEditCreditBalance(cust.creditBalance || 0);
    setEditWalletBalance(cust.walletBalance || 0);
  };

  const handleSaveEditCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer || !editName.trim()) {
      onToast('error', 'Name Required', 'Customer name cannot be empty.');
      return;
    }
    setIsSavingEdit(true);
    try {
      await updateCustomer(editingCustomer.id, {
        name: editName.trim(),
        mobile: editMobile.trim(),
        gstin: editGstin.trim().toUpperCase(),
        address: editAddress.trim(),
        creditBalance: Math.max(0, Number(editCreditBalance) || 0),
        walletBalance: Math.max(0, Number(editWalletBalance) || 0),
      });
      setEditingCustomer(null);
    } catch {
      onToast('error', 'Update Failed', 'Could not update customer details.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteCustomer = async (cust: Customer) => {
    if (!window.confirm(`Delete customer "${cust.name}"? This cannot be undone.`)) return;
    try {
      await deleteCustomer(cust.id);
      if (selectedCustomerId === cust.id) {
        setSelectedCustomerId(null);
      }
    } catch {
      onToast('error', 'Delete Failed', 'Could not delete customer.');
    }
  };

  useEffect(() => {
    loadCustomers();
    loadInvoices();
  }, [loadCustomers, loadInvoices]);

  const realCustomers = customers.filter(c => c.name.toLowerCase() !== 'cash customer');
  const totalOutstanding = realCustomers.reduce((sum, c) => sum + (c.creditBalance || 0), 0);
  const customersWithDue = realCustomers.filter(c => (c.creditBalance || 0) > 0);

  const filteredCustomers = realCustomers.filter(c => {
    const matchesSearch = 
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.mobile && c.mobile.includes(searchQuery)) ||
      (c.gstin && c.gstin.toLowerCase().includes(searchQuery.toLowerCase()));

    if (filterMode === 'due') {
      return matchesSearch && (c.creditBalance || 0) > 0;
    }
    return matchesSearch;
  });

  // Client-side pagination for snappy performance across mobile & laptop
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterMode]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const paginatedCustomers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredCustomers.slice(start, start + pageSize);
  }, [filteredCustomers, currentPage, pageSize]);

  const selectedCustomer = useMemo(() => {
    if (selectedCustomerId) {
      const found = filteredCustomers.find((c) => c.id === selectedCustomerId);
      if (found) return found;
    }
    return paginatedCustomers[0] || null;
  }, [selectedCustomerId, filteredCustomers, paginatedCustomers]);

  const customerAnalytics = useMemo(() => {
    if (!selectedCustomer) return null;
    const targetMobile = (selectedCustomer.mobile || '').replace(/\D/g, '');
    const targetName = selectedCustomer.name.trim().toLowerCase();

    const custInvoices = invoices
      .filter((inv) => {
        if (inv.status === 'cancelled') return false;
        const invMob = (inv.customerMobile || '').replace(/\D/g, '');
        if (targetMobile && invMob && invMob === targetMobile) return true;
        return inv.customerName.trim().toLowerCase() === targetName;
      })
      .sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());

    const totalVisits = custInvoices.length;
    const totalSpent = custInvoices.reduce((s, inv) => s + Number(inv.netPayable || 0), 0);
    const avgBillValue = totalVisits > 0 ? totalSpent / totalVisits : 0;
    const lastVisitDate = custInvoices[0]?.date || '';

    // Top 5 products purchased
    const productMap = new Map<string, { name: string; qty: number; unit: string; amount: number }>();
    for (const inv of custInvoices) {
      for (const it of inv.items || []) {
        const key = it.productName;
        const existing = productMap.get(key);
        if (existing) {
          existing.qty = Number((existing.qty + it.qty).toFixed(3));
          existing.amount += it.totalAmount || 0;
        } else {
          productMap.set(key, {
            name: it.productName,
            qty: Number(it.qty.toFixed(3)),
            unit: it.unit || 'Pcs',
            amount: it.totalAmount || 0,
          });
        }
      }
    }
    const topProducts = Array.from(productMap.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    // Monthly spend (last 4 months)
    const now = new Date();
    const monthlySpend: { label: string; amount: number }[] = [];
    for (let i = 3; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-IN', { month: 'short' });
      const amt = custInvoices
        .filter((inv) => (inv.date || '').startsWith(ym))
        .reduce((s, inv) => s + Number(inv.netPayable || 0), 0);
      monthlySpend.push({ label, amount: amt });
    }
    const maxMonthly = Math.max(1, ...monthlySpend.map((m) => m.amount));

    // Wallet events
    const walletInvoices = custInvoices.filter(
      (inv) => (inv.walletAdded && inv.walletAdded > 0) || (inv.walletUsed && inv.walletUsed > 0)
    );

    return {
      custInvoices,
      totalVisits,
      totalSpent,
      avgBillValue,
      lastVisitDate,
      topProducts,
      monthlySpend,
      maxMonthly,
      walletInvoices,
    };
  }, [selectedCustomer, invoices]);

  const handleOpenPayment = (cust: Customer) => {
    setSelectedCustForPayment(cust);
    setPayAmount(cust.creditBalance || 0);
    setPayMode('cash');
    setPayNotes('');
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustForPayment || payAmount <= 0) {
      onToast('error', 'Invalid Amount', 'Please enter a payment amount greater than zero.');
      return;
    }

    setIsSubmittingPay(true);
    try {
      await recordCustomerPayment(selectedCustForPayment.id, payAmount, payMode, payNotes.trim());
      onToast('success', 'Payment Received', `₹${payAmount} recorded for ${selectedCustForPayment.name}. Balance updated.`);
      setSelectedCustForPayment(null);
    } catch (err: any) {
      onToast('error', 'Failed to record payment', err.message);
    } finally {
      setIsSubmittingPay(false);
    }
  };
  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onToast('error', 'Name Required', 'Please enter customer or business name.');
      return;
    }

    const trimmedName = newName.trim();
    const cleanPhone = newMobile.trim();

    // Prevent duplicate party creation in UI
    const existing = customers.find((c) => 
      c.name.toLowerCase() === trimmedName.toLowerCase() ||
      (cleanPhone && c.mobile && c.mobile.trim() === cleanPhone)
    );

    if (existing) {
      onToast('info', 'Customer Already Exists', `Party "${existing.name}" is already in your Khata directory.`);
      setIsNewCustModalOpen(false);
      return;
    }

    try {
      await addCustomer({
        name: trimmedName,
        mobile: cleanPhone || '',
        gstin: newGstin.trim() || undefined,
        address: newAddress.trim() || undefined,
        creditBalance: newInitialCredit || 0,
        isActive: true
      });

      onToast('success', 'Customer Added', `${trimmedName} saved to directory.`);
      setIsNewCustModalOpen(false);
      setNewName('');
      setNewMobile('');
      setNewGstin('');
      setNewAddress('');
      setNewInitialCredit(0);
    } catch (err: any) {
      onToast('error', 'Failed to save customer', err.message);
    }
  };

  const handleSendWhatsAppStatement = (cust: Customer) => {
    const cleanPhone = (cust.mobile || '').replace(/\D/g, '');
    const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    const message = [
      `📢 *KHATA STATEMENT / PAYMENT REMINDER*`,
      `*${shopProfile.shopName.toUpperCase()}*`,
      `--------------------------------`,
      `Dear ${cust.name},`,
      `This is a friendly statement of your account with us:`,
      `*Outstanding Balance Due: ₹${(cust.creditBalance || 0).toFixed(2)}*`,
      `--------------------------------`,
      shopProfile.upiId ? `Pay via UPI VPA: *${shopProfile.upiId}*` : '',
      shopProfile.bankName ? `Bank: ${shopProfile.bankName} | A/C: ${shopProfile.accountNo} | IFSC: ${shopProfile.ifscCode}` : '',
      `Phone: ${shopProfile.phone}`,
      `--------------------------------`,
      `Thank you for your prompt settlement! 🙏`
    ].filter(Boolean).join('\n');

    const waUrl = targetPhone
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    window.open(waUrl, '_blank');
  };

  const handleExportCSV = () => {
    const headers = ['ID', 'Customer Name', 'Mobile', 'GSTIN', 'Address', 'Credit Balance', 'Created At'];
    const rows = realCustomers.map(c => [
      c.id,
      `"${c.name.replace(/"/g, '""')}"`,
      `"${c.mobile || ''}"`,
      `"${c.gstin || ''}"`,
      `"${(c.address || '').replace(/"/g, '""')}"`,
      (c.creditBalance || 0).toFixed(2),
      c.createdAt
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `customers_khata_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast('success', 'Export Complete', `${realCustomers.length} customer records exported to CSV.`);
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] gap-3 font-sans text-[#172B4D] pb-24 md:pb-2">
      {/* ===================================================================== */}
      {/* MOBILE iOS 27 VIEW (< 768px)                                          */}
      {/* ===================================================================== */}
      <div className="md:hidden space-y-4">
        <IosLargeTitleBar
          title="Khata"
          leadingAction={
            <button
              type="button"
              onClick={() => setMobileMoreMenuOpen(true)}
              aria-label="Khata options"
              className="w-11 h-11 rounded-full bg-[rgba(118,118,128,0.12)] text-[#0066CC] flex items-center justify-center cursor-pointer"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>
          }
          trailingActions={
            <button
              type="button"
              onClick={() => {
                if (ledgerTab === 'suppliers') {
                  setVendorModalState({ open: true, vendor: null });
                } else {
                  setIsNewCustModalOpen(true);
                }
              }}
              aria-label={ledgerTab === 'suppliers' ? 'Add vendor' : 'Add customer'}
              className="w-11 h-11 rounded-full bg-[#0066CC] text-white flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>
          }
        >
          <IosSegmentedControl
            value={ledgerTab}
            onChange={(val) => {
              setLedgerTab(val);
              if (val === 'suppliers') void loadSuppliers();
            }}
            options={[
              { id: 'customers', label: 'Customers' },
              { id: 'suppliers', label: `Suppliers (${suppliers.filter((s) => (s.balancePayable || 0) > 0).length})` },
            ]}
          />

          {ledgerTab === 'customers' ? (
            <>
              <IosSearchField
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search"
              />
              <IosSegmentedControl
                value={filterMode}
                onChange={setFilterMode}
                options={[
                  { id: 'all', label: `All (${realCustomers.length})` },
                  { id: 'due', label: `Udhar due (${customersWithDue.length})` },
                ]}
              />
            </>
          ) : (
            <IosSearchField
              value={supplierSearch}
              onChange={setSupplierSearch}
              placeholder="Search suppliers"
            />
          )}
        </IosLargeTitleBar>

        {ledgerTab === 'customers' ? (
          <>
            <IosInsetGroup>
              <IosListRow
                title="Total udhar"
                subtitle={`${customersWithDue.length} account(s) due`}
                trailing={
                  <span className="text-[17px] font-semibold text-[#D70015] tabular-nums">
                    {formatCurrency(totalOutstanding)}
                  </span>
                }
              />
              <IosListRow
                title="Total customers"
                trailing={
                  <span className="text-[17px] font-semibold text-black tabular-nums">
                    {realCustomers.length}
                  </span>
                }
              />
            </IosInsetGroup>

            {filteredCustomers.length === 0 ? (
              <IosEmptyState
                icon={<Users className="w-6 h-6" />}
                title={realCustomers.length === 0 ? 'No customers yet' : 'No matching customers'}
                description={
                  realCustomers.length === 0
                    ? 'Add customers to track Udhar, advance wallet, and WhatsApp statements.'
                    : 'Try a different name, mobile number, or filter.'
                }
                actionLabel={realCustomers.length === 0 ? 'Add customer' : 'Clear filters'}
                onAction={() => {
                  if (realCustomers.length === 0) {
                    setIsNewCustModalOpen(true);
                  } else {
                    setSearchQuery('');
                    setFilterMode('all');
                  }
                }}
              />
            ) : (
              <>
                <IosInsetGroup header={`${filteredCustomers.length} accounts`}>
                  {paginatedCustomers.map((cust) => {
                    const netBal = Number(((cust.walletBalance || 0) - (cust.creditBalance || 0)).toFixed(2));
                    const isDue = netBal < 0;
                    const isAdvance = netBal > 0;
                    return (
                      <IosListRow
                        key={cust.id}
                        title={cust.name}
                        subtitle={cust.mobile || cust.gstin || 'No phone number'}
                        trailing={
                          <div className="text-right tabular-nums">
                            <div
                              className={`text-[17px] font-semibold ${
                                isDue ? 'text-[#D70015]' : isAdvance ? 'text-[#15803D]' : 'text-black'
                              }`}
                            >
                              {formatCurrency(Math.abs(netBal))}
                            </div>
                            <div className="text-[12px] text-[rgba(60,60,67,0.68)]">
                              {isDue ? 'Udhar due' : isAdvance ? 'Advance' : 'Settled'}
                            </div>
                          </div>
                        }
                        showChevron
                        onClick={() => setMobileSheetCustomerId(cust.id)}
                      />
                    );
                  })}
                </IosInsetGroup>

                {totalPages > 1 && (
                  <div className="flex items-center justify-between gap-2 px-1">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="min-h-[44px] px-4 rounded-full bg-white text-[#0066CC] text-[15px] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Previous
                    </button>
                    <span className="text-[15px] text-[rgba(60,60,67,0.68)] tabular-nums">
                      Page {currentPage} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="min-h-[44px] px-4 rounded-full bg-white text-[#0066CC] text-[15px] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <IosInsetGroup>
              <IosListRow
                title="Total supplier payables"
                trailing={
                  <span className="text-[17px] font-semibold text-[#D70015] tabular-nums">
                    {formatCurrency(suppliers.reduce((s, sup) => s + Number(sup.balancePayable || 0), 0))}
                  </span>
                }
              />
              <IosListRow
                title="Total suppliers"
                trailing={
                  <span className="text-[17px] font-semibold text-black tabular-nums">
                    {suppliers.length}
                  </span>
                }
              />
            </IosInsetGroup>

            {(() => {
              const filteredSuppliers = suppliers.filter((s) => {
                const q = supplierSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  s.name.toLowerCase().includes(q) ||
                  (s.mobile || '').includes(q) ||
                  (s.gstin || '').toLowerCase().includes(q)
                );
              });
              if (filteredSuppliers.length === 0) {
                return (
                  <IosEmptyState
                    icon={<BookOpen className="w-6 h-6" />}
                    title="No suppliers found"
                    description="Add a vendor or scan a purchase bill to track supplier payables."
                    actionLabel="Add vendor"
                    onAction={() => setVendorModalState({ open: true, vendor: null })}
                  />
                );
              }
              return (
                <IosInsetGroup header={`${filteredSuppliers.length} suppliers`}>
                  {filteredSuppliers.map((sup) => {
                    const payable = Number(sup.balancePayable || 0);
                    return (
                      <IosListRow
                        key={sup.id}
                        title={sup.name}
                        subtitle={[sup.contactPerson, sup.mobile, sup.gstin].filter(Boolean).join(' · ') || 'Tap to edit vendor'}
                        trailing={
                          <div className="text-right tabular-nums">
                            <div className={`text-[17px] font-semibold ${payable > 0 ? 'text-[#D70015]' : 'text-[#15803D]'}`}>
                              {payable > 0 ? formatCurrency(payable) : 'Settled'}
                            </div>
                            {payable > 0 && (
                              <div className="text-[12px] text-[rgba(60,60,67,0.68)]">Payable</div>
                            )}
                          </div>
                        }
                        showChevron
                        onClick={() => setVendorModalState({ open: true, vendor: sup })}
                      />
                    );
                  })}
                </IosInsetGroup>
              );
            })()}
          </>
        )}
      </div>

      {/* Mobile Customer Detail Bottom Sheet */}
      {(() => {
        const sheetCustomer = mobileSheetCustomerId
          ? realCustomers.find((c) => c.id === mobileSheetCustomerId) || null
          : null;
        if (!sheetCustomer) return null;
        const netBal = Number(((sheetCustomer.walletBalance || 0) - (sheetCustomer.creditBalance || 0)).toFixed(2));
        const isDue = netBal < 0;
        const isAdvance = netBal > 0;
        const custInvoices = invoices
          .filter(
            (inv) =>
              (sheetCustomer.mobile && inv.customerMobile === sheetCustomer.mobile) ||
              (sheetCustomer.name && inv.customerName?.toLowerCase() === sheetCustomer.name.toLowerCase())
          )
          .slice(0, 5);

        return (
          <IosBottomSheet
            isOpen={Boolean(sheetCustomer)}
            onClose={() => setMobileSheetCustomerId(null)}
            title={sheetCustomer.name}
            subtitle={sheetCustomer.mobile || sheetCustomer.gstin || 'Customer account'}
            detent="large"
          >
            <div className="space-y-4">
              <IosInsetGroup>
                <IosListRow
                  title={isAdvance ? 'Advance wallet' : isDue ? 'Total udhar' : 'Khata balance'}
                  trailing={
                    <span className={`text-[20px] font-bold tabular-nums ${isDue ? 'text-[#D70015]' : 'text-[#15803D]'}`}>
                      {formatCurrency(Math.abs(netBal))}
                    </span>
                  }
                />
              </IosInsetGroup>

              <IosInsetGroup>
                {isDue && (
                  <IosListRow
                    title="Receive payment"
                    subtitle="Record cash or UPI collection"
                    leading={<ArrowDownRight className="w-5 h-5 text-[#0066CC]" />}
                    showChevron
                    onClick={() => {
                      setMobileSheetCustomerId(null);
                      handleOpenPayment(sheetCustomer);
                    }}
                  />
                )}
                <IosListRow
                  title="Send WhatsApp statement"
                  subtitle="Share Khata balance on WhatsApp"
                  leading={<Share2 className="w-5 h-5 text-[#0066CC]" />}
                  showChevron
                  onClick={() => handleSendWhatsAppStatement(sheetCustomer)}
                />
                <IosListRow
                  title="Edit customer"
                  subtitle="Update name, phone, GSTIN or opening due"
                  leading={<Edit2 className="w-5 h-5 text-[#0066CC]" />}
                  showChevron
                  onClick={() => {
                    setMobileSheetCustomerId(null);
                    handleOpenEditCustomer(sheetCustomer);
                  }}
                />
              </IosInsetGroup>

              {custInvoices.length > 0 && (
                <IosInsetGroup header="Recent bills">
                  {custInvoices.map((inv) => (
                    <IosListRow
                      key={inv.id}
                      title={inv.invoiceNumber}
                      subtitle={`${formatDate(inv.date)} · ${inv.items.length} items`}
                      trailing={
                        <span className="text-[15px] font-semibold text-black tabular-nums">
                          {formatCurrency(inv.netPayable)}
                        </span>
                      }
                    />
                  ))}
                </IosInsetGroup>
              )}

              <IosInsetGroup>
                <IosListRow
                  title="Delete customer"
                  destructive
                  onClick={() => {
                    setMobileSheetCustomerId(null);
                    void handleDeleteCustomer(sheetCustomer);
                  }}
                />
              </IosInsetGroup>
            </div>
          </IosBottomSheet>
        );
      })()}

      {/* Mobile Khata More Menu */}
      <IosActionMenu
        isOpen={mobileMoreMenuOpen}
        onClose={() => setMobileMoreMenuOpen(false)}
        title="Khata options"
        items={[
          {
            id: 'export-csv',
            label: 'Export CSV',
            subtitle: 'Download customer Khata balances',
            icon: <Download className="w-5 h-5" />,
            onSelect: handleExportCSV,
          },
          {
            id: 'switch-ledger',
            label: ledgerTab === 'customers' ? 'View supplier payables' : 'View customer Khata',
            subtitle: ledgerTab === 'customers' ? 'Check balances owed to suppliers' : 'Return to customer receivables',
            icon: <BookOpen className="w-5 h-5" />,
            onSelect: () => {
              const next = ledgerTab === 'customers' ? 'suppliers' : 'customers';
              setLedgerTab(next);
              if (next === 'suppliers') void loadSuppliers();
            },
          },
        ]}
      />

      {/* ===================================================================== */}
      {/* DESKTOP & TABLET VIEW (>= 768px — UNTOUCHED)                          */}
      {/* ===================================================================== */}
      {/* Ledger Switcher: Customer Khata | Supplier Payables */}
      <div className="hidden md:flex items-center justify-between flex-wrap gap-2">
        <div className="inline-flex bg-white border border-[#CDD2D6] rounded-[6px] p-1 gap-1">
          <button
            type="button"
            onClick={() => setLedgerTab('customers')}
            className={`px-3.5 py-1.5 rounded-[6px] text-sm font-semibold cursor-pointer transition-colors ${
              ledgerTab === 'customers' ? 'bg-[#1F4E8C] text-white' : 'text-[#4C555E] hover:bg-[#EDEFF0]'
            }`}
          >
            Customer Khata (Receivables)
          </button>
          <button
            type="button"
            onClick={() => {
              setLedgerTab('suppliers');
              void loadSuppliers();
            }}
            className={`px-3.5 py-1.5 rounded-[6px] text-sm font-semibold cursor-pointer transition-colors tabular-nums ${
              ledgerTab === 'suppliers' ? 'bg-[#1F4E8C] text-white' : 'text-[#4C555E] hover:bg-[#EDEFF0]'
            }`}
          >
            Supplier Payables ({suppliers.filter((s) => (s.balancePayable || 0) > 0).length})
          </button>
        </div>
      </div>

      <div className="hidden md:flex md:flex-col md:gap-3">
      {ledgerTab === 'suppliers' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 bg-white border border-[#D8E1EC] rounded-xl shadow-xs">
              <div className="text-xs font-bold text-[#64748B] uppercase">Total Suppliers</div>
              <div className="text-2xl font-black font-mono text-[#172B4D] mt-1">{suppliers.length}</div>
            </div>
            <div className="p-4 bg-white border border-[#FCA5A5] bg-[#FEF2F2]/40 rounded-xl shadow-xs">
              <div className="text-xs font-bold text-[#B91C1C] uppercase">Total Supplier Payables</div>
              <div className="text-2xl font-black font-mono text-[#DC2626] mt-1">
                {formatCurrency(suppliers.reduce((s, sup) => s + Number(sup.balancePayable || 0), 0))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#D8E1EC] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder="Search supplier name, mobile, GSTIN..."
                className="w-full h-9 pl-8 pr-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const headers = ['Supplier Name', 'Mobile', 'GSTIN', 'Balance Payable'];
                const rows = suppliers.map((s) => [
                  `"${(s.name || '').replace(/"/g, '""')}"`,
                  `"${s.mobile || ''}"`,
                  `"${s.gstin || ''}"`,
                  Number(s.balancePayable || 0).toFixed(2),
                ]);
                const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
                const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `supplier-payables-${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                onToast('success', 'CSV Exported', `Exported ${suppliers.length} supplier(s).`);
              }}
              className="h-9 px-3.5 rounded-lg bg-[#0F766E] hover:bg-[#0D6960] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download CSV
            </button>
            <button
              type="button"
              onClick={() => setVendorModalState({ open: true, vendor: null })}
              className="h-9 px-3.5 rounded-lg bg-[#2161E8] hover:bg-[#174FC5] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Vendor
            </button>
          </div>

          <div className="bg-white border border-[#D8E1EC] rounded-xl overflow-x-auto shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] uppercase text-[10px] font-extrabold border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3">Supplier Name</th>
                  <th className="py-2.5 px-3">Mobile</th>
                  <th className="py-2.5 px-3">GSTIN</th>
                  <th className="py-2.5 px-3 text-right">Balance Payable</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {suppliers
                  .filter((s) => {
                    const q = supplierSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      s.name.toLowerCase().includes(q) ||
                      (s.mobile || '').toLowerCase().includes(q) ||
                      (s.gstin || '').toLowerCase().includes(q)
                    );
                  })
                  .map((sup: Supplier) => (
                    <tr key={sup.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-bold text-[#172B4D]">
                        <div>{sup.name}</div>
                        {(sup.contactPerson || sup.address) && (
                          <div className="text-[11px] font-normal text-[#64748B] truncate max-w-[220px]">
                            {[sup.contactPerson, sup.address].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#64748B]">{sup.mobile || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-[#64748B]">{sup.gstin || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#DC2626]">
                        {formatCurrency(sup.balancePayable || 0)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setVendorModalState({ open: true, vendor: sup })}
                          className="px-2.5 py-1 rounded bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#10213F] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" /> Edit
                        </button>
                        {(sup.balancePayable || 0) > 0 ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const raw = window.prompt(`Enter payment amount for ${sup.name} (Due: ₹${sup.balancePayable}):`, String(sup.balancePayable));
                              if (!raw) return;
                              const amt = parseFloat(raw);
                              if (!Number.isFinite(amt) || amt <= 0) return;
                              const nextBal = Math.max(0, Number(((sup.balancePayable || 0) - amt).toFixed(2)));
                              await db.suppliers.update(sup.id, { balancePayable: nextBal });
                              const client = getSupabaseClient();
                              if (client) {
                                void Promise.resolve(
                                  client.from('suppliers').update({ balance_payable: nextBal }).eq('id', sup.id)
                                ).catch(() => {});
                              }
                              await loadSuppliers();
                              onToast('success', 'Payment Recorded', `Updated ${sup.name} balance to ₹${nextBal.toFixed(2)}.`);
                            }}
                            className="px-2.5 py-1 rounded bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Record Payment
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#15803D] font-bold">Settled</span>
                        )}
                        </div>
                      </td>
                    </tr>
                  ))}
                {suppliers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#64748B]">
                      No suppliers recorded yet. Suppliers are added automatically from Purchase Bill Scanner.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <>
      {/* 1. TOP METRICS ROW */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 shrink-0">
        <div className="p-4 bg-white border border-[#CDD2D6] rounded-none">
          <span className="text-sm font-medium text-[#4C555E]">Total customers</span>
          <div className="text-[32px] leading-[36px] tracking-[-0.5px] font-bold text-[#171B1F] tabular-nums mt-1">{realCustomers.length}</div>
          <p className="text-sm text-[#4C555E] mt-1 truncate">Active parties &amp; accounts</p>
        </div>

        <div className="p-4 bg-white border border-[#CDD2D6] rounded-none">
          <span className="text-sm font-medium text-[#4C555E]">Total udhar / due</span>
          <div className="text-[32px] leading-[36px] tracking-[-0.5px] font-bold text-[#C62828] tabular-nums mt-1">{formatCurrency(totalOutstanding)}</div>
          <p className="text-sm text-[#4C555E] mt-1 truncate">Across {customersWithDue.length} party account(s)</p>
        </div>

        <div className="col-span-2 lg:col-span-1 p-4 bg-white border border-[#CDD2D6] rounded-none">
          <span className="text-sm font-medium text-[#4C555E]">Accounts due</span>
          <div className="text-[32px] leading-[36px] tracking-[-0.5px] font-bold text-[#171B1F] tabular-nums mt-1">{customersWithDue.length} Parties</div>
          <p className="text-sm text-[#4C555E] mt-1 truncate">Require follow-up &amp; collection</p>
        </div>
      </div>

      {/* 2. SEARCH, FILTER CHIPS & ACTION BAR */}
      <div className="bg-white border border-[#CDD2D6] rounded-none p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#4C555E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customer by name, mobile, GSTIN..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
            />
          </div>

          <div className="flex items-center gap-1.5 text-sm shrink-0">
            <button
              onClick={() => setFilterMode('all')}
              className={`px-3 min-h-[40px] rounded-[6px] border font-medium transition-all cursor-pointer tabular-nums ${
                filterMode === 'all' ? 'bg-[#1F4E8C] text-white border-[#1F4E8C]' : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'
              }`}
            >
              All ({realCustomers.length})
            </button>
            <button
              onClick={() => setFilterMode('due')}
              className={`px-3 min-h-[40px] rounded-[6px] border font-medium transition-all cursor-pointer tabular-nums ${
                filterMode === 'due' ? 'bg-[#C62828] text-white border-[#C62828]' : 'bg-white text-[#4C555E] border-[#CDD2D6] hover:bg-[#EDEFF0]'
              }`}
            >
              Due Udhar ({customersWithDue.length})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleExportCSV}
            className="px-3 min-h-[40px] bg-white hover:bg-[#EDEFF0] border border-[#CDD2D6] text-[#171B1F] rounded-[6px] text-sm font-medium flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#4C555E]" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
          <button
            onClick={() => setIsNewCustModalOpen(true)}
            className="px-4 min-h-[40px] bg-[#1F4E8C] hover:bg-[#163B6B] text-white border border-[#1F4E8C] rounded-[6px] text-sm font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {/* 3. CUSTOMER LIST (DESKTOP TABLE & MOBILE CARDS) */}
      <div className="bg-white border border-[#CDD2D6] rounded-none overflow-hidden flex flex-col shrink-0">
        {/* Desktop Scrollable Table View */}
        <div className="hidden md:block overflow-x-auto overflow-y-auto max-h-[260px]">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-[#EDEFF0] text-[#4C555E] font-medium sticky top-0 border-b border-[#CDD2D6] text-[13px]">
              <tr>
                <th className="p-3">Customer / party</th>
                <th className="p-3">Contact</th>
                <th className="p-3">GSTIN / address</th>
                <th className="p-3 text-right">Khata balance</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[#64748B] italic">
                    No customers found matching "{searchQuery}"
                  </td>
                </tr>
              ) : (
                paginatedCustomers.map((cust) => {
                  const hasDue = (cust.creditBalance || 0) > 0;
                  const isSelected = selectedCustomer?.id === cust.id;
                  return (
                    <tr
                      key={cust.id}
                      onClick={() => setSelectedCustomerId(cust.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#DBEAFE]/70' : 'hover:bg-[#F0F6FF]'
                      }`}
                    >
                      <td className="p-3 font-bold text-[#172B4D]">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-blue-100 text-[#2563EB] font-black flex items-center justify-center shrink-0 text-xs">
                            {cust.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#172B4D]">{cust.name}</div>
                            <div className="text-[10px] text-[#64748B]">Member since {formatDate(cust.createdAt)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 font-mono text-[#64748B]">
                        {cust.mobile ? (
                          <div className="flex items-center gap-1 text-[#172B4D]">
                            <Phone className="w-3.5 h-3.5 text-[#2563EB]" />
                            <span>{cust.mobile}</span>
                          </div>
                        ) : (
                          <span className="italic text-[11px]">Not provided</span>
                        )}
                      </td>
                      <td className="p-3 text-[#64748B] max-w-[200px] truncate">
                        {cust.gstin && <div className="font-mono text-[10px] text-[#123B70] font-bold">GSTIN: {cust.gstin}</div>}
                        {cust.address ? <div className="truncate text-[11px]">{cust.address}</div> : <span className="italic text-[11px]">-</span>}
                      </td>
                      <td className="p-3 text-right font-mono">
                        {(() => {
                          const netBal = Number(((cust.walletBalance || 0) - (cust.creditBalance || 0)).toFixed(2));
                          if (netBal < 0) {
                            return (
                              <>
                                <div className="text-sm font-black text-red-600">{formatCurrency(Math.abs(netBal))}</div>
                                <span className="text-[9px] font-bold uppercase text-red-500 bg-red-50 px-1.5 py-0.2 rounded">Due (Udhar)</span>
                              </>
                            );
                          }
                          if (netBal > 0) {
                            return (
                              <>
                                <div className="text-sm font-black text-[#15803D]">{formatCurrency(netBal)}</div>
                                <span className="text-[9px] font-bold uppercase text-[#15803D] bg-emerald-50 px-1.5 py-0.2 rounded">Wallet (Advance)</span>
                              </>
                            );
                          }
                          return <div className="text-sm font-black text-emerald-700">{formatCurrency(0)}</div>;
                        })()}
                        {(cust.loyaltyPoints || 0) > 0 && (
                          <div className="mt-0.5">
                            <span className="text-[10px] font-bold font-mono text-[#854D0E] bg-[#FEFCE8] border border-[#FDE047] px-1.5 py-0.2 rounded">
                              ★ {cust.loyaltyPoints} pts
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {hasDue && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenPayment(cust);
                              }}
                              className="px-2.5 py-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-2xs transition-all cursor-pointer active:scale-95"
                              title="Record received cash/UPI payment"
                            >
                              <ArrowDownRight className="w-3.5 h-3.5" />
                              <span>Receive</span>
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSendWhatsAppStatement(cust);
                            }}
                            className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Send WhatsApp Khata Statement"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditCustomer(cust);
                            }}
                            className="p-1.5 text-[#2161E8] hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Customer & Total Due"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteCustomer(cust);
                            }}
                            className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Customer"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {/* Mobile Card View */}
        <div className="block md:hidden p-2.5 space-y-2.5 overflow-y-auto flex-1">
          {filteredCustomers.length === 0 ? (
            <div className="py-12 text-center text-[#64748B] italic text-xs">
              No customers found.
            </div>
          ) : (
            paginatedCustomers.map((cust) => {
              const hasDue = (cust.creditBalance || 0) > 0;
              return (
                <div key={cust.id} className="p-3 bg-[#F8FAFC] border border-[#D8E1EC] rounded-xl space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-xs font-bold text-[#172B4D]">{cust.name}</div>
                      {cust.mobile && (
                        <div className="text-[11px] font-mono text-[#64748B] flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-[#2563EB]" />
                          <span>{cust.mobile}</span>
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className={`text-sm font-mono font-black ${hasDue ? 'text-red-600' : 'text-emerald-700'}`}>
                        {formatCurrency(cust.creditBalance || 0)}
                      </div>
                      <span className="text-[10px] text-[#64748B]">{hasDue ? 'Due Udhar' : 'Zero Balance'}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#D8E1EC]">
                    <button
                      onClick={() => handleSendWhatsAppStatement(cust)}
                      className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>WhatsApp Bill</span>
                    </button>

                    {hasDue && (
                      <button
                        onClick={() => handleOpenPayment(cust)}
                        className="px-3 py-1 bg-[#2563EB] text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-2xs transition-all cursor-pointer active:scale-95"
                      >
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        <span>Receive Payment</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Scalable Mobile & Desktop Pagination Footer */}
        {filteredCustomers.length > 0 && (
          <div className="px-3 py-2 border-t border-[#D8E1EC] bg-[#F8FAFC] flex flex-wrap items-center justify-between text-xs text-[#64748B] gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <span>
                Showing <span className="font-bold text-[#172B4D]">{(currentPage - 1) * pageSize + 1}</span> to{' '}
                <span className="font-bold text-[#172B4D]">{Math.min(currentPage * pageSize, filteredCustomers.length)}</span> of{' '}
                <span className="font-bold text-[#172B4D]">{filteredCustomers.length}</span> customers
              </span>
              <div className="hidden sm:flex items-center gap-1 text-[11px]">
                <span className="text-[#94A3B8]">| Per page:</span>
                {[25, 50, 100].map((sz) => (
                  <button
                    key={sz}
                    onClick={() => { setPageSize(sz); setCurrentPage(1); }}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${pageSize === sz ? 'bg-[#2563EB] text-white font-bold' : 'hover:bg-slate-200 text-slate-700'}`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-[#D8E1EC] font-semibold bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F5F9FF] text-[#172B4D] transition-colors cursor-pointer flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 font-mono font-bold text-[#172B4D]">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-[#D8E1EC] font-semibold bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F5F9FF] text-[#172B4D] transition-colors cursor-pointer flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3B. SELECTED CUSTOMER INFORMATION & LEDGER PANEL */}
      {selectedCustomer && customerAnalytics && (
        <div className="bg-white border border-[#CDD2D6] rounded-none overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Customer Profile & Quick Actions */}
          <div className="lg:col-span-3 bg-[#EDEFF0]/40 border-b lg:border-b-0 lg:border-r border-[#CDD2D6] p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-full bg-[#1F4E8C] text-white font-bold flex items-center justify-center text-sm shrink-0">
                {selectedCustomer.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-base font-semibold text-[#171B1F] truncate">{selectedCustomer.name}</div>
                <div className="text-xs text-[#4C555E] tabular-nums">
                  {selectedCustomer.mobile || 'No Phone'}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenEditCustomer(selectedCustomer)}
                  className="p-1.5 rounded-[6px] bg-white border border-[#CDD2D6] hover:bg-[#ECF0FF] text-[#1F4E8C] cursor-pointer"
                  title="Edit Customer & Due"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteCustomer(selectedCustomer)}
                  className="p-1.5 rounded-[6px] bg-white border border-[#CDD2D6] hover:bg-[#FFEDEA] text-[#C62828] cursor-pointer"
                  title="Delete Customer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-3 rounded-none bg-white border border-[#CDD2D6] space-y-2">
              {(() => {
                const netBal = Number(((selectedCustomer.walletBalance || 0) - (selectedCustomer.creditBalance || 0)).toFixed(2));
                const isDue = netBal < 0;
                const isAdvance = netBal > 0;
                return (
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-[#4C555E] font-medium">
                        {isAdvance ? 'Wallet (Advance)' : isDue ? 'Total Due (Udhar)' : 'Khata Balance'}
                      </div>
                      <div className={`text-xl font-bold tabular-nums ${isDue ? 'text-[#C62828]' : 'text-[#15803D]'}`}>
                        {formatCurrency(Math.abs(netBal))}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isDue && (
                        <button
                          type="button"
                          onClick={() => handleOpenPayment(selectedCustomer)}
                          className="px-3 py-1.5 rounded-[6px] bg-[#1F4E8C] hover:bg-[#163B6B] text-white text-xs font-semibold cursor-pointer"
                        >
                          Pay
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSendWhatsAppStatement(selectedCustomer)}
                        className="px-2.5 py-1.5 rounded-[6px] bg-[#E7F6EC] hover:opacity-90 text-[#15803D] border border-[#15803D] text-xs font-semibold cursor-pointer flex items-center gap-1"
                      >
                        <Share2 className="w-3 h-3" /> Remind
                      </button>
                    </div>
                  </div>
                );
              })()}
              {(selectedCustomer.creditBalance || 0) > 0 && (selectedCustomer.walletBalance || 0) > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const settled = await settleDueWithWallet(selectedCustomer.id);
                    if (settled > 0) {
                      onToast('success', 'Due Adjusted', `Settled ${formatCurrency(settled)} from Wallet against Due.`);
                    }
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] border border-[#BFDBFE] text-xs font-extrabold cursor-pointer transition-colors"
                >
                  Adjust Wallet → Due ({formatCurrency(Math.min(selectedCustomer.creditBalance || 0, selectedCustomer.walletBalance || 0))})
                </button>
              )}
            </div>

            <div className="text-xs space-y-1 text-[#475569]">
              <div className="flex justify-between">
                <span>Last Bill Date:</span>
                <span className="font-mono font-bold text-[#10213F]">
                  {customerAnalytics.lastVisitDate ? formatDate(customerAnalytics.lastVisitDate) : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Total Lifetime Spend:</span>
                <span className="font-mono font-black text-[#15803D]">
                  {formatCurrency(customerAnalytics.totalSpent)}
                </span>
              </div>
            </div>
          </div>

          {/* Right Tabbed Information Area */}
          <div className="lg:col-span-9 flex flex-col">
            <div className="px-4 pt-2.5 border-b border-[#D8E1EC] bg-[#F8FAFC] flex items-center gap-1 overflow-x-auto">
              {[
                { id: 'summary', label: 'Summary', icon: TrendingUp },
                { id: 'bills', label: `Bills (${customerAnalytics.custInvoices.length})`, icon: Receipt },
                { id: 'wallet', label: 'Wallet', icon: Wallet },
                { id: 'ledger', label: 'Ledger', icon: BookOpen },
                { id: 'details', label: 'Details', icon: UserCheck },
              ].map((t) => {
                const Icon = t.icon;
                const active = detailTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id as any)}
                    className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 border-b-2 cursor-pointer transition-colors shrink-0 ${
                      active
                        ? 'border-[#2161E8] text-[#2161E8] bg-white rounded-t-lg'
                        : 'border-transparent text-[#64748B] hover:text-[#10213F]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 flex-1">
              {detailTab === 'summary' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  {/* Visit & Bill KPIs */}
                  <div className="md:col-span-3 space-y-2.5">
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1] flex items-center justify-between">
                      <span className="text-xs text-[#475569]">Total Store Visits</span>
                      <span className="text-base font-black font-mono text-[#10213F]">
                        {customerAnalytics.totalVisits}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1] flex items-center justify-between">
                      <span className="text-xs text-[#475569]">Avg Bill Value</span>
                      <span className="text-base font-black font-mono text-[#10213F]">
                        {formatCurrency(customerAnalytics.avgBillValue)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1] flex items-center justify-between">
                      <span className="text-xs text-[#475569]">Total Spent</span>
                      <span className="text-base font-black font-mono text-[#15803D]">
                        {formatCurrency(customerAnalytics.totalSpent)}
                      </span>
                    </div>
                  </div>

                  {/* Monthly Spend Mini Chart */}
                  <div className="md:col-span-4 p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1] flex flex-col justify-between">
                    <div className="text-xs font-black text-[#10213F] mb-2">Monthly Amount Spent</div>
                    <div className="flex items-end justify-between gap-2 h-28 pt-2">
                      {customerAnalytics.monthlySpend.map((m) => {
                        const pct = Math.max(6, Math.round((m.amount / customerAnalytics.maxMonthly) * 100));
                        return (
                          <div key={m.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                            <span className="text-[10px] font-mono font-bold text-[#15294D]">
                              {m.amount > 0 ? `₹${Math.round(m.amount)}` : '0'}
                            </span>
                            <div
                              className="w-full bg-[#2161E8] rounded-t-md transition-all"
                              style={{ height: `${m.amount > 0 ? pct : 4}%`, opacity: m.amount > 0 ? 1 : 0.2 }}
                            />
                            <span className="text-[10px] font-bold text-[#64748B]">{m.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Top 5 Products Purchased */}
                  <div className="md:col-span-5 p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1]">
                    <div className="text-xs font-black text-[#10213F] mb-2">Top 5 Products Purchased</div>
                    {customerAnalytics.topProducts.length === 0 ? (
                      <div className="text-xs text-[#64748B] py-6 text-center">No purchase history yet.</div>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="text-[#64748B] border-b border-[#DFE6F1]">
                            <th className="py-1">Item</th>
                            <th className="py-1 text-right">Qty</th>
                            <th className="py-1 text-right">Spent</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {customerAnalytics.topProducts.map((p) => (
                            <tr key={p.name}>
                              <td className="py-1.5 font-bold text-[#10213F] truncate max-w-[160px]">{p.name}</td>
                              <td className="py-1.5 text-right font-mono text-[#475569]">
                                {p.qty} {p.unit}
                              </td>
                              <td className="py-1.5 text-right font-mono font-black text-[#15803D]">
                                ₹{p.amount.toFixed(0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}

              {detailTab === 'bills' && (
                <div className="max-h-56 overflow-y-auto">
                  {customerAnalytics.custInvoices.length === 0 ? (
                    <div className="text-xs text-[#64748B] py-6 text-center">No bills found for this customer.</div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#DFE6F1] sticky top-0">
                        <tr>
                          <th className="py-2 px-2">Invoice #</th>
                          <th className="py-2 px-2">Date</th>
                          <th className="py-2 px-2">Mode</th>
                          <th className="py-2 px-2 text-right">Total</th>
                          <th className="py-2 px-2 text-right">Paid</th>
                          <th className="py-2 px-2 text-right">Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {customerAnalytics.custInvoices.map((inv) => (
                          <tr key={inv.id} className="hover:bg-[#F8FAFC]">
                            <td className="py-2 px-2 font-mono font-black text-[#2161E8]">{inv.invoiceNumber}</td>
                            <td className="py-2 px-2 font-mono text-[#475569]">{formatDate(inv.date)}</td>
                            <td className="py-2 px-2 uppercase font-bold">{inv.paymentMode}</td>
                            <td className="py-2 px-2 text-right font-mono font-black">{formatCurrency(inv.netPayable)}</td>
                            <td className="py-2 px-2 text-right font-mono text-[#15803D]">{formatCurrency(inv.paidAmount)}</td>
                            <td className={`py-2 px-2 text-right font-mono font-black ${inv.balanceAmount > 0 ? 'text-[#DC2626]' : 'text-[#64748B]'}`}>
                              {formatCurrency(inv.balanceAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {detailTab === 'wallet' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1E3A8A]">Current Wallet Balance</span>
                    <span className="text-lg font-black font-mono text-[#1D4ED8]">
                      {formatCurrency(selectedCustomer.walletBalance || 0)}
                    </span>
                  </div>
                  {customerAnalytics.walletInvoices.length === 0 ? (
                    <div className="text-xs text-[#64748B] py-4 text-center">No wallet transactions recorded.</div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto divide-y divide-[#E2E8F0] text-xs">
                      {customerAnalytics.walletInvoices.map((inv) => (
                        <div key={inv.id} className="py-2 flex items-center justify-between">
                          <div>
                            <span className="font-mono font-black text-[#10213F]">{inv.invoiceNumber}</span>
                            <span className="text-[#64748B] ml-2">{formatDate(inv.date)}</span>
                          </div>
                          <div className="font-mono font-black">
                            {inv.walletAdded ? <span className="text-[#15803D]">+₹{inv.walletAdded.toFixed(2)}</span> : null}
                            {inv.walletUsed ? <span className="text-[#DC2626] ml-2">-₹{inv.walletUsed.toFixed(2)}</span> : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'ledger' && (
                <div className="max-h-56 overflow-y-auto">
                  {customerAnalytics.custInvoices.length === 0 ? (
                    <div className="text-xs text-[#64748B] py-6 text-center">No ledger entries yet.</div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#DFE6F1] sticky top-0">
                        <tr>
                          <th className="py-2 px-2">Date</th>
                          <th className="py-2 px-2">Particulars</th>
                          <th className="py-2 px-2 text-right">Bill Amt</th>
                          <th className="py-2 px-2 text-right">Paid</th>
                          <th className="py-2 px-2 text-right">Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {customerAnalytics.custInvoices.map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2 px-2 font-mono text-[#475569]">{formatDate(inv.date)}</td>
                            <td className="py-2 px-2 font-bold text-[#10213F]">Bill #{inv.invoiceNumber}</td>
                            <td className="py-2 px-2 text-right font-mono">{formatCurrency(inv.netPayable)}</td>
                            <td className="py-2 px-2 text-right font-mono text-[#15803D]">{formatCurrency(inv.paidAmount)}</td>
                            <td className="py-2 px-2 text-right font-mono font-black text-[#DC2626]">{formatCurrency(inv.balanceAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {detailTab === 'details' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1]">
                    <div className="text-[10px] text-[#64748B] uppercase">Customer Name</div>
                    <div className="font-black text-[#10213F] mt-0.5">{selectedCustomer.name}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1]">
                    <div className="text-[10px] text-[#64748B] uppercase">Mobile</div>
                    <div className="font-mono font-black text-[#10213F] mt-0.5">{selectedCustomer.mobile || '—'}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1]">
                    <div className="text-[10px] text-[#64748B] uppercase">GSTIN</div>
                    <div className="font-mono font-black text-[#10213F] mt-0.5">{selectedCustomer.gstin || '—'}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1]">
                    <div className="text-[10px] text-[#64748B] uppercase">Member Since</div>
                    <div className="font-mono font-black text-[#10213F] mt-0.5">{formatDate(selectedCustomer.createdAt)}</div>
                  </div>
                  <div className="col-span-2 p-3 rounded-xl bg-[#F8FAFC] border border-[#DFE6F1]">
                    <div className="text-[10px] text-[#64748B] uppercase">Address</div>
                    <div className="font-bold text-[#10213F] mt-0.5">{selectedCustomer.address || '—'}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </>
      )}
      </div>

      {/* 3C. EDIT CUSTOMER & TOTAL DUE MODAL */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-md w-full p-4 space-y-3.5 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#D8E1EC] pb-2.5">
              <div className="flex items-center gap-1.5">
                <Edit2 className="w-4 h-4 text-[#2161E8]" />
                <span className="text-xs font-extrabold uppercase text-[#172B4D]">Edit Customer & Due Balance</span>
              </div>
              <button onClick={() => setEditingCustomer(null)} className="text-[#64748B] hover:text-[#172B4D] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#172B4D] mb-1">Customer / Party Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D8E1EC] rounded-lg focus:outline-none focus:border-[#2161E8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-[#172B4D] mb-1">Phone / Mobile</label>
                  <input
                    type="text"
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    className="w-full px-3 py-2 border border-[#D8E1EC] rounded-lg font-mono focus:outline-none focus:border-[#2161E8]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#172B4D] mb-1">GSTIN</label>
                  <input
                    type="text"
                    value={editGstin}
                    onChange={(e) => setEditGstin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-[#D8E1EC] rounded-lg font-mono uppercase focus:outline-none focus:border-[#2161E8]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#172B4D] mb-1">Address</label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D8E1EC] rounded-lg focus:outline-none focus:border-[#2161E8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-[#E2E8F0]">
                <div>
                  <label className="block font-bold text-[#DC2626] mb-1">Total Due / Udhar (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editCreditBalance}
                    onChange={(e) => setEditCreditBalance(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border-2 border-red-200 rounded-lg font-mono font-black text-[#DC2626] focus:outline-none focus:border-[#DC2626]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#1D4ED8] mb-1">Wallet Balance (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editWalletBalance}
                    onChange={(e) => setEditWalletBalance(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 border-2 border-blue-200 rounded-lg font-mono font-black text-[#1D4ED8] focus:outline-none focus:border-[#2161E8]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  className="px-4 py-2 rounded-xl border border-[#D8E1EC] text-[#64748B] font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 rounded-xl bg-[#2161E8] hover:bg-[#174FC5] text-white font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. RECEIVE PAYMENT MODAL */}
      {selectedCustForPayment && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-sm w-full p-4 space-y-3.5 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#D8E1EC] pb-2.5">
              <div className="flex items-center gap-1.5">
                <ArrowDownRight className="w-4 h-4 text-[#2563EB]" />
                <span className="text-xs font-extrabold uppercase text-[#172B4D]">Receive Customer Payment</span>
              </div>
              <button 
                onClick={() => setSelectedCustForPayment(null)}
                className="p-1 text-[#64748B] hover:text-[#172B4D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F5F9FF] p-2.5 rounded-xl border border-[#D8E1EC] text-xs">
              <div className="text-[11px] text-[#64748B]">Customer Name:</div>
              <div className="font-bold text-[#123B70] text-sm">{selectedCustForPayment.name}</div>
              <div className="flex justify-between items-center mt-1 pt-1 border-t border-[#D8E1EC] text-[11px]">
                <span className="text-[#64748B]">Current Outstanding:</span>
                <span className="font-mono font-bold text-red-600">{formatCurrency(selectedCustForPayment.creditBalance || 0)}</span>
              </div>
            </div>

            <form onSubmit={handleConfirmPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#172B4D] mb-1">Payment Amount Received (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min="0.01"
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-white border border-[#D8E1EC] rounded-xl text-base font-mono font-black text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B4D] mb-1">Payment Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMode('cash')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      payMode === 'cash' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-[#F8FAFC] text-[#172B4D] border-[#D8E1EC]'
                    }`}
                  >
                    Cash in Hand
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMode('upi')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      payMode === 'upi' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-[#F8FAFC] text-[#172B4D] border-[#D8E1EC]'
                    }`}
                  >
                    UPI / Online
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B4D] mb-1">Narration / Notes (Optional)</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. Received via PhonePe / cash at shop"
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCustForPayment(null)}
                  className="flex-1 py-2.5 bg-white border border-[#D8E1EC] text-[#172B4D] rounded-xl text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPay}
                  className="flex-1 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-md cursor-pointer active:scale-95"
                >
                  {isSubmittingPay ? 'Recording...' : 'Confirm Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. ADD CUSTOMER MODAL */}
      {isNewCustModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-sm w-full p-4 space-y-3.5 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#D8E1EC] pb-2.5">
              <div className="flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#2563EB]" />
                <span className="text-xs font-extrabold uppercase text-[#172B4D]">Add New Customer Account</span>
              </div>
              <button 
                onClick={() => setIsNewCustModalOpen(false)}
                className="p-1 text-[#64748B] hover:text-[#172B4D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="space-y-2.5 text-xs">
              <div>
                <label className="block font-bold text-[#172B4D] mb-1">Customer / Party Name *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar or Balaji Stores"
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#172B4D] mb-1">Mobile Number</label>
                <input
                  type="tel"
                  maxLength={10}
                  value={newMobile}
                  onChange={(e) => setNewMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#172B4D] mb-1">GSTIN (Optional)</label>
                <input
                  type="text"
                  maxLength={15}
                  value={newGstin}
                  onChange={(e) => setNewGstin(e.target.value.toUpperCase())}
                  placeholder="15-character GSTIN"
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono uppercase text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#172B4D] mb-1">Address / Market (Optional)</label>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="e.g. Main Market, Seoni"
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#172B4D] mb-1">Opening Credit / Old Balance (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={newInitialCredit || ''}
                  onChange={(e) => setNewInitialCredit(parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                  className="w-full px-3 py-1.5 bg-white border border-[#D8E1EC] rounded-lg text-xs font-mono text-[#172B4D] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsNewCustModalOpen(false)}
                  className="flex-1 py-2 bg-white border border-[#D8E1EC] text-[#172B4D] rounded-xl font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-xl font-black shadow-md cursor-pointer active:scale-95"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <VendorModal
        isOpen={vendorModalState.open}
        vendor={vendorModalState.vendor}
        onClose={() => setVendorModalState({ open: false, vendor: null })}
        onToast={onToast}
      />
    </div>
  );
};
