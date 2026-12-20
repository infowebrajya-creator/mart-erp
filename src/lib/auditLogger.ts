import { db } from './db';
import { getSupabaseClient } from './supabase';
import { getPersistentDeviceId } from './realtimeSync';

export type ComplianceEventAction =
  | 'INVOICE_CREATED'
  | 'INVOICE_CANCELLED'
  | 'CREDIT_NOTE_ISSUED'
  | 'HIGH_DISCOUNT'
  | 'PAYMENT_MODE_SWITCH'
  | 'REPRINT_INVOICE'
  | 'REPRINT_OVERRIDE'
  | 'STOCK_ADJUSTMENT';

export interface ComplianceAuditInput {
  action: ComplianceEventAction;
  recordId: string;
  originalPayload?: any;
  newPayload?: any;
  userId?: string;
  userName?: string;
  userRole?: string;
  approvedBy?: string;
  reasonCode?: string;
  reasonNote?: string;
}

const OWNER_ALERTS_KEY = 'webrajya_owner_leakage_alerts';

export interface OwnerLeakageAlert {
  id: string;
  action: ComplianceEventAction;
  recordId: string;
  summary: string;
  staffName: string;
  approvedBy?: string;
  createdAt: string;
}

export function getOwnerLeakageAlerts(): OwnerLeakageAlert[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OWNER_ALERTS_KEY);
    return raw ? (JSON.parse(raw) as OwnerLeakageAlert[]) : [];
  } catch {
    return [];
  }
}

export function recordOwnerLeakageAlert(alert: Omit<OwnerLeakageAlert, 'id' | 'createdAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const entry: OwnerLeakageAlert = {
      ...alert,
      id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...getOwnerLeakageAlerts()].slice(0, 100);
    localStorage.setItem(OWNER_ALERTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export async function logComplianceEvent(input: ComplianceAuditInput): Promise<void> {
  const now = new Date();
  const istTimestamp = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const deviceId = getPersistentDeviceId();
  const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const localEntry = {
    id,
    action: input.action,
    recordId: input.recordId,
    originalPayload: input.originalPayload || null,
    newPayload: input.newPayload || null,
    userId: input.userId || null,
    userName: input.userName || 'Staff',
    userRole: input.userRole || 'staff',
    approvedBy: input.approvedBy || null,
    reasonCode: input.reasonCode || null,
    reasonNote: input.reasonNote || null,
    deviceId,
    istTimestamp,
    createdAt: now.toISOString(),
  };

  await db.auditLogs.put(localEntry).catch(() => {});

  const client = getSupabaseClient();
  if (client) {
    const fullRow = {
      id,
      action: input.action,
      record_id: input.recordId,
      details: JSON.stringify({
        reasonCode: input.reasonCode,
        reasonNote: input.reasonNote,
        approvedBy: input.approvedBy,
        userName: input.userName,
        userRole: input.userRole,
      }),
      original_payload: input.originalPayload || null,
      new_payload: input.newPayload || null,
      user_id: input.userId || null,
      user_name: input.userName || null,
      user_role: input.userRole || null,
      approved_by: input.approvedBy || null,
      reason_code: input.reasonCode || null,
      reason_note: input.reasonNote || null,
      device_id: deviceId,
      ist_timestamp: istTimestamp,
      created_at: localEntry.createdAt,
    };

    const { error } = await client.from('audit_logs').insert(fullRow);
    if (error && (error.code === 'PGRST204' || /column/i.test(error.message || ''))) {
      // Fallback if migration 16 hasn't been applied yet
      await client
        .from('audit_logs')
        .insert({
          id,
          action: input.action,
          record_id: input.recordId,
          details: fullRow.details,
          created_at: localEntry.createdAt,
        })
        .then(() => {}, () => {});
    }
  }
}
