import { Router } from 'express';
import { z } from 'zod';
import { one, pool, query, transaction, type Db } from '../db/pool.js';
import { checkPassword, hashPassword, sha256 } from '../lib/crypto.js';
import { badRequest, conflict, HttpError, notFound, param, parse, unprocessable } from '../lib/http.js';
import { requireCustomer } from '../middleware/auth.js';
import {
  addEvent,
  expireOffers,
  DOC_LABELS,
  loadApplication,
  nextReference,
  notify,
  purchaseStage,
  REQUIRED_PURCHASE_DOCS,
  serializeApplication,
} from '../services/applications.js';
import { recordAudit } from '../services/audit.js';
import { revokeAllSessions } from '../services/sessions.js';
import { safeFilename, saveFile, sniff, upload } from '../services/storage.js';
import { decodeVin, isWellFormedVin, normalizeVin } from '../services/vin.js';
import { financeEstimate, publicVehicle } from '../services/vehicles.js';

export const customerRouter = Router();
customerRouter.use(requireCustomer);

const uid = (req: Express.Request) => req.auth!.user.id;

// ---------------------------------------------------------------------------
// Profile & security
// ---------------------------------------------------------------------------
const address = z.object({ line1: z.string().trim().min(1).max(160), city: z.string().trim().min(1).max(80), state: z.string().trim().max(40).optional(), zip: z.string().trim().regex(/^\d{4}$/, 'Enter a 4-digit ZIP code.') });

customerRouter.get('/profile', async (req, res) => {
  const u = await one('SELECT email, first_name, last_name, phone, address, marketing_opt_in, created_at FROM users WHERE id = $1', [uid(req)]);
  res.json({ email: u.email, firstName: u.first_name, lastName: u.last_name, phone: u.phone, address: u.address, marketingOptIn: u.marketing_opt_in, memberSince: u.created_at });
});

customerRouter.patch('/profile', async (req, res) => {
  const body = parse(
    z.object({ firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80), phone: z.string().trim().max(40).nullable().optional(), address: address.nullable().optional(), marketingOptIn: z.boolean().optional() }),
    req.body,
  );
  await query(
    `UPDATE users SET first_name = $1, last_name = $2, phone = COALESCE($3, phone), address = COALESCE($4, address), marketing_opt_in = COALESCE($5, marketing_opt_in), updated_at = now() WHERE id = $6`,
    [body.firstName, body.lastName, body.phone ?? null, body.address ? JSON.stringify(body.address) : null, body.marketingOptIn ?? null, uid(req)],
  );
  res.json({ ok: true });
});

customerRouter.post('/password', async (req, res) => {
  const body = parse(z.object({ currentPassword: z.string(), newPassword: z.string().min(10).max(200) }), req.body);
  const u = await one('SELECT password_hash FROM users WHERE id = $1', [uid(req)]);
  if (!(await checkPassword(body.currentPassword, u.password_hash))) throw badRequest('Your current password didn’t match.');
  await transaction(async (db) => {
    await query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [await hashPassword(body.newPassword), uid(req)], db);
    await revokeAllSessions(uid(req), db, req.auth!.session.id);
  });
  res.json({ ok: true });
});

customerRouter.get('/sessions', async (req, res) => {
  const { rows } = await query(`SELECT id, user_agent, ip, created_at, last_seen_at FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND stage = 'full' AND expires_at > now() ORDER BY last_seen_at DESC`, [uid(req)]);
  res.json({ items: rows.map((s) => ({ id: s.id, device: s.user_agent, ip: s.ip, createdAt: s.created_at, lastSeenAt: s.last_seen_at, current: s.id === req.auth!.session.id })) });
});

customerRouter.post('/sessions/revoke-others', async (req, res) => {
  const n = await revokeAllSessions(uid(req), undefined, req.auth!.session.id);
  res.json({ revoked: n });
});

// ---------------------------------------------------------------------------
// Saved cars & notifications
// ---------------------------------------------------------------------------
customerRouter.get('/saved', async (req, res) => {
  const { rows } = await query(
    `SELECT v.*, s.created_at AS saved_at FROM saved_vehicles s JOIN vehicles v ON v.id = s.vehicle_id WHERE s.user_id = $1 ORDER BY s.created_at DESC`,
    [uid(req)],
  );
  res.json({ items: rows.map((v) => ({ ...publicVehicle(v), savedAt: v.saved_at, available: v.status === 'live' })) });
});

