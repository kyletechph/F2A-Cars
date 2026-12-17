import type { Request } from 'express';
import { config } from '../../config.js';
import { one } from '../../db/pool.js';
import { verifyMfa } from '../../lib/crypto.js';
import { HttpError } from '../../lib/http.js';
import { recordAudit } from '../../services/audit.js';

/** Step-up verification for consequential actions: the actor re-enters a current authenticator code. Limited to a few failures per 15 minutes. */
export async function requireReauth(req: Request, code: unknown) {
  const recent = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM audit_logs WHERE actor_id = $1 AND action = 'Step-up verification failed' AND occurred_at > now() - interval '15 minutes'`,
    [req.auth!.user.id],
  );
  if (recent!.n >= config.maxFailedStepUpsPerUser) {
    throw new HttpError(429, 'rate_limited', 'Too many incorrect codes. Wait 15 minutes before trying this change again.');
  }
  if (!(await verifyMfa(req.auth!.user.mfaSecret, code))) {
    if (code) await recordAudit(req, { action: 'Step-up verification failed', resourceType: 'session', result: 'failure' });
    throw new HttpError(401, 'reauth_required', 'Verify your identity with a current authenticator code to apply this change.');
  }
}

export const actorName = (req: Request) => `${req.auth!.user.firstName} ${req.auth!.user.lastName}`;

export function csvEscape(value: unknown) {
  const s = value === null || value === undefined ? '' : String(value);
  // Neutralise spreadsheet formula injection as well as quoting.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const toCsv = (header: string[], rows: unknown[][]) => [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n') + '\n';
