import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { one, query, transaction } from '../db/pool.js';
import { isStaffRole, permissionsFor, ROLE_LABELS, type Role } from '../auth/permissions.js';
import { checkPassword, hashPassword, mfaUri, newMfaSecret, randomToken, sha256, verifyMfa } from '../lib/crypto.js';
import { badRequest, HttpError, parse, unauthorized } from '../lib/http.js';
import { recordAudit } from '../services/audit.js';
import { clearSessionCookie, createSession, revokeAllSessions, revokeSession } from '../services/sessions.js';
import { getSettings } from '../services/settings.js';

export const authRouter = Router();

const limiter = (max: number, scaled = false) =>
  rateLimit({ windowMs: 15 * 60_000, limit: scaled ? max * config.authRateLimitScale : max, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { code: 'rate_limited', message: 'Too many attempts. Please wait a few minutes and try again.' } } });

const password = z.string().min(10, 'Use at least 10 characters.').max(200);
const email = z.string().trim().toLowerCase().email('Enter a valid email address.');

// One message for unknown accounts and wrong passwords, so the response never reveals which emails exist.
const SIGN_IN_FAILED = new HttpError(401, 'sign_in_failed', 'We couldn’t sign you in. Check your email and password, then try again.');

export function publicUser(user: { id: string; email: string; firstName: string; lastName: string; role: Role }) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    roleLabel: ROLE_LABELS[user.role],
    isStaff: isStaffRole(user.role),
    permissions: permissionsFor(user.role),
  };
}

authRouter.get('/me', (req, res) => {
  if (!req.auth) return res.json({ user: null, stage: null });
  const { user, session } = req.auth;
  res.json({
    user: session.stage === 'full' ? publicUser(user) : null,
    stage: session.stage,
    verifiedAt: session.verifiedAt,
    pendingEmail: session.stage !== 'full' ? user.email : undefined,
  });
});

authRouter.post('/register', limiter(20, true), async (req, res) => {
  const body = parse(
    z.object({ firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80), email, password, marketingOptIn: z.boolean().optional() }),
    req.body,
  );
  const existing = await one('SELECT 1 FROM users WHERE email = $1', [body.email]);
  if (existing) throw new HttpError(409, 'email_in_use', 'An account with this email already exists. Try signing in instead.');
  const user = await transaction(async (db) => {
    const row = await one(
      `INSERT INTO users (email, password_hash, first_name, last_name, marketing_opt_in, role)
       VALUES ($1, $2, $3, $4, $5, 'customer') RETURNING id, email, first_name, last_name, role`,
      [body.email, await hashPassword(body.password), body.firstName, body.lastName, body.marketingOptIn ?? false],
      db,
    );
    await query(`INSERT INTO notifications (user_id, title, body, link) VALUES ($1, 'Welcome to F2A Quality Cars', 'Your garage is ready. Save cars, apply and track every step here.', '/garage')`, [row.id], db);
    await createSession(req, res, row.id, 'full', config.customerSessionDays * 86_400_000, db);
    return row;
  });
  res.status(201).json({ user: publicUser({ id: user.id, email: user.email, firstName: user.first_name, lastName: user.last_name, role: user.role }) });
});

