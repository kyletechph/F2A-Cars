import type { Request, Response } from 'express';
import { config } from '../config.js';
import { one, pool, query, type Db } from '../db/pool.js';
import { randomToken, sha256 } from '../lib/crypto.js';

export type SessionStage = 'mfa_pending' | 'mfa_enrollment' | 'full';

export async function createSession(req: Request, res: Response, userId: string, stage: SessionStage, ttlMs: number, db: Db = pool) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + ttlMs);
  await query(
    `INSERT INTO sessions (user_id, token_hash, stage, ip, user_agent, expires_at, verified_at)
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $3 = 'full' THEN now() END)`,
    [userId, sha256(token), stage, req.ip ?? null, req.get('user-agent')?.slice(0, 300) ?? null, expiresAt],
    db,
  );
  setSessionCookie(res, token, expiresAt);
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    expires: expiresAt,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(config.cookieName, { path: '/' });
}

export async function revokeSession(sessionId: string, db: Db = pool) {
  await query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [sessionId], db);
}

/** Revokes every active session for a user. Returns how many were ended. */
export async function revokeAllSessions(userId: string, db: Db = pool, exceptSessionId?: string) {
  const { rowCount } = await query(
    'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR id <> $2)',
    [userId, exceptSessionId ?? null],
    db,
  );
  return rowCount ?? 0;
}

export async function findSessionByToken(token: string) {
  return one(
    `SELECT s.id AS session_id, s.stage, s.created_at, s.verified_at, s.expires_at, s.last_seen_at, s.mfa_attempts,
            u.id, u.email, u.first_name, u.last_name, u.role, u.status, u.mfa_enabled, u.mfa_secret
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [sha256(token)],
  );
}
