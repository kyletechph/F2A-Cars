import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../../db/pool.js';
import { conflict, notFound, param, parse, unprocessable } from '../../lib/http.js';
import { requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../services/audit.js';
import { addEvent, DOC_LABELS, loadApplication, notify, purchaseStage, REQUIRED_PURCHASE_DOCS, serializeApplication } from '../../services/applications.js';
import { resolveKey } from '../../services/storage.js';
import { actorName, toCsv } from './common.js';

export const applicationsRouter = Router();
applicationsRouter.use(requirePermission('applications.view'));

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  tab: z.enum(['active', 'attention', 'completed', 'cancelled']).default('active'),
  stage: z.enum(['documents_needed', 'in_review', 'approved', 'delivery_scheduled']).optional(),
  assignedTo: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

// Stage derivation in SQL mirrors purchaseStage(): any required document still requested or rejected → documents_needed.
const STAGE_SQL = `CASE WHEN a.status = 'in_review' AND EXISTS (
    SELECT 1 FROM documents d WHERE d.application_id = a.id AND d.doc_type = ANY('{${REQUIRED_PURCHASE_DOCS.join(',')}}') AND d.status IN ('requested','rejected')
  ) THEN 'documents_needed' ELSE a.status END`;

async function listApplications(f: z.infer<typeof listQuery>, limit = true) {
  const where = [`a.kind = 'purchase'`, `a.status <> 'draft'`];
  const params: unknown[] = [];
  const tabSql = {
    active: `a.status IN ('in_review','approved','delivery_scheduled')`,
    attention: `(${STAGE_SQL}) = 'documents_needed'`,
    completed: `a.status = 'completed'`,
    cancelled: `a.status = 'cancelled'`,
  }[f.tab];
  where.push(tabSql);
  if (f.stage) {
    params.push(f.stage);
    where.push(`(${STAGE_SQL}) = $${params.length}`);
  }
  if (f.q) {
    params.push(`%${f.q.replace(/[%_]/g, '')}%`);
    where.push(`(a.reference || ' ' || u.first_name || ' ' || u.last_name || ' ' || v.make || ' ' || v.model) ILIKE $${params.length}`);
  }
  if (f.assignedTo === 'unassigned') where.push('a.assigned_to IS NULL');
  else if (f.assignedTo) {
    params.push(f.assignedTo);
    where.push(`a.assigned_to = $${params.length}`);
  }
  const from = `FROM applications a JOIN users u ON u.id = a.customer_id JOIN vehicles v ON v.id = a.vehicle_id LEFT JOIN users s ON s.id = a.assigned_to WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT count(*)::int AS n ${from}`, params))!.n;
  const { rows } = await query(
    `SELECT a.reference, a.status, a.payment_method, a.submitted_at, a.updated_at, (${STAGE_SQL}) AS stage,
            u.first_name || ' ' || u.last_name AS customer, v.year || ' ' || v.make || ' ' || v.model AS vehicle, v.price_cents,
            s.id AS assignee_id, s.first_name || ' ' || s.last_name AS assignee
       ${from} ORDER BY a.submitted_at DESC NULLS LAST ${limit ? `LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}` : ''}`,
    params,
  );
  return { total, rows };
}

applicationsRouter.get('/', async (req, res) => {
  const f = parse(listQuery, req.query);
  const { total, rows } = await listApplications(f);
  const summary = await one(
    `SELECT count(*) FILTER (WHERE a.status IN ('in_review','approved','delivery_scheduled'))::int AS active,
            count(*) FILTER (WHERE (${STAGE_SQL}) = 'in_review')::int AS financing_review,
            count(*) FILTER (WHERE (${STAGE_SQL}) = 'documents_needed')::int AS documents_needed,
            count(*) FILTER (WHERE a.status IN ('approved','delivery_scheduled'))::int AS ready_for_delivery,
            count(*) FILTER (WHERE a.status = 'completed')::int AS completed,
            count(*) FILTER (WHERE a.status = 'cancelled')::int AS cancelled
       FROM applications a WHERE a.kind = 'purchase' AND a.status <> 'draft'`,
  );
  const reviewers = await query(`SELECT id, first_name || ' ' || last_name AS name FROM users WHERE role = 'administrator' AND status = 'active' ORDER BY first_name`);
  res.json({
    items: rows.map((r) => ({
      reference: r.reference,
      customer: r.customer,
      vehicle: r.vehicle,
      priceCents: r.price_cents,
      paymentMethod: r.payment_method,
      stage: r.stage,
      submittedAt: r.submitted_at,
      assignedTo: r.assignee_id ? { id: r.assignee_id, name: r.assignee } : null,
    })),
    total,
    page: f.page,
    pageSize: f.pageSize,
    summary,
    reviewers: reviewers.rows,
  });
});

