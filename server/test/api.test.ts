/**
 * End-to-end API tests against a real PostgreSQL database.
 * Uses a separate test database that test/setup.ts wipes and fills with demo data.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { generate } from 'otplib';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { DEMO_MFA, DEMO_PASSWORD } from '../src/db/seed.js';

let server: Server;
let base = '';

before(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.close();
  await pool.end();
});

class Client {
  cookie = '';
  async req(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    const isForm = body instanceof FormData;
    const res = await fetch(base + path, {
      method,
      headers: { ...(isForm ? {} : { 'content-type': 'application/json' }), 'x-requested-with': 'f2a', ...(this.cookie ? { cookie: this.cookie } : {}), ...extraHeaders },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let json: any = text;
    try {
      json = JSON.parse(text);
    } catch {
      /* csv */
    }
    return { status: res.status, body: json };
  }
}

async function customer(email = 'alex.morgan@email.com') {
  const c = new Client();
  const r = await c.req('POST', '/api/auth/login', { email, password: DEMO_PASSWORD });
  assert.equal(r.status, 200);
  return c;
}

async function staff(email: keyof typeof DEMO_MFA) {
  const c = new Client();
  const r = await c.req('POST', '/api/auth/login', { email, password: DEMO_PASSWORD });
  assert.equal(r.status, 200);
  assert.equal(r.body.next, 'mfa');
  const v = await c.req('POST', '/api/auth/mfa/verify', { code: await generate({ secret: DEMO_MFA[email] }) });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return c;
}

