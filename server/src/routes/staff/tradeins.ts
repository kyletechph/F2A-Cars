import { Router } from 'express';
import { z } from 'zod';
import { one, query, transaction } from '../../db/pool.js';
import { conflict, forbidden, notFound, param, parse, unprocessable } from '../../lib/http.js';
import { requirePermission } from '../../middleware/auth.js';
import { addEvent, expireOffers, loadApplication, notify, serializeApplication } from '../../services/applications.js';
import { recordAudit } from '../../services/audit.js';
import { getSettings } from '../../services/settings.js';
import { actorName } from './common.js';

export const tradeInsRouter = Router();
tradeInsRouter.use(requirePermission('tradeins.view'));

/**
 * Reference valuation shown beside the reviewer's decision. A market-data
 * provider replaces this heuristic; reviewers always set the final number.
 */
export function referenceValuation(details: any) {
  const v = details?.vehicle ?? {};
  const c = details?.condition ?? {};
  const age = Math.max(0, new Date().getFullYear() - (v.year ?? new Date().getFullYear()));
  // Rough Philippine new-car values in centavos (₱1 = 100), depreciated ~14% a year.
  const base: Record<string, number> = { Toyota: 140_000_000, Honda: 130_000_000, Mitsubishi: 135_000_000, Nissan: 125_000_000, Ford: 160_000_000, Hyundai: 120_000_000, Suzuki: 90_000_000, Mazda: 140_000_000, Isuzu: 160_000_000, Volvo: 350_000_000, BMW: 350_000_000 };
  let cents = (base[v.make] ?? 120_000_000) * Math.pow(0.86, age);
  cents -= Math.max(0, (v.mileage ?? 0) - age * 15_000) * 200; // ₱2 per km above a typical 15,000 km a year
  const condition: Record<string, number> = { excellent: 1.04, good: 1, fair: 0.9, rough: 0.75 };
  cents *= condition[c.overall] ?? 1;
  if (c.accidents === 'minor') cents *= 0.94;
  if (c.accidents === 'major') cents *= 0.8;
  if (c.warningLights) cents -= 3_000_000;
  if (c.keys === 1) cents -= 1_000_000;
  if (c.tires === 'worn') cents -= 2_000_000;
  if (c.smoker) cents -= 2_000_000;
  // Round to the nearest ₱1,000.
  const round = (n: number) => Math.round(n / 100_000) * 100_000;
  const mid = Math.max(2_000_000, round(cents));
  return { lowCents: round(mid * 0.94), midCents: mid, highCents: round(mid * 1.05) };
}

tradeInsRouter.get('/', async (req, res) => {
  await expireOffers();
  const f = parse(
    z.object({ tab: z.enum(['review', 'offers', 'closed']).default('review'), q: z.string().trim().max(80).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(10) }),
    req.query,
  );
  const tabs = {
    review: `a.status IN ('in_review','info_requested','pending_second_review')`,
    offers: `a.status IN ('offer_sent','accepted')`,
    closed: `a.status IN ('declined','customer_declined','expired','completed')`,
  };
  const params: unknown[] = [];
  let extra = '';
  if (f.q) {
    params.push(`%${f.q.replace(/[%_]/g, '')}%`);
    extra = ` AND (a.reference || ' ' || u.first_name || ' ' || u.last_name || ' ' || coalesce(a.details->'vehicle'->>'make','') || ' ' || coalesce(a.details->'vehicle'->>'model','')) ILIKE $1`;
  }
  const from = `FROM applications a JOIN users u ON u.id = a.customer_id WHERE a.kind = 'trade_in' AND ${tabs[f.tab]}${extra}`;
  const total = (await one(`SELECT count(*)::int AS n ${from}`, params))!.n;
  const { rows } = await query(`SELECT a.*, u.first_name || ' ' || u.last_name AS customer ${from} ORDER BY a.submitted_at ASC NULLS LAST LIMIT ${f.pageSize} OFFSET ${(f.page - 1) * f.pageSize}`, params);
  const counts = await one(
    `SELECT count(*) FILTER (WHERE status IN ('in_review','info_requested','pending_second_review'))::int AS review,
            count(*) FILTER (WHERE status IN ('offer_sent','accepted'))::int AS offers,
            count(*) FILTER (WHERE status IN ('declined','customer_declined','expired','completed'))::int AS closed
       FROM applications WHERE kind = 'trade_in'`,
  );
  res.json({
    items: rows.map((a) => ({
      reference: a.reference,
      customer: a.customer,
      vehicle: [a.details.vehicle?.year, a.details.vehicle?.make, a.details.vehicle?.model].filter(Boolean).join(' ') || 'Unknown vehicle',
      mileage: a.details.vehicle?.mileage,
      condition: a.details.condition?.overall,
      status: a.status,
      offerCents: a.offer_cents,
      submittedAt: a.submitted_at,
      valuation: referenceValuation(a.details),
    })),
    total,
    page: f.page,
    pageSize: f.pageSize,
    counts,
  });
});