customerRouter.put('/saved/:stockId', async (req, res) => {
  const v = await one(`SELECT id FROM vehicles WHERE stock_id = $1 AND status = 'live'`, [param(req, 'stockId')]);
  if (!v) throw notFound('This car is no longer available.');
  await query('INSERT INTO saved_vehicles (user_id, vehicle_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [uid(req), v.id]);
  res.json({ saved: true });
});

customerRouter.delete('/saved/:stockId', async (req, res) => {
  await query('DELETE FROM saved_vehicles s USING vehicles v WHERE s.vehicle_id = v.id AND v.stock_id = $1 AND s.user_id = $2', [param(req, 'stockId'), uid(req)]);
  res.json({ saved: false });
});

customerRouter.get('/notifications', async (req, res) => {
  const { rows } = await query('SELECT id, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [uid(req)]);
  res.json({ items: rows.map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, read: Boolean(n.read_at), createdAt: n.created_at })), unread: rows.filter((n) => !n.read_at).length });
});

customerRouter.post('/notifications/read-all', async (req, res) => {
  await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [uid(req)]);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// My Garage summary
// ---------------------------------------------------------------------------
customerRouter.get('/garage', async (req, res) => {
  await expireOffers();
  const { rows } = await query(`SELECT * FROM applications WHERE customer_id = $1 AND status <> 'cancelled' ORDER BY updated_at DESC`, [uid(req)]);
  const items = await Promise.all(rows.map((a) => serializeApplication(a)));
  const saved = await one<{ n: number }>('SELECT count(*)::int AS n FROM saved_vehicles WHERE user_id = $1', [uid(req)]);
  const unread = await one<{ n: number }>('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [uid(req)]);

  const nextSteps = items.flatMap((a) => {
    if (a.kind === 'purchase') {
      if (a.stage === 'draft') return [{ reference: a.reference, label: 'Finish your application', href: `/garage/applications/${a.reference}/finance` }];
      if (a.stage === 'documents_needed') return [{ reference: a.reference, label: 'Upload requested documents', href: `/garage/applications/${a.reference}/documents` }];
      if (a.stage === 'approved') return [{ reference: a.reference, label: 'Schedule your delivery', href: `/garage/applications/${a.reference}/delivery` }];
    } else {
      if (a.stage === 'offer_sent') return [{ reference: a.reference, label: 'Review your trade-in offer', href: `/garage/trade-ins/${a.reference}` }];
      if (a.stage === 'info_requested') return [{ reference: a.reference, label: 'Answer a question about your trade-in', href: `/garage/trade-ins/${a.reference}` }];
      if (a.stage === 'draft') return [{ reference: a.reference, label: 'Finish your trade-in details', href: `/trade-in?ref=${a.reference}` }];
    }
    return [];
  });

  res.json({
    purchases: items.filter((a) => a.kind === 'purchase'),
    tradeIns: items.filter((a) => a.kind === 'trade_in'),
    savedCount: saved!.n,
    unreadNotifications: unread!.n,
    nextSteps,
  });
});

// ---------------------------------------------------------------------------
// Purchase applications
// ---------------------------------------------------------------------------
customerRouter.post('/applications', async (req, res) => {
  const body = parse(
    z.object({
      stockId: z.string(),
      paymentMethod: z.enum(['finance', 'cash']),
      downPaymentCents: z.number().int().min(0).optional(),
      termMonths: z.union([z.literal(36), z.literal(48), z.literal(60), z.literal(72)]).optional(),
      tradeInReference: z.string().optional(),
    }),
    req.body,
  );
  const result = await transaction(async (db) => {
    const v = await one(`SELECT * FROM vehicles WHERE stock_id = $1 AND status = 'live' FOR SHARE`, [body.stockId], db);
    if (!v) throw notFound('This car is no longer available.');
    const existing = await one(
      `SELECT reference FROM applications WHERE customer_id = $1 AND vehicle_id = $2 AND kind = 'purchase' AND status NOT IN ('cancelled','completed')`,
      [uid(req), v.id],
      db,
    );
    if (existing) return { reference: existing.reference, existing: true };

    let linkedTradeIn: string | null = null;
    let tradeCreditCents = 0;
    if (body.tradeInReference) {
      const t = await one(`SELECT id, offer_cents, details FROM applications WHERE reference = $1 AND customer_id = $2 AND kind = 'trade_in' AND status = 'accepted' FOR UPDATE`, [body.tradeInReference, uid(req)], db);
      if (!t) throw unprocessable('Only an accepted trade-in offer can be applied to a purchase.');
      if (t.details.acceptedUse !== 'apply') throw unprocessable('This offer was accepted as a cash sale, so it can’t be used as credit.');
      const used = await one(`SELECT reference FROM applications WHERE linked_trade_in = $1 AND status <> 'cancelled'`, [t.id], db);
      if (used) throw conflict(`This trade-in credit is already applied to ${used.reference}.`);
      linkedTradeIn = t.id;
      tradeCreditCents = t.offer_cents ?? 0;
    }

    const terms = {
      downPaymentCents: Math.min(body.downPaymentCents ?? 10_000_000, v.price_cents),
      termMonths: body.termMonths ?? 60,
      aprPercent: 8.4,
    };
    const estimate = body.paymentMethod === 'finance' ? financeEstimate(Math.max(v.price_cents - tradeCreditCents, 0), terms) : null;
    const reference = await nextReference('purchase', db);
    const app = await one(
      `INSERT INTO applications (reference, kind, customer_id, vehicle_id, status, payment_method, details, linked_trade_in)
       VALUES ($1, 'purchase', $2, $3, 'draft', $4, $5, $6) RETURNING id`,
      [reference, uid(req), v.id, body.paymentMethod, JSON.stringify({ priceCents: v.price_cents, tradeCreditCents, financing: estimate }), linkedTradeIn],
      db,
    );
    await addEvent(db, app.id, 'Purchase started', uid(req));
    return { reference, existing: false };
  });
  res.status(result.existing ? 200 : 201).json(result);
});

customerRouter.get('/applications', async (req, res) => {
  const { rows } = await query(`SELECT * FROM applications WHERE customer_id = $1 AND kind = 'purchase' ORDER BY created_at DESC`, [uid(req)]);
  res.json({ items: await Promise.all(rows.map((a) => serializeApplication(a))) });
});

customerRouter.get('/applications/:ref', async (req, res) => {
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' });
  res.json({ application: await serializeApplication(app) });
});

const applicantSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(40),
  address,
  employmentStatus: z.enum(['employed_full_time', 'employed_part_time', 'self_employed', 'retired', 'student', 'other']).optional(),
  annualIncomeCents: z.number().int().min(0).optional(),
  monthlyHousingCents: z.number().int().min(0).optional(),
});

