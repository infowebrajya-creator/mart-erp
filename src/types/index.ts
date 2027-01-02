export type UnitType = 'Pcs' | 'Pkt' | 'Box' | 'Dozen' | 'Ream' | 'Set' | 'Roll' | 'Pad' | 'Kg' | 'Gm';
export type TaxType = 'inclusive' | 'exclusive';
export type GstRate = 0 | 5 | 12 | 18 | 28;
export type PaymentMode = 'cash' | 'upi' | 'card' | 'credit' | 'split';
export type InvoiceStatus = 'completed' | 'draft' | 'cancelled' | 'deleted';
export type InvoiceType = 'gst' | 'bill_of_supply' | 'delivery_challan' | 'credit_note' | 'quotation' | 'simple';
export type StockMovementType = 'sale' | 'purchase' | 'adjustment' | 'return';
export type PrintCopyType = 'original' | 'duplicate' | 'triplicate';

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  categoryId?: string;
  brand?: string;
  packInfo: string;
  unit: UnitType;
  mrp: number;
  purchaseRate: number;
  saleRate: number;
  hsnCode: string;
  gstRate: GstRate;
  taxType: TaxType;
  stockQty: number;
  minStockLevel: number;
  expiryDate?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  synced?: boolean;
  hasSerialTracking?: boolean;
  alternateBarcodes?: string[];
  serialNumbers?: string[];
}

export type ProductSerialStatus = 'in_stock' | 'sold' | 'damaged' | 'returned';

export interface ProductSerial {
  id: string;
  productId: string;
  serialNumber: string;
  status: ProductSerialStatus;
  invoiceId?: string;
  costPrice?: number;
  soldAt?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InvoiceItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  serialNumber?: string;
  batchId?: string;
  batchNo?: string;
  hsnCode: string;
  pack: string;
  remark?: string;
  unit: UnitType;
  qty: number;
  freeQty: number;
  mrp: number;
  unitRate: number;
  schemeDiscountPct: number;
  schemeDiscountAmount: number;
  addlDiscountPct: number;
  addlDiscountAmount: number;
  addlDiscountMode?: 'pct' | 'flat';
  discountPct: number;
  discountAmount: number;
  gstRate: GstRate;
  taxType: TaxType;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  availableStock: number;
  appliedPromoId?: string;
  appliedPromoName?: string;
  promoBadge?: string;
  originalUnitRate?: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  date: string;
  time: string;
  customerName: string;
  customerMobile: string;
  customerGstin?: string;
  customerAddress?: string;
  items: InvoiceItem[];
  subtotal: number;
  totalDiscount: number;
  totalGst: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  freightAmount: number;
  roundOff: number;
  netPayable: number;
  paymentMode: PaymentMode;
  cashAmount?: number;
  upiAmount?: number;
  walletAdded?: number;
  walletUsed?: number;
  paidAmount: number;
  balanceAmount: number;
  status: InvoiceStatus;
  deletedAt?: string;
  isInterstate: boolean;
  copyType?: PrintCopyType;
  reverseCharge?: boolean;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  challanPurpose?: 'job_work' | 'godown_transfer' | 'approval' | 'others';
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  originalInvoiceDate?: string;
  returnReason?: string;
  notes?: string;
  idempotencyKey?: string;
  upiReference?: string;
  transactionRef?: string;
  createdBy?: string;
  createdByRole?: UserRole;
  appliedPromotions?: AppliedPromotionSnapshot[];
  pointsEarned?: number;
  pointsRedeemed?: number;
  loyaltyDiscount?: number;
  createdAt: string;
  synced?: boolean;
}

export interface DraftInvoice {
  id: string;
  draftName: string;
  customerName: string;
  customerMobile: string;
  customerGstin?: string;
  invoiceType?: InvoiceType;
  items: InvoiceItem[];
  paymentMode: PaymentMode;
  isInterstate: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  creditBalance: number;
  loyaltyPoints?: number;
  totalPointsEarned?: number;
  totalPointsRedeemed?: number;
  walletBalance?: number;
  creditLimit?: number;
  marketingConsent?: boolean;
  notes?: string;
  isActive?: boolean;
  synced?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  quantityChange: number;
  previousStock: number;
  newStock: number;
  reason: string;
  createdAt: string;
  referenceId?: string;
  batchId?: string;
  batchNo?: string;
}

export interface ProductBatch {
  id: string;
  productId: string;
  batchNo: string;
  mrp: number;
  purchasePrice: number;
  salePrice: number;
  wholesalePrice?: number;
  stockQty: number;
  expiryDate?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  synced?: boolean;
}

export interface ShopProfile {
  shopName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  state: string;
  pincode: string;
  bankName: string;
  accountNo: string;
  ifscCode: string;
  upiId: string;
  invoicePrefix: string;
  termsAndConditions: string;
}

