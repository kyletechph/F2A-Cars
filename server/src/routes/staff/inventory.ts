import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../../db/pool.js';
import { badRequest, conflict, notFound, param, parse, unprocessable } from '../../lib/http.js';
import { requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../services/audit.js';
import { saveFile, sniff, upload } from '../../services/storage.js';
import { normalizeVin } from '../../services/vin.js';
import { publicationChecklist, staffVehicle } from '../../services/vehicles.js';
import { toCsv } from './common.js';

export const inventoryRouter = Router();

const label = (v: any) => `${v.year} ${v.make} ${v.model}`;

/** A live listing must keep everything that made it publishable (price, description, 3+ photos…). */
function assertStillPublishable(v: any) {
  if (v.status !== 'live') return;
  const check = publicationChecklist(v);
  if (!check.ready) throw unprocessable('A published listing needs everything on the checklist. Unpublish it first to make this change.', check.items.filter((i) => !i.ok));
}
const auditFields = (v: any) => ({
  status: v.status,
  priceCents: v.price_cents,
  mileage: v.mileage,
  inspectionPassed: v.inspection_passed,
  photos: (v.photos ?? []).length,
  description: v.description ? `${String(v.description).slice(0, 60)}…` : null,
});

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  status: z.enum(['draft', 'inspection', 'live', 'reserved', 'sold', 'archived']).optional(),
  bodyType: z.string().optional(),
  sort: z.enum(['added', 'price_asc', 'price_desc', 'title']).default('added'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const SORTS = { added: 'created_at DESC', price_asc: 'price_cents ASC NULLS LAST', price_desc: 'price_cents DESC NULLS LAST', title: 'make, model, year DESC' };

function buildWhere(f: z.infer<typeof listQuery>, includeStatus = true) {
  const where: string[] = [`status <> 'archived' OR $1::text = 'archived'`];
  const params: unknown[] = [f.status ?? null];
  if (f.q) {
    params.push(`%${f.q.replace(/[%_]/g, '')}%`);
    where.push(`(make || ' ' || model || ' ' || coalesce(trim,'') || ' ' || vin || ' ' || stock_id) ILIKE $${params.length}`);
  }
  if (f.bodyType) {
    params.push(f.bodyType);
    where.push(`body_type = $${params.length}`);
  }
  if (includeStatus && f.status) {
    params.push(f.status);
    where.push(`status = $${params.length}`);
  }
  return { sql: where.map((w) => `(${w})`).join(' AND '), params };
}

inventoryRouter.get('/', requirePermission('inventory.view'), async (req, res) => {
  const f = parse(listQuery, req.query);
  const { sql, params } = buildWhere(f);
  const total = (await one(`SELECT count(*)::int AS n FROM vehicles WHERE ${sql}`, params))!.n;
  const { rows } = await query(`SELECT * FROM vehicles WHERE ${sql} ORDER BY ${SORTS[f.sort]} LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`, params);
  const counts = await query(`SELECT status, count(*)::int AS n FROM vehicles GROUP BY status`);
  const byStatus = Object.fromEntries(counts.rows.map((r) => [r.status, r.n]));
  res.json({
    items: rows.map(staffVehicle),
    total,
    page: f.page,
    pageSize: f.pageSize,
    counts: { all: counts.rows.filter((r) => r.status !== 'archived').reduce((a, r) => a + r.n, 0), ...byStatus },
  });
});

inventoryRouter.get('/export.csv', requirePermission('inventory.view'), async (req, res) => {
  const { rows } = await query(`SELECT * FROM vehicles WHERE status <> 'archived' ORDER BY created_at DESC`);
  await recordAudit(req, { action: 'Inventory exported', resourceType: 'report', resourceLabel: `${rows.length} vehicles` });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="f2a-inventory-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(
    toCsv(
      ['Stock ID', 'VIN', 'Year', 'Make', 'Model', 'Trim', 'Mileage', 'Status', 'Asking price', 'Added'],
      rows.map((v) => [v.stock_id, v.vin, v.year, v.make, v.model, v.trim, v.mileage, v.status, v.price_cents != null ? (v.price_cents / 100).toFixed(2) : '', v.created_at.toISOString()]),
    ),
  );
});

const vehicleInput = z.object({
  // A 17-character VIN or a chassis number (e.g. NZE141-1234567).
  vin: z.string().transform(normalizeVin).refine((v) => /^[A-Z0-9-]{5,20}$/.test(v), 'Enter the VIN or chassis number (letters, numbers and dashes).'),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  year: z.number().int().min(1980).max(new Date().getFullYear() + 1),
  trim: z.string().trim().max(80).nullable().optional(),
  mileage: z.number().int().min(0).max(999_999),
  exteriorColor: z.string().trim().max(60).nullable().optional(),
  bodyType: z.enum(['SUV', 'Sedan', 'Hatchback', 'MPV', 'Pickup', 'Crossover', 'Van', 'Coupe', 'Wagon', 'Convertible', 'Truck']).nullable().optional(),
  fuel: z.string().trim().max(40).nullable().optional(),
  engine: z.string().trim().max(60).nullable().optional(),
  transmission: z.string().trim().max(40).nullable().optional(),
  drivetrain: z.string().trim().max(40).nullable().optional(),
  priceCents: z.number().int().min(0).nullable().optional(),
  acquisitionCostCents: z.number().int().min(0).nullable().optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  features: z.array(z.string().trim().max(80)).max(30).optional(),
});

const COLUMNS: Record<string, string> = {
  vin: 'vin', make: 'make', model: 'model', year: 'year', trim: 'trim', mileage: 'mileage', exteriorColor: 'exterior_color', bodyType: 'body_type',
  fuel: 'fuel', engine: 'engine', transmission: 'transmission', drivetrain: 'drivetrain', priceCents: 'price_cents', acquisitionCostCents: 'acquisition_cost_cents', description: 'description', features: 'features',
};

inventoryRouter.post('/', requirePermission('inventory.edit'), async (req, res) => {
  const body = parse(vehicleInput, req.body);
  const vehicle = await transaction(async (db) => {
    const dup = await one('SELECT stock_id FROM vehicles WHERE vin = $1', [body.vin], db);
    if (dup) throw conflict(`This VIN is already in inventory as ${dup.stock_id}.`);
    const keys = Object.keys(body).filter((k) => (body as any)[k] !== undefined);
    const cols = keys.map((k) => COLUMNS[k]);
    const vals = keys.map((k) => (k === 'features' ? JSON.stringify((body as any)[k]) : (body as any)[k]));
    const v = await one(
      `INSERT INTO vehicles (${cols.join(', ')}, created_by, status) VALUES (${vals.map((_, i) => `$${i + 1}`).join(', ')}, $${vals.length + 1}, 'draft') RETURNING *`,
      [...vals, req.auth!.user.id],
      db,
    );
    await recordAudit(req, { action: 'Vehicle draft created', resourceType: 'vehicle', resourceId: v.stock_id, resourceLabel: label(v), after: auditFields(v) }, db);
    return v;
  });
  res.status(201).json({ vehicle: staffVehicle(vehicle), checklist: publicationChecklist(vehicle) });
});

inventoryRouter.get('/:stockId', requirePermission('inventory.view'), async (req, res) => {
  const v = await one('SELECT * FROM vehicles WHERE stock_id = $1', [param(req, 'stockId')]);
  if (!v) throw notFound();
  res.json({ vehicle: staffVehicle(v), checklist: publicationChecklist(v) });
});

/** Optimistic concurrency: the client sends the version it loaded; a stale write gets 409 with the latest copy. */
inventoryRouter.patch('/:stockId', requirePermission('inventory.edit'), async (req, res) => {
  const body = parse(vehicleInput.partial().extend({ version: z.number().int() }), req.body);
  const updated = await transaction(async (db) => {
    const v = await one('SELECT * FROM vehicles WHERE stock_id = $1 FOR UPDATE', [param(req, 'stockId')], db);
    if (!v) throw notFound();
    if (v.version !== body.version) throw conflict('A teammate updated this vehicle after you opened it.', { latest: staffVehicle(v) });
    if (['sold', 'archived'].includes(v.status)) throw conflict('Sold and archived vehicles are read-only.');
    const { version: _v, ...changes } = body;
    const keys = Object.keys(changes).filter((k) => (changes as any)[k] !== undefined);
    if (!keys.length) return v;
    if (changes.vin && changes.vin !== v.vin) {
      const dup = await one('SELECT stock_id FROM vehicles WHERE vin = $1 AND id <> $2', [changes.vin, v.id], db);
      if (dup) throw conflict(`This VIN is already in inventory as ${dup.stock_id}.`);
    }
    if (v.status === 'reserved') throw conflict('This car is reserved for a buyer. Its details are locked until the sale completes or is cancelled.');
    const sets = keys.map((k, i) => `${COLUMNS[k]} = $${i + 1}`);
    const vals = keys.map((k) => (k === 'features' ? JSON.stringify((changes as any)[k]) : (changes as any)[k]));
    const after = await one(`UPDATE vehicles SET ${sets.join(', ')}, version = version + 1, updated_at = now() WHERE id = $${vals.length + 1} RETURNING *`, [...vals, v.id], db);
    assertStillPublishable(after);
    await recordAudit(req, { action: 'Vehicle updated', resourceType: 'vehicle', resourceId: v.stock_id, resourceLabel: label(v), before: auditFields(v), after: { ...auditFields(after), fields: keys } }, db);
    return after;
  });
  res.json({ vehicle: staffVehicle(updated), checklist: publicationChecklist(updated) });
});

inventoryRouter.post('/:stockId/photos', requirePermission('inventory.edit'), upload.array('photos', 6), async (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!files.length) throw badRequest('Choose at least one photo.');
  const keys: string[] = [];
  for (const f of files) {
    const kind = sniff(f.buffer, ['image/jpeg', 'image/png']);
    keys.push(`/media/${await saveFile('vehicles', f.buffer, kind.ext)}`);
  }
  const updated = await transaction(async (db) => {
    const v = await one('SELECT * FROM vehicles WHERE stock_id = $1 FOR UPDATE', [param(req, 'stockId')], db);
    if (!v) throw notFound();
    if (['sold', 'archived', 'reserved'].includes(v.status)) throw conflict('Photos can’t be changed on reserved, sold or archived vehicles.');
    const photos = [...(v.photos ?? []), ...keys].slice(0, 24);
    const after = await one(`UPDATE vehicles SET photos = $1, version = version + 1, updated_at = now() WHERE id = $2 RETURNING *`, [JSON.stringify(photos), v.id], db);
    await recordAudit(req, { action: 'Vehicle photos uploaded', resourceType: 'vehicle', resourceId: v.stock_id, resourceLabel: label(v), before: { photos: v.photos.length }, after: { photos: photos.length } }, db);
    return after;
  });
  res.json({ vehicle: staffVehicle(updated), checklist: publicationChecklist(updated) });
});