customerRouter.patch('/applications/:ref', async (req, res) => {
  const body = parse(z.object({ applicant: applicantSchema.partial().optional(), paymentMethod: z.enum(['finance', 'cash']).optional() }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' }, db, true);
    if (app.status !== 'draft') throw conflict('This application was already submitted. Contact your team to change it.');
    const details = { ...app.details, applicant: { ...(app.details.applicant ?? {}), ...(body.applicant ?? {}) } };
    if (body.paymentMethod) {
      const v = await one('SELECT price_cents FROM vehicles WHERE id = $1', [app.vehicle_id], db);
      details.financing = body.paymentMethod === 'finance' ? financeEstimate(v.price_cents) : null;
    }
    await query('UPDATE applications SET details = $1, payment_method = COALESCE($2, payment_method), version = version + 1, updated_at = now() WHERE id = $3', [JSON.stringify(details), body.paymentMethod ?? null, app.id], db);
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ application: await serializeApplication(app) });
});

customerRouter.post('/applications/:ref/submit', async (req, res) => {
  const body = parse(z.object({ confirmAccurate: z.literal(true), authorizeCreditInquiry: z.boolean().optional() }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' }, db, true);
    if (app.status !== 'draft') throw conflict('This application was already submitted.');
    const applicant = applicantSchema.safeParse(app.details.applicant);
    if (!applicant.success) throw unprocessable('A few details are still missing.', applicant.error.issues.map((i) => ({ path: `applicant.${i.path.join('.')}`, message: i.message })));
    if (app.payment_method === 'finance') {
      if (!body.authorizeCreditInquiry) throw unprocessable('Review the lender disclosures and authorize the credit inquiry to continue.');
      if (applicant.data.annualIncomeCents === undefined || !applicant.data.employmentStatus) throw unprocessable('Employment and income are needed for financing.');
    }
    const v = await one(`SELECT status FROM vehicles WHERE id = $1`, [app.vehicle_id], db);
    if (v.status !== 'live') throw conflict('This car was reserved by another buyer before you submitted.');

    for (const t of REQUIRED_PURCHASE_DOCS) {
      await query(`INSERT INTO documents (application_id, doc_type, status) VALUES ($1, $2, 'requested') ON CONFLICT DO NOTHING`, [app.id, t], db);
    }
    await query(`INSERT INTO documents (application_id, doc_type, status) VALUES ($1, 'purchase_agreement', 'not_ready') ON CONFLICT DO NOTHING`, [app.id], db);
    await query(
      `UPDATE applications SET status = 'in_review', submitted_at = now(), lender_decision = CASE WHEN payment_method = 'finance' THEN 'pending' END,
              details = details || jsonb_build_object('consent', jsonb_build_object('confirmedAccurate', true, 'creditInquiryAuthorized', $2::boolean, 'at', now())),
              version = version + 1, updated_at = now() WHERE id = $1`,
      [app.id, Boolean(body.authorizeCreditInquiry)],
      db,
    );
    await addEvent(db, app.id, 'Application submitted', uid(req));
    await notify(db, uid(req), `Application ${app.reference} submitted`, 'Next, upload your documents so we can keep things moving.', `/garage/applications/${app.reference}/documents`);
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ application: await serializeApplication(app) });
});

