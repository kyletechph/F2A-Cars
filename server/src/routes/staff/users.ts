import { Router } from 'express';
import { z } from 'zod';
import { config } from '../../config.js';
import { one, query, transaction } from '../../db/pool.js';
import { permissionsFor, PERMISSIONS, ROLE_LABELS, STAFF_ROLES, type Role } from '../../auth/permissions.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { conflict, forbidden, notFound, param, parse, unprocessable } from '../../lib/http.js';
import { requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../services/audit.js';
import { revokeAllSessions } from '../../services/sessions.js';
import { getSettings } from '../../services/settings.js';
import { requireReauth } from './common.js';

export const usersRouter = Router();
usersRouter.use(requirePermission('staff.manage'));

const PERMISSION_LABELS: Record<string, string> = {
  'inventory.view': 'View inventory',
  'inventory.edit': 'Create and edit listings',
  'inventory.publish': 'Publish inspected listings',
  'tradeins.decide': 'Review trade-in appraisals',
  'applications.review': 'Review purchase applications',
  'staff.manage': 'Manage staff or roles',
  'audit.read': 'Read security audit log',
};

usersRouter.get('/roles', (_req, res) => {
  res.json({
    roles: STAFF_ROLES.map((r) => ({
      role: r,
      label: ROLE_LABELS[r],
      permissions: Object.entries(PERMISSION_LABELS).map(([key, label]) => ({ key, label, allowed: permissionsFor(r).includes(key as (typeof PERMISSIONS)[number]) })),
    })),
  });
});

usersRouter.get('/', async (req, res) => {
  const f = parse(
    z.object({ type: z.enum(['staff', 'customers', 'invited']).default('staff'), q: z.string().trim().max(80).optional(), role: z.string().optional(), status: z.string().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(10) }),
    req.query,
  );
  const where = [f.type === 'customers' ? `u.role = 'customer'` : f.type === 'invited' ? `u.status = 'invited'` : `u.role <> 'customer'`];
  const params: unknown[] = [];
  if (f.q) {
    params.push(`%${f.q.replace(/[%_]/g, '')}%`);
    where.push(`(u.first_name || ' ' || u.last_name || ' ' || u.email) ILIKE $${params.length}`);
  }
  if (f.role) {
    params.push(f.role);
    where.push(`u.role::text = $${params.length}`);
  }
  if (f.status) {
    params.push(f.status);
    where.push(`u.status::text = $${params.length}`);
  }
  const sql = where.join(' AND ');
  const total = (await one(`SELECT count(*)::int AS n FROM users u WHERE ${sql}`, params))!.n;
  const { rows } = await query(
    `SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.status, u.mfa_enabled, u.last_active_at, u.created_at,
            (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > now() AND s.stage = 'full') AS active_sessions,
            (SELECT i.expires_at FROM staff_invitations i WHERE i.user_id = u.id AND i.accepted_at IS NULL AND i.cancelled_at IS NULL ORDER BY i.created_at DESC LIMIT 1) AS invite_expires_at
       FROM users u WHERE ${sql} ORDER BY u.role DESC, u.first_name LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    params,
  );
  const counts = await one(`SELECT count(*) FILTER (WHERE role <> 'customer')::int AS staff, count(*) FILTER (WHERE role = 'customer')::int AS customers, count(*) FILTER (WHERE status = 'invited')::int AS invited FROM users`);
  res.json({
    items: rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: `${u.first_name} ${u.last_name}`,
      role: u.role,
      roleLabel: ROLE_LABELS[u.role as Role],
      status: u.status,
      mfaEnabled: u.mfa_enabled,
      lastActiveAt: u.last_active_at,
      activeSessions: u.active_sessions,
      inviteExpiresAt: u.invite_expires_at,
      isYou: u.id === req.auth!.user.id,
    })),
    total,
    page: f.page,
    pageSize: f.pageSize,
    counts,
  });
});

usersRouter.post('/invitations', async (req, res) => {
  const body = parse(
    z.object({ fullName: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email(), role: z.enum(STAFF_ROLES), note: z.string().trim().max(500).optional() }),
    req.body,
  );
  const [firstName, ...rest] = body.fullName.split(/\s+/);
  const lastName = rest.join(' ') || '—';
  const token = randomToken();
  const invite = await transaction(async (db) => {
    const existing = await one('SELECT id, role, status, password_hash FROM users WHERE email = $1', [body.email], db);
    // A cancelled invitation leaves a suspended account that never set a password; invite it again.
    const reusable = existing && existing.role !== 'customer' && existing.status === 'suspended' && !existing.password_hash;
    if (existing && !reusable) throw conflict(existing.role === 'customer' ? 'This email belongs to a customer account. Use a work email for staff access.' : 'This teammate already has an account or a pending invite.');
    const user = reusable
      ? await one(`UPDATE users SET first_name = $2, last_name = $3, role = $4, status = 'invited', updated_at = now() WHERE id = $1 RETURNING id`, [existing.id, firstName, lastName, body.role], db)
      : await one(`INSERT INTO users (email, first_name, last_name, role, status) VALUES ($1,$2,$3,$4,'invited') RETURNING id`, [body.email, firstName, lastName, body.role], db);
    const row = await one(
      `INSERT INTO staff_invitations (user_id, token_hash, role, note, invited_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, expires_at`,
      [user.id, sha256(token), body.role, body.note ?? null, req.auth!.user.id, new Date(Date.now() + config.inviteHours * 3_600_000)],
      db,
    );
    await recordAudit(req, { action: 'Staff invitation sent', resourceType: 'user', resourceId: user.id, resourceLabel: body.fullName, after: { email: body.email, role: ROLE_LABELS[body.role] } }, db);
    return { userId: user.id, invitationId: row.id, expiresAt: row.expires_at };
  });
  console.info(`[dev] staff invitation link: ${config.clientOrigin}/staff/invite/${token}`);
  res.status(201).json({ ...invite, ...(config.exposeDevTokens ? { devInviteUrl: `/staff/invite/${token}` } : {}) });
});

usersRouter.post('/:id/invitation/resend', async (req, res) => {
  const token = randomToken();
  const expiresAt = await transaction(async (db) => {
    const u = await one(`SELECT id, first_name, last_name, status, role FROM users WHERE id = $1 FOR UPDATE`, [param(req, 'id')], db);
    if (!u || u.status !== 'invited') throw notFound('No pending invitation for this person.');
    await query('UPDATE staff_invitations SET cancelled_at = now() WHERE user_id = $1 AND accepted_at IS NULL AND cancelled_at IS NULL', [u.id], db);
    const row = await one(`INSERT INTO staff_invitations (user_id, token_hash, role, invited_by, expires_at) VALUES ($1,$2,$3,$4,$5) RETURNING expires_at`, [u.id, sha256(token), u.role, req.auth!.user.id, new Date(Date.now() + config.inviteHours * 3_600_000)], db);
    await recordAudit(req, { action: 'Staff invitation resent', resourceType: 'user', resourceId: u.id, resourceLabel: `${u.first_name} ${u.last_name}` }, db);
    return row.expires_at;
  });
  console.info(`[dev] staff invitation link: ${config.clientOrigin}/staff/invite/${token}`);
  res.json({ expiresAt, ...(config.exposeDevTokens ? { devInviteUrl: `/staff/invite/${token}` } : {}) });
});

usersRouter.delete('/:id/invitation', async (req, res) => {
  await transaction(async (db) => {
    const u = await one(`SELECT id, first_name, last_name, status FROM users WHERE id = $1 FOR UPDATE`, [param(req, 'id')], db);
    if (!u || u.status !== 'invited') throw notFound('No pending invitation for this person.');
    await query('UPDATE staff_invitations SET cancelled_at = now() WHERE user_id = $1 AND accepted_at IS NULL AND cancelled_at IS NULL', [u.id], db);
    await query(`UPDATE users SET status = 'suspended', updated_at = now() WHERE id = $1`, [u.id], db);
    await recordAudit(req, { action: 'Staff invitation cancelled', resourceType: 'user', resourceId: u.id, resourceLabel: `${u.first_name} ${u.last_name}`, before: { status: 'invited' }, after: { status: 'cancelled' } }, db);
  });
  res.json({ ok: true });
});

async function loadStaffTarget(req: Express.Request, id: string, db: any) {
  const u = await one(`SELECT * FROM users WHERE id = $1 FOR UPDATE`, [id], db);
  if (!u) throw notFound();
  if (u.role === 'customer') throw forbidden('Customer accounts never receive staff roles.');
  if (u.id === req.auth!.user.id) throw forbidden('Ask another administrator to change your own access.');
  return u;
}

async function ensureAnotherAdmin(db: any, excludingId: string) {
  const n = (await one(`SELECT count(*)::int AS n FROM users WHERE role = 'administrator' AND status = 'active' AND id <> $1`, [excludingId], db))!.n;
  if (n === 0) throw conflict('At least one active administrator must remain.');
}

usersRouter.patch('/:id/role', async (req, res) => {
  const body = parse(z.object({ role: z.enum(STAFF_ROLES), reason: z.string().trim().min(3).max(500), mfaCode: z.string().optional() }), req.body);
  const settings = await getSettings();
  if (settings.security.reauthForRoleEdits) await requireReauth(req, body.mfaCode);
  const out = await transaction(async (db) => {
    const u = await loadStaffTarget(req, param(req, 'id'), db);
    if (u.role === body.role) throw unprocessable('Choose a different role.');
    if (u.role === 'administrator') await ensureAnotherAdmin(db, u.id);
    await query('UPDATE users SET role = $1, updated_at = now() WHERE id = $2', [body.role, u.id], db);
    const revoked = settings.security.revokeSessionsOnRoleChange ? await revokeAllSessions(u.id, db) : 0;
    await recordAudit(req, { action: 'Staff role changed', resourceType: 'user', resourceId: u.id, resourceLabel: `${u.first_name} ${u.last_name}`, before: { role: ROLE_LABELS[u.role as Role] }, after: { role: ROLE_LABELS[body.role], sessionsRevoked: revoked }, reason: body.reason }, db);
    return { revoked };
  });
  res.json({ ok: true, sessionsRevoked: out.revoked });
});

usersRouter.post('/:id/suspend', async (req, res) => {
  const body = parse(z.object({ reason: z.string().trim().min(3).max(500), mfaCode: z.string().optional() }), req.body);
  await requireReauth(req, body.mfaCode);
  const out = await transaction(async (db) => {
    const u = await loadStaffTarget(req, param(req, 'id'), db);
    if (u.status === 'suspended') throw conflict('This account is already suspended.');
    if (u.role === 'administrator') await ensureAnotherAdmin(db, u.id);
    await query(`UPDATE users SET status = 'suspended', updated_at = now() WHERE id = $1`, [u.id], db);
    const revoked = await revokeAllSessions(u.id, db);
    await recordAudit(req, { action: 'Account suspended', resourceType: 'user', resourceId: u.id, resourceLabel: `${u.first_name} ${u.last_name}`, before: { status: `Active · ${ROLE_LABELS[u.role as Role]}` }, after: { status: 'Suspended · Sessions revoked', sessionsRevoked: revoked }, reason: body.reason }, db);
    return { revoked };
  });
  res.json({ ok: true, sessionsRevoked: out.revoked });
});

usersRouter.post('/:id/reactivate', async (req, res) => {
  const body = parse(z.object({ reason: z.string().trim().min(3).max(500), mfaCode: z.string().optional() }), req.body);
  await requireReauth(req, body.mfaCode);
  await transaction(async (db) => {
    const u = await loadStaffTarget(req, param(req, 'id'), db);
    if (u.status !== 'suspended' || !u.password_hash) throw conflict('Only suspended accounts that finished setup can be reactivated.');
    await query(`UPDATE users SET status = 'active', updated_at = now() WHERE id = $1`, [u.id], db);
    await recordAudit(req, { action: 'Account reactivated', resourceType: 'user', resourceId: u.id, resourceLabel: `${u.first_name} ${u.last_name}`, before: { status: 'Suspended' }, after: { status: 'Active' }, reason: body.reason }, db);
  });
  res.json({ ok: true });
});

usersRouter.post('/:id/revoke-sessions', async (req, res) => {
  const out = await transaction(async (db) => {
    const u = await one(`SELECT * FROM users WHERE id = $1`, [param(req, 'id')], db);
    if (!u) throw notFound();
    if (u.id === req.auth!.user.id) throw forbidden('Sign out from your own menu instead.');
    const revoked = await revokeAllSessions(u.id, db);
    await recordAudit(req, { action: 'Sessions revoked', resourceType: 'user', resourceId: u.id, resourceLabel: `${u.first_name} ${u.last_name}`, after: { sessionsRevoked: revoked } }, db);
    return revoked;
  });
  res.json({ sessionsRevoked: out });
});