tradeInsRouter.get('/:ref', async (req, res) => {
  await expireOffers();
  const app = await loadApplication({ reference: param(req, 'ref'), kind: 'trade_in' });
  if (app.status === 'draft') throw notFound();
  const settings = await getSettings();
  res.json({
    tradeIn: await serializeApplication(app, undefined, { staff: true }),
    valuation: referenceValuation(app.details),
    policy: { ...settings.appraisal },
  });
});

const decisionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('approve'), version: z.number().int(), amountCents: z.number().int().min(100_000).max(5_000_000_000), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), verified: z.literal(true), note: z.string().trim().max(1000).optional() }),
  z.object({ type: z.literal('request_info'), version: z.number().int(), requestType: z.enum(['service_history', 'photos', 'title', 'payoff', 'other']), message: z.string().trim().min(5).max(1000) }),
  z.object({ type: z.literal('decline'), version: z.number().int(), reason: z.enum(['condition', 'title_issue', 'market', 'mileage', 'other']), message: z.string().trim().min(10).max(1000) }),
]);

tradeInsRouter.post('/:ref/decision', requirePermission('tradeins.decide'), async (req, res) => {
  const body = parse(decisionSchema, req.body);
  const settings = await getSettings();
  const me = req.auth!.user;

  const result = await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'trade_in' }, db, true);
    if (app.version !== body.version) {
      throw conflict(`${app.reference} was updated after you opened it. Your decision has not been submitted.`, {
        latestOfferCents: app.offer_cents,
        latestStatus: app.status,
        version: app.version,
      });
    }
    const label = [app.details.vehicle?.year, app.details.vehicle?.make, app.details.vehicle?.model].filter(Boolean).join(' ');
    const valuation = referenceValuation(app.details);

    if (body.type === 'approve') {
      const secondStep = app.status === 'pending_second_review';
      if (!['in_review', 'pending_second_review'].includes(app.status)) throw conflict('This trade-in isn’t awaiting a decision.');

      if (secondStep) {
        const first = app.details.secondReview;
        if (first?.requestedBy === me.id) throw forbidden('A reviewer cannot approve their own escalation.');
        if (first?.amountCents !== body.amountCents) throw unprocessable('The second approval must confirm the escalated amount. Send it back to review to change the amount.');
      } else if (settings.appraisal.requireSecondReview && body.amountCents >= settings.appraisal.secondReviewThresholdCents) {
        await query(
          `UPDATE applications SET status = 'pending_second_review', details = details || $1, version = version + 1, updated_at = now() WHERE id = $2`,
          [JSON.stringify({ secondReview: { requestedBy: me.id, requestedByName: actorName(req), amountCents: body.amountCents, expiresOn: body.expiresOn ?? null, at: new Date().toISOString() } }), app.id],
          db,
        );
        await addEvent(db, app.id, `Escalated for second review · ₱${(body.amountCents / 100).toLocaleString('en-PH')}`, me.id, false);
        await recordAudit(req, { action: 'Trade-in offer escalated', resourceType: 'trade_in', resourceId: app.reference, resourceLabel: label, before: { status: app.status }, after: { status: 'pending_second_review', amountCents: body.amountCents, valuation } }, db);
        return 'pending_second_review';
      }

      const validityDays = settings.appraisal.defaultOfferValidityDays;
      const expires = body.expiresOn ? new Date(`${body.expiresOn}T23:59:59Z`) : new Date(Date.now() + validityDays * 86_400_000);
      if (expires.getTime() < Date.now() + 86_400_000) throw unprocessable('Offers must stay valid for at least one day.');
      await query(
        `UPDATE applications SET status = 'offer_sent', offer_cents = $1, offer_expires_at = $2, customer_message = NULL,
                details = details || $3, version = version + 1, updated_at = now() WHERE id = $4`,
        [body.amountCents, expires, JSON.stringify({ valuation: { ...valuation, approvedBy: me.id, approvedAt: new Date().toISOString(), note: body.note ?? null } }), app.id],
        db,
      );
      await addEvent(db, app.id, `Offer ready · ₱${(body.amountCents / 100).toLocaleString('en-PH')}`, me.id);
      if (settings.communications.tradeInOffers) await notify(db, app.customer_id, 'Your trade-in offer is ready', `We can offer ₱${(body.amountCents / 100).toLocaleString('en-PH')} for your ${label}.`, `/garage/trade-ins/${app.reference}`);
      await recordAudit(req, { action: secondStep ? 'Trade-in offer approved (second review)' : 'Trade-in offer approved', resourceType: 'trade_in', resourceId: app.reference, resourceLabel: label, before: { status: app.status, offerCents: app.offer_cents }, after: { status: 'offer_sent', offerCents: body.amountCents, expiresAt: expires.toISOString(), valuationSnapshot: valuation } }, db);
      return 'offer_sent';
    }

    if (!['in_review', 'pending_second_review'].includes(app.status)) throw conflict('This trade-in isn’t awaiting a decision.');

    if (body.type === 'request_info') {
      await query(`UPDATE applications SET status = 'info_requested', customer_message = $1, details = details || $2, version = version + 1, updated_at = now() WHERE id = $3`, [body.message, JSON.stringify({ infoRequest: { type: body.requestType, at: new Date().toISOString() } }), app.id], db);
      await addEvent(db, app.id, 'More information requested', me.id);
      await notify(db, app.customer_id, 'A quick question about your trade-in', body.message, `/garage/trade-ins/${app.reference}`);
      await recordAudit(req, { action: 'Trade-in information requested', resourceType: 'trade_in', resourceId: app.reference, resourceLabel: label, before: { status: app.status }, after: { status: 'info_requested', requestType: body.requestType } }, db);
      return 'info_requested';
    }

    await query(`UPDATE applications SET status = 'declined', customer_message = $1, details = details || $2, version = version + 1, updated_at = now() WHERE id = $3`, [body.message, JSON.stringify({ declineReason: body.reason }), app.id], db);
    await addEvent(db, app.id, 'Appraisal closed without an offer', me.id);
    await notify(db, app.customer_id, 'An update on your trade-in', body.message, `/garage/trade-ins/${app.reference}`);
    await recordAudit(req, { action: 'Trade-in declined', resourceType: 'trade_in', resourceId: app.reference, resourceLabel: label, before: { status: app.status }, after: { status: 'declined' }, reason: body.reason }, db);
    return 'declined';
  });

  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ outcome: result, tradeIn: await serializeApplication(app, undefined, { staff: true }) });
});

