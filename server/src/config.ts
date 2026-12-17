import 'dotenv/config'; // Loads server/.env (if present) before any setting below is read.
import path from 'node:path';

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') throw new Error(`Missing required environment variable ${name}`);
  return value;
}

const isProduction = process.env.NODE_ENV === 'production';

export const config = {
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL', isProduction ? undefined : 'postgres://f2a:f2a_dev_password@localhost:5432/f2a'),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  uploadDir: path.resolve(process.env.UPLOAD_DIR ?? 'storage/uploads'),
  cookieName: 'f2a_session',
  customerSessionDays: 30,
  mfaChallengeMinutes: 5,
  maxMfaAttempts: 5,
  resetTokenMinutes: 30,
  inviteHours: 72,
  /**
   * Opt-in only: returns reset/invite links in API responses so the flows work without email.
   * Anyone who knows an email could reset that account's password, so never turn this on for a
   * site other people can reach. It is ignored when NODE_ENV=production.
   */
  exposeDevTokens: !isProduction && process.env.EXPOSE_DEV_TOKENS === 'true',
  /**
   * How many reverse proxies sit in front of the API (e.g. 1 on Render/Railway/Nginx). Default 0:
   * X-Forwarded-For is ignored, so clients can't fake their IP to dodge rate limits.
   */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  /** Multiplies the sign-in, code and registration rate limits. Only the test suite raises it. */
  authRateLimitScale: Math.max(1, Number(process.env.AUTH_RATE_LIMIT_SCALE ?? 1)),
  maxFailedSignInsPerAccount: 10,
  maxFailedStepUpsPerUser: 5,
};