applicationsRouter.get('/export.csv', async (req, res) => {
  const f = parse(listQuery, req.query);
  const { rows } = await listApplications(f, false);
  await recordAudit(req, { action: 'Applications exported', resourceType: 'report', resourceLabel: `${rows.length} applications · ${f.tab}` });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="f2a-applications-${new Date().toISOString().slice(0, 10)}.csv"`);
  // Customer contact details and documents are intentionally excluded from exports.
  res.send(toCsv(['Reference', 'Customer', 'Vehicle', 'Payment', 'Stage', 'Submitted', 'Assigned to'], rows.map((r) => [r.reference, r.customer, r.vehicle, r.payment_method, r.stage, r.submitted_at?.toISOString(), r.assignee ?? 'Unassigned'])));
});

applicationsRouter.get('/:ref', async (req, res) => {
  const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' });
  if (app.status === 'draft') throw notFound();
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

applicationsRouter.patch('/:ref/assign', requirePermission('applications.review'), async (req, res) => {
  const body = parse(z.object({ assigneeId: z.string().uuid().nullable() }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    let assignee: any = null;
    if (body.assigneeId) {
      assignee = await one(`SELECT id, first_name || ' ' || last_name AS name FROM users WHERE id = $1 AND role = 'administrator' AND status = 'active'`, [body.assigneeId], db);
      if (!assignee) throw unprocessable('Applications can only be assigned to an active reviewer.');
    }
    const before = app.assigned_to ? await one(`SELECT first_name || ' ' || last_name AS name FROM users WHERE id = $1`, [app.assigned_to], db) : null;
    await query('UPDATE applications SET assigned_to = $1, version = version + 1, updated_at = now() WHERE id = $2', [body.assigneeId, app.id], db);
    await addEvent(db, app.id, assignee ? `Assigned to ${assignee.name}` : 'Unassigned', req.auth!.user.id, false);
    await recordAudit(req, { action: 'Application reassigned', resourceType: 'application', resourceId: app.reference, before: { assignedTo: before?.name ?? null }, after: { assignedTo: assignee?.name ?? null } }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

applicationsRouter.post('/:ref/notes', requirePermission('applications.review'), async (req, res) => {
  const body = parse(z.object({ note: z.string().trim().min(1).max(2000) }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    const notes = [...app.internal_notes, { body: body.note, author: actorName(req), authorId: req.auth!.user.id, at: new Date().toISOString() }];
    await query('UPDATE applications SET internal_notes = $1, updated_at = now() WHERE id = $2', [JSON.stringify(notes), app.id], db);
    await recordAudit(req, { action: 'Review note added', resourceType: 'application', resourceId: app.reference, after: { notes: notes.length } }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

/** Viewing a customer document is itself an audited event. */
applicationsRouter.get('/:ref/documents/:docId/file', requirePermission('documents.view'), async (req, res) => {
  const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' });
  const doc = await one('SELECT * FROM documents WHERE id = $1 AND application_id = $2', [param(req, 'docId'), app.id]);
  if (!doc?.storage_key) throw notFound('This document isn’t available to review yet.');
  await recordAudit(req, { action: 'Customer document viewed', resourceType: 'document', resourceId: app.reference, resourceLabel: DOC_LABELS[doc.doc_type] });
  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${doc.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolveKey(doc.storage_key));
});

applicationsRouter.post('/:ref/documents/:docId/review', requirePermission('applications.review'), async (req, res) => {
  const body = parse(z.object({ decision: z.enum(['verify', 'reject']), reason: z.string().trim().max(500).optional() }), req.body);
  if (body.decision === 'reject' && !body.reason) throw unprocessable('Tell the customer what to fix.');
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    if (app.status !== 'in_review') throw conflict('Documents are reviewed while the application is in review.');
    const doc = await one('SELECT * FROM documents WHERE id = $1 AND application_id = $2 FOR UPDATE', [param(req, 'docId'), app.id], db);
    if (!doc) throw notFound();
    if (doc.status !== 'pending_review') throw conflict('Only received documents can be reviewed.');
    const status = body.decision === 'verify' ? 'verified' : 'rejected';
    await query(
      `UPDATE documents SET status = $1, rejection_reason = $2, verified_by = CASE WHEN $1 = 'verified' THEN $3::uuid END, verified_at = CASE WHEN $1 = 'verified' THEN now() END WHERE id = $4`,
      [status, body.reason ?? null, req.auth!.user.id, doc.id],
      db,
    );
    await addEvent(db, app.id, `${DOC_LABELS[doc.doc_type]} ${status === 'verified' ? 'verified' : 'needs another upload'}`, req.auth!.user.id);
    if (status === 'rejected') await notify(db, app.customer_id, `${DOC_LABELS[doc.doc_type]} needs another look`, body.reason!, `/garage/applications/${app.reference}/documents`);
    await recordAudit(req, { action: status === 'verified' ? 'Document verified' : 'Document rejected', resourceType: 'application', resourceId: app.reference, resourceLabel: DOC_LABELS[doc.doc_type], before: { status: doc.status }, after: { status }, reason: body.reason }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

applicationsRouter.post('/:ref/request-update', requirePermission('applications.review'), async (req, res) => {
  const body = parse(z.object({ docType: z.enum(REQUIRED_PURCHASE_DOCS), message: z.string().trim().min(1).max(500) }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    if (app.status !== 'in_review') throw conflict('Updates can be requested while the application is in review.');
    const doc = await one('SELECT * FROM documents WHERE application_id = $1 AND doc_type = $2 FOR UPDATE', [app.id, body.docType], db);
    await query(`UPDATE documents SET status = 'requested', rejection_reason = $1, verified_by = NULL, verified_at = NULL WHERE id = $2`, [body.message, doc.id], db);
    await addEvent(db, app.id, `${DOC_LABELS[body.docType]} requested`, req.auth!.user.id);
    await notify(db, app.customer_id, `We need your ${DOC_LABELS[body.docType].toLowerCase()}`, body.message, `/garage/applications/${app.reference}/documents`);
    await recordAudit(req, { action: 'Customer update requested', resourceType: 'application', resourceId: app.reference, resourceLabel: DOC_LABELS[body.docType], before: { status: doc.status }, after: { status: 'requested' }, reason: body.message }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

/** Records the lender's decision as received. Staff relay it; they don't make it. */
applicationsRouter.post('/:ref/lender-decision', requirePermission('applications.review'), async (req, res) => {
  const body = parse(z.object({ decision: z.enum(['approved', 'declined']), lenderReference: z.string().trim().min(3).max(60) }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    if (app.payment_method !== 'finance') throw conflict('This is a cash purchase; no lender decision applies.');
    if (app.status !== 'in_review' || app.lender_decision !== 'pending') throw conflict('A lender decision was already recorded.');
    await query('UPDATE applications SET lender_decision = $1, details = details || $2, version = version + 1, updated_at = now() WHERE id = $3', [body.decision, JSON.stringify({ lenderReference: body.lenderReference }), app.id], db);
    await addEvent(db, app.id, body.decision === 'approved' ? 'Financing approved by lender' : 'Financing declined by lender', req.auth!.user.id);
    if (body.decision === 'declined') await notify(db, app.customer_id, 'An update on your financing', 'The lender couldn’t approve this request. Your team will reach out with options, including paying in full.', `/garage/applications/${app.reference}`);
    await recordAudit(req, { action: `Lender decision recorded · ${body.decision}`, resourceType: 'application', resourceId: app.reference, before: { lenderDecision: 'pending' }, after: { lenderDecision: body.decision, lenderReference: body.lenderReference } }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

/** "Mark ready for agreement". Prerequisites are checked here and can't be overridden from the UI. */
applicationsRouter.post('/:ref/approve', requirePermission('applications.review'), async (req, res) => {
  const body = parse(z.object({ version: z.number().int() }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    if (app.version !== body.version) throw conflict('This application changed after you opened it. Review the latest version.');
    if (app.status !== 'in_review') throw conflict('Only applications in review can be approved.');
    const docs = (await query('SELECT doc_type AS type, status FROM documents WHERE application_id = $1', [app.id], db)).rows;
    const missing = REQUIRED_PURCHASE_DOCS.filter((t) => docs.find((d) => d.type === t)?.status !== 'verified').map((t) => DOC_LABELS[t]);
    const blockers = [...missing.map((m) => `${m} not verified`)];
    if (app.payment_method === 'finance' && app.lender_decision !== 'approved') blockers.push('Lender approval pending');
    if (blockers.length) throw unprocessable('Approval prerequisites aren’t met yet.', blockers);
    void purchaseStage;

    const vehicle = await one(`SELECT id, status, stock_id FROM vehicles WHERE id = $1 FOR UPDATE`, [app.vehicle_id], db);
    if (vehicle.status !== 'live') throw conflict(`Vehicle ${vehicle.stock_id} is ${vehicle.status} and can’t be reserved for this buyer.`);
    await query(`UPDATE vehicles SET status = 'reserved', version = version + 1, updated_at = now() WHERE id = $1`, [vehicle.id], db);
    await query(`UPDATE documents SET status = 'requested' WHERE application_id = $1 AND doc_type = 'purchase_agreement'`, [app.id], db);
    await query(`UPDATE applications SET status = 'approved', version = version + 1, updated_at = now() WHERE id = $1`, [app.id], db);
    await addEvent(db, app.id, 'Approved · ready for agreement', req.auth!.user.id);
    await notify(db, app.customer_id, `Application ${app.reference} approved`, 'Sign your purchase agreement, then choose a delivery day.', `/garage/applications/${app.reference}/delivery`);
    await recordAudit(req, { action: 'Application approved', resourceType: 'application', resourceId: app.reference, before: { status: 'in_review', vehicle: 'live' }, after: { status: 'approved', vehicle: 'reserved' } }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

applicationsRouter.post('/:ref/complete', requirePermission('applications.review'), async (req, res) => {
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    if (app.status !== 'delivery_scheduled') throw conflict('Only scheduled deliveries can be marked handed over.');
    await query(`UPDATE vehicles SET status = 'sold', version = version + 1, updated_at = now() WHERE id = $1`, [app.vehicle_id], db);
    await query(`UPDATE applications SET status = 'completed', version = version + 1, updated_at = now() WHERE id = $1`, [app.id], db);
    if (app.linked_trade_in) await query(`UPDATE applications SET status = 'completed', updated_at = now() WHERE id = $1 AND status = 'accepted'`, [app.linked_trade_in], db);
    await addEvent(db, app.id, 'Keys handed over', req.auth!.user.id);
    await notify(db, app.customer_id, 'Enjoy the drive', 'Your purchase is complete. Thank you for choosing F2A Quality Cars!', `/garage/applications/${app.reference}`);
    await recordAudit(req, { action: 'Handover completed', resourceType: 'application', resourceId: app.reference, before: { status: 'delivery_scheduled', vehicle: 'reserved' }, after: { status: 'completed', vehicle: 'sold' } }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ application: await serializeApplication(app, undefined, { staff: true }) });
});

applicationsRouter.post('/:ref/cancel', requirePermission('applications.review'), async (req, res) => {
  const body = parse(z.object({ reason: z.string().trim().min(3).max(500) }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'purchase' }, db, true);
    if (['completed', 'cancelled'].includes(app.status)) throw conflict('This application is already closed.');
    if (['approved', 'delivery_scheduled'].includes(app.status)) await query(`UPDATE vehicles SET status = 'live', version = version + 1, updated_at = now() WHERE id = $1 AND status = 'reserved'`, [app.vehicle_id], db);
    await query(`UPDATE applications SET status = 'cancelled', customer_message = $1, version = version + 1, updated_at = now() WHERE id = $2`, [body.reason, app.id], db);
    await addEvent(db, app.id, 'Application cancelled', req.auth!.user.id);
    await notify(db, app.customer_id, `Application ${app.reference} closed`, body.reason, `/garage/applications/${app.reference}`);
    await recordAudit(req, { action: 'Application cancelled', resourceType: 'application', resourceId: app.reference, before: { status: app.status }, after: { status: 'cancelled' }, reason: body.reason }, db);
  });
  res.json({ ok: true });
});