customerRouter.post('/applications/:ref/cancel', async (req, res) => {
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' }, db, true);
    if (['completed', 'cancelled', 'delivery_scheduled'].includes(app.status)) throw conflict('This application can’t be cancelled online. Contact your team.');
    await query(`UPDATE applications SET status = 'cancelled', version = version + 1, updated_at = now() WHERE id = $1`, [app.id], db);
    if (app.status === 'approved') await query(`UPDATE vehicles SET status = 'live', updated_at = now() WHERE id = $1 AND status = 'reserved'`, [app.vehicle_id], db);
    await addEvent(db, app.id, 'Application cancelled by customer', uid(req));
  });
  res.json({ ok: true });
});

// Documents ------------------------------------------------------------------
customerRouter.post('/applications/:ref/documents/:type', upload.single('file'), async (req, res) => {
  const type = param(req, 'type');
  if (!(REQUIRED_PURCHASE_DOCS as readonly string[]).includes(type)) throw badRequest('This document can’t be uploaded here.');
  if (!req.file) throw badRequest('Choose a file to upload.');
  const kind = sniff(req.file.buffer, ['application/pdf', 'image/jpeg', 'image/png']);

  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' }, db, true);
    if (!['in_review'].includes(app.status)) throw conflict('Documents can be uploaded once your application is submitted and before approval.');
    const doc = await one('SELECT * FROM documents WHERE application_id = $1 AND doc_type = $2 FOR UPDATE', [app.id, type], db);
    if (!doc) throw notFound();
    if (doc.status === 'verified') throw conflict('This document is already verified. Contact your team to replace it.');
    const key = await saveFile('documents', req.file!.buffer, kind.ext);
    // Signature check passed above, so the file goes straight to the reviewer queue.
    await query(
      `UPDATE documents SET status = 'pending_review', filename = $1, mime_type = $2, size_bytes = $3, storage_key = $4, uploaded_at = now(), rejection_reason = NULL WHERE id = $5`,
      [safeFilename(req.file!.originalname), kind.mime, req.file!.size, key, doc.id],
      db,
    );
    await addEvent(db, app.id, `${DOC_LABELS[type]} received`, uid(req));
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ application: await serializeApplication(app) });
});

/** The terms the customer agrees to, built from the price and financing locked in at application time. */
async function agreementTerms(app: any, db: Db) {
  const v = await one('SELECT stock_id, vin, year, make, model, trim, mileage FROM vehicles WHERE id = $1', [app.vehicle_id], db);
  const priceCents = app.details.priceCents as number;
  const tradeCreditCents = (app.details.tradeCreditCents as number | undefined) ?? 0;
  return {
    reference: app.reference,
    vehicle: { stockId: v.stock_id, vinOrChassis: v.vin, description: [v.year, v.make, v.model, v.trim].filter(Boolean).join(' '), mileageKm: v.mileage },
    priceCents,
    tradeCreditCents,
    balanceCents: Math.max(priceCents - tradeCreditCents, 0),
    paymentMethod: app.payment_method,
    financing: app.payment_method === 'finance' ? app.details.financing : null,
    lenderReference: app.details.lenderReference ?? null,
    returnWindowDays: 7,
  };
}