authRouter.post('/login', limiter(30, true), async (req, res) => {
  const body = parse(z.object({ email, password: z.string().min(1).max(200) }), req.body);
  const user = await one('SELECT * FROM users WHERE email = $1', [body.email]);
  if (user) {
    // Per-account limit, so changing IP addresses doesn't allow unlimited password guesses.
    const recent = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM audit_logs WHERE actor_id = $1 AND action = 'Sign-in failed' AND occurred_at > now() - interval '15 minutes'`,
      [user.id],
    );
    if (recent!.n >= config.maxFailedSignInsPerAccount) {
      throw new HttpError(429, 'rate_limited', 'Too many attempts for this account. Wait 15 minutes, or reset your password.');
    }
  }
  const ok = await checkPassword(body.password, user?.password_hash);

  if (!user || !ok || user.status !== 'active') {
    await recordAudit(req, {
      action: 'Sign-in failed',
      resourceType: 'session',
      result: 'failure',
      actor: user ? { id: user.id, label: `${user.first_name} ${user.last_name}`, role: ROLE_LABELS[user.role as Role] } : { id: null, label: 'Unknown account' },
      reason: user?.status === 'suspended' ? 'Account suspended' : undefined,
    });
    throw SIGN_IN_FAILED;
  }

  // Replace any session this browser already had.
  if (req.auth) await revokeSession(req.auth.session.id);

  if (isStaffRole(user.role)) {
    // Staff never get a usable session from a password alone.
    if (!user.mfa_enabled) {
      throw new HttpError(403, 'mfa_enrollment_required', 'Finish setting up two-step verification from your invitation link before signing in.');
    }
    await createSession(req, res, user.id, 'mfa_pending', config.mfaChallengeMinutes * 60_000);
    return res.json({ next: 'mfa', user: null });
  }

  await createSession(req, res, user.id, 'full', config.customerSessionDays * 86_400_000);
  res.json({ next: 'done', user: publicUser({ id: user.id, email: user.email, firstName: user.first_name, lastName: user.last_name, role: user.role }) });
});

/** Step 2 of 2 for staff. Rate-limited; the session only becomes usable after this succeeds. */
authRouter.post('/mfa/verify', limiter(20, true), async (req, res) => {
  const { code } = parse(z.object({ code: z.string().trim() }), req.body);
  const auth = req.auth;
  if (!auth || (auth.session.stage !== 'mfa_pending' && auth.session.stage !== 'mfa_enrollment')) throw unauthorized('Your sign-in expired. Please start again.');

  const attempts = await one<{ mfa_attempts: number }>('UPDATE sessions SET mfa_attempts = mfa_attempts + 1 WHERE id = $1 RETURNING mfa_attempts', [auth.session.id]);
  if ((attempts?.mfa_attempts ?? 99) > config.maxMfaAttempts) {
    await revokeSession(auth.session.id);
    clearSessionCookie(res);
    throw new HttpError(429, 'rate_limited', 'Too many codes tried. Sign in again to get a fresh challenge.');
  }

  if (!(await verifyMfa(auth.user.mfaSecret, code))) {
    await recordAudit(req, { action: 'Staff MFA failed', resourceType: 'session', resourceId: auth.session.id, result: 'failure' });
    throw new HttpError(401, 'invalid_code', 'That code didn’t match. Check your authenticator app and try again.');
  }

  const { security } = await getSettings();
  await transaction(async (db) => {
    await revokeSession(auth.session.id, db);
    if (auth.session.stage === 'mfa_enrollment') {
      await query(`UPDATE users SET mfa_enabled = true, status = 'active', updated_at = now() WHERE id = $1`, [auth.user.id], db);
      await query('UPDATE staff_invitations SET accepted_at = now() WHERE user_id = $1 AND accepted_at IS NULL AND cancelled_at IS NULL', [auth.user.id], db);
      await recordAudit(req, { action: 'Staff invitation accepted', resourceType: 'user', resourceId: auth.user.id, resourceLabel: auth.user.email }, db);
    }
    await createSession(req, res, auth.user.id, 'full', security.maxSessionHours * 3_600_000, db);
    await recordAudit(req, { action: 'Staff MFA verified', resourceType: 'session', resourceLabel: 'Staff session' }, db);
  });
  res.json({ user: publicUser({ ...auth.user, role: auth.user.role }) });
});

authRouter.post('/logout', async (req: Request, res: Response) => {
  if (req.auth) {
    await revokeSession(req.auth.session.id);
    if (isStaffRole(req.auth.user.role) && req.auth.session.stage === 'full') {
      await recordAudit(req, { action: 'Staff signed out', resourceType: 'session' });
    }
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Password recovery. The response is identical whether or not the email exists.
// ---------------------------------------------------------------------------
authRouter.post('/password/forgot', limiter(10), async (req, res) => {
  const body = parse(z.object({ email }), req.body);
  const user = await one('SELECT id, status FROM users WHERE email = $1', [body.email]);
  let devToken: string | undefined;
  if (user && user.status === 'active') {
    const token = randomToken();
    await query('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)', [user.id, sha256(token), new Date(Date.now() + config.resetTokenMinutes * 60_000)]);
    // Email delivery goes here. Until a provider is wired up, the link is logged in development.
    console.info(`[dev] password reset link: ${config.clientOrigin}/reset-password?token=${token}`);
    devToken = token;
  }
  res.json({ ok: true, ...(config.exposeDevTokens && devToken ? { devToken } : {}) });
});

authRouter.post('/password/reset', limiter(10), async (req, res) => {
  const body = parse(z.object({ token: z.string().min(10), password }), req.body);
  await transaction(async (db) => {
    const reset = await one(
      'SELECT r.id, r.user_id FROM password_resets r WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() FOR UPDATE',
      [sha256(body.token)],
      db,
    );
    if (!reset) throw badRequest('This reset link has expired. Request a new one.');
    await query('UPDATE password_resets SET used_at = now() WHERE id = $1', [reset.id], db);
    await query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [await hashPassword(body.password), reset.user_id], db);
    await revokeAllSessions(reset.user_id, db);
    await recordAudit(req, { action: 'Password reset', resourceType: 'user', resourceId: reset.user_id, actor: { id: reset.user_id, label: 'Account owner' } }, db);
  });
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Staff invitations: accept → set password → enrol authenticator → verify.
// ---------------------------------------------------------------------------
authRouter.get('/invitations/:token', limiter(30), async (req, res) => {
  const invite = await one(
    `SELECT i.role, i.expires_at, u.email, u.first_name, u.last_name
       FROM staff_invitations i JOIN users u ON u.id = i.user_id
      WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at > now()`,
    [sha256(String(req.params.token))],
  );
  if (!invite) throw new HttpError(404, 'invite_invalid', 'This invitation has expired or was cancelled. Ask your administrator for a new one.');
  res.json({ email: invite.email, firstName: invite.first_name, lastName: invite.last_name, role: invite.role, roleLabel: ROLE_LABELS[invite.role as Role], expiresAt: invite.expires_at });
});

authRouter.post('/invitations/:token/accept', limiter(10), async (req, res) => {
  const body = parse(z.object({ password }), req.body);
  const result = await transaction(async (db) => {
    const invite = await one(
      `SELECT i.id, i.user_id, u.email FROM staff_invitations i JOIN users u ON u.id = i.user_id
        WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at > now() FOR UPDATE`,
      [sha256(String(req.params.token))],
      db,
    );
    if (!invite) throw new HttpError(404, 'invite_invalid', 'This invitation has expired or was cancelled.');
    const secret = newMfaSecret();
    await query('UPDATE users SET password_hash = $1, mfa_secret = $2, mfa_enabled = false, updated_at = now() WHERE id = $3', [await hashPassword(body.password), secret, invite.user_id], db);
    await createSession(req, res, invite.user_id, 'mfa_enrollment', 15 * 60_000, db);
    return { secret, otpauthUri: mfaUri(invite.email, secret) };
  });
  // The secret is shown exactly once, to enrol an authenticator app. No workspace session exists yet.
  res.json({ next: 'mfa_enrollment', ...result });
});
