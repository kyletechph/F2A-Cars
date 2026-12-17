import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../../db/pool.js';
import { can } from '../../auth/permissions.js';
import { conflict, notFound, param, parse } from '../../lib/http.js';
import { requirePermission } from '../../middleware/auth.js';
import { expireOffers } from '../../services/applications.js';
import { recordAudit } from '../../services/audit.js';
import { getSettings, settingsSchema } from '../../services/settings.js';
import { requireReauth, toCsv } from './common.js';

export const adminRouter = Router();

// ---------------------------------------------------------------------------
// Overview: every staff role lands here; each card only appears with the permission behind it.
// ---------------------------------------------------------------------------
adminRouter.get('/overview', async (req, res) => {
  await expireOffers();
  const role = req.auth!.user.role;
  const inv = await one(`SELECT count(*) FILTER (WHERE status NOT IN ('archived','sold'))::int AS total, count(*) FILTER (WHERE status = 'live')::int AS live FROM vehicles`);
  const sales = await one(
    `SELECT count(*) FILTER (WHERE a.status IN ('approved','delivery_scheduled','completed') AND a.updated_at >= date_trunc('month', now()))::int AS this_month,
            count(*) FILTER (WHERE a.status IN ('approved','delivery_scheduled','completed') AND a.updated_at >= date_trunc('month', now()) - interval '1 month' AND a.updated_at < date_trunc('month', now()))::int AS last_month,
            coalesce(sum((a.details->>'priceCents')::bigint) FILTER (WHERE a.status IN ('approved','delivery_scheduled','completed') AND a.updated_at >= date_trunc('month', now())), 0)::bigint AS gross_cents
       FROM applications a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.kind = 'purchase'`,
  );
  const trade = await one(`SELECT count(*) FILTER (WHERE status IN ('in_review','pending_second_review'))::int AS to_review, count(*) FILTER (WHERE status IN ('in_review','pending_second_review') AND submitted_at < now() - interval '1 day')::int AS aging FROM applications WHERE kind = 'trade_in'`);

  const months = await query(
    `SELECT to_char(m, 'Mon') AS label,
            (SELECT count(*)::int FROM applications a WHERE a.kind = 'purchase' AND a.status IN ('approved','delivery_scheduled','completed') AND date_trunc('month', a.updated_at) = m) AS sales,
            (SELECT count(*)::int FROM applications a WHERE a.kind = 'trade_in' AND a.status IN ('accepted','completed') AND date_trunc('month', a.updated_at) = m) AS trade_ins
       FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') AS m ORDER BY m`,
  );

  const queue: any[] = [];
  if (can(role, 'tradeins.view')) {
    const { rows } = await query(
      `SELECT a.reference, a.status, a.submitted_at, u.first_name || ' ' || u.last_name AS customer, a.details->'vehicle' AS vehicle
         FROM applications a JOIN users u ON u.id = a.customer_id WHERE a.kind = 'trade_in' AND a.status IN ('in_review','pending_second_review') ORDER BY a.submitted_at LIMIT 5`,
    );
    queue.push(...rows.map((r) => ({ kind: 'trade_in', reference: r.reference, customer: r.customer, subject: [r.vehicle?.year, r.vehicle?.make, r.vehicle?.model].filter(Boolean).join(' '), at: r.submitted_at, href: `/staff/trade-ins/${r.reference}` })));
  }
  if (can(role, 'applications.view')) {
    const { rows } = await query(
      `SELECT a.reference, a.submitted_at, u.first_name || ' ' || u.last_name AS customer, v.year || ' ' || v.make || ' ' || v.model AS vehicle
         FROM applications a JOIN users u ON u.id = a.customer_id JOIN vehicles v ON v.id = a.vehicle_id WHERE a.kind = 'purchase' AND a.status = 'in_review' ORDER BY a.submitted_at LIMIT 5`,
    );
    queue.push(...rows.map((r) => ({ kind: 'purchase', reference: r.reference, customer: r.customer, subject: r.vehicle, at: r.submitted_at, href: `/staff/applications/${r.reference}` })));
  }
  if (can(role, 'inventory.edit') && !can(role, 'applications.view')) {
    const { rows } = await query(`SELECT stock_id, year || ' ' || make || ' ' || model AS title, status, updated_at FROM vehicles WHERE status IN ('draft','inspection') ORDER BY updated_at LIMIT 5`);
    queue.push(...rows.map((r) => ({ kind: 'vehicle', reference: r.stock_id, customer: r.status === 'inspection' ? 'In inspection' : 'Draft', subject: r.title, at: r.updated_at, href: `/staff/inventory/${r.stock_id}` })));
  }
  if (can(role, 'inquiries.view')) {
    const { rows } = await query(
      `SELECT i.reference, i.name, i.created_at, v.year || ' ' || v.make || ' ' || v.model AS vehicle FROM inquiries i JOIN vehicles v ON v.id = i.vehicle_id WHERE i.handled_at IS NULL ORDER BY i.created_at LIMIT 5`,
    );
    queue.push(...rows.map((r) => ({ kind: 'inquiry', reference: r.reference, customer: r.name, subject: `Inquiry · ${r.vehicle}`, at: r.created_at, href: '/staff/inquiries' })));
  }
  queue.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const activity = can(role, 'audit.read')
    ? (await query(`SELECT action, resource_id, actor_label, occurred_at FROM audit_logs WHERE result = 'success' AND resource_type IS DISTINCT FROM 'session' ORDER BY occurred_at DESC LIMIT 5`)).rows
    : (await query(`SELECT action, resource_id, actor_label, occurred_at FROM audit_logs WHERE result = 'success' AND resource_type IS DISTINCT FROM 'session' AND actor_id = $1 ORDER BY occurred_at DESC LIMIT 5`, [req.auth!.user.id])).rows;

  res.json({
    stats: {
      vehicles: inv,
      sales: can(role, 'applications.view') || can(role, 'reports.view') ? sales : null,
      tradeIns: can(role, 'tradeins.view') ? trade : null,
    },
    performance: months.rows,
    queue: queue.slice(0, 6),
    activity: activity.map((a) => ({ action: a.action, resource: a.resource_id, actor: a.actor_label, at: a.occurred_at })),
  });
});

