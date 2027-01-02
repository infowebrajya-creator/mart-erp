import Dexie, { Table } from 'dexie';
import type { Product, ProductBatch, Invoice, DraftInvoice, StockMovement, Customer, Supplier, VendorProduct, PurchaseOrder, VendorPayment, LoyaltyTransaction, PurchaseInvoice, ProductSerial, ShopProfile, PrintSettings, BillingSettings, SupabaseConfig, Promotion, PromotionRedemption, PettyExpense, StaffAttendance } from '../types';

export class WebRajyaDatabase extends Dexie {
  products!: Table<Product, string>;
  productBatches!: Table<ProductBatch, string>;
  invoices!: Table<Invoice, string>;
  drafts!: Table<DraftInvoice, string>;
  stockMovements!: Table<StockMovement, string>;
  customers!: Table<Customer, string>;
  suppliers!: Table<Supplier, string>;
  vendorProducts!: Table<VendorProduct, string>;
  purchaseOrders!: Table<PurchaseOrder, string>;
  vendorPayments!: Table<VendorPayment, string>;
  loyaltyTransactions!: Table<LoyaltyTransaction, string>;
  purchaseInvoices!: Table<PurchaseInvoice, string>;
  productSerials!: Table<ProductSerial, string>;
  promotions!: Table<Promotion, string>;
  promotionRedemptions!: Table<PromotionRedemption, string>;
  shopExpenses!: Table<PettyExpense, string>;
  staffAttendance!: Table<StaffAttendance, string>;
  auditLogs!: Table<any, string>;
  keyValueSettings!: Table<{ key: string; value: any }, string>;

  constructor() {
    super('WebRajyaStationeryDB');
    this.version(1).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });

    this.version(2).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      suppliers: 'id, name, mobile, gstin, createdAt',
      purchaseInvoices: 'id, invoiceNumber, supplierName, invoiceDate, status, synced, createdAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });

    this.version(3).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      suppliers: 'id, name, mobile, gstin, createdAt',
      purchaseInvoices: 'id, invoiceNumber, supplierName, invoiceDate, status, synced, createdAt',
      productSerials: 'id, productId, serialNumber, status, invoiceId, createdAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });

    this.version(4).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      suppliers: 'id, name, mobile, gstin, createdAt',
      purchaseInvoices: 'id, invoiceNumber, supplierName, invoiceDate, status, synced, createdAt',
      productSerials: 'id, productId, serialNumber, status, invoiceId, createdAt',
      promotions: 'id, status, scope, promoType, startDate, endDate, code, updatedAt',
      promotionRedemptions: 'id, promotionId, invoiceId, customerId, redeemedAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });

    this.version(5).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      productBatches: 'id, productId, batchNo, mrp, stockQty, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      suppliers: 'id, name, mobile, gstin, createdAt',
      purchaseInvoices: 'id, invoiceNumber, supplierName, invoiceDate, status, synced, createdAt',
      productSerials: 'id, productId, serialNumber, status, invoiceId, createdAt',
      promotions: 'id, status, scope, promoType, startDate, endDate, code, updatedAt',
      promotionRedemptions: 'id, promotionId, invoiceId, customerId, redeemedAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });

    this.version(6).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      productBatches: 'id, productId, batchNo, mrp, stockQty, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      suppliers: 'id, name, mobile, gstin, createdAt',
      purchaseInvoices: 'id, invoiceNumber, supplierName, invoiceDate, status, synced, createdAt',
      productSerials: 'id, productId, serialNumber, status, invoiceId, createdAt',
      promotions: 'id, status, scope, promoType, startDate, endDate, code, updatedAt',
      promotionRedemptions: 'id, promotionId, invoiceId, customerId, redeemedAt',
      shopExpenses: 'id, date, sessionId, category, paymentMode, createdAt',
      staffAttendance: 'id, staffId, date, status, updatedAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });

    this.version(7).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      productBatches: 'id, productId, batchNo, mrp, stockQty, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      suppliers: 'id, name, mobile, gstin, createdAt',
      vendorProducts: 'id, supplierId, productId, [supplierId+productId], lastSuppliedAt',
      purchaseOrders: 'id, poNumber, supplierId, supplierName, status, createdAt',
      vendorPayments: 'id, supplierId, poId, paymentDate, createdAt',
      purchaseInvoices: 'id, invoiceNumber, supplierName, invoiceDate, status, synced, createdAt',
      productSerials: 'id, productId, serialNumber, status, invoiceId, createdAt',
      promotions: 'id, status, scope, promoType, startDate, endDate, code, updatedAt',
      promotionRedemptions: 'id, promotionId, invoiceId, customerId, redeemedAt',
      shopExpenses: 'id, date, sessionId, category, paymentMode, createdAt',
      staffAttendance: 'id, staffId, date, status, updatedAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });

    this.version(8).stores({
      products: 'id, barcode, name, category, hsnCode, stockQty, synced, updatedAt',
      productBatches: 'id, productId, batchNo, mrp, stockQty, updatedAt',
      invoices: 'id, invoiceNumber, date, customerName, customerMobile, status, idempotencyKey, synced, createdAt',
      drafts: 'id, draftName, updatedAt',
      stockMovements: 'id, productId, createdAt, type',
      customers: 'id, mobile, name, createdAt',
      suppliers: 'id, name, mobile, gstin, createdAt',
      vendorProducts: 'id, supplierId, productId, [supplierId+productId], lastSuppliedAt',
      purchaseOrders: 'id, poNumber, supplierId, supplierName, status, createdAt',
      vendorPayments: 'id, supplierId, poId, paymentDate, createdAt',
      loyaltyTransactions: 'id, customerId, invoiceId, type, createdAt',
      purchaseInvoices: 'id, invoiceNumber, supplierName, invoiceDate, status, synced, createdAt',
      productSerials: 'id, productId, serialNumber, status, invoiceId, createdAt',
      promotions: 'id, status, scope, promoType, startDate, endDate, code, updatedAt',
      promotionRedemptions: 'id, promotionId, invoiceId, customerId, redeemedAt',
      shopExpenses: 'id, date, sessionId, category, paymentMode, createdAt',
      staffAttendance: 'id, staffId, date, status, updatedAt',
      auditLogs: 'id, action, recordId, createdAt',
      keyValueSettings: 'key'
    });
  }
}

