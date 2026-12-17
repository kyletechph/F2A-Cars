import 'dotenv/config'; // Loads server/.env (if present) before any setting below is read.
import path from 'node:path';
import 'dotenv/config';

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
  /** Exposes reset/invite tokens in API responses so the flows can be exercised without email. Never in production. */
  exposeDevTokens: !isProduction && process.env.EXPOSE_DEV_TOKENS !== 'false',
};