// ---------------------------------------------------------------------------
// Audit history (administrators). Read-only by construction: there is no write route.
// ---------------------------------------------------------------------------
const auditQuery = z.object({
  q: z.string().trim().max(80).optional(),
  days: z.coerce.number().int().min(1).max(365).default(7),
  result: z.enum(['success', 'denied', 'failure']).optional(),
  resourceType: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

function auditWhere(f: z.infer<typeof auditQuery>) {
  const where = [`occurred_at >= now() - ($1 || ' days')::interval`];
  const params: unknown[] = [String(f.days)];
  if (f.q) {
    params.push(`%${f.q.replace(/[%_]/g, '')}%`);
    where.push(`(coalesce(actor_label,'') || ' ' || action || ' ' || coalesce(resource_id,'') || ' ' || coalesce(resource_label,'') || ' ' || event_id) ILIKE $${params.length}`);
  }
  if (f.result) {
    params.push(f.result);
    where.push(`result = $${params.length}`);
  }
  if (f.resourceType) {
    params.push(f.resourceType);
    where.push(`resource_type = $${params.length}`);
  }
  return { sql: where.join(' AND '), params };
}

const auditRow = (r: any) => ({
  eventId: r.event_id,
  occurredAt: r.occurred_at,
  actor: r.actor_label,
  actorRole: r.actor_role,
  action: r.action,
  resourceType: r.resource_type,
  resource: r.resource_id,
  resourceLabel: r.resource_label,
  result: r.result,
  before: r.before_state,
  after: r.after_state,
  reason: r.reason,
  ip: r.ip,
});

adminRouter.get('/audit', requirePermission('audit.read'), async (req, res) => {
  const f = parse(auditQuery, req.query);
  const { sql, params } = auditWhere(f);
  const total = (await one(`SELECT count(*)::int AS n FROM audit_logs WHERE ${sql}`, params))!.n;
  const { rows } = await query(`SELECT * FROM audit_logs WHERE ${sql} ORDER BY occurred_at DESC, id DESC LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`, params);
  res.json({ items: rows.map(auditRow), total, page: f.page, pageSize: f.pageSize });
});

adminRouter.get('/audit/export.csv', requirePermission('audit.read'), async (req, res) => {
  const f = parse(auditQuery, req.query);
  const { sql, params } = auditWhere(f);
  const { rows } = await query(`SELECT * FROM audit_logs WHERE ${sql} ORDER BY occurred_at DESC, id DESC LIMIT 10000`, params);
  await recordAudit(req, { action: 'Audit log exported', resourceType: 'report', resourceLabel: `${rows.length} events · last ${f.days} days` });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="f2a-audit-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(toCsv(['Event ID', 'Timestamp', 'Actor', 'Role', 'Action', 'Resource type', 'Resource', 'Result', 'Reason'], rows.map((r) => [r.event_id, r.occurred_at.toISOString(), r.actor_label, r.actor_role, r.action, r.resource_type, r.resource_id, r.result, r.reason])));
});

adminRouter.get('/audit/:eventId', requirePermission('audit.read'), async (req, res) => {
  const r = await one('SELECT * FROM audit_logs WHERE event_id = $1', [param(req, 'eventId')]);
  if (!r) throw notFound();
  res.json({ event: auditRow(r) });
});

// ---------------------------------------------------------------------------
// Workspace settings
// ---------------------------------------------------------------------------
adminRouter.get('/settings', requirePermission('settings.manage'), async (_req, res) => {
  res.json({ settings: await getSettings() });
});

adminRouter.put('/settings', requirePermission('settings.manage'), async (req, res) => {
  const body = parse(z.object({ settings: settingsSchema, version: z.number().int(), mfaCode: z.string().optional() }), req.body);
  const current = await getSettings();
  const securityChanged = JSON.stringify(current.security) !== JSON.stringify(body.settings.security) || JSON.stringify(current.appraisal) !== JSON.stringify(body.settings.appraisal);
  if (securityChanged) await requireReauth(req, body.mfaCode);

  const saved = await transaction(async (db) => {
    const row = await one('SELECT version FROM workspace_settings WHERE id FOR UPDATE', [], db);
    if ((row?.version ?? 0) !== body.version) throw conflict('Another administrator saved settings after you opened them. Reload to see the latest.');
    const { version: _v, ...before } = current;
    await query(
      `INSERT INTO workspace_settings (id, settings, version, updated_by, updated_at) VALUES (true, $1, 1, $2, now())
       ON CONFLICT (id) DO UPDATE SET settings = EXCLUDED.settings, version = workspace_settings.version + 1, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [JSON.stringify(body.settings), req.auth!.user.id],
      db,
    );
    const changed = Object.keys(body.settings).filter((k) => JSON.stringify((before as any)[k]) !== JSON.stringify((body.settings as any)[k]));
    const pick = (o: any) => Object.fromEntries(changed.map((k) => [k, o[k]]));
    await recordAudit(req, { action: securityChanged ? 'Security policy updated' : 'Workspace settings updated', resourceType: 'settings', resourceLabel: changed.join(', ') || 'No changes', before: pick(before), after: pick(body.settings) }, db);
    return getSettings(db);
  });
  res.json({ settings: saved });
});

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
adminRouter.get('/reports', requirePermission('reports.view'), async (req, res) => {
  const { months } = parse(z.object({ months: z.coerce.number().int().min(1).max(24).default(6) }), req.query);
  const { rows } = await query(
    `SELECT to_char(m, 'YYYY-MM') AS month, to_char(m, 'Mon YYYY') AS label,
            (SELECT count(*)::int FROM applications a WHERE a.kind='purchase' AND a.status IN ('approved','delivery_scheduled','completed') AND date_trunc('month', a.updated_at) = m) AS sales,
            (SELECT coalesce(sum((a.details->>'priceCents')::bigint),0)::bigint FROM applications a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.kind='purchase' AND a.status IN ('approved','delivery_scheduled','completed') AND date_trunc('month', a.updated_at) = m) AS gross_cents,
            (SELECT count(*)::int FROM applications a WHERE a.kind='trade_in' AND a.status IN ('accepted','completed') AND date_trunc('month', a.updated_at) = m) AS trade_ins_acquired,
            (SELECT count(*)::int FROM applications a WHERE a.kind='trade_in' AND a.submitted_at IS NOT NULL AND date_trunc('month', a.submitted_at) = m) AS trade_ins_submitted,
            (SELECT count(*)::int FROM vehicles v WHERE v.published_at IS NOT NULL AND date_trunc('month', v.published_at) = m) AS listings_published
       FROM generate_series(date_trunc('month', now()) - make_interval(months => $1 - 1), date_trunc('month', now()), interval '1 month') AS m ORDER BY m`,
    [months],
  );
  const funnel = await one(
    `SELECT count(*) FILTER (WHERE kind='purchase' AND status <> 'draft')::int AS submitted,
            count(*) FILTER (WHERE kind='purchase' AND status IN ('approved','delivery_scheduled','completed'))::int AS approved,
            count(*) FILTER (WHERE kind='purchase' AND status = 'completed')::int AS delivered,
            count(*) FILTER (WHERE kind='trade_in' AND status NOT IN ('draft'))::int AS appraisals,
            count(*) FILTER (WHERE kind='trade_in' AND offer_cents IS NOT NULL)::int AS offers,
            count(*) FILTER (WHERE kind='trade_in' AND status IN ('accepted','completed'))::int AS accepted
       FROM applications`,
  );
  res.json({ months: rows, funnel });
});

adminRouter.get('/reports/export.csv', requirePermission('reports.view'), async (req, res) => {
  const { rows } = await query(
    `SELECT to_char(m, 'YYYY-MM') AS month,
            (SELECT count(*)::int FROM applications a WHERE a.kind='purchase' AND a.status IN ('approved','delivery_scheduled','completed') AND date_trunc('month', a.updated_at) = m) AS sales,
            (SELECT coalesce(sum((a.details->>'priceCents')::bigint),0)::bigint FROM applications a JOIN vehicles v ON v.id = a.vehicle_id WHERE a.kind='purchase' AND a.status IN ('approved','delivery_scheduled','completed') AND date_trunc('month', a.updated_at) = m) AS gross_cents,
            (SELECT count(*)::int FROM applications a WHERE a.kind='trade_in' AND a.status IN ('accepted','completed') AND date_trunc('month', a.updated_at) = m) AS acquired
       FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') AS m ORDER BY m`,
  );
  await recordAudit(req, { action: 'Report exported', resourceType: 'report', resourceLabel: 'Sales & trade-ins · 12 months' });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="F2A-sales-${new Date().toISOString().slice(0, 7)}.csv"`);
  res.send(
    '# Sales = purchase applications approved, scheduled or completed in the month (by last update). Gross = sum of asking price. Acquired = trade-in offers accepted. Private customer documents are excluded.\n' +
      toCsv(['Month', 'Sales', 'Gross volume (PHP)', 'Trade-ins acquired'], rows.map((r) => [r.month, r.sales, (r.gross_cents / 100).toFixed(2), r.acquired])),
  );
});

// Session info for the workspace header.
adminRouter.get('/session', (req, res) => {
  res.json({ verifiedAt: req.auth!.session.verifiedAt, expiresAt: req.auth!.session.expiresAt });
});

