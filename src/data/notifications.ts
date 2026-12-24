export interface AppNotification {
  id: string;
  version: string;
  date: string;
  title: string;
  type: 'update' | 'fix' | 'security';
  items: string[];
}

export const APP_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'upd_2026_12_24_v2_2',
    version: 'v2.2',
    date: '24 Dec 2026',
    title: 'TVS LP 46 Dlite Label Printer Calibration & 2-Up Row Alignment',
    type: 'update',
    items: [
      'Added "Calibrate Printer" in Label Centre with saved Label Width, Height, 2-Up Center Gap, X/Y Offset, and 203 DPI Crisp Barcode mode.',
      'Fixed 2-Up thermal roll printing to group stickers into exact per-row pages and added a 1-Row Calibration Test Print + TVS LP 46 Dlite setup checklist.',
    ],
  },
  {
    id: 'upd_2026_12_24_v2_1',
    version: 'v2.1',
    date: '24 Dec 2026',
    title: 'Unified Khata (Udhar + Wallet) & Instant 0ms Balance Sync',
    type: 'update',
    items: [
      'Khata Due (Udhar) and Wallet (Advance) now auto-adjust into one unified balance — excess payments automatically become Wallet advance, and credit purchases automatically use Wallet balance first.',
      'Customer Khata balance now updates immediately in Invoicing as soon as a bill is saved or returned — no need to open the Khata tab first.',
    ],
  },
  {
    id: 'upd_2026_12_24_v2_0',
    version: 'v2.0',
    date: '24 Dec 2026',
    title: 'Customer Auto-Update, Red Payment Highlight & Live Stock Qty in Excel',
    type: 'update',
    items: [
      'Customer Name, Mobile, GSTIN, and Address edited during billing now automatically update the saved Customer record on invoice save.',
      'Selected Full Cash, Full UPI, or Khata button now highlights in red.',
      'Pre-filled 6-Column Quick Stock Excel now fetches current Stock Qty from the product database, with Set Final Qty / Add (+ Qty) upload modes.',
    ],
  },
  {
    id: 'upd_2026_12_21_v1_9',
    version: 'v1.9',
    date: '21 Dec 2026',
    title: 'Mandatory Customer Details Toggle in General Settings',
    type: 'update',
    items: [
      'Customer Name and 10-digit Mobile Number are now mandatory before saving or printing any bill.',
      'Added an ON/OFF toggle ("Mandatory Customer Details Before Saving Bill") under Settings → General Settings.',
    ],
  },
  {
    id: 'upd_2026_12_20_v1_8',
    version: 'v1.8',
    date: '20 Dec 2026',
    title: 'Admin-Only Hidden Master Data Export & Category Deduplication',
    type: 'update',
    items: [
      'Fixed duplicate mixed-case vs. uppercase categories in product dropdowns.',
      'Added Admin-only hidden Master Full-Data Export (13-sheet Excel & JSON) under Settings → Backup & Restore (unlocked with 5 clicks on heading or Alt+Shift+E + Admin PIN).',
    ],
  },
  {
    id: 'upd_2026_12_20_v1_7',
    version: 'v1.7',
    date: '20 Dec 2026',
    title: 'GST & Income Tax Audit Compliance Hardening',
    type: 'security',
    items: [
      'Disabled bulk sales deletion and locked settled bills (must use Void with standardized reason or Credit Note).',
      'Added rich append-only audit trail (original/new snapshots, approved_by, reason_code, IST timestamp, device ID).',
      'Added Manager PIN gate for >2x bill reprints plus Owner Leakage Alert tracking.',
      'Added Cancelled & Void Bills sheet to CA Excel Reports and 72-month CGST Section 36 retention guard.',
    ],
  },
  {
    id: 'upd_2026_12_19_v1_6',
    version: 'v1.6',
    date: '19 Dec 2026',
    title: '6-Column Quick Stock & Expiry Excel Import',
    type: 'update',
    items: [
      'Added Quick Stock Excel (6-Col) under Stock → Add Stock with only Barcode, MRP, Purchase Rate, Selling Rate, Stock Qty, and Expiry Date.',
      'Supports downloading a blank template or a pre-filled catalog barcode sheet, previewing matches, and updating stock + expiry batches in one click.',
    ],
  },
  {
    id: 'upd_2026_12_19_v1_5',
    version: 'v1.5',
    date: '19 Dec 2026',
    title: 'Label Center Fixes & TVS Thermal Printer Support',
    type: 'fix',
    items: [
      'Labels modal now starts empty so only the products you search/add are printed (no longer auto-selecting all items).',
      'Sticker quantity input can now be clicked, cleared, and typed freely (e.g. 34, 1, 2).',
      'Added TVS 1-Up (50×25mm) & TVS 2-Up (50×25mm ×2) thermal roll formats and remembered your last selected format.',
    ],
  },
  {
    id: 'upd_2026_12_19_v1_4',
    version: 'v1.4',
    date: '19 Dec 2026',
    title: 'Scan Stock Card (+ / -) in Inventory',
    type: 'update',
    items: [
      'Added Scan Stock button and hardware/camera barcode listener in Stock / Inventory.',
      'Scanning a product opens a focused card to view/edit Name, Category, MRP, Purchase & Selling Rate, plus live + / - quantity calculation (e.g., 10 + 6 = 16).',
      'Scanning an unknown barcode lets you create the new product and opening stock directly in one step.',
    ],
  },
  {
    id: 'upd_2026_12_19_v1_3',
    version: 'v1.3',
    date: '19 Dec 2026',
    title: 'Uppercase Products, Capital F Fix & Product Names in Reports',
    type: 'fix',
    items: [
      'Fixed capital "F" key not typing when CapsLock or Shift+F is active.',
      'All product names, SKUs, and categories now automatically save and display in UPPERCASE.',
      'Added Product Names column to Sales/Purchase Excel, PDF, and CSV reports, plus a new Sales Item-Wise Excel sheet.',
      'Deleted categories now sync across devices and stay hidden when creating new products.',
    ],
  },
  {
    id: 'upd_2026_12_19_v1_2',
    version: 'v1.2',
    date: '19 Dec 2026',
    title: 'Inactive Product Filter, Delete Button & Scanner Fix',
    type: 'fix',
    items: [
      'Hidden deactivated/inactive products from Invoicing search and product picker.',
      'Added a Delete button with confirmation directly in the Products list (desktop & mobile).',
      'Scoped hardware barcode scanner to the active tab so scanning in Products searches Products instead of adding to Billing.',
    ],
  },
  {
    id: 'upd_2026_12_11_v1_1',
    version: 'v1.1',
    date: '11 Dec 2026',
    title: 'MRP on Receipts, Shop Expenses, Employee Calendar & Hardening',
    type: 'update',
    items: [
      'Added MRP column and "YOU SAVED ON MRP" banner on 80mm & 58mm thermal bills.',
      'Fixed partial-credit split reporting in Biller Closing Cash / Logout summary.',
      'Added Shop Expenses ledger (auto-deducted from closing cash & exported to CA Excel).',
      'Added Employee Calendar & Attendance under Settings → Staff & Roles, plus inline Category Rename.',
      'Added Admin PIN override for invoice cancellations, offline sync outbox, print retry queue, and auto shift-close backup.',
    ],
  },
];

export const LATEST_NOTIFICATION_ID = APP_NOTIFICATIONS[0]?.id || '';