customerRouter.get('/applications/:ref/agreement', async (req, res) => {
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' });
  if (!['approved', 'delivery_scheduled', 'completed'].includes(app.status)) throw conflict('Your agreement becomes available after approval.');
  const terms = await agreementTerms(app, pool);
  // The client sends this fingerprint back when signing, proving which version of the terms was on screen.
  res.json({ terms, termsHash: sha256(JSON.stringify(terms)), signature: app.details.agreement ? { name: app.details.agreement.signedName, signedAt: app.details.agreement.signedAt } : null });
});

customerRouter.post('/applications/:ref/agreement/sign', async (req, res) => {
  const body = parse(z.object({ signatureName: z.string().trim().min(3).max(120), agree: z.literal(true), termsHash: z.string().length(64) }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' }, db, true);
    if (app.status !== 'approved') throw conflict('Your agreement becomes available after approval.');
    if (app.details.agreement) throw conflict('This agreement is already signed.');
    const terms = await agreementTerms(app, db);
    const termsHash = sha256(JSON.stringify(terms));
    // The customer signs exactly what they were shown; if anything changed since, they must review again.
    if (termsHash !== body.termsHash) throw conflict('The agreement changed since you opened it. Please review it again before signing.');
    const record = { signedName: body.signatureName, signedAt: new Date().toISOString(), ip: req.ip ?? null, userAgent: req.get('user-agent')?.slice(0, 300) ?? null, terms, termsHash };
    await query(`UPDATE applications SET details = details || $1, version = version + 1, updated_at = now() WHERE id = $2`, [JSON.stringify({ agreement: record }), app.id], db);
    await query(`UPDATE documents SET status = 'verified', verified_at = now(), uploaded_at = now(), filename = 'signed-purchase-agreement' WHERE application_id = $1 AND doc_type = 'purchase_agreement'`, [app.id], db);
    await addEvent(db, app.id, `Purchase agreement signed by ${body.signatureName}`, uid(req));
    await recordAudit(req, { action: 'Purchase agreement signed', resourceType: 'application', resourceId: app.reference, resourceLabel: terms.vehicle.description, after: { signedName: body.signatureName, termsFingerprint: termsHash.slice(0, 16), balanceCents: terms.balanceCents } }, db);
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ application: await serializeApplication(app) });
});

// Delivery -------------------------------------------------------------------
const WINDOWS = ['9:00 AM – 11:00 AM', '10:00 AM – 12:00 PM', '1:00 PM – 3:00 PM', '3:00 PM – 5:00 PM'] as const;

customerRouter.put('/applications/:ref/delivery', async (req, res) => {
  const body = parse(
    z.object({
      method: z.enum(['home', 'pickup']),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      timeWindow: z.enum(WINDOWS),
      address: address.optional(),
      instructions: z.string().trim().max(500).optional(),
    }),
    req.body,
  );
  const scheduledFor = new Date(`${body.date}T12:00:00Z`);
  const minDate = new Date(Date.now() + 48 * 3_600_000);
  if (scheduledFor < minDate) throw unprocessable('Choose a day at least two days from now.');
  if ([0].includes(scheduledFor.getUTCDay())) throw unprocessable('We don’t deliver on Sundays.');
  if (body.method === 'home' && !body.address) throw unprocessable('Add the delivery address.');

  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' }, db, true);
    if (!['approved', 'delivery_scheduled'].includes(app.status)) throw conflict('Delivery can be scheduled once your application is approved.');
    const agreement = await one(`SELECT status FROM documents WHERE application_id = $1 AND doc_type = 'purchase_agreement'`, [app.id], db);
    if (agreement?.status !== 'verified') throw unprocessable('Sign your purchase agreement before scheduling.');
    const existing = await one('SELECT scheduled_for FROM deliveries WHERE application_id = $1', [app.id], db);
    if (existing && new Date(existing.scheduled_for).getTime() - Date.now() < 24 * 3_600_000) {
      throw conflict('Handover is less than 24 hours away. Contact your team to change it.');
    }
    await query(
      `INSERT INTO deliveries (application_id, method, address, scheduled_for, time_window, instructions) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (application_id) DO UPDATE SET method = EXCLUDED.method, address = EXCLUDED.address, scheduled_for = EXCLUDED.scheduled_for,
         time_window = EXCLUDED.time_window, instructions = EXCLUDED.instructions, updated_at = now()`,
      [app.id, body.method, body.address ? JSON.stringify(body.address) : null, scheduledFor, body.timeWindow, body.instructions ?? null],
      db,
    );
    await query(`UPDATE applications SET status = 'delivery_scheduled', version = version + 1, updated_at = now() WHERE id = $1`, [app.id], db);
    await addEvent(db, app.id, existing ? 'Delivery rescheduled' : 'Delivery scheduled', uid(req));
    await notify(db, uid(req), existing ? 'Delivery rescheduled' : 'Delivery confirmed', `${body.method === 'home' ? 'Home delivery' : 'Pickup'} on ${body.date}, ${body.timeWindow}.`, `/garage/applications/${app.reference}`);
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ application: await serializeApplication(app) });
});

