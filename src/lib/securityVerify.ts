import { getSupabaseClient } from './supabase';
import { hashPassword, constantTimeEqual } from '../utils/sanitize';
import { db } from './db';

/**
 * Verifies a restricted secret (vault_pin / developer_password) via Supabase RPC
 * (`verify_security_secret`) so hashes are validated server-side when online,
 * with a constant-time local fallback when offline or if the RPC is not yet installed.
 */
export async function verifySecuritySecret(
  secretKey: 'vault_pin' | 'developer_password',
  candidatePlaintext: string,
  offlineFallbackHash: string
): Promise<boolean> {
  const candidateHash = (await hashPassword(candidatePlaintext.trim())).toLowerCase();
  const client = getSupabaseClient();

  if (client) {
    try {
      const { data, error } = await client.rpc('verify_security_secret', {
        p_secret_key: secretKey,
        p_candidate_hash: candidateHash,
      });
      if (!error && typeof data === 'boolean') {
        return data;
      }
    } catch {
      // Fallback to local verification when offline or RPC not yet deployed
    }
  }

  return constantTimeEqual(candidateHash, offlineFallbackHash.toLowerCase());
}

/**
 * Records an immutable audit trail entry whenever a restricted Admin Vault action
 * (All Data Exports, CA Reports, or Deleted Sales Archive) is accessed.
 */
export async function logVaultAccessAudit(
  action: 'vault_exports_opened' | 'vault_ca_reports_opened' | 'vault_deleted_sales_opened',
  actorName: string
): Promise<void> {
  const now = new Date().toISOString();
  const id = `audit_vault_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  await db.auditLogs
    .put({
      id,
      action,
      entityType: 'security_vault',
      entityId: action,
      userId: actorName,
      userName: actorName,
      details: `Accessed restricted admin section (${action})`,
      createdAt: now,
    } as any)
    .catch(() => {});

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('audit_logs').insert({
        id,
        action,
        entity_type: 'security_vault',
        entity_id: action,
        user_name: actorName,
        details: `Accessed restricted admin section (${action})`,
        created_at: now,
      });
    } catch {
      // Ignore if offline
    }
  }
}
