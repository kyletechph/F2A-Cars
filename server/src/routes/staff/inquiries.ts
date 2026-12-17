import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../../db/pool.js';
import { conflict, notFound, param, parse } from '../../lib/http.js';
import { requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../services/audit.js';

/** Customer inquiries from "Inquire now". Contact details are shown only to staff who follow up on leads. */
export const inquiriesRouter = Router();
inquiriesRouter.use(requirePermission('inquiries.view'));

const TOPICS: Record<string, string> = { availability: 'Is it still available?', test_drive: 'Test drive', financing: 'Financing', trade_in: 'Trade-in', other: 'Other' };

inquiriesRouter.get('/', async (req, res) => {
  const f = parse(z.object({ tab: z.enum(['open', 'handled']).default('open'), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }), req.query);
  const where = f.tab === 'open' ? 'i.handled_at IS NULL' : 'i.handled_at IS NOT NULL';
  const total = (await one(`SELECT count(*)::int AS n FROM inquiries i WHERE ${where}`))!.n;
  const counts = await one(`SELECT count(*) FILTER (WHERE handled_at IS NULL)::int AS open, count(*) FILTER (WHERE handled_at IS NOT NULL)::int AS handled FROM inquiries`);
  const { rows } = await query(
    `SELECT i.*, v.stock_id, v.year || ' ' || v.make || ' ' || v.model AS vehicle, h.first_name || ' ' || h.last_name AS handled_by_name
       FROM inquiries i JOIN vehicles v ON v.id = i.vehicle_id LEFT JOIN users h ON h.id = i.handled_by
      WHERE ${where} ORDER BY i.created_at ${f.tab === 'open' ? 'ASC' : 'DESC'} LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
  );
  res.json({
    items: rows.map((i) => ({
      id: i.id,
      reference: i.reference,
      name: i.name,
      email: i.email,
      phone: i.phone,
      topic: TOPICS[i.topic] ?? i.topic,
      message: i.message,
      contactPreference: i.contact_preference,
      vehicle: i.vehicle,
      stockId: i.stock_id,
      createdAt: i.created_at,
      handledAt: i.handled_at,
      handledBy: i.handled_by_name,
    })),
    total,
    counts,
    page: f.page,
    pageSize: f.pageSize,
  });
});

inquiriesRouter.post('/:id/handled', async (req, res) => {
  await transaction(async (db) => {
    const i = await one('SELECT * FROM inquiries WHERE id = $1 FOR UPDATE', [param(req, 'id')], db);
    if (!i) throw notFound();
    if (i.handled_at) throw conflict('A teammate already marked this inquiry as handled.');
    await query('UPDATE inquiries SET handled_at = now(), handled_by = $1 WHERE id = $2', [req.auth!.user.id, i.id], db);
    await recordAudit(req, { action: 'Inquiry marked handled', resourceType: 'inquiry', resourceId: i.reference, resourceLabel: i.name, before: { handled: false }, after: { handled: true } }, db);
  });
  res.json({ ok: true });
});