describe('authentication', () => {
  test('unknown account and wrong password produce the same message', async () => {
    const a = await new Client().req('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'whatever-123' });
    const b = await new Client().req('POST', '/api/auth/login', { email: 'alex.morgan@email.com', password: 'wrong-password' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error.message, b.body.error.message);
  });

  test('staff password alone does not open the workspace', async () => {
    const c = new Client();
    await c.req('POST', '/api/auth/login', { email: 'jordan@f2acars.com', password: DEMO_PASSWORD });
    const me = await c.req('GET', '/api/auth/me');
    assert.equal(me.body.user, null);
    assert.equal(me.body.stage, 'mfa_pending');
    assert.equal((await c.req('GET', '/api/staff/overview')).status, 401);
    assert.equal((await c.req('POST', '/api/auth/mfa/verify', { code: '000000' })).status, 401);
  });

  test('suspended staff cannot sign in', async () => {
    const r = await new Client().req('POST', '/api/auth/login', { email: 'drew@f2acars.com', password: DEMO_PASSWORD });
    assert.equal(r.status, 401);
  });

  test('mutations without the CSRF header are rejected', async () => {
    const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 403);
  });
});

describe('portal and workspace separation', () => {
  test('customers get 403 on every staff API and the attempt is audited', async () => {
    const c = await customer();
    for (const path of ['/api/staff/overview', '/api/staff/inventory', '/api/staff/audit', '/api/staff/users']) {
      const r = await c.req('GET', path);
      assert.equal(r.status, 403, path);
      assert.equal(r.body.error.code, 'restricted_workspace');
    }
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'Restricted workspace access denied' AND actor_label = 'Alex Morgan'`);
    assert.ok(rows[0].n >= 4);
  });

  test('staff cannot use customer portal APIs', async () => {
    const s = await staff('casey@f2acars.com');
    assert.equal((await s.req('GET', '/api/me/garage')).status, 403);
  });

  test('roles are least-privilege', async () => {
    const inv = await staff('casey@f2acars.com');
    assert.equal((await inv.req('GET', '/api/staff/inventory')).status, 200);
    assert.equal((await inv.req('GET', '/api/staff/trade-ins')).status, 403);
    assert.equal((await inv.req('GET', '/api/staff/audit')).status, 403);
    const appr = await staff('taylor@f2acars.com');
    assert.equal((await appr.req('GET', '/api/staff/trade-ins')).status, 200);
    assert.equal((await appr.req('POST', '/api/staff/inventory', {})).status, 403);
    assert.equal((await appr.req('GET', '/api/staff/applications')).status, 403);
  });
});

describe('catalog', () => {
  test('only live vehicles are public and internal cost never leaks', async () => {
    const r = await new Client().req('GET', '/api/vehicles?pageSize=48');
    assert.equal(r.status, 200);
    assert.ok(r.body.items.length > 0);
    for (const v of r.body.items) {
      assert.equal(v.status, 'live');
      assert.equal(v.acquisitionCostCents, undefined);
      assert.equal(v.vin, undefined);
    }
    assert.equal((await new Client().req('GET', '/api/vehicles/CL-0149')).status, 404); // draft
  });
});

describe('audit log', () => {
  test('is append-only at the database level', async () => {
    await assert.rejects(pool.query(`UPDATE audit_logs SET action = 'tampered'`), /append-only/);
    await assert.rejects(pool.query(`DELETE FROM audit_logs`), /append-only/);
    await assert.rejects(pool.query(`TRUNCATE audit_logs`), /append-only/);
  });

  test('staff state changes are recorded with before and after', async () => {
    const s = await staff('casey@f2acars.com');
    const v = await s.req('GET', '/api/staff/inventory/CL-0146');
    const r = await s.req('PATCH', '/api/staff/inventory/CL-0146', { priceCents: v.body.vehicle.priceCents - 1_000_000, version: v.body.vehicle.version });
    assert.equal(r.status, 200);
    const { rows } = await pool.query(`SELECT * FROM audit_logs WHERE resource_id = 'CL-0146' AND action = 'Vehicle updated' ORDER BY id DESC LIMIT 1`);
    assert.equal(rows[0].actor_label, 'Casey Patel');
    assert.equal(rows[0].before_state.priceCents - 1_000_000, rows[0].after_state.priceCents);

    // A stale version is refused rather than silently overwriting.
    const stale = await s.req('PATCH', '/api/staff/inventory/CL-0146', { priceCents: 1, version: v.body.vehicle.version });
    assert.equal(stale.status, 409);
  });
});

describe('purchase workflow', () => {
  test('approval prerequisites cannot be bypassed', async () => {
    const admin = await staff('jordan@f2acars.com');
    const app = await admin.req('GET', '/api/staff/applications/CL-2048');
    const r = await admin.req('POST', '/api/staff/applications/CL-2048/approve', { version: app.body.application.version });
    assert.equal(r.status, 422);
    assert.ok(r.body.error.details.some((d: string) => /insurance/i.test(d)));
    assert.ok(r.body.error.details.some((d: string) => /lender/i.test(d)));
  });

  test('customers only see their own applications', async () => {
    const priya = await customer('priya.shah@email.com');
    assert.equal((await priya.req('GET', '/api/me/applications/CL-2048')).status, 404);
  });
});

describe('trade-in decisions', () => {
  test('offers above the threshold need a different second reviewer', async () => {
    const taylor = await staff('taylor@f2acars.com');
    const t = await taylor.req('GET', '/api/staff/trade-ins/CL-T1083');
    const first = await taylor.req('POST', '/api/staff/trade-ins/CL-T1083/decision', { type: 'approve', amountCents: 200_000_000, verified: true, version: t.body.tradeIn.version });
    assert.equal(first.status, 200);
    assert.equal(first.body.outcome, 'pending_second_review');

    const self = await taylor.req('POST', '/api/staff/trade-ins/CL-T1083/decision', { type: 'approve', amountCents: 200_000_000, verified: true, version: first.body.tradeIn.version });
    assert.equal(self.status, 403);

    const jordan = await staff('jordan@f2acars.com');
    const second = await jordan.req('POST', '/api/staff/trade-ins/CL-T1083/decision', { type: 'approve', amountCents: 200_000_000, verified: true, version: first.body.tradeIn.version });
    assert.equal(second.status, 200);
    assert.equal(second.body.outcome, 'offer_sent');
  });

  test('a decision on a stale version is refused', async () => {
    const taylor = await staff('taylor@f2acars.com');
    const r = await taylor.req('POST', '/api/staff/trade-ins/CL-T1084/decision', { type: 'decline', reason: 'condition', message: 'Thanks for your patience with us.', version: 999 });
    assert.equal(r.status, 409);
  });
});

describe('staff administration', () => {
  test('role changes require step-up verification and revoke sessions', async () => {
    const casey = await staff('casey@f2acars.com');
    const admin = await staff('jordan@f2acars.com');
    const users = await admin.req('GET', '/api/staff/users?q=casey');
    const id = users.body.items[0].id;
    const noCode = await admin.req('PATCH', `/api/staff/users/${id}/role`, { role: 'appraisal_reviewer', reason: 'Team change' });
    assert.equal(noCode.status, 401);
    assert.equal(noCode.body.error.code, 'reauth_required');
    const ok = await admin.req('PATCH', `/api/staff/users/${id}/role`, { role: 'appraisal_reviewer', reason: 'Team change', mfaCode: await generate({ secret: DEMO_MFA['jordan@f2acars.com'] }) });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.sessionsRevoked >= 1);
    assert.equal((await casey.req('GET', '/api/staff/overview')).status, 401);
  });

  test('administrators cannot change their own role', async () => {
    const admin = await staff('jordan@f2acars.com');
    const me = await admin.req('GET', '/api/auth/me');
    const r = await admin.req('PATCH', `/api/staff/users/${me.body.user.id}/role`, { role: 'inventory_manager', reason: 'test', mfaCode: await generate({ secret: DEMO_MFA['jordan@f2acars.com'] }) });
    assert.equal(r.status, 403);
  });
});

describe('inventory lifecycle', () => {
  test('a listing goes live only after inspection and photos', async () => {
    // Casey's role is changed by an earlier test, so use the administrator here.
    const s = await staff('jordan@f2acars.com');
    let r = await s.req('POST', '/api/staff/inventory', { vin: '5YJ3E1EA7KF654321', make: 'Tesla', model: 'Model 3', year: 2021, trim: 'Long Range', mileage: 21000, exteriorColor: 'White', bodyType: 'Sedan', priceCents: 310_000_000, description: 'One owner.' });
    assert.equal(r.status, 201);
    const id = r.body.vehicle.stockId;
    r = await s.req('POST', `/api/staff/inventory/${id}/publish`, { version: r.body.vehicle.version });
    assert.equal(r.status, 422);
    r = await s.req('POST', `/api/staff/inventory/${id}/send-to-inspection`, { version: 1 });
    assert.equal(r.status, 200);
    r = await s.req('POST', `/api/staff/inventory/${id}/pass-inspection`, { version: r.body.vehicle.version });
    assert.equal(r.status, 200);
    assert.equal(r.body.vehicle.inspectionPassed, true);
    assert.equal(r.body.checklist.ready, false); // still no photos
    assert.equal((await new Client().req('GET', `/api/vehicles/${id}`)).status, 404);
  });
});

// ---------------------------------------------------------------------------
// Flows added after code review
// ---------------------------------------------------------------------------
const pdf = () => new Blob([Buffer.from('%PDF-1.4\n% test document\n%%EOF')], { type: 'application/pdf' });

describe('customer purchase, end to end', () => {
  test('apply, upload, verify, approve, sign the shown terms, schedule, hand over', async () => {
    const cu = new Client();
    const email = `buyer${Date.now()}@example.com`;
    assert.equal((await cu.req('POST', '/api/auth/register', { firstName: 'Bea', lastName: 'Buyer', email, password: 'long-password-1' })).status, 201);
    const created = await cu.req('POST', '/api/me/applications', { stockId: 'CL-0142', paymentMethod: 'cash' });
    assert.equal(created.status, 201);
    const ref = created.body.reference;
    await cu.req('PATCH', `/api/me/applications/${ref}`, { applicant: { firstName: 'Bea', lastName: 'Buyer', email, phone: '0917 555 0000', address: { line1: '1 Timog Ave', city: 'Quezon City', zip: '1103' } } });
    assert.equal((await cu.req('POST', `/api/me/applications/${ref}/submit`, { confirmAccurate: true })).status, 200);
    for (const d of ['drivers_license', 'proof_of_address', 'proof_of_insurance']) {
      const f = new FormData();
      f.append('file', pdf(), `${d}.pdf`);
      assert.equal((await cu.req('POST', `/api/me/applications/${ref}/documents/${d}`, f)).status, 200);
    }
    const fake = new FormData();
    fake.append('file', new Blob(['not really a pdf'], { type: 'application/pdf' }), 'x.pdf');
    assert.equal((await cu.req('POST', `/api/me/applications/${ref}/documents/drivers_license`, fake)).status, 400);

    const admin = await staff('jordan@f2acars.com');
    let app = (await admin.req('GET', `/api/staff/applications/${ref}`)).body.application;
    for (const d of app.documents.filter((x: { status: string }) => x.status === 'pending_review')) {
      app = (await admin.req('POST', `/api/staff/applications/${ref}/documents/${d.id}/review`, { decision: 'verify' })).body.application;
    }
    const approved = await admin.req('POST', `/api/staff/applications/${ref}/approve`, { version: app.version });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal((await new Client().req('GET', '/api/vehicles/CL-0142')).status, 404); // reserved, no longer public

    const agreement = await cu.req('GET', `/api/me/applications/${ref}/agreement`);
    assert.equal(agreement.body.terms.vehicle.stockId, 'CL-0142');
    assert.equal(agreement.body.terms.balanceCents, agreement.body.terms.priceCents);
    assert.equal((await cu.req('POST', `/api/me/applications/${ref}/agreement/sign`, { signatureName: 'Bea Buyer', agree: true, termsHash: 'f'.repeat(64) })).status, 409);
    assert.equal((await cu.req('POST', `/api/me/applications/${ref}/agreement/sign`, { signatureName: 'Bea Buyer', agree: true, termsHash: agreement.body.termsHash })).status, 200);
    const { rows: signed } = await pool.query(`SELECT details->'agreement' AS a FROM applications WHERE reference = $1`, [ref]);
    assert.equal(signed[0].a.signedName, 'Bea Buyer');
    assert.equal(signed[0].a.termsHash, agreement.body.termsHash);

    const day = new Date(Date.now() + 4 * 86_400_000);
    if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
    const delivery = await cu.req('PUT', `/api/me/applications/${ref}/delivery`, { method: 'pickup', date: day.toISOString().slice(0, 10), timeWindow: '1:00 PM – 3:00 PM' });
    assert.equal(delivery.status, 200, JSON.stringify(delivery.body));
    assert.equal((await admin.req('POST', `/api/staff/applications/${ref}/complete`)).status, 200);
    assert.equal((await admin.req('GET', '/api/staff/inventory/CL-0142')).body.vehicle.status, 'sold');
  });
});

describe('trade-ins', () => {
  test('a chassis number works when the customer describes the car', async () => {
    const cu = await customer('jamie.chen@email.com');
    const missing = await cu.req('POST', '/api/me/trade-ins', { vin: 'NZE141-1234567', mileage: 98000, zip: '1103', ownership: 'owned' });
    assert.equal(missing.status, 422);
    const ok = await cu.req('POST', '/api/me/trade-ins', { vin: 'NZE141-1234567', mileage: 98000, zip: '1103', ownership: 'owned', year: 2012, make: 'Toyota', model: 'Corolla Altis' });
    assert.equal(ok.status, 201);
    const t = await cu.req('GET', `/api/me/trade-ins/${ok.body.reference}`);
    assert.equal(t.body.tradeIn.details.vehicle.model, 'Corolla Altis');
  });

  test('accepted credit can be used on only one purchase', async () => {
    const cu = await customer('priya.shah@email.com');
    const offer = await cu.req('GET', '/api/me/trade-ins/CL-T1081');
    assert.equal((await cu.req('POST', '/api/me/trade-ins/CL-T1081/accept', { use: 'apply', version: offer.body.tradeIn.version })).status, 200);
    const first = await cu.req('POST', '/api/me/applications', { stockId: 'CL-0146', paymentMethod: 'cash', tradeInReference: 'CL-T1081' });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const second = await cu.req('POST', '/api/me/applications', { stockId: 'CL-0140', paymentMethod: 'cash', tradeInReference: 'CL-T1081' });
    assert.equal(second.status, 409);
  });

  test('offers past their date show as expired everywhere', async () => {
    await pool.query(`UPDATE applications SET offer_expires_at = now() - interval '1 day' WHERE reference = 'CL-T1083' AND status = 'offer_sent'`);
    const admin = await staff('jordan@f2acars.com');
    const list = await admin.req('GET', '/api/staff/trade-ins?tab=closed');
    assert.ok(list.body.items.some((t: { reference: string; status: string }) => t.reference === 'CL-T1083' && t.status === 'expired'));
  });
});

describe('inquiries', () => {
  test('reach staff, who can mark them handled', async () => {
    const r = await new Client().req('POST', '/api/inquiries', { stockId: 'CL-0148', name: 'Lea', email: 'lea@example.com', topic: 'test_drive', message: 'Available Saturday?' });
    assert.equal(r.status, 201);
    const admin = await staff('jordan@f2acars.com');
    const open = await admin.req('GET', '/api/staff/inquiries');
    const mine = open.body.items.find((i: { reference: string }) => i.reference === r.body.reference);
    assert.equal(mine.message, 'Available Saturday?');
    assert.equal((await admin.req('POST', `/api/staff/inquiries/${mine.id}/handled`)).status, 200);
    assert.equal((await admin.req('POST', `/api/staff/inquiries/${mine.id}/handled`)).status, 409);
    const appraiser = await staff('taylor@f2acars.com');
    assert.equal((await appraiser.req('GET', '/api/staff/inquiries')).status, 403);
  });
});

describe('live listings', () => {
  test('cannot lose their price or drop below three photos', async () => {
    const admin = await staff('jordan@f2acars.com');
    const v = (await admin.req('GET', '/api/staff/inventory/CL-0148')).body.vehicle;
    assert.equal((await admin.req('PATCH', '/api/staff/inventory/CL-0148', { priceCents: null, version: v.version })).status, 422);
    assert.equal((await admin.req('PUT', '/api/staff/inventory/CL-0148/photos/order', { photos: v.photos.slice(0, 2), version: v.version })).status, 422);
  });
});

describe('staff invitations', () => {
  test('invite, set password, enrol an authenticator, verify, then work', async () => {
    const admin = await staff('jordan@f2acars.com');
    const email = `new${Date.now()}@f2acars.com`;
    const inv = await admin.req('POST', '/api/staff/users/invitations', { fullName: 'Nina Reyes', email, role: 'inventory_manager' });
    assert.equal(inv.status, 201);
    const token = inv.body.devInviteUrl.split('/').pop();
    const nina = new Client();
    const accepted = await nina.req('POST', `/api/auth/invitations/${token}/accept`, { password: 'nina-password-1' });
    assert.ok(accepted.body.otpauthUri.startsWith('otpauth://'));
    assert.equal((await nina.req('GET', '/api/staff/inventory')).status, 401); // no session before verification
    assert.equal((await nina.req('POST', '/api/auth/mfa/verify', { code: await generate({ secret: accepted.body.secret }) })).status, 200);
    assert.equal((await nina.req('GET', '/api/staff/inventory')).status, 200);
    assert.equal((await nina.req('GET', `/api/auth/invitations/${token}`)).status, 404); // single use
  });

  test('a cancelled invitation can be sent again', async () => {
    const admin = await staff('jordan@f2acars.com');
    const users = await admin.req('GET', '/api/staff/users?type=invited&q=morgan');
    const morgan = users.body.items[0];
    assert.equal((await admin.req('DELETE', `/api/staff/users/${morgan.id}/invitation`)).status, 200);
    assert.equal((await admin.req('POST', '/api/staff/users/invitations', { fullName: 'Morgan Ellis', email: 'morgan@f2acars.com', role: 'appraisal_reviewer' })).status, 201);
  });
});

describe('password reset', () => {
  test('a reset link changes the password and signs out other devices', async () => {
    const old = await customer('avery.martin@email.com');
    const anon = new Client();
    const r = await anon.req('POST', '/api/auth/password/forgot', { email: 'avery.martin@email.com' });
    assert.ok(r.body.devToken);
    assert.equal((await anon.req('POST', '/api/auth/password/reset', { token: r.body.devToken, password: 'brand-new-pass-1' })).status, 200);
    assert.equal((await anon.req('POST', '/api/auth/password/reset', { token: r.body.devToken, password: 'again-pass-123' })).status, 400); // single use
    assert.equal((await old.req('GET', '/api/me/garage')).status, 401);
    assert.equal((await new Client().req('POST', '/api/auth/login', { email: 'avery.martin@email.com', password: 'brand-new-pass-1' })).status, 200);
  });
});

describe('audit completeness', () => {
  test('every staff change in this suite was recorded by its own handler', async () => {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action LIKE 'Unlabelled staff change%'`);
    assert.equal(rows[0].n, 0);
  });
});

describe('rate limits', () => {
  test('a faked X-Forwarded-For header does not get around them', async () => {
    let limited = false;
    for (let i = 0; i < 12; i++) {
      const r = await new Client().req('POST', '/api/auth/password/forgot', { email: 'nobody@example.com' }, { 'x-forwarded-for': `203.0.113.${i}` });
      if (r.status === 429) limited = true;
    }
    assert.ok(limited);
  });
});