export type PaperSize = '80mm' | '58mm' | 'A5' | 'A4' | 'Thermal';
export type PrintEngine = 'auto' | 'usb' | 'bluetooth' | 'browser';

export type SilentPrintMode = 'auto' | 'local_bridge' | 'webusb' | 'electron' | 'browser';
export type AndroidPrintBridgeMode = 'auto' | 'rawbt' | 'share' | 'browser';

export interface PrintSettings {
  paperSize: PaperSize;
  printEngine: PrintEngine;
  silentPrintMode?: SilentPrintMode;
  androidPrintBridge?: AndroidPrintBridgeMode;
  localBridgeUrl?: string;
  preferredPrinterName?: string;
  autoCutPaper: boolean;
  openCashDrawer: boolean;
  showGstBreakdown: boolean;
  showBankDetails: boolean;
  showTerms: boolean;
  autoPrintOnSave: boolean;
  labelConfig?: {
    layout?: string;
    calibration?: Record<string, unknown>;
    contentPrefs?: Record<string, unknown>;
  };
}

export type WhatsAppReceiptFormat = 'text' | 'pdf' | 'image';
export type WhatsAppPdfStyle = 'a5' | 'thermal_80mm';

export interface BillingSettings {
  defaultInvoiceType: 'gst' | 'simple';
  showAdvancedModes: boolean;
  enableBos: boolean;
  enableChallan: boolean;
  enableEstimate: boolean;
  enableIgst: boolean;
  whatsappFormat: WhatsAppReceiptFormat;
  whatsappPdfStyle: WhatsAppPdfStyle;
  quickSearchAdd?: boolean;
  restrictZeroStockBilling?: boolean;
  loyaltyEnabled?: boolean;
  loyaltyEarnPerAmount?: number;
  loyaltyPointValue?: number;
  loyaltyMinRedeemPoints?: number;
  loyaltyMaxRedeemPct?: number;
  updateSpFromSalesCart?: boolean;
  autoBackupOnLogout?: boolean;
  scaleBarcodeEnabled?: boolean;
  scaleBarcodePrefixes?: string;
  scaleBarcodeMode?: 'weight_grams' | 'price_paise';
  paymentReminderBannerEnabled?: boolean;
  paymentReminderMessage?: string;
  pinLockEnabled?: boolean;
  adminPinHash?: string;
  adminPasswordHash?: string;
  geminiApiKey?: string;
  openaiApiKey?: string;
  aiProvider?: 'gemini' | 'openai';
  chatGptUrl?: string;
  soundEnabled?: boolean;
  showQuickSettleButton?: boolean;
  enableMultipleBillingCarts?: boolean;
  requireCustomerDetails?: boolean;
}

export type UserRole = 'admin' | 'manager' | 'salesperson' | 'cashier';

export interface RolePermissions {
  billing: boolean;
  products: boolean;
  inventory: boolean;
  customers: boolean;
  sales: boolean;
  promotions?: boolean;
  settings: boolean;
  staffAdmin: boolean;
  canEditPrice: boolean;
  canGiveDiscount: boolean;
  canCancelInvoice: boolean;
  canAdjustStock: boolean;
  canExportData: boolean;
}

export interface StaffUser {
  id: string;
  name: string;
  email?: string;
  role: UserRole;
  roleLabel?: string;
  permissions: RolePermissions;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  autoSync: boolean;
  lastSyncAt: string | null;
}

export interface AuditLog {
  id: string;
  action: string;
  tableName: string;
  recordId: string;
  details: Record<string, any>;
  createdBy?: string;
  userRole?: UserRole;
  createdAt: string;
}

export type PromotionScope = 'product' | 'bill';
export type PromotionType = 'buy_x_get_y' | 'pct_discount' | 'flat_discount' | 'special_price' | 'bill_discount';
export type PromotionStatus = 'draft' | 'active' | 'scheduled' | 'paused' | 'expired';
export type PromotionDayFilter = 'all' | 'weekdays' | 'weekends';

export interface PromotionDiscountConfig {
  buyQty?: number;
  freeQty?: number;
  maxFreeQtyPerBill?: number;
  discountType?: 'percentage' | 'flat';
  discountValue?: number;
  maxDiscountCap?: number;
  specialPrice?: number;
  applicableQty?: number;
  minBillAmount?: number;
}

export interface PromotionConditionConfig {
  customerScope: 'all' | 'selected';
  customerIds: string[];
  categories: string[];
  brands: string[];
  minPurchaseQty?: number;
  minBillAmount?: number;
  maxRedemptions?: number;
  maxRedemptionsPerCustomer?: number;
  dayFilter: PromotionDayFilter;
  excludeAlreadyDiscounted: boolean;
}

