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
    ['ID', 'SKU', 'Barcode', 'Product Name', 'Category', 'Pack', 'Unit', 'MRP', 'Purchase Rate', 'Sale Rate', 'HSN', 'GST %', 'Tax Type', 'Stock Qty', 'Min Stock', 'Active', 'Updated At'],
    products.map((p) => [
      p.id, p.sku, p.barcode || '', p.name, p.category, p.packInfo || '', p.unit,
      p.mrp, p.purchaseRate, p.saleRate, p.hsnCode, p.gstRate, p.taxType,
      p.stockQty, p.minStockLevel, p.isActive !== false ? 'YES' : 'NO', p.updatedAt,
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
    ['Customer ID', 'Name', 'Mobile', 'Email', 'GSTIN', 'Address', 'Khata Balance (Due)', 'Wallet Balance (Advance)', 'Created At'],
    customers.map((c) => [
      c.id, c.name, c.mobile || '', c.email || '', c.gstin || '', c.address || '',
      c.creditBalance || 0, c.walletBalance || 0, c.createdAt,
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

  const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbOut], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `WebRajya_Master_Data_Export_${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return {
    totalSheets: 13,
    counts: {
      products: products.length,
      customers: customers.length,
      invoices: invoices.length,
      shopExpenses: shopExpenses.length,
    },
  };
}
