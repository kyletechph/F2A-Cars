import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { one, query } from '../db/pool.js';
import { notFound, param, parse } from '../lib/http.js';
import { decodeVin } from '../services/vin.js';
import { getSettings } from '../services/settings.js';
import { publicVehicle } from '../services/vehicles.js';

export const catalogRouter = Router();

// Only published, available vehicles are ever visible to customers.
const VISIBLE = `status = 'live'`;

const SORTS: Record<string, string> = {
  newest: 'published_at DESC NULLS LAST',
  price_asc: 'price_cents ASC',
  price_desc: 'price_cents DESC',
  mileage_asc: 'mileage ASC',
  year_desc: 'year DESC, mileage ASC',
};

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  make: z.union([z.string(), z.array(z.string())]).optional(),
  bodyType: z.union([z.string(), z.array(z.string())]).optional(),
  fuel: z.union([z.string(), z.array(z.string())]).optional(),
  drivetrain: z.union([z.string(), z.array(z.string())]).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  maxMileage: z.coerce.number().int().min(0).optional(),
  minYear: z.coerce.number().int().optional(),
  sort: z.enum(Object.keys(SORTS) as [string, ...string[]]).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
});

const asArray = (v?: string | string[]) => (v === undefined ? undefined : (Array.isArray(v) ? v : v.split(',')).filter(Boolean));

catalogRouter.get('/vehicles', async (req, res) => {
  const f = parse(listQuery, req.query);
  const where = [VISIBLE];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (f.q) add(`(make || ' ' || model || ' ' || coalesce(trim,'') || ' ' || year) ILIKE ?`, `%${f.q.replace(/[%_]/g, '')}%`);
  const makes = asArray(f.make);
  if (makes?.length) add('make = ANY(?)', makes);
  const bodies = asArray(f.bodyType);
  if (bodies?.length) add('body_type = ANY(?)', bodies);
  const fuels = asArray(f.fuel);
  if (fuels?.length) add('fuel = ANY(?)', fuels);
  const drives = asArray(f.drivetrain);
  if (drives?.length) add('drivetrain = ANY(?)', drives);
  if (f.minPrice !== undefined) add('price_cents >= ?', f.minPrice * 100);
  if (f.maxPrice !== undefined) add('price_cents <= ?', f.maxPrice * 100);
  if (f.maxMileage !== undefined) add('mileage <= ?', f.maxMileage);
  if (f.minYear !== undefined) add('year >= ?', f.minYear);

  const whereSql = where.join(' AND ');
  const total = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM vehicles WHERE ${whereSql}`, params))!.n;
  const { rows } = await query(
    `SELECT * FROM vehicles WHERE ${whereSql} ORDER BY ${SORTS[f.sort]} LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`,
    params,
  );
  res.json({ items: rows.map(publicVehicle), total, page: f.page, pageSize: f.pageSize });
});

catalogRouter.get('/vehicles/facets', async (_req, res) => {
  const { rows } = await query(
    `SELECT 'make' AS facet, make AS value, count(*)::int AS n FROM vehicles WHERE ${VISIBLE} GROUP BY make
     UNION ALL SELECT 'bodyType', body_type, count(*)::int FROM vehicles WHERE ${VISIBLE} AND body_type IS NOT NULL GROUP BY body_type
     UNION ALL SELECT 'fuel', fuel, count(*)::int FROM vehicles WHERE ${VISIBLE} AND fuel IS NOT NULL GROUP BY fuel
     UNION ALL SELECT 'drivetrain', drivetrain, count(*)::int FROM vehicles WHERE ${VISIBLE} AND drivetrain IS NOT NULL GROUP BY drivetrain
     ORDER BY 1, 2`,
  );
  const range = await one(`SELECT min(price_cents) AS min_price, max(price_cents) AS max_price, max(mileage) AS max_mileage, min(year) AS min_year, max(year) AS max_year FROM vehicles WHERE ${VISIBLE}`);
  const facets: Record<string, { value: string; count: number }[]> = {};
  for (const r of rows) (facets[r.facet] ??= []).push({ value: r.value, count: r.n });
  res.json({ facets, range });
});

catalogRouter.get('/vehicles/compare', async (req, res) => {
  const ids = parse(z.string().max(200), req.query.ids ?? '').split(',').filter(Boolean).slice(0, 3);
  if (!ids.length) return res.json({ items: [] });
  const { rows } = await query(`SELECT * FROM vehicles WHERE ${VISIBLE} AND stock_id = ANY($1)`, [ids]);
  const order = new Map(ids.map((id, i) => [id, i]));
  rows.sort((a, b) => (order.get(a.stock_id) ?? 0) - (order.get(b.stock_id) ?? 0));
  res.json({ items: rows.map(publicVehicle) });
});

catalogRouter.get('/vehicles/:stockId', async (req, res) => {
  const v = await one(`SELECT * FROM vehicles WHERE ${VISIBLE} AND stock_id = $1`, [param(req, 'stockId')]);
  if (!v) throw notFound('This car is no longer available.');
  res.json({ vehicle: publicVehicle(v) });
});

const inquiryLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { code: 'rate_limited', message: 'You’ve sent several inquiries already. We’ll be in touch soon.' } } });

catalogRouter.post('/inquiries', inquiryLimiter, async (req, res) => {
  const body = parse(
    z.object({
      stockId: z.string(),
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email(),
      phone: z.string().trim().max(40).optional(),
      topic: z.enum(['availability', 'test_drive', 'financing', 'trade_in', 'other']),
      message: z.string().trim().max(2000).optional(),
      contactPreference: z.enum(['email', 'phone', 'text']).optional(),
    }),
    req.body,
  );
  const v = await one(`SELECT id, year, make, model FROM vehicles WHERE ${VISIBLE} AND stock_id = $1`, [body.stockId]);
  if (!v) throw notFound('This car is no longer available.');
  const row = await one(
    `INSERT INTO inquiries (vehicle_id, user_id, name, email, phone, topic, message, contact_preference) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING reference, created_at`,
    [v.id, req.auth?.session.stage === 'full' && req.auth.user.role === 'customer' ? req.auth.user.id : null, body.name, body.email, body.phone ?? null, body.topic, body.message ?? null, body.contactPreference ?? 'email'],
  );
  res.status(201).json({ reference: row.reference, vehicle: `${v.year} ${v.make} ${v.model}`, createdAt: row.created_at });
});

catalogRouter.get('/vin/:vin', async (req, res) => {
  res.json(await decodeVin(param(req, 'vin')));
});

catalogRouter.get('/settings/public', async (_req, res) => {
  const s = await getSettings();
  res.json({ businessName: s.businessName, supportEmail: s.supportEmail, supportPhone: s.supportPhone, timeZone: s.timeZone, address: s.address, directions: s.directions, hours: s.hours, facebookUrl: s.facebookUrl, messengerUrl: s.messengerUrl });
});
