import { db } from './db';
import { getSupabaseClient } from './supabase';
import { useAuthStore } from '../store/useAuthStore';
import type { AuditLog, Product, UserRole } from '../types';

export interface FieldChangeDiff {
  old: unknown;
  new: unknown;
}

export interface RecordInventoryAuditInput {
  action:
    | 'INVENTORY_PRODUCT_CREATE'
    | 'INVENTORY_PRODUCT_UPDATE'
    | 'INVENTORY_PRODUCT_DELETE'
    | 'INVENTORY_STATUS_TOGGLE'
    | 'INVENTORY_STOCK_ADJUST'
    | 'INVENTORY_BATCH_RESTOCK';
  recordId: string;
  productName: string;
  sku?: string;
  changes?: Record<string, FieldChangeDiff>;
  reason?: string;
  source?: string;
}

const TRACKED_PRODUCT_FIELDS: (keyof Product)[] = [
  'name',
  'sku',
  'barcode',
  'category',
  'unit',
  'mrp',
  'purchaseRate',
  'saleRate',
  'hsnCode',
  'gstRate',
  'stockQty',
  'minStockLevel',
  'isActive',
];

export function computeProductFieldDiff(
  existing: Product,
  updates: Partial<Product>
): Record<string, FieldChangeDiff> {
  const diff: Record<string, FieldChangeDiff> = {};
  for (const field of TRACKED_PRODUCT_FIELDS) {
    if (updates[field] === undefined) continue;
    const prevVal = existing[field];
    const nextVal = updates[field];
    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      diff[field] = { old: prevVal ?? null, new: nextVal ?? null };
    }
  }
  return diff;
}

export async function recordInventoryAuditLog(input: RecordInventoryAuditInput): Promise<void> {
  const user = useAuthStore.getState().user;
  const changedByName = user?.name || user?.email || 'Unknown User';
  const changedByRole: UserRole = user?.role || 'salesperson';
  const nowIso = new Date().toISOString();

  const entry: AuditLog = {
    id: `audit_inv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    action: input.action,
    tableName: 'products',
    recordId: input.recordId,
    createdBy: changedByName,
    userRole: changedByRole,
    createdAt: nowIso,
    details: {
      productName: input.productName,
      sku: input.sku || '',
      changedByName,
      changedByRole,
      changedById: user?.id || '',
      changes: input.changes || {},
      reason: input.reason || '',
      source: input.source || '',
    },
  };

  try {
    await db.auditLogs.put(entry);
  } catch {
    // ignore local IndexedDB error
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const { error } = await client.from('audit_logs').insert({
        id: entry.id,
        action: entry.action,
        table_name: entry.tableName,
        record_id: entry.recordId,
        details: entry.details,
        created_by: changedByName,
        user_role: changedByRole,
        created_at: nowIso,
      });

      // Fallback if 10_user_sessions_and_inventory_audit.sql hasn't been applied yet
      if (error && /created_by|user_role|column/i.test(error.message)) {
        await client.from('audit_logs').insert({
          id: entry.id,
          action: entry.action,
          table_name: entry.tableName,
          record_id: entry.recordId,
          details: entry.details,
          created_at: nowIso,
        });
      }
    } catch {
      // ignore network/Supabase error so local operation still succeeds
    }
  }
}

export async function fetchInventoryAuditLogs(): Promise<AuditLog[]> {
  const byId = new Map<string, AuditLog>();

  try {
    const localLogs = await db.auditLogs
      .filter((l: AuditLog) => l.tableName === 'products' || String(l.action || '').startsWith('INVENTORY_'))
      .toArray();
    for (const l of localLogs) {
      byId.set(l.id, l);
    }
  } catch {
    // ignore
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const { data } = await client
        .from('audit_logs')
        .select('*')
        .eq('table_name', 'products')
        .order('created_at', { ascending: false })
        .limit(500);

      if (data && Array.isArray(data)) {
        for (const row of data) {
          const details = (row.details || {}) as Record<string, any>;
          const mapped: AuditLog = {
            id: row.id,
            action: row.action,
            tableName: row.table_name,
            recordId: row.record_id || '',
            details,
            createdBy: row.created_by || details.changedByName || 'Unknown',
            userRole: (row.user_role || details.changedByRole || 'salesperson') as UserRole,
            createdAt: row.created_at,
          };
          byId.set(mapped.id, mapped);
        }
        await db.auditLogs.bulkPut(Array.from(byId.values())).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatChangesSummary(log: AuditLog): string {
  const changes = (log.details?.changes || {}) as Record<string, FieldChangeDiff>;
  const entries = Object.entries(changes);
  if (entries.length === 0) {
    return log.details?.reason || log.action;
  }
  return entries
    .map(([field, diff]) => `${field}: ${String(diff.old ?? '—')} -> ${String(diff.new ?? '—')}`)
    .join('; ');
}

export function downloadInventoryChangeLogCsv(logs: AuditLog[], filenamePrefix = 'inventory-change-log'): void {
  const headers = [
    'Date & Time',
    'Staff Name',
    'Role',
    'Action',
    'Product Name',
    'SKU',
    'Changes (Old -> New)',
    'Reason / Source',
  ];

  const rows = logs.map((log) => {
    const details = log.details || {};
    const staffName = log.createdBy || details.changedByName || 'Unknown';
    const role = log.userRole || details.changedByRole || 'unknown';
    return [
      new Date(log.createdAt).toLocaleString('en-IN'),
      staffName,
      role.toUpperCase(),
      log.action,
      details.productName || log.recordId,
      details.sku || '',
      formatChangesSummary(log),
      details.reason || details.source || '',
    ];
  });

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${filenamePrefix}-${dateTag}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
