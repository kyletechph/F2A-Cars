/** Dev helper: prints the current TOTP code for a seeded staff account. `npm run mfa:code -- jordan@f2acars.com` */
import { generate } from 'otplib';
import { config } from '../config.js';
import { one, pool } from './pool.js';

if (config.isProduction) throw new Error('Not available in production.');
const email = process.argv[2] ?? 'jordan@f2acars.com';
const row = await one('SELECT mfa_secret FROM users WHERE email = $1', [email]);
if (!row?.mfa_secret) {
  console.error(`No MFA secret for ${email}`);
  process.exit(1);
}
console.log(await generate({ secret: row.mfa_secret }));
await pool.end();
