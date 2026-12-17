/**
 * Demo data (optional, used by the tests). Recreates the scenario shown in the design archive:
 * Jordan Lee (administrator), Taylor Brooks (appraisals), Casey Patel (inventory),
 * a suspended and an invited teammate, Alex Morgan's CL-2048 application and CL-T1082 trade-in.
 *
 *   npm run db:demo    # drop, migrate, load this demo data
 *   npm run db:reset   # drop and migrate only: an empty database for real use
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { hashPassword, randomToken, sha256 } from '../lib/crypto.js';
import { migrate } from './migrate.js';
import { one, pool, query } from './pool.js';

export const DEMO_PASSWORD = 'F2A-demo-2026!';
// Fixed base32 secrets so developers can add the demo staff to an authenticator app (or run `npm run mfa:code`).
export const DEMO_MFA = {
  'jordan@f2acars.com': 'JBSWY3DPEHPK3PXPJORDANLEEFTWAAAA',
  'taylor@f2acars.com': 'JBSWY3DPEHPK3PXPTAYLORBROOKSAAAA',
  'casey@f2acars.com': 'JBSWY3DPEHPK3PXPCASEYPATELAAAAAA',
  'drew@f2acars.com': 'JBSWY3DPEHPK3PXPDREWWILSONAAAAAA',
} as const;

const PHOTO = (slug: string) => [1, 2, 3].map((n) => `/vehicles/${slug}-${n}.jpg`);

const VEHICLES = [
  { stock: 'CL-0149', vin: 'YV4L12RL6P1049721', make: 'Volvo', model: 'XC60', year: 2023, trim: 'B5 Plus', mileage: 22140, color: 'Crystal White', body: 'SUV', fuel: 'Mild hybrid', engine: '2.0L turbo I4', drive: 'All-wheel drive', price: 339_000_000, cost: 284_000_000, status: 'draft', inspected: true, photos: 'volvo-xc60' },
  { stock: 'CL-0148', vin: 'YV4L12RL4P1084216', make: 'Volvo', model: 'XC60', year: 2023, trim: 'B5 Plus Bright Theme', mileage: 18420, color: 'Crystal White', body: 'SUV', fuel: 'Mild hybrid', engine: '2.0L turbo I4', drive: 'All-wheel drive', price: 349_000_000, cost: 291_000_000, status: 'live', inspected: true, photos: 'volvo-xc60' },
  { stock: 'CL-0147', vin: '3MW5R1J02N8C48210', make: 'BMW', model: '330i', year: 2022, trim: 'Sport Line', mileage: 24610, color: 'Portimao Blue', body: 'Sedan', fuel: 'Gasoline', engine: '2.0L turbo I4', drive: 'Rear-wheel drive', price: 295_000_000, cost: 248_000_000, status: 'reserved', inspected: true, photos: 'bmw-330i' },
  { stock: 'CL-0146', vin: '19XFC2F65KE118402', make: 'Honda', model: 'Civic', year: 2019, trim: 'LX Sedan', mileage: 38200, color: 'Modern Steel', body: 'Sedan', fuel: 'Gasoline', engine: '2.0L I4', drive: 'Front-wheel drive', price: 169_000_000, cost: 138_000_000, status: 'live', inspected: true, photos: 'honda-civic' },
  { stock: 'CL-0145', vin: 'YV4102RK5M1846301', make: 'Volvo', model: 'XC60', year: 2021, trim: 'B5 Momentum', mileage: 32150, color: 'Ice White', body: 'SUV', fuel: 'Mild hybrid', engine: '2.0L turbo I4', drive: 'All-wheel drive', price: 284_000_000, cost: 235_000_000, status: 'inspection', inspected: false, photos: 'volvo-xc60' },
  { stock: 'CL-0144', vin: '3MW5R1J05M8B39174', make: 'BMW', model: '330i', year: 2021, trim: 'Sport Line', mileage: 31600, color: 'Portimao Blue', body: 'Sedan', fuel: 'Gasoline', engine: '2.0L turbo I4', drive: 'Rear-wheel drive', price: 268_000_000, cost: 221_000_000, status: 'live', inspected: true, photos: 'bmw-330i' },
  { stock: 'CL-0143', vin: '19XFC2F68LE031942', make: 'Honda', model: 'Civic', year: 2020, trim: 'LX Sedan', mileage: 29800, color: 'Modern Steel', body: 'Sedan', fuel: 'Gasoline', engine: '2.0L I4', drive: 'Front-wheel drive', price: 182_000_000, cost: 149_000_000, status: 'draft', inspected: false, photos: 'honda-civic' },
  { stock: 'CL-0142', vin: 'YV4L12RL6N1128735', make: 'Volvo', model: 'XC60', year: 2022, trim: 'B5 Plus', mileage: 25840, color: 'Crystal White', body: 'SUV', fuel: 'Mild hybrid', engine: '2.0L turbo I4', drive: 'All-wheel drive', price: 316_000_000, cost: 264_000_000, status: 'live', inspected: true, photos: 'volvo-xc60' },
  { stock: 'CL-0141', vin: '3MW5R1J09P8D11523', make: 'BMW', model: '330i', year: 2023, trim: 'M Sport', mileage: 12950, color: 'Portimao Blue', body: 'Sedan', fuel: 'Gasoline', engine: '2.0L turbo I4', drive: 'All-wheel drive', price: 389_000_000, cost: 330_000_000, status: 'live', inspected: true, photos: 'bmw-330i' },
  { stock: 'CL-0140', vin: '19XFC2F59NE200731', make: 'Honda', model: 'Civic', year: 2022, trim: 'EX Sedan', mileage: 16400, color: 'Meteorite Gray', body: 'Sedan', fuel: 'Gasoline', engine: '1.5L turbo I4', drive: 'Front-wheel drive', price: 224_000_000, cost: 185_000_000, status: 'live', inspected: true, photos: 'honda-civic' },
  { stock: 'CL-0139', vin: 'YV4102RK2L1590427', make: 'Volvo', model: 'XC60', year: 2020, trim: 'T5 Momentum', mileage: 41200, color: 'Ice White', body: 'SUV', fuel: 'Gasoline', engine: '2.0L turbo I4', drive: 'All-wheel drive', price: 249_000_000, cost: 205_000_000, status: 'live', inspected: true, photos: 'volvo-xc60' },
  { stock: 'CL-0138', vin: '19XFC2F61KE044518', make: 'Honda', model: 'Civic', year: 2019, trim: 'Sport Sedan', mileage: 45100, color: 'Modern Steel', body: 'Sedan', fuel: 'Gasoline', engine: '2.0L I4', drive: 'Front-wheel drive', price: 159_000_000, cost: 129_000_000, status: 'sold', inspected: true, photos: 'honda-civic' },
] as const;

const DESCRIPTIONS: Record<string, string> = {
  Volvo: 'A refined, spacious SUV with all-wheel drive, a panoramic roof and a verified service history.',
  BMW: 'A sharp, balanced sport sedan with a turbocharged four, adaptive LED lights and one careful previous owner.',
  Honda: 'Efficient, dependable and easy to live with. Clean history, fresh service and plenty of road left.',
};
const FEATURES: Record<string, string[]> = {
  Volvo: ['Panoramic roof', 'Heated seats', 'Pilot Assist', 'Apple CarPlay', '360° camera'],
  BMW: ['Live Cockpit Pro', 'Sport seats', 'Adaptive LED headlights', 'Wireless charging', 'Parking assistant'],
  Honda: ['Honda Sensing', 'Apple CarPlay', 'Backup camera', 'Keyless entry', 'Lane keeping assist'],
};

const minimalPdf = (title: string) =>
  Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 396]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${44 + title.length}>>stream\nBT /F1 24 Tf 60 300 Td (Sample: ${title}) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`,
  );

async function saveSampleDoc(title: string) {
  const key = `documents/seed-${sha256(title).slice(0, 12)}.pdf`;
  const full = path.join(config.uploadDir, key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, minimalPdf(title));
  return key;
}

const ago = (h: number) => new Date(Date.now() - h * 3_600_000);

export async function seed() {
  const existing = await one<{ n: number }>('SELECT count(*)::int AS n FROM users');
  if (existing!.n > 0) {
    console.log('Database already has users; skipping seed. Use `npm run db:reset` to start fresh.');
    return;
  }
  const pw = await hashPassword(DEMO_PASSWORD);

  const user = async (email: string, first: string, last: string, role: string, status = 'active', extra: Record<string, unknown> = {}) => {
    const mfa = (DEMO_MFA as Record<string, string>)[email];
    const row = await one(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, status, mfa_secret, mfa_enabled, phone, address, last_active_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [email, status === 'invited' ? null : pw, first, last, role, status, mfa ?? null, Boolean(mfa), extra.phone ?? null, extra.address ? JSON.stringify(extra.address) : null, extra.lastActive ?? null, extra.created ?? ago(24 * 60)],
    );
    return row.id as string;
  };

  const jordan = await user('jordan@f2acars.com', 'Jordan', 'Lee', 'administrator', 'active', { lastActive: new Date() });
  const taylor = await user('taylor@f2acars.com', 'Taylor', 'Brooks', 'appraisal_reviewer', 'active', { lastActive: ago(0.2) });
  const casey = await user('casey@f2acars.com', 'Casey', 'Patel', 'inventory_manager', 'active', { lastActive: ago(0.75) });
  await user('drew@f2acars.com', 'Drew', 'Wilson', 'inventory_manager', 'suspended', { lastActive: ago(24 * 20) });
  const morgan = await user('morgan@f2acars.com', 'Morgan', 'Ellis', 'appraisal_reviewer', 'invited');
  await query(`INSERT INTO staff_invitations (user_id, token_hash, role, invited_by, expires_at, created_at) VALUES ($1,$2,'appraisal_reviewer',$3, now() + interval '48 hours', now() - interval '24 hours')`, [morgan, sha256(randomToken()), jordan]);

  const sf = { line1: '128 Scout Tobias St', city: 'Quezon City', state: 'Metro Manila', zip: '1103' };
  const alex = await user('alex.morgan@email.com', 'Alex', 'Morgan', 'customer', 'active', { phone: '0917 555 0148', address: sf, lastActive: ago(1) });
  const priya = await user('priya.shah@email.com', 'Priya', 'Shah', 'customer', 'active', { phone: '0917 555 0192', address: { line1: '40 Shaw Blvd', city: 'Mandaluyong', state: 'Metro Manila', zip: '1550' } });
  const avery = await user('avery.martin@email.com', 'Avery', 'Martin', 'customer', 'active', { phone: '0917 555 0110', address: { line1: '9 Ortigas Ave', city: 'Pasig', state: 'Metro Manila', zip: '1600' } });
  const sam = await user('sam.rivera@email.com', 'Sam', 'Rivera', 'customer');
  const jamie = await user('jamie.chen@email.com', 'Jamie', 'Chen', 'customer');

  const vehicleIds: Record<string, string> = {};
  for (const [i, v] of VEHICLES.entries()) {
    const row = await one(
      `INSERT INTO vehicles (stock_id, vin, make, model, year, trim, mileage, exterior_color, body_type, fuel, engine, transmission, drivetrain, price_cents, acquisition_cost_cents, description, photos, features, status, inspection_passed, published_at, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'Automatic',$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$22) RETURNING id`,
      [v.stock, v.vin, v.make, v.model, v.year, v.trim, v.mileage, v.color, v.body, v.fuel, v.engine, v.drive, v.price, v.cost, DESCRIPTIONS[v.make], JSON.stringify(PHOTO(v.photos)), JSON.stringify(FEATURES[v.make]), v.status, v.inspected, ['live', 'reserved', 'sold'].includes(v.status) ? ago(24 * (i + 1)) : null, casey, ago(24 * (i + 1))],
    );
    vehicleIds[v.stock] = row.id;
  }
  await query(`SELECT setval('vehicle_stock_seq', 150)`);
  // Seeded references are written explicitly; move the sequences past them so new ones never collide.
  await query(`SELECT setval('purchase_ref_seq', 2048), setval('tradein_ref_seq', 1084)`);

  const app = async (ref: string, kind: string, customer: string, status: string, extra: Record<string, unknown>) => {
    const row = await one(
      `INSERT INTO applications (reference, kind, customer_id, vehicle_id, status, payment_method, details, offer_cents, offer_expires_at, lender_decision, assigned_to, internal_notes, submitted_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14) RETURNING id`,
      [ref, kind, customer, extra.vehicle ?? null, status, extra.payment ?? null, JSON.stringify(extra.details ?? {}), extra.offer ?? null, extra.offerExpires ?? null, extra.lender ?? null, extra.assigned ?? null, JSON.stringify(extra.notes ?? []), extra.submitted ?? null, extra.updated ?? extra.submitted ?? new Date()],
    );
    return row.id as string;
  };
  const event = (id: string, label: string, at: Date, actor: string | null, visible = true) =>
    query('INSERT INTO application_events (application_id, label, actor_id, customer_visible, created_at) VALUES ($1,$2,$3,$4,$5)', [id, label, actor, visible, at]);
  const doc = async (appId: string, type: string, status: string, at: Date | null, verifier?: string) => {
    const key = at ? await saveSampleDoc(`${type} ${appId.slice(0, 6)}`) : null;
    await query(
      `INSERT INTO documents (application_id, doc_type, status, filename, mime_type, size_bytes, storage_key, uploaded_at, verified_by, verified_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [appId, type, status, key ? `${type.replace(/_/g, '-')}.pdf` : null, key ? 'application/pdf' : null, key ? 842_000 : null, key, at, status === 'verified' ? verifier ?? null : null, status === 'verified' ? at : null],
    );
  };
  const applicant = (first: string, last: string, email: string, phone: string, address: unknown) => ({ firstName: first, lastName: last, email, phone, address, employmentStatus: 'employed_full_time', annualIncomeCents: 78_000_000, monthlyHousingCents: 2_000_000 });
  const fin = (price: number) => ({ downPaymentCents: 10_000_000, termMonths: 60, aprPercent: 8.4, amountFinancedCents: price - 10_000_000, monthlyCents: Math.round(((price - 10_000_000) * 0.007) / (1 - Math.pow(1.007, -60))) });

  // CL-2048 · Alex Morgan · financing review, insurance received and awaiting scan review.
  const a2048 = await app('CL-2048', 'purchase', alex, 'in_review', {
    vehicle: vehicleIds['CL-0148'], payment: 'finance', lender: 'pending', assigned: jordan, submitted: ago(1.2),
    details: { priceCents: 349_000_000, financing: fin(349_000_000), applicant: applicant('Alex', 'Morgan', 'alex.morgan@email.com', '0917 555 0148', sf), consent: { confirmedAccurate: true, creditInquiryAuthorized: true } },
    notes: [{ body: 'Applicant details verified. Insurance received and awaiting secure scan.', author: 'Jordan Lee', authorId: jordan, at: ago(0.3).toISOString() }],
  });
  await doc(a2048, 'drivers_license', 'verified', ago(0.9), jordan);
  await doc(a2048, 'proof_of_address', 'verified', ago(0.85), jordan);
  await doc(a2048, 'proof_of_insurance', 'pending_review', ago(0.2));
  await doc(a2048, 'purchase_agreement', 'not_ready', null);
  await event(a2048, 'Application submitted', ago(1.2), alex);
  await event(a2048, 'Driver’s license verified', ago(0.9), jordan);
  await event(a2048, 'Proof of address verified', ago(0.85), jordan);
  await event(a2048, 'Proof of insurance requested', ago(0.4), jordan);
  await event(a2048, 'Proof of insurance received', ago(0.2), alex);

  // CL-2047 · Priya Shah · documents needed, unassigned.
  const a2047 = await app('CL-2047', 'purchase', priya, 'in_review', {
    vehicle: vehicleIds['CL-0144'], payment: 'finance', lender: 'pending', submitted: ago(26),
    details: { priceCents: 268_000_000, financing: fin(268_000_000), applicant: applicant('Priya', 'Shah', 'priya.shah@email.com', '0917 555 0192', { line1: '40 Shaw Blvd', city: 'Mandaluyong', state: 'Metro Manila', zip: '1550' }) },
  });
  await doc(a2047, 'drivers_license', 'pending_review', ago(25));
  await doc(a2047, 'proof_of_address', 'requested', null);
  await doc(a2047, 'proof_of_insurance', 'requested', null);
  await doc(a2047, 'purchase_agreement', 'not_ready', null);
  await event(a2047, 'Application submitted', ago(26), priya);

  // CL-2045 · Avery Martin · approved, vehicle reserved, ready for delivery scheduling.
  const a2045 = await app('CL-2045', 'purchase', avery, 'approved', {
    vehicle: vehicleIds['CL-0147'], payment: 'cash', assigned: jordan, submitted: ago(24 * 17), updated: ago(24 * 2),
    details: { priceCents: 295_000_000, financing: null, applicant: applicant('Avery', 'Martin', 'avery.martin@email.com', '0917 555 0110', { line1: '9 Ortigas Ave', city: 'Pasig', state: 'Metro Manila', zip: '1600' }) },
  });
  for (const t of ['drivers_license', 'proof_of_address', 'proof_of_insurance']) await doc(a2045, t, 'verified', ago(24 * 15), jordan);
  await doc(a2045, 'purchase_agreement', 'requested', null);
  await event(a2045, 'Application submitted', ago(24 * 17), avery);
  await event(a2045, 'Approved · ready for agreement', ago(24 * 2), jordan);

  // Trade-ins.
  const civic = { vin: '19XFC2F69KE204816', year: 2019, make: 'Honda', model: 'Civic', trim: 'LX Sedan', mileage: 42800 };
  const goodCondition = { overall: 'good', accidents: 'none', warningLights: false, keys: 2, tires: 'good', modifications: false, smoker: false };
  const t1082 = await app('CL-T1082', 'trade_in', alex, 'in_review', { submitted: ago(2), details: { vehicle: civic, zip: '1103', ownership: 'owned', condition: goodCondition } });
  await event(t1082, 'Submitted for appraisal', ago(2), alex);
  const t1083 = await app('CL-T1083', 'trade_in', sam, 'in_review', { submitted: ago(3), details: { vehicle: { vin: 'YV4102RK7M1655010', year: 2021, make: 'Volvo', model: 'XC60', trim: 'B5 Momentum', mileage: 28900 }, zip: '1104', ownership: 'financed', condition: { ...goodCondition, overall: 'excellent' } } });
  await event(t1083, 'Submitted for appraisal', ago(3), sam);
  const t1084 = await app('CL-T1084', 'trade_in', jamie, 'in_review', { submitted: ago(5), details: { vehicle: { vin: '19XFC2F58LE002931', year: 2020, make: 'Honda', model: 'Civic', trim: 'LX Sedan', mileage: 35200 }, zip: '1105', ownership: 'owned', condition: { ...goodCondition, tires: 'worn' } } });
  await event(t1084, 'Submitted for appraisal', ago(5), jamie);
  const t1081 = await app('CL-T1081', 'trade_in', priya, 'offer_sent', {
    submitted: ago(30), updated: ago(24 * 0 + 12), offer: 86_000_000, offerExpires: new Date(Date.now() + 6 * 86_400_000),
    details: { vehicle: { vin: '2HGFC2F59KH512870', year: 2019, make: 'Honda', model: 'Civic', trim: 'EX', mileage: 31200 }, zip: '1550', ownership: 'owned', condition: { ...goodCondition, overall: 'excellent' }, valuation: { approvedBy: taylor } },
  });
  await event(t1081, 'Submitted for appraisal', ago(30), priya);
  await event(t1081, 'Offer ready · ₱860,000', ago(12), taylor);

  // Notifications for Alex.
  await query(
    `INSERT INTO notifications (user_id, title, body, link, created_at, read_at) VALUES
     ($1, 'Proof of insurance received', 'We’re checking it now and will confirm when it’s ready for review.', '/garage/applications/CL-2048/documents', $2, NULL),
     ($1, 'Trade-in CL-T1082 received', 'An appraiser is reviewing your 2019 Honda Civic LX.', '/garage/trade-ins/CL-T1082', $3, NULL),
     ($1, 'Application CL-2048 submitted', 'Next, upload your documents so we can keep things moving.', '/garage/applications/CL-2048/documents', $4, $4)`,
    [alex, ago(0.2), ago(2), ago(1.2)],
  );
  await query('INSERT INTO saved_vehicles (user_id, vehicle_id) VALUES ($1,$2),($1,$3)', [alex, vehicleIds['CL-0141'], vehicleIds['CL-0142']]);

  // Historical audit trail.
  const audits: [Date, string | null, string, string | null, string, string, string, string, object | null, object | null, string | null][] = [
    [ago(24 * 20), jordan, 'Jordan Lee', 'Administrator', 'Account suspended', 'user', 'Drew Wilson', 'success', { status: 'Active · Inventory manager' }, { status: 'Suspended · Sessions revoked' }, 'Temporary access suspension requested by the team lead.'],
    [ago(24), jordan, 'Jordan Lee', 'Administrator', 'Staff invitation sent', 'user', 'Morgan Ellis', 'success', null, { role: 'Appraisal reviewer' }, null],
    [ago(30), alex, 'Alex Morgan', 'Customer', 'Application submitted', 'application', 'CL-2048', 'success', null, null, null],
    [ago(12), taylor, 'Taylor Brooks', 'Appraisal reviewer', 'Trade-in offer approved', 'trade_in', 'CL-T1081', 'success', { status: 'in_review' }, { status: 'offer_sent', offerCents: 86_000_000 }, null],
    [ago(0.9), jordan, 'Jordan Lee', 'Administrator', 'Document verified', 'application', 'CL-2048', 'success', { status: 'pending_review' }, { status: 'verified' }, null],
    [ago(0.5), casey, 'Casey Patel', 'Inventory manager', 'Listing published', 'vehicle', 'CL-0148', 'success', { status: 'draft' }, { status: 'live' }, null],
  ];
  for (const [at, actorId, actor, role, action, type, resource, result, before, after, reason] of audits) {
    await query(
      `INSERT INTO audit_logs (occurred_at, actor_id, actor_label, actor_role, action, resource_type, resource_id, result, before_state, after_state, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [at, actorId, actor, role, action, type, resource, result, before && JSON.stringify(before), after && JSON.stringify(after), reason],
    );
  }

  console.log(`Seeded. Demo password for every account: ${DEMO_PASSWORD}`);
  console.log('Staff sign-in needs a TOTP code: `npm run mfa:code -- jordan@f2acars.com`');
}

/** Drops and recreates the schema. Development only. */
export async function resetSchema() {
  if (config.isProduction) throw new Error('Refusing to reset a production database.');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  (async () => {
    if (process.argv.includes('--reset')) {
      await resetSchema();
      console.log('Schema dropped.');
    }
    await migrate();
    if (process.argv.includes('--demo')) {
      await seed();
    } else {
      console.log('Database ready and empty. Next: npm run admin:create -- you@example.com "Your Name"');
    }
    await pool.end();
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