export const db = new WebRajyaDatabase();

// Default Shop Profile Settings (Mart & Supermarket)
export const DEFAULT_SHOP_PROFILE: ShopProfile = {
  shopName: 'Sukhya Mart',
  tagline: 'Supermarket & Daily Needs',
  address: 'Main Commercial Market, Central Plaza',
  phone: '+91 98765 43210',
  email: 'contact@sukhyamart.com',
  gstin: '',
  state: '',
  pincode: '480661',
  bankName: 'State Bank of India',
  accountNo: '',
  ifscCode: '',
  upiId: 'sukhyamart@upi',
  invoicePrefix: 'SM-',
  termsAndConditions: '1. Goods once sold can be exchanged within 2 days with original bill.\n2. No exchange on dairy & frozen items.\n3. Thank you for shopping with Sukhya Mart!'
};

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperSize: 'A5',
  printEngine: 'auto',
  silentPrintMode: 'auto',
  androidPrintBridge: 'auto',
  localBridgeUrl: 'http://127.0.0.1:9191',
  preferredPrinterName: '',
  autoCutPaper: true,
  openCashDrawer: false,
  showGstBreakdown: true,
  showBankDetails: true,
  showTerms: true,
  autoPrintOnSave: true
};

export const DEFAULT_BILLING_SETTINGS: BillingSettings = {
  defaultInvoiceType: 'simple',
  showAdvancedModes: false,
  enableBos: false,
  enableChallan: false,
  enableEstimate: false,
  enableIgst: true,
  whatsappFormat: 'text',
  whatsappPdfStyle: 'a5',
  quickSearchAdd: true,
  requireCustomerDetails: true,
  restrictZeroStockBilling: false,
  updateSpFromSalesCart: false,
  autoBackupOnLogout: false,
  scaleBarcodeEnabled: true,
  scaleBarcodePrefixes: '20,21,22,27,29',
  scaleBarcodeMode: 'weight_grams',
  paymentReminderBannerEnabled: false,
  paymentReminderMessage: 'Gentle Reminder: Your payment is pending. Please clear the remaining balance at your convenience.',
  pinLockEnabled: false,
  adminPinHash: '',
  adminPasswordHash: '',
  geminiApiKey: '',
  openaiApiKey: '',
  aiProvider: 'gemini',
  chatGptUrl: 'https://chatgpt.com/',
  soundEnabled: true,
  showQuickSettleButton: false,
  enableMultipleBillingCarts: true,
  loyaltyEnabled: true,
  loyaltyEarnPerAmount: 100,
  loyaltyPointValue: 1,
  loyaltyMinRedeemPoints: 10,
  loyaltyMaxRedeemPct: 50
};

export const DEFAULT_SUPABASE_CONFIG: SupabaseConfig = {
  url: 'https://ymzmnfqovoxwydfadmrq.supabase.co',
  anonKey: 'sb_publishable_Yj3I8W33-LN219GWpHsD1Q_pehlhdiv',
  autoSync: true,
  lastSyncAt: null
};
