import * as XLSX from 'xlsx';
import type { Product, Invoice, StockMovement } from '../types';
import { db } from './db';
import { getSupabaseClient } from './supabase';

function triggerDownload(csvContent: string, filename: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCSV(val: any): string {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

// 1. Export Products Catalogue CSV
export function exportProductsCSV(products: Product[]) {
  const headers = ['ID', 'SKU', 'Barcode', 'ProductName', 'Category', 'PackInfo', 'Unit', 'MRP', 'PurchaseRate', 'SaleRate', 'HSNCode', 'GSTRate', 'TaxType', 'StockQuantity', 'MinStockLevel', 'IsActive', 'UpdatedAt'];
  const rows = products.map(p => [
    escapeCSV(p.id),
    escapeCSV(p.sku),
    escapeCSV(p.barcode),
    escapeCSV(p.name),
    escapeCSV(p.category),
    escapeCSV(p.packInfo),
    escapeCSV(p.unit),
    p.mrp.toFixed(2),
    p.purchaseRate.toFixed(2),
    p.saleRate.toFixed(2),
    escapeCSV(p.hsnCode),
    p.gstRate,
    escapeCSV(p.taxType),
    p.stockQty,
    p.minStockLevel,
    p.isActive ? 'Active' : 'Inactive',
    escapeCSV(p.updatedAt)
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `products_catalogue_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 2. Export Invoice Headers CSV
export function exportInvoiceHeadersCSV(invoices: Invoice[]) {
  const headers = ['InvoiceNumber', 'InvoiceType', 'Date', 'Time', 'BilledBy', 'CustomerName', 'CustomerMobile', 'CustomerGSTIN', 'Products', 'Remark', 'PaymentMode', 'SubtotalTaxable', 'TotalDiscount', 'TotalGST', 'CGSTTotal', 'SGSTTotal', 'IGSTTotal', 'FreightAmount', 'RoundOff', 'GrandTotalNetPayable', 'PaidAmount', 'BalanceAmount', 'Status', 'IsInterstate', 'TransactionRef', 'IdempotencyKey'];
  const rows = invoices.map(i => [
    escapeCSV(i.invoiceNumber),
    escapeCSV(i.invoiceType || 'gst'),
    escapeCSV(i.date),
    escapeCSV(i.time),
    escapeCSV(i.createdBy || ''),
    escapeCSV(i.customerName),
    escapeCSV(i.customerMobile),
    escapeCSV(i.customerGstin || ''),
    escapeCSV((i.items || []).map(it => `${it.productName} (x${it.qty})`).join('; ')),
    escapeCSV(i.notes || ''),
    escapeCSV(i.paymentMode),
    i.subtotal.toFixed(2),
    i.totalDiscount.toFixed(2),
    i.totalGst.toFixed(2),
    i.cgstTotal.toFixed(2),
    i.sgstTotal.toFixed(2),
    i.igstTotal.toFixed(2),
    i.freightAmount.toFixed(2),
    i.roundOff.toFixed(2),
    i.netPayable.toFixed(2),
    i.paidAmount.toFixed(2),
    i.balanceAmount.toFixed(2),
    escapeCSV(i.status),
    i.isInterstate ? 'Yes' : 'No',
    escapeCSV(i.transactionRef || ''),
    escapeCSV(i.idempotencyKey || '')
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `invoices_summary_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 3. Export Invoice Line Items CSV
export function exportInvoiceItemsCSV(invoices: Invoice[]) {
  const headers = ['InvoiceNumber', 'InvoiceDate', 'SKU', 'Barcode', 'ProductName', 'HSNCode', 'Pack', 'Unit', 'QtyBilled', 'FreeQty', 'UnitRate', 'MRP', 'SchemeDiscountPct', 'AddlDiscountPct', 'TotalDiscountPct', 'TotalDiscountAmount', 'GSTRate', 'TaxType', 'TaxableAmount', 'CGSTAmount', 'SGSTAmount', 'IGSTAmount', 'LineTotalAmount'];
  
  const rows: string[][] = [];
  for (const inv of invoices) {
    for (const item of inv.items) {
      rows.push([
        escapeCSV(inv.invoiceNumber),
        escapeCSV(inv.date),
        escapeCSV(item.sku),
        escapeCSV(item.barcode),
        escapeCSV(item.productName),
        escapeCSV(item.hsnCode),
        escapeCSV(item.pack),
        escapeCSV(item.unit),
        item.qty.toString(),
        item.freeQty.toString(),
        item.unitRate.toFixed(2),
        item.mrp.toFixed(2),
        item.schemeDiscountPct.toString(),
        item.addlDiscountPct.toString(),
        item.discountPct.toString(),
        item.discountAmount.toFixed(2),
        item.gstRate.toString(),
        escapeCSV(item.taxType),
        item.taxableAmount.toFixed(2),
        item.cgstAmount.toFixed(2),
        item.sgstAmount.toFixed(2),
        item.igstAmount.toFixed(2),
        item.totalAmount.toFixed(2)
      ]);
    }
  }

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `invoice_items_export_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 4. Export Payments CSV
export function exportPaymentsCSV(invoices: Invoice[]) {
  const headers = ['InvoiceNumber', 'Date', 'Time', 'CustomerName', 'PaymentMethod', 'AmountPaid', 'TransactionRef', 'PaymentStatus'];
  const rows = invoices.map(i => [
    escapeCSV(i.invoiceNumber),
    escapeCSV(i.date),
    escapeCSV(i.time),
    escapeCSV(i.customerName),
    escapeCSV(i.paymentMode),
    i.paidAmount.toFixed(2),
    escapeCSV(i.transactionRef || ''),
    i.balanceAmount <= 0 ? 'Full Payment' : 'Partial / Balance'
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `payments_export_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 5. Export Stock Movements CSV
export function exportStockMovementsCSV(movements: StockMovement[]) {
  const headers = ['ID', 'ProductID', 'ProductName', 'MovementType', 'QuantityChange', 'PreviousStock', 'NewStock', 'Reason', 'CreatedAt', 'ReferenceID'];
  const rows = movements.map(m => [
    escapeCSV(m.id),
    escapeCSV(m.productId),
    escapeCSV(m.productName),
    escapeCSV(m.type),
    m.quantityChange.toString(),
    m.previousStock.toString(),
    m.newStock.toString(),
    escapeCSV(m.reason),
    escapeCSV(m.createdAt),
    escapeCSV(m.referenceId || '')
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `stock_movements_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 6. Full Local JSON Snapshot Backup (for Shift-Close / Disaster Recovery)
export async function exportFullLocalBackupJson(): Promise<void> {
  const [
    products,
    productBatches,
    invoices,
    customers,
    suppliers,
    purchaseInvoices,
    shopExpenses,
    staffAttendance,
    stockMovements,
  ] = await Promise.all([
    db.products.toArray().catch(() => []),
    db.productBatches.toArray().catch(() => []),
    db.invoices.toArray().catch(() => []),
    db.customers.toArray().catch(() => []),
    db.suppliers.toArray().catch(() => []),
    db.purchaseInvoices.toArray().catch(() => []),
    db.shopExpenses.toArray().catch(() => []),
    db.staffAttendance.toArray().catch(() => []),
    db.stockMovements.toArray().catch(() => []),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'WebRajya Invoice POS',
    data: {
      products,
      productBatches,
      invoices,
      customers,
      suppliers,
      purchaseInvoices,
      shopExpenses,
      staffAttendance,
      stockMovements,
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `WebRajya_ShiftBackup_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// 7. Admin-Only Master Full-Data Excel Workbook (All 13 Sheets)
export async function exportMasterFullDataExcel(): Promise<{
  totalSheets: number;
  counts: Record<string, number>;
}> {
  const [
    products,
    productBatches,
    productSerials,
    customers,
    suppliers,
    invoices,
    purchaseInvoices,
    stockMovements,
    shopExpenses,
    staffAttendance,
    auditLogs,
    vendorProducts,
    purchaseOrders,
    vendorPayments,
    loyaltyTransactions,
    promotions,
    todosKv,
  ] = await Promise.all([
    db.products.toArray().catch(() => []),
    db.productBatches.toArray().catch(() => []),
    db.productSerials.toArray().catch(() => []),
    db.customers.toArray().catch(() => []),
    db.suppliers.toArray().catch(() => []),
    db.invoices.toArray().catch(() => []),
    db.purchaseInvoices.toArray().catch(() => []),
    db.stockMovements.toArray().catch(() => []),
    db.shopExpenses.toArray().catch(() => []),
    db.staffAttendance.toArray().catch(() => []),
    db.auditLogs.toArray().catch(() => []),
    db.vendorProducts.toArray().catch(() => []),
    db.purchaseOrders.toArray().catch(() => []),
    db.vendorPayments.toArray().catch(() => []),
    db.loyaltyTransactions.toArray().catch(() => []),
    db.promotions.toArray().catch(() => []),
    db.keyValueSettings.get('shop_todos_v1').catch(() => undefined),
  ]);

  let cashSessions: any[] = [];
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data } = await client
        .from('cash_sessions')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(1000);
      if (Array.isArray(data)) cashSessions = data;
    } catch {}
  }

  const wb = XLSX.utils.book_new();
  const appendSheet = (name: string, headers: string[], rows: any[][]) => {
    const aoa = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  };

  // 1. Products Catalog
  appendSheet(
    'Products Catalog',
    ['ID', 'SKU', 'Barcode', 'Product Name', 'Category', 'Pack', 'Unit', 'MRP', 'Purchase Rate', 'Sale Rate', 'HSN', 'GST %', 'Tax Type', 'Stock Qty', 'Min Stock', 'Expiry Date', 'Active', 'Updated At'],
    products.map((p) => [
      p.id, p.sku, p.barcode || '', p.name, p.category, p.packInfo || '', p.unit,
      p.mrp, p.purchaseRate, p.saleRate, p.hsnCode, p.gstRate, p.taxType,
      p.stockQty, p.minStockLevel, p.expiryDate || '', p.isActive !== false ? 'YES' : 'NO', p.updatedAt,
    ])
  );

  // 2. Product Batches & Expiry
  appendSheet(
    'Batches & Expiry',
    ['Batch ID', 'Product ID', 'Batch No', 'MRP', 'Purchase Price', 'Sale Price', 'Wholesale Price', 'Stock Qty', 'Expiry Date', 'Active', 'Updated At'],
    productBatches.map((b) => [
      b.id, b.productId, b.batchNo, b.mrp, b.purchasePrice, b.salePrice,
      b.wholesalePrice ?? '', b.stockQty, b.expiryDate || '', b.isActive !== false ? 'YES' : 'NO', b.updatedAt,
    ])
  );

  // 3. Product Serials
  appendSheet(
    'Product Serials',
    ['ID', 'Product ID', 'Serial Number', 'Status', 'Invoice ID', 'Sold Date', 'Created At'],
    productSerials.map((s) => [
      s.id, s.productId, s.serialNumber, s.status, s.invoiceId || '', s.soldAt || '', s.createdAt,
    ])
  );

  // 4. Customer Khata & Wallet
  appendSheet(
    'Customer Khata & Wallet',
    ['Customer ID', 'Name', 'Mobile', 'Email', 'GSTIN', 'Address', 'Khata Balance (Due)', 'Wallet Balance (Advance)', 'Loyalty Points', 'Created At'],
    customers.map((c) => [
      c.id, c.name, c.mobile || '', c.email || '', c.gstin || '', c.address || '',
      c.creditBalance || 0, c.walletBalance || 0, c.loyaltyPoints || 0, c.createdAt,
    ])
  );

  // 5. Suppliers Ledger
  appendSheet(
    'Suppliers Ledger',
    ['Supplier ID', 'Name', 'Mobile', 'GSTIN', 'Address', 'Balance Payable', 'Created At'],
    suppliers.map((s) => [
      s.id, s.name, s.mobile || '', s.gstin || '', s.address || '',
      s.balancePayable || 0, s.createdAt,
    ])
  );

  // 6. Sales Invoices
  appendSheet(
    'Sales Invoices',
    ['Invoice #', 'Type', 'Date', 'Time', 'Billed By', 'Customer', 'Mobile', 'Payment Mode', 'Products', 'Subtotal', 'Discount', 'GST', 'Net Payable', 'Paid', 'Balance Due', 'Status', 'Notes'],
    invoices.map((i) => [
      i.invoiceNumber, i.invoiceType || 'gst', i.date, i.time || '', i.createdBy || '',
      i.customerName, i.customerMobile || '', i.paymentMode,
      (i.items || []).map((it) => `${it.productName} (x${it.qty})`).join(', '),
      i.subtotal, i.totalDiscount, i.totalGst, i.netPayable, i.paidAmount, i.balanceAmount,
      i.status, i.notes || '',
    ])
  );

  // 7. Sales Line Items
  const lineRows: any[][] = [];
  invoices.forEach((i) => {
    (i.items || []).forEach((it) => {
      lineRows.push([
        i.invoiceNumber, i.date, i.status, i.customerName, it.productName, it.sku || '',
        it.barcode || '', it.hsnCode || '', it.qty, it.freeQty || 0, it.mrp || 0,
        it.unitRate, it.discountAmount || 0, it.taxableAmount || 0, it.gstRate,
        (it.cgstAmount || 0) + (it.sgstAmount || 0) + (it.igstAmount || 0), it.totalAmount,
      ]);
    });
  });
  appendSheet(
    'Sales Line Items',
    ['Invoice #', 'Date', 'Status', 'Customer', 'Product Name', 'SKU', 'Barcode', 'HSN', 'Qty', 'Free Qty', 'MRP', 'Rate', 'Discount', 'Taxable', 'GST %', 'GST Amt', 'Line Total'],
    lineRows
  );

  // 8. Purchase Invoices
  appendSheet(
    'Purchase Invoices',
    ['Bill #', 'Supplier', 'GSTIN', 'Date', 'Products', 'Subtotal', 'GST', 'Grand Total', 'Status'],
    purchaseInvoices.map((p) => [
      p.invoiceNumber, p.supplierName, p.supplierGstin || '', p.invoiceDate,
      (p.items || []).map((it) => `${it.matchedProductName || it.rawName} (x${it.qty})`).join(', '),
      p.subtotal, p.totalGst, p.grandTotal, p.status,
    ])
  );

  // 9. Stock Movements
  appendSheet(
    'Stock Movements',
    ['ID', 'Product Name', 'Type', 'Qty Change', 'Previous Stock', 'New Stock', 'Reason', 'Ref ID', 'Created At'],
    stockMovements.map((m) => [
      m.id, m.productName, m.type, m.quantityChange, m.previousStock, m.newStock,
      m.reason, m.referenceId || '', m.createdAt,
    ])
  );

  // 10. Shop Expenses
  appendSheet(
    'Shop Expenses',
    ['ID', 'Date', 'Time', 'Category', 'Description', 'Mode', 'Amount', 'Staff', 'Session ID'],
    shopExpenses.map((e) => [
      e.id, e.date || e.createdAt.slice(0, 10), e.time || '', e.category,
      e.description || '', (e.paymentMode || 'cash').toUpperCase(), e.amount, e.staffName || '', e.sessionId || '',
    ])
  );

  // 11. Cash Sessions
  appendSheet(
    'Cash Sessions',
    ['Session ID', 'POS ID', 'User', 'Started At', 'Ended At', 'Opening Cash', 'Closing Cash', 'Total Sales', 'Status'],
    cashSessions.map((cs) => [
      cs.id, cs.pos_id || '', cs.username || '', cs.started_at || '', cs.ended_at || '',
      cs.opening_cash || 0, cs.closing_cash ?? '', cs.total_sales ?? '', cs.status || '',
    ])
  );

  // 12. Staff Attendance
  appendSheet(
    'Staff Attendance',
    ['ID', 'Staff Name', 'Date', 'Status', 'Shift Start', 'Shift End', 'Notes', 'Marked By'],
    staffAttendance.map((a) => [
      a.id, a.staffName, a.date, a.status, a.shiftStart || '', a.shiftEnd || '', a.notes || '', a.markedBy || '',
    ])
  );

  // 13. Audit Logs
  appendSheet(
    'Audit Logs',
    ['ID', 'Action', 'Record ID', 'User', 'Role', 'Approved By', 'Reason Code', 'Reason Note', 'IST Time', 'Created At'],
    auditLogs.map((a: any) => [
      a.id, a.action, a.recordId || a.record_id || '', a.userName || a.user_name || '',
      a.userRole || a.user_role || '', a.approvedBy || a.approved_by || '',
      a.reasonCode || a.reason_code || '', a.reasonNote || a.reason_note || '',
      a.istTimestamp || a.ist_timestamp || '', a.createdAt || a.created_at || '',
    ])
  );

  // 14. Vendor Product Catalogs
  appendSheet(
    'Vendor Products',
    ['ID', 'Supplier ID', 'Product ID', 'Product Name', 'SKU', 'Barcode', 'HSN', 'Last Pur Rate', 'Last MRP', 'Last GST %', 'Total Qty Supplied', 'Last Supplied At'],
    vendorProducts.map((vp) => [
      vp.id, vp.supplierId, vp.productId, vp.productName, vp.sku || '', vp.barcode || '',
      vp.hsnCode || '', vp.lastPurchaseRate, vp.lastMrp, vp.lastGstRate, vp.totalQtySupplied, vp.lastSuppliedAt || '',
    ])
  );

  // 15. Purchase Orders
  appendSheet(
    'Purchase Orders',
    ['ID', 'PO Number', 'Supplier', 'Mobile', 'Status', 'Hide From Tax', 'Items Count', 'Subtotal', 'Total GST', 'Grand Total', 'Cash Paid', 'Online Paid', 'Balance Due', 'Created At'],
    purchaseOrders.map((po) => [
      po.id, po.poNumber, po.supplierName, po.supplierMobile || '', po.status,
      po.isTaxHidden ? 'YES' : 'NO', (po.items || []).length, po.subtotal, po.totalGst,
      po.grandTotal, po.cashPaid || 0, po.onlinePaid || 0, po.balanceDue || 0, po.createdAt,
    ])
  );

  // 16. Vendor Payments
  appendSheet(
    'Vendor Payments',
    ['ID', 'Supplier ID', 'PO ID', 'Cash Amount', 'Online Amount', 'Payment Date', 'Note', 'Created At'],
    vendorPayments.map((p) => [
      p.id, p.supplierId, p.poId || '', p.cashAmount, p.onlineAmount, p.paymentDate, p.note || '', p.createdAt,
    ])
  );

  // 17. Loyalty Transactions
  appendSheet(
    'Loyalty Points',
    ['ID', 'Customer ID', 'Invoice ID', 'Type', 'Points', 'Balance After', 'Note', 'Created At'],
    loyaltyTransactions.map((t) => [
      t.id, t.customerId, t.invoiceId || '', t.type, t.points, t.balanceAfter, t.note || '', t.createdAt,
    ])
  );

  // 18. To-Do Tasks
  const todosList: any[] = Array.isArray(todosKv?.value) ? todosKv.value : [];
  appendSheet(
    'To-Do Tasks',
    ['ID', 'Title', 'Category', 'Priority', 'Due Date', 'Assigned To', 'Completed', 'Subtasks', 'Created At'],
    todosList.map((td) => [
      td.id, td.title, td.category || 'General', td.priority || 'normal', td.dueDate || '',
      td.assignedToName || 'All Staff', td.completed ? 'YES' : 'NO',
      Array.isArray(td.subtasks) ? td.subtasks.map((s: any) => `${s.completed ? '[x]' : '[ ]'} ${s.title}`).join('; ') : '',
      td.createdAt || '',
    ])
  );

  // 19. Promotions & Offers
  appendSheet(
    'Promotions & Offers',
    ['ID', 'Name', 'Type', 'Scope', 'Status', 'Code', 'Start Date', 'End Date', 'Updated At'],
    promotions.map((pr) => [
      pr.id, pr.name, pr.promoType, pr.scope, pr.status, pr.code || '', pr.startDate, pr.endDate, pr.updatedAt,
    ])
  );

  const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbOut], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
  link.href = url;
  link.download = `WebRajya_Full_Backup_${stamp}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return {
    totalSheets: 19,
    counts: {
      products: products.length,
      customers: customers.length,
      invoices: invoices.length,
      shopExpenses: shopExpenses.length,
    },
  };
}

export interface MasterImportSummary {
  products: number;
  batches: number;
  serials: number;
  customers: number;
  suppliers: number;
  invoices: number;
  purchases: number;
  stockMovements: number;
  shopExpenses: number;
  staffAttendance: number;
}

// 8. Admin-Only Master Full-Data Excel Workbook Import (.xlsx)
export async function importMasterFullDataExcel(file: File): Promise<MasterImportSummary> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  const readSheetRows = (sheetName: string): Record<string, any>[] => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return [];
    return XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' });
  };

  const nowIso = new Date().toISOString();
  const summary: MasterImportSummary = {
    products: 0,
    batches: 0,
    serials: 0,
    customers: 0,
    suppliers: 0,
    invoices: 0,
    purchases: 0,
    stockMovements: 0,
    shopExpenses: 0,
    staffAttendance: 0,
  };

  // 1. Products Catalog
  const prodRows = readSheetRows('Products Catalog');
  if (prodRows.length > 0) {
    const mapped = prodRows
      .filter((r) => r.ID && r['Product Name'])
      .map((r) => ({
        id: String(r.ID),
        sku: String(r.SKU || r.ID).toUpperCase(),
        barcode: String(r.Barcode || ''),
        name: String(r['Product Name']).toUpperCase(),
        category: String(r.Category || 'UNCATEGORIZED').toUpperCase(),
        packInfo: String(r.Pack || '1*1'),
        unit: (String(r.Unit || 'Pcs') as any),
        mrp: Number(r.MRP || 0),
        purchaseRate: Number(r['Purchase Rate'] || 0),
        saleRate: Number(r['Sale Rate'] || 0),
        hsnCode: String(r.HSN || '4820'),
        gstRate: (Number(r['GST %'] ?? 12) as any),
        taxType: (String(r['Tax Type'] || 'inclusive') as any),
        stockQty: Number(r['Stock Qty'] || 0),
        minStockLevel: Number(r['Min Stock'] || 5),
        isActive: String(r.Active || 'YES').toUpperCase() !== 'NO',
        createdAt: String(r['Updated At'] || nowIso),
        updatedAt: String(r['Updated At'] || nowIso),
        synced: false,
      }));
    if (mapped.length > 0) {
      await db.products.bulkPut(mapped);
      summary.products = mapped.length;
    }
  }

  // 2. Batches & Expiry
  const batchRows = readSheetRows('Batches & Expiry');
  if (batchRows.length > 0) {
    const mapped = batchRows
      .filter((r) => r['Batch ID'] && r['Product ID'])
      .map((r) => ({
        id: String(r['Batch ID']),
        productId: String(r['Product ID']),
        batchNo: String(r['Batch No'] || 'DEFAULT'),
        mrp: Number(r.MRP || 0),
        purchasePrice: Number(r['Purchase Price'] || 0),
        salePrice: Number(r['Sale Price'] || 0),
        wholesalePrice: r['Wholesale Price'] !== '' ? Number(r['Wholesale Price']) : undefined,
        stockQty: Number(r['Stock Qty'] || 0),
        expiryDate: r['Expiry Date'] ? String(r['Expiry Date']) : undefined,
        isActive: String(r.Active || 'YES').toUpperCase() !== 'NO',
        createdAt: String(r['Updated At'] || nowIso),
        updatedAt: String(r['Updated At'] || nowIso),
        synced: false,
      }));
    if (mapped.length > 0) {
      await db.productBatches.bulkPut(mapped);
      summary.batches = mapped.length;
    }
  }

  // 3. Product Serials
  const serialRows = readSheetRows('Product Serials');
  if (serialRows.length > 0) {
    const mapped = serialRows
      .filter((r) => r.ID && r['Serial Number'])
      .map((r) => ({
        id: String(r.ID),
        productId: String(r['Product ID'] || ''),
        serialNumber: String(r['Serial Number']),
        status: (String(r.Status || 'available') as any),
        invoiceId: r['Invoice ID'] ? String(r['Invoice ID']) : undefined,
        soldAt: r['Sold Date'] ? String(r['Sold Date']) : undefined,
        createdAt: String(r['Created At'] || nowIso),
      }));
    if (mapped.length > 0) {
      await db.productSerials.bulkPut(mapped);
      summary.serials = mapped.length;
    }
  }

  // 4. Customer Khata & Wallet
  const custRows = readSheetRows('Customer Khata & Wallet');
  if (custRows.length > 0) {
    const mapped = custRows
      .filter((r) => r['Customer ID'] && r.Name)
      .map((r) => ({
        id: String(r['Customer ID']),
        name: String(r.Name),
        mobile: String(r.Mobile || ''),
        email: r.Email ? String(r.Email) : undefined,
        gstin: r.GSTIN ? String(r.GSTIN) : undefined,
        address: r.Address ? String(r.Address) : undefined,
        creditBalance: Number(r['Khata Balance (Due)'] || 0),
        walletBalance: Number(r['Wallet Balance (Advance)'] || 0),
        createdAt: String(r['Created At'] || nowIso),
      }));
    if (mapped.length > 0) {
      await db.customers.bulkPut(mapped);
      summary.customers = mapped.length;
    }
  }

  // 5. Suppliers Ledger
  const supRows = readSheetRows('Suppliers Ledger');
  if (supRows.length > 0) {
    const mapped = supRows
      .filter((r) => r['Supplier ID'] && r.Name)
      .map((r) => ({
        id: String(r['Supplier ID']),
        name: String(r.Name),
        mobile: String(r.Mobile || ''),
        gstin: r.GSTIN ? String(r.GSTIN) : undefined,
        address: r.Address ? String(r.Address) : undefined,
        balancePayable: Number(r['Balance Payable'] || 0),
        createdAt: String(r['Created At'] || nowIso),
      }));
    if (mapped.length > 0) {
      await db.suppliers.bulkPut(mapped);
      summary.suppliers = mapped.length;
    }
  }

  // 6 & 7. Sales Invoices + Line Items
  const invRows = readSheetRows('Sales Invoices');
  const lineItemRows = readSheetRows('Sales Line Items');
  const itemsByInvoice = new Map<string, any[]>();
  lineItemRows.forEach((lr, idx) => {
    const invNo = String(lr['Invoice #'] || '');
    if (!invNo) return;
    const arr = itemsByInvoice.get(invNo) || [];
    const gstAmt = Number(lr['GST Amt'] || 0);
    arr.push({
      id: `imp_${invNo}_${idx}`,
      productId: String(lr.SKU || lr.Barcode || `imp_prod_${idx}`),
      sku: String(lr.SKU || ''),
      barcode: String(lr.Barcode || ''),
      productName: String(lr['Product Name'] || ''),
      hsnCode: String(lr.HSN || ''),
      unit: 'Pcs',
      qty: Number(lr.Qty || 1),
      freeQty: Number(lr['Free Qty'] || 0),
      mrp: Number(lr.MRP || 0),
      unitRate: Number(lr.Rate || 0),
      discountPct: 0,
      discountAmount: Number(lr.Discount || 0),
      taxableAmount: Number(lr.Taxable || 0),
      gstRate: Number(lr['GST %'] || 0),
      cgstAmount: Number((gstAmt / 2).toFixed(2)),
      sgstAmount: Number((gstAmt / 2).toFixed(2)),
      igstAmount: 0,
      totalAmount: Number(lr['Line Total'] || 0),
    });
    itemsByInvoice.set(invNo, arr);
  });

  if (invRows.length > 0) {
    const mapped = invRows
      .filter((r) => r['Invoice #'])
      .map((r) => {
        const invNo = String(r['Invoice #']);
        const totalGst = Number(r.GST || 0);
        return {
          id: `imp_inv_${invNo}`,
          invoiceNumber: invNo,
          invoiceType: (String(r.Type || 'gst') as any),
          date: String(r.Date || nowIso.slice(0, 10)),
          time: String(r.Time || ''),
          createdBy: r['Billed By'] ? String(r['Billed By']) : undefined,
          customerName: String(r.Customer || 'Cash Customer'),
          customerMobile: String(r.Mobile || ''),
          paymentMode: (String(r['Payment Mode'] || 'cash') as any),
          items: itemsByInvoice.get(invNo) || [],
          subtotal: Number(r.Subtotal || 0),
          totalDiscount: Number(r.Discount || 0),
          totalGst,
          cgstTotal: Number((totalGst / 2).toFixed(2)),
          sgstTotal: Number((totalGst / 2).toFixed(2)),
          igstTotal: 0,
          freightAmount: 0,
          roundOff: 0,
          isInterstate: false,
          netPayable: Number(r['Net Payable'] || 0),
          paidAmount: Number(r.Paid || 0),
          balanceAmount: Number(r['Balance Due'] || 0),
          status: (String(r.Status || 'completed') as any),
          notes: r.Notes ? String(r.Notes) : undefined,
          createdAt: String(r.Date ? `${r.Date}T12:00:00.000Z` : nowIso),
          synced: false,
        };
      });
    if (mapped.length > 0) {
      await db.invoices.bulkPut(mapped);
      summary.invoices = mapped.length;
    }
  }

  // 9. Stock Movements
  const movRows = readSheetRows('Stock Movements');
  if (movRows.length > 0) {
    const mapped = movRows
      .filter((r) => r.ID && r['Product Name'])
      .map((r) => ({
        id: String(r.ID),
        productId: String(r.ID),
        productName: String(r['Product Name']),
        type: (String(r.Type || 'adjustment') as any),
        quantityChange: Number(r['Qty Change'] || 0),
        previousStock: Number(r['Previous Stock'] || 0),
        newStock: Number(r['New Stock'] || 0),
        reason: String(r.Reason || 'Master Import'),
        referenceId: r['Ref ID'] ? String(r['Ref ID']) : undefined,
        createdAt: String(r['Created At'] || nowIso),
      }));
    if (mapped.length > 0) {
      await db.stockMovements.bulkPut(mapped);
      summary.stockMovements = mapped.length;
    }
  }

  // 10. Shop Expenses
  const expRows = readSheetRows('Shop Expenses');
  if (expRows.length > 0) {
    const mapped = expRows
      .filter((r) => r.ID)
      .map((r) => ({
        id: String(r.ID),
        date: String(r.Date || nowIso.slice(0, 10)),
        time: String(r.Time || ''),
        category: (String(r.Category || 'Other') as any),
        description: String(r.Description || ''),
        paymentMode: (String(r.Mode || 'CASH').toLowerCase() === 'upi' ? 'upi' : 'cash') as 'cash' | 'upi',
        amount: Number(r.Amount || 0),
        staffName: r.Staff ? String(r.Staff) : undefined,
        sessionId: r['Session ID'] ? String(r['Session ID']) : undefined,
        createdAt: String(r.Date ? `${r.Date}T12:00:00.000Z` : nowIso),
        synced: false,
      }));
    if (mapped.length > 0) {
      await db.shopExpenses.bulkPut(mapped);
      summary.shopExpenses = mapped.length;
    }
  }

  // 12. Staff Attendance
  const attRows = readSheetRows('Staff Attendance');
  if (attRows.length > 0) {
    const mapped = attRows
      .filter((r) => r.ID && r['Staff Name'] && r.Date)
      .map((r) => ({
        id: String(r.ID),
        staffId: String(r.ID).split('_')[0] || String(r['Staff Name']),
        staffName: String(r['Staff Name']),
        date: String(r.Date),
        status: (String(r.Status || 'present') as any),
        shiftStart: r['Shift Start'] ? String(r['Shift Start']) : undefined,
        shiftEnd: r['Shift End'] ? String(r['Shift End']) : undefined,
        notes: String(r.Notes || ''),
        markedBy: r['Marked By'] ? String(r['Marked By']) : undefined,
        updatedAt: nowIso,
        synced: false,
      }));
    if (mapped.length > 0) {
      await db.staffAttendance.bulkPut(mapped);
      summary.staffAttendance = mapped.length;
    }
  }

  return summary;
}

// 9. Complete JSON Snapshot Import (supports WebRajya_ShiftBackup_*.json)
export async function importFullLocalBackupJson(jsonText: string): Promise<MasterImportSummary> {
  const parsed = JSON.parse(jsonText);
  const d = parsed?.data || parsed || {};
  const summary: MasterImportSummary = {
    products: 0,
    batches: 0,
    serials: 0,
    customers: 0,
    suppliers: 0,
    invoices: 0,
    purchases: 0,
    stockMovements: 0,
    shopExpenses: 0,
    staffAttendance: 0,
  };

  if (Array.isArray(d.products) && d.products.length > 0) {
    await db.products.bulkPut(d.products.map((p: any) => ({ ...p, synced: false })));
    summary.products = d.products.length;
  }
  if (Array.isArray(d.productBatches) && d.productBatches.length > 0) {
    await db.productBatches.bulkPut(d.productBatches.map((b: any) => ({ ...b, synced: false })));
    summary.batches = d.productBatches.length;
  }
  if (Array.isArray(d.customers) && d.customers.length > 0) {
    await db.customers.bulkPut(d.customers);
    summary.customers = d.customers.length;
  }
  if (Array.isArray(d.suppliers) && d.suppliers.length > 0) {
    await db.suppliers.bulkPut(d.suppliers);
    summary.suppliers = d.suppliers.length;
  }
  if (Array.isArray(d.invoices) && d.invoices.length > 0) {
    await db.invoices.bulkPut(d.invoices.map((i: any) => ({ ...i, synced: false })));
    summary.invoices = d.invoices.length;
  }
  if (Array.isArray(d.purchaseInvoices) && d.purchaseInvoices.length > 0) {
    await db.purchaseInvoices.bulkPut(d.purchaseInvoices);
    summary.purchases = d.purchaseInvoices.length;
  }
  if (Array.isArray(d.shopExpenses) && d.shopExpenses.length > 0) {
    await db.shopExpenses.bulkPut(d.shopExpenses.map((e: any) => ({ ...e, synced: false })));
    summary.shopExpenses = d.shopExpenses.length;
  }
  if (Array.isArray(d.staffAttendance) && d.staffAttendance.length > 0) {
    await db.staffAttendance.bulkPut(d.staffAttendance.map((a: any) => ({ ...a, synced: false })));
    summary.staffAttendance = d.staffAttendance.length;
  }
  if (Array.isArray(d.stockMovements) && d.stockMovements.length > 0) {
    await db.stockMovements.bulkPut(d.stockMovements);
    summary.stockMovements = d.stockMovements.length;
  }

  return summary;
}