inventoryRouter.put('/:stockId/photos/order', requirePermission('inventory.edit'), async (req, res) => {
  const body = parse(z.object({ photos: z.array(z.string()).max(24), version: z.number().int() }), req.body);
  const updated = await transaction(async (db) => {
    const v = await one('SELECT * FROM vehicles WHERE stock_id = $1 FOR UPDATE', [param(req, 'stockId')], db);
    if (!v) throw notFound();
    if (v.version !== body.version) throw conflict('A teammate updated this vehicle after you opened it.', { latest: staffVehicle(v) });
    if (['sold', 'archived', 'reserved'].includes(v.status)) throw conflict('Photos can’t be changed on reserved, sold or archived vehicles.');
    const current = new Set<string>(v.photos);
    if (!body.photos.every((p) => current.has(p))) throw badRequest('Photos can only be reordered or removed here.');
    const after = await one(`UPDATE vehicles SET photos = $1, version = version + 1, updated_at = now() WHERE id = $2 RETURNING *`, [JSON.stringify(body.photos), v.id], db);
    assertStillPublishable(after);
    await recordAudit(req, { action: 'Vehicle gallery reordered', resourceType: 'vehicle', resourceId: v.stock_id, resourceLabel: label(v), before: { photos: v.photos.length, cover: v.photos[0] ?? null }, after: { photos: body.photos.length, cover: body.photos[0] ?? null } }, db);
    return after;
  });
  res.json({ vehicle: staffVehicle(updated), checklist: publicationChecklist(updated) });
});

