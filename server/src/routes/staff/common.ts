import type { Request } from 'express';
import { verifyMfa } from '../../lib/crypto.js';
import { HttpError } from '../../lib/http.js';

/** Step-up verification for consequential actions: the actor re-enters a current authenticator code. */
export async function requireReauth(req: Request, code: unknown) {
  if (!(await verifyMfa(req.auth!.user.mfaSecret, code))) {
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