// ---------------------------------------------------------------------------
// Trade-ins
// ---------------------------------------------------------------------------
const conditionSchema = z.object({
  overall: z.enum(['excellent', 'good', 'fair', 'rough']),
  accidents: z.enum(['none', 'minor', 'major']),
  warningLights: z.boolean(),
  keys: z.union([z.literal(1), z.literal(2)]),
  tires: z.enum(['new', 'good', 'worn']),
  modifications: z.boolean(),
  smoker: z.boolean(),
  notes: z.string().trim().max(1000).optional(),
});

customerRouter.post('/trade-ins', async (req, res) => {
  const body = parse(
    z.object({
      // A 17-character VIN or a chassis number (common on Japanese imports, e.g. NZE141-1234567).
      vin: z.string().transform(normalizeVin).refine((v) => /^[A-Z0-9-]{5,20}$/.test(v), 'Enter your VIN or chassis number (letters, numbers and dashes).'),
      mileage: z.number().int().min(0).max(999_999),
      zip: z.string().regex(/^\d{4}$/, 'Enter a 4-digit ZIP code.'),
      ownership: z.enum(['owned', 'financed', 'leased']),
      // Used when the number can't be decoded (chassis numbers), so the appraiser still knows the car.
      year: z.number().int().min(1970).max(new Date().getFullYear() + 1).optional(),
      make: z.string().trim().min(1).max(60).optional(),
      model: z.string().trim().min(1).max(60).optional(),
    }),
    req.body,
  );
  const decoded = isWellFormedVin(body.vin)
    ? await decodeVin(body.vin)
    : { vin: body.vin, matched: false, checkDigitValid: false, make: null, model: null, trim: null, bodyType: null, year: null };
  if (!decoded.matched && (!body.year || !body.make || !body.model)) {
    throw unprocessable('Tell us the year, make and model of your car.', [{ path: 'make', message: 'Add the year, make and model.' }]);
  }
  const result = await transaction(async (db) => {
    const reference = await nextReference('trade_in', db);
    const app = await one(
      `INSERT INTO applications (reference, kind, customer_id, status, details) VALUES ($1, 'trade_in', $2, 'draft', $3) RETURNING id`,
      [reference, uid(req), JSON.stringify({ vehicle: { vin: body.vin, year: decoded.year ?? body.year, make: decoded.make ?? body.make, model: decoded.model ?? body.model, trim: decoded.trim, mileage: body.mileage }, zip: body.zip, ownership: body.ownership })],
      db,
    );
    await addEvent(db, app.id, 'Trade-in started', uid(req));
    return reference;
  });
  res.status(201).json({ reference: result, decoded });
});

customerRouter.patch('/trade-ins/:ref', async (req, res) => {
  const body = parse(z.object({ condition: conditionSchema }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'trade_in' }, db, true);
    if (app.status !== 'draft') throw conflict('This trade-in was already submitted.');
    await query(`UPDATE applications SET details = details || $1, version = version + 1, updated_at = now() WHERE id = $2`, [JSON.stringify({ condition: body.condition }), app.id], db);
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ tradeIn: await serializeApplication(app) });
});

