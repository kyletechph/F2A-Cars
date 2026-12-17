import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { generateSecret, generateURI, verify } from 'otplib';

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

export const hashPassword = (password: string) => bcrypt.hash(password, 12);
export const checkPassword = (password: string, hash: string | null | undefined) =>
  hash ? bcrypt.compare(password, hash) : bcrypt.compare(password, '$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva').then(() => false);

export const newMfaSecret = () => generateSecret();
export const mfaUri = (email: string, secret: string) => generateURI({ issuer: 'F2A Quality Cars', label: email, secret });

export async function verifyMfa(secret: string | null | undefined, code: unknown): Promise<boolean> {
  if (!secret || typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  try {
    const result = await verify({ secret, token: code });
    return result.valid;
  } catch {
    return false;
  }
}
