/**
 * End-to-end API tests against a real PostgreSQL database.
 * Run `npm run db:reset` first: they rely on the seeded demo scenario.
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
  async req(method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-requested-with': 'f2a', ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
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
    const r = await s.req('PATCH', '/api/staff/inventory/CL-0146', { priceCents: v.body.vehicle.priceCents - 10_000, version: v.body.vehicle.version });
    assert.equal(r.status, 200);
    const { rows } = await pool.query(`SELECT * FROM audit_logs WHERE resource_id = 'CL-0146' AND action = 'Vehicle updated' ORDER BY id DESC LIMIT 1`);
    assert.equal(rows[0].actor_label, 'Casey Patel');
    assert.equal(rows[0].before_state.priceCents - 10_000, rows[0].after_state.priceCents);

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
    const first = await taylor.req('POST', '/api/staff/trade-ins/CL-T1083/decision', { type: 'approve', amountCents: 3_000_000, verified: true, version: t.body.tradeIn.version });
    assert.equal(first.status, 200);
    assert.equal(first.body.outcome, 'pending_second_review');

    const self = await taylor.req('POST', '/api/staff/trade-ins/CL-T1083/decision', { type: 'approve', amountCents: 3_000_000, verified: true, version: first.body.tradeIn.version });
    assert.equal(self.status, 403);

    const jordan = await staff('jordan@f2acars.com');
    const second = await jordan.req('POST', '/api/staff/trade-ins/CL-T1083/decision', { type: 'approve', amountCents: 3_000_000, verified: true, version: first.body.tradeIn.version });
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
    let r = await s.req('POST', '/api/staff/inventory', { vin: '5YJ3E1EA7KF654321', make: 'Tesla', model: 'Model 3', year: 2021, trim: 'Long Range', mileage: 21000, exteriorColor: 'White', bodyType: 'Sedan', priceCents: 3_100_000, description: 'One owner.' });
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
