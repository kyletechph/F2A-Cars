import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { can, isStaffRole, ROLE_LABELS, type Permission } from '../auth/permissions.js';
import { forbidden, HttpError, unauthorized } from '../lib/http.js';
import { recordAudit } from '../services/audit.js';
import { clearSessionCookie, findSessionByToken, revokeSession } from '../services/sessions.js';
import { getSettings } from '../services/settings.js';

/** Resolves the session cookie (if any) onto req.auth. Never rejects on its own. */
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[config.cookieName];
  if (!token || typeof token !== 'string') return next();

  const row = await findSessionByToken(token);
  if (!row || row.status === 'suspended') {
    clearSessionCookie(res);
    return next();
  }

  // Staff sessions are bound by workspace idle-timeout and maximum-length policy.
  if (isStaffRole(row.role) && row.stage === 'full') {
    const { security } = await getSettings();
    const idleMs = security.idleTimeoutMinutes * 60_000;
    const maxMs = security.maxSessionHours * 3_600_000;
    const now = Date.now();
    if (now - new Date(row.last_seen_at).getTime() > idleMs || now - new Date(row.verified_at ?? row.created_at).getTime() > maxMs) {
      await revokeSession(row.session_id);
      clearSessionCookie(res);
      res.setHeader('X-Session-Expired', 'staff-timeout');
      return next();
    }
  }

  req.auth = {
    user: {
      id: row.id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      role: row.role,
      status: row.status,
      mfaEnabled: row.mfa_enabled,
      mfaSecret: row.mfa_secret,
    },
    session: { id: row.session_id, stage: row.stage, createdAt: row.created_at, verifiedAt: row.verified_at, expiresAt: row.expires_at },
  };

  // Touch at most once a minute to keep writes cheap.
  if (Date.now() - new Date(row.last_seen_at).getTime() > 60_000) {
    await query('UPDATE sessions SET last_seen_at = now() WHERE id = $1', [row.session_id]);
    await query('UPDATE users SET last_active_at = now() WHERE id = $1', [row.id]);
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || req.auth.session.stage !== 'full') throw unauthorized();
  next();
}

/** Customer portal APIs: only customer accounts. Staff use the workspace, never the portal. */
export function requireCustomer(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth || req.auth.session.stage !== 'full') throw unauthorized();
  if (req.auth.user.role !== 'customer') throw forbidden('This area is for customer accounts.');
  next();
}

/**
 * Staff workspace gate: an MFA-verified session belonging to an active staff
 * account. Customers who reach it get the same 403 every time, and the attempt is audited.
 */
export async function requireStaff(req: Request, res: Response, next: NextFunction) {
  if (!req.auth || req.auth.session.stage !== 'full') throw unauthorized();
  const { user } = req.auth;
  if (!isStaffRole(user.role) || user.status !== 'active' || !user.mfaEnabled) {
    await recordAudit(req, {
      action: 'Restricted workspace access denied',
      resourceType: 'route',
      resourceId: `${req.method} ${req.originalUrl.split('?')[0]}`,
      result: 'denied',
    });
    throw new HttpError(403, 'restricted_workspace', 'This space is for staff.');
  }
  next();
}

export function requirePermission(...permissions: Permission[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const role = req.auth?.user.role;
    if (!role || !permissions.every((p) => can(role, p))) {
      await recordAudit(req, {
        action: 'Permission denied',
        resourceType: 'route',
        resourceId: `${req.method} ${req.originalUrl.split('?')[0]}`,
        result: 'denied',
        reason: `${role ? ROLE_LABELS[role] : 'Unknown'} lacks ${permissions.join(', ')}`,
      });
      throw forbidden('Your role does not include this action.');
    }
    next();
  };
}

/**
 * Safety net for "every staff state change is recorded". Handlers write rich
 * entries (before/after) inside their transaction; if a successful mutating
 * request somehow finishes without one, this writes a minimal entry so the
 * change never goes unrecorded.
 */
export function auditStaffMutations(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  res.on('finish', () => {
    if (res.statusCode >= 400 || res.locals.auditRecorded) return;
    recordAudit(req, {
      action: `Unlabelled staff change · ${req.method}`,
      resourceType: 'route',
      resourceId: req.originalUrl.split('?')[0],
    }).catch((err) => console.error('audit safety-net failed', err));
  });
  next();
}