/** Closes an accepted trade-in once the car has been inspected and received (and paid for, if sold for cash). */
tradeInsRouter.post('/:ref/complete', requirePermission('tradeins.decide'), async (req, res) => {
  const body = parse(z.object({ note: z.string().trim().max(500).optional() }), req.body ?? {});
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), kind: 'trade_in' }, db, true);
    if (app.status !== 'accepted') throw conflict('Only accepted offers can be completed.');
    if (app.details.acceptedUse === 'apply') {
      const open = await one(`SELECT reference FROM applications WHERE linked_trade_in = $1 AND status NOT IN ('cancelled','completed')`, [app.id], db);
      if (open) throw conflict(`This credit is part of purchase ${open.reference}; it completes when that handover is done.`);
    }
    await query(`UPDATE applications SET status = 'completed', version = version + 1, updated_at = now() WHERE id = $1`, [app.id], db);
    await addEvent(db, app.id, 'Car received · trade-in complete', req.auth!.user.id);
    await notify(db, app.customer_id, 'Trade-in complete', 'Thanks! Your car has been received and your trade-in is complete.', `/garage/trade-ins/${app.reference}`);
    await recordAudit(req, { action: 'Trade-in completed', resourceType: 'trade_in', resourceId: app.reference, before: { status: 'accepted' }, after: { status: 'completed', use: app.details.acceptedUse }, reason: body.note }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref') });
  res.json({ tradeIn: await serializeApplication(app, undefined, { staff: true }) });
});