customerRouter.post('/trade-ins/:ref/submit', async (req, res) => {
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'trade_in' }, db, true);
    if (app.status !== 'draft') throw conflict('This trade-in was already submitted.');
    if (!conditionSchema.safeParse(app.details.condition).success) throw unprocessable('Tell us about the condition first.');
    await query(`UPDATE applications SET status = 'in_review', submitted_at = now(), version = version + 1, updated_at = now() WHERE id = $1`, [app.id], db);
    await addEvent(db, app.id, 'Submitted for appraisal', uid(req));
    await notify(db, uid(req), `Trade-in ${app.reference} received`, 'An appraiser is reviewing your car. Most offers are ready within one business day.', `/garage/trade-ins/${app.reference}`);
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ tradeIn: await serializeApplication(app) });
});

customerRouter.get('/trade-ins', async (req, res) => {
  await expireOffers();
  const { rows } = await query(`SELECT * FROM applications WHERE customer_id = $1 AND kind = 'trade_in' ORDER BY created_at DESC`, [uid(req)]);
  res.json({ items: await Promise.all(rows.map((a) => serializeApplication(a))) });
});

customerRouter.get('/trade-ins/:ref', async (req, res) => {
  await expireOffers();
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'trade_in' });
  res.json({ tradeIn: await serializeApplication(app) });
});

customerRouter.post('/trade-ins/:ref/respond', async (req, res) => {
  const body = parse(z.object({ message: z.string().trim().min(1).max(2000) }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'trade_in' }, db, true);
    if (app.status !== 'info_requested') throw conflict('There’s no open question on this trade-in.');
    const replies = [...(app.details.replies ?? []), { message: body.message, at: new Date().toISOString() }];
    await query(`UPDATE applications SET status = 'in_review', details = details || $1, version = version + 1, updated_at = now() WHERE id = $2`, [JSON.stringify({ replies }), app.id], db);
    await addEvent(db, app.id, 'Customer replied', uid(req));
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ tradeIn: await serializeApplication(app) });
});

customerRouter.post('/trade-ins/:ref/accept', async (req, res) => {
  const body = parse(z.object({ use: z.enum(['cash', 'apply']), version: z.number().int() }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'trade_in' }, db, true);
    if (app.status !== 'offer_sent') throw conflict('This offer is no longer open.');
    if (app.version !== body.version) throw conflict('This offer changed since you opened it. Please review the latest version.');
    if (app.offer_expires_at && new Date(app.offer_expires_at) < new Date()) throw new HttpError(410, 'offer_expired', 'This offer has expired. Ask us for a fresh one.');
    await query(`UPDATE applications SET status = 'accepted', details = details || $1, version = version + 1, updated_at = now() WHERE id = $2`, [JSON.stringify({ acceptedUse: body.use, acceptedAt: new Date().toISOString() }), app.id], db);
    await addEvent(db, app.id, body.use === 'cash' ? 'Offer accepted · sell for cash' : 'Offer accepted · apply to next car', uid(req));
    await notify(db, uid(req), 'Offer accepted', 'We’ll confirm your inspection appointment shortly. Bring your title and both keys.', `/garage/trade-ins/${app.reference}`);
  });
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req) });
  res.json({ tradeIn: await serializeApplication(app) });
});

customerRouter.post('/trade-ins/:ref/decline', async (req, res) => {
  const body = parse(z.object({ reason: z.string().trim().max(500).optional() }), req.body);
  await transaction(async (db) => {
    const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'trade_in' }, db, true);
    if (app.status !== 'offer_sent') throw conflict('This offer is no longer open.');
    await query(`UPDATE applications SET status = 'customer_declined', details = details || $1, version = version + 1, updated_at = now() WHERE id = $2`, [JSON.stringify({ customerDeclineReason: body.reason ?? null }), app.id], db);
    await addEvent(db, app.id, 'Offer declined by customer', uid(req));
  });
  res.json({ ok: true });
});

// Helper for the purchase flow: lets the client know which stage a draft is in.
customerRouter.get('/applications/:ref/stage', async (req, res) => {
  const app = await loadApplication({ reference: param(req, 'ref'), customerId: uid(req), kind: 'purchase' });
  const docs = (await query('SELECT doc_type AS type, status FROM documents WHERE application_id = $1', [app.id])).rows;
  res.json({ stage: purchaseStage(app.status, docs) });
});
