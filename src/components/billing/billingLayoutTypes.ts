import type React from 'react';
import type { BillingCartSlot } from '../../store/useBillingStore';
import type {
  Customer,
  InvoiceItem,
  InvoiceType,
  PaymentMode,
  Product,
  Promotion,
  UnitType,
} from '../../types';

export interface BillingTotalsSummary {
  subtotal: number;
  totalDiscount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  netPayable: number;
}

export interface BillingLayoutProps {
  isDenseLaptop: boolean;
  isReturnMode: boolean;
  carts: BillingCartSlot[];
  activeCartId: string;
  items: InvoiceItem[];
  products: Product[];
  promotions: Promotion[];
  customerName: string;
  customerMobile: string;
  customerGstin: string;
  customerAddress: string;
  notes: string;
  challanPurpose: 'job_work' | 'godown_transfer' | 'approval' | 'others';
  invoiceType: InvoiceType;
  isInterstate: boolean;
  isGstEnabled: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  billingSettings: any;
  realtimeStatus: string;
  latencyMs: number | null;
  connectedDevices: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  currentUser: any;
  fastSearch: string;
  fastQty: number;
  fastFreeQty: number;
  fastRate: number;
  suggestionIndex: number;
  showSuggestions: boolean;
  matchingProducts: Product[];
  selectedProduct: Product | null;
  isCustomerDropdownOpen: boolean;
  filteredCustomers: Customer[];
  selectedCustomerIndex: number;
  isMobileDropdownOpen: boolean;
  filteredCustomersByMobile: Customer[];
  selectedMobileIndex: number;
  selectedKhataCustomer: Customer | null;
  canEditPrice: boolean;
  canGiveDiscount: boolean;
  totals: BillingTotalsSummary;
  totalCustomerSavings: number;
  cartGrossProfit: number;
  cartMarginPct: number;
  freightAmount: number;
  billDiscountPct: number;
  billDiscountAmount: number;
  promoCode: string;
  promoBanners: string[];
  promoNudges: string[];
  availableDueBalance: number;
  availableWalletBalance: number;
  autoApplyWallet: boolean;
  walletAppliedAmount: number;
  availableLoyaltyPoints: number;
  redeemLoyaltyPoints: boolean;
  loyaltyPointsToRedeem: number;
  loyaltyDiscountAmount: number;
  pointsEarnedOnBill: number;
  finalPayableAfterWallet: number;
  cashTenderedInput: string;
  onlineTenderedInput: string;
  effectiveCashPaid: number;
  effectiveOnlinePaid: number;
  changeReturnAmount: number;
  keepChangeInWallet: boolean;
  creditDueAmount: number;
  returnRefundMode: 'cash' | 'wallet';
  isSubmitting: boolean;
  paperFormatLabel: string;

  customerContainerRef: React.RefObject<HTMLDivElement | null>;
  mobileContainerRef: React.RefObject<HTMLDivElement | null>;
  productSearchContainerRef: React.RefObject<HTMLDivElement | null>;
  barcodeInputRef: React.RefObject<HTMLInputElement | null>;
  qtyInputRef: React.RefObject<HTMLInputElement | null>;
  freeInputRef: React.RefObject<HTMLInputElement | null>;
  rateInputRef: React.RefObject<HTMLInputElement | null>;
  remarkInputRef: React.RefObject<HTMLInputElement | null>;
  cashInputRef: React.RefObject<HTMLInputElement | null>;

  switchCart: (cartId: string) => void;
  closeCart: (cartId: string) => void;
  addNewCart: (options?: { isReturn?: boolean }) => void;
  onOpenSyncModal?: () => void;
  setCustomerInfo: (name: string, mobile: string, gstin?: string, address?: string) => void;
  setIsCustomerDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleCustomerKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  handleSelectCustomer: (cust: Customer) => void;
  setIsMobileDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleMobileKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  setSelectedMobileIndex: React.Dispatch<React.SetStateAction<number>>;
  setIsAddCustomerModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsNewBillModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setNotes: (notes: string) => void;
  setChallanPurpose: React.Dispatch<React.SetStateAction<'job_work' | 'godown_transfer' | 'approval' | 'others'>>;
  setInvoiceType: (type: InvoiceType) => void;
  setIsInterstate: (interstate: boolean) => void;
  setFastSearch: React.Dispatch<React.SetStateAction<string>>;
  setShowSuggestions: React.Dispatch<React.SetStateAction<boolean>>;
  setSuggestionIndex: React.Dispatch<React.SetStateAction<number>>;
  handleSearchKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  handleSelectProduct: (prod: Product) => void;
  setSelectedProduct: React.Dispatch<React.SetStateAction<Product | null>>;
  setFastQty: React.Dispatch<React.SetStateAction<number>>;
  setFastFreeQty: React.Dispatch<React.SetStateAction<number>>;
  setFastRate: React.Dispatch<React.SetStateAction<number>>;
  handleQtyKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  handleRateKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  handleAddFastItem: () => void;
  setIsQuickAddModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setQuickAddQuery: React.Dispatch<React.SetStateAction<string | null>>;
  updateItemQty: (id: string, qty: number) => boolean;
  updateItemFreeQty: (id: string, freeQty: number) => boolean;
  updateItemUnit: (id: string, unit: UnitType) => void;
  updateItemRate: (id: string, rate: number) => void;
  updateItemAddlDiscount: (id: string, discountPct: number) => void;
  updateItemAddlDiscountFlat: (id: string, discountAmount: number) => void;
  setItemAddlDiscountMode: (id: string, mode: 'pct' | 'flat') => void;
  handleSyncProductSp: (itemId: string, productId: string, productName: string, newRate: number) => Promise<void>;
  handleApplyBoxMultiplier: (multiplier: number) => void;
  getPackMultiplier: (packInfo: string) => number;
  removeItem: (id: string) => void;
  clearBill: () => void;
  setIsProductPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setFreightAmount: (amt: number) => void;
  handleBillDiscountPctChange: (pct: number) => void;
  handleBillDiscountAmountChange: (amt: number) => void;
  setPromoCode: (code: string) => void;
  setAutoApplyWallet: React.Dispatch<React.SetStateAction<boolean>>;
  setKeepChangeInWallet: React.Dispatch<React.SetStateAction<boolean>>;
  setRedeemLoyaltyPoints: React.Dispatch<React.SetStateAction<boolean>>;
  settleDueWithWallet: (customerId: string) => Promise<number>;
  setReturnRefundMode: React.Dispatch<React.SetStateAction<'cash' | 'wallet'>>;
  setCashTenderedInput: React.Dispatch<React.SetStateAction<string>>;
  setOnlineTenderedInput: React.Dispatch<React.SetStateAction<string>>;
  setPaymentMode: (mode: PaymentMode) => void;
  selectAllOnTap: {
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
    onMouseUp: (e: React.MouseEvent<HTMLInputElement>) => void;
  };
  handleOnlySaveBill: () => void;
  handleConfirmSaveBill: (receivedAmount: number, shouldPrint: boolean) => Promise<unknown>;
  setIsHoldDraftsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsQuickPayOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  playBeep: () => void;
  playError: () => void;
}