export interface Promotion {
  id: string;
  name: string;
  description: string;
  code?: string;
  scope: PromotionScope;
  promoType: PromotionType;
  status: PromotionStatus;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  priority: number;
  allowStacking: boolean;
  productIds: string[];
  excludedProductIds: string[];
  discount: PromotionDiscountConfig;
  conditions: PromotionConditionConfig;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  synced?: boolean;
}

export interface PromotionRedemption {
  id: string;
  promotionId: string;
  promotionName: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId?: string;
  customerName?: string;
  discountGiven: number;
  freeQtyGiven: number;
  billAmount: number;
  redeemedAt: string;
}

export interface AppliedPromotionSnapshot {
  promotionId: string;
  promotionName: string;
  code?: string;
  scope: PromotionScope;
  promoType: PromotionType;
  discountGiven: number;
  freeQtyGiven: number;
  message: string;
}

export interface Supplier {
  id: string;
  name: string;
  mobile?: string;
  gstin?: string;
  address?: string;
  email?: string;
  contactPerson?: string;
  notes?: string;
  balancePayable: number;
  createdAt: string;
}

export interface VendorProduct {
  id: string;
  supplierId: string;
  productId: string;
  productName: string;
  sku?: string;
  barcode?: string;
  hsnCode?: string;
  lastPurchaseRate: number;
  lastMrp: number;
  lastGstRate: GstRate;
  lastDiscountPct?: number;
  totalQtySupplied: number;
  lastSuppliedAt?: string;
  createdAt: string;
}

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  sku?: string;
  barcode?: string;
  unit?: UnitType;
  orderedQty: number;
  receivedQty: number;
  freeQty: number;
  mrp: number;
  hsnCode: string;
  purchaseRate: number;
  discountMode: 'pct' | 'flat';
  discountValue: number;
  gstRate: GstRate;
  total: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId?: string;
  supplierName: string;
  supplierMobile?: string;
  status: 'ordered' | 'partial' | 'received' | 'cancelled';
  isTaxHidden?: boolean;
  items: PurchaseOrderItem[];
  subtotal: number;
  totalGst: number;
  grandTotal: number;
  cashPaid: number;
  onlinePaid: number;
  balanceDue: number;
  receivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyTransaction {
  id: string;
  customerId: string;
  invoiceId?: string;
  type: 'earn' | 'redeem' | 'adjust';
  points: number;
  balanceAfter: number;
  note?: string;
  createdAt: string;
}

export interface VendorPayment {
  id: string;
  supplierId: string;
  poId?: string;
  cashAmount: number;
  onlineAmount: number;
  paymentDate: string;
  note?: string;
  createdAt: string;
}

export interface PurchaseInvoiceItem {
  id: string;
  purchaseInvoiceId?: string;
  productId?: string;
  rawName: string;
  matchedProductName?: string;
  hsnCode?: string;
  qty: number;
  freeQty?: number;
  unit: UnitType;
  purchaseRate: number;
  mrp: number;
  saleRate?: number;
  discountPct?: number;
  gstRate: GstRate;
  totalAmount: number;
  isNewProduct?: boolean;
}

export interface PurchaseInvoice {
  id: string;
  supplierName: string;
  supplierGstin?: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalItems: number;
  subtotal: number;
  totalGst: number;
  grandTotal: number;
  billImageUrl?: string;
  status: 'completed' | 'draft' | 'cancelled';
  isTaxHidden?: boolean;
  items: PurchaseInvoiceItem[];
  createdAt: string;
  synced?: boolean;
}

export type ExpenseCategory =
  | 'Tea & Refreshments'
  | 'Transport & Loading'
  | 'Packing Material'
  | 'Cleaning & Maintenance'
  | 'Courier & Post'
  | 'Electricity & Utilities'
  | 'Staff Welfare'
  | 'Bank Deposit'
  | 'Other';

export interface PettyExpense {
  id: string;
  category: ExpenseCategory;
  amount: number;
  description: string;
  paymentMode?: 'cash' | 'upi';
  date?: string;
  sessionId?: string;
  staffId?: string;
  staffName?: string;
  time: string;
  createdAt: string;
  synced?: boolean;
}

export type AttendanceStatus = 'present' | 'absent' | 'half_day' | 'leave' | 'week_off';

export interface StaffAttendance {
  id: string;
  staffId: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  shiftStart?: string;
  shiftEnd?: string;
  notes?: string;
  markedBy?: string;
  updatedAt: string;
  synced?: boolean;
}

export interface DenominationCount {
  c500: number;
  c200: number;
  c100: number;
  c50: number;
  c20: number;
  c10: number;
  coins: number;
}

export interface DailyRegisterData {
  date: string;
  openingCash: number;
  closingCashCounted: number;
  expenses: PettyExpense[];
  notes?: string;
  closedAt?: string;
}

