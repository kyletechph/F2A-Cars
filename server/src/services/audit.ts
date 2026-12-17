import type { Request, Response } from 'express';
import { pool, type Db } from '../db/pool.js';
import { ROLE_LABELS } from '../auth/permissions.js';

export interface AuditEntry {
  action: string;
  resourceType?: string;
  resourceId?: string;
  resourceLabel?: string;
  result?: 'success' | 'denied' | 'failure';
  before?: unknown;
  after?: unknown;
  reason?: string;
  /** Override the actor (e.g. a sign-in attempt before a session exists). */
  actor?: { id: string | null; label: string; role?: string | null };
}

/** Never let credentials or document contents leak into the audit trail. */
const REDACT = /password|secret|token|code|hash|ssn|storage_key/i;
function scrub(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (Array.isArray(value)) return value.map(scrub);
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, REDACT.test(k) ? '[redacted]' : scrub(v)]));
  }
  return value;
}

/**
 * Append an audit entry. Pass the transaction client so the entry commits or
 * rolls back together with the change it describes. Marks the response as
 * audited so the safety-net middleware doesn't write a duplicate.
 */
export async function recordAudit(req: Request, entry: AuditEntry, db: Db = pool, res?: Response) {
  const user = req.auth?.user;
  const actor = entry.actor ?? (user ? { id: user.id, label: `${user.firstName} ${user.lastName}`, role: ROLE_LABELS[user.role] } : { id: null, label: 'Anonymous', role: null });
  await db.query(
    `INSERT INTO audit_logs (actor_id, actor_label, actor_role, action, resource_type, resource_id, resource_label, result, before_state, after_state, reason, ip, user_agent, request_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      actor.id,
      actor.label,
      actor.role ?? null,
      entry.action,
      entry.resourceType ?? null,
      entry.resourceId ?? null,
      entry.resourceLabel ?? null,
      entry.result ?? 'success',
      entry.before === undefined ? null : JSON.stringify(scrub(entry.before)),
      entry.after === undefined ? null : JSON.stringify(scrub(entry.after)),
      entry.reason ?? null,
      req.ip ?? null,
      req.get('user-agent')?.slice(0, 300) ?? null,
      req.id,
    ],
  );
  const target = res ?? (req.res as Response | undefined);
  if (target && (entry.result ?? 'success') === 'success') target.locals.auditRecorded = true;
}
