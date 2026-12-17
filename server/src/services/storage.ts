import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { badRequest } from '../lib/http.js';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Files stay in memory until their signature is checked, then go to disk under a random key. */
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 6 } });

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: 'application/pdf', ext: 'pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
];

/** Content sniffing: the declared type and filename are ignored, only the bytes count. */
export function sniff(buffer: Buffer, allowed: string[]) {
  const match = SIGNATURES.find((s) => allowed.includes(s.mime) && s.test(buffer));
  if (!match) throw badRequest(`We couldn’t read that file. Use ${allowed.map((m) => m.split('/')[1].toUpperCase().replace('JPEG', 'JPG')).join(', ')}.`);
  return match;
}

export async function saveFile(area: 'documents' | 'vehicles', buffer: Buffer, ext: string) {
  const key = `${area}/${crypto.randomUUID()}.${ext}`;
  const full = path.join(config.uploadDir, key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer, { mode: 0o600 });
  return key;
}

export function resolveKey(key: string) {
  const full = path.resolve(config.uploadDir, key);
  if (!full.startsWith(config.uploadDir + path.sep)) throw badRequest('Invalid file reference.');
  return full;
}

export const safeFilename = (name: string) => name.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'upload';