/** Lifecycle transitions. Reserved/sold are driven by purchase approvals, not set by hand. */
const TRANSITIONS: Record<string, { from: string[]; to: string; label: string; permission: 'inventory.edit' | 'inventory.publish' }> = {
  'send-to-inspection': { from: ['draft'], to: 'inspection', label: 'Sent to inspection', permission: 'inventory.edit' },
  'pass-inspection': { from: ['inspection'], to: 'draft', label: 'Inspection passed', permission: 'inventory.edit' },
  publish: { from: ['draft'], to: 'live', label: 'Listing published', permission: 'inventory.publish' },
  unpublish: { from: ['live'], to: 'draft', label: 'Listing unpublished', permission: 'inventory.publish' },
  archive: { from: ['draft', 'inspection', 'live'], to: 'archived', label: 'Listing archived', permission: 'inventory.publish' },
};

inventoryRouter.post('/:stockId/:action', async (req, res, next) => {
  const t = TRANSITIONS[param(req, 'action')];
  if (!t) return next();
  await requirePermission(t.permission)(req, res, () => undefined);
  const body = parse(z.object({ version: z.number().int(), reason: z.string().trim().max(500).optional() }), req.body ?? {});
  const updated = await transaction(async (db) => {
    const v = await one('SELECT * FROM vehicles WHERE stock_id = $1 FOR UPDATE', [param(req, 'stockId')], db);
    if (!v) throw notFound();
    if (v.version !== body.version) throw conflict('A teammate updated this vehicle after you opened it.', { latest: staffVehicle(v) });
    if (!t.from.includes(v.status)) {
      if (v.status === 'reserved' || v.status === 'sold') throw conflict('Reserved or sold vehicles require their dedicated lifecycle action instead.');
      throw conflict(`A ${v.status} vehicle can’t be ${t.label.toLowerCase()}.`);
    }
    if (param(req, 'action') === 'publish') {
      const check = publicationChecklist(v);
      if (!check.ready) throw unprocessable('This listing isn’t ready to publish yet.', check.items.filter((i) => !i.ok));
    }
    const inspection = param(req, 'action') === 'pass-inspection' ? true : v.inspection_passed;
    const after = await one(
      `UPDATE vehicles SET status = $1::vehicle_status, inspection_passed = $2, published_at = CASE WHEN $1::text = 'live' THEN now() ELSE published_at END, version = version + 1, updated_at = now() WHERE id = $3 RETURNING *`,
      [t.to, inspection, v.id],
      db,
    );
    if (t.to === 'archived') await query('DELETE FROM saved_vehicles WHERE vehicle_id = $1', [v.id], db);
    await recordAudit(req, { action: t.label, resourceType: 'vehicle', resourceId: v.stock_id, resourceLabel: label(v), before: auditFields(v), after: auditFields(after), reason: body.reason }, db);
    return after;
  });
  res.json({ vehicle: staffVehicle(updated), checklist: publicationChecklist(updated) });
});
